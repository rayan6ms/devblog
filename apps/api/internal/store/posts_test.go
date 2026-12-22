package store

import "testing"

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
}
