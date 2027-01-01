package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/api"
	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/storage"
)

func TestOpenAPIAndHealthAndSession(t *testing.T) {
	cfg := config.Config{
		Port:               "8080",
		SiteURL:            "http://localhost:3000",
		PublicAPIURL:       "http://localhost:3000",
		AuthSecret:         "test-secret-key-for-unit-tests-only",
		GoogleClientID:     "test-google-id",
		GoogleClientSecret: "test-google-secret",
		CORSAllowedOrigins: []string{"http://localhost:3000"},
	}
	authMgr := auth.NewManager(cfg)
	srv := api.NewServer(cfg, nil, authMgr, nil, nil)

	// 1. OpenAPI JSON generates cleanly
	specBytes, err := srv.OpenAPIJSON()
	if err != nil {
		t.Fatalf("OpenAPIJSON failed: %v", err)
	}
	var spec map[string]any
	if unmarshalErr := json.Unmarshal(specBytes, &spec); unmarshalErr != nil {
		t.Fatalf("invalid OpenAPI JSON: %v", unmarshalErr)
	}
	if spec["openapi"] == nil {
		t.Fatalf("missing openapi version key")
	}

	// 2. Health endpoint works
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/healthz", http.NoBody)
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /healthz = %d, want 200", rec.Code)
	}

	// 3. Authenticated session cookie roundtrip
	token, err := authMgr.SignSession(auth.SessionUser{
		ID:   "user-1",
		Name: "Rayan",
		Slug: "rayan6ms",
		Role: domain.RoleOwner,
	})
	if err != nil {
		t.Fatalf("SignSession failed: %v", err)
	}
	sessionReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/session", http.NoBody)
	sessionReq.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: token})
	sessionRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(sessionRec, sessionReq)
	if sessionRec.Code != http.StatusOK {
		t.Fatalf("GET /api/auth/session = %d, want 200", sessionRec.Code)
	}
	if cc := sessionRec.Header().Get("Cache-Control"); cc != "private, no-store" {
		t.Fatalf("GET /api/auth/session Cache-Control = %q, want %q", cc, "private, no-store")
	}
	if vary := sessionRec.Header().Get("Vary"); vary != "Cookie" {
		t.Fatalf("GET /api/auth/session Vary = %q, want %q", vary, "Cookie")
	}
	var sessionBody api.SessionResponse
	if err := json.Unmarshal(sessionRec.Body.Bytes(), &sessionBody); err != nil {
		t.Fatalf("decode session response: %v", err)
	}
	if !sessionBody.Authenticated || sessionBody.User == nil || sessionBody.User.Role != domain.RoleOwner {
		t.Fatalf("unexpected session response: %+v", sessionBody)
	}

	// 4. Google OAuth start uses NextAuth-compatible /api/auth/callback/google redirect_uri and PKCE S256
	oauthReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/oauth/google?callbackUrl=/profile/me", http.NoBody)
	oauthRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(oauthRec, oauthReq)
	if oauthRec.Code != http.StatusFound {
		t.Fatalf("GET /api/auth/oauth/google = %d, want 302", oauthRec.Code)
	}
	loc := oauthRec.Header().Get("Location")
	if !strings.Contains(loc, "redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Fgoogle") {
		t.Fatalf("unexpected OAuth redirect location: %s", loc)
	}
	if !strings.Contains(loc, "code_challenge_method=S256") {
		t.Fatalf("expected PKCE S256 in OAuth redirect location: %s", loc)
	}

	// 5. Cross-site mutating requests are rejected by CSRF origin middleware
	csrfReq := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/logout", http.NoBody)
	csrfReq.Header.Set("Origin", "https://evil.example")
	csrfReq.Header.Set("Sec-Fetch-Site", "cross-site")
	csrfRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(csrfRec, csrfReq)
	if csrfRec.Code != http.StatusForbidden {
		t.Fatalf("cross-site POST /api/auth/logout = %d, want 403", csrfRec.Code)
	}

	// 6. Same-origin logout succeeds and clears the session cookie
	logoutReq := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/logout", http.NoBody)
	logoutReq.Header.Set("Origin", "http://localhost:3000")
	logoutReq.Header.Set("Sec-Fetch-Site", "same-origin")
	logoutRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(logoutRec, logoutReq)
	if logoutRec.Code != http.StatusOK {
		t.Fatalf("POST /api/auth/logout = %d, want 200", logoutRec.Code)
	}

	// 7. Removed insecure /api/feedback endpoint is no longer mounted
	feedbackReq := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/feedback", strings.NewReader(`{"userId":"victim","postId":"p1","score":999}`))
	feedbackReq.Header.Set("Content-Type", "application/json")
	feedbackReq.Header.Set("Origin", "http://localhost:3000")
	feedbackRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(feedbackRec, feedbackReq)
	if feedbackRec.Code != http.StatusNotFound {
		t.Fatalf("POST /api/feedback = %d, want 404", feedbackRec.Code)
	}
}

type stubMediaStore struct {
	lastName        string
	lastContentType string
	lastSize        int
}

func (m *stubMediaStore) Upload(_ context.Context, originalName, contentType string, data []byte) (*storage.UploadResult, error) {
	m.lastName = originalName
	m.lastContentType = contentType
	m.lastSize = len(data)
	return &storage.UploadResult{
		URL:  "https://cdn.example/posts/" + originalName,
		Name: originalName,
		Size: len(data),
	}, nil
}

func (*stubMediaStore) Delete(_ context.Context, _ []string) (int, error) {
	return 0, nil
}

func TestStreamingUploadImage(t *testing.T) {
	cfg := config.Config{
		Port:               "8080",
		SiteURL:            "http://localhost:3000",
		PublicAPIURL:       "http://localhost:3000",
		AuthSecret:         "test-secret-key-for-unit-tests-only",
		CORSAllowedOrigins: []string{"http://localhost:3000"},
	}
	authMgr := auth.NewManager(cfg)
	media := &stubMediaStore{}
	srv := api.NewServer(cfg, nil, authMgr, media, nil)

	token, err := authMgr.SignSession(auth.SessionUser{
		ID:   "writer-1",
		Name: "Writer",
		Slug: "writer",
		Role: domain.RoleWriter,
	})
	if err != nil {
		t.Fatalf("SignSession failed: %v", err)
	}

	makeMultipartReq := func(fieldName, fileName string, content []byte) *http.Request {
		var body bytes.Buffer
		mw := multipart.NewWriter(&body)
		fw, createErr := mw.CreateFormFile(fieldName, fileName)
		if createErr != nil {
			t.Fatalf("CreateFormFile: %v", createErr)
		}
		_, _ = fw.Write(content)
		_ = mw.Close()

		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/upload", &body)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("Origin", "http://localhost:3000")
		req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: token})
		return req
	}

	// Minimal valid PNG header bytes.
	pngBytes := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0x00, 0x00, 0x00, 0x0d, 'I', 'H', 'D', 'R'}
	okRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(okRec, makeMultipartReq("file", "diagram.png", pngBytes))
	if okRec.Code != http.StatusOK {
		t.Fatalf("valid PNG upload = %d (%s), want 200", okRec.Code, okRec.Body.String())
	}
	if media.lastName != "diagram.png" || media.lastContentType != "image/png" || media.lastSize != len(pngBytes) {
		t.Fatalf("unexpected media store call: %+v", media)
	}

	// Reject non-image magic bytes even with .png extension.
	badRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(badRec, makeMultipartReq("file", "fake.png", []byte("<svg></svg>")))
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("spoofed SVG upload = %d, want 400", badRec.Code)
	}

	// Reject missing "file" field.
	missRec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(missRec, makeMultipartReq("other", "diagram.png", pngBytes))
	if missRec.Code != http.StatusBadRequest {
		t.Fatalf("missing file field = %d, want 400", missRec.Code)
	}
}
