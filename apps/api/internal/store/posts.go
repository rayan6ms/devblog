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
			ORDER BY p."postedAt" DESC, p."createdAt" DESC`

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

// GetHomePageCatalogs builds the 4 home page shelves with optional user hydration.
func (s *Store) GetHomePageCatalogs(ctx context.Context, locale, userID string) (*HomeCatalogsResponse, error) {
	resolved := domain.NormalizeLocale(locale)
	if userID == "" {
		res, err := cache.GetOrLoad(ctx, s.cache, "home-catalogs:"+resolved, postCacheTTL, []string{cacheTagPosts, cacheTagTrending}, func(loadCtx context.Context) (HomeCatalogsResponse, error) {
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
		if err != nil {
			return nil, err
		}
		return &res, nil
	}

	var (
		posts       []PostListItem
		recentViews map[string]int
		sig         *recommendationSignals
	)
	g, gctx := errgroup.WithContext(ctx)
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
	g.Go(func() error {
		var qErr error
		sig, qErr = s.getRecommendationSignals(gctx, userID)
		return qErr
	})
	if err := g.Wait(); err != nil {
		return nil, err
	}

	res := buildHomePageCatalogs(posts, recentViews, sig)
	if err := s.hydratePostUserStateSlices(ctx, userID, &res.Recent, &res.Trending, &res.Popular, &res.Recommended); err != nil {
		return nil, err
	}
	return &res, nil
}

func buildHomePageCatalogs(posts []PostListItem, recentViews map[string]int, sig *recommendationSignals) HomeCatalogsResponse {
	recent := sortRecentPosts(posts)
	if len(recent) > 3 {
		recent = slices.Clone(recent[:3])
	} else {
		recent = slices.Clone(recent)
	}
	excluded := make(map[string]struct{}, len(recent))
	for i := range recent {
		excluded[recent[i].ID] = struct{}{}
	}

	trending := sortTrendingPosts(posts, recentViews, 6)
	popular := sortPopularPosts(posts, 3)

	recCandidates := make([]PostListItem, 0, len(posts))
	for i := range posts {
		if _, skip := excluded[posts[i].ID]; !skip {
			recCandidates = append(recCandidates, posts[i])
		}
	}

	var recommended []PostListItem
	if sig != nil && sig.hasSignals {
		scored := make([]PostListItem, 0, len(recCandidates))
		for i := range recCandidates {
			if _, seen := sig.excludedIDs[recCandidates[i].ID]; !seen {
				scored = append(scored, recCandidates[i])
			}
		}
		sort.SliceStable(scored, func(i, j int) bool {
			return scoreRecommendedPost(&scored[i], sig) > scoreRecommendedPost(&scored[j], sig)
		})
		if len(scored) > 5 {
			scored = scored[:5]
		}
		if len(scored) < 5 {
			recommended = mergeUniquePostLists([][]PostListItem{
				scored,
				sortFallbackRecommendedPosts(recCandidates, 5),
			}, 5)
		} else {
			recommended = scored
		}
	} else {
		recommended = sortFallbackRecommendedPosts(recCandidates, 5)
	}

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

	var (
		posts       []PostListItem
		recentViews map[string]int
	)
	if opts.Sort == "trending" {
		g, gctx := errgroup.WithContext(ctx)
		g.Go(func() error {
			var qErr error
			posts, qErr = s.GetPublishedPostSummaries(gctx, opts.Locale)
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
		posts, err = s.GetPublishedPostSummaries(ctx, opts.Locale)
		if err != nil {
			return nil, err
		}
	}

	q := strings.ToLower(strings.TrimSpace(opts.Query))
	filtered := posts
	if q != "" || len(opts.TagSlugs) > 0 {
		filtered = make([]PostListItem, 0, len(posts))
		for i := range posts {
			if q != "" && !matchesQuery(&posts[i], q) {
				continue
			}
			if len(opts.TagSlugs) > 0 && !matchesTagSlugs(&posts[i], opts.TagSlugs) {
				continue
			}
			filtered = append(filtered, posts[i])
		}
	}

	var sorted []PostListItem
	switch opts.Sort {
	case "trending":
		sorted = sortTrendingPosts(filtered, recentViews, 0)
	case "popular":
		sorted = sortPopularPosts(filtered, 0)
	default:
		sorted = sortRecentPosts(filtered)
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
	allPosts, err := s.GetPublishedPostSummaries(ctx, opts.Locale)
	if err != nil {
		return nil, err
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

	signals, err := s.getRecommendationSignals(ctx, opts.UserID)
	if err != nil {
		return nil, err
	}
	if !signals.hasSignals {
		hydrated, hydErr := s.hydratePostUserState(ctx, fallback, opts.UserID)
		if hydErr != nil {
			return nil, hydErr
		}
		return &PostCatalogResponse{Posts: hydrated, Total: len(hydrated)}, nil
	}

	type scoredItem struct {
		post  PostListItem
		score float64
	}
	scored := make([]scoredItem, 0, len(candidates))
	for i := range candidates {
		if _, seen := signals.excludedIDs[candidates[i].ID]; seen {
			continue
		}
		sc := scoreRecommendedPost(&candidates[i], signals)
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
	hydrated, err := s.hydratePostUserState(ctx, merged, opts.UserID)
	if err != nil {
		return nil, err
	}
	return &PostCatalogResponse{Posts: hydrated, Total: len(hydrated)}, nil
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

// GetPostEditorMainTags returns sorted distinct main tags across all posts.
func (s *Store) GetPostEditorMainTags(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT "mainTag" FROM "Post" WHERE TRIM("mainTag") <> '' ORDER BY "mainTag" ASC`)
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

// GetRelatedPostsSummary returns up to limit related published posts for the sidebar.
func (s *Store) GetRelatedPostsSummary(ctx context.Context, post *PostPageData, locale string, limit int) ([]RelatedPostSummary, error) {
	if limit <= 0 {
		limit = 3
	}
	resolved := domain.NormalizeLocale(locale)
	if post.Status != domain.PostStatusPublished {
		return s.queryRelatedPostsSummary(ctx, post, resolved, limit)
	}
	key := fmt.Sprintf("related:%s:%s:%d", post.ID, resolved, limit)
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

// ToggleBookmark toggles a user's bookmark on a published post atomically.
func (s *Store) ToggleBookmark(ctx context.Context, userID, slug string) (bookmarked bool, count int, err error) {
	var postID, status string
	err = s.pool.QueryRow(ctx, `SELECT "id", "status"::text FROM "Post" WHERE "slug" = $1`, slug).Scan(&postID, &status)
	if errors.Is(err, pgx.ErrNoRows) || status != string(domain.PostStatusPublished) {
		return false, 0, ErrNotFound
	}
	if err != nil {
		return false, 0, fmt.Errorf("lookup post for bookmark: %w", err)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, 0, fmt.Errorf("begin bookmark tx: %w", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }() //nolint:errcheck // rollback after commit is a no-op

	delTag, err := tx.Exec(ctx, `DELETE FROM "UserBookmark" WHERE "userId" = $1 AND "postId" = $2`, userID, postID)
	if err != nil {
		return false, 0, fmt.Errorf("delete bookmark: %w", err)
	}

	if delTag.RowsAffected() > 0 {
		if err = tx.QueryRow(ctx, `UPDATE "Post" SET "bookmarks" = GREATEST("bookmarks" - 1, 0) WHERE "id" = $1 RETURNING "bookmarks"`, postID).Scan(&count); err != nil {
			return false, 0, fmt.Errorf("decrement bookmarks: %w", err)
		}
		bookmarked = false
	} else {
		insTag, insErr := tx.Exec(ctx, `INSERT INTO "UserBookmark" ("userId", "postId", "createdAt") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, userID, postID, time.Now().UTC())
		if insErr != nil {
			return false, 0, fmt.Errorf("insert bookmark: %w", insErr)
		}
		if insTag.RowsAffected() > 0 {
			if err = tx.QueryRow(ctx, `UPDATE "Post" SET "bookmarks" = "bookmarks" + 1 WHERE "id" = $1 RETURNING "bookmarks"`, postID).Scan(&count); err != nil {
				return false, 0, fmt.Errorf("increment bookmarks: %w", err)
			}
		} else {
			if err = tx.QueryRow(ctx, `SELECT "bookmarks" FROM "Post" WHERE "id" = $1`, postID).Scan(&count); err != nil {
				return false, 0, fmt.Errorf("read bookmarks: %w", err)
			}
		}
		bookmarked = true
	}

	if err = tx.Commit(ctx); err != nil {
		return false, 0, fmt.Errorf("commit bookmark tx: %w", err)
	}
	s.InvalidatePostCaches(slug)
	s.InvalidateUserProfileCaches(userID)
	return bookmarked, count, nil
}

// TrackView records a post view (deduped per authenticated user in UserView).
func (s *Store) TrackView(ctx context.Context, userID, slug string) (tracked bool, views int, err error) {
	var postID, status string
	err = s.pool.QueryRow(ctx, `SELECT "id", "status"::text FROM "Post" WHERE "slug" = $1`, slug).Scan(&postID, &status)
	if errors.Is(err, pgx.ErrNoRows) || status != string(domain.PostStatusPublished) {
		return false, 0, ErrNotFound
	}
	if err != nil {
		return false, 0, fmt.Errorf("lookup post for view: %w", err)
	}

	if userID == "" {
		if err = s.pool.QueryRow(ctx, `UPDATE "Post" SET "views" = "views" + 1 WHERE "id" = $1 RETURNING "views"`, postID).Scan(&views); err != nil {
			return false, 0, fmt.Errorf("increment anon views: %w", err)
		}
		return true, views, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, 0, fmt.Errorf("begin view tx: %w", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }() //nolint:errcheck // rollback after commit is a no-op

	tag, err := tx.Exec(ctx, `INSERT INTO "UserView" ("userId", "postId", "createdAt") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, userID, postID, time.Now().UTC())
	if err != nil {
		return false, 0, fmt.Errorf("insert user view: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, 0, nil
	}
	if err = tx.QueryRow(ctx, `UPDATE "Post" SET "views" = "views" + 1 WHERE "id" = $1 RETURNING "views"`, postID).Scan(&views); err != nil {
		return false, 0, fmt.Errorf("increment user views: %w", err)
	}
	if err = tx.Commit(ctx); err != nil {
		return false, 0, fmt.Errorf("commit view tx: %w", err)
	}
	s.InvalidateUserProfileCaches(userID)
	return true, views, nil
}

// GetCommentsForPost loads comments for a published post (cached).
func (s *Store) GetCommentsForPost(ctx context.Context, postID string) ([]PostComment, error) {
	var status string
	err := s.pool.QueryRow(ctx, `SELECT "status"::text FROM "Post" WHERE "id" = $1`, postID).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) || status != string(domain.PostStatusPublished) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("check post for comments: %w", err)
	}

	return s.getPublishedPostComments(ctx, postID)
}

func (s *Store) getPublishedPostComments(ctx context.Context, postID string) ([]PostComment, error) {
	key := "comments:" + postID
	return cache.GetOrLoad(ctx, s.cache, key, postCacheTTL, []string{cacheTagCommPrefix + postID}, func(loadCtx context.Context) ([]PostComment, error) {
		const q = `
			SELECT c."id", c."text", c."postedAt", c."updatedAt", c."upvotes", c."downvotes",
			       u."id", COALESCE(u."name", ''), COALESCE(u."email", ''), COALESCE(u."image", ''),
			       COALESCE(u."profilePic", ''), COALESCE(u."username", ''), COALESCE(u."slug", '')
			FROM "Comment" c
			JOIN "User" u ON u."id" = c."authorId"
			WHERE c."postId" = $1
			ORDER BY c."postedAt" DESC, c."createdAt" DESC`

		rows, err := s.pool.Query(loadCtx, q, postID)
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
	})
}

// CreateComment inserts a comment on a published post and returns the serialized PostComment.
func (s *Store) CreateComment(ctx context.Context, authorID, postID, text string) (*PostComment, error) {
	var slug, status string
	err := s.pool.QueryRow(ctx, `SELECT "slug", "status"::text FROM "Post" WHERE "id" = $1`, postID).Scan(&slug, &status)
	if errors.Is(err, pgx.ErrNoRows) || status != string(domain.PostStatusPublished) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("lookup post for comment: %w", err)
	}

	id := domain.NewID()
	now := time.Now().UTC()
	const insertQ = `
		INSERT INTO "Comment" ("id", "text", "authorId", "postId", "postedAt", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, $5, $5, $5)`
	if _, execErr := s.pool.Exec(ctx, insertQ, id, strings.TrimSpace(text), authorID, postID, now); execErr != nil {
		return nil, fmt.Errorf("insert comment: %w", execErr)
	}

	author, err := s.FindAuthUserByID(ctx, authorID)
	if err != nil {
		return nil, err
	}

	s.InvalidateCommentCaches(postID)
	s.InvalidateUserProfileCaches(authorID)
	return &PostComment{
		ID:        id,
		Text:      strings.TrimSpace(text),
		PostedAt:  now.Format(time.RFC3339),
		UpdatedAt: now.Format(time.RFC3339),
		Edited:    false,
		Score:     0,
		Author: PostCommentAuthor{
			ID:             author.ID,
			Name:           firstNonEmptyString(author.Name, author.Username, author.Slug, "User"),
			Slug:           firstNonEmptyString(author.Slug, author.ID),
			ProfilePicture: domain.ResolveProfilePicture(author.Name, author.Email, author.Username, author.Image, author.ProfilePic),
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
	const postQ = `
		SELECT p."slug", p."locale", p."postedAt", p."updatedAt", p."lastEditedAt",
		       COALESCE(ARRAY_AGG(t."locale") FILTER (WHERE t."locale" IS NOT NULL), ARRAY[]::text[])
		FROM "Post" p
		LEFT JOIN "PostTranslation" t ON t."postId" = p."id"
		WHERE p."status" = 'published'
		GROUP BY p."id"
		ORDER BY p."postedAt" DESC, p."updatedAt" DESC`

	pRows, err := s.pool.Query(ctx, postQ)
	if err != nil {
		return nil, nil, fmt.Errorf("query sitemap posts: %w", err)
	}
	defer pRows.Close()

	posts := make([]SitemapPostRow, 0)
	for pRows.Next() {
		var row SitemapPostRow
		var transLocales []string
		if scanErr := pRows.Scan(&row.Slug, &row.Locale, &row.PostedAt, &row.UpdatedAt, &row.LastEditedAt, &transLocales); scanErr != nil {
			return nil, nil, fmt.Errorf("scan sitemap post: %w", scanErr)
		}
		seen := make(map[string]struct{})
		allLocales := make([]string, 0, 1+len(transLocales))
		for _, raw := range append([]string{row.Locale}, transLocales...) {
			norm := domain.NormalizeLocale(raw)
			if _, ok := seen[norm]; !ok {
				seen[norm] = struct{}{}
				allLocales = append(allLocales, norm)
			}
		}
		row.Locales = allLocales
		posts = append(posts, row)
	}
	if iterErr := pRows.Err(); iterErr != nil {
		return nil, nil, fmt.Errorf("iterate sitemap posts: %w", iterErr)
	}

	const authorQ = `
		SELECT u."id", COALESCE(u."slug", ''),
		       COALESCE(MAX(COALESCE(p."lastEditedAt", p."updatedAt", p."postedAt")), u."updatedAt")
		FROM "User" u
		JOIN "Post" p ON p."authorId" = u."id" AND p."status" = 'published'
		GROUP BY u."id"
		ORDER BY u."updatedAt" DESC`

	aRows, err := s.pool.Query(ctx, authorQ)
	if err != nil {
		return nil, nil, fmt.Errorf("query sitemap authors: %w", err)
	}
	defer aRows.Close()

	authors := make([]SitemapAuthorRow, 0)
	for aRows.Next() {
		var row SitemapAuthorRow
		if err := aRows.Scan(&row.ID, &row.Slug, &row.UpdatedAt); err != nil {
			return nil, nil, fmt.Errorf("scan sitemap author: %w", err)
		}
		authors = append(authors, row)
	}
	return posts, authors, aRows.Err()
}

// --- Internal sorting, filtering, hydration & recommendation helpers ---

func (s *Store) hydratePostUserState(ctx context.Context, posts []PostListItem, userID string) ([]PostListItem, error) {
	if len(posts) == 0 || userID == "" {
		return posts, nil
	}
	ids := make([]string, len(posts))
	for i := range posts {
		ids[i] = posts[i].ID
	}

	progressByPost := make(map[string]int)
	pRows, err := s.pool.Query(ctx, `SELECT "postId", "percentageRead" FROM "Progress" WHERE "userId" = $1 AND "postId" = ANY($2::text[])`, userID, ids)
	if err != nil {
		return nil, fmt.Errorf("query progress hydration: %w", err)
	}
	defer pRows.Close()
	for pRows.Next() {
		var postID string
		var pct int
		if scanErr := pRows.Scan(&postID, &pct); scanErr != nil {
			return nil, fmt.Errorf("scan progress hydration: %w", scanErr)
		}
		if domain.ShouldPersistReadingProgress(pct) {
			progressByPost[postID] = domain.ClampReadingProgress(pct)
		}
	}
	if iterErr := pRows.Err(); iterErr != nil {
		return nil, iterErr
	}

	bookmarked := make(map[string]struct{})
	bRows, err := s.pool.Query(ctx, `SELECT "postId" FROM "UserBookmark" WHERE "userId" = $1 AND "postId" = ANY($2::text[])`, userID, ids)
	if err != nil {
		return nil, fmt.Errorf("query bookmark hydration: %w", err)
	}
	defer bRows.Close()
	for bRows.Next() {
		var postID string
		if scanErr := bRows.Scan(&postID); scanErr != nil {
			return nil, fmt.Errorf("scan bookmark hydration: %w", scanErr)
		}
		bookmarked[postID] = struct{}{}
	}
	if iterErr := bRows.Err(); iterErr != nil {
		return nil, iterErr
	}

	hydrated := make([]PostListItem, len(posts))
	for i := range posts {
		post := posts[i]
		_, isBookmarked := bookmarked[post.ID]
		pct, hasStarted := progressByPost[post.ID]
		post.IsBookmarked = isBookmarked
		post.HasStartedReading = hasStarted
		if hasStarted {
			post.PercentRead = pct
		}
		hydrated[i] = post
	}
	return hydrated, nil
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
	return nil
}

// FilterUnreferencedImageURLs returns only URLs that are not referenced by any Post thumbnail, Post content, or PostTranslation content.
func (s *Store) FilterUnreferencedImageURLs(ctx context.Context, urls []string) ([]string, error) {
	if len(urls) == 0 {
		return nil, nil
	}
	unreferenced := make([]string, 0, len(urls))
	const q = `
		SELECT EXISTS(
			SELECT 1 FROM "Post" WHERE "thumbnail" = $1 OR strpos("content", $1) > 0
		) OR EXISTS(
			SELECT 1 FROM "PostTranslation" WHERE strpos("content", $1) > 0
		)`
	for _, raw := range urls {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		var referenced bool
		if err := s.pool.QueryRow(ctx, q, trimmed).Scan(&referenced); err != nil {
			return nil, fmt.Errorf("check image references: %w", err)
		}
		if !referenced {
			unreferenced = append(unreferenced, trimmed)
		}
	}
	return unreferenced, nil
}

// CachedPostBytes caches rendered byte payloads (such as RSS/sitemap XML) under the post cache tag.
func (s *Store) CachedPostBytes(ctx context.Context, key string, ttl time.Duration, loader func(context.Context) ([]byte, error)) ([]byte, error) {
	return cache.GetOrLoad(ctx, s.cache, key, ttl, []string{cacheTagPosts}, loader)
}

type recommendationSignals struct {
	authorWeights map[string]float64
	tagWeights    map[string]float64
	excludedIDs   map[string]struct{}
	hasSignals    bool
}

func (s *Store) getRecommendationSignals(ctx context.Context, userID string) (*recommendationSignals, error) {
	sig := &recommendationSignals{
		authorWeights: make(map[string]float64),
		tagWeights:    make(map[string]float64),
		excludedIDs:   make(map[string]struct{}),
	}

	const q = `
		SELECT 'bookmark' AS kind, 0 AS score, p."id", p."authorId", p."mainTag", p."tags"
		FROM "UserBookmark" b JOIN "Post" p ON p."id" = b."postId" WHERE b."userId" = $1
		UNION ALL
		SELECT 'feedback' AS kind, f."score", p."id", p."authorId", p."mainTag", p."tags"
		FROM "Feedback" f JOIN "Post" p ON p."id" = f."postId" WHERE f."userId" = $1
		UNION ALL
		SELECT 'view' AS kind, 0 AS score, p."id", p."authorId", p."mainTag", p."tags"
		FROM "UserView" v JOIN "Post" p ON p."id" = v."postId" WHERE v."userId" = $1`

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
		sig.excludedIDs[postID] = struct{}{}
		switch kind {
		case "bookmark":
			sig.hasSignals = true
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

func scoreRecommendedPost(post *PostListItem, sig *recommendationSignals) float64 {
	postedAt, err := time.Parse(time.RFC3339, post.Date)
	ageDays := 0.0
	if err == nil {
		ageDays = math.Max(0, time.Since(postedAt).Hours()/24)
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
		return out[:limit]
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
		return out[:limit]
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
	seen := make(map[string]struct{})
	merged := make([]PostListItem, 0)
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

func matchesQuery(post *PostListItem, q string) bool {
	if strings.Contains(strings.ToLower(post.Title), q) ||
		strings.Contains(strings.ToLower(post.Author), q) ||
		strings.Contains(strings.ToLower(post.MainTag), q) ||
		strings.Contains(strings.ToLower(post.Description), q) {
		return true
	}
	for _, tag := range post.Tags {
		if strings.Contains(strings.ToLower(tag), q) {
			return true
		}
	}
	return false
}

func matchesTagSlugs(post *PostListItem, tagSlugs []string) bool {
	mainSlug := domain.Slugify(post.MainTag)
	tagSlugSet := make(map[string]struct{}, 1+len(post.Tags))
	tagSlugSet[mainSlug] = struct{}{}
	for _, t := range post.Tags {
		tagSlugSet[domain.Slugify(t)] = struct{}{}
	}
	for _, wanted := range tagSlugs {
		if _, hit := tagSlugSet[wanted]; hit {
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
