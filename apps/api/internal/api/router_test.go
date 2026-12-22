package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
		PublicAPIURL:       "http://localhost:8080",
		AuthSecret:         "test-secret-key-for-unit-tests-only",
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
	var sessionBody api.SessionResponse
	if err := json.Unmarshal(sessionRec.Body.Bytes(), &sessionBody); err != nil {
		t.Fatalf("decode session response: %v", err)
	}
	if !sessionBody.Authenticated || sessionBody.User == nil || sessionBody.User.Role != domain.RoleOwner {
		t.Fatalf("unexpected session response: %+v", sessionBody)
	}
}
