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
	"hash"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/github"
	"golang.org/x/oauth2/google"
	"golang.org/x/sync/errgroup"

	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

const (
	// SessionCookieName is the HTTP-only session cookie sent to browsers.
	SessionCookieName = "devblog_session"
	// OAuthStateCookieName stores the short-lived CSRF state and PKCE verifier for OAuth logins.
	OAuthStateCookieName = "devblog_oauth_state"
	sessionLifetime      = 30 * 24 * time.Hour
	oauthStateLifetime   = 10 * time.Minute
	// RefreshInterval controls how often role/profile claims are re-synced from Postgres.
	RefreshInterval = 60 * time.Second
	// NoPasswordVersion marks sessions belonging to OAuth-only accounts without a local password.
	NoPasswordVersion = "none"
)

type ctxKey struct{}

// SessionUser represents an authenticated DevBlog user extracted from a session cookie.
type SessionUser struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Email       string      `json:"email,omitempty"`
	Slug        string      `json:"slug"`
	Role        domain.Role `json:"role"`
	SyncedAt    int64       `json:"syncedAt"`
	Expires     int64       `json:"exp"`
	PasswordVer string      `json:"-"`
}

// sessionCookiePayload is the compact JSON structure signed into devblog_session.
type sessionCookiePayload struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Email       string      `json:"email,omitempty"`
	Slug        string      `json:"slug"`
	Role        domain.Role `json:"role"`
	SyncedAt    int64       `json:"syncedAt"`
	Expires     int64       `json:"exp"`
	PasswordVer string      `json:"pv,omitempty"`
}

// OAuthState holds the validated callback state recovered from the signed state cookie.
type OAuthState struct {
	ReturnTo string
	Verifier string
}

// OAuthProfile represents normalized identity fields returned by an OAuth2 provider.
type OAuthProfile struct {
	Provider          string
	ProviderAccountID string
	Name              string
	Email             string
	EmailVerified     bool
	Image             string
	TokenType         string
	Scope             string
}

// Manager signs/verifies cookies and handles OAuth2 exchanges.
type Manager struct {
	secret           []byte
	macPool          sync.Pool
	secureCookies    bool
	siteURL          string
	publicAPIURL     string
	githubConfig     *oauth2.Config
	googleConfig     *oauth2.Config
	enabledProviders []string
	httpClient       *http.Client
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
	m.macPool = sync.Pool{
		New: func() any {
			return hmac.New(sha256.New, m.secret)
		},
	}

	if cfg.GitHubClientID != "" && cfg.GitHubClientSecret != "" {
		m.githubConfig = &oauth2.Config{
			ClientID:     cfg.GitHubClientID,
			ClientSecret: cfg.GitHubClientSecret,
			Endpoint:     github.Endpoint,
			RedirectURL:  cfg.PublicAPIURL + "/api/auth/callback/github",
			Scopes:       []string{"read:user", "user:email"},
		}
	}

	if cfg.GoogleClientID != "" && cfg.GoogleClientSecret != "" {
		m.googleConfig = &oauth2.Config{
			ClientID:     cfg.GoogleClientID,
			ClientSecret: cfg.GoogleClientSecret,
			Endpoint:     google.Endpoint,
			RedirectURL:  cfg.PublicAPIURL + "/api/auth/callback/google",
			Scopes:       []string{"openid", "email", "profile"},
		}
	}

	providers := make([]string, 0, 2)
	if m.githubConfig != nil {
		providers = append(providers, "github")
	}
	if m.googleConfig != nil {
		providers = append(providers, "google")
	}
	m.enabledProviders = providers

	return m
}

// EnabledProviders returns the OAuth providers configured on this server.
func (m *Manager) EnabledProviders() []string {
	return m.enabledProviders
}

// PasswordVersion derives an opaque short fingerprint for a stored password hash.
// Changing or setting a password rotates this value and invalidates older sessions on refresh.
func (m *Manager) PasswordVersion(passwordHash string) string {
	if passwordHash == "" {
		return NoPasswordVersion
	}
	mac := m.getMAC()
	_, _ = mac.Write([]byte("pw:"))        //nolint:errcheck // hash.Hash.Write never fails
	_, _ = mac.Write([]byte(passwordHash)) //nolint:errcheck // hash.Hash.Write never fails
	var sum [sha256.Size]byte
	mac.Sum(sum[:0])
	m.putMAC(mac)
	return hex.EncodeToString(sum[:8])
}

// SignSession encodes and HMAC-signs a SessionUser into a compact cookie token.
func (m *Manager) SignSession(user SessionUser) (string, error) {
	now := time.Now()
	if user.SyncedAt == 0 {
		user.SyncedAt = now.Unix()
	}
	if user.Expires == 0 {
		user.Expires = now.Add(sessionLifetime).Unix()
	}
	payload, err := json.Marshal(sessionCookiePayload(user))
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
	if !m.verifySig(encoded, sig) {
		return nil, errors.New("invalid session signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return nil, fmt.Errorf("decode session payload: %w", err)
	}
	var payload sessionCookiePayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, fmt.Errorf("unmarshal session payload: %w", err)
	}
	if payload.ID == "" || time.Now().Unix() > payload.Expires {
		return nil, errors.New("session expired")
	}
	return &SessionUser{
		ID:          payload.ID,
		Name:        payload.Name,
		Email:       payload.Email,
		Slug:        payload.Slug,
		Role:        domain.ResolveRole(string(payload.Role)),
		SyncedAt:    payload.SyncedAt,
		Expires:     payload.Expires,
		PasswordVer: payload.PasswordVer,
	}, nil
}

// NewSessionCookie signs user and builds the HTTP-only session cookie.
func (m *Manager) NewSessionCookie(user SessionUser) (http.Cookie, error) {
	token, err := m.SignSession(user)
	if err != nil {
		return http.Cookie{}, err
	}
	return http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(sessionLifetime.Seconds()),
	}, nil
}

// ClearedSessionCookie builds an expired session cookie that logs the browser out.
func (m *Manager) ClearedSessionCookie() http.Cookie {
	return http.Cookie{ //nolint:gosec // Secure flag is driven by m.secureCookies
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   m.secureCookies,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	}
}

// SetSessionCookie writes the signed HTTP-only session cookie onto w.
func (m *Manager) SetSessionCookie(w http.ResponseWriter, user SessionUser) error {
	cookie, err := m.NewSessionCookie(user)
	if err != nil {
		return err
	}
	http.SetCookie(w, &cookie) //nolint:gosec // Secure flag is driven by m.secureCookies
	return nil
}

// ClearSessionCookie expires the session cookie.
func (m *Manager) ClearSessionCookie(w http.ResponseWriter) {
	cookie := m.ClearedSessionCookie()
	http.SetCookie(w, &cookie) //nolint:gosec // Secure flag is driven by m.secureCookies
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
	if trimmed == "" || !strings.HasPrefix(trimmed, "/") || strings.HasPrefix(trimmed, "//") || strings.ContainsAny(trimmed, "\r\n\\") {
		return "/"
	}
	return trimmed
}

// BuildOAuthStart creates a signed state + PKCE cookie and returns the provider authorization URL.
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
	verifier := oauth2.GenerateVerifier()
	safeReturn := SanitizeReturnTo(returnTo)

	payload, err := json.Marshal(struct {
		State    string `json:"s"`
		ReturnTo string `json:"r"`
		Verifier string `json:"v"`
		Exp      int64  `json:"e"`
	}{
		State:    state,
		ReturnTo: safeReturn,
		Verifier: verifier,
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

	return cfg.AuthCodeURL(state, oauth2.AccessTypeOnline, oauth2.S256ChallengeOption(verifier)), nil
}

// ValidateOAuthState verifies the callback state query parameter against the signed state cookie.
func (m *Manager) ValidateOAuthState(w http.ResponseWriter, r *http.Request, state string) (OAuthState, error) {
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
		return OAuthState{}, errors.New("missing oauth state cookie")
	}
	encoded, sig, ok := strings.Cut(cookie.Value, ".")
	if !ok || !m.verifySig(encoded, sig) {
		return OAuthState{}, errors.New("invalid oauth state signature")
	}
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return OAuthState{}, fmt.Errorf("decode oauth state: %w", err)
	}
	var parsed struct {
		State    string `json:"s"`
		ReturnTo string `json:"r"`
		Verifier string `json:"v"`
		Exp      int64  `json:"e"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return OAuthState{}, fmt.Errorf("unmarshal oauth state: %w", err)
	}
	if time.Now().Unix() > parsed.Exp || parsed.State == "" || parsed.State != state {
		return OAuthState{}, errors.New("oauth state mismatch or expired")
	}
	return OAuthState{
		ReturnTo: SanitizeReturnTo(parsed.ReturnTo),
		Verifier: parsed.Verifier,
	}, nil
}

// ExchangeOAuth exchanges an authorization code (with PKCE verifier) and fetches the provider profile.
func (m *Manager) ExchangeOAuth(ctx context.Context, provider, code, verifier string) (*OAuthProfile, error) {
	cfg, err := m.oauthConfig(provider)
	if err != nil {
		return nil, err
	}
	oauthCtx := context.WithValue(ctx, oauth2.HTTPClient, m.httpClient)
	opts := make([]oauth2.AuthCodeOption, 0, 1)
	if verifier != "" {
		opts = append(opts, oauth2.VerifierOption(verifier))
	}
	tok, err := cfg.Exchange(oauthCtx, code, opts...)
	if err != nil {
		return nil, fmt.Errorf("exchange %s oauth token: %w", provider, err)
	}

	switch provider {
	case "github":
		profile, err := m.fetchGitHubProfile(ctx, tok.AccessToken)
		if err != nil {
			return nil, err
		}
		profile.TokenType = tok.TokenType
		return profile, nil
	case "google":
		profile, err := m.fetchGoogleProfile(ctx, tok.AccessToken)
		if err != nil {
			return nil, err
		}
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
	type githubUser struct {
		ID        int64  `json:"id"`
		Login     string `json:"login"`
		Name      string `json:"name"`
		Email     string `json:"email"`
		AvatarURL string `json:"avatar_url"`
	}

	var (
		ghUser        githubUser
		verifiedEmail string
	)

	// Fetch /user and /user/emails concurrently so private/verified email resolution adds zero extra RTT.
	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		req, err := http.NewRequestWithContext(gctx, http.MethodGet, "https://api.github.com/user", http.NoBody)
		if err != nil {
			return fmt.Errorf("create github user request: %w", err)
		}
		req.Header.Set("Authorization", "Bearer "+accessToken)
		req.Header.Set("Accept", "application/vnd.github+json")

		resp, err := m.httpClient.Do(req)
		if err != nil {
			return fmt.Errorf("fetch github user: %w", err)
		}
		defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

		if resp.StatusCode != http.StatusOK {
			return fmt.Errorf("github user API returned status %d", resp.StatusCode)
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&ghUser); err != nil {
			return fmt.Errorf("decode github user: %w", err)
		}
		return nil
	})
	g.Go(func() error {
		verifiedEmail = m.fetchGitHubVerifiedEmail(gctx, accessToken)
		return nil
	})

	if err := g.Wait(); err != nil {
		return nil, err
	}

	email := domain.NormalizeEmail(verifiedEmail)
	emailVerified := email != ""
	if email == "" {
		email = domain.NormalizeEmail(ghUser.Email)
	}
	name := strings.TrimSpace(ghUser.Name)
	if name == "" {
		name = ghUser.Login
	}

	return &OAuthProfile{
		Provider:          "github",
		ProviderAccountID: strconv.FormatInt(ghUser.ID, 10),
		Name:              name,
		Email:             email,
		EmailVerified:     emailVerified,
		Image:             ghUser.AvatarURL,
	}, nil
}

func (m *Manager) fetchGitHubVerifiedEmail(ctx context.Context, accessToken string) string {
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
		Sub           string `json:"sub"`
		Name          string `json:"name"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Picture       string `json:"picture"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&gUser); err != nil {
		return nil, fmt.Errorf("decode google userinfo: %w", err)
	}

	email := domain.NormalizeEmail(gUser.Email)
	return &OAuthProfile{
		Provider:          "google",
		ProviderAccountID: gUser.Sub,
		Name:              strings.TrimSpace(gUser.Name),
		Email:             email,
		EmailVerified:     gUser.EmailVerified && email != "",
		Image:             gUser.Picture,
	}, nil
}

func (m *Manager) getMAC() hash.Hash {
	mac, _ := m.macPool.Get().(hash.Hash) //nolint:errcheck // pool only stores hash.Hash
	mac.Reset()
	return mac
}

func (m *Manager) putMAC(mac hash.Hash) {
	m.macPool.Put(mac)
}

func (m *Manager) sign(payload string) string {
	mac := m.getMAC()
	_, _ = mac.Write([]byte(payload)) //nolint:errcheck // hash.Hash.Write never fails
	var sum [sha256.Size]byte
	mac.Sum(sum[:0])
	m.putMAC(mac)
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func (m *Manager) verifySig(payload, sig string) bool {
	if len(sig) != base64.RawURLEncoding.EncodedLen(sha256.Size) {
		return false
	}
	var got [sha256.Size]byte
	n, err := base64.RawURLEncoding.Decode(got[:], []byte(sig))
	if err != nil || n != sha256.Size {
		return false
	}
	mac := m.getMAC()
	_, _ = mac.Write([]byte(payload)) //nolint:errcheck // hash.Hash.Write never fails
	var expected [sha256.Size]byte
	mac.Sum(expected[:0])
	m.putMAC(mac)
	return hmac.Equal(got[:], expected[:])
}
