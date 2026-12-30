// Package publish implements the native Go post-bundle publishing CLI command.
package publish

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/storage"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

var (
	assetRefPattern = regexp.MustCompile(`asset:([a-zA-Z0-9._-]+)`)
	extToMIME       = map[string]string{
		".jpg":  "image/jpeg",
		".jpeg": "image/jpeg",
		".png":  "image/png",
		".webp": "image/webp",
		".gif":  "image/gif",
	}
)

// Options configures one execution of Run.
type Options struct {
	BundleDir      string
	DryRun         bool
	Reupload       bool
	StatusOverride string
	Out            io.Writer
}

type bundleMeta struct {
	Slug         string                     `json:"slug"`
	AuthorSlug   string                     `json:"authorSlug"`
	Locale       string                     `json:"locale"`
	Status       string                     `json:"status"`
	MainTag      string                     `json:"mainTag"`
	Tags         []string                   `json:"tags"`
	Title        string                     `json:"title"`
	Description  string                     `json:"description"`
	Thumbnail    string                     `json:"thumbnail"`
	ThumbnailAlt string                     `json:"thumbnailAlt"`
	ContentFile  string                     `json:"contentFile"`
	Assets       map[string]string          `json:"assets"`
	Translations map[string]translationMeta `json:"translations"`
}

type translationMeta struct {
	Title        string `json:"title"`
	Description  string `json:"description"`
	ThumbnailAlt string `json:"thumbnailAlt"`
	File         string `json:"file"`
}

type uploadCacheEntry struct {
	URL        string `json:"url"`
	Pathname   string `json:"pathname"`
	Size       int    `json:"size"`
	UploadedAt string `json:"uploadedAt"`
}

type preparedAsset struct {
	Key       string
	Source    string
	IsRemote  bool
	FilePath  string
	MimeType  string
	Data      []byte
	SHA256    string
	CachedURL string
}

// Run validates a local drafts/<slug> bundle, uploads new images, and upserts the post & translations into Postgres.
func Run(ctx context.Context, cfg config.Config, db *store.Store, media storage.Store, opts Options) error {
	out := opts.Out
	if out == nil {
		out = os.Stdout
	}
	bundleDir, err := resolveBundleDir(opts.BundleDir)
	if err != nil {
		return fmt.Errorf("resolve bundle path: %w", err)
	}
	metaPath := filepath.Join(bundleDir, "post.json")
	metaBytes, err := os.ReadFile(metaPath) //nolint:gosec // user-supplied CLI bundle path
	if err != nil {
		return fmt.Errorf("read %s: %w", metaPath, err)
	}

	var meta bundleMeta
	if parseErr := json.Unmarshal(metaBytes, &meta); parseErr != nil {
		return fmt.Errorf("parse post.json: %w", parseErr)
	}
	if meta.AuthorSlug == "" {
		meta.AuthorSlug = "rayan6ms"
	}
	meta.Locale = domain.NormalizeLocale(meta.Locale)
	statusRaw := meta.Status
	if opts.StatusOverride != "" {
		statusRaw = opts.StatusOverride
	}
	if statusRaw == "" {
		statusRaw = string(domain.PostStatusDraft)
	}
	finalStatus, ok := domain.ParsePostStatus(statusRaw)
	if !ok {
		return fmt.Errorf("invalid status %q (expected draft|pending_review|published)", statusRaw)
	}

	normalizedSlug := domain.Slugify(meta.Slug)
	if normalizedSlug == "" {
		return fmt.Errorf("invalid slug %q", meta.Slug)
	}

	primaryFileName := meta.ContentFile
	if primaryFileName == "" {
		primaryFileName = meta.Locale + ".md"
	}
	primaryPath := filepath.Join(bundleDir, primaryFileName)
	primaryBytes, err := os.ReadFile(primaryPath) //nolint:gosec // user-supplied CLI bundle path
	if err != nil {
		return fmt.Errorf("read primary markdown %s: %w", primaryPath, err)
	}
	primaryMarkdown := strings.TrimSpace(string(primaryBytes))

	type loadedTranslation struct {
		locale       string
		title        string
		description  string
		thumbnailAlt string
		markdown     string
	}
	var translations []loadedTranslation
	for rawLocale, tMeta := range meta.Translations {
		loc := domain.ResolveLocale(rawLocale)
		if loc == "" {
			return fmt.Errorf("unsupported translation locale %q", rawLocale)
		}
		if loc == meta.Locale {
			return fmt.Errorf("translation locale %q matches primary locale", loc)
		}
		tFile := tMeta.File
		if tFile == "" {
			tFile = loc + ".md"
		}
		tBytes, readErr := os.ReadFile(filepath.Join(bundleDir, tFile)) //nolint:gosec // user-supplied CLI bundle path
		if readErr != nil {
			return fmt.Errorf("read translation %s: %w", loc, readErr)
		}
		md := strings.TrimSpace(string(tBytes))
		alt := strings.TrimSpace(tMeta.ThumbnailAlt)
		if alt == "" {
			alt = strings.TrimSpace(tMeta.Title)
		}
		translations = append(translations, loadedTranslation{
			locale:       loc,
			title:        strings.TrimSpace(tMeta.Title),
			description:  domain.BuildPostDescription(md, tMeta.Description),
			thumbnailAlt: alt,
			markdown:     md,
		})
	}

	neededKeys := make(map[string]struct{})
	thumbRemote := isRemoteURL(meta.Thumbnail)
	if !thumbRemote {
		if _, exists := meta.Assets[meta.Thumbnail]; !exists {
			return fmt.Errorf("thumbnail references missing asset %q", meta.Thumbnail)
		}
		neededKeys[meta.Thumbnail] = struct{}{}
	}
	for _, ref := range extractAssetRefs(primaryMarkdown) {
		if _, exists := meta.Assets[ref]; !exists {
			return fmt.Errorf("primary markdown references missing asset %q", ref)
		}
		neededKeys[ref] = struct{}{}
	}
	for _, tr := range translations {
		for _, ref := range extractAssetRefs(tr.markdown) {
			if _, exists := meta.Assets[ref]; !exists {
				return fmt.Errorf("translation %s references missing asset %q", tr.locale, ref)
			}
			neededKeys[ref] = struct{}{}
		}
	}

	cachePath := filepath.Join(bundleDir, ".uploaded.json")
	uploadCache := loadUploadCache(cachePath)

	sortedKeys := make([]string, 0, len(neededKeys))
	for k := range neededKeys {
		sortedKeys = append(sortedKeys, k)
	}
	sort.Strings(sortedKeys)

	prepared := make(map[string]*preparedAsset, len(sortedKeys))
	for _, key := range sortedKeys {
		asset, prepErr := prepareAsset(key, meta.Assets[key], bundleDir, uploadCache, opts.Reupload)
		if prepErr != nil {
			return prepErr
		}
		prepared[key] = asset
	}

	authorProfile, err := db.FindUserProfile(ctx, meta.AuthorSlug, "", "")
	if err != nil {
		return fmt.Errorf("find author %q: %w", meta.AuthorSlug, err)
	}
	existingPost, err := db.GetPostBySlug(ctx, normalizedSlug, "", false)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return fmt.Errorf("check existing post: %w", err)
	}

	action := "CREATE"
	if existingPost != nil {
		action = fmt.Sprintf("UPDATE (%s, current status: %s)", existingPost.ID, existingPost.Status)
	}
	_, _ = fmt.Fprintf(out, "Bundle: %s\nAction: %s\nSlug:   %s\nStatus: %s\nAuthor: %s (%s)\n", bundleDir, action, normalizedSlug, finalStatus, authorProfile.Name, authorProfile.ID) //nolint:errcheck // CLI progress output
	for _, key := range sortedKeys {
		a := prepared[key]
		state := "to-upload"
		if a.IsRemote {
			state = "remote"
		} else if a.CachedURL != "" {
			state = "cached"
		}
		_, _ = fmt.Fprintf(out, "  - %s: %s (%d bytes)\n", a.Key, state, len(a.Data)) //nolint:errcheck // CLI progress output
	}

	if opts.DryRun {
		_, _ = fmt.Fprintln(out, "\nDry run passed. No blobs uploaded and no DB changes made.") //nolint:errcheck // CLI progress output
		return nil
	}

	resolvedURLs := make(map[string]string, len(sortedKeys))
	cacheDirty := false
	for _, key := range sortedKeys {
		a := prepared[key]
		if a.IsRemote || a.CachedURL != "" {
			if a.CachedURL != "" {
				resolvedURLs[key] = a.CachedURL
			} else {
				resolvedURLs[key] = a.Source
			}
			continue
		}
		uploaded, upErr := media.Upload(ctx, filepath.Base(a.FilePath), a.MimeType, a.Data)
		if upErr != nil {
			return fmt.Errorf("upload asset %q: %w", key, upErr)
		}
		resolvedURLs[key] = uploaded.URL
		uploadCache[a.SHA256] = uploadCacheEntry{
			URL:        uploaded.URL,
			Pathname:   uploaded.Pathname,
			Size:       uploaded.Size,
			UploadedAt: time.Now().UTC().Format(time.RFC3339),
		}
		cacheDirty = true
		_, _ = fmt.Fprintf(out, "Uploaded %s -> %s\n", key, uploaded.URL) //nolint:errcheck // CLI progress output
	}

	if cacheDirty {
		cacheBytes, marshalErr := json.MarshalIndent(uploadCache, "", "\t")
		if marshalErr == nil {
			_ = os.WriteFile(cachePath, append(cacheBytes, '\n'), 0o600) //nolint:errcheck // best-effort cache save
		}
	}

	finalThumb := meta.Thumbnail
	if !thumbRemote {
		finalThumb = resolvedURLs[meta.Thumbnail]
	}
	finalContent := replaceAssetRefs(primaryMarkdown, resolvedURLs)
	mut := store.PostMutationInput{
		Locale:       meta.Locale,
		Title:        meta.Title,
		Slug:         normalizedSlug,
		Content:      finalContent,
		Thumbnail:    finalThumb,
		ThumbnailAlt: meta.ThumbnailAlt,
		MainTag:      meta.MainTag,
		Tags:         meta.Tags,
		Description:  meta.Description,
		Status:       finalStatus,
	}

	var postID, savedSlug string
	if existingPost != nil {
		savedSlug, _, err = db.UpdatePost(ctx, existingPost, authorProfile.ID, mut)
		postID = existingPost.ID
	} else {
		postID, savedSlug, _, err = db.CreatePost(ctx, authorProfile.ID, mut)
	}
	if err != nil {
		return fmt.Errorf("save post: %w", err)
	}

	for _, tr := range translations {
		trContent := replaceAssetRefs(tr.markdown, resolvedURLs)
		if _, err := db.UpsertPostTranslation(ctx, postID, savedSlug, finalStatus, tr.locale, tr.title, trContent, tr.description, tr.thumbnailAlt); err != nil {
			return fmt.Errorf("save translation %s: %w", tr.locale, err)
		}
	}

	_, _ = fmt.Fprintf(out, "\nSaved post %q (status: %s)\nPreview: %s/post/%s\n", savedSlug, finalStatus, cfg.SiteURL, savedSlug) //nolint:errcheck // CLI progress output
	return nil
}

func resolveBundleDir(raw string) (string, error) {
	candidates := []string{raw}
	if !filepath.IsAbs(raw) {
		candidates = append(candidates, filepath.Join("..", "..", raw))
	}
	for _, candidate := range candidates {
		abs, err := filepath.Abs(candidate)
		if err != nil {
			continue
		}
		if _, statErr := os.Stat(filepath.Join(abs, "post.json")); statErr == nil {
			return abs, nil
		}
	}
	return filepath.Abs(raw)
}

func isRemoteURL(v string) bool {
	return strings.HasPrefix(v, "https://") || strings.HasPrefix(v, "http://")
}

func extractAssetRefs(md string) []string {
	matches := assetRefPattern.FindAllStringSubmatch(md, -1)
	seen := make(map[string]struct{}, len(matches))
	out := make([]string, 0, len(matches))
	for _, m := range matches {
		if len(m) > 1 {
			if _, ok := seen[m[1]]; !ok {
				seen[m[1]] = struct{}{}
				out = append(out, m[1])
			}
		}
	}
	return out
}

func replaceAssetRefs(md string, urls map[string]string) string {
	return assetRefPattern.ReplaceAllStringFunc(md, func(match string) string {
		key := strings.TrimPrefix(match, "asset:")
		if u, ok := urls[key]; ok {
			return u
		}
		return match
	})
}

func loadUploadCache(cachePath string) map[string]uploadCacheEntry {
	data, err := os.ReadFile(cachePath) //nolint:gosec // bundle-local cache file
	if err != nil {
		return map[string]uploadCacheEntry{}
	}
	out := map[string]uploadCacheEntry{}
	if err := json.Unmarshal(data, &out); err != nil {
		return map[string]uploadCacheEntry{}
	}
	return out
}

func prepareAsset(key, source, bundleDir string, cache map[string]uploadCacheEntry, reupload bool) (*preparedAsset, error) {
	if isRemoteURL(source) {
		return &preparedAsset{Key: key, Source: source, IsRemote: true, CachedURL: source}, nil
	}
	fp := source
	if !filepath.IsAbs(fp) {
		fp = filepath.Join(bundleDir, fp)
	}
	data, err := os.ReadFile(fp) //nolint:gosec // user-supplied CLI asset path
	if err != nil {
		return nil, fmt.Errorf("read asset %q (%s): %w", key, fp, err)
	}
	if len(data) > domain.MaxUploadBytes {
		return nil, fmt.Errorf("asset %q exceeds 4MB limit (%d bytes)", key, len(data))
	}
	ext := strings.ToLower(filepath.Ext(fp))
	mime, ok := extToMIME[ext]
	if !ok {
		return nil, fmt.Errorf("asset %q has unsupported extension %q", key, ext)
	}
	sum := sha256.Sum256(data)
	shaHex := hex.EncodeToString(sum[:])
	cachedURL := ""
	if !reupload {
		if entry, hit := cache[shaHex]; hit {
			cachedURL = entry.URL
		}
	}
	return &preparedAsset{
		Key:       key,
		Source:    source,
		FilePath:  fp,
		MimeType:  mime,
		Data:      data,
		SHA256:    shaHex,
		CachedURL: cachedURL,
	}, nil
}
