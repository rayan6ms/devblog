package store

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"

	"github.com/rayan6ms/devblog/apps/api/internal/cache"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

// PostMutationInput carries validated post creation/update data.
type PostMutationInput struct {
	Locale       string
	Title        string
	Slug         string
	Content      string
	Thumbnail    string
	ThumbnailAlt string
	MainTag      string
	Tags         []string
	Description  string
	Status       domain.PostStatus
}

// GetPublishedPostSummaries returns cached localized post summaries for a locale.
func (s *Store) GetPublishedPostSummaries(ctx context.Context, locale string) ([]PostListItem, error) {
	resolved := domain.NormalizeLocale(locale)
	key := "published-summaries:" + resolved
	return cache.GetOrLoad(ctx, s.cache, key, postCacheTTL, []string{cacheTagPosts}, func(loadCtx context.Context) ([]PostListItem, error) {
		const q = `
			SELECT p."id", p."slug", p."locale", p."title", COALESCE(p."description", ''),
			       COALESCE(p."thumbnail", ''), COALESCE(p."thumbnailAlt", ''), p."mainTag", p."tags",
			       p."views", p."bookmarks", p."postedAt", p."lastEditedAt", p."updatedAt", p."authorId",
			       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", ''),
			       COALESCE(t."locale", ''), COALESCE(t."title", ''), COALESCE(t."description", ''), COALESCE(t."thumbnailAlt", '')
			FROM "Post" p
			JOIN "User" u ON u."id" = p."authorId"
			LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $1
			WHERE p."status" = 'published'
			ORDER BY p."postedAt" DESC, COALESCE(p."lastEditedAt", p."updatedAt") DESC`

		rows, err := s.pool.Query(loadCtx, q, resolved)
		if err != nil {
			return nil, fmt.Errorf("query published post summaries: %w", err)
		}
		defer rows.Close()

		items := make([]PostListItem, 0)
		for rows.Next() {
			var (
				id, slug, origLocale, title, desc, thumb, thumbAlt, mainTag string
				tags                                                        []string
				views, bookmarks                                            int
				postedAt, updatedAt                                         time.Time
				lastEditedAt                                                *time.Time
				authorID, authorName, authorUsername, authorSlug            string
				tLocale, tTitle, tDesc, tThumbAlt                           string
			)
			if err := rows.Scan(
				&id, &slug, &origLocale, &title, &desc,
				&thumb, &thumbAlt, &mainTag, &tags,
				&views, &bookmarks, &postedAt, &lastEditedAt, &updatedAt, &authorID,
				&authorName, &authorUsername, &authorSlug,
				&tLocale, &tTitle, &tDesc, &tThumbAlt,
			); err != nil {
				return nil, fmt.Errorf("scan published post summary: %w", err)
			}

			normOrig := domain.NormalizeLocale(origLocale)
			isTranslated := tLocale != "" && normOrig != resolved
			effTitle := title
			effDesc := desc
			effThumbAlt := thumbAlt
			effLocale := normOrig
			if isTranslated {
				if strings.TrimSpace(tTitle) != "" {
					effTitle = strings.TrimSpace(tTitle)
				}
				if strings.TrimSpace(tDesc) != "" {
					effDesc = strings.TrimSpace(tDesc)
				}
				if strings.TrimSpace(tThumbAlt) != "" {
					effThumbAlt = strings.TrimSpace(tThumbAlt)
				}
				effLocale = domain.NormalizeLocale(tLocale)
			}
			if strings.TrimSpace(effThumbAlt) == "" {
				effThumbAlt = effTitle
			}
			img := strings.TrimSpace(thumb)
			if img == "" {
				img = domain.FallbackPostImage
			}
			if tags == nil {
				tags = []string{}
			}
			activityTime := updatedAt
			if lastEditedAt != nil {
				activityTime = *lastEditedAt
			}
			items = append(items, PostListItem{
				ID:             id,
				Slug:           slug,
				Image:          img,
				ImageAlt:       effThumbAlt,
				Locale:         effLocale,
				OriginalLocale: normOrig,
				IsTranslated:   isTranslated,
				MainTag:        mainTag,
				Tags:           tags,
				Title:          effTitle,
				Author:         firstNonEmptyString(authorName, authorUsername, authorSlug, authorID),
				AuthorSlug:     strings.TrimSpace(authorSlug),
				Date:           postedAt.UTC().Format(time.RFC3339),
				UpdatedAt:      activityTime.UTC().Format(time.RFC3339),
				Views:          views,
				Bookmarks:      bookmarks,
				Description:    strings.TrimSpace(effDesc),
				AuthorID:       authorID,
				postedAt:       postedAt.UTC(),
			})
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate published post summaries: %w", err)
		}
		sort.SliceStable(items, func(i, j int) bool {
			if items[i].Date != items[j].Date {
				return items[i].Date > items[j].Date
			}
			return items[i].UpdatedAt > items[j].UpdatedAt
		})
		return items, nil
	})
}

// GetRecentViewCountMap returns cached 30-day view counts grouped by postId.
func (s *Store) GetRecentViewCountMap(ctx context.Context) (map[string]int, error) {
	return cache.GetOrLoad(ctx, s.cache, "trending-views", postCacheTTL, []string{cacheTagPosts, cacheTagTrending}, func(loadCtx context.Context) (map[string]int, error) {
		since := time.Now().UTC().Add(-trendingWindow)
		const q = `
			SELECT "postId", COUNT(*)::int
			FROM "UserView"
			WHERE "createdAt" >= $1
			GROUP BY "postId"`

		rows, err := s.pool.Query(loadCtx, q, since)
		if err != nil {
			return nil, fmt.Errorf("query recent views: %w", err)
		}
		defer rows.Close()

		counts := make(map[string]int)
		for rows.Next() {
			var postID string
			var count int
			if err := rows.Scan(&postID, &count); err != nil {
				return nil, fmt.Errorf("scan recent view count: %w", err)
			}
			counts[postID] = count
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate recent view counts: %w", err)
		}
		return counts, nil
	})
}

func (s *Store) getAnonymousHomeCatalogs(ctx context.Context, resolved string) (HomeCatalogsResponse, error) {
	return cache.GetOrLoad(ctx, s.cache, "home-catalogs:"+resolved, postCacheTTL, []string{cacheTagPosts, cacheTagTrending}, func(loadCtx context.Context) (HomeCatalogsResponse, error) {
		var (
			posts       []PostListItem
			recentViews map[string]int
		)
		g, gctx := errgroup.WithContext(loadCtx)
		g.Go(func() error {
			var qErr error
			posts, qErr = s.GetPublishedPostSummaries(gctx, resolved)
			return qErr
		})
		g.Go(func() error {
			var qErr error
			recentViews, qErr = s.GetRecentViewCountMap(gctx)
			return qErr
		})
		if err := g.Wait(); err != nil {
			return HomeCatalogsResponse{}, err
		}
		return buildHomePageCatalogs(posts, recentViews, nil), nil
	})
}

// GetHomePageCatalogs builds the 4 home page shelves with optional user hydration.
func (s *Store) GetHomePageCatalogs(ctx context.Context, locale, userID string) (*HomeCatalogsResponse, error) {
	resolved := domain.NormalizeLocale(locale)
	if userID == "" {
		res, err := s.getAnonymousHomeCatalogs(ctx, resolved)
		if err != nil {
			return nil, err
		}
		return &res, nil
	}

	var (
		anon  HomeCatalogsResponse
		posts []PostListItem
		sig   *recommendationSignals
	)

	cachedAnon, anonWarm := cache.Get[HomeCatalogsResponse](s.cache, "home-catalogs:"+resolved)
	cachedPosts, postsWarm := cache.Get[[]PostListItem](s.cache, "published-summaries:"+resolved)
	if anonWarm && postsWarm {
		anon = cachedAnon
		posts = cachedPosts
		var err error
		sig, err = s.getRecommendationSignals(ctx, userID)
		if err != nil {
			return nil, err
		}
	} else {
		g, gctx := errgroup.WithContext(ctx)
		g.Go(func() error {
			var qErr error
			anon, qErr = s.getAnonymousHomeCatalogs(gctx, resolved)
			return qErr
		})
		g.Go(func() error {
			var qErr error
			posts, qErr = s.GetPublishedPostSummaries(gctx, resolved)
			return qErr
		})
		g.Go(func() error {
			var qErr error
			sig, qErr = s.getRecommendationSignals(gctx, userID)
			return qErr
		})
		if err := g.Wait(); err != nil {
			return nil, err
		}
	}

	res := anon
	if sig != nil && sig.hasSignals {
		res.Recommended = buildHomeRecommended(posts, anon.Recent, sig)
	}
	applyPostUserStateSlices(sig.bookmarkedIDs, sig.progressByPost, &res.Recent, &res.Trending, &res.Popular, &res.Recommended)
	return &res, nil
}

func buildHomeRecommended(posts, recent []PostListItem, sig *recommendationSignals) []PostListItem {
	excluded := make(map[string]struct{}, len(recent))
	for i := range recent {
		excluded[recent[i].ID] = struct{}{}
	}
	recCandidates := make([]PostListItem, 0, len(posts))
	for i := range posts {
		if _, skip := excluded[posts[i].ID]; !skip {
			recCandidates = append(recCandidates, posts[i])
		}
	}
	if sig == nil || !sig.hasSignals {
		return sortFallbackRecommendedPosts(recCandidates, 5)
	}

	type scoredPost struct {
		post  PostListItem
		score float64
	}
	now := time.Now()
	scored := make([]scoredPost, 0, len(recCandidates))
	for i := range recCandidates {
		if _, seen := sig.excludedIDs[recCandidates[i].ID]; !seen {
			scored = append(scored, scoredPost{
				post:  recCandidates[i],
				score: scoreRecommendedPost(&recCandidates[i], sig, now),
			})
		}
	}
	sort.SliceStable(scored, func(i, j int) bool {
		return scored[i].score > scored[j].score
	})
	limit := min(len(scored), 5)
	top := make([]PostListItem, limit)
	for i := range limit {
		top[i] = scored[i].post
	}
	if len(top) < 5 {
		return mergeUniquePostLists([][]PostListItem{
			top,
			sortFallbackRecommendedPosts(recCandidates, 5),
		}, 5)
	}
	return top
}

func buildHomePageCatalogs(posts []PostListItem, recentViews map[string]int, sig *recommendationSignals) HomeCatalogsResponse {
	recent := sortRecentPosts(posts)
	if len(recent) > 3 {
		recent = slices.Clone(recent[:3])
	} else {
		recent = slices.Clone(recent)
	}

	trending := sortTrendingPosts(posts, recentViews, 6)
	popular := sortPopularPosts(posts, 3)
	recommended := buildHomeRecommended(posts, recent, sig)

	return HomeCatalogsResponse{
		Popular:     popular,
		Recent:      recent,
		Recommended: recommended,
		Trending:    trending,
	}
}

// PostCatalogOptions specifies filtering, sorting, and pagination for GET /api/post.
type PostCatalogOptions struct {
	Page       int
	Limit      int
	Query      string
	TagSlugs   []string
	Sort       string
	UserID     string
	Locale     string
	ExcludeIDs []string
}

// GetPostCatalog returns filtered, sorted, paginated posts.
func (s *Store) GetPostCatalog(ctx context.Context, opts PostCatalogOptions) (*PostCatalogResponse, error) {
	if opts.Sort == "recommended" {
		return s.GetRecommendedPostCatalog(ctx, opts)
	}

	resolvedLocale := domain.NormalizeLocale(opts.Locale)
	q := strings.ToLower(strings.TrimSpace(opts.Query))

	var sorted []PostListItem
	if q == "" && len(opts.TagSlugs) == 0 {
		var err error
		switch opts.Sort {
		case "trending":
			sorted, err = cache.GetOrLoad(ctx, s.cache, "catalog-trending:"+resolvedLocale, postCacheTTL, []string{cacheTagPosts, cacheTagTrending}, func(loadCtx context.Context) ([]PostListItem, error) {
				var (
					posts       []PostListItem
					recentViews map[string]int
				)
				g, gctx := errgroup.WithContext(loadCtx)
				g.Go(func() error {
					var qErr error
					posts, qErr = s.GetPublishedPostSummaries(gctx, resolvedLocale)
					return qErr
				})
				g.Go(func() error {
					var qErr error
					recentViews, qErr = s.GetRecentViewCountMap(gctx)
					return qErr
				})
				if waitErr := g.Wait(); waitErr != nil {
					return nil, waitErr
				}
				return sortTrendingPosts(posts, recentViews, 0), nil
			})
		case "popular":
			sorted, err = cache.GetOrLoad(ctx, s.cache, "catalog-popular:"+resolvedLocale, postCacheTTL, []string{cacheTagPosts}, func(loadCtx context.Context) ([]PostListItem, error) {
				posts, qErr := s.GetPublishedPostSummaries(loadCtx, resolvedLocale)
				if qErr != nil {
					return nil, qErr
				}
				return sortPopularPosts(posts, 0), nil
			})
		default:
			var posts []PostListItem
			posts, err = s.GetPublishedPostSummaries(ctx, resolvedLocale)
			if err == nil {
				sorted = sortRecentPosts(posts)
			}
		}
		if err != nil {
			return nil, err
		}
	} else {
		var (
			posts       []PostListItem
			recentViews map[string]int
		)
		if opts.Sort == "trending" {
			g, gctx := errgroup.WithContext(ctx)
			g.Go(func() error {
				var qErr error
				posts, qErr = s.GetPublishedPostSummaries(gctx, resolvedLocale)
				return qErr
			})
			g.Go(func() error {
				var qErr error
				recentViews, qErr = s.GetRecentViewCountMap(gctx)
				return qErr
			})
			if waitErr := g.Wait(); waitErr != nil {
				return nil, waitErr
			}
		} else {
			var err error
			posts, err = s.GetPublishedPostSummaries(ctx, resolvedLocale)
			if err != nil {
				return nil, err
			}
		}

		var wantedTags map[string]struct{}
		if len(opts.TagSlugs) > 0 {
			wantedTags = make(map[string]struct{}, len(opts.TagSlugs))
			for _, slug := range opts.TagSlugs {
				wantedTags[slug] = struct{}{}
			}
		}

		filtered := make([]PostListItem, 0, len(posts))
		for i := range posts {
			if q != "" && !matchesQuery(&posts[i], q) {
				continue
			}
			if len(wantedTags) > 0 && !matchesTagSlugSet(&posts[i], wantedTags) {
				continue
			}
			filtered = append(filtered, posts[i])
		}

		switch opts.Sort {
		case "trending":
			sorted = sortTrendingPosts(filtered, recentViews, 0)
		case "popular":
			sorted = sortPopularPosts(filtered, 0)
		default:
			sorted = sortRecentPosts(filtered)
		}
	}

	total := len(sorted)
	paged := paginatePosts(sorted, opts.Page, opts.Limit)
	hydrated, err := s.hydratePostUserState(ctx, paged, opts.UserID)
	if err != nil {
		return nil, err
	}

	return &PostCatalogResponse{
		Posts: hydrated,
		Total: total,
	}, nil
}

// GetRecommendedPostCatalog computes personalized recommendations for authenticated users.
func (s *Store) GetRecommendedPostCatalog(ctx context.Context, opts PostCatalogOptions) (*PostCatalogResponse, error) {
	limit := opts.Limit
	if limit <= 0 {
		limit = 10
	}
	var (
		allPosts []PostListItem
		signals  *recommendationSignals
	)
	if opts.UserID == "" {
		var err error
		allPosts, err = s.GetPublishedPostSummaries(ctx, opts.Locale)
		if err != nil {
			return nil, err
		}
	} else {
		if cached, warm := cache.Get[[]PostListItem](s.cache, "published-summaries:"+domain.NormalizeLocale(opts.Locale)); warm {
			allPosts = cached
			var err error
			signals, err = s.getRecommendationSignals(ctx, opts.UserID)
			if err != nil {
				return nil, err
			}
		} else {
			g, gctx := errgroup.WithContext(ctx)
			g.Go(func() error {
				var qErr error
				allPosts, qErr = s.GetPublishedPostSummaries(gctx, opts.Locale)
				return qErr
			})
			g.Go(func() error {
				var qErr error
				signals, qErr = s.getRecommendationSignals(gctx, opts.UserID)
				return qErr
			})
			if err := g.Wait(); err != nil {
				return nil, err
			}
		}
	}

	excludeSet := make(map[string]struct{}, len(opts.ExcludeIDs))
	for _, id := range opts.ExcludeIDs {
		if id != "" {
			excludeSet[id] = struct{}{}
		}
	}

	candidates := make([]PostListItem, 0, len(allPosts))
	for i := range allPosts {
		if _, skip := excludeSet[allPosts[i].ID]; !skip {
			candidates = append(candidates, allPosts[i])
		}
	}
	fallback := sortFallbackRecommendedPosts(candidates, limit)

	if opts.UserID == "" {
		return &PostCatalogResponse{Posts: fallback, Total: len(fallback)}, nil
	}

	if !signals.hasSignals {
		applyPostUserStateSlices(signals.bookmarkedIDs, signals.progressByPost, &fallback)
		return &PostCatalogResponse{Posts: fallback, Total: len(fallback)}, nil
	}

	type scoredItem struct {
		post  PostListItem
		score float64
	}
	now := time.Now()
	scored := make([]scoredItem, 0, len(candidates))
	for i := range candidates {
		if _, seen := signals.excludedIDs[candidates[i].ID]; seen {
			continue
		}
		sc := scoreRecommendedPost(&candidates[i], signals, now)
		if sc > 0 {
			scored = append(scored, scoredItem{post: candidates[i], score: sc})
		}
	}
	sort.SliceStable(scored, func(i, j int) bool {
		if scored[i].score != scored[j].score {
			return scored[i].score > scored[j].score
		}
		if scored[i].post.Views != scored[j].post.Views {
			return scored[i].post.Views > scored[j].post.Views
		}
		return scored[i].post.Date > scored[j].post.Date
	})

	ranked := make([]PostListItem, 0, len(scored))
	for i := range scored {
		ranked = append(ranked, scored[i].post)
	}
	merged := mergeUniquePostLists([][]PostListItem{ranked, fallback}, limit)
	applyPostUserStateSlices(signals.bookmarkedIDs, signals.progressByPost, &merged)
	return &PostCatalogResponse{Posts: merged, Total: len(merged)}, nil
}

// GetPostTagCatalog aggregates mainTags and otherTags with counts.
func (s *Store) GetPostTagCatalog(ctx context.Context, locale string) (*PostTagCatalogResponse, error) {
	resolved := domain.NormalizeLocale(locale)
	res, err := cache.GetOrLoad(ctx, s.cache, "tag-catalog:"+resolved, postCacheTTL, []string{cacheTagPosts}, func(loadCtx context.Context) (PostTagCatalogResponse, error) {
		posts, qErr := s.GetPublishedPostSummaries(loadCtx, resolved)
		if qErr != nil {
			return PostTagCatalogResponse{}, qErr
		}
		return buildTagCatalog(posts), nil
	})
	if err != nil {
		return nil, err
	}
	return &res, nil
}

func buildTagCatalog(posts []PostListItem) PostTagCatalogResponse {
	counts := make(map[string]int)
	mainSet := make(map[string]struct{})
	otherSet := make(map[string]struct{})
	slugCache := make(map[string]string)

	resolveSlug := func(name string) string {
		if slug, ok := slugCache[name]; ok {
			return slug
		}
		slug := domain.Slugify(name)
		slugCache[name] = slug
		return slug
	}

	for i := range posts {
		post := &posts[i]
		seenInPost := make(map[string]struct{}, 1+len(post.Tags))
		if mt := strings.TrimSpace(post.MainTag); mt != "" {
			mainSet[mt] = struct{}{}
			if slug := resolveSlug(mt); slug != "" {
				seenInPost[slug] = struct{}{}
			}
		}
		for _, tag := range post.Tags {
			if t := strings.TrimSpace(tag); t != "" {
				otherSet[t] = struct{}{}
				if slug := resolveSlug(t); slug != "" {
					seenInPost[slug] = struct{}{}
				}
			}
		}
		for slug := range seenInPost {
			counts[slug]++
		}
	}

	return PostTagCatalogResponse{
		MainTags:  buildTagOptions(mainSet, counts, resolveSlug),
		OtherTags: buildTagOptions(otherSet, counts, resolveSlug),
	}
}

// ListPendingReviewPosts returns up to 12 posts waiting for admin/owner review.
func (s *Store) ListPendingReviewPosts(ctx context.Context) ([]AdminPendingPost, error) {
	const q = `
		SELECT p."id", p."title", p."slug", p."mainTag", p."description", p."updatedAt",
		       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", ''), u."id"
		FROM "Post" p
		JOIN "User" u ON u."id" = p."authorId"
		WHERE p."status" = 'pending_review'
		ORDER BY p."updatedAt" DESC, p."createdAt" DESC
		LIMIT 12`

	rows, err := s.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("query pending review posts: %w", err)
	}
	defer rows.Close()

	out := make([]AdminPendingPost, 0)
	for rows.Next() {
		var (
			id, title, slug, mainTag     string
			description                  *string
			updatedAt                    time.Time
			aName, aUsername, aSlug, aID string
		)
		if scanErr := rows.Scan(&id, &title, &slug, &mainTag, &description, &updatedAt, &aName, &aUsername, &aSlug, &aID); scanErr != nil {
			return nil, fmt.Errorf("scan pending review post: %w", scanErr)
		}
		out = append(out, AdminPendingPost{
			ID:          id,
			Title:       title,
			Slug:        slug,
			MainTag:     mainTag,
			Description: description,
			UpdatedAt:   updatedAt.UTC().Format(time.RFC3339),
			AuthorName:  firstNonEmptyString(aName, aUsername, aSlug, aID),
			AuthorSlug:  firstNonEmptyString(aSlug, aID),
		})
	}
	return out, rows.Err()
}

func loadEditorMainTagsWithCache(
	ctx context.Context,
	c *cache.Store,
	loader func(context.Context) ([]string, error),
) ([]string, error) {
	tags, err := cache.GetOrLoad(ctx, c, "editor-main-tags", postCacheTTL, []string{cacheTagPosts, cacheTagMainTags}, loader)
	if err != nil {
		return nil, err
	}
	return slices.Clone(tags), nil
}

// GetPostEditorMainTags returns sorted distinct main tags across all posts.
func (s *Store) GetPostEditorMainTags(ctx context.Context) ([]string, error) {
	return loadEditorMainTagsWithCache(ctx, s.cache, func(loadCtx context.Context) ([]string, error) {
		rows, err := s.pool.Query(loadCtx, `SELECT DISTINCT "mainTag" FROM "Post" WHERE TRIM("mainTag") <> '' ORDER BY "mainTag" ASC`)
		if err != nil {
			return nil, fmt.Errorf("query main tags: %w", err)
		}
		defer rows.Close()

		tags := make([]string, 0)
		for rows.Next() {
			var tag string
			if err := rows.Scan(&tag); err != nil {
				return nil, fmt.Errorf("scan main tag: %w", err)
			}
			tags = append(tags, strings.TrimSpace(tag))
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate main tags: %w", err)
		}
		return tags, nil
	})
}

// GetPublishedPostSlugs returns every published post slug ordered newest-first.
func (s *Store) GetPublishedPostSlugs(ctx context.Context) ([]string, error) {
	return cache.GetOrLoad(ctx, s.cache, "published-slugs", postCacheTTL, []string{cacheTagPosts}, func(loadCtx context.Context) ([]string, error) {
		rows, err := s.pool.Query(loadCtx, `SELECT "slug" FROM "Post" WHERE "status" = 'published' ORDER BY "postedAt" DESC, "createdAt" DESC`)
		if err != nil {
			return nil, fmt.Errorf("query published slugs: %w", err)
		}
		defer rows.Close()

		slugs := make([]string, 0)
		for rows.Next() {
			var slug string
			if err := rows.Scan(&slug); err != nil {
				return nil, fmt.Errorf("scan slug: %w", err)
			}
			slugs = append(slugs, slug)
		}
		return slugs, rows.Err()
	})
}

type uncachedPostError struct {
	post PostPageData
}

func (e *uncachedPostError) Error() string { return "uncached post" }

func loadPostWithPublishedCache(
	ctx context.Context,
	c *cache.Store,
	slug, resolvedLocale string,
	loader func(context.Context) (PostPageData, error),
) (*PostPageData, error) {
	key := "post-published:" + slug + ":" + resolvedLocale
	tags := []string{cacheTagPosts, cacheTagPostPrefix + slug}
	post, err := cache.GetOrLoad(ctx, c, key, postCacheTTL, tags, func(loadCtx context.Context) (PostPageData, error) {
		loaded, loadErr := loader(loadCtx)
		if loadErr != nil {
			return PostPageData{}, loadErr
		}
		if loaded.Status != domain.PostStatusPublished {
			return PostPageData{}, &uncachedPostError{post: loaded}
		}
		return loaded, nil
	})
	if err != nil {
		var uncached *uncachedPostError
		if errors.As(err, &uncached) {
			copyPost := uncached.post
			return &copyPost, nil
		}
		return nil, err
	}
	copyPost := post
	return &copyPost, nil
}

// GetPostBySlug loads a post with optional locale translation applied.
// Published translated reads are cached in memory and invalidated on post/profile updates.
func (s *Store) GetPostBySlug(ctx context.Context, slug, locale string, applyTranslation bool) (*PostPageData, error) {
	resolved := domain.NormalizeLocale(locale)
	if !applyTranslation {
		loaded, err := s.queryPostBySlug(ctx, slug, resolved, false)
		if err != nil {
			return nil, err
		}
		return &loaded, nil
	}
	return loadPostWithPublishedCache(ctx, s.cache, slug, resolved, func(loadCtx context.Context) (PostPageData, error) {
		return s.queryPostBySlug(loadCtx, slug, resolved, true)
	})
}

func (s *Store) queryPostBySlug(ctx context.Context, slug, resolved string, applyTranslation bool) (PostPageData, error) {
	const q = `
		SELECT p."id", p."locale", p."title", p."slug", p."content",
		       p."thumbnail", COALESCE(p."thumbnailAlt", ''), p."mainTag", p."tags",
		       COALESCE(p."description", ''), p."views", p."bookmarks", p."edited",
		       p."postedAt", p."lastEditedAt", p."updatedAt", p."status"::text, p."authorId",
		       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", ''),
		       COALESCE(u."image", ''), COALESCE(u."profilePic", ''), u."socialLinks",
		       COALESCE(t."locale", ''), COALESCE(t."title", ''), COALESCE(t."content", ''),
		       COALESCE(t."description", ''), COALESCE(t."thumbnailAlt", '')
		FROM "Post" p
		JOIN "User" u ON u."id" = p."authorId"
		LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $2
		WHERE p."slug" = $1
		LIMIT 1`

	var (
		id, origLocale, title, postSlug, content, thumbAlt, mainTag, desc, statusStr, authorID string
		thumbnail                                                                              *string
		tags                                                                                   []string
		views, bookmarks                                                                       int
		edited                                                                                 bool
		postedAt, updatedAt                                                                    time.Time
		lastEditedAt                                                                           *time.Time
		aName, aUsername, aSlug, aImage, aProfilePic                                           string
		aSocialRaw                                                                             []byte
		tLocale, tTitle, tContent, tDesc, tThumbAlt                                            string
	)
	err := s.pool.QueryRow(ctx, q, slug, resolved).Scan(
		&id, &origLocale, &title, &postSlug, &content,
		&thumbnail, &thumbAlt, &mainTag, &tags,
		&desc, &views, &bookmarks, &edited,
		&postedAt, &lastEditedAt, &updatedAt, &statusStr, &authorID,
		&aName, &aUsername, &aSlug, &aImage, &aProfilePic, &aSocialRaw,
		&tLocale, &tTitle, &tContent, &tDesc, &tThumbAlt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return PostPageData{}, ErrNotFound
	}
	if err != nil {
		return PostPageData{}, fmt.Errorf("query post by slug: %w", err)
	}

	normOrig := domain.NormalizeLocale(origLocale)
	isTranslated := applyTranslation && tLocale != "" && normOrig != resolved
	effTitle := title
	effContent := content
	effDesc := domain.BuildPostDescription(content, desc)
	effThumbAlt := strings.TrimSpace(thumbAlt)
	effLocale := normOrig
	if isTranslated {
		if strings.TrimSpace(tTitle) != "" {
			effTitle = strings.TrimSpace(tTitle)
		}
		if strings.TrimSpace(tContent) != "" {
			effContent = strings.TrimSpace(tContent)
		}
		effDesc = domain.BuildPostDescription(effContent, tDesc)
		if strings.TrimSpace(tThumbAlt) != "" {
			effThumbAlt = strings.TrimSpace(tThumbAlt)
		}
		effLocale = domain.NormalizeLocale(tLocale)
	}
	if effThumbAlt == "" {
		effThumbAlt = effTitle
	}
	if tags == nil {
		tags = []string{}
	}

	var lastEditedISO *string
	if lastEditedAt != nil {
		iso := lastEditedAt.UTC().Format(time.RFC3339)
		lastEditedISO = &iso
	}
	status, _ := domain.ParsePostStatus(statusStr)
	authorPic := aProfilePic
	if authorPic == "" {
		authorPic = aImage
	}

	return PostPageData{
		ID:             id,
		Title:          effTitle,
		Slug:           postSlug,
		Content:        effContent,
		Locale:         effLocale,
		OriginalLocale: normOrig,
		IsTranslated:   isTranslated,
		Thumbnail:      thumbnail,
		ThumbnailAlt:   effThumbAlt,
		MainTag:        mainTag,
		Tags:           tags,
		Description:    effDesc,
		Views:          views,
		Bookmarks:      bookmarks,
		Edited:         edited,
		PostedAt:       postedAt.UTC().Format(time.RFC3339),
		LastEditedAt:   lastEditedISO,
		UpdatedAt:      updatedAt.UTC().Format(time.RFC3339),
		Status:         status,
		AuthorID:       authorID,
		Author: PostPageAuthor{
			ID:             authorID,
			Name:           firstNonEmptyString(aName, aUsername, aSlug, authorID),
			Slug:           firstNonEmptyString(aSlug, authorID),
			ProfilePicture: authorPic,
			SocialLinks:    domain.ParseSocialLinks(aSocialRaw),
		},
	}, nil
}

// GetPostPageBundle loads the article, related posts, and comments for a post page.
// Related posts and comments are fetched in parallel and cached for published posts.
func (s *Store) GetPostPageBundle(ctx context.Context, slug, locale, viewerID string, viewerRole domain.Role) (*PostPageBundle, error) {
	resolved := domain.NormalizeLocale(locale)
	post, err := s.GetPostBySlug(ctx, slug, resolved, true)
	if err != nil {
		return nil, err
	}
	if !domain.CanViewPost(post.Status, post.AuthorID, viewerID, viewerRole) {
		return nil, ErrNotFound
	}

	var (
		related  []RelatedPostSummary
		comments = []PostComment{}
	)
	if post.Status == domain.PostStatusPublished {
		relKey := relatedPostsCacheKey(post.ID, resolved, 3)
		commKey := commentsCacheKey(post.ID)
		cachedRel, relWarm := cache.Get[[]RelatedPostSummary](s.cache, relKey)
		cachedComm, commWarm := cache.Get[[]PostComment](s.cache, commKey)
		switch {
		case relWarm && commWarm:
			related = cachedRel
			comments = cachedComm
		case relWarm:
			related = cachedRel
			comments, err = s.getPublishedPostComments(ctx, post.ID)
			if err != nil {
				return nil, err
			}
		case commWarm:
			comments = cachedComm
			related, err = s.GetRelatedPostsSummary(ctx, post, resolved, 3)
			if err != nil {
				return nil, err
			}
		default:
			g, gctx := errgroup.WithContext(ctx)
			g.Go(func() error {
				var qErr error
				related, qErr = s.GetRelatedPostsSummary(gctx, post, resolved, 3)
				return qErr
			})
			g.Go(func() error {
				var qErr error
				comments, qErr = s.getPublishedPostComments(gctx, post.ID)
				return qErr
			})
			if waitErr := g.Wait(); waitErr != nil {
				return nil, waitErr
			}
		}
	} else {
		related, err = s.GetRelatedPostsSummary(ctx, post, resolved, 3)
		if err != nil {
			return nil, err
		}
	}

	return &PostPageBundle{
		Post:         *post,
		RelatedPosts: related,
		Comments:     comments,
	}, nil
}

func relatedPostsCacheKey(postID, resolved string, limit int) string {
	return fmt.Sprintf("related:%s:%s:%d", postID, resolved, limit)
}

func commentsCacheKey(postID string) string {
	return "comments:" + postID
}

// GetRelatedPostsSummary returns up to limit related published posts for the sidebar.
func (s *Store) GetRelatedPostsSummary(ctx context.Context, post *PostPageData, locale string, limit int) ([]RelatedPostSummary, error) {
	if limit <= 0 {
		limit = 3
	}
	resolved := domain.NormalizeLocale(locale)
	if post.Status != domain.PostStatusPublished {
		return s.queryRelatedPostsSummary(ctx, post, resolved, limit)
	}
	key := relatedPostsCacheKey(post.ID, resolved, limit)
	return cache.GetOrLoad(ctx, s.cache, key, postCacheTTL, []string{cacheTagPosts}, func(loadCtx context.Context) ([]RelatedPostSummary, error) {
		return s.queryRelatedPostsSummary(loadCtx, post, resolved, limit)
	})
}

func (s *Store) queryRelatedPostsSummary(ctx context.Context, post *PostPageData, resolved string, limit int) ([]RelatedPostSummary, error) {
	const q = `
		SELECT p."id", p."slug", p."locale", p."title", COALESCE(p."description", ''),
		       p."thumbnail", COALESCE(p."thumbnailAlt", ''), p."mainTag",
		       COALESCE(t."locale", ''), COALESCE(t."title", ''), COALESCE(t."description", ''), COALESCE(t."thumbnailAlt", '')
		FROM "Post" p
		LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $4
		WHERE p."id" <> $1 AND p."status" = 'published'
		  AND (p."mainTag" = $2 OR p."tags" && $3::text[])
		ORDER BY p."views" DESC, p."postedAt" DESC
		LIMIT $5`

	rows, err := s.pool.Query(ctx, q, post.ID, post.MainTag, post.Tags, resolved, limit)
	if err != nil {
		return nil, fmt.Errorf("query related posts: %w", err)
	}
	defer rows.Close()

	out := make([]RelatedPostSummary, 0, limit)
	for rows.Next() {
		var (
			id, slug, origLocale, title, desc, thumbAlt, mainTag string
			thumbnail                                            *string
			tLocale, tTitle, tDesc, tThumbAlt                    string
		)
		if err := rows.Scan(
			&id, &slug, &origLocale, &title, &desc,
			&thumbnail, &thumbAlt, &mainTag,
			&tLocale, &tTitle, &tDesc, &tThumbAlt,
		); err != nil {
			return nil, fmt.Errorf("scan related post: %w", err)
		}
		isTranslated := tLocale != "" && domain.NormalizeLocale(origLocale) != resolved
		effTitle := title
		effDesc := desc
		effThumbAlt := thumbAlt
		if isTranslated {
			if strings.TrimSpace(tTitle) != "" {
				effTitle = strings.TrimSpace(tTitle)
			}
			if strings.TrimSpace(tDesc) != "" {
				effDesc = strings.TrimSpace(tDesc)
			}
			if strings.TrimSpace(tThumbAlt) != "" {
				effThumbAlt = strings.TrimSpace(tThumbAlt)
			}
		}
		if strings.TrimSpace(effThumbAlt) == "" {
			effThumbAlt = effTitle
		}
		out = append(out, RelatedPostSummary{
			ID:           id,
			Slug:         slug,
			Title:        effTitle,
			Description:  strings.TrimSpace(effDesc),
			Thumbnail:    thumbnail,
			ThumbnailAlt: effThumbAlt,
			MainTag:      mainTag,
		})
	}
	return out, rows.Err()
}

// EnsureUniquePostSlug computes a unique slug for a new or edited post.
func (s *Store) EnsureUniquePostSlug(ctx context.Context, raw, excludePostID string) (string, error) {
	base := domain.Slugify(raw)
	if base == "" {
		base = "post"
	}
	candidate := base
	for suffix := 2; ; suffix++ {
		var exists bool
		err := s.pool.QueryRow(
			ctx,
			`SELECT EXISTS(SELECT 1 FROM "Post" WHERE "slug" = $1 AND ($2 = '' OR "id" <> $2))`,
			candidate, excludePostID,
		).Scan(&exists)
		if err != nil {
			return "", fmt.Errorf("check unique post slug: %w", err)
		}
		if !exists {
			return candidate, nil
		}
		candidate = fmt.Sprintf("%s-%d", base, suffix)
	}
}

// CreatePost inserts a new post and invalidates caches if published.
func (s *Store) CreatePost(ctx context.Context, authorID string, in PostMutationInput) (id, slug string, status domain.PostStatus, err error) {
	slugSeed := in.Slug
	if strings.TrimSpace(slugSeed) == "" {
		slugSeed = in.Title
	}
	slug, err = s.EnsureUniquePostSlug(ctx, slugSeed, "")
	if err != nil {
		return "", "", "", err
	}
	id = domain.NewID()
	now := time.Now().UTC()
	thumbAlt := strings.TrimSpace(in.ThumbnailAlt)
	if thumbAlt == "" {
		thumbAlt = strings.TrimSpace(in.Title)
	}
	desc := domain.BuildPostDescription(in.Content, in.Description)
	cleanTags := make([]string, 0, len(in.Tags))
	for _, t := range in.Tags {
		if trimmed := strings.TrimSpace(t); trimmed != "" {
			cleanTags = append(cleanTags, trimmed)
		}
	}

	const q = `
		INSERT INTO "Post" (
			"id", "locale", "title", "slug", "content", "thumbnail", "thumbnailAlt",
			"authorId", "mainTag", "tags", "description", "status", "postedAt", "createdAt", "updatedAt"
		) VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7, $8, $9, $10, $11, $12::"PostStatus", $13, $13, $13)`
	if _, err = s.pool.Exec(
		ctx, q,
		id, domain.NormalizeLocale(in.Locale), strings.TrimSpace(in.Title), slug, strings.TrimSpace(in.Content),
		strings.TrimSpace(in.Thumbnail), thumbAlt, authorID, strings.TrimSpace(in.MainTag),
		cleanTags, desc, string(in.Status), now,
	); err != nil {
		return "", "", "", fmt.Errorf("insert post: %w", err)
	}

	if in.Status == domain.PostStatusPublished {
		s.InvalidatePostCaches(slug)
	} else if strings.TrimSpace(in.MainTag) != "" {
		s.InvalidateMainTagsCache()
	}
	return id, slug, in.Status, nil
}

// UpdatePost modifies an existing post.
func (s *Store) UpdatePost(ctx context.Context, existing *PostPageData, editorID string, in PostMutationInput) (slug string, status domain.PostStatus, err error) {
	nextLocale := domain.NormalizeLocale(in.Locale)
	if nextLocale != existing.OriginalLocale {
		var conflict bool
		err = s.pool.QueryRow(
			ctx,
			`SELECT EXISTS(SELECT 1 FROM "PostTranslation" WHERE "postId" = $1 AND "locale" = $2)`,
			existing.ID, nextLocale,
		).Scan(&conflict)
		if err != nil {
			return "", "", fmt.Errorf("check translation locale conflict: %w", err)
		}
		if conflict {
			return "", "", ErrConflict
		}
	}

	slugSeed := in.Slug
	if strings.TrimSpace(slugSeed) == "" {
		slugSeed = in.Title
	}
	slug, err = s.EnsureUniquePostSlug(ctx, slugSeed, existing.ID)
	if err != nil {
		return "", "", err
	}

	now := time.Now().UTC()
	thumbAlt := strings.TrimSpace(in.ThumbnailAlt)
	if thumbAlt == "" {
		thumbAlt = strings.TrimSpace(in.Title)
	}
	desc := domain.BuildPostDescription(in.Content, in.Description)
	cleanTags := make([]string, 0, len(in.Tags))
	for _, t := range in.Tags {
		if trimmed := strings.TrimSpace(t); trimmed != "" {
			cleanTags = append(cleanTags, trimmed)
		}
	}

	refreshPostedAt := existing.Status != domain.PostStatusPublished && in.Status == domain.PostStatusPublished
	const q = `
		UPDATE "Post"
		SET "locale" = $2, "title" = $3, "slug" = $4, "content" = $5,
		    "thumbnail" = NULLIF($6, ''), "thumbnailAlt" = $7, "mainTag" = $8, "tags" = $9,
		    "description" = $10, "status" = $11::"PostStatus", "edited" = true,
		    "editedById" = $12, "lastEditedAt" = $13, "updatedAt" = $13,
		    "postedAt" = CASE WHEN $14 THEN $13 ELSE "postedAt" END
		WHERE "id" = $1`
	if _, err = s.pool.Exec(
		ctx, q,
		existing.ID, nextLocale, strings.TrimSpace(in.Title), slug, strings.TrimSpace(in.Content),
		strings.TrimSpace(in.Thumbnail), thumbAlt, strings.TrimSpace(in.MainTag), cleanTags,
		desc, string(in.Status), editorID, now, refreshPostedAt,
	); err != nil {
		return "", "", fmt.Errorf("update post: %w", err)
	}

	if existing.Status == domain.PostStatusPublished || in.Status == domain.PostStatusPublished {
		s.InvalidatePostCaches(existing.Slug, slug)
		if existing.Status == domain.PostStatusPublished && in.Status != domain.PostStatusPublished {
			s.InvalidateCommentCaches(existing.ID)
		}
	} else if strings.TrimSpace(in.MainTag) != strings.TrimSpace(existing.MainTag) {
		s.InvalidateMainTagsCache()
	}
	return slug, in.Status, nil
}

// GetPostTranslations returns all saved translations for a post.
func (s *Store) GetPostTranslations(ctx context.Context, postID string) ([]PostTranslationRecord, error) {
	const q = `
		SELECT "locale", "title", COALESCE("description", ''), COALESCE("thumbnailAlt", ''), "content", "updatedAt"
		FROM "PostTranslation"
		WHERE "postId" = $1
		ORDER BY "locale" ASC`

	rows, err := s.pool.Query(ctx, q, postID)
	if err != nil {
		return nil, fmt.Errorf("query post translations: %w", err)
	}
	defer rows.Close()

	out := make([]PostTranslationRecord, 0)
	for rows.Next() {
		var rec PostTranslationRecord
		var updatedAt time.Time
		if err := rows.Scan(&rec.Locale, &rec.Title, &rec.Description, &rec.ThumbnailAlt, &rec.Content, &updatedAt); err != nil {
			return nil, fmt.Errorf("scan post translation: %w", err)
		}
		rec.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
		out = append(out, rec)
	}
	return out, rows.Err()
}

// UpsertPostTranslation creates or updates a single post translation.
func (s *Store) UpsertPostTranslation(ctx context.Context, postID, postSlug string, postStatus domain.PostStatus, locale, title, content, description, thumbnailAlt string) (string, error) {
	now := time.Now().UTC()
	const q = `
		INSERT INTO "PostTranslation" ("id", "postId", "locale", "title", "content", "description", "thumbnailAlt", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
		ON CONFLICT ("postId", "locale") DO UPDATE SET
			"title" = EXCLUDED."title",
			"content" = EXCLUDED."content",
			"description" = EXCLUDED."description",
			"thumbnailAlt" = EXCLUDED."thumbnailAlt",
			"updatedAt" = EXCLUDED."updatedAt"`
	if _, err := s.pool.Exec(ctx, q, domain.NewID(), postID, locale, strings.TrimSpace(title), strings.TrimSpace(content), strings.TrimSpace(description), strings.TrimSpace(thumbnailAlt), now); err != nil {
		return "", fmt.Errorf("upsert post translation: %w", err)
	}
	if postStatus == domain.PostStatusPublished {
		s.InvalidatePostCaches(postSlug)
	}
	return now.Format(time.RFC3339), nil
}

// ToggleBookmark toggles a user's bookmark on a published post atomically in a single DB round-trip.
func (s *Store) ToggleBookmark(ctx context.Context, userID, slug string) (bookmarked bool, count int, err error) {
	const q = `
		WITH target AS (
			SELECT "id" FROM "Post" WHERE "slug" = $2 AND "status" = 'published'
		),
		deleted AS (
			DELETE FROM "UserBookmark"
			WHERE "userId" = $1 AND "postId" IN (SELECT "id" FROM target)
			RETURNING "postId"
		),
		inserted AS (
			INSERT INTO "UserBookmark" ("userId", "postId", "createdAt")
			SELECT $1, target."id", $3
			FROM target
			WHERE NOT EXISTS (SELECT 1 FROM deleted)
			ON CONFLICT DO NOTHING
			RETURNING "postId"
		),
		updated AS (
			UPDATE "Post"
			SET "bookmarks" = CASE
				WHEN EXISTS (SELECT 1 FROM deleted) THEN GREATEST("bookmarks" - 1, 0)
				WHEN EXISTS (SELECT 1 FROM inserted) THEN "bookmarks" + 1
				ELSE "bookmarks"
			END
			WHERE "id" IN (SELECT "id" FROM target)
			RETURNING "bookmarks"
		)
		SELECT
			EXISTS(SELECT 1 FROM target) AS found,
			NOT EXISTS(SELECT 1 FROM deleted) AS bookmarked,
			COALESCE((SELECT "bookmarks" FROM updated), 0) AS bookmarks`

	var found bool
	if err = s.pool.QueryRow(ctx, q, userID, slug, time.Now().UTC()).Scan(&found, &bookmarked, &count); err != nil {
		return false, 0, fmt.Errorf("toggle bookmark: %w", err)
	}
	if !found {
		return false, 0, ErrNotFound
	}
	s.InvalidatePostCaches(slug)
	s.InvalidateUserProfileCaches(userID)
	return bookmarked, count, nil
}

// TrackView records a post view (deduped per authenticated user in UserView) in a single DB round-trip.
func (s *Store) TrackView(ctx context.Context, userID, slug string) (tracked bool, views int, err error) {
	if userID == "" {
		err = s.pool.QueryRow(
			ctx,
			`UPDATE "Post" SET "views" = "views" + 1 WHERE "slug" = $1 AND "status" = 'published' RETURNING "views"`,
			slug,
		).Scan(&views)
		if errors.Is(err, pgx.ErrNoRows) {
			return false, 0, ErrNotFound
		}
		if err != nil {
			return false, 0, fmt.Errorf("increment anon views: %w", err)
		}
		return true, views, nil
	}

	const q = `
		WITH target AS (
			SELECT "id" FROM "Post" WHERE "slug" = $2 AND "status" = 'published'
		),
		inserted AS (
			INSERT INTO "UserView" ("userId", "postId", "createdAt")
			SELECT $1, target."id", $3
			FROM target
			ON CONFLICT DO NOTHING
			RETURNING "postId"
		),
		updated AS (
			UPDATE "Post"
			SET "views" = "views" + 1
			WHERE "id" IN (SELECT "postId" FROM inserted)
			RETURNING "views"
		)
		SELECT
			EXISTS(SELECT 1 FROM target) AS found,
			EXISTS(SELECT 1 FROM inserted) AS tracked,
			COALESCE((SELECT "views" FROM updated), 0) AS views`

	var found bool
	if err = s.pool.QueryRow(ctx, q, userID, slug, time.Now().UTC()).Scan(&found, &tracked, &views); err != nil {
		return false, 0, fmt.Errorf("track user view: %w", err)
	}
	if !found {
		return false, 0, ErrNotFound
	}
	if !tracked {
		return false, 0, nil
	}
	s.InvalidateUserProfileCaches(userID)
	return true, views, nil
}

// GetCommentsForPost loads comments for a published post (0 DB queries on warm cache hit).
func (s *Store) GetCommentsForPost(ctx context.Context, postID string) ([]PostComment, error) {
	key := commentsCacheKey(postID)
	if cached, ok := cache.Get[[]PostComment](s.cache, key); ok {
		return cached, nil
	}
	return cache.GetOrLoad(ctx, s.cache, key, postCacheTTL, []string{cacheTagComments, cacheTagCommPrefix + postID}, func(loadCtx context.Context) ([]PostComment, error) {
		var status string
		err := s.pool.QueryRow(loadCtx, `SELECT "status"::text FROM "Post" WHERE "id" = $1`, postID).Scan(&status)
		if errors.Is(err, pgx.ErrNoRows) || status != string(domain.PostStatusPublished) {
			return nil, ErrNotFound
		}
		if err != nil {
			return nil, fmt.Errorf("check post for comments: %w", err)
		}
		return s.queryPublishedPostComments(loadCtx, postID)
	})
}

func (s *Store) getPublishedPostComments(ctx context.Context, postID string) ([]PostComment, error) {
	key := commentsCacheKey(postID)
	return cache.GetOrLoad(ctx, s.cache, key, postCacheTTL, []string{cacheTagComments, cacheTagCommPrefix + postID}, func(loadCtx context.Context) ([]PostComment, error) {
		return s.queryPublishedPostComments(loadCtx, postID)
	})
}

func (s *Store) queryPublishedPostComments(ctx context.Context, postID string) ([]PostComment, error) {
	const q = `
		SELECT c."id", c."text", c."postedAt", c."updatedAt", c."upvotes", c."downvotes",
		       u."id", COALESCE(u."name", ''), COALESCE(u."email", ''), COALESCE(u."image", ''),
		       COALESCE(u."profilePic", ''), COALESCE(u."username", ''), COALESCE(u."slug", '')
		FROM "Comment" c
		JOIN "User" u ON u."id" = c."authorId"
		WHERE c."postId" = $1
		ORDER BY c."postedAt" DESC, c."createdAt" DESC`

	rows, err := s.pool.Query(ctx, q, postID)
	if err != nil {
		return nil, fmt.Errorf("query post comments: %w", err)
	}
	defer rows.Close()

	out := make([]PostComment, 0)
	for rows.Next() {
		var (
			id, text                                        string
			postedAt, updatedAt                             time.Time
			upvotes, downvotes                              int
			aID, aName, aEmail, aImg, aPic, aUsername, aSlg string
		)
		if err := rows.Scan(&id, &text, &postedAt, &updatedAt, &upvotes, &downvotes, &aID, &aName, &aEmail, &aImg, &aPic, &aUsername, &aSlg); err != nil {
			return nil, fmt.Errorf("scan comment: %w", err)
		}
		out = append(out, PostComment{
			ID:        id,
			Text:      text,
			PostedAt:  postedAt.UTC().Format(time.RFC3339),
			UpdatedAt: updatedAt.UTC().Format(time.RFC3339),
			Edited:    !updatedAt.Equal(postedAt),
			Score:     upvotes - downvotes,
			Author: PostCommentAuthor{
				ID:             aID,
				Name:           firstNonEmptyString(aName, aUsername, aSlg, "User"),
				Slug:           firstNonEmptyString(aSlg, aID),
				ProfilePicture: domain.ResolveProfilePicture(aName, aEmail, aUsername, aImg, aPic),
			},
		})
	}
	return out, rows.Err()
}

// CreateComment inserts a comment on a published post and returns the serialized PostComment in one round-trip.
func (s *Store) CreateComment(ctx context.Context, authorID, postID, text string) (*PostComment, error) {
	id := domain.NewID()
	trimmedText := strings.TrimSpace(text)
	now := time.Now().UTC()

	const q = `
		WITH inserted AS (
			INSERT INTO "Comment" ("id", "text", "authorId", "postId", "postedAt", "createdAt", "updatedAt")
			SELECT $1, $2, $3, p."id", $5, $5, $5
			FROM "Post" p
			WHERE p."id" = $4 AND p."status" = 'published'
			RETURNING "id"
		)
		SELECT u."id", COALESCE(u."name", ''), COALESCE(u."email", ''),
		       COALESCE(u."image", ''), COALESCE(u."profilePic", ''),
		       COALESCE(u."username", ''), COALESCE(u."slug", '')
		FROM inserted
		JOIN "User" u ON u."id" = $3`

	var aID, aName, aEmail, aImg, aPic, aUsername, aSlug string
	err := s.pool.QueryRow(ctx, q, id, trimmedText, authorID, postID, now).Scan(
		&aID, &aName, &aEmail, &aImg, &aPic, &aUsername, &aSlug,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("insert comment: %w", err)
	}

	s.InvalidateCommentCaches(postID)
	s.InvalidateUserProfileCaches(authorID)
	return &PostComment{
		ID:        id,
		Text:      trimmedText,
		PostedAt:  now.Format(time.RFC3339),
		UpdatedAt: now.Format(time.RFC3339),
		Edited:    false,
		Score:     0,
		Author: PostCommentAuthor{
			ID:             aID,
			Name:           firstNonEmptyString(aName, aUsername, aSlug, "User"),
			Slug:           firstNonEmptyString(aSlug, aID),
			ProfilePicture: domain.ResolveProfilePicture(aName, aEmail, aUsername, aImg, aPic),
		},
	}, nil
}

// GetReadingProgress fetches persisted reading progress for a user/post pair.
func (s *Store) GetReadingProgress(ctx context.Context, userID, postID string) (int, error) {
	var pct int
	err := s.pool.QueryRow(ctx, `SELECT "percentageRead" FROM "Progress" WHERE "userId" = $1 AND "postId" = $2`, userID, postID).Scan(&pct)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("query reading progress: %w", err)
	}
	if !domain.ShouldPersistReadingProgress(pct) {
		return 0, ErrNotFound
	}
	return domain.ClampReadingProgress(pct), nil
}

// SaveReadingProgress updates or clears reading progress for a user/post pair.
func (s *Store) SaveReadingProgress(ctx context.Context, userID, postID string, rawPct int) (saved, cleared, ignored bool, percentage int, err error) {
	pct := domain.ClampReadingProgress(rawPct)
	if domain.ShouldClearReadingProgress(pct) {
		if _, err = s.pool.Exec(ctx, `DELETE FROM "Progress" WHERE "userId" = $1 AND "postId" = $2`, userID, postID); err != nil {
			return false, false, false, 0, fmt.Errorf("clear reading progress: %w", err)
		}
		return false, true, false, 0, nil
	}
	if !domain.ShouldPersistReadingProgress(pct) {
		return false, false, true, 0, nil
	}

	now := time.Now().UTC()
	const q = `
		INSERT INTO "Progress" ("userId", "postId", "percentageRead", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, $4)
		ON CONFLICT ("userId", "postId") DO UPDATE SET
			"percentageRead" = GREATEST("Progress"."percentageRead", EXCLUDED."percentageRead"),
			"updatedAt" = EXCLUDED."updatedAt"
		RETURNING "percentageRead"`
	if err = s.pool.QueryRow(ctx, q, userID, postID, pct, now).Scan(&percentage); err != nil {
		return false, false, false, 0, fmt.Errorf("upsert reading progress: %w", err)
	}
	return true, false, false, percentage, nil
}

// GetPublishedPostsForFeed returns the latest 50 published articles for RSS generation.
func (s *Store) GetPublishedPostsForFeed(ctx context.Context) ([]PostPageData, error) {
	const q = `
		SELECT p."id", p."locale", p."title", p."slug", p."content",
		       p."thumbnail", COALESCE(p."thumbnailAlt", ''), p."mainTag", p."tags",
		       COALESCE(p."description", ''), p."views", p."bookmarks", p."edited",
		       p."postedAt", p."lastEditedAt", p."updatedAt", p."authorId",
		       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", '')
		FROM "Post" p
		JOIN "User" u ON u."id" = p."authorId"
		WHERE p."status" = 'published'
		ORDER BY p."postedAt" DESC, p."createdAt" DESC
		LIMIT 50`

	rows, err := s.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("query feed posts: %w", err)
	}
	defer rows.Close()

	out := make([]PostPageData, 0)
	for rows.Next() {
		var (
			id, origLocale, title, slug, content, thumbAlt, mainTag, desc, authorID string
			thumbnail                                                               *string
			tags                                                                    []string
			views, bookmarks                                                        int
			edited                                                                  bool
			postedAt, updatedAt                                                     time.Time
			lastEditedAt                                                            *time.Time
			aName, aUsername, aSlug                                                 string
		)
		if err := rows.Scan(
			&id, &origLocale, &title, &slug, &content,
			&thumbnail, &thumbAlt, &mainTag, &tags,
			&desc, &views, &bookmarks, &edited,
			&postedAt, &lastEditedAt, &updatedAt, &authorID,
			&aName, &aUsername, &aSlug,
		); err != nil {
			return nil, fmt.Errorf("scan feed post: %w", err)
		}
		var lastEditedISO *string
		if lastEditedAt != nil {
			iso := lastEditedAt.UTC().Format(time.RFC3339)
			lastEditedISO = &iso
		}
		normLocale := domain.NormalizeLocale(origLocale)
		if strings.TrimSpace(thumbAlt) == "" {
			thumbAlt = title
		}
		out = append(out, PostPageData{
			ID:             id,
			Title:          title,
			Slug:           slug,
			Content:        content,
			Locale:         normLocale,
			OriginalLocale: normLocale,
			Thumbnail:      thumbnail,
			ThumbnailAlt:   thumbAlt,
			MainTag:        mainTag,
			Tags:           tags,
			Description:    domain.BuildPostDescription(content, desc),
			Views:          views,
			Bookmarks:      bookmarks,
			Edited:         edited,
			PostedAt:       postedAt.UTC().Format(time.RFC3339),
			LastEditedAt:   lastEditedISO,
			UpdatedAt:      updatedAt.UTC().Format(time.RFC3339),
			Status:         domain.PostStatusPublished,
			AuthorID:       authorID,
			Author: PostPageAuthor{
				ID:   authorID,
				Name: firstNonEmptyString(aName, aUsername, aSlug, authorID),
				Slug: firstNonEmptyString(aSlug, authorID),
			},
		})
	}
	return out, rows.Err()
}

// GetSitemapData returns published posts and authors with published posts for sitemap.xml.
func (s *Store) GetSitemapData(ctx context.Context) ([]SitemapPostRow, []SitemapAuthorRow, error) {
	var (
		posts   []SitemapPostRow
		authors []SitemapAuthorRow
	)

	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		const postQ = `
			SELECT p."slug", p."locale", p."postedAt", p."updatedAt", p."lastEditedAt",
			       COALESCE(ARRAY_AGG(t."locale") FILTER (WHERE t."locale" IS NOT NULL), ARRAY[]::text[])
			FROM "Post" p
			LEFT JOIN "PostTranslation" t ON t."postId" = p."id"
			WHERE p."status" = 'published'
			GROUP BY p."id"
			ORDER BY p."postedAt" DESC, p."updatedAt" DESC`

		pRows, err := s.pool.Query(gctx, postQ)
		if err != nil {
			return fmt.Errorf("query sitemap posts: %w", err)
		}
		defer pRows.Close()

		rows := make([]SitemapPostRow, 0)
		for pRows.Next() {
			var row SitemapPostRow
			var transLocales []string
			if scanErr := pRows.Scan(&row.Slug, &row.Locale, &row.PostedAt, &row.UpdatedAt, &row.LastEditedAt, &transLocales); scanErr != nil {
				return fmt.Errorf("scan sitemap post: %w", scanErr)
			}
			seen := make(map[string]struct{}, 1+len(transLocales))
			allLocales := make([]string, 0, 1+len(transLocales))
			normOrig := domain.NormalizeLocale(row.Locale)
			seen[normOrig] = struct{}{}
			allLocales = append(allLocales, normOrig)
			for _, raw := range transLocales {
				norm := domain.NormalizeLocale(raw)
				if _, ok := seen[norm]; !ok {
					seen[norm] = struct{}{}
					allLocales = append(allLocales, norm)
				}
			}
			row.Locales = allLocales
			rows = append(rows, row)
		}
		if iterErr := pRows.Err(); iterErr != nil {
			return fmt.Errorf("iterate sitemap posts: %w", iterErr)
		}
		posts = rows
		return nil
	})

	g.Go(func() error {
		const authorQ = `
			SELECT u."id", COALESCE(u."slug", ''),
			       COALESCE(MAX(COALESCE(p."lastEditedAt", p."updatedAt", p."postedAt")), u."updatedAt")
			FROM "User" u
			JOIN "Post" p ON p."authorId" = u."id" AND p."status" = 'published'
			GROUP BY u."id"
			ORDER BY u."updatedAt" DESC`

		aRows, err := s.pool.Query(gctx, authorQ)
		if err != nil {
			return fmt.Errorf("query sitemap authors: %w", err)
		}
		defer aRows.Close()

		rows := make([]SitemapAuthorRow, 0)
		for aRows.Next() {
			var row SitemapAuthorRow
			if err := aRows.Scan(&row.ID, &row.Slug, &row.UpdatedAt); err != nil {
				return fmt.Errorf("scan sitemap author: %w", err)
			}
			rows = append(rows, row)
		}
		if iterErr := aRows.Err(); iterErr != nil {
			return fmt.Errorf("iterate sitemap authors: %w", iterErr)
		}
		authors = rows
		return nil
	})

	if err := g.Wait(); err != nil {
		return nil, nil, err
	}
	return posts, authors, nil
}

// --- Internal sorting, filtering, hydration & recommendation helpers ---

func (s *Store) hydratePostUserState(ctx context.Context, posts []PostListItem, userID string) ([]PostListItem, error) {
	if len(posts) == 0 || userID == "" {
		return posts, nil
	}
	out := posts
	if err := s.hydratePostUserStateSlices(ctx, userID, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func applyPostUserStateSlices(bookmarked map[string]struct{}, progressByPost map[string]int, slicesList ...*[]PostListItem) {
	for _, sp := range slicesList {
		if sp == nil || len(*sp) == 0 {
			continue
		}
		next := make([]PostListItem, len(*sp))
		for i := range *sp {
			post := (*sp)[i]
			_, isBookmarked := bookmarked[post.ID]
			pct, hasStarted := progressByPost[post.ID]
			post.IsBookmarked = isBookmarked
			post.HasStartedReading = hasStarted
			if hasStarted {
				post.PercentRead = pct
			}
			next[i] = post
		}
		*sp = next
	}
}

// hydratePostUserStateSlices hydrates bookmark and reading progress across multiple post slices in 1 query.
func (s *Store) hydratePostUserStateSlices(ctx context.Context, userID string, slicesList ...*[]PostListItem) error {
	if userID == "" {
		return nil
	}
	seen := make(map[string]struct{})
	ids := make([]string, 0)
	for _, sp := range slicesList {
		if sp == nil {
			continue
		}
		for i := range *sp {
			id := (*sp)[i].ID
			if _, ok := seen[id]; !ok {
				seen[id] = struct{}{}
				ids = append(ids, id)
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}

	const q = `
		SELECT 'progress' AS kind, "postId", "percentageRead"
		FROM "Progress"
		WHERE "userId" = $1 AND "postId" = ANY($2::text[])
		UNION ALL
		SELECT 'bookmark' AS kind, "postId", 0
		FROM "UserBookmark"
		WHERE "userId" = $1 AND "postId" = ANY($2::text[])`

	rows, err := s.pool.Query(ctx, q, userID, ids)
	if err != nil {
		return fmt.Errorf("query user post state hydration: %w", err)
	}
	defer rows.Close()

	progressByPost := make(map[string]int)
	bookmarked := make(map[string]struct{})
	for rows.Next() {
		var (
			kind, postID string
			pct          int
		)
		if scanErr := rows.Scan(&kind, &postID, &pct); scanErr != nil {
			return fmt.Errorf("scan user post state hydration: %w", scanErr)
		}
		switch kind {
		case "progress":
			if domain.ShouldPersistReadingProgress(pct) {
				progressByPost[postID] = domain.ClampReadingProgress(pct)
			}
		case "bookmark":
			bookmarked[postID] = struct{}{}
		}
	}
	if iterErr := rows.Err(); iterErr != nil {
		return iterErr
	}

	applyPostUserStateSlices(bookmarked, progressByPost, slicesList...)
	return nil
}

// FilterUnreferencedImageURLs returns only URLs that are not referenced by any Post thumbnail, Post content, or PostTranslation content.
func (s *Store) FilterUnreferencedImageURLs(ctx context.Context, urls []string) ([]string, error) {
	cleaned := make([]string, 0, len(urls))
	for _, raw := range urls {
		if trimmed := strings.TrimSpace(raw); trimmed != "" {
			cleaned = append(cleaned, trimmed)
		}
	}
	if len(cleaned) == 0 {
		return nil, nil
	}

	const q = `
		SELECT u.url
		FROM UNNEST($1::text[]) WITH ORDINALITY AS u(url, ord)
		WHERE NOT EXISTS (
			SELECT 1 FROM "Post" p WHERE p."thumbnail" = u.url OR strpos(p."content", u.url) > 0
		) AND NOT EXISTS (
			SELECT 1 FROM "PostTranslation" t WHERE strpos(t."content", u.url) > 0
		)
		ORDER BY u.ord`

	rows, err := s.pool.Query(ctx, q, cleaned)
	if err != nil {
		return nil, fmt.Errorf("check image references: %w", err)
	}
	defer rows.Close()

	unreferenced := make([]string, 0, len(cleaned))
	for rows.Next() {
		var u string
		if scanErr := rows.Scan(&u); scanErr != nil {
			return nil, fmt.Errorf("scan unreferenced image URL: %w", scanErr)
		}
		unreferenced = append(unreferenced, u)
	}
	if iterErr := rows.Err(); iterErr != nil {
		return nil, fmt.Errorf("iterate unreferenced image URLs: %w", iterErr)
	}
	return unreferenced, nil
}

// CachedPostBytes caches rendered byte payloads (such as RSS/sitemap XML) under the post cache tag.
func (s *Store) CachedPostBytes(ctx context.Context, key string, ttl time.Duration, loader func(context.Context) ([]byte, error)) ([]byte, error) {
	return cache.GetOrLoad(ctx, s.cache, key, ttl, []string{cacheTagPosts}, loader)
}

type recommendationSignals struct {
	authorWeights  map[string]float64
	tagWeights     map[string]float64
	excludedIDs    map[string]struct{}
	bookmarkedIDs  map[string]struct{}
	progressByPost map[string]int
	hasSignals     bool
}

func (s *Store) getRecommendationSignals(ctx context.Context, userID string) (*recommendationSignals, error) {
	sig := &recommendationSignals{
		authorWeights:  make(map[string]float64),
		tagWeights:     make(map[string]float64),
		excludedIDs:    make(map[string]struct{}),
		bookmarkedIDs:  make(map[string]struct{}),
		progressByPost: make(map[string]int),
	}

	const q = `
		SELECT 'bookmark' AS kind, 0 AS score, p."id", p."authorId", p."mainTag", p."tags"
		FROM "UserBookmark" b JOIN "Post" p ON p."id" = b."postId" WHERE b."userId" = $1
		UNION ALL
		SELECT 'feedback' AS kind, f."score", p."id", p."authorId", p."mainTag", p."tags"
		FROM "Feedback" f JOIN "Post" p ON p."id" = f."postId" WHERE f."userId" = $1
		UNION ALL
		SELECT 'view' AS kind, 0 AS score, p."id", p."authorId", p."mainTag", p."tags"
		FROM "UserView" v JOIN "Post" p ON p."id" = v."postId" WHERE v."userId" = $1
		UNION ALL
		SELECT 'progress' AS kind, pr."percentageRead" AS score, pr."postId", '', '', ARRAY[]::text[]
		FROM "Progress" pr WHERE pr."userId" = $1 AND pr."percentageRead" > 10 AND pr."percentageRead" < 100`

	rows, err := s.pool.Query(ctx, q, userID)
	if err != nil {
		return nil, fmt.Errorf("query recommendation signals: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var (
			kind, postID, authorID, mainTag string
			score                           int
			tags                            []string
		)
		if err := rows.Scan(&kind, &score, &postID, &authorID, &mainTag, &tags); err != nil {
			return nil, fmt.Errorf("scan recommendation signal: %w", err)
		}
		if kind == "progress" {
			if domain.ShouldPersistReadingProgress(score) {
				sig.progressByPost[postID] = domain.ClampReadingProgress(score)
			}
			continue
		}
		sig.excludedIDs[postID] = struct{}{}
		switch kind {
		case "bookmark":
			sig.hasSignals = true
			sig.bookmarkedIDs[postID] = struct{}{}
			sig.authorWeights[authorID] += 5
			sig.tagWeights[mainTag] += 4
			for _, t := range tags {
				sig.tagWeights[t] += 3
			}
		case "feedback":
			if score < 0 {
				continue
			}
			sig.hasSignals = true
			weight := math.Max(2, float64(score+1))
			sig.authorWeights[authorID] += weight * 2
			sig.tagWeights[mainTag] += weight * 2
			for _, t := range tags {
				sig.tagWeights[t] += weight
			}
		case "view":
			sig.hasSignals = true
			sig.authorWeights[authorID]++
			sig.tagWeights[mainTag]++
			for _, t := range tags {
				sig.tagWeights[t] += 0.5
			}
		}
	}
	return sig, rows.Err()
}

func scoreRecommendedPost(post *PostListItem, sig *recommendationSignals, now time.Time) float64 {
	postedAt := post.postedAt
	if postedAt.IsZero() && post.Date != "" {
		if parsed, err := time.Parse(time.RFC3339, post.Date); err == nil {
			postedAt = parsed
		}
	}
	ageDays := 0.0
	if !postedAt.IsZero() {
		ageDays = math.Max(0, now.Sub(postedAt).Hours()/24)
	}
	recencyScore := math.Max(0, 6-ageDays/10)
	popularityScore := float64(post.Views)*0.02 + float64(post.Bookmarks)*0.35
	authorScore := sig.authorWeights[post.AuthorID]
	tagScore := sig.tagWeights[post.MainTag]
	for _, tag := range post.Tags {
		tagScore += sig.tagWeights[tag]
	}
	return tagScore + authorScore + popularityScore + recencyScore
}

func isSortedRecent(posts []PostListItem) bool {
	for i := 1; i < len(posts); i++ {
		if posts[i-1].Date < posts[i].Date ||
			(posts[i-1].Date == posts[i].Date && posts[i-1].UpdatedAt < posts[i].UpdatedAt) {
			return false
		}
	}
	return true
}

func sortRecentPosts(posts []PostListItem) []PostListItem {
	if isSortedRecent(posts) {
		return posts
	}
	out := slices.Clone(posts)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date > out[j].Date
		}
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	return out
}

func sortPopularPosts(posts []PostListItem, limit int) []PostListItem {
	out := slices.Clone(posts)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Views != out[j].Views {
			return out[i].Views > out[j].Views
		}
		if out[i].Bookmarks != out[j].Bookmarks {
			return out[i].Bookmarks > out[j].Bookmarks
		}
		return out[i].Date > out[j].Date
	})
	if limit > 0 && len(out) > limit {
		return slices.Clone(out[:limit])
	}
	return out
}

func sortTrendingPosts(posts []PostListItem, recentViews map[string]int, limit int) []PostListItem {
	if len(posts) == 0 {
		return posts
	}
	hasRecent := false
	for i := range posts {
		if recentViews[posts[i].ID] > 0 {
			hasRecent = true
			break
		}
	}
	if !hasRecent {
		return sortPopularPosts(posts, limit)
	}
	out := slices.Clone(posts)
	sort.SliceStable(out, func(i, j int) bool {
		rvI, rvJ := recentViews[out[i].ID], recentViews[out[j].ID]
		if rvI != rvJ {
			return rvI > rvJ
		}
		if out[i].Views != out[j].Views {
			return out[i].Views > out[j].Views
		}
		if out[i].Bookmarks != out[j].Bookmarks {
			return out[i].Bookmarks > out[j].Bookmarks
		}
		return out[i].Date > out[j].Date
	})
	if limit > 0 && len(out) > limit {
		return slices.Clone(out[:limit])
	}
	return out
}

func sortFallbackRecommendedPosts(posts []PostListItem, limit int) []PostListItem {
	popLimit := limit
	if popLimit < 10 {
		popLimit = 10
	}
	return mergeUniquePostLists([][]PostListItem{
		sortPopularPosts(posts, popLimit),
		sortRecentPosts(posts),
	}, limit)
}

func mergeUniquePostLists(lists [][]PostListItem, limit int) []PostListItem {
	seen := make(map[string]struct{}, max(limit, 8))
	merged := make([]PostListItem, 0, max(limit, 0))
	for _, list := range lists {
		for i := range list {
			if _, dup := seen[list[i].ID]; dup {
				continue
			}
			seen[list[i].ID] = struct{}{}
			merged = append(merged, list[i])
			if limit > 0 && len(merged) >= limit {
				return merged
			}
		}
	}
	return merged
}

func matchesQuery(post *PostListItem, lowerQuery string) bool {
	if containsLower(post.Title, lowerQuery) ||
		containsLower(post.Author, lowerQuery) ||
		containsLower(post.MainTag, lowerQuery) ||
		containsLower(post.Description, lowerQuery) {
		return true
	}
	for _, tag := range post.Tags {
		if containsLower(tag, lowerQuery) {
			return true
		}
	}
	return false
}

// containsLower reports whether haystack contains lowerNeedle case-insensitively without allocating for ASCII inputs.
func containsLower(haystack, lowerNeedle string) bool {
	if lowerNeedle == "" {
		return true
	}
	if len(haystack) < len(lowerNeedle) {
		return false
	}
	for i := range len(lowerNeedle) {
		if lowerNeedle[i] >= 0x80 {
			return strings.Contains(strings.ToLower(haystack), lowerNeedle)
		}
	}
	for i := range len(haystack) {
		if haystack[i] >= 0x80 {
			return strings.Contains(strings.ToLower(haystack), lowerNeedle)
		}
	}
	n := len(lowerNeedle)
	limit := len(haystack) - n
	first := lowerNeedle[0]
	for i := 0; i <= limit; i++ {
		c := haystack[i]
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		if c != first {
			continue
		}
		match := true
		for j := 1; j < n; j++ {
			hc := haystack[i+j]
			if hc >= 'A' && hc <= 'Z' {
				hc += 'a' - 'A'
			}
			if hc != lowerNeedle[j] {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

func matchesTagSlugSet(post *PostListItem, wanted map[string]struct{}) bool {
	if _, hit := wanted[domain.Slugify(post.MainTag)]; hit {
		return true
	}
	for _, t := range post.Tags {
		if _, hit := wanted[domain.Slugify(t)]; hit {
			return true
		}
	}
	return false
}

func paginatePosts(posts []PostListItem, page, limit int) []PostListItem {
	if limit <= 0 {
		return posts
	}
	if page < 1 {
		page = 1
	}
	start := (page - 1) * limit
	if start >= len(posts) {
		return []PostListItem{}
	}
	end := start + limit
	if end > len(posts) {
		end = len(posts)
	}
	return posts[start:end]
}

func buildTagOptions(rawTags map[string]struct{}, counts map[string]int, resolveSlug func(string) string) []PostTagOption {
	bySlug := make(map[string]PostTagOption, len(rawTags))
	for name := range rawTags {
		slug := resolveSlug(name)
		if slug == "" {
			continue
		}
		candidate := PostTagOption{
			Name:  name,
			Slug:  slug,
			Count: counts[slug],
		}
		existing, exists := bySlug[slug]
		if !exists || candidate.Count > existing.Count || (candidate.Count == existing.Count && candidate.Name < existing.Name) {
			bySlug[slug] = candidate
		}
	}
	out := make([]PostTagOption, 0, len(bySlug))
	for _, opt := range bySlug {
		out = append(out, opt)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].Name < out[j].Name
	})
	return out
}
