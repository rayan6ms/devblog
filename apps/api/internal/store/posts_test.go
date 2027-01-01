package store

import (
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestApplyPoolConfigDefaults(t *testing.T) {
	base, err := pgxpool.ParseConfig("postgres://user:pass@localhost:5432/devblog")
	if err != nil {
		t.Fatalf("parse base config: %v", err)
	}

	serverlessCfg := base.Copy()
	applyPoolConfig(serverlessCfg, Options{Serverless: true})
	if serverlessCfg.MaxConns != 2 || serverlessCfg.MinConns != 0 || serverlessCfg.MaxConnIdleTime != 15*time.Second {
		t.Fatalf("unexpected serverless pool config: max=%d min=%d idle=%v",
			serverlessCfg.MaxConns, serverlessCfg.MinConns, serverlessCfg.MaxConnIdleTime)
	}

	serverCfg := base.Copy()
	applyPoolConfig(serverCfg, Options{})
	if serverCfg.MaxConns != 8 || serverCfg.MinConns != 0 || serverCfg.MaxConnIdleTime != 2*time.Minute {
		t.Fatalf("unexpected server pool config: max=%d min=%d idle=%v",
			serverCfg.MaxConns, serverCfg.MinConns, serverCfg.MaxConnIdleTime)
	}

	cliCfg := base.Copy()
	applyPoolConfig(cliCfg, Options{MaxConns: 1})
	if cliCfg.MaxConns != 1 || cliCfg.MinConns != 0 {
		t.Fatalf("unexpected cli pool config: max=%d min=%d", cliCfg.MaxConns, cliCfg.MinConns)
	}
}

func TestSortRecentPostsUsesPublishDateFirst(t *testing.T) {
	posts := []PostListItem{
		{
			ID:        "old-viewed",
			Slug:      "camlet",
			Date:      "2026-05-27T15:11:54Z",
			UpdatedAt: "2026-12-14T07:57:13Z",
		},
		{
			ID:        "mid",
			Slug:      "pangen",
			Date:      "2026-12-10T15:32:31Z",
			UpdatedAt: "2026-12-10T15:32:31Z",
		},
		{
			ID:        "newest",
			Slug:      "clicky",
			Date:      "2026-12-10T16:13:03Z",
			UpdatedAt: "2026-12-10T16:13:03Z",
		},
	}

	sorted := sortRecentPosts(posts)
	want := []string{"clicky", "pangen", "camlet"}
	for i, slug := range want {
		if sorted[i].Slug != slug {
			t.Fatalf("index %d: got %q, want %q", i, sorted[i].Slug, slug)
		}
	}
	if posts[0].Slug != "camlet" {
		t.Fatalf("sortRecentPosts mutated input slice: got %q at index 0", posts[0].Slug)
	}
	if !isSortedRecent(sorted) {
		t.Fatalf("expected sorted slice to pass isSortedRecent")
	}
	alreadySorted := sortRecentPosts(sorted)
	for i, slug := range want {
		if alreadySorted[i].Slug != slug {
			t.Fatalf("already-sorted index %d: got %q, want %q", i, alreadySorted[i].Slug, slug)
		}
	}
}
