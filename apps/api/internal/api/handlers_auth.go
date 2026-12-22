package api

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"net/url"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/go-chi/chi/v5"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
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
	ID       string `json:"id"`
	Email    string `json:"email"`
	Name     string `json:"name"`
	Slug     string `json:"slug"`
	Username string `json:"username"`
}

func (s *Server) registerAuthRoutes() {
	type SessionOutput struct {
		Body SessionResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getAuthSession",
		Method:      http.MethodGet,
		Path:        "/api/auth/session",
		Summary:     "Get current authentication session",
		Tags:        []string{"Auth"},
	}, func(ctx context.Context, _ *struct{}) (*SessionOutput, error) {
		user := auth.UserFromContext(ctx)
		out := &SessionOutput{}
		out.Body = SessionResponse{
			Authenticated: user != nil,
			User:          user,
			Providers:     s.auth.EnabledProviders(),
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
		row, err := s.store.FindAuthUserByEmail(ctx, email)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error401Unauthorized("Invalid email or password.")
			}
			return nil, huma.Error500InternalServerError("Unable to sign in right now.", err)
		}
		if !domain.VerifyPassword(input.Body.Password, row.PasswordHash) {
			return nil, huma.Error401Unauthorized("Invalid email or password.")
		}

		sessionUser := store.BuildSessionUser(row)
		token, err := s.auth.SignSession(sessionUser)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to create session.", err)
		}

		out := &LoginOutput{
			SetCookie: http.Cookie{ //nolint:gosec // Secure is true in HTTPS deployments and false on localhost dev
				Name:     auth.SessionCookieName,
				Value:    token,
				Path:     "/",
				HttpOnly: true,
				Secure:   s.cfg.SecureCookies,
				SameSite: http.SameSiteLaxMode,
				MaxAge:   30 * 24 * 3600,
			},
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
			return nil, huma.Error500InternalServerError("Unable to hash password.", err)
		}
		row, err := s.store.RegisterUser(ctx, name, email, hash)
		if err != nil {
			if errors.Is(err, store.ErrConflict) {
				return nil, huma.Error409Conflict("An account with this email already exists.")
			}
			return nil, huma.Error500InternalServerError("Unable to register account.", err)
		}

		sessionUser := store.BuildSessionUser(row)
		token, err := s.auth.SignSession(sessionUser)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to create session.", err)
		}

		out := &RegisterOutput{
			SetCookie: http.Cookie{ //nolint:gosec // Secure is true in HTTPS deployments and false on localhost dev
				Name:     auth.SessionCookieName,
				Value:    token,
				Path:     "/",
				HttpOnly: true,
				Secure:   s.cfg.SecureCookies,
				SameSite: http.SameSiteLaxMode,
				MaxAge:   30 * 24 * 3600,
			},
			Body: RegisteredUserResponse{
				ID:       row.ID,
				Email:    row.Email,
				Name:     row.Name,
				Slug:     row.Slug,
				Username: row.Username,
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
			SetCookie: http.Cookie{ //nolint:gosec // Secure is true in HTTPS deployments and false on localhost dev
				Name:     auth.SessionCookieName,
				Value:    "",
				Path:     "/",
				HttpOnly: true,
				Secure:   s.cfg.SecureCookies,
				SameSite: http.SameSiteLaxMode,
				MaxAge:   -1,
			},
		}
		out.Body.OK = true
		return out, nil
	})

	// Browser OAuth redirect endpoints (supports both NextAuth-compatible /api/auth/callback/{provider}
	// so existing Google/GitHub OAuth dashboard settings require zero changes, and /api/auth/oauth/{provider}/callback).
	s.router.Get("/api/auth/oauth/{provider}", s.handleOAuthStart)
	s.router.Get("/api/auth/callback/{provider}", s.handleOAuthCallback)
	s.router.Get("/api/auth/oauth/{provider}/callback", s.handleOAuthCallback)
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

	returnTo, err := s.auth.ValidateOAuthState(w, r, state)
	if err != nil || code == "" || s.store == nil {
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthCallback", http.StatusFound)
		return
	}

	profile, err := s.auth.ExchangeOAuth(r.Context(), provider, code)
	if err != nil {
		s.logger.Warn("oauth exchange failed", "provider", provider, "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthExchange", http.StatusFound)
		return
	}

	row, err := s.store.UpsertOAuthUser(r.Context(), profile)
	if err != nil {
		s.logger.Error("oauth user upsert failed", "provider", provider, "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=OAuthAccount", http.StatusFound)
		return
	}

	sessionUser := store.BuildSessionUser(row)
	if err := s.auth.SetSessionCookie(w, sessionUser); err != nil {
		s.logger.Error("failed to set oauth session cookie", "error", err)
		http.Redirect(w, r, s.auth.SiteURL()+"/login?error=SessionError", http.StatusFound)
		return
	}

	target := s.auth.SiteURL() + auth.SanitizeReturnTo(returnTo)
	if _, err := url.Parse(target); err != nil {
		target = s.auth.SiteURL() + "/"
	}
	http.Redirect(w, r, target, http.StatusFound) //nolint:gosec // target is anchored to configured SiteURL and SanitizeReturnTo
}
