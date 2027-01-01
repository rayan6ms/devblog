package store

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/rayan6ms/devblog/apps/api/internal/cache"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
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
	if serverlessCfg.ConnConfig.StatementCacheCapacity != 64 || serverlessCfg.ConnConfig.DescriptionCacheCapacity != 64 {
		t.Fatalf("expected bounded statement/description caches (64), got stmt=%d desc=%d",
			serverlessCfg.ConnConfig.StatementCacheCapacity, serverlessCfg.ConnConfig.DescriptionCacheCapacity)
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

func TestBuildHomePageCatalogsShelvesAndPersonalization(t *testing.T) {
	posts := []PostListItem{
		{ID: "p1", Slug: "p1", Date: "2026-12-10T10:00:00Z", UpdatedAt: "2026-12-10T10:00:00Z", Views: 50, MainTag: "go", AuthorID: "a1"},
		{ID: "p2", Slug: "p2", Date: "2026-12-09T10:00:00Z", UpdatedAt: "2026-12-09T10:00:00Z", Views: 20, MainTag: "rust", AuthorID: "a1"},
		{ID: "p3", Slug: "p3", Date: "2026-12-08T10:00:00Z", UpdatedAt: "2026-12-08T10:00:00Z", Views: 10, MainTag: "web", AuthorID: "a2"},
		{ID: "p4", Slug: "p4", Date: "2026-12-07T10:00:00Z", UpdatedAt: "2026-12-07T10:00:00Z", Views: 300, MainTag: "go", AuthorID: "a1"},
		{ID: "p5", Slug: "p5", Date: "2026-12-06T10:00:00Z", UpdatedAt: "2026-12-06T10:00:00Z", Views: 150, MainTag: "rust", AuthorID: "a3"},
		{ID: "p6", Slug: "p6", Date: "2026-12-05T10:00:00Z", UpdatedAt: "2026-12-05T10:00:00Z", Views: 80, MainTag: "css", AuthorID: "a2"},
		{ID: "p7", Slug: "p7", Date: "2026-12-04T10:00:00Z", UpdatedAt: "2026-12-04T10:00:00Z", Views: 400, MainTag: "zig", AuthorID: "a4"},
		{ID: "p8", Slug: "p8", Date: "2026-12-03T10:00:00Z", UpdatedAt: "2026-12-03T10:00:00Z", Views: 250, MainTag: "rust", AuthorID: "a3"},
		{ID: "p9", Slug: "p9", Date: "2026-12-02T10:00:00Z", UpdatedAt: "2026-12-02T10:00:00Z", Views: 5, MainTag: "rust", AuthorID: "a3"},
	}
	recentViews := map[string]int{
		"p5": 99,
		"p2": 50,
		"p7": 25,
	}

	anon := buildHomePageCatalogs(posts, recentViews, nil)
	if len(anon.Recent) != 3 || anon.Recent[0].ID != "p1" || anon.Recent[2].ID != "p3" {
		t.Fatalf("unexpected recent shelf: %+v", anon.Recent)
	}
	if len(anon.Trending) != 6 || anon.Trending[0].ID != "p5" || anon.Trending[1].ID != "p2" {
		t.Fatalf("unexpected trending shelf: %+v", anon.Trending)
	}
	if len(anon.Popular) != 3 || anon.Popular[0].ID != "p7" || anon.Popular[1].ID != "p4" {
		t.Fatalf("unexpected popular shelf: %+v", anon.Popular)
	}
	if len(anon.Recommended) != 5 {
		t.Fatalf("expected 5 anonymous recommendations, got %d", len(anon.Recommended))
	}
	for _, rec := range anon.Recommended {
		if rec.ID == "p1" || rec.ID == "p2" || rec.ID == "p3" {
			t.Fatalf("recent post %s should be excluded from recommendations", rec.ID)
		}
	}

	sig := &recommendationSignals{
		hasSignals:    true,
		authorWeights: map[string]float64{"a3": 50},
		tagWeights:    map[string]float64{"rust": 50},
		excludedIDs:   map[string]struct{}{"p5": {}},
	}
	personalized := buildHomePageCatalogs(posts, recentViews, sig)
	if len(personalized.Recommended) != 5 {
		t.Fatalf("expected 5 personalized recommendations, got %d", len(personalized.Recommended))
	}
	if personalized.Recommended[0].ID != "p8" {
		t.Fatalf("expected p8 first for rust/a3 signals, got %s", personalized.Recommended[0].ID)
	}
}

func TestBuildTagCatalogCountsAndOrdersTags(t *testing.T) {
	posts := []PostListItem{
		{ID: "p1", MainTag: "Go", Tags: []string{"go", "Backend", "  "}},
		{ID: "p2", MainTag: "Rust", Tags: []string{"Backend", "Systems"}},
		{ID: "p3", MainTag: "go", Tags: []string{"CLI"}},
	}

	catalog := buildTagCatalog(posts)
	if len(catalog.MainTags) != 2 {
		t.Fatalf("expected 2 deduplicated main tags, got %+v", catalog.MainTags)
	}
	if catalog.MainTags[0].Slug != "go" || catalog.MainTags[0].Count != 2 || catalog.MainTags[0].Name != "Go" {
		t.Fatalf("unexpected first main tag: %+v", catalog.MainTags[0])
	}
	if catalog.MainTags[1].Slug != "rust" || catalog.MainTags[1].Count != 1 {
		t.Fatalf("unexpected second main tag: %+v", catalog.MainTags[1])
	}
	if len(catalog.OtherTags) != 4 {
		t.Fatalf("expected 4 other tags, got %+v", catalog.OtherTags)
	}
	if catalog.OtherTags[0].Slug != "backend" || catalog.OtherTags[0].Count != 2 {
		t.Fatalf("expected backend first in other tags with count 2, got %+v", catalog.OtherTags[0])
	}
	if catalog.OtherTags[1].Slug != "go" || catalog.OtherTags[1].Count != 2 {
		t.Fatalf("expected go second in other tags with count 2, got %+v", catalog.OtherTags[1])
	}
}

func TestLoadPostWithPublishedCache(t *testing.T) {
	c := cache.New()

	pubCalls := 0
	pubLoader := func(context.Context) (PostPageData, error) {
		pubCalls++
		return PostPageData{
			ID:     "post-1",
			Slug:   "hello-world",
			Title:  "Hello World",
			Status: domain.PostStatusPublished,
		}, nil
	}

	first, err := loadPostWithPublishedCache(t.Context(), c, "hello-world", "en", pubLoader)
	if err != nil {
		t.Fatalf("first published load: %v", err)
	}
	first.Title = "mutated caller copy"

	second, err := loadPostWithPublishedCache(t.Context(), c, "hello-world", "en", pubLoader)
	if err != nil {
		t.Fatalf("second published load: %v", err)
	}
	if pubCalls != 1 {
		t.Fatalf("expected 1 loader call for cached published post, got %d", pubCalls)
	}
	if second.Title != "Hello World" {
		t.Fatalf("caller mutation leaked into cache: got %q", second.Title)
	}

	c.InvalidateTags(cacheTagPostPrefix + "hello-world")
	if _, err := loadPostWithPublishedCache(t.Context(), c, "hello-world", "en", pubLoader); err != nil {
		t.Fatalf("reload after slug invalidation: %v", err)
	}
	if pubCalls != 2 {
		t.Fatalf("expected reload after slug invalidation, got %d calls", pubCalls)
	}

	draftCalls := 0
	draftLoader := func(context.Context) (PostPageData, error) {
		draftCalls++
		return PostPageData{
			ID:     "post-draft",
			Slug:   "wip-post",
			Title:  "WIP",
			Status: domain.PostStatusDraft,
		}, nil
	}
	for range 2 {
		draft, draftErr := loadPostWithPublishedCache(t.Context(), c, "wip-post", "en", draftLoader)
		if draftErr != nil {
			t.Fatalf("draft load: %v", draftErr)
		}
		if draft.Status != domain.PostStatusDraft {
			t.Fatalf("unexpected draft status: %q", draft.Status)
		}
	}
	if draftCalls != 2 {
		t.Fatalf("drafts must bypass published cache, got %d calls", draftCalls)
	}
}

func TestLoadEditorMainTagsWithCache(t *testing.T) {
	c := cache.New()
	calls := 0
	loader := func(context.Context) ([]string, error) {
		calls++
		return []string{"go", "react"}, nil
	}

	first, err := loadEditorMainTagsWithCache(t.Context(), c, loader)
	if err != nil {
		t.Fatalf("first main tags load: %v", err)
	}
	first[0] = "mutated"

	second, err := loadEditorMainTagsWithCache(t.Context(), c, loader)
	if err != nil {
		t.Fatalf("second main tags load: %v", err)
	}
	if calls != 1 {
		t.Fatalf("expected 1 loader call for cached main tags, got %d", calls)
	}
	if second[0] != "go" {
		t.Fatalf("caller mutation leaked into cache: got %q", second[0])
	}

	c.InvalidateTags(cacheTagMainTags)
	if _, err := loadEditorMainTagsWithCache(t.Context(), c, loader); err != nil {
		t.Fatalf("reload after main tags invalidation: %v", err)
	}
	if calls != 2 {
		t.Fatalf("expected reload after main tags invalidation, got %d calls", calls)
	}
}

func TestContainsLowerAndSearchHelpers(t *testing.T) {
	post := PostListItem{
		Title:       "High-Throughput Go Backends",
		Author:      "Rayan Medeiros",
		MainTag:     "Go",
		Tags:        []string{"PostgreSQL", "Café & Código"},
		Description: "Tuning connection pools and memory.",
	}
	if !matchesQuery(&post, "throughput") {
		t.Fatal("expected ASCII case-insensitive title match")
	}
	if !matchesQuery(&post, "postgresql") {
		t.Fatal("expected ASCII case-insensitive tag match")
	}
	if !matchesQuery(&post, "café") {
		t.Fatal("expected Unicode case-insensitive tag match")
	}
	if matchesQuery(&post, "kubernetes") {
		t.Fatal("unexpected match for absent query")
	}

	wanted := map[string]struct{}{"cafe-codigo": {}}
	if !matchesTagSlugSet(&post, wanted) {
		t.Fatal("expected normalized tag slug match")
	}
	if matchesTagSlugSet(&post, map[string]struct{}{"rust": {}}) {
		t.Fatal("unexpected tag slug match for rust")
	}
}

func TestTruncatedSortsClipBackingArray(t *testing.T) {
	posts := make([]PostListItem, 20)
	for i := range posts {
		posts[i] = PostListItem{ID: string(rune('a' + i)), Views: i * 10}
	}
	pop := sortPopularPosts(posts, 3)
	if len(pop) != 3 || cap(pop) != 3 {
		t.Fatalf("expected clipped popular slice len=3 cap=3, got len=%d cap=%d", len(pop), cap(pop))
	}
	trend := sortTrendingPosts(posts, map[string]int{"a": 50, "b": 40, "c": 30, "d": 20}, 3)
	if len(trend) != 3 || cap(trend) != 3 {
		t.Fatalf("expected clipped trending slice len=3 cap=3, got len=%d cap=%d", len(trend), cap(trend))
	}
}

func TestApplyPostUserStateSlicesDoesNotMutateSource(t *testing.T) {
	src := []PostListItem{
		{ID: "p1", Title: "One"},
		{ID: "p2", Title: "Two"},
	}
	shelf := src
	applyPostUserStateSlices(
		map[string]struct{}{"p1": {}},
		map[string]int{"p2": 55},
		&shelf,
	)
	if src[0].IsBookmarked || src[1].HasStartedReading {
		t.Fatal("applyPostUserStateSlices mutated cached source slice")
	}
	if !shelf[0].IsBookmarked || !shelf[1].HasStartedReading || shelf[1].PercentRead != 55 {
		t.Fatalf("unexpected hydrated shelf state: %+v", shelf)
	}
}
