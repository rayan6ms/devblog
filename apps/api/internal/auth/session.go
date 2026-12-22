// Package auth provides signed cookie sessions and OAuth2 login flows for DevBlog.
package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/github"
	"golang.org/x/oauth2/google"

	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

const (
	// SessionCookieName is the HTTP-only session cookie sent to browsers.
	SessionCookieName = "devblog_session"
	// OAuthStateCookieName stores the short-lived CSRF state for OAuth logins.
	OAuthStateCookieName = "devblog_oauth_state"
	sessionLifetime      = 30 * 24 * time.Hour
	oauthStateLifetime   = 10 * time.Minute
	// RefreshInterval controls how often role/profile claims are re-synced from Postgres.
	RefreshInterval = 60 * time.Second
)

type ctxKey struct{}

// SessionUser represents an authenticated DevBlog user extracted from a session cookie.
type SessionUser struct {
	ID       string      `json:"id"`
	Name     string      `json:"name"`
	Email    string      `json:"email,omitempty"`
	Slug     string      `json:"slug"`
	Role     domain.Role `json:"role"`
	Picture  string      `json:"picture"`
	SyncedAt int64       `json:"syncedAt"`
	Expires  int64       `json:"exp"`
}

// OAuthProfile represents normalized identity fields returned by an OAuth2 provider.
type OAuthProfile struct {
	Provider          string
	ProviderAccountID string
	Name              string
	Email             string
	Image             string
	AccessToken       string
	RefreshToken      string
	ExpiresAt         *int
	TokenType         string
	Scope             string
}

// Manager signs/verifies cookies and handles OAuth2 exchanges.
type Manager struct {
	secret        []byte
	secureCookies bool
	siteURL       string
	publicAPIURL  string
	githubConfig  *oauth2.Config
	googleConfig  *oauth2.Config
	httpClient    *http.Client
}

// NewManager creates an auth Manager from runtime configuration.
func NewManager(cfg config.Config) *Manager {
	secret := []byte(cfg.AuthSecret)
	if len(secret) == 0 {
		// Ephemeral dev fallback when AUTH_SECRET is unset (e.g. OpenAPI generation or tests).
		randomSecret := make([]byte, 32)
		_, _ = rand.Read(randomSecret) //nolint:errcheck // crypto/rand.Read does not fail on Linux
		secret = randomSecret
	}

	m := &Manager{
		secret:        secret,
		secureCookies: cfg.SecureCookies,
		siteURL:       cfg.SiteURL,
		publicAPIURL:  cfg.PublicAPIURL,
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}

	if cfg.GitHubClientID != "" && cfg.GitHubClientSecret != "" {
		m.githubConfig = &oauth2.Config{
			ClientID:     cfg.GitHubClientID,
			ClientSecret: cfg.GitHubClientSecret,
			Endpoint:     github.Endpoint,
			RedirectURL:  cfg.PublicAPIURL + "/api/auth/oauth/github/callback",
			Scopes:       []string{"read:user", "user:email"},
		}
	}

	if cfg.GoogleClientID != "" && cfg.GoogleClientSecret != "" {
		m.googleConfig = &oauth2.Config{
			ClientID:     cfg.GoogleClientID,
			ClientSecret: cfg.GoogleClientSecret,
			Endpoint:     google.Endpoint,
			RedirectURL:  cfg.PublicAPIURL + "/api/auth/oauth/google/callback",
			Scopes:       []string{"openid", "email", "profile"},
		}
	}

	return m
}

// EnabledProviders returns the OAuth providers configured on this server.
func (m *Manager) EnabledProviders() []string {
	providers := make([]string, 0, 2)
	if m.githubConfig != nil {
		providers = append(providers, "github")
	}
	if m.googleConfig != nil {
		providers = append(providers, "google")
	}
	return providers
}

// SignSession encodes and HMAC-signs a SessionUser into a cookie token.
func (m *Manager) SignSession(user SessionUser) (string, error) {
	now := time.Now()
	if user.SyncedAt == 0 {
		user.SyncedAt = now.Unix()
	}
	if user.Expires == 0 {
		user.Expires = now.Add(sessionLifetime).Unix()
	}
	payload, err := json.Marshal(user)
	if err != nil {
		return "", fmt.Errorf("marshal session: %w", err)
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	sig := m.sign(encoded)
	return encoded + "." + sig, nil
}

// ParseSession validates a signed cookie token and returns the SessionUser.
func (m *Manager) ParseSession(token string) (*SessionUser, error) {
	encoded, sig, ok := strings.Cut(token, ".")
	if !ok || encoded == "" || sig == "" {
		return nil, errors.New("malformed session token")
	}
	expected := m.sign(encoded)
	if !hmac.Equal([]byte(sig), []byte(expected)) {
		return nil, errors.New("invalid session signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return nil, fmt.Errorf("decode session payload: %w", err)
	}
	var user SessionUser
	if err := json.Unmarshal(raw, &user); err != nil {
		return nil, fmt.Errorf("unmarshal session payload: %w", err)
	}
	if user.ID == "" || time.Now().Unix() > user.Expires {
		return nil, errors.New("session expired")
	}
	user.Role = domain.ResolveRole(string(user.Role))
	return &user, nil
}

// SetSessionCookie writes the signed HTTP-only session cookie onto w.
func (m *Manager) SetSessionCookie(w http.ResponseWriter, user SessionUser) error {
	token, err := m.SignSession(user)
	if err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(sessionLifetime.Seconds()),
	})
	return nil
}

// ClearSessionCookie expires the session cookie.
func (m *Manager) ClearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}

// ReadSession extracts and verifies the SessionUser from the request cookie.
func (m *Manager) ReadSession(r *http.Request) *SessionUser {
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil || cookie.Value == "" {
		return nil
	}
	user, err := m.ParseSession(cookie.Value)
	if err != nil {
		return nil
	}
	return user
}

// WithUser attaches a SessionUser to a context.
func WithUser(ctx context.Context, user *SessionUser) context.Context {
	return context.WithValue(ctx, ctxKey{}, user)
}

// UserFromContext retrieves the SessionUser stored in ctx, or nil if anonymous.
func UserFromContext(ctx context.Context) *SessionUser {
	user, _ := ctx.Value(ctxKey{}).(*SessionUser) //nolint:errcheck // nil value represents anonymous caller
	return user
}

// SanitizeReturnTo prevents open redirects by accepting only safe local paths.
func SanitizeReturnTo(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !strings.HasPrefix(trimmed, "/") || strings.HasPrefix(trimmed, "//") {
		return "/"
	}
	return trimmed
}

// BuildOAuthStart creates a signed state cookie and returns the provider authorization URL.
func (m *Manager) BuildOAuthStart(w http.ResponseWriter, provider, returnTo string) (string, error) {
	cfg, err := m.oauthConfig(provider)
	if err != nil {
		return "", err
	}

	nonceBytes := make([]byte, 16)
	if _, randErr := rand.Read(nonceBytes); randErr != nil {
		return "", fmt.Errorf("generate oauth nonce: %w", randErr)
	}
	state := hex.EncodeToString(nonceBytes)
	safeReturn := SanitizeReturnTo(returnTo)

	payload, err := json.Marshal(struct {
		State    string `json:"s"`
		ReturnTo string `json:"r"`
		Exp      int64  `json:"e"`
	}{
		State:    state,
		ReturnTo: safeReturn,
		Exp:      time.Now().Add(oauthStateLifetime).Unix(),
	})
	if err != nil {
		return "", fmt.Errorf("marshal oauth state: %w", err)
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	cookieVal := encoded + "." + m.sign(encoded)

	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     OAuthStateCookieName,
		Value:    cookieVal,
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(oauthStateLifetime.Seconds()),
	})

	return cfg.AuthCodeURL(state, oauth2.AccessTypeOnline), nil
}

// ValidateOAuthState verifies the callback state query parameter against the signed state cookie.
func (m *Manager) ValidateOAuthState(w http.ResponseWriter, r *http.Request, state string) (string, error) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     OAuthStateCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})

	cookie, err := r.Cookie(OAuthStateCookieName)
	if err != nil || cookie.Value == "" {
		return "", errors.New("missing oauth state cookie")
	}
	encoded, sig, ok := strings.Cut(cookie.Value, ".")
	if !ok || !hmac.Equal([]byte(sig), []byte(m.sign(encoded))) {
		return "", errors.New("invalid oauth state signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return "", fmt.Errorf("decode oauth state: %w", err)
	}
	var parsed struct {
		State    string `json:"s"`
		ReturnTo string `json:"r"`
		Exp      int64  `json:"e"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("unmarshal oauth state: %w", err)
	}
	if time.Now().Unix() > parsed.Exp || parsed.State == "" || parsed.State != state {
		return "", errors.New("oauth state mismatch or expired")
	}
	return SanitizeReturnTo(parsed.ReturnTo), nil
}

// ExchangeOAuth exchanges an authorization code and fetches the provider profile.
func (m *Manager) ExchangeOAuth(ctx context.Context, provider, code string) (*OAuthProfile, error) {
	cfg, err := m.oauthConfig(provider)
	if err != nil {
		return nil, err
	}
	oauthCtx := context.WithValue(ctx, oauth2.HTTPClient, m.httpClient)
	tok, err := cfg.Exchange(oauthCtx, code)
	if err != nil {
		return nil, fmt.Errorf("exchange %s oauth token: %w", provider, err)
	}

	var expiresAt *int
	if !tok.Expiry.IsZero() {
		sec := int(tok.Expiry.Unix())
		expiresAt = &sec
	}

	switch provider {
	case "github":
		profile, err := m.fetchGitHubProfile(ctx, tok.AccessToken)
		if err != nil {
			return nil, err
		}
		profile.AccessToken = tok.AccessToken
		profile.RefreshToken = tok.RefreshToken
		profile.ExpiresAt = expiresAt
		profile.TokenType = tok.TokenType
		return profile, nil
	case "google":
		profile, err := m.fetchGoogleProfile(ctx, tok.AccessToken)
		if err != nil {
			return nil, err
		}
		profile.AccessToken = tok.AccessToken
		profile.RefreshToken = tok.RefreshToken
		profile.ExpiresAt = expiresAt
		profile.TokenType = tok.TokenType
		return profile, nil
	default:
		return nil, fmt.Errorf("unsupported oauth provider %q", provider)
	}
}

// SiteURL returns the canonical web app base URL.
func (m *Manager) SiteURL() string {
	return m.siteURL
}

func (m *Manager) oauthConfig(provider string) (*oauth2.Config, error) {
	switch provider {
	case "github":
		if m.githubConfig == nil {
			return nil, errors.New("github oauth is not configured")
		}
		return m.githubConfig, nil
	case "google":
		if m.googleConfig == nil {
			return nil, errors.New("google oauth is not configured")
		}
		return m.googleConfig, nil
	default:
		return nil, fmt.Errorf("unsupported oauth provider %q", provider)
	}
}

func (m *Manager) fetchGitHubProfile(ctx context.Context, accessToken string) (*OAuthProfile, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/user", http.NoBody)
	if err != nil {
		return nil, fmt.Errorf("create github user request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch github user: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("github user API returned status %d", resp.StatusCode)
	}

	var ghUser struct {
		ID        int64  `json:"id"`
		Login     string `json:"login"`
		Name      string `json:"name"`
		Email     string `json:"email"`
		AvatarURL string `json:"avatar_url"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&ghUser); err != nil {
		return nil, fmt.Errorf("decode github user: %w", err)
	}

	email := strings.TrimSpace(ghUser.Email)
	if email == "" {
		email = m.fetchGitHubPrimaryEmail(ctx, accessToken)
	}
	name := strings.TrimSpace(ghUser.Name)
	if name == "" {
		name = ghUser.Login
	}

	return &OAuthProfile{
		Provider:          "github",
		ProviderAccountID: strconv.FormatInt(ghUser.ID, 10),
		Name:              name,
		Email:             domain.NormalizeEmail(email),
		Image:             ghUser.AvatarURL,
	}, nil
}

func (m *Manager) fetchGitHubPrimaryEmail(ctx context.Context, accessToken string) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/user/emails", http.NoBody)
	if err != nil {
		return ""
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return ""
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode != http.StatusOK {
		return ""
	}
	var emails []struct {
		Email    string `json:"email"`
		Primary  bool   `json:"primary"`
		Verified bool   `json:"verified"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&emails); err != nil {
		return ""
	}
	for _, entry := range emails {
		if entry.Primary && entry.Verified && entry.Email != "" {
			return entry.Email
		}
	}
	for _, entry := range emails {
		if entry.Verified && entry.Email != "" {
			return entry.Email
		}
	}
	return ""
}

func (m *Manager) fetchGoogleProfile(ctx context.Context, accessToken string) (*OAuthProfile, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://openidconnect.googleapis.com/v1/userinfo", http.NoBody)
	if err != nil {
		return nil, fmt.Errorf("create google userinfo request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch google userinfo: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("google userinfo API returned status %d", resp.StatusCode)
	}

	var gUser struct {
		Sub     string `json:"sub"`
		Name    string `json:"name"`
		Email   string `json:"email"`
		Picture string `json:"picture"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&gUser); err != nil {
		return nil, fmt.Errorf("decode google userinfo: %w", err)
	}

	return &OAuthProfile{
		Provider:          "google",
		ProviderAccountID: gUser.Sub,
		Name:              strings.TrimSpace(gUser.Name),
		Email:             domain.NormalizeEmail(gUser.Email),
		Image:             gUser.Picture,
	}, nil
}

func (m *Manager) sign(payload string) string {
	mac := hmac.New(sha256.New, m.secret)
	_, _ = mac.Write([]byte(payload)) //nolint:errcheck // hash.Hash.Write never fails
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
