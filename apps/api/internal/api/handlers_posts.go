package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"golang.org/x/sync/errgroup"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

// PostPayload is the request payload for creating or updating a post.
type PostPayload struct {
	Locale       string   `json:"locale,omitempty"`
	Title        string   `json:"title"`
	Slug         string   `json:"slug,omitempty"`
	Content      string   `json:"content"`
	Thumbnail    string   `json:"thumbnail,omitempty"`
	ThumbnailAlt string   `json:"thumbnailAlt,omitempty"`
	MainTag      string   `json:"mainTag,omitempty"`
	Tags         []string `json:"tags,omitempty"`
	Description  string   `json:"description,omitempty"`
	Status       string   `json:"status,omitempty"`
}

// PostMutationResponse is returned when a post is created or updated.
type PostMutationResponse struct {
	ID     string            `json:"id"`
	Slug   string            `json:"slug"`
	Status domain.PostStatus `json:"status"`
}

// TranslationPayload is the request payload for saving a post translation.
type TranslationPayload struct {
	Locale       string `json:"locale"`
	Title        string `json:"title"`
	Content      string `json:"content"`
	Description  string `json:"description,omitempty"`
	ThumbnailAlt string `json:"thumbnailAlt,omitempty"`
}

func (s *Server) registerPostRoutes() {
	// GET /api/post/home
	type HomeInput struct {
		Lang string `query:"lang"`
	}
	type HomeOutput struct {
		CacheControl string `header:"Cache-Control"`
		Vary         string `header:"Vary"`
		Body         store.HomeCatalogsResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getHomeCatalogs",
		Method:      http.MethodGet,
		Path:        "/api/post/home",
		Summary:     "Get all home page post shelves (recent, trending, popular, recommended)",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *HomeInput) (*HomeOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		userID := ""
		if user != nil {
			userID = user.ID
		}
		catalogs, err := s.store.GetHomePageCatalogs(ctx, domain.NormalizeLocale(input.Lang), userID)
		if err != nil {
			return nil, s.internalError("Unable to load home catalogs.", err)
		}
		cc := "public, s-maxage=300, stale-while-revalidate=600"
		if userID != "" {
			cc = "private, no-store"
		}
		return &HomeOutput{CacheControl: cc, Vary: "Cookie", Body: *catalogs}, nil
	})

	// GET /api/post
	type ListPostsInput struct {
		Lang       string `query:"lang"`
		Sort       string `query:"sort"`
		Query      string `query:"q"`
		Tags       string `query:"tags"`
		ExcludeIDs string `query:"excludeIds"`
		Page       int    `query:"page" default:"1"`
		Limit      int    `query:"limit" default:"0"`
	}
	type ListPostsOutput struct {
		CacheControl string `header:"Cache-Control"`
		Vary         string `header:"Vary"`
		Body         store.PostCatalogResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "listPosts",
		Method:      http.MethodGet,
		Path:        "/api/post",
		Summary:     "List, search, filter, or recommend published posts",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *ListPostsInput) (*ListPostsOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		userID := ""
		if user != nil {
			userID = user.ID
		}
		limit := input.Limit
		if limit > 100 {
			limit = 100
		}
		page := input.Page
		if page < 1 {
			page = 1
		}
		res, err := s.store.GetPostCatalog(ctx, store.PostCatalogOptions{
			Page:       page,
			Limit:      limit,
			Query:      strings.TrimSpace(input.Query),
			TagSlugs:   splitCSV(input.Tags),
			Sort:       strings.ToLower(strings.TrimSpace(input.Sort)),
			UserID:     userID,
			Locale:     domain.NormalizeLocale(input.Lang),
			ExcludeIDs: splitCSV(input.ExcludeIDs),
		})
		if err != nil {
			return nil, s.internalError("Unable to load posts right now.", err)
		}
		cc := "public, s-maxage=300, stale-while-revalidate=600"
		if userID != "" {
			cc = "private, no-store"
		}
		return &ListPostsOutput{CacheControl: cc, Vary: "Cookie", Body: *res}, nil
	})

	// POST /api/post
	type CreatePostInput struct {
		Body PostPayload
	}
	type CreatePostOutput struct {
		Body PostMutationResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID:   "createPost",
		Method:        http.MethodPost,
		Path:          "/api/post",
		DefaultStatus: http.StatusCreated,
		Summary:       "Create a new blog post",
		Tags:          []string{"Posts"},
	}, func(ctx context.Context, input *CreatePostInput) (*CreatePostOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to create posts.")
		}
		mut, err := validatePostPayload(input.Body)
		if err != nil {
			return nil, err
		}
		id, slug, status, err := s.store.CreatePost(ctx, user.ID, mut)
		if err != nil {
			return nil, s.internalError("Unable to create post right now.", err)
		}
		return &CreatePostOutput{Body: PostMutationResponse{ID: id, Slug: slug, Status: status}}, nil
	})

	// GET /api/post/tags
	type TagsInput struct {
		Lang string `query:"lang"`
	}
	type TagsOutput struct {
		CacheControl string `header:"Cache-Control"`
		Body         store.PostTagCatalogResponse
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPostTags",
		Method:      http.MethodGet,
		Path:        "/api/post/tags",
		Summary:     "Get main and secondary tag catalogs with post counts",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *TagsInput) (*TagsOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		tags, err := s.store.GetPostTagCatalog(ctx, domain.NormalizeLocale(input.Lang))
		if err != nil {
			return nil, s.internalError("Unable to load tag data right now.", err)
		}
		return &TagsOutput{
			CacheControl: "public, s-maxage=300, stale-while-revalidate=600",
			Body:         *tags,
		}, nil
	})

	// GET /api/post/main-tags
	type MainTagsOutput struct {
		CacheControl string `header:"Cache-Control"`
		Body         struct {
			MainTags []string `json:"mainTags"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPostMainTags",
		Method:      http.MethodGet,
		Path:        "/api/post/main-tags",
		Summary:     "List distinct main tags for the post editor",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, _ *struct{}) (*MainTagsOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		tags, err := s.store.GetPostEditorMainTags(ctx)
		if err != nil {
			return nil, s.internalError("Unable to load main tags.", err)
		}
		out := &MainTagsOutput{
			CacheControl: "public, s-maxage=300, stale-while-revalidate=600",
		}
		out.Body.MainTags = tags
		return out, nil
	})

	// GET /api/post/slugs
	type SlugsOutput struct {
		Body struct {
			Slugs []string `json:"slugs"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPublishedPostSlugs",
		Method:      http.MethodGet,
		Path:        "/api/post/slugs",
		Summary:     "List all published post slugs",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, _ *struct{}) (*SlugsOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		slugs, err := s.store.GetPublishedPostSlugs(ctx)
		if err != nil {
			return nil, s.internalError("Unable to load post slugs.", err)
		}
		out := &SlugsOutput{}
		out.Body.Slugs = slugs
		return out, nil
	})

	// GET /api/post/{slug}
	type GetPostInput struct {
		Slug string `path:"slug"`
		Lang string `query:"lang"`
	}
	type GetPostOutput struct {
		CacheControl string `header:"Cache-Control"`
		Vary         string `header:"Vary"`
		Body         store.PostPageData
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPostBySlug",
		Method:      http.MethodGet,
		Path:        "/api/post/{slug}",
		Summary:     "Get a post by slug (honors draft visibility for authors/admins)",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *GetPostInput) (*GetPostOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		viewerID := ""
		viewerRole := domain.RoleMember
		if user != nil {
			viewerID = user.ID
			viewerRole = user.Role
		}
		applyTrans := strings.TrimSpace(input.Lang) != ""
		post, err := s.store.GetPostBySlug(ctx, input.Slug, input.Lang, applyTrans)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post.", err)
		}
		if !domain.CanViewPost(post.Status, post.AuthorID, viewerID, viewerRole) {
			return nil, huma.Error404NotFound("Post not found")
		}
		cc := "public, s-maxage=300, stale-while-revalidate=600"
		if post.Status != domain.PostStatusPublished {
			cc = "private, no-store"
		}
		return &GetPostOutput{
			CacheControl: cc,
			Vary:         "Cookie",
			Body:         *post,
		}, nil
	})

	// GET /api/post/{slug}/bundle (article + related + comments for SSR page loader)
	type GetPostBundleOutput struct {
		CacheControl string `header:"Cache-Control"`
		Body         store.PostPageBundle
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPostPageBundle",
		Method:      http.MethodGet,
		Path:        "/api/post/{slug}/bundle",
		Summary:     "Get localized article, related posts, and comments in one request",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *GetPostInput) (*GetPostBundleOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		viewerID := ""
		viewerRole := domain.RoleMember
		if user != nil {
			viewerID = user.ID
			viewerRole = user.Role
		}
		locale := domain.NormalizeLocale(input.Lang)
		bundle, err := s.store.GetPostPageBundle(ctx, input.Slug, locale, viewerID, viewerRole)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post bundle.", err)
		}

		cc := "public, s-maxage=300, stale-while-revalidate=600"
		if bundle.Post.Status != domain.PostStatusPublished {
			cc = "private, no-store"
		}
		return &GetPostBundleOutput{
			CacheControl: cc,
			Body:         *bundle,
		}, nil
	})

	// GET /api/post/{slug}/edit-bundle
	type GetPostEditInput struct {
		Slug string `path:"slug"`
	}
	type GetPostEditOutput struct {
		CacheControl string `header:"Cache-Control"`
		Body         store.PostEditBundle
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getPostEditBundle",
		Method:      http.MethodGet,
		Path:        "/api/post/{slug}/edit-bundle",
		Summary:     "Get raw post data, saved translations, and main tags for the editor",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *GetPostEditInput) (*GetPostEditOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit posts.")
		}
		post, err := s.store.GetPostBySlug(ctx, input.Slug, "", false)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post.", err)
		}
		if !domain.CanEditPost(post.AuthorID, user.ID, user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit this post.")
		}

		var (
			translations []store.PostTranslationRecord
			mainTags     []string
		)
		g, gctx := errgroup.WithContext(ctx)
		g.Go(func() error {
			var qErr error
			translations, qErr = s.store.GetPostTranslations(gctx, post.ID)
			return qErr
		})
		g.Go(func() error {
			var qErr error
			mainTags, qErr = s.store.GetPostEditorMainTags(gctx)
			return qErr
		})
		if err := g.Wait(); err != nil {
			return nil, s.internalError("Unable to load editor data.", err)
		}

		return &GetPostEditOutput{
			CacheControl: "private, no-store",
			Body: store.PostEditBundle{
				Post:         *post,
				Translations: translations,
				MainTags:     mainTags,
			},
		}, nil
	})

	// PATCH /api/post/{slug}
	type UpdatePostInput struct {
		Slug string `path:"slug"`
		Body PostPayload
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "updatePost",
		Method:      http.MethodPatch,
		Path:        "/api/post/{slug}",
		Summary:     "Update an existing post",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *UpdatePostInput) (*CreatePostOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit posts.")
		}
		existing, err := s.store.GetPostBySlug(ctx, input.Slug, "", false)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post.", err)
		}
		if !domain.CanEditPost(existing.AuthorID, user.ID, user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit this post.")
		}
		mut, err := validatePostPayload(input.Body)
		if err != nil {
			return nil, err
		}
		nextSlug, nextStatus, err := s.store.UpdatePost(ctx, existing, user.ID, mut)
		if err != nil {
			if errors.Is(err, store.ErrConflict) {
				return nil, huma.Error400BadRequest("A translation already exists for the selected original language.")
			}
			return nil, s.internalError("Unable to update post right now.", err)
		}
		return &CreatePostOutput{Body: PostMutationResponse{ID: existing.ID, Slug: nextSlug, Status: nextStatus}}, nil
	})

	// POST /api/post/{slug}/bookmark
	type SlugPathInput struct {
		Slug string `path:"slug"`
	}
	type BookmarkOutput struct {
		Body struct {
			Bookmarked bool `json:"bookmarked"`
			Bookmarks  int  `json:"bookmarks"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "togglePostBookmark",
		Method:      http.MethodPost,
		Path:        "/api/post/{slug}/bookmark",
		Summary:     "Toggle bookmark for a published post",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *SlugPathInput) (*BookmarkOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		bookmarked, count, err := s.store.ToggleBookmark(ctx, user.ID, input.Slug)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to update bookmark.", err)
		}
		out := &BookmarkOutput{}
		out.Body.Bookmarked = bookmarked
		out.Body.Bookmarks = count
		return out, nil
	})

	// POST /api/post/{slug}/view
	type ViewOutput struct {
		Body struct {
			Tracked bool `json:"tracked"`
			Views   int  `json:"views,omitempty"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "trackPostView",
		Method:      http.MethodPost,
		Path:        "/api/post/{slug}/view",
		Summary:     "Track a view on a published post",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *SlugPathInput) (*ViewOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		userID := ""
		if user != nil {
			userID = user.ID
		}
		tracked, views, err := s.store.TrackView(ctx, userID, input.Slug)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to track view.", err)
		}
		out := &ViewOutput{}
		out.Body.Tracked = tracked
		out.Body.Views = views
		return out, nil
	})

	// GET /api/post/{slug}/translations
	type TranslationsListOutput struct {
		Body struct {
			Translations []store.PostTranslationRecord `json:"translations"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "listPostTranslations",
		Method:      http.MethodGet,
		Path:        "/api/post/{slug}/translations",
		Summary:     "List translations for a post",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *SlugPathInput) (*TranslationsListOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit posts.")
		}
		post, err := s.store.GetPostBySlug(ctx, input.Slug, "", false)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post.", err)
		}
		if !domain.CanEditPost(post.AuthorID, user.ID, user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit this post.")
		}
		list, err := s.store.GetPostTranslations(ctx, post.ID)
		if err != nil {
			return nil, s.internalError("Unable to load translations right now.", err)
		}
		out := &TranslationsListOutput{}
		out.Body.Translations = list
		return out, nil
	})

	// POST /api/post/{slug}/translations
	type UpsertTranslationInput struct {
		Slug string `path:"slug"`
		Body TranslationPayload
	}
	type UpsertTranslationOutput struct {
		Body struct {
			Locale    string `json:"locale"`
			UpdatedAt string `json:"updatedAt"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "upsertPostTranslation",
		Method:      http.MethodPost,
		Path:        "/api/post/{slug}/translations",
		Summary:     "Create or update a post translation",
		Tags:        []string{"Posts"},
	}, func(ctx context.Context, input *UpsertTranslationInput) (*UpsertTranslationOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit posts.")
		}
		post, err := s.store.GetPostBySlug(ctx, input.Slug, "", false)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, s.internalError("Unable to load post.", err)
		}
		if !domain.CanEditPost(post.AuthorID, user.ID, user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit this post.")
		}
		locale := domain.ResolveLocale(input.Body.Locale)
		if locale == "" {
			return nil, huma.Error400BadRequest("Choose a valid translation locale.")
		}
		if locale == post.OriginalLocale {
			return nil, huma.Error400BadRequest("Translations must use a different language from the original post.")
		}
		title := strings.TrimSpace(input.Body.Title)
		content := strings.TrimSpace(input.Body.Content)
		if len(title) < 3 || len(title) > 160 {
			return nil, huma.Error400BadRequest("Title must be between 3 and 160 characters.")
		}
		if len(content) < 30 || strings.Contains(content, domain.PendingImagePrefix) {
			return nil, huma.Error400BadRequest("Translated content must be at least 30 characters with uploaded images.")
		}

		updatedAt, err := s.store.UpsertPostTranslation(ctx, post.ID, post.Slug, post.Status, locale, title, content, input.Body.Description, input.Body.ThumbnailAlt)
		if err != nil {
			return nil, s.internalError("Unable to save the translation right now.", err)
		}
		out := &UpsertTranslationOutput{}
		out.Body.Locale = locale
		out.Body.UpdatedAt = updatedAt
		return out, nil
	})
}

func validatePostPayload(p PostPayload) (store.PostMutationInput, error) {
	status := domain.PostStatusDraft
	if strings.TrimSpace(p.Status) != "" {
		parsed, ok := domain.ParsePostStatus(p.Status)
		if !ok {
			return store.PostMutationInput{}, huma.Error400BadRequest("Invalid post status.")
		}
		status = parsed
	}
	locale := domain.NormalizeLocale(p.Locale)
	title := strings.TrimSpace(p.Title)
	content := strings.TrimSpace(p.Content)
	thumb := strings.TrimSpace(p.Thumbnail)
	mainTag := strings.TrimSpace(p.MainTag)

	if strings.Contains(content, domain.PendingImagePrefix) || !domain.ValidateImageSource(thumb) {
		return store.PostMutationInput{}, huma.Error400BadRequest("Upload pending images before saving.")
	}
	if len(title) > 160 {
		return store.PostMutationInput{}, huma.Error400BadRequest("Title must be 160 characters or fewer.")
	}
	if len(p.Tags) > 8 {
		return store.PostMutationInput{}, huma.Error400BadRequest("A post can have at most 8 tags.")
	}
	if status != domain.PostStatusDraft {
		if len(title) < 3 {
			return store.PostMutationInput{}, huma.Error400BadRequest("Title must be at least 3 characters.")
		}
		if len(content) < 30 {
			return store.PostMutationInput{}, huma.Error400BadRequest("Post content must be at least 30 characters.")
		}
		if thumb == "" {
			return store.PostMutationInput{}, huma.Error400BadRequest("A cover thumbnail is required.")
		}
		if mainTag == "" {
			return store.PostMutationInput{}, huma.Error400BadRequest("A main tag is required.")
		}
		if len(p.Tags) == 0 {
			return store.PostMutationInput{}, huma.Error400BadRequest("Add at least one tag.")
		}
	}

	return store.PostMutationInput{
		Locale:       locale,
		Title:        title,
		Slug:         strings.TrimSpace(p.Slug),
		Content:      content,
		Thumbnail:    thumb,
		ThumbnailAlt: strings.TrimSpace(p.ThumbnailAlt),
		MainTag:      mainTag,
		Tags:         p.Tags,
		Description:  strings.TrimSpace(p.Description),
		Status:       status,
	}, nil
}

func splitCSV(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
