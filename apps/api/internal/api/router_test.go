package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/api"
	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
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
