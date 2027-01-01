// Package store implements PostgreSQL persistence and read models via pgx/v5.
package store

import (
	"errors"
	"time"

	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

// Sentinel store errors.
var (
	ErrNotFound           = errors.New("record not found")
	ErrConflict           = errors.New("record conflict")
	ErrEmailAccountExists = errors.New("account with this email already exists")
)

// PostListItem is the card-level summary returned across catalog endpoints.
type PostListItem struct {
	ID                string   `json:"id"`
	Slug              string   `json:"slug"`
	Image             string   `json:"image"`
	ImageAlt          string   `json:"imageAlt"`
	Locale            string   `json:"locale"`
	OriginalLocale    string   `json:"originalLocale"`
	IsTranslated      bool     `json:"isTranslated"`
	MainTag           string   `json:"mainTag"`
	Tags              []string `json:"tags"`
	Title             string   `json:"title"`
	Author            string   `json:"author"`
	AuthorSlug        string   `json:"authorSlug"`
	Date              string   `json:"date"`
	UpdatedAt         string   `json:"updatedAt"`
	Views             int      `json:"views"`
	Bookmarks         int      `json:"bookmarks"`
	IsBookmarked      bool     `json:"isBookmarked"`
	HasStartedReading bool     `json:"hasStartedReading"`
	PercentRead       int      `json:"percentRead"`
	Description       string   `json:"description"`
	AuthorID          string   `json:"-"`
	postedAt          time.Time
}

// PostCatalogResponse is the paginated list payload returned by GET /api/post.
type PostCatalogResponse struct {
	Posts []PostListItem `json:"posts"`
	Total int            `json:"total"`
}

// HomeCatalogsResponse bundles all home-page shelves into a single query payload.
type HomeCatalogsResponse struct {
	Popular     []PostListItem `json:"popular"`
	Recent      []PostListItem `json:"recent"`
	Recommended []PostListItem `json:"recommended"`
	Trending    []PostListItem `json:"trending"`
}

// PostTagOption represents a tag with its published post count.
type PostTagOption struct {
	Count int    `json:"count"`
	Name  string `json:"name"`
	Slug  string `json:"slug"`
}

// PostTagCatalogResponse separates main tags and secondary tags.
type PostTagCatalogResponse struct {
	MainTags  []PostTagOption `json:"mainTags"`
	OtherTags []PostTagOption `json:"otherTags"`
}

// PostPageAuthor describes the author sidebar card on a post page.
type PostPageAuthor struct {
	ID             string             `json:"id"`
	Name           string             `json:"name"`
	Slug           string             `json:"slug"`
	ProfilePicture string             `json:"profilePicture"`
	SocialLinks    domain.SocialLinks `json:"socialLinks"`
}

// PostPageData is the full article payload for rendering or previewing a post.
type PostPageData struct {
	ID             string            `json:"id"`
	Title          string            `json:"title"`
	Slug           string            `json:"slug"`
	Content        string            `json:"content"`
	Locale         string            `json:"locale"`
	OriginalLocale string            `json:"originalLocale"`
	IsTranslated   bool              `json:"isTranslated"`
	Thumbnail      *string           `json:"thumbnail"`
	ThumbnailAlt   string            `json:"thumbnailAlt"`
	MainTag        string            `json:"mainTag"`
	Tags           []string          `json:"tags"`
	Description    string            `json:"description"`
	Views          int               `json:"views"`
	Bookmarks      int               `json:"bookmarks"`
	Edited         bool              `json:"edited"`
	PostedAt       string            `json:"postedAt"`
	LastEditedAt   *string           `json:"lastEditedAt"`
	UpdatedAt      string            `json:"updatedAt"`
	Status         domain.PostStatus `json:"status"`
	AuthorID       string            `json:"authorId"`
	Author         PostPageAuthor    `json:"author"`
}

// RelatedPostSummary is a compact card shown in the article sidebar.
type RelatedPostSummary struct {
	ID           string  `json:"id"`
	Slug         string  `json:"slug"`
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	Thumbnail    *string `json:"thumbnail"`
	ThumbnailAlt string  `json:"thumbnailAlt"`
	MainTag      string  `json:"mainTag"`
}

// PostTranslationRecord represents one saved translation of a post.
type PostTranslationRecord struct {
	Locale       string `json:"locale"`
	Title        string `json:"title"`
	Description  string `json:"description"`
	ThumbnailAlt string `json:"thumbnailAlt"`
	Content      string `json:"content"`
	UpdatedAt    string `json:"updatedAt"`
}

// PostCommentAuthor describes a comment author.
type PostCommentAuthor struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Slug           string `json:"slug"`
	ProfilePicture string `json:"profilePicture"`
}

// PostComment represents one comment on a post.
type PostComment struct {
	ID        string            `json:"id"`
	Text      string            `json:"text"`
	PostedAt  string            `json:"postedAt"`
	UpdatedAt string            `json:"updatedAt"`
	Edited    bool              `json:"edited"`
	Score     int               `json:"score"`
	Author    PostCommentAuthor `json:"author"`
}

// PostPageBundle combines an article, its related posts, and its comments for SSR loaders.
type PostPageBundle struct {
	Post         PostPageData         `json:"post"`
	RelatedPosts []RelatedPostSummary `json:"relatedPosts"`
	Comments     []PostComment        `json:"comments"`
}

// PostEditBundle holds the editable post fields, translations, and available main tags.
type PostEditBundle struct {
	Post         PostPageData            `json:"post"`
	Translations []PostTranslationRecord `json:"translations"`
	MainTags     []string                `json:"mainTags"`
}

// ConnectedAccount lists an OAuth provider linked to a user.
type ConnectedAccount struct {
	Provider string `json:"provider"`
	Type     string `json:"type"`
}

// ProfileStats summarizes a user's activity counts.
type ProfileStats struct {
	Bookmarks int `json:"bookmarks"`
	Views     int `json:"views"`
	Comments  int `json:"comments"`
}

// ProfilePost is a compact post entry displayed on profile tabs.
type ProfilePost struct {
	ID           string   `json:"id"`
	Title        string   `json:"title"`
	Slug         string   `json:"slug"`
	Thumbnail    string   `json:"thumbnail"`
	ThumbnailAlt string   `json:"thumbnailAlt"`
	MainTag      string   `json:"mainTag"`
	Tags         []string `json:"tags"`
	Description  *string  `json:"description"`
	AuthorName   *string  `json:"authorName,omitempty"`
	AuthorSlug   *string  `json:"authorSlug,omitempty"`
}

// ProfileComment is a compact comment entry displayed on profile tabs.
type ProfileComment struct {
	ID        string  `json:"id"`
	Content   string  `json:"content"`
	PostTitle string  `json:"postTitle"`
	PostSlug  string  `json:"postSlug"`
	PostedAt  string  `json:"postedAt"`
	Edited    bool    `json:"edited"`
	EditedAt  *string `json:"editedAt"`
}

// ProfileUser is the full user profile payload.
type ProfileUser struct {
	ID                      string             `json:"id"`
	Name                    string             `json:"name"`
	Email                   *string            `json:"email"`
	Username                string             `json:"username"`
	Slug                    string             `json:"slug"`
	Role                    domain.Role        `json:"role"`
	Description             string             `json:"description"`
	ProfilePicture          string             `json:"profilePicture"`
	ProviderPicture         *string            `json:"providerPicture"`
	GeneratedProfilePicture string             `json:"generatedProfilePicture"`
	AvatarMode              string             `json:"avatarMode"`
	HasPassword             bool               `json:"hasPassword"`
	SocialLinks             domain.SocialLinks `json:"socialLinks"`
	ConnectedAccounts       []ConnectedAccount `json:"connectedAccounts"`
	Stats                   ProfileStats       `json:"stats"`
	Bookmarks               []ProfilePost      `json:"bookmarks"`
	ViewedPosts             []ProfilePost      `json:"viewedPosts"`
	DraftPosts              []ProfilePost      `json:"draftPosts"`
	Comments                []ProfileComment   `json:"comments"`
	IsCurrentUser           bool               `json:"isCurrentUser"`
}

// AdminManagedUser represents a user row in the admin role manager.
type AdminManagedUser struct {
	ID           string      `json:"id"`
	Name         string      `json:"name"`
	Email        *string     `json:"email"`
	Username     *string     `json:"username"`
	Slug         *string     `json:"slug"`
	Role         domain.Role `json:"role"`
	CreatedAt    string      `json:"createdAt"`
	IsOwnerEmail bool        `json:"isOwnerEmail"`
}

// AdminPendingPost represents a post waiting for editorial review on /admin.
type AdminPendingPost struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Slug        string  `json:"slug"`
	MainTag     string  `json:"mainTag"`
	Description *string `json:"description"`
	UpdatedAt   string  `json:"updatedAt"`
	AuthorName  string  `json:"authorName"`
	AuthorSlug  string  `json:"authorSlug"`
}

// AuthUserRow is the internal user record used for authentication and session refresh.
type AuthUserRow struct {
	ID            string
	Name          string
	Email         string
	EmailVerified *time.Time
	PasswordHash  string
	Image         string
	ProfilePic    string
	Username      string
	Slug          string
	Role          domain.Role
}

// SitemapPostRow holds the metadata needed to generate sitemap.xml entries.
type SitemapPostRow struct {
	Slug         string
	Locale       string
	PostedAt     time.Time
	UpdatedAt    time.Time
	LastEditedAt *time.Time
	Locales      []string
}

// SitemapAuthorRow holds the metadata needed to generate author sitemap entries.
type SitemapAuthorRow struct {
	ID        string
	Slug      string
	UpdatedAt time.Time
}
