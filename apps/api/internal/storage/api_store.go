package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"
)

// apiStore uploads media through a live DevBlog API deployment (/api/auth/login + /api/upload).
type apiStore struct {
	baseURL  string
	email    string
	password string
	client   *http.Client

	mu     sync.Mutex
	cookie string
}

// NewAPIStore creates a Store backed by a live DevBlog API's /api/upload endpoint.
func NewAPIStore(siteURL, email, password string) (Store, error) {
	base := strings.TrimRight(strings.TrimSpace(siteURL), "/")
	if base == "" {
		return nil, errors.New("SITE_URL is required for --via-api uploads")
	}
	if strings.TrimSpace(email) == "" || password == "" {
		return nil, errors.New("DEVBLOG_EMAIL and DEVBLOG_PASSWORD are required for --via-api uploads")
	}
	return &apiStore{
		baseURL:  base,
		email:    strings.TrimSpace(email),
		password: password,
		client:   &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (s *apiStore) ensureSession(ctx context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cookie != "" {
		return s.cookie, nil
	}

	payload, err := json.Marshal(map[string]string{
		"email":    s.email,
		"password": s.password,
	})
	if err != nil {
		return "", fmt.Errorf("marshal login payload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.baseURL+"/api/auth/login", bytes.NewReader(payload))
	if err != nil {
		return "", fmt.Errorf("create login request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("authenticate with live API: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024)) //nolint:errcheck // diagnostic snippet
		return "", fmt.Errorf("live API login failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parts []string
	for _, c := range resp.Cookies() {
		parts = append(parts, c.Name+"="+c.Value)
	}
	if len(parts) == 0 {
		return "", errors.New("live API login did not return a session cookie")
	}
	s.cookie = strings.Join(parts, "; ")
	return s.cookie, nil
}

func (s *apiStore) Upload(ctx context.Context, originalName, contentType string, data []byte) (*UploadResult, error) {
	cookie, err := s.ensureSession(ctx)
	if err != nil {
		return nil, err
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	partHeader := make(textproto.MIMEHeader)
	safeName := strings.ReplaceAll(path.Base(originalName), `"`, "")
	partHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename=%q`, safeName))
	partHeader.Set("Content-Type", contentType)
	part, err := writer.CreatePart(partHeader)
	if err != nil {
		return nil, fmt.Errorf("create multipart form part: %w", err)
	}
	if _, writeErr := part.Write(data); writeErr != nil {
		return nil, fmt.Errorf("write multipart asset data: %w", writeErr)
	}
	if closeErr := writer.Close(); closeErr != nil {
		return nil, fmt.Errorf("close multipart writer: %w", closeErr)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.baseURL+"/api/upload", &body)
	if err != nil {
		return nil, fmt.Errorf("create upload request: %w", err)
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Cookie", cookie)

	resp, err := s.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("upload via live API: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 2048)) //nolint:errcheck // diagnostic snippet
		return nil, fmt.Errorf("live API upload failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(snippet)))
	}

	var parsed struct {
		URL  string `json:"url"`
		Name string `json:"name"`
		Size int    `json:"size"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("decode live API upload response: %w", err)
	}
	pathname := ""
	if u, parseErr := url.Parse(parsed.URL); parseErr == nil {
		pathname = strings.TrimPrefix(u.Path, "/")
	}
	return &UploadResult{
		URL:      parsed.URL,
		Pathname: pathname,
		Name:     parsed.Name,
		Size:     parsed.Size,
	}, nil
}

func (s *apiStore) Delete(ctx context.Context, urls []string) (int, error) {
	if len(urls) == 0 {
		return 0, nil
	}
	cookie, err := s.ensureSession(ctx)
	if err != nil {
		return 0, err
	}
	payload, err := json.Marshal(map[string]any{"urls": urls})
	if err != nil {
		return 0, fmt.Errorf("marshal delete payload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, s.baseURL+"/api/upload", bytes.NewReader(payload))
	if err != nil {
		return 0, fmt.Errorf("create delete request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookie)

	resp, err := s.client.Do(req)
	if err != nil {
		return 0, fmt.Errorf("delete via live API: %w", err)
	}
	defer func() { _ = resp.Body.Close() }() //nolint:errcheck // best-effort close

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return 0, fmt.Errorf("live API delete failed (%d)", resp.StatusCode)
	}
	return len(urls), nil
}
