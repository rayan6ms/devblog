// Command api runs the DevBlog Go backend server, OpenAPI exporter, or post publisher CLI.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/rayan6ms/devblog/apps/api/internal/api"
	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/migrate"
	"github.com/rayan6ms/devblog/apps/api/internal/publish"
	"github.com/rayan6ms/devblog/apps/api/internal/storage"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	cmd := "serve"
	var rest []string
	if len(args) > 0 && args[0][0] != '-' {
		cmd = args[0]
		rest = args[1:]
	} else {
		rest = args
	}

	switch cmd {
	case "serve":
		return runServe()
	case "openapi":
		return runOpenAPI()
	case "migrate":
		return runMigrate()
	case "publish":
		return runPublish(rest)
	default:
		return fmt.Errorf("unknown subcommand %q (expected serve, migrate, openapi, or publish)", cmd)
	}
}

func runMigrate() error {
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	cfg := config.Load()
	if cfg.DatabaseURL == "" {
		return errors.New("DATABASE_URL is required")
	}
	return migrate.Run(ctx, cfg.DatabaseURL, os.Stdout)
}

func runOpenAPI() error {
	cfg := config.Load()
	srv := api.NewServer(cfg, nil, auth.NewManager(cfg), nil, slog.Default())
	spec, err := srv.OpenAPIJSON()
	if err != nil {
		return fmt.Errorf("generate openapi spec: %w", err)
	}
	_, err = os.Stdout.Write(append(spec, '\n'))
	return err
}

func runPublish(args []string) error {
	fs := flag.NewFlagSet("publish", flag.ContinueOnError)
	dryRun := fs.Bool("dry-run", false, "Validate bundle without uploading or writing to Postgres")
	reupload := fs.Bool("reupload", false, "Ignore .uploaded.json cache and upload images fresh")
	viaAPI := fs.Bool("via-api", false, "Upload images through live /api/upload using DEVBLOG_EMAIL and DEVBLOG_PASSWORD")
	statusOverride := fs.String("status", "", "Override post status (draft|pending_review|published)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() < 1 {
		return errors.New("usage: api publish [--dry-run] [--reupload] [--via-api] [--status ...] <bundle-dir>")
	}

	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	cfg := config.Load()
	if cfg.DatabaseURL == "" {
		return errors.New("DATABASE_URL is required")
	}
	db, err := store.NewWithOptions(ctx, cfg.DatabaseURL, cfg.OwnerEmail, store.Options{
		MaxConns: 1,
	})
	if err != nil {
		return err
	}
	defer db.Close()

	var media storage.Store
	if *viaAPI {
		media, err = storage.NewAPIStore(cfg.SiteURL, os.Getenv("DEVBLOG_EMAIL"), os.Getenv("DEVBLOG_PASSWORD"))
	} else {
		media, err = storage.New(ctx, cfg)
	}
	if err != nil {
		return err
	}

	return publish.Run(ctx, cfg, db, media, publish.Options{
		BundleDir:      fs.Arg(0),
		DryRun:         *dryRun,
		Reupload:       *reupload,
		StatusOverride: *statusOverride,
		Out:            os.Stdout,
	})
}

func runServe() error {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	cfg := config.Load()

	if cfg.AuthSecret == "" {
		if cfg.SecureCookies || os.Getenv("VERCEL") != "" {
			return errors.New("AUTH_SECRET is required in HTTPS/production deployments")
		}
		logger.Warn("AUTH_SECRET is not set; using ephemeral signing secret for local development")
	} else if (cfg.SecureCookies || os.Getenv("VERCEL") != "") && len(cfg.AuthSecret) < 32 {
		return errors.New("AUTH_SECRET must be at least 32 bytes in HTTPS/production deployments")
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	var db *store.Store
	if cfg.DatabaseURL != "" {
		var err error
		db, err = store.NewWithOptions(ctx, cfg.DatabaseURL, cfg.OwnerEmail, store.Options{
			MaxConns:   cfg.DBMaxConns,
			Serverless: cfg.IsServerless,
			SkipPing:   cfg.IsServerless,
		})
		if err != nil {
			return fmt.Errorf("connect database: %w", err)
		}
		defer db.Close()
		logger.Info("connected to PostgreSQL", "serverless", cfg.IsServerless)
	} else {
		logger.Warn("DATABASE_URL not set; starting API in degraded mode")
	}

	media, err := storage.New(ctx, cfg)
	if err != nil {
		return fmt.Errorf("init storage: %w", err)
	}

	srv := api.NewServer(cfg, db, auth.NewManager(cfg), media, logger)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("devblog Go API listening", "addr", httpSrv.Addr, "siteURL", cfg.SiteURL)
		if serveErr := httpSrv.ListenAndServe(); serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
			errCh <- serveErr
		}
		close(errCh)
	}()

	select {
	case <-ctx.Done():
		logger.Info("shutting down gracefully")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return httpSrv.Shutdown(shutdownCtx)
	case serveErr := <-errCh:
		return serveErr
	}
}
