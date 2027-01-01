package api

import (
	"compress/gzip"
	"io"
	"net/http"
	"strings"
	"sync"
)

const minGzipBytes = 1024

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed) //nolint:errcheck // gzip.BestSpeed is a valid constant level
		return w
	},
}

// gzipMiddleware transparently compresses large text/JSON/XML responses using pooled gzip writers.
// Responses smaller than minGzipBytes or non-compressible content types are sent uncompressed.
func gzipMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead || !acceptsGzip(r.Header.Get("Accept-Encoding")) {
			next.ServeHTTP(w, r)
			return
		}

		grw := &gzipResponseWriter{
			ResponseWriter: w,
			statusCode:     http.StatusOK,
		}
		defer grw.Close()

		next.ServeHTTP(grw, r)
	})
}

func acceptsGzip(header string) bool {
	if header == "" {
		return false
	}
	for _, part := range strings.Split(header, ",") {
		enc, params, _ := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(enc), "gzip") {
			continue
		}
		if params != "" && isZeroQuality(params) {
			return false
		}
		return true
	}
	return false
}

func isZeroQuality(params string) bool {
	for _, param := range strings.Split(params, ";") {
		k, v, ok := strings.Cut(param, "=")
		if !ok || !strings.EqualFold(strings.TrimSpace(k), "q") {
			continue
		}
		v = strings.TrimSpace(v)
		return v == "0" || v == "0.0" || v == "0.00" || v == "0.000"
	}
	return false
}

func isCompressibleContentType(contentType string) bool {
	mediaType, _, _ := strings.Cut(contentType, ";")
	mediaType = strings.ToLower(strings.TrimSpace(mediaType))
	if mediaType == "" {
		return false
	}
	if strings.HasPrefix(mediaType, "text/") {
		return true
	}
	switch mediaType {
	case "application/json",
		"application/problem+json",
		"application/xml",
		"application/rss+xml",
		"application/atom+xml",
		"application/javascript",
		"image/svg+xml":
		return true
	default:
		return false
	}
}

func appendVaryHeader(h http.Header, token string) {
	for _, existing := range h.Values("Vary") {
		for _, part := range strings.Split(existing, ",") {
			if strings.EqualFold(strings.TrimSpace(part), token) {
				return
			}
		}
	}
	h.Add("Vary", token)
}

type gzipResponseWriter struct {
	http.ResponseWriter
	gz          *gzip.Writer
	buf         []byte
	statusCode  int
	wroteHeader bool
	decided     bool
	useGzip     bool
}

func (g *gzipResponseWriter) WriteHeader(code int) {
	if g.wroteHeader {
		return
	}
	g.statusCode = code
	g.wroteHeader = true
	if code == http.StatusNoContent || code == http.StatusNotModified || (code >= 100 && code < 200) {
		g.decided = true
		g.useGzip = false
		g.ResponseWriter.WriteHeader(code)
	}
}

func (g *gzipResponseWriter) Write(p []byte) (int, error) {
	if !g.wroteHeader {
		g.wroteHeader = true
	}
	if g.decided {
		if g.useGzip {
			return g.gz.Write(p)
		}
		return g.ResponseWriter.Write(p)
	}

	// If Content-Encoding is already set or content type is explicitly non-compressible, bypass buffering.
	if g.Header().Get("Content-Encoding") != "" {
		g.startRaw()
		return g.ResponseWriter.Write(p)
	}
	if ct := g.Header().Get("Content-Type"); ct != "" && !isCompressibleContentType(ct) {
		g.startRaw()
		return g.ResponseWriter.Write(p)
	}

	if len(g.buf)+len(p) < minGzipBytes {
		g.buf = append(g.buf, p...)
		return len(p), nil
	}

	ct := g.Header().Get("Content-Type")
	if ct == "" {
		sample := g.buf
		if len(sample) == 0 {
			sample = p
		}
		ct = http.DetectContentType(sample)
		g.Header().Set("Content-Type", ct)
	}
	if !isCompressibleContentType(ct) {
		g.startRaw()
		if len(g.buf) > 0 {
			if _, err := g.ResponseWriter.Write(g.buf); err != nil {
				return 0, err
			}
			g.buf = nil
		}
		return g.ResponseWriter.Write(p)
	}

	g.startGzip()
	if len(g.buf) > 0 {
		if _, err := g.gz.Write(g.buf); err != nil {
			return 0, err
		}
		g.buf = nil
	}
	return g.gz.Write(p)
}

func (g *gzipResponseWriter) startRaw() {
	g.decided = true
	g.useGzip = false
	g.ResponseWriter.WriteHeader(g.statusCode)
}

func (g *gzipResponseWriter) startGzip() {
	g.decided = true
	g.useGzip = true
	h := g.Header()
	h.Del("Content-Length")
	h.Set("Content-Encoding", "gzip")
	appendVaryHeader(h, "Accept-Encoding")
	g.ResponseWriter.WriteHeader(g.statusCode)

	gz, _ := gzipWriterPool.Get().(*gzip.Writer) //nolint:errcheck // pool only stores *gzip.Writer
	gz.Reset(g.ResponseWriter)
	g.gz = gz
}

func (g *gzipResponseWriter) Close() {
	if g.useGzip && g.gz != nil {
		_ = g.gz.Close() //nolint:errcheck // terminal flush on response close
		g.gz.Reset(io.Discard)
		gzipWriterPool.Put(g.gz)
		g.gz = nil
		return
	}
	if !g.decided && (len(g.buf) > 0 || g.wroteHeader) {
		g.decided = true
		g.ResponseWriter.WriteHeader(g.statusCode)
		if len(g.buf) > 0 {
			_, _ = g.ResponseWriter.Write(g.buf) //nolint:errcheck // terminal flush on response close
			g.buf = nil
		}
	}
}

func (g *gzipResponseWriter) Unwrap() http.ResponseWriter {
	return g.ResponseWriter
}
