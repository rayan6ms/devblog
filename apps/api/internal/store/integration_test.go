package store_test

import (
	"bytes"
	"errors"
	"os"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/migrate"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

func TestStorePostgresIntegration(t *testing.T) {
	dbURL := os.Getenv("TEST_DATABASE_URL")
	if dbURL == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}

	ctx := t.Context()
	var migOut bytes.Buffer
	if err := migrate.Run(ctx, dbURL, &migOut); err != nil {
		t.Fatalf("migrate.Run: %v", err)
	}
	// Running migrate a second time must be idempotent.
	if err := migrate.Run(ctx, dbURL, &migOut); err != nil {
		t.Fatalf("second migrate.Run: %v", err)
	}

	st, err := store.NewWithOptions(ctx, dbURL, "owner@example.com", store.Options{MaxConns: 4})
	if err != nil {
		t.Fatalf("store.NewWithOptions: %v", err)
	}
	defer st.Close()

	// 1. Register user + FindAuthUserByID + UpdateUserProfile (and conflict detection).
	u1, err := st.RegisterUser(ctx, "Alice Dev", "alice@example.com", "scrypt:salt:hash")
	if err != nil {
		t.Fatalf("RegisterUser u1: %v", err)
	}
	u2, err := st.RegisterUser(ctx, "Bob Dev", "bob@example.com", "scrypt:salt:hash")
	if err != nil {
		t.Fatalf("RegisterUser u2: %v", err)
	}
	foundU1, err := st.FindAuthUserByID(ctx, u1.ID)
	if err != nil || foundU1.Email != "alice@example.com" {
		t.Fatalf("FindAuthUserByID: row=%+v err=%v", foundU1, err)
	}

	// Handle conflict against u2 should return ErrConflict directly via unique index.
	if _, conflictErr := st.UpdateUserProfile(ctx, u1.ID, store.UpdateProfileInput{
		Name:       "Alice Dev",
		Handle:     u2.Slug,
		AvatarMode: "generated",
		Locale:     "en",
	}); !errors.Is(conflictErr, store.ErrConflict) {
		t.Fatalf("expected ErrConflict for duplicate handle, got %v", conflictErr)
	}

	// 2. Create published post + draft post + translation.
	postID, slug, status, err := st.CreatePost(ctx, u1.ID, store.PostMutationInput{
		Locale:      "en",
		Title:       "Optimizing Go Backends",
		Content:     "Detailed guide to optimizing PostgreSQL CTEs, memory caches, and HTTP compression in Go.",
		Thumbnail:   "https://cdn.example/posts/cover.png",
		MainTag:     "Go",
		Tags:        []string{"PostgreSQL", "Performance"},
		Description: "Optimizing Go backends.",
		Status:      domain.PostStatusPublished,
	})
	if err != nil || status != domain.PostStatusPublished {
		t.Fatalf("CreatePost published: id=%s slug=%s status=%s err=%v", postID, slug, status, err)
	}

	draftID, draftSlug, _, err := st.CreatePost(ctx, u1.ID, store.PostMutationInput{
		Locale:  "en",
		Title:   "Upcoming Draft",
		Content: "Work in progress draft content that should not appear publicly.",
		MainTag: "Rust",
		Tags:    []string{"Systems"},
		Status:  domain.PostStatusDraft,
	})
	if err != nil || draftID == "" || draftSlug == "" {
		t.Fatalf("CreatePost draft: err=%v", err)
	}

	if _, transErr := st.UpsertPostTranslation(ctx, postID, slug, domain.PostStatusPublished, "pt-BR", "Otimizando Backends em Go", "Guia detalhado para otimizar backends Go e PostgreSQL.", "Otimizando backends Go.", "Capa"); transErr != nil {
		t.Fatalf("UpsertPostTranslation: %v", transErr)
	}

	// 3. TrackView (anon + auth dedup + draft rejection).
	tracked, views, err := st.TrackView(ctx, "", slug)
	if err != nil || !tracked || views != 1 {
		t.Fatalf("TrackView anon: tracked=%v views=%d err=%v", tracked, views, err)
	}
	tracked, views, err = st.TrackView(ctx, u2.ID, slug)
	if err != nil || !tracked || views != 2 {
		t.Fatalf("TrackView auth first: tracked=%v views=%d err=%v", tracked, views, err)
	}
	tracked, views, err = st.TrackView(ctx, u2.ID, slug)
	if err != nil || tracked || views != 0 {
		t.Fatalf("TrackView auth duplicate: tracked=%v views=%d err=%v", tracked, views, err)
	}
	if _, _, draftViewErr := st.TrackView(ctx, u2.ID, draftSlug); !errors.Is(draftViewErr, store.ErrNotFound) {
		t.Fatalf("TrackView draft = %v, want ErrNotFound", draftViewErr)
	}

	// 4. ToggleBookmark (add + remove + re-add + draft rejection).
	bookmarked, count, err := st.ToggleBookmark(ctx, u2.ID, slug)
	if err != nil || !bookmarked || count != 1 {
		t.Fatalf("ToggleBookmark add: bookmarked=%v count=%d err=%v", bookmarked, count, err)
	}
	bookmarked, count, err = st.ToggleBookmark(ctx, u2.ID, slug)
	if err != nil || bookmarked || count != 0 {
		t.Fatalf("ToggleBookmark remove: bookmarked=%v count=%d err=%v", bookmarked, count, err)
	}
	bookmarked, count, err = st.ToggleBookmark(ctx, u2.ID, slug)
	if err != nil || !bookmarked || count != 1 {
		t.Fatalf("ToggleBookmark re-add: bookmarked=%v count=%d err=%v", bookmarked, count, err)
	}
	if _, _, draftBookmarkErr := st.ToggleBookmark(ctx, u2.ID, draftSlug); !errors.Is(draftBookmarkErr, store.ErrNotFound) {
		t.Fatalf("ToggleBookmark draft = %v, want ErrNotFound", draftBookmarkErr)
	}

	// 5. SaveReadingProgress + CreateComment + GetCommentsForPost (cached + draft rejection).
	saved, _, _, pct, err := st.SaveReadingProgress(ctx, u2.ID, postID, 45)
	if err != nil || !saved || pct != 45 {
		t.Fatalf("SaveReadingProgress: saved=%v pct=%d err=%v", saved, pct, err)
	}
	comment, err := st.CreateComment(ctx, u2.ID, postID, "Great deep dive!")
	if err != nil || comment.Author.ID != u2.ID || comment.Text != "Great deep dive!" {
		t.Fatalf("CreateComment: comment=%+v err=%v", comment, err)
	}
	if _, draftCommentErr := st.CreateComment(ctx, u2.ID, draftID, "Should fail"); !errors.Is(draftCommentErr, store.ErrNotFound) {
		t.Fatalf("CreateComment draft = %v, want ErrNotFound", draftCommentErr)
	}
	comments, err := st.GetCommentsForPost(ctx, postID)
	if err != nil || len(comments) != 1 {
		t.Fatalf("GetCommentsForPost first: len=%d err=%v", len(comments), err)
	}
	// Second read hits cache.
	comments2, err := st.GetCommentsForPost(ctx, postID)
	if err != nil || len(comments2) != 1 {
		t.Fatalf("GetCommentsForPost cached: len=%d err=%v", len(comments2), err)
	}
	if _, draftCommentsErr := st.GetCommentsForPost(ctx, draftID); !errors.Is(draftCommentsErr, store.ErrNotFound) {
		t.Fatalf("GetCommentsForPost draft = %v, want ErrNotFound", draftCommentsErr)
	}

	// 6. GetHomePageCatalogs (anonymous + authenticated single-roundtrip hydration).
	anonHome, err := st.GetHomePageCatalogs(ctx, "en", "")
	if err != nil || len(anonHome.Recent) != 1 {
		t.Fatalf("GetHomePageCatalogs anon: home=%+v err=%v", anonHome, err)
	}
	authHome, err := st.GetHomePageCatalogs(ctx, "en", u2.ID)
	if err != nil || len(authHome.Recent) != 1 || !authHome.Recent[0].IsBookmarked || !authHome.Recent[0].HasStartedReading || authHome.Recent[0].PercentRead != 45 {
		t.Fatalf("GetHomePageCatalogs auth hydration mismatch: %+v err=%v", authHome, err)
	}
	// Verify cached anonymous home catalog was NOT mutated by auth hydration.
	anonHomeAgain, err := st.GetHomePageCatalogs(ctx, "en", "")
	if err != nil || anonHomeAgain.Recent[0].IsBookmarked || anonHomeAgain.Recent[0].HasStartedReading {
		t.Fatalf("cached anon home mutated: %+v err=%v", anonHomeAgain, err)
	}

	// 7. GetPostCatalog (popular, trending, tag filter, search query) + GetPostPageBundle.
	for _, sortMode := range []string{"recent", "popular", "trending", "recommended"} {
		cat, catErr := st.GetPostCatalog(ctx, store.PostCatalogOptions{
			Locale: "pt-BR",
			Sort:   sortMode,
			UserID: u2.ID,
			Page:   1,
			Limit:  10,
		})
		if catErr != nil || cat.Total != 1 || cat.Posts[0].Title != "Otimizando Backends em Go" {
			t.Fatalf("GetPostCatalog(%s): cat=%+v err=%v", sortMode, cat, catErr)
		}
	}
	bundle, err := st.GetPostPageBundle(ctx, slug, "en", u2.ID, domain.RoleMember)
	if err != nil || bundle.Post.ID != postID || len(bundle.Comments) != 1 {
		t.Fatalf("GetPostPageBundle: bundle=%+v err=%v", bundle, err)
	}
	// Second bundle read hits warm cache fast path.
	bundle2, err := st.GetPostPageBundle(ctx, slug, "en", u2.ID, domain.RoleMember)
	if err != nil || bundle2.Post.ID != postID || len(bundle2.Comments) != 1 {
		t.Fatalf("GetPostPageBundle warm: bundle=%+v err=%v", bundle2, err)
	}

	// 8. FindUserProfile (owner with drafts + stats + accounts, and public view).
	selfProfile, err := st.FindUserProfile(ctx, u1.ID, u1.ID, "en")
	if err != nil || !selfProfile.IsCurrentUser || len(selfProfile.DraftPosts) != 1 {
		t.Fatalf("FindUserProfile self: profile=%+v err=%v", selfProfile, err)
	}
	u2Profile, err := st.FindUserProfile(ctx, u2.Slug, "", "en")
	if err != nil || u2Profile.IsCurrentUser || len(u2Profile.Bookmarks) != 1 || len(u2Profile.ViewedPosts) != 1 || len(u2Profile.Comments) != 1 || u2Profile.Stats.Bookmarks != 1 || u2Profile.Stats.Views != 1 || u2Profile.Stats.Comments != 1 {
		t.Fatalf("FindUserProfile public u2: profile=%+v err=%v", u2Profile, err)
	}

	// 9. GetSitemapData + FilterUnreferencedImageURLs.
	sPosts, sAuthors, err := st.GetSitemapData(ctx)
	if err != nil || len(sPosts) != 1 || len(sAuthors) != 1 || len(sPosts[0].Locales) != 2 {
		t.Fatalf("GetSitemapData: posts=%+v authors=%+v err=%v", sPosts, sAuthors, err)
	}
	unref, err := st.FilterUnreferencedImageURLs(ctx, []string{
		"https://cdn.example/posts/cover.png",
		"https://cdn.example/posts/orphan-1.png",
		"https://cdn.example/posts/orphan-2.png",
	})
	if err != nil || len(unref) != 2 || unref[0] != "https://cdn.example/posts/orphan-1.png" || unref[1] != "https://cdn.example/posts/orphan-2.png" {
		t.Fatalf("FilterUnreferencedImageURLs: got=%v err=%v", unref, err)
	}
}
