package api

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/go-chi/chi/v5"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

const (
	loginIPLimit          = 10
	loginIPEmailLimit     = 5
	loginEmailGlobalLimit = 25
	loginRateWindow       = 5 * time.Minute
	registerIPLimit       = 5
	registerRateWindow    = 15 * time.Minute
)

// SessionResponse represents the authenticated user state returned by /api/auth/session.
type SessionResponse struct {
	Authenticated bool              `json:"authenticated"`
	User          *auth.SessionUser `json:"user"`
	Providers     []string          `json:"providers"`
}

// LoginRequest is the credentials login body.
type LoginRequest struct {
	Email    string `json:"email" minLength:"3" maxLength:"254"`
	Password string `json:"password" minLength:"1" maxLength:"128"`
}

// RegisterRequest is the account registration body.
type RegisterRequest struct {
	Name     string `json:"name" minLength:"2" maxLength:"60"`
	Email    string `json:"email" minLength:"3" maxLength:"254"`
	Password string `json:"password" minLength:"8" maxLength:"128"`
}

// RegisteredUserResponse is returned by POST /api/auth/register.
type RegisteredUserResponse struct {
	ID       string          `json:"id"`
	Email    string          `json:"email"`
	Name     string          `json:"name"`
	Slug     string          `json:"slug"`
	Username string          `json:"username"`
	Session  SessionResponse `json:"session"`
}

func (s *Server) registerAuthRoutes() {
	type SessionOutput struct {
		CacheControl string `header:"Cache-Control"`
		Vary         string `header:"Vary"`
		Body         SessionResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getAuthSession",
		Method:      http.MethodGet,
		Path:        "/api/auth/session",
		Summary:     "Get current authentication session",
		Tags:        []string{"Auth"},
	}, func(ctx context.Context, _ *struct{}) (*SessionOutput, error) {
		user := auth.UserFromContext(ctx)
		out := &SessionOutput{
			CacheControl: "private, no-store",
			Vary:         "Cookie",
			Body: SessionResponse{
				Authenticated: user != nil,
				User:          user,
				Providers:     s.auth.EnabledProviders(),
			},
		}
		return out, nil
	})

	type LoginInput struct {
		Body LoginRequest
	}
	type LoginOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
		Body      SessionResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "loginWithCredentials",
		Method:      http.MethodPost,
		Path:        "/api/auth/login",
		Summary:     "Sign in with email and password",
		Tags:        []string{"Auth"},
	}, func(ctx context.Context, input *LoginInput) (*LoginOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		email := domain.NormalizeEmail(input.Body.Email)
		if _, err := mail.ParseAddress(email); err != nil {
			return nil, huma.Error400BadRequest("Enter a valid email address.")
		}
		if err := s.enforceLoginRateLimit(ctx, email); err != nil {
			return nil, err
		}

		row, err := s.store.FindAuthUserByEmail(ctx, email)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				domain.VerifyPasswordDummy(input.Body.Password)
				return nil, huma.Error401Unauthorized("Invalid email or password.")
			}
			return nil, s.internalError("Unable to sign in right now.", err)
		}
		if !domain.VerifyPassword(input.Body.Password, row.PasswordHash) {
			return nil, huma.Error401Unauthorized("Invalid email or password.")
		}

		sessionUser := store.BuildSessionUser(row, s.auth.PasswordVersion(row.PasswordHash))
		cookie, err := s.auth.NewSessionCookie(sessionUser)
		if err != nil {
			return nil, s.internalError("Unable to create session.", err)
		}

		out := &LoginOutput{
			SetCookie: cookie,
			Body: SessionResponse{
				Authenticated: true,
				User:          &sessionUser,
				Providers:     s.auth.EnabledProviders(),
			},
		}
		return out, nil
	})

	type RegisterInput struct {
		Body RegisterRequest
	}
	type RegisterOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
		Body      RegisteredUserResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID:   "registerAccount",
		Method:        http.MethodPost,
		Path:          "/api/auth/register",
		DefaultStatus: http.StatusCreated,
		Summary:       "Create a new account with email and password",
		Tags:          []string{"Auth"},
	}, func(ctx context.Context, input *RegisterInput) (*RegisterOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		if err := s.enforceRegisterRateLimit(ctx); err != nil {
			return nil, err
		}
		name := strings.TrimSpace(input.Body.Name)
		email := domain.NormalizeEmail(input.Body.Email)
		if len(name) < 2 || len(name) > 60 {
			return nil, huma.Error400BadRequest("Name must be between 2 and 60 characters.")
		}
		if _, err := mail.ParseAddress(email); err != nil {
			return nil, huma.Error400BadRequest("Enter a valid email address.")
		}
		if len(input.Body.Password) < 8 {
			return nil, huma.Error400BadRequest("Password must be at least 8 characters.")
		}

		hash, err := domain.HashPassword(input.Body.Password)
		if err != nil {
			return nil, s.internalError("Unable to hash password.", err)
		}
		row, err := s.store.RegisterUser(ctx, name, email, hash)
		if err != nil {
			if errors.Is(err, store.ErrConflict) {
				return nil, huma.Error409Conflict("An account with this email already exists.")
			}
			return nil, s.internalError("Unable to register account.", err)
		}

		sessionUser := store.BuildSessionUser(row, s.auth.PasswordVersion(row.PasswordHash))
		cookie, err := s.auth.NewSessionCookie(sessionUser)
		if err != nil {
			return nil, s.internalError("Unable to create session.", err)
		}

		out := &RegisterOutput{
			SetCookie: cookie,
			Body: RegisteredUserResponse{
				ID:       row.ID,
				Email:    row.Email,
				Name:     row.Name,
				Slug:     row.Slug,
				Username: row.Username,
				Session: SessionResponse{
					Authenticated: true,
					User:          &sessionUser,
					Providers:     s.auth.EnabledProviders(),
				},
			},
		}
		return out, nil
	})

	type LogoutOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
		Body      struct {
			OK bool `json:"ok"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "logoutSession",
		Method:      http.MethodPost,
		Path:        "/api/auth/logout",
		Summary:     "Clear the current authentication session",
		Tags:        []string{"Auth"},
	}, func(_ context.Context, _ *struct{}) (*LogoutOutput, error) {
		out := &LogoutOutput{
			SetCookie: s.auth.ClearedSessionCookie(),
		}
		out.Body.OK = true
		return out, nil
	})

	// Browser OAuth redirect endpoints (/api/auth/callback/{provider} matches configured OAuth dashboards).
	s.router.Get("/api/auth/oauth/{provider}", s.handleOAuthStart)
	s.router.Get("/api/auth/callback/{provider}", s.handleOAuthCallback)
}

func (s *Server) enforceLoginRateLimit(ctx context.Context, email string) error {
	if s.authLimiter == nil {
		return nil
	}
	ip := clientIPFromContext(ctx)
	if allowed, retryAfter := s.authLimiter.Allow("login:ip:"+ip, loginIPLimit, loginRateWindow); !allowed {
		return rateLimitedError(retryAfter)
	}
	if allowed, retryAfter := s.authLimiter.Allow("login:ip-email:"+ip+":"+email, loginIPEmailLimit, loginRateWindow); !allowed {
		return rateLimitedError(retryAfter)
	}
	if allowed, retryAfter := s.authLimiter.Allow("login:email:"+email, loginEmailGlobalLimit, loginRateWindow); !allowed {
		return rateLimitedError(retryAfter)
	}
	return nil
}

func (s *Server) enforceRegisterRateLimit(ctx context.Context) error {
	if s.authLimiter == nil {
		return nil
	}
	ip := clientIPFromContext(ctx)
	if allowed, retryAfter := s.authLimiter.Allow("register:ip:"+ip, registerIPLimit, registerRateWindow); !allowed {
		return rateLimitedError(retryAfter)
	}
	return nil
}

func rateLimitedError(retryAfter time.Duration) error {
	secs := max(1, int(retryAfter.Seconds()))
	err := huma.Error429TooManyRequests("Too many attempts. Please wait a moment and try again.")
	return huma.ErrorWithHeaders(err, http.Header{
		"Retry-After": []string{strconv.Itoa(secs)},
	})
}

func (s *Server) handleOAuthStart(w http.ResponseWriter, r *http.Request) {
	provider := strings.ToLower(chi.URLParam(r, "provider"))
	returnTo := r.URL.Query().Get("callbackUrl")
	if returnTo == "" {
		returnTo = r.URL.Query().Get("returnTo")
	}
	authURL, err := s.auth.BuildOAuthStart(w, provider, returnTo)
	if err != nil {
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthNotConfigured", http.StatusFound)
		return
	}
	http.Redirect(w, r, authURL, http.StatusFound) //nolint:gosec // authURL comes from configured oauth2.Config endpoints
}

func (s *Server) handleOAuthCallback(w http.ResponseWriter, r *http.Request) {
	provider := strings.ToLower(chi.URLParam(r, "provider"))
	state := r.URL.Query().Get("state")
	code := r.URL.Query().Get("code")

	oauthState, err := s.auth.ValidateOAuthState(w, r, state)
	if err != nil || code == "" || s.store == nil {
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthCallback", http.StatusFound)
		return
	}

	profile, err := s.auth.ExchangeOAuth(r.Context(), provider, code, oauthState.Verifier)
	if err != nil {
		s.logger.Warn("oauth exchange failed", "provider", provider, "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthExchange", http.StatusFound)
		return
	}

	row, err := s.store.UpsertOAuthUser(r.Context(), profile)
	if err != nil {
		if errors.Is(err, store.ErrEmailAccountExists) {
			http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthAccountConflict", http.StatusFound)
			return
		}
		s.logger.Error("oauth user upsert failed", "provider", provider, "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthAccount", http.StatusFound)
		return
	}

	sessionUser := store.BuildSessionUser(row, s.auth.PasswordVersion(row.PasswordHash))
	if err := s.auth.SetSessionCookie(w, sessionUser); err != nil {
		s.logger.Error("failed to set oauth session cookie", "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=SessionError", http.StatusFound)
		return
	}

	target := s.auth.SiteURL() + auth.SanitizeReturnTo(oauthState.ReturnTo)
	if _, err := url.Parse(target); err != nil {
		target = s.auth.SiteURL() + "/"
	}
	http.Redirect(w, r, target, http.StatusFound) //nolint:gosec // target is anchored to configured SiteURL and SanitizeReturnTo
}
