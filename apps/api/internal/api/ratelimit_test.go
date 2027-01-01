package api

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestAuthRateLimiter(t *testing.T) {
	now := time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)
	limiter := newAuthRateLimiter()
	limiter.now = func() time.Time { return now }

	for i := range 3 {
		allowed, _ := limiter.Allow("login:ip:127.0.0.1", 3, time.Minute)
		if !allowed {
			t.Fatalf("attempt %d should be allowed", i+1)
		}
	}

	allowed, retryAfter := limiter.Allow("login:ip:127.0.0.1", 3, time.Minute)
	if allowed {
		t.Fatal("4th attempt should be rate limited")
	}
	if retryAfter != time.Minute {
		t.Fatalf("retryAfter = %v, want 1m", retryAfter)
	}

	// Advancing past the window resets the bucket.
	now = now.Add(time.Minute)
	allowed, _ = limiter.Allow("login:ip:127.0.0.1", 3, time.Minute)
	if !allowed {
		t.Fatal("attempt after window expiry should be allowed")
	}

	// Periodic lazy sweep prunes expired buckets once threshold is met.
	for i := range rateLimiterSweepMin + 2 {
		limiter.Allow("stale:"+string(rune('a'+i%26))+string(rune('0'+i/26)), 3, time.Minute)
	}
	now = now.Add(rateLimiterSweepEvery + time.Minute)
	limiter.Allow("fresh:key", 3, time.Minute)
	limiter.mu.Lock()
	remaining := len(limiter.buckets)
	limiter.mu.Unlock()
	if remaining != 1 {
		t.Fatalf("expected lazy sweep to prune stale buckets leaving 1, got %d", remaining)
	}
}

func TestExtractClientIPPrefersProxyHop(t *testing.T) {
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/auth/login", http.NoBody)
	req.Header.Set("X-Forwarded-For", "1.2.3.4, 203.0.113.9")
	if got := extractClientIP(req); got != "203.0.113.9" {
		t.Fatalf("extractClientIP(XFF) = %q, want rightmost proxy hop 203.0.113.9", got)
	}

	req.Header.Set("X-Vercel-Forwarded-For", "198.51.100.7")
	if got := extractClientIP(req); got != "198.51.100.7" {
		t.Fatalf("extractClientIP(XVFF) = %q, want 198.51.100.7", got)
	}
}
