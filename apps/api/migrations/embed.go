// Package migrations embeds the SQL schema migrations for PostgreSQL.
package migrations

import "embed"

// Files holds all ordered .sql schema migration files.
//
//go:embed *.sql
var Files embed.FS
