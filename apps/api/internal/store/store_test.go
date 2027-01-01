package store

import (
	"context"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/cache"
)

func TestLoadPublicUserProfileWithCache(t *testing.T) {
	c := cache.New()

	calls := 0
	loader := func(context.Context) (*ProfileUser, error) {
		calls++
		return &ProfileUser{
			ID:   "user-42",
			Name: "Ada Lovelace",
			Slug: "ada",
			Bookmarks: []ProfilePost{
				{
					ID:   "post-1",
					Slug: "analytical-engine",
					Tags: []string{"math", "history"},
				},
			},
			Comments: []ProfileComment{
				{
					ID:      "comment-1",
					Content: "First note",
				},
			},
		}, nil
	}

	first, err := loadPublicUserProfileWithCache(t.Context(), c, "ada", "en", loader)
	if err != nil {
		t.Fatalf("first load: %v", err)
	}
	// Mutating the returned copy must not leak into the cache.
	first.Name = "mutated"
	first.Bookmarks[0].Tags[0] = "tampered"
	first.Comments[0].Content = "tampered"

	second, err := loadPublicUserProfileWithCache(t.Context(), c, "ada", "en", loader)
	if err != nil {
		t.Fatalf("second load: %v", err)
	}
	if calls != 1 {
		t.Fatalf("expected 1 loader call for cached public profile, got %d", calls)
	}
	if second.Name != "Ada Lovelace" {
		t.Fatalf("caller mutation leaked into Name: %q", second.Name)
	}
	if second.Bookmarks[0].Tags[0] != "math" {
		t.Fatalf("caller mutation leaked into Bookmarks.Tags: %q", second.Bookmarks[0].Tags[0])
	}
	if second.Comments[0].Content != "First note" {
		t.Fatalf("caller mutation leaked into Comments: %q", second.Comments[0].Content)
	}

	// Cache another locale under a different lookup key (user ID) for the same user.
	if _, err := loadPublicUserProfileWithCache(t.Context(), c, "user-42", "pt-BR", loader); err != nil {
		t.Fatalf("second locale load: %v", err)
	}
	if calls != 2 {
		t.Fatalf("expected 2 loader calls across distinct keys/locales, got %d", calls)
	}

	// Per-user invalidation evicts every cached key and locale for that user ID.
	c.InvalidateTags(cacheTagProfilePrefix + "user-42")
	if _, err := loadPublicUserProfileWithCache(t.Context(), c, "ada", "en", loader); err != nil {
		t.Fatalf("reload slug after profile invalidation: %v", err)
	}
	if _, err := loadPublicUserProfileWithCache(t.Context(), c, "user-42", "pt-BR", loader); err != nil {
		t.Fatalf("reload id after profile invalidation: %v", err)
	}
	if calls != 4 {
		t.Fatalf("expected per-user invalidation to evict both entries, got %d calls", calls)
	}

	// Post cache invalidation also evicts public profile entries so post summaries stay fresh.
	c.InvalidateTags(cacheTagPosts)
	if _, err := loadPublicUserProfileWithCache(t.Context(), c, "ada", "en", loader); err != nil {
		t.Fatalf("reload after post cache invalidation: %v", err)
	}
	if calls != 5 {
		t.Fatalf("expected post cache invalidation to evict profile entry, got %d calls", calls)
	}
}
