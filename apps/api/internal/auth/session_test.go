package auth_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

func testManager() *auth.Manager {
	return auth.NewManager(config.Config{
		SiteURL:            "https://devblog.example",
		PublicAPIURL:       "https://devblog.example",
		AuthSecret:         "unit-test-secret-key-at-least-32-bytes",
		SecureCookies:      true,
		GoogleClientID:     "google-client",
		GoogleClientSecret: "google-secret",
		GitHubClientID:     "github-client",
		GitHubClientSecret: "github-secret",
	})
}

func TestSessionCookieCompactAndPasswordVersion(t *testing.T) {
	mgr := testManager()
	pv1 := mgr.PasswordVersion("scrypt:salt1:hash1")
	pv2 := mgr.PasswordVersion("scrypt:salt2:hash2")
	pvNone := mgr.PasswordVersion("")

	if pvNone != auth.NoPasswordVersion {
		t.Fatalf("empty hash version = %q, want %q", pvNone, auth.NoPasswordVersion)
	}
	if pv1 == "" || pv1 == pv2 || pv1 == pvNone {
		t.Fatalf("expected distinct password versions, got %q vs %q", pv1, pv2)
	}

	cookie, err := mgr.NewSessionCookie(auth.SessionUser{
		ID:          "user-123",
		Name:        "Rayan Medeiros",
		Email:       "rayan@example.com",
		Slug:        "rayan6ms",
		Role:        domain.RoleOwner,
		PasswordVer: pv1,
	})
	if err != nil {
		t.Fatalf("NewSessionCookie failed: %v", err)
	}
	if len(cookie.Value) > 512 {
		t.Fatalf("expected compact session cookie (<512 bytes), got %d bytes", len(cookie.Value))
	}
	if !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("unexpected cookie flags: %+v", cookie)
	}

	parsed, err := mgr.ParseSession(cookie.Value)
	if err != nil {
		t.Fatalf("ParseSession failed: %v", err)
	}
	if parsed.ID != "user-123" || parsed.PasswordVer != pv1 || parsed.Role != domain.RoleOwner {
		t.Fatalf("unexpected parsed session: %+v", parsed)
	}
}

func TestOAuthPKCEStateRoundtrip(t *testing.T) {
	mgr := testManager()
	rec := httptest.NewRecorder()

	authURL, err := mgr.BuildOAuthStart(rec, "google", "/post/hello-world")
	if err != nil {
		t.Fatalf("BuildOAuthStart failed: %v", err)
	}
	parsedURL, err := url.Parse(authURL)
	if err != nil {
		t.Fatalf("parse authURL: %v", err)
	}
	q := parsedURL.Query()
	if q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") == "" {
		t.Fatalf("expected PKCE S256 challenge in authURL, got %s", authURL)
	}
	stateParam := q.Get("state")
	if stateParam == "" {
		t.Fatal("missing state parameter")
	}

	cookies := rec.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != auth.OAuthStateCookieName {
		t.Fatalf("expected oauth state cookie, got %+v", cookies)
	}

	// Valid callback roundtrip recovers returnTo and PKCE verifier.
	cbReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/auth/callback/google", http.NoBody)
	cbReq.AddCookie(cookies[0])
	cbRec := httptest.NewRecorder()
	stateData, err := mgr.ValidateOAuthState(cbRec, cbReq, stateParam)
	if err != nil {
		t.Fatalf("ValidateOAuthState failed: %v", err)
	}
	if stateData.ReturnTo != "/post/hello-world" {
		t.Fatalf("ReturnTo = %q, want /post/hello-world", stateData.ReturnTo)
	}
	if stateData.Verifier == "" {
		t.Fatal("expected non-empty PKCE verifier")
	}

	// State mismatch fails.
	badRec := httptest.NewRecorder()
	if _, err := mgr.ValidateOAuthState(badRec, cbReq, "wrong-state"); err == nil {
		t.Fatal("expected state mismatch error")
	}
}

func TestSanitizeReturnTo(t *testing.T) {
	cases := map[string]string{
		"":                         "/",
		"/profile/me":              "/profile/me",
		"/post/go-tips?lang=pt-BR": "/post/go-tips?lang=pt-BR",
		"//evil.example/phish":     "/",
		"https://evil.example":     "/",
		"/bad\r\nHeader: injected": "/",
	}
	for input, want := range cases {
		if got := auth.SanitizeReturnTo(input); got != want {
			t.Errorf("SanitizeReturnTo(%q) = %q, want %q", input, got, want)
		}
	}
	if !strings.HasPrefix(auth.SanitizeReturnTo("relative"), "/") {
		t.Fatal("expected safe leading slash")
	}
}
