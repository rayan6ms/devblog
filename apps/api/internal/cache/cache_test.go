package cache

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

func TestGetEvictsExpiredEntries(t *testing.T) {
	s := New()
	Set(s, "k1", "v1", 10*time.Millisecond, []string{"t1"})
	time.Sleep(20 * time.Millisecond)

	if _, ok := Get[string](s, "k1"); ok {
		t.Fatal("expected expired entry to miss")
	}
	s.mu.RLock()
	remaining := len(s.entries)
	s.mu.RUnlock()
	if remaining != 0 {
		t.Fatalf("expected expired entry to be deleted from map, got %d entries", remaining)
	}
}

func TestSetExistingKeyAtCapacityDoesNotEvictSibling(t *testing.T) {
	s := New()
	for i := range maxCacheEntries {
		Set(s, fmt.Sprintf("k-%d", i), i, time.Hour, nil)
	}
	// Updating an existing key at capacity should not evict any other live key.
	Set(s, "k-0", 999, time.Hour, nil)

	s.mu.RLock()
	count := len(s.entries)
	s.mu.RUnlock()
	if count != maxCacheEntries {
		t.Fatalf("expected %d entries after in-place update, got %d", maxCacheEntries, count)
	}
	if v, ok := Get[int](s, "k-0"); !ok || v != 999 {
		t.Fatalf("expected updated k-0=999, got %d (ok=%v)", v, ok)
	}
}

func TestGetOrLoadSkipsLoaderWhenContextCanceled(t *testing.T) {
	s := New()
	ctx, cancel := context.WithCancel(t.Context())
	cancel()

	called := false
	_, err := GetOrLoad(ctx, s, "missing", time.Minute, nil, func(context.Context) (string, error) {
		called = true
		return "loaded", nil
	})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected context.Canceled, got %v", err)
	}
	if called {
		t.Fatal("loader should not be called for already-canceled context")
	}

	// Cache hits should still return immediately even if context is canceled.
	Set(s, "warm", "cached", time.Minute, nil)
	val, err := GetOrLoad(ctx, s, "warm", time.Minute, nil, func(context.Context) (string, error) {
		called = true
		return "reloaded", nil
	})
	if err != nil || val != "cached" || called {
		t.Fatalf("expected warm hit without loader call, got val=%q err=%v called=%v", val, err, called)
	}
}

func TestInvalidateTagsSmallAndLarge(t *testing.T) {
	s := New()
	Set(s, "a", 1, time.Minute, []string{"posts", "post:1"})
	Set(s, "b", 2, time.Minute, []string{"posts", "post:2"})
	Set(s, "c", 3, time.Minute, []string{"profile:u1"})

	// Small fast path (<=4 tags)
	s.InvalidateTags("post:1")
	if _, ok := Get[int](s, "a"); ok {
		t.Fatal("expected key a to be invalidated")
	}
	if _, ok := Get[int](s, "b"); !ok {
		t.Fatal("expected key b to remain cached")
	}

	// Large tag list (>4 tags)
	s.InvalidateTags("x1", "x2", "x3", "x4", "profile:u1")
	if _, ok := Get[int](s, "c"); ok {
		t.Fatal("expected key c to be invalidated")
	}
	if _, ok := Get[int](s, "b"); !ok {
		t.Fatal("expected key b to remain cached")
	}
}
