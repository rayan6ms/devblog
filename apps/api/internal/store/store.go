package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/errgroup"
	"golang.org/x/sync/singleflight"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/cache"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

const (
	postCacheTTL          = 5 * time.Minute
	trendingWindow        = 30 * 24 * time.Hour
	cacheTagPosts         = "posts"
	cacheTagMainTags      = "editor-main-tags"
	cacheTagTrending      = "trending-views"
	cacheTagComments      = "comments"
	cacheTagPostPrefix    = "post:"
	cacheTagCommPrefix    = "comments:"
	cacheTagProfilePrefix = "profile:"
	authRefreshBudget     = 10 * time.Second
)

// Store wraps the PostgreSQL pool and read cache.
type Store struct {
	pool             *pgxpool.Pool
	cache            *cache.Store
	ownerEmail       string
	authRefreshGroup singleflight.Group
}

// Options tunes PostgreSQL connection pooling for long-lived servers, serverless functions, or CLI commands.
type Options struct {
	MaxConns   int32
	Serverless bool
	SkipPing   bool
}

// New creates a Store connected to PostgreSQL with default server pool settings.
func New(ctx context.Context, databaseURL, ownerEmail string) (*Store, error) {
	return NewWithOptions(ctx, databaseURL, ownerEmail, Options{})
}

// NewWithOptions creates a Store connected to PostgreSQL with explicit pool options.
func NewWithOptions(ctx context.Context, databaseURL, ownerEmail string, opts Options) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database URL: %w", err)
	}
	applyPoolConfig(cfg, opts)

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}
	if !opts.SkipPing {
		if err := pingWithRetry(ctx, pool); err != nil {
			pool.Close()
			return nil, fmt.Errorf("ping postgres: %w", err)
		}
	}

	return &Store{
		pool:       pool,
		cache:      cache.New(),
		ownerEmail: ownerEmail,
	}, nil
}

func applyPoolConfig(cfg *pgxpool.Config, opts Options) {
	cfg.MinConns = 0
	// Bound per-connection prepared statement & description caches to keep both Go heap and Postgres backend memory lean.
	cfg.ConnConfig.StatementCacheCapacity = 64
	cfg.ConnConfig.DescriptionCacheCapacity = 64
	switch {
	case opts.MaxConns > 0:
		cfg.MaxConns = opts.MaxConns
	case opts.Serverless:
		cfg.MaxConns = 2
	default:
		cfg.MaxConns = 8
	}
	if opts.Serverless {
		cfg.MaxConnIdleTime = 15 * time.Second
		cfg.MaxConnLifetime = 5 * time.Minute
		cfg.MaxConnLifetimeJitter = 15 * time.Second
		cfg.HealthCheckPeriod = 30 * time.Second
	} else {
		cfg.MaxConnIdleTime = 2 * time.Minute
		cfg.MaxConnLifetime = 15 * time.Minute
		cfg.MaxConnLifetimeJitter = 30 * time.Second
	}
}

func pingWithRetry(ctx context.Context, pool *pgxpool.Pool) error {
	backoffs := []time.Duration{0, 250 * time.Millisecond, 600 * time.Millisecond}
	var lastErr error
	for _, wait := range backoffs {
		if wait > 0 {
			timer := time.NewTimer(wait)
			select {
			case <-ctx.Done():
				timer.Stop()
				return ctx.Err()
			case <-timer.C:
			}
		}
		err := pool.Ping(ctx)
		if err == nil {
			return nil
		}
		lastErr = err
	}
	return lastErr
}

// Close releases all database connections.
func (s *Store) Close() {
	if s != nil && s.pool != nil {
		s.pool.Close()
	}
}

// Ping verifies database connectivity.
func (s *Store) Ping(ctx context.Context) error {
	if s == nil || s.pool == nil {
		return errors.New("database pool not initialized")
	}
	return s.pool.Ping(ctx)
}

// InvalidatePostCaches invalidates cached post lists, trending counters, editor main tags, and specific slugs.
func (s *Store) InvalidatePostCaches(slugs ...string) {
	tags := make([]string, 0, 3+len(slugs))
	tags = append(tags, cacheTagPosts, cacheTagMainTags, cacheTagTrending)
	for _, slug := range slugs {
		if trimmed := strings.TrimSpace(slug); trimmed != "" {
			tags = append(tags, cacheTagPostPrefix+trimmed)
		}
	}
	s.cache.InvalidateTags(tags...)
}

// InvalidateMainTagsCache invalidates cached editor main-tag suggestions (e.g. when drafts add new tags).
func (s *Store) InvalidateMainTagsCache() {
	s.cache.InvalidateTags(cacheTagMainTags)
}

// InvalidateCommentCaches invalidates cached comments for postID.
func (s *Store) InvalidateCommentCaches(postID string) {
	if postID != "" {
		s.cache.InvalidateTags(cacheTagCommPrefix + postID)
	}
}

// InvalidateUserProfileCaches invalidates cached public profiles for userID across all lookup keys and locales.
func (s *Store) InvalidateUserProfileCaches(userID string) {
	if trimmed := strings.TrimSpace(userID); trimmed != "" {
		s.cache.InvalidateTags(cacheTagProfilePrefix + trimmed)
	}
}

// FindAuthUserByEmail fetches credentials & session fields by email.
func (s *Store) FindAuthUserByEmail(ctx context.Context, email string) (*AuthUserRow, error) {
	const q = `
		SELECT "id", COALESCE("name", ''), COALESCE("email", ''), "emailVerified",
		       COALESCE("passwordHash", ''), COALESCE("image", ''), COALESCE("profilePic", ''),
		       COALESCE("username", ''), COALESCE("slug", ''), "role"::text
		FROM "User"
		WHERE "email" = $1
		LIMIT 1`

	var row AuthUserRow
	var roleStr string
	err := s.pool.QueryRow(ctx, q, domain.NormalizeEmail(email)).Scan(
		&row.ID, &row.Name, &row.Email, &row.EmailVerified, &row.PasswordHash,
		&row.Image, &row.ProfilePic, &row.Username, &row.Slug, &roleStr,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find user by email: %w", err)
	}
	row.Role = domain.ResolveRole(roleStr)
	return &row, nil
}

// FindAuthUserByID fetches session fields by user ID, coalescing simultaneous in-flight lookups for the same user.
func (s *Store) FindAuthUserByID(ctx context.Context, id string) (*AuthUserRow, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	val, err, _ := s.authRefreshGroup.Do(id, func() (any, error) {
		queryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), authRefreshBudget)
		defer cancel()

		const q = `
			SELECT "id", COALESCE("name", ''), COALESCE("email", ''), "emailVerified",
			       COALESCE("passwordHash", ''), COALESCE("image", ''), COALESCE("profilePic", ''),
			       COALESCE("username", ''), COALESCE("slug", ''), "role"::text
			FROM "User"
			WHERE "id" = $1
			LIMIT 1`

		var row AuthUserRow
		var roleStr string
		err := s.pool.QueryRow(queryCtx, q, id).Scan(
			&row.ID, &row.Name, &row.Email, &row.EmailVerified, &row.PasswordHash,
			&row.Image, &row.ProfilePic, &row.Username, &row.Slug, &roleStr,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		if err != nil {
			return nil, fmt.Errorf("find user by id: %w", err)
		}
		row.Role = domain.ResolveRole(roleStr)
		return row, nil
	})
	if err != nil {
		return nil, err
	}
	row, _ := val.(AuthUserRow) //nolint:errcheck // singleflight only returns AuthUserRow
	return &row, nil
}

// RegisterUser creates a new credentials-based user account.
func (s *Store) RegisterUser(ctx context.Context, name, email, passwordHash string) (*AuthUserRow, error) {
	normalizedEmail := domain.NormalizeEmail(email)
	if _, err := s.FindAuthUserByEmail(ctx, normalizedEmail); err == nil {
		return nil, ErrConflict
	} else if !errors.Is(err, ErrNotFound) {
		return nil, err
	}

	base := strings.TrimSpace(name)
	if base == "" {
		base, _, _ = strings.Cut(normalizedEmail, "@")
	}
	username, err := s.ensureUniqueUsername(ctx, base, "")
	if err != nil {
		return nil, err
	}
	slug, err := s.ensureUniqueSlug(ctx, base, "")
	if err != nil {
		return nil, err
	}

	id := domain.NewID()
	// Credentials registration does not verify email ownership; never auto-promote to owner here.
	role := domain.RoleMember
	now := time.Now().UTC()

	const q = `
		INSERT INTO "User" ("id", "name", "email", "passwordHash", "username", "slug", "role", "createdAt", "updatedAt")
		VALUES ($1, $2, $3, $4, $5, $6, $7::"Role", $8, $8)`
	if _, err := s.pool.Exec(ctx, q, id, strings.TrimSpace(name), normalizedEmail, passwordHash, username, slug, string(role), now); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("insert user: %w", err)
	}

	return &AuthUserRow{
		ID:           id,
		Name:         strings.TrimSpace(name),
		Email:        normalizedEmail,
		PasswordHash: passwordHash,
		Username:     username,
		Slug:         slug,
		Role:         role,
	}, nil
}

// UpsertOAuthUser links or creates a User + Account record for an OAuth login.
func (s *Store) UpsertOAuthUser(ctx context.Context, profile *auth.OAuthProfile) (*AuthUserRow, error) {
	// 1. Single JOIN lookup for an already-linked OAuth account.
	const linkedQuery = `
		SELECT u."id", COALESCE(u."name", ''), COALESCE(u."email", ''), u."emailVerified",
		       COALESCE(u."passwordHash", ''), COALESCE(u."image", ''), COALESCE(u."profilePic", ''),
		       COALESCE(u."username", ''), COALESCE(u."slug", ''), u."role"::text
		FROM "Account" a
		JOIN "User" u ON u."id" = a."userId"
		WHERE a."provider" = $1 AND a."providerAccountId" = $2
		LIMIT 1`

	var existing *AuthUserRow
	var linkedRow AuthUserRow
	var linkedRoleStr string
	err := s.pool.QueryRow(ctx, linkedQuery, profile.Provider, profile.ProviderAccountID).Scan(
		&linkedRow.ID, &linkedRow.Name, &linkedRow.Email, &linkedRow.EmailVerified,
		&linkedRow.PasswordHash, &linkedRow.Image, &linkedRow.ProfilePic,
		&linkedRow.Username, &linkedRow.Slug, &linkedRoleStr,
	)
	if err == nil {
		linkedRow.Role = domain.ResolveRole(linkedRoleStr)
		existing = &linkedRow
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("lookup oauth account: %w", err)
	}

	// 2. If not linked yet, only auto-link by email when the provider confirmed email_verified=true.
	// Refuse linking onto an unverified password-only account to prevent account pre-hijacking.
	if existing == nil && profile.EmailVerified && profile.Email != "" {
		found, lookupErr := s.FindAuthUserByEmail(ctx, profile.Email)
		if lookupErr == nil {
			if found.PasswordHash != "" && found.EmailVerified == nil {
				return nil, ErrEmailAccountExists
			}
			existing = found
		} else if !errors.Is(lookupErr, ErrNotFound) {
			return nil, lookupErr
		}
	}

	now := time.Now().UTC()
	var userID string
	currentRole := domain.RoleMember
	var existingUsername, existingSlug string
	if existing != nil {
		userID = existing.ID
		currentRole = existing.Role
		existingUsername = existing.Username
		existingSlug = existing.Slug
	} else {
		userID = domain.NewID()
	}

	base := strings.TrimSpace(profile.Name)
	if base == "" && profile.Email != "" {
		base, _, _ = strings.Cut(profile.Email, "@")
	}
	if base == "" {
		base = "user"
	}

	username := existingUsername
	if username == "" {
		username, err = s.ensureUniqueUsername(ctx, base, userID)
		if err != nil {
			return nil, err
		}
	}
	slug := existingSlug
	if slug == "" {
		slug, err = s.ensureUniqueSlug(ctx, base, userID)
		if err != nil {
			return nil, err
		}
	}

	// Only promote to owner via OAuth when the provider verified the email.
	ownerCandidateEmail := ""
	if profile.EmailVerified {
		ownerCandidateEmail = profile.Email
	} else if existing != nil && existing.EmailVerified != nil {
		ownerCandidateEmail = existing.Email
	}
	resolvedRole := domain.ResolveRoleForAuthenticatedUser(currentRole, ownerCandidateEmail, s.ownerEmail)

	var emailVerifiedAt *time.Time
	if profile.EmailVerified {
		emailVerifiedAt = &now
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin oauth upsert tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }() //nolint:errcheck // rollback after commit is a no-op

	const upsertUserSQL = `
		INSERT INTO "User" ("id", "name", "email", "emailVerified", "image", "username", "slug", "role", "createdAt", "updatedAt")
		VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), $4, NULLIF($5, ''), $6, $7, $8::"Role", $9, $9)
		ON CONFLICT ("id") DO UPDATE SET
			"name" = COALESCE(NULLIF($2, ''), "User"."name"),
			"email" = COALESCE(NULLIF($3, ''), "User"."email"),
			"emailVerified" = COALESCE("User"."emailVerified", $4),
			"image" = COALESCE(NULLIF($5, ''), "User"."image"),
			"username" = COALESCE("User"."username", $6),
			"slug" = COALESCE("User"."slug", $7),
			"role" = $8::"Role",
			"updatedAt" = $9
		RETURNING "id", COALESCE("name", ''), COALESCE("email", ''), "emailVerified",
		          COALESCE("passwordHash", ''), COALESCE("image", ''), COALESCE("profilePic", ''),
		          COALESCE("username", ''), COALESCE("slug", ''), "role"::text`

	var updated AuthUserRow
	var updatedRoleStr string
	if err := tx.QueryRow(
		ctx, upsertUserSQL,
		userID, profile.Name, profile.Email, emailVerifiedAt, profile.Image, username, slug, string(resolvedRole), now,
	).Scan(
		&updated.ID, &updated.Name, &updated.Email, &updated.EmailVerified,
		&updated.PasswordHash, &updated.Image, &updated.ProfilePic,
		&updated.Username, &updated.Slug, &updatedRoleStr,
	); err != nil {
		return nil, fmt.Errorf("upsert oauth user: %w", err)
	}
	updated.Role = domain.ResolveRole(updatedRoleStr)

	// Avoid storing unused provider access/refresh tokens at rest in Postgres.
	const upsertAccountSQL = `
		INSERT INTO "Account" ("id", "userId", "type", "provider", "providerAccountId", "access_token", "refresh_token", "expires_at", "token_type", "scope")
		VALUES ($1, $2, 'oauth', $3, $4, NULL, NULL, NULL, NULLIF($5, ''), NULLIF($6, ''))
		ON CONFLICT ("provider", "providerAccountId") DO UPDATE SET
			"access_token" = NULL,
			"refresh_token" = NULL,
			"expires_at" = NULL,
			"token_type" = COALESCE(NULLIF($5, ''), "Account"."token_type")`
	if _, err := tx.Exec(ctx, upsertAccountSQL, domain.NewID(), userID, profile.Provider, profile.ProviderAccountID, profile.TokenType, profile.Scope); err != nil {
		return nil, fmt.Errorf("upsert oauth account: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit oauth upsert tx: %w", err)
	}

	s.InvalidateUserProfileCaches(userID)
	return &updated, nil
}

// BuildSessionUser creates a compact SessionUser snapshot from an AuthUserRow.
// Avatars are intentionally excluded so the signed cookie always stays tiny (<512 B).
func BuildSessionUser(row *AuthUserRow, passwordVer string) auth.SessionUser {
	slug := row.Slug
	if slug == "" {
		slug = row.ID
	}
	name := row.Name
	if name == "" {
		name = row.Username
	}
	return auth.SessionUser{
		ID:          row.ID,
		Name:        name,
		Email:       row.Email,
		Slug:        slug,
		Role:        row.Role,
		SyncedAt:    time.Now().Unix(),
		PasswordVer: passwordVer,
	}
}

func publicProfileCacheKey(profileKey, resolvedLocale string) string {
	return "profile-public:" + resolvedLocale + ":" + profileKey
}

func cloneProfilePosts(items []ProfilePost) []ProfilePost {
	if len(items) == 0 {
		return []ProfilePost{}
	}
	cloned := make([]ProfilePost, len(items))
	for i := range items {
		cloned[i] = items[i]
		cloned[i].Tags = slices.Clone(items[i].Tags)
	}
	return cloned
}

func cloneProfileUser(src ProfileUser) ProfileUser {
	dst := src
	dst.ConnectedAccounts = slices.Clone(src.ConnectedAccounts)
	if dst.ConnectedAccounts == nil {
		dst.ConnectedAccounts = []ConnectedAccount{}
	}
	dst.Bookmarks = cloneProfilePosts(src.Bookmarks)
	dst.ViewedPosts = cloneProfilePosts(src.ViewedPosts)
	dst.DraftPosts = cloneProfilePosts(src.DraftPosts)
	dst.Comments = slices.Clone(src.Comments)
	if dst.Comments == nil {
		dst.Comments = []ProfileComment{}
	}
	return dst
}

func loadPublicUserProfileWithCache(
	ctx context.Context,
	c *cache.Store,
	profileKey, resolvedLocale string,
	loader func(context.Context) (*ProfileUser, error),
) (*ProfileUser, error) {
	key := publicProfileCacheKey(profileKey, resolvedLocale)
	profile, err := cache.GetOrLoadWithTags(ctx, c, key, postCacheTTL, func(loadCtx context.Context) (ProfileUser, []string, error) {
		loaded, loadErr := loader(loadCtx)
		if loadErr != nil {
			return ProfileUser{}, nil, loadErr
		}
		tags := []string{cacheTagPosts, cacheTagProfilePrefix + loaded.ID}
		return cloneProfileUser(*loaded), tags, nil
	})
	if err != nil {
		return nil, err
	}
	cloned := cloneProfileUser(profile)
	return &cloned, nil
}

// FindUserProfile loads a full user profile by ID, slug, or username.
// Public (non-owner) profile reads are cached in memory and invalidated on user or post mutations.
func (s *Store) FindUserProfile(ctx context.Context, profileKey, viewerID, locale string) (*ProfileUser, error) {
	resolvedLocale := domain.NormalizeLocale(locale)
	trimmedKey := strings.TrimSpace(profileKey)
	if trimmedKey == "" {
		return nil, ErrNotFound
	}

	if viewerID == "" {
		return loadPublicUserProfileWithCache(ctx, s.cache, trimmedKey, resolvedLocale, func(loadCtx context.Context) (*ProfileUser, error) {
			return s.loadUserProfile(loadCtx, trimmedKey, "", resolvedLocale)
		})
	}

	if trimmedKey != viewerID {
		cacheKey := publicProfileCacheKey(trimmedKey, resolvedLocale)
		if cached, ok := cache.Get[ProfileUser](s.cache, cacheKey); ok && cached.ID != viewerID {
			cloned := cloneProfileUser(cached)
			return &cloned, nil
		}
		loaded, err := s.loadUserProfile(ctx, trimmedKey, viewerID, resolvedLocale)
		if err != nil {
			return nil, err
		}
		if !loaded.IsCurrentUser {
			cache.Set(s.cache, cacheKey, cloneProfileUser(*loaded), postCacheTTL, []string{cacheTagPosts, cacheTagProfilePrefix + loaded.ID})
		}
		return loaded, nil
	}

	return s.loadUserProfile(ctx, trimmedKey, viewerID, resolvedLocale)
}

func (s *Store) loadUserProfile(ctx context.Context, profileKey, viewerID, resolvedLocale string) (*ProfileUser, error) {
	const q = `
		SELECT "id", COALESCE("name", ''), "email", COALESCE("username", ''), COALESCE("slug", ''),
		       "image", "profilePic", COALESCE("bio", ''), "role"::text, "socialLinks", "passwordHash"
		FROM "User"
		WHERE "id" = $1 OR "slug" = $1 OR "username" = $1
		LIMIT 1`

	var (
		id, name, username, slug, bio, roleStr string
		email, image, profilePic, passwordHash *string
		socialRaw                              []byte
	)
	err := s.pool.QueryRow(ctx, q, profileKey).Scan(
		&id, &name, &email, &username, &slug,
		&image, &profilePic, &bio, &roleStr, &socialRaw, &passwordHash,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find user profile: %w", err)
	}

	isCurrentUser := viewerID != "" && viewerID == id
	role := domain.ResolveRole(roleStr)
	imageStr := deref(image)
	profilePicStr := deref(profilePic)
	emailStr := deref(email)

	var (
		stats       ProfileStats
		bookmarks   []ProfilePost
		viewedPosts []ProfilePost
		comments    []ProfileComment
		draftPosts  = []ProfilePost{}
		accounts    = []ConnectedAccount{}
	)

	g, gctx := errgroup.WithContext(ctx)
	g.SetLimit(2)
	g.Go(func() error {
		var qErr error
		stats, accounts, qErr = s.getUserProfileStatsAndAccounts(gctx, id, isCurrentUser)
		return qErr
	})
	g.Go(func() error {
		var qErr error
		bookmarks, viewedPosts, draftPosts, qErr = s.getUserProfilePosts(gctx, id, resolvedLocale, isCurrentUser)
		return qErr
	})
	g.Go(func() error {
		var qErr error
		comments, qErr = s.getUserRecentComments(gctx, id, resolvedLocale)
		return qErr
	})
	if err := g.Wait(); err != nil {
		return nil, err
	}

	displayName := strings.TrimSpace(name)
	if displayName == "" {
		displayName = username
	}
	if displayName == "" {
		displayName = "User"
	}
	resolvedUsername := username
	if resolvedUsername == "" {
		resolvedUsername = slug
	}
	if resolvedUsername == "" {
		resolvedUsername = "user"
	}
	resolvedSlug := slug
	if resolvedSlug == "" {
		resolvedSlug = id
	}

	var emailOut *string
	if isCurrentUser {
		emailOut = email
	}

	return &ProfileUser{
		ID:                      id,
		Name:                    displayName,
		Email:                   emailOut,
		Username:                resolvedUsername,
		Slug:                    resolvedSlug,
		Role:                    role,
		Description:             strings.TrimSpace(bio),
		ProfilePicture:          domain.ResolveProfilePicture(name, emailStr, username, imageStr, profilePicStr),
		ProviderPicture:         image,
		GeneratedProfilePicture: domain.BuildLetterAvatar(firstNonEmptyString(name, emailStr, username, "User")),
		AvatarMode:              domain.ResolveAvatarMode(imageStr, profilePicStr),
		HasPassword:             isCurrentUser && passwordHash != nil && *passwordHash != "",
		SocialLinks:             domain.ParseSocialLinks(socialRaw),
		ConnectedAccounts:       accounts,
		Stats:                   stats,
		Bookmarks:               bookmarks,
		ViewedPosts:             viewedPosts,
		DraftPosts:              draftPosts,
		Comments:                comments,
		IsCurrentUser:           isCurrentUser,
	}, nil
}

// UpdateProfileInput captures editable profile fields for PATCH /api/user.
type UpdateProfileInput struct {
	Name            string
	Handle          string
	Description     string
	AvatarMode      string
	ProfilePicture  string
	SocialLinks     domain.SocialLinks
	NewPasswordHash *string
	Locale          string
}

// UpdateUserProfile updates the authenticated user's profile and invalidates caches.
func (s *Store) UpdateUserProfile(ctx context.Context, userID string, in UpdateProfileInput) (*ProfileUser, error) {
	normalizedHandle := domain.NormalizeHandle(in.Handle)

	var picVal *string
	switch in.AvatarMode {
	case "provider":
		picVal = nil
	case "generated":
		gen := domain.BuildLetterAvatar(in.Name)
		picVal = &gen
	default:
		if strings.TrimSpace(in.ProfilePicture) != "" {
			v := strings.TrimSpace(in.ProfilePicture)
			picVal = &v
		}
	}

	socialJSON, err := json.Marshal(in.SocialLinks)
	if err != nil {
		return nil, fmt.Errorf("marshal social links: %w", err)
	}

	now := time.Now().UTC()
	var execErr error
	if in.NewPasswordHash != nil {
		const q = `
			UPDATE "User"
			SET "name" = $2, "username" = $3, "slug" = $3, "bio" = $4, "profilePic" = $5,
			    "socialLinks" = $6::jsonb, "passwordHash" = $7, "updatedAt" = $8
			WHERE "id" = $1`
		_, execErr = s.pool.Exec(ctx, q, userID, in.Name, normalizedHandle, in.Description, picVal, socialJSON, *in.NewPasswordHash, now)
	} else {
		const q = `
			UPDATE "User"
			SET "name" = $2, "username" = $3, "slug" = $3, "bio" = $4, "profilePic" = $5,
			    "socialLinks" = $6::jsonb, "updatedAt" = $7
			WHERE "id" = $1`
		_, execErr = s.pool.Exec(ctx, q, userID, in.Name, normalizedHandle, in.Description, picVal, socialJSON, now)
	}
	if execErr != nil {
		var pgErr *pgconn.PgError
		if errors.As(execErr, &pgErr) && pgErr.Code == "23505" {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("update profile: %w", execErr)
	}

	s.InvalidatePostCaches()
	s.InvalidateUserProfileCaches(userID)
	s.cache.InvalidateTags(cacheTagComments)
	return s.FindUserProfile(ctx, userID, userID, in.Locale)
}

// ListAdminManagedUsers returns all users for the admin role management table.
func (s *Store) ListAdminManagedUsers(ctx context.Context) ([]AdminManagedUser, error) {
	const q = `
		SELECT "id", "name", "email", "username", "slug", "role"::text, "createdAt"
		FROM "User"
		ORDER BY "createdAt" DESC`

	rows, err := s.pool.Query(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list admin users: %w", err)
	}
	defer rows.Close()

	users := make([]AdminManagedUser, 0)
	for rows.Next() {
		var (
			id, roleStr              string
			name, email, uname, slug *string
			createdAt                time.Time
		)
		if err := rows.Scan(&id, &name, &email, &uname, &slug, &roleStr, &createdAt); err != nil {
			return nil, fmt.Errorf("scan admin user: %w", err)
		}
		users = append(users, AdminManagedUser{
			ID:           id,
			Name:         firstNonEmptyString(deref(name), deref(uname), deref(slug), "User"),
			Email:        email,
			Username:     uname,
			Slug:         slug,
			Role:         domain.ResolveRole(roleStr),
			CreatedAt:    createdAt.UTC().Format(time.RFC3339),
			IsOwnerEmail: domain.IsOwnerEmail(deref(email), s.ownerEmail),
		})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate admin users: %w", err)
	}
	return users, nil
}

// UpdateUserRole updates a user's role and returns the updated AdminManagedUser row.
func (s *Store) UpdateUserRole(ctx context.Context, targetID string, nextRole domain.Role) (*AdminManagedUser, error) {
	const q = `
		UPDATE "User"
		SET "role" = $2::"Role", "updatedAt" = $3
		WHERE "id" = $1
		RETURNING "id", "name", "email", "username", "slug", "role"::text, "createdAt"`

	var (
		id, roleStr              string
		name, email, uname, slug *string
		createdAt                time.Time
	)
	err := s.pool.QueryRow(ctx, q, targetID, string(nextRole), time.Now().UTC()).Scan(
		&id, &name, &email, &uname, &slug, &roleStr, &createdAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("update user role: %w", err)
	}

	s.InvalidateUserProfileCaches(targetID)
	return &AdminManagedUser{
		ID:           id,
		Name:         firstNonEmptyString(deref(name), deref(uname), deref(slug), "User"),
		Email:        email,
		Username:     uname,
		Slug:         slug,
		Role:         domain.ResolveRole(roleStr),
		CreatedAt:    createdAt.UTC().Format(time.RFC3339),
		IsOwnerEmail: domain.IsOwnerEmail(deref(email), s.ownerEmail),
	}, nil
}

func (s *Store) getUserProfileStatsAndAccounts(ctx context.Context, userID string, includeAccounts bool) (ProfileStats, []ConnectedAccount, error) {
	var (
		stats       ProfileStats
		accountsRaw []byte
	)
	const q = `
		SELECT
			(SELECT COUNT(*) FROM "UserBookmark" b JOIN "Post" p ON p."id" = b."postId" WHERE b."userId" = $1 AND p."status" = 'published'),
			(SELECT COUNT(*) FROM "UserView" v JOIN "Post" p ON p."id" = v."postId" WHERE v."userId" = $1 AND p."status" = 'published'),
			(SELECT COUNT(*) FROM "Comment" c JOIN "Post" p ON p."id" = c."postId" WHERE c."authorId" = $1 AND p."status" = 'published'),
			CASE WHEN $2 THEN
				COALESCE(
					(SELECT json_agg(json_build_object('provider', a."provider", 'type', a."type") ORDER BY a."provider" ASC)
					 FROM (SELECT DISTINCT "provider", "type" FROM "Account" WHERE "userId" = $1) a),
					'[]'::json
				)
			ELSE '[]'::json
			END`
	if err := s.pool.QueryRow(ctx, q, userID, includeAccounts).Scan(&stats.Bookmarks, &stats.Views, &stats.Comments, &accountsRaw); err != nil {
		return ProfileStats{}, nil, fmt.Errorf("query profile stats and accounts: %w", err)
	}
	accounts := []ConnectedAccount{}
	if includeAccounts && len(accountsRaw) > 2 {
		if err := json.Unmarshal(accountsRaw, &accounts); err != nil {
			return ProfileStats{}, nil, fmt.Errorf("decode connected accounts: %w", err)
		}
	}
	return stats, accounts, nil
}

func (s *Store) getUserProfilePosts(ctx context.Context, userID, locale string, includeDrafts bool) (bookmarks, viewed, drafts []ProfilePost, err error) {
	const q = `
		SELECT kind, id, locale, title, slug, thumbnail, thumbnailAlt,
		       mainTag, tags, description,
		       authorName, authorUsername, authorSlug,
		       tLocale, tTitle, tDesc, tThumbAlt
		FROM (
			(
				SELECT 'bookmark'::text AS kind, 0 AS ord_group, b."createdAt" AS sort_ts, p."createdAt" AS sort_ts2,
				       p."id" AS id, p."locale" AS locale, p."title" AS title, p."slug" AS slug,
				       COALESCE(p."thumbnail", '') AS thumbnail, COALESCE(p."thumbnailAlt", '') AS thumbnailAlt,
				       p."mainTag" AS mainTag, p."tags" AS tags, COALESCE(p."description", '') AS description,
				       COALESCE(u."name", '') AS authorName, COALESCE(u."username", '') AS authorUsername, COALESCE(u."slug", '') AS authorSlug,
				       COALESCE(t."locale", '') AS tLocale, COALESCE(t."title", '') AS tTitle, COALESCE(t."description", '') AS tDesc, COALESCE(t."thumbnailAlt", '') AS tThumbAlt
				FROM "UserBookmark" b
				JOIN "Post" p ON p."id" = b."postId"
				JOIN "User" u ON u."id" = p."authorId"
				LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $2
				WHERE b."userId" = $1 AND p."status" = 'published'
				ORDER BY b."createdAt" DESC
				LIMIT 12
			)
			UNION ALL
			(
				SELECT 'view'::text AS kind, 1 AS ord_group, v."createdAt" AS sort_ts, p."createdAt" AS sort_ts2,
				       p."id", p."locale", p."title", p."slug",
				       COALESCE(p."thumbnail", ''), COALESCE(p."thumbnailAlt", ''),
				       p."mainTag", p."tags", COALESCE(p."description", ''),
				       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", ''),
				       COALESCE(t."locale", ''), COALESCE(t."title", ''), COALESCE(t."description", ''), COALESCE(t."thumbnailAlt", '')
				FROM "UserView" v
				JOIN "Post" p ON p."id" = v."postId"
				JOIN "User" u ON u."id" = p."authorId"
				LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $2
				WHERE v."userId" = $1 AND p."status" = 'published'
				ORDER BY v."createdAt" DESC
				LIMIT 12
			)
			UNION ALL
			(
				SELECT 'draft'::text AS kind, 2 AS ord_group, p."updatedAt" AS sort_ts, p."createdAt" AS sort_ts2,
				       p."id", p."locale", p."title", p."slug",
				       COALESCE(p."thumbnail", ''), COALESCE(p."thumbnailAlt", ''),
				       p."mainTag", p."tags", COALESCE(p."description", ''),
				       COALESCE(u."name", ''), COALESCE(u."username", ''), COALESCE(u."slug", ''),
				       COALESCE(t."locale", ''), COALESCE(t."title", ''), COALESCE(t."description", ''), COALESCE(t."thumbnailAlt", '')
				FROM "Post" p
				JOIN "User" u ON u."id" = p."authorId"
				LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $2
				WHERE $3 AND p."authorId" = $1 AND p."status" = 'draft'
				ORDER BY p."updatedAt" DESC, p."createdAt" DESC
				LIMIT 12
			)
		) combined
		ORDER BY ord_group ASC, sort_ts DESC, sort_ts2 DESC`

	rows, err := s.pool.Query(ctx, q, userID, locale, includeDrafts)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("query profile posts: %w", err)
	}
	defer rows.Close()

	bookmarks = []ProfilePost{}
	viewed = []ProfilePost{}
	drafts = []ProfilePost{}
	for rows.Next() {
		var (
			kind, id, origLocale, title, slug, thumb, thumbAlt, mainTag, desc string
			tags                                                              []string
			authorName, authorUsername, authorSlug                            string
			tLocale, tTitle, tDesc, tThumbAlt                                 string
		)
		if scanErr := rows.Scan(
			&kind, &id, &origLocale, &title, &slug,
			&thumb, &thumbAlt,
			&mainTag, &tags, &desc,
			&authorName, &authorUsername, &authorSlug,
			&tLocale, &tTitle, &tDesc, &tThumbAlt,
		); scanErr != nil {
			return nil, nil, nil, fmt.Errorf("scan profile post: %w", scanErr)
		}

		normOrig := domain.NormalizeLocale(origLocale)
		isTranslated := tLocale != "" && normOrig != locale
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

		img := strings.TrimSpace(thumb)
		if img == "" {
			img = domain.FallbackPostImage
		}
		if strings.TrimSpace(effThumbAlt) == "" {
			effThumbAlt = effTitle
		}
		if tags == nil {
			tags = []string{}
		}

		var descPtr *string
		if trimmedDesc := strings.TrimSpace(effDesc); trimmedDesc != "" {
			descPtr = &trimmedDesc
		}

		resolvedAuthorName := firstNonEmptyString(authorName, authorUsername, authorSlug)
		var authorNamePtr *string
		if resolvedAuthorName != "" {
			authorNamePtr = &resolvedAuthorName
		}

		resolvedAuthorSlug := firstNonEmptyString(authorSlug, authorUsername)
		var authorSlugPtr *string
		if resolvedAuthorSlug != "" {
			authorSlugPtr = &resolvedAuthorSlug
		}

		item := ProfilePost{
			ID:           id,
			Title:        effTitle,
			Slug:         slug,
			Thumbnail:    img,
			ThumbnailAlt: effThumbAlt,
			MainTag:      mainTag,
			Tags:         tags,
			Description:  descPtr,
			AuthorName:   authorNamePtr,
			AuthorSlug:   authorSlugPtr,
		}
		switch kind {
		case "bookmark":
			bookmarks = append(bookmarks, item)
		case "view":
			viewed = append(viewed, item)
		case "draft":
			drafts = append(drafts, item)
		}
	}
	if iterErr := rows.Err(); iterErr != nil {
		return nil, nil, nil, fmt.Errorf("iterate profile posts: %w", iterErr)
	}
	return bookmarks, viewed, drafts, nil
}

func (s *Store) getUserRecentComments(ctx context.Context, userID, locale string) ([]ProfileComment, error) {
	const q = `
		SELECT c."id", c."text", p."locale", p."title", p."slug", c."postedAt", c."updatedAt",
		       COALESCE(t."locale", ''), COALESCE(t."title", '')
		FROM "Comment" c
		JOIN "Post" p ON p."id" = c."postId"
		LEFT JOIN "PostTranslation" t ON t."postId" = p."id" AND t."locale" = $2
		WHERE c."authorId" = $1 AND p."status" = 'published'
		ORDER BY c."postedAt" DESC
		LIMIT 12`

	rows, err := s.pool.Query(ctx, q, userID, locale)
	if err != nil {
		return nil, fmt.Errorf("query profile comments: %w", err)
	}
	defer rows.Close()

	out := make([]ProfileComment, 0)
	for rows.Next() {
		var (
			id, text, origLocale, title, slug string
			postedAt, updatedAt               time.Time
			tLocale, tTitle                   string
		)
		if err := rows.Scan(&id, &text, &origLocale, &title, &slug, &postedAt, &updatedAt, &tLocale, &tTitle); err != nil {
			return nil, fmt.Errorf("scan profile comment: %w", err)
		}
		effTitle := title
		if tLocale != "" && domain.NormalizeLocale(origLocale) != locale && strings.TrimSpace(tTitle) != "" {
			effTitle = strings.TrimSpace(tTitle)
		}
		edited := !updatedAt.Equal(postedAt)
		var editedAt *string
		if edited {
			iso := updatedAt.UTC().Format(time.RFC3339)
			editedAt = &iso
		}
		out = append(out, ProfileComment{
			ID:        id,
			Content:   text,
			PostTitle: effTitle,
			PostSlug:  slug,
			PostedAt:  postedAt.UTC().Format(time.RFC3339),
			Edited:    edited,
			EditedAt:  editedAt,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate profile comments: %w", err)
	}
	return out, nil
}

func (s *Store) ensureUniqueSlug(ctx context.Context, base, excludeUserID string) (string, error) {
	raw := domain.Slugify(base)
	if raw == "" {
		raw = "user"
	}
	candidate := raw
	for idx := 1; ; idx++ {
		var exists bool
		err := s.pool.QueryRow(
			ctx,
			`SELECT EXISTS(SELECT 1 FROM "User" WHERE "slug" = $1 AND ($2 = '' OR "id" <> $2))`,
			candidate, excludeUserID,
		).Scan(&exists)
		if err != nil {
			return "", fmt.Errorf("check unique user slug: %w", err)
		}
		if !exists {
			return candidate, nil
		}
		candidate = fmt.Sprintf("%s-%d", raw, idx)
	}
}

func (s *Store) ensureUniqueUsername(ctx context.Context, base, excludeUserID string) (string, error) {
	raw := strings.ReplaceAll(domain.Slugify(base), "-", "")
	if raw == "" {
		raw = "user"
	}
	candidate := raw
	for idx := 1; ; idx++ {
		var exists bool
		err := s.pool.QueryRow(
			ctx,
			`SELECT EXISTS(SELECT 1 FROM "User" WHERE "username" = $1 AND ($2 = '' OR "id" <> $2))`,
			candidate, excludeUserID,
		).Scan(&exists)
		if err != nil {
			return "", fmt.Errorf("check unique username: %w", err)
		}
		if !exists {
			return candidate, nil
		}
		candidate = fmt.Sprintf("%s%d", raw, idx)
	}
}

func deref(ptr *string) string {
	if ptr == nil {
		return ""
	}
	return *ptr
}

func firstNonEmptyString(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
