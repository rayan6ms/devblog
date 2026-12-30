// Package migrate runs idempotent SQL schema migrations against PostgreSQL.
package migrate

import (
	"context"
	"fmt"
	"io"
	"io/fs"
	"os"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/rayan6ms/devblog/apps/api/migrations"
)

// Run applies every unapplied embedded SQL migration in lexical order.
// If the database already contains the Prisma-created tables ("User", "Post",
// "PostTranslation") without _devblog_migrations rows, those baseline files are
// recorded as already applied without re-running DDL.
func Run(ctx context.Context, databaseURL string, out io.Writer) error {
	if out == nil {
		out = os.Stdout
	}
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return fmt.Errorf("parse postgres URL for migrations: %w", err)
	}
	cfg.MaxConns = 1
	cfg.MinConns = 0

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return fmt.Errorf("connect postgres for migrations: %w", err)
	}
	defer pool.Close()

	const ensureTableSQL = `
		CREATE TABLE IF NOT EXISTS "_devblog_migrations" (
			"name" TEXT PRIMARY KEY,
			"applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`
	if _, execErr := pool.Exec(ctx, ensureTableSQL); execErr != nil {
		return fmt.Errorf("create migrations table: %w", execErr)
	}

	entries, err := fs.ReadDir(migrations.Files, ".")
	if err != nil {
		return fmt.Errorf("read embedded migrations: %w", err)
	}
	var names []string
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".sql") {
			names = append(names, entry.Name())
		}
	}
	sort.Strings(names)

	// Detect pre-existing Prisma schema per migration so baseline files are marked applied cleanly.
	hasUserTable, err := tableExists(ctx, pool, "User")
	if err != nil {
		return err
	}
	hasPostStatusColumn, err := columnExists(ctx, pool, "Post", "status")
	if err != nil {
		return err
	}
	hasPostTranslationsTable, err := tableExists(ctx, pool, "PostTranslation")
	if err != nil {
		return err
	}

	appliedCount := 0
	for _, name := range names {
		var alreadyApplied bool
		if scanErr := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM "_devblog_migrations" WHERE "name" = $1)`, name).Scan(&alreadyApplied); scanErr != nil {
			return fmt.Errorf("check migration %s: %w", name, scanErr)
		}
		if alreadyApplied {
			continue
		}

		isBaselined := (name == "001_init.sql" && hasUserTable) ||
			(name == "002_post_authoring_upgrade.sql" && hasPostStatusColumn) ||
			(name == "003_post_translations.sql" && hasPostTranslationsTable)
		if isBaselined {
			if _, markErr := pool.Exec(ctx, `INSERT INTO "_devblog_migrations" ("name") VALUES ($1) ON CONFLICT DO NOTHING`, name); markErr != nil {
				return fmt.Errorf("baseline migration %s: %w", name, markErr)
			}
			_, _ = fmt.Fprintf(out, "baselined %s (existing schema detected)\n", name) //nolint:errcheck // CLI output
			continue
		}

		sqlBytes, readErr := fs.ReadFile(migrations.Files, name)
		if readErr != nil {
			return fmt.Errorf("read migration %s: %w", name, readErr)
		}

		tx, txErr := pool.Begin(ctx)
		if txErr != nil {
			return fmt.Errorf("begin migration %s: %w", name, txErr)
		}
		if _, execErr := tx.Exec(ctx, string(sqlBytes)); execErr != nil {
			_ = tx.Rollback(context.WithoutCancel(ctx)) //nolint:errcheck // rollback on failed migration
			return fmt.Errorf("apply migration %s: %w", name, execErr)
		}
		if _, markErr := tx.Exec(ctx, `INSERT INTO "_devblog_migrations" ("name") VALUES ($1)`, name); markErr != nil {
			_ = tx.Rollback(context.WithoutCancel(ctx)) //nolint:errcheck // rollback on failed migration
			return fmt.Errorf("record migration %s: %w", name, markErr)
		}
		if commitErr := tx.Commit(ctx); commitErr != nil {
			return fmt.Errorf("commit migration %s: %w", name, commitErr)
		}
		_, _ = fmt.Fprintf(out, "applied %s\n", name) //nolint:errcheck // CLI output
		appliedCount++
	}

	if appliedCount == 0 {
		_, _ = fmt.Fprintln(out, "database schema is up to date") //nolint:errcheck // CLI output
	}
	return nil
}

func tableExists(ctx context.Context, pool *pgxpool.Pool, tableName string) (bool, error) {
	var exists bool
	const q = `SELECT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)`
	if err := pool.QueryRow(ctx, q, tableName).Scan(&exists); err != nil {
		return false, fmt.Errorf("check table %s: %w", tableName, err)
	}
	return exists, nil
}

func columnExists(ctx context.Context, pool *pgxpool.Pool, tableName, columnName string) (bool, error) {
	var exists bool
	const q = `SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2)`
	if err := pool.QueryRow(ctx, q, tableName, columnName).Scan(&exists); err != nil {
		return false, fmt.Errorf("check column %s.%s: %w", tableName, columnName, err)
	}
	return exists, nil
}
