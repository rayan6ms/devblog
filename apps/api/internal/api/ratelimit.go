package api

import (
	"context"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type clientIPCtxKey struct{}

const maxRateLimiterBuckets = 4096

type rateBucket struct {
	count   int
	resetAt time.Time
}

// authRateLimiter is a bounded, goroutine-free in-memory rate limiter for auth endpoints.
type authRateLimiter struct {
	mu      sync.Mutex
	buckets map[string]rateBucket
	now     func() time.Time
}

func newAuthRateLimiter() *authRateLimiter {
	return &authRateLimiter{
		buckets: make(map[string]rateBucket),
		now:     time.Now,
	}
}

// Allow checks and increments the quota for key within window.
// Returns allowed=false and retryAfter when the limit is exceeded.
func (l *authRateLimiter) Allow(key string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration) {
	if l == nil || key == "" || limit <= 0 {
		return true, 0
	}
	now := l.now()
	l.mu.Lock()
	defer l.mu.Unlock()

	if len(l.buckets) >= maxRateLimiterBuckets {
		for k, b := range l.buckets {
			if !now.Before(b.resetAt) {
				delete(l.buckets, k)
			}
		}
		if len(l.buckets) >= maxRateLimiterBuckets {
			clear(l.buckets)
		}
	}

	b, ok := l.buckets[key]
	if !ok || !now.Before(b.resetAt) {
		l.buckets[key] = rateBucket{
			count:   1,
			resetAt: now.Add(window),
		}
		return true, 0
	}

	if b.count >= limit {
		remaining := b.resetAt.Sub(now)
		if remaining < time.Second {
			remaining = time.Second
		}
		return false, remaining
	}

	b.count++
	l.buckets[key] = b
	return true, 0
}

func extractClientIP(r *http.Request) string {
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		first, _, _ := strings.Cut(xff, ",")
		if ip := strings.TrimSpace(first); ip != "" {
			return ip
		}
	}
	if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
		return xri
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

func withClientIP(ctx context.Context, ip string) context.Context {
	return context.WithValue(ctx, clientIPCtxKey{}, ip)
}

func clientIPFromContext(ctx context.Context) string {
	ip, _ := ctx.Value(clientIPCtxKey{}).(string) //nolint:errcheck // empty string when absent
	return ip
}
