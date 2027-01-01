package api

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGzipMiddlewareThresholdAndVary(t *testing.T) {
	largePayload := strings.Repeat(`{"title":"DevBlog efficiency test"}`, 60)
	smallPayload := `{"ok":true}`

	handler := gzipMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Vary", "Cookie")
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/large":
			_, _ = io.WriteString(w, largePayload)
		case "/small":
			_, _ = io.WriteString(w, smallPayload)
		case "/binary":
			w.Header().Set("Content-Type", "image/png")
			_, _ = io.WriteString(w, largePayload)
		}
	}))

	// 1. Large JSON with Accept-Encoding: gzip gets compressed and keeps Cookie first in Vary.
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/large", http.NoBody)
	req.Header.Set("Accept-Encoding", "gzip, br")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if ce := rec.Header().Get("Content-Encoding"); ce != "gzip" {
		t.Fatalf("Content-Encoding = %q, want gzip", ce)
	}
	if vary := rec.Header().Get("Vary"); vary != "Cookie" {
		t.Fatalf("first Vary header = %q, want Cookie", vary)
	}
	if len(rec.Body.Bytes()) >= len(largePayload) {
		t.Fatalf("expected compressed body smaller than %d bytes, got %d", len(largePayload), len(rec.Body.Bytes()))
	}
	zr, err := gzip.NewReader(rec.Body)
	if err != nil {
		t.Fatalf("gzip.NewReader: %v", err)
	}
	decoded, err := io.ReadAll(zr)
	_ = zr.Close()
	if err != nil || string(decoded) != largePayload {
		t.Fatalf("decompressed payload mismatch (err=%v)", err)
	}

	// 2. Small JSON below minGzipBytes is sent uncompressed.
	smallReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/small", http.NoBody)
	smallReq.Header.Set("Accept-Encoding", "gzip")
	smallRec := httptest.NewRecorder()
	handler.ServeHTTP(smallRec, smallReq)
	if ce := smallRec.Header().Get("Content-Encoding"); ce != "" {
		t.Fatalf("small payload should not be compressed, got Content-Encoding=%q", ce)
	}
	if smallRec.Body.String() != smallPayload {
		t.Fatalf("small body = %q, want %q", smallRec.Body.String(), smallPayload)
	}

	// 3. Explicit gzip;q=0 opts out of compression.
	optOutReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/large", http.NoBody)
	optOutReq.Header.Set("Accept-Encoding", "gzip;q=0")
	optOutRec := httptest.NewRecorder()
	handler.ServeHTTP(optOutRec, optOutReq)
	if ce := optOutRec.Header().Get("Content-Encoding"); ce != "" {
		t.Fatalf("gzip;q=0 should not compress, got %q", ce)
	}

	// 4. Non-compressible binary content-type is sent raw.
	binReq := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/binary", http.NoBody)
	binReq.Header.Set("Accept-Encoding", "gzip")
	binRec := httptest.NewRecorder()
	handler.ServeHTTP(binRec, binReq)
	if ce := binRec.Header().Get("Content-Encoding"); ce != "" {
		t.Fatalf("binary content should not be compressed, got %q", ce)
	}
}
