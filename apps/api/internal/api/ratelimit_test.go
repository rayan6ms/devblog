package api

import (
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
}
