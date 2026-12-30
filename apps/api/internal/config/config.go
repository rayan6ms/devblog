// Package config loads runtime configuration from environment variables.
package config

import (
	"bufio"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// Config holds the runtime settings for the DevBlog Go API service.
type Config struct {
	Port               string
	DatabaseURL        string
	SiteURL            string
	PublicAPIURL       string
	AuthSecret         string
	OwnerEmail         string
	GitHubClientID     string
	GitHubClientSecret string
	GoogleClientID     string
	GoogleClientSecret string
	StorageProvider    string
	BlobToken          string
	S3Endpoint         string
	S3Bucket           string
	S3Region           string
	S3AccessKeyID      string
	S3SecretAccessKey  string
	S3PublicBaseURL    string
	CORSAllowedOrigins []string
	SecureCookies      bool
	IsServerless       bool
	DBMaxConns         int32
}

// Load reads environment variables, optionally loading a local .env file
// without overwriting variables already present in the process environment.
func Load() Config {
	loadDotEnv(".env", "../.env", "../../.env")

	vercelProdURL := normalizeOrigin(os.Getenv("VERCEL_PROJECT_PRODUCTION_URL"))
	vercelURL := normalizeOrigin(os.Getenv("VERCEL_URL"))

	siteURL := strings.TrimRight(firstNonEmpty(
		os.Getenv("SITE_URL"),
		os.Getenv("NEXT_PUBLIC_SITE_URL"),
		vercelProdURL,
		vercelURL,
		"http://localhost:3000",
	), "/")

	isServerless := os.Getenv("VERCEL") != ""
	var port string
	if isServerless {
		port = firstNonEmpty(os.Getenv("PORT"), os.Getenv("API_PORT"), "8080")
	} else {
		port = firstNonEmpty(os.Getenv("API_PORT"), os.Getenv("PORT"), "8080")
	}
	publicAPIURL := strings.TrimRight(firstNonEmpty(
		os.Getenv("PUBLIC_API_URL"),
		os.Getenv("AUTH_URL"),
		os.Getenv("NEXTAUTH_URL"),
		siteURL,
	), "/")

	dbURL := firstNonEmpty(
		os.Getenv("DATABASE_URL"),
		os.Getenv("POSTGRES_URL"),
		os.Getenv("PRISMA_DATABASE_URL"),
	)

	authSecret := firstNonEmpty(os.Getenv("AUTH_SECRET"), os.Getenv("NEXTAUTH_SECRET"))

	defaultCORS := siteURL
	if !isServerless && !strings.HasPrefix(siteURL, "https://") {
		defaultCORS = siteURL + ",http://localhost:3000,http://127.0.0.1:3000"
	}
	corsRaw := firstNonEmpty(os.Getenv("CORS_ALLOWED_ORIGINS"), defaultCORS)
	corsOrigins := parseOrigins(corsRaw, vercelProdURL, vercelURL)

	secureCookies := strings.HasPrefix(siteURL, "https://") || isServerless
	if raw := strings.TrimSpace(os.Getenv("SECURE_COOKIES")); raw != "" {
		secureCookies = strings.EqualFold(raw, "true") || raw == "1"
	}

	var dbMaxConns int32
	if raw := strings.TrimSpace(os.Getenv("DB_MAX_CONNS")); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 32); err == nil && parsed > 0 {
			dbMaxConns = int32(parsed)
		}
	}

	return Config{
		Port:               port,
		DatabaseURL:        dbURL,
		SiteURL:            siteURL,
		PublicAPIURL:       publicAPIURL,
		AuthSecret:         authSecret,
		OwnerEmail:         strings.ToLower(strings.TrimSpace(os.Getenv("OWNER_EMAIL"))),
		GitHubClientID:     strings.TrimSpace(os.Getenv("AUTH_GITHUB_ID")),
		GitHubClientSecret: strings.TrimSpace(os.Getenv("AUTH_GITHUB_SECRET")),
		GoogleClientID:     strings.TrimSpace(os.Getenv("AUTH_GOOGLE_ID")),
		GoogleClientSecret: strings.TrimSpace(os.Getenv("AUTH_GOOGLE_SECRET")),
		StorageProvider:    strings.ToLower(firstNonEmpty(os.Getenv("STORAGE_PROVIDER"), "auto")),
		BlobToken:          strings.TrimSpace(os.Getenv("BLOB_READ_WRITE_TOKEN")),
		S3Endpoint:         strings.TrimSpace(os.Getenv("S3_ENDPOINT")),
		S3Bucket:           strings.TrimSpace(os.Getenv("S3_BUCKET")),
		S3Region:           firstNonEmpty(os.Getenv("S3_REGION"), "auto"),
		S3AccessKeyID:      strings.TrimSpace(os.Getenv("S3_ACCESS_KEY_ID")),
		S3SecretAccessKey:  strings.TrimSpace(os.Getenv("S3_SECRET_ACCESS_KEY")),
		S3PublicBaseURL:    strings.TrimRight(strings.TrimSpace(os.Getenv("S3_PUBLIC_BASE_URL")), "/"),
		CORSAllowedOrigins: corsOrigins,
		SecureCookies:      secureCookies,
		IsServerless:       isServerless,
		DBMaxConns:         dbMaxConns,
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func normalizeOrigin(raw string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(raw), "/")
	if trimmed == "" {
		return ""
	}
	if strings.HasPrefix(trimmed, "http://") || strings.HasPrefix(trimmed, "https://") {
		return trimmed
	}
	return "https://" + trimmed
}

func parseOrigins(csv string, extras ...string) []string {
	var origins []string
	appendUnique := func(value string) {
		trimmed := strings.TrimRight(strings.TrimSpace(value), "/")
		if trimmed != "" && !slices.Contains(origins, trimmed) {
			origins = append(origins, trimmed)
		}
	}
	for _, entry := range strings.Split(csv, ",") {
		appendUnique(entry)
	}
	for _, extra := range extras {
		appendUnique(extra)
	}
	return origins
}

func loadDotEnv(candidates ...string) {
	for _, candidate := range candidates {
		clean := filepath.Clean(candidate)
		file, err := os.Open(clean)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(file)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, value, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			key = strings.TrimSpace(key)
			if key == "" || os.Getenv(key) != "" {
				continue
			}
			value = strings.TrimSpace(value)
			if len(value) >= 2 && ((value[0] == '"' && value[len(value)-1] == '"') || (value[0] == '\'' && value[len(value)-1] == '\'')) {
				value = value[1 : len(value)-1]
			}
			_ = os.Setenv(key, value) //nolint:errcheck // best-effort local dotenv load
		}
		_ = file.Close() //nolint:errcheck // best-effort close on read-only dotenv
		return
	}
}
