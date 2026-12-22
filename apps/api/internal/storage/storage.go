// Package storage provides a dual media storage adapter supporting Vercel Blob and S3/R2.
package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/google/uuid"

	"github.com/rayan6ms/devblog/apps/api/internal/config"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

// ErrNotConfigured is returned when no media storage backend is configured.
var ErrNotConfigured = errors.New("media storage is not configured")

// UploadResult describes a stored public media asset.
type UploadResult struct {
	URL      string `json:"url"`
	Pathname string `json:"pathname"`
	Name     string `json:"name"`
	Size     int    `json:"size"`
}

// Store abstracts object uploads and deletions across Vercel Blob and S3/R2.
type Store interface {
	Upload(ctx context.Context, originalName, contentType string, data []byte) (*UploadResult, error)
	Delete(ctx context.Context, urls []string) (int, error)
}

// New constructs the configured Storage adapter (S3/R2 or Vercel Blob).
func New(ctx context.Context, cfg config.Config) (Store, error) {
	provider := strings.ToLower(cfg.StorageProvider)
	useS3 := provider == "s3" || provider == "r2" || (provider == "auto" && cfg.S3Bucket != "")
	if useS3 {
		if cfg.S3Bucket == "" || cfg.S3AccessKeyID == "" || cfg.S3SecretAccessKey == "" {
			return nil, fmt.Errorf("s3 storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY: %w", ErrNotConfigured)
		}
		return newS3Store(ctx, cfg)
	}
	if cfg.BlobToken != "" {
		return &vercelBlobStore{
			token: cfg.BlobToken,
			client: &http.Client{
				Timeout: 30 * time.Second,
			},
		}, nil
	}
	return &noopStore{}, nil
}

func buildObjectKey(originalName, extension string) string {
	base := strings.TrimSuffix(path.Base(originalName), path.Ext(originalName))
	slug := domain.Slugify(base)
	if slug == "" {
		slug = "image"
	}
	shortID := uuid.NewString()[:8]
	return fmt.Sprintf("posts/%d-%s-%s.%s", time.Now().UnixMilli(), shortID, slug, extension)
}

// --- Vercel Blob HTTP API adapter ---

type vercelBlobStore struct {
	token  string
	client *http.Client
}

func (s *vercelBlobStore) Upload(ctx context.Context, originalName, contentType string, data []byte) (*UploadResult, error) {
	ext, ok := domain.AllowedImageExtension(contentType)
	if !ok {
		return nil, errors.New("unsupported image type")
	}
	key := buildObjectKey(originalName, ext)
	endpoint := "https://blob.vercel-storage.com/" + key

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, endpoint, bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("create vercel blob upload request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+s.token)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-api-version", "7")
	req.Header.Set("x-add-random-suffix", "0")

	resp, err := s.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("upload to vercel blob: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 4096)) //nolint:errcheck // diagnostic error snippet
		return nil, fmt.Errorf("vercel blob upload failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(bodyBytes)))
	}

	var parsed struct {
		URL      string `json:"url"`
		Pathname string `json:"pathname"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("decode vercel blob response: %w", err)
	}
	return &UploadResult{
		URL:      parsed.URL,
		Pathname: parsed.Pathname,
		Name:     originalName,
		Size:     len(data),
	}, nil
}

func (s *vercelBlobStore) Delete(ctx context.Context, urls []string) (int, error) {
	valid := filterVercelBlobURLs(urls)
	if len(valid) == 0 {
		return 0, nil
	}
	payload, err := json.Marshal(map[string]any{"urls": valid})
	if err != nil {
		return 0, fmt.Errorf("marshal vercel blob delete payload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://blob.vercel-storage.com/delete", bytes.NewReader(payload))
	if err != nil {
		return 0, fmt.Errorf("create vercel blob delete request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+s.token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-version", "7")

	resp, err := s.client.Do(req)
	if err != nil {
		return 0, fmt.Errorf("delete from vercel blob: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return 0, fmt.Errorf("vercel blob delete failed (%d)", resp.StatusCode)
	}
	return len(valid), nil
}

func filterVercelBlobURLs(urls []string) []string {
	seen := make(map[string]struct{}, len(urls))
	out := make([]string, 0, len(urls))
	for _, raw := range urls {
		if _, dup := seen[raw]; dup {
			continue
		}
		parsed, err := url.Parse(raw)
		if err != nil || parsed.Scheme != "https" || !strings.HasSuffix(parsed.Hostname(), ".public.blob.vercel-storage.com") || !strings.HasPrefix(parsed.Path, "/posts/") {
			continue
		}
		seen[raw] = struct{}{}
		out = append(out, raw)
	}
	return out
}

// --- S3 / Cloudflare R2 adapter ---

type s3Store struct {
	client        *s3.Client
	bucket        string
	publicBaseURL string
}

func newS3Store(ctx context.Context, cfg config.Config) (*s3Store, error) {
	awsCfg, err := awsconfig.LoadDefaultConfig(
		ctx,
		awsconfig.WithRegion(cfg.S3Region),
		awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(cfg.S3AccessKeyID, cfg.S3SecretAccessKey, "")),
	)
	if err != nil {
		return nil, fmt.Errorf("load aws config: %w", err)
	}
	client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		if cfg.S3Endpoint != "" {
			o.BaseEndpoint = aws.String(cfg.S3Endpoint)
			o.UsePathStyle = true
		}
	})
	publicBase := cfg.S3PublicBaseURL
	if publicBase == "" && cfg.S3Endpoint != "" {
		publicBase = strings.TrimRight(cfg.S3Endpoint, "/") + "/" + cfg.S3Bucket
	}
	return &s3Store{
		client:        client,
		bucket:        cfg.S3Bucket,
		publicBaseURL: strings.TrimRight(publicBase, "/"),
	}, nil
}

func (s *s3Store) Upload(ctx context.Context, originalName, contentType string, data []byte) (*UploadResult, error) {
	ext, ok := domain.AllowedImageExtension(contentType)
	if !ok {
		return nil, errors.New("unsupported image type")
	}
	key := buildObjectKey(originalName, ext)
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:       aws.String(s.bucket),
		Key:          aws.String(key),
		Body:         bytes.NewReader(data),
		ContentType:  aws.String(contentType),
		CacheControl: aws.String("public, max-age=31536000, immutable"),
	})
	if err != nil {
		return nil, fmt.Errorf("put s3 object: %w", err)
	}
	return &UploadResult{
		URL:      s.publicBaseURL + "/" + key,
		Pathname: "/" + key,
		Name:     originalName,
		Size:     len(data),
	}, nil
}

func (s *s3Store) Delete(ctx context.Context, urls []string) (int, error) {
	prefix := s.publicBaseURL + "/posts/"
	seen := make(map[string]struct{}, len(urls))
	objects := make([]types.ObjectIdentifier, 0, len(urls))
	for _, raw := range urls {
		if !strings.HasPrefix(raw, prefix) {
			continue
		}
		key := strings.TrimPrefix(raw, s.publicBaseURL+"/")
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		objects = append(objects, types.ObjectIdentifier{Key: aws.String(key)})
	}
	if len(objects) == 0 {
		return 0, nil
	}
	_, err := s.client.DeleteObjects(ctx, &s3.DeleteObjectsInput{
		Bucket: aws.String(s.bucket),
		Delete: &types.Delete{Objects: objects, Quiet: aws.Bool(true)},
	})
	if err != nil {
		return 0, fmt.Errorf("delete s3 objects: %w", err)
	}
	return len(objects), nil
}

type noopStore struct{}

func (*noopStore) Upload(_ context.Context, _, _ string, _ []byte) (*UploadResult, error) {
	return nil, ErrNotConfigured
}

func (*noopStore) Delete(_ context.Context, _ []string) (int, error) {
	return 0, ErrNotConfigured
}
