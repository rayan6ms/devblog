// Package api wires the Chi HTTP router, Huma v2 OpenAPI endpoints, auth middleware, and feeds.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/storage"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

// Server bundles all dependencies required by the DevBlog HTTP API.
type Server struct {
	cfg         config.Config
	store       *store.Store
	auth        *auth.Manager
	storage     storage.Store
	logger      *slog.Logger
	router      chi.Router
	humaAPI     huma.API
	authLimiter *authRateLimiter
}

// NewServer initializes the Chi router, middleware, and Huma v2 OpenAPI routes.
func NewServer(cfg config.Config, dbStore *store.Store, authMgr *auth.Manager, media storage.Store, logger *slog.Logger) *Server {
	if logger == nil {
		logger = slog.Default()
	}
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(gzipMiddleware)
	r.Use(corsMiddleware(cfg.CORSAllowedOrigins))
	r.Use(csrfOriginMiddleware(cfg.CORSAllowedOrigins))
	r.Use(clientIPMiddleware)

	s := &Server{
		cfg:         cfg,
		store:       dbStore,
		auth:        authMgr,
		storage:     media,
		logger:      logger,
		router:      r,
		authLimiter: newAuthRateLimiter(),
	}

	r.Use(s.sessionMiddleware)

	humaCfg := huma.DefaultConfig("DevBlog API", "2.0.0")
	humaCfg.Info.Description = "Go 1.27 + Huma v2 backend powering the TanStack Start DevBlog application."
	humaCfg.Servers = []*huma.Server{
		{URL: cfg.PublicAPIURL},
	}
	s.humaAPI = humachi.New(r, humaCfg)

	s.registerHealthRoutes()
	s.registerAuthRoutes()
	s.registerPostRoutes()
	s.registerSocialRoutes()
	s.registerFeedRoutes()

	return s
}

// Handler returns the root http.Handler.
func (s *Server) Handler() http.Handler {
	return s.router
}

// OpenAPIJSON serializes the generated OpenAPI 3.1 specification as indented JSON.
func (s *Server) OpenAPIJSON() ([]byte, error) {
	return json.MarshalIndent(s.humaAPI.OpenAPI(), "", "  ")
}

func (s *Server) registerHealthRoutes() {
	type HealthOutput struct {
		Body struct {
			Status string `json:"status"`
			DB     string `json:"db"`
		}
	}

	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getHealth",
		Method:      http.MethodGet,
		Path:        "/healthz",
		Summary:     "Health check",
		Tags:        []string{"System"},
	}, func(ctx context.Context, _ *struct{}) (*HealthOutput, error) {
		out := &HealthOutput{}
		out.Body.Status = "ok"
		out.Body.DB = "unconfigured"
		if s.store != nil {
			if err := s.store.Ping(ctx); err != nil {
				s.logger.Error("health check database ping failed", "error", err)
				return nil, huma.Error503ServiceUnavailable("database unavailable")
			}
			out.Body.DB = "ok"
		}
		return out, nil
	})
}

func (s *Server) sessionMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := s.auth.ReadSession(r)
		if user != nil && s.store != nil && time.Now().Unix()-user.SyncedAt > int64(auth.RefreshInterval.Seconds()) {
			refreshed, err := s.store.FindAuthUserByID(r.Context(), user.ID)
			if err == nil {
				expectedPV := s.auth.PasswordVersion(refreshed.PasswordHash)
				if (user.PasswordVer != "" && user.PasswordVer != expectedPV) ||
					(user.PasswordVer == "" && expectedPV != auth.NoPasswordVersion) {
					// Password was changed or set elsewhere; invalidate stale session cookie.
					user = nil
					s.auth.ClearSessionCookie(w)
				} else {
					nextUser := store.BuildSessionUser(refreshed, expectedPV)
					user = &nextUser
					if cookieErr := s.auth.SetSessionCookie(w, nextUser); cookieErr != nil {
						s.logger.Warn("failed to refresh session cookie", "error", cookieErr)
					}
				}
			} else if errors.Is(err, store.ErrNotFound) {
				user = nil
				s.auth.ClearSessionCookie(w)
			}
		}
		ctx := auth.WithUser(r.Context(), user)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func clientIPMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := withClientIP(r.Context(), extractClientIP(r))
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func corsMiddleware(allowedOrigins []string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := strings.TrimRight(r.Header.Get("Origin"), "/")
			if origin != "" && slices.Contains(allowedOrigins, origin) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Devblog-Locale")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
				w.Header().Set("Vary", "Origin")
			}
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// csrfOriginMiddleware rejects cross-site state-changing API requests.
func csrfOriginMiddleware(allowedOrigins []string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				next.ServeHTTP(w, r)
				return
			}

			if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
				origin := strings.TrimRight(r.Header.Get("Origin"), "/")
				if origin == "" || !slices.Contains(allowedOrigins, origin) {
					writeJSONError(w, http.StatusForbidden, "Cross-site request blocked.")
					return
				}
			}

			if origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/"); origin != "" {
				if !slices.Contains(allowedOrigins, origin) && !originMatchesHost(origin, r.Host) {
					writeJSONError(w, http.StatusForbidden, "Invalid request origin.")
					return
				}
			}

			next.ServeHTTP(w, r)
		})
	}
}

func originMatchesHost(origin, host string) bool {
	if host == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil {
		return false
	}
	return strings.EqualFold(parsed.Host, host)
}

func (s *Server) internalError(message string, err error) error {
	if err != nil {
		s.logger.Error(message, "error", err)
	}
	return huma.Error500InternalServerError(message)
}

func requireUser(ctx context.Context) (*auth.SessionUser, error) {
	user := auth.UserFromContext(ctx)
	if user == nil || user.ID == "" {
		return nil, huma.Error401Unauthorized("Unauthorized")
	}
	return user, nil
}
