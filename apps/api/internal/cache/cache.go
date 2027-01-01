// Package cache provides a thread-safe TTL cache with tag invalidation and singleflight deduplication.
package cache

import (
	"context"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

const (
	maxCacheEntries    = 512
	singleflightBudget = 15 * time.Second
)

type entry struct {
	value     any
	expiresAt time.Time
	tags      []string
}

// Store is a bounded in-memory TTL cache supporting tag-based invalidation.
type Store struct {
	mu      sync.RWMutex
	entries map[string]entry
	group   singleflight.Group
}

// New creates an empty cache Store.
func New() *Store {
	return &Store{
		entries: make(map[string]entry),
	}
}

// Get returns a cached value if present and unexpired.
func Get[T any](s *Store, key string) (T, bool) {
	var zero T
	if s == nil {
		return zero, false
	}
	now := time.Now()
	s.mu.RLock()
	item, ok := s.entries[key]
	s.mu.RUnlock()
	if !ok || !now.Before(item.expiresAt) {
		return zero, false
	}
	typed, valid := item.value.(T)
	if !valid {
		return zero, false
	}
	return typed, true
}

// Set stores a value in the cache with the given TTL and invalidation tags.
func Set[T any](s *Store, key string, val T, ttl time.Duration, tags []string) {
	if s == nil {
		return
	}
	s.mu.Lock()
	s.setLocked(key, val, time.Now(), ttl, tags)
	s.mu.Unlock()
}

func (s *Store) setLocked(key string, val any, now time.Time, ttl time.Duration, tags []string) {
	if len(s.entries) >= maxCacheEntries {
		for k, item := range s.entries {
			if !now.Before(item.expiresAt) {
				delete(s.entries, k)
			}
		}
		// If still at capacity, evict the soonest-to-expire entry.
		if len(s.entries) >= maxCacheEntries {
			var oldestKey string
			var oldestExp time.Time
			first := true
			for k, item := range s.entries {
				if first || item.expiresAt.Before(oldestExp) {
					oldestKey = k
					oldestExp = item.expiresAt
					first = false
				}
			}
			if oldestKey != "" {
				delete(s.entries, oldestKey)
			}
		}
	}
	s.entries[key] = entry{
		value:     val,
		expiresAt: now.Add(ttl),
		tags:      append([]string(nil), tags...),
	}
}

// GetOrLoad returns a cached value or loads it once across concurrent callers.
func GetOrLoad[T any](ctx context.Context, s *Store, key string, ttl time.Duration, tags []string, loader func(context.Context) (T, error)) (T, error) {
	return GetOrLoadWithTags(ctx, s, key, ttl, func(loadCtx context.Context) (T, []string, error) {
		val, err := loader(loadCtx)
		return val, tags, err
	})
}

// GetOrLoadWithTags returns a cached value or loads it once across concurrent callers,
// storing the entry under dynamic invalidation tags derived from the loaded value.
func GetOrLoadWithTags[T any](ctx context.Context, s *Store, key string, ttl time.Duration, loader func(context.Context) (T, []string, error)) (T, error) {
	if s == nil {
		val, _, err := loader(ctx)
		return val, err
	}

	if cached, ok := Get[T](s, key); ok {
		return cached, nil
	}

	val, err, _ := s.group.Do(key, func() (any, error) {
		// Detach from caller #1's cancellation so one client disconnect does not fail coalesced callers.
		loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), singleflightBudget)
		defer cancel()

		loaded, tags, loadErr := loader(loadCtx)
		if loadErr != nil {
			return nil, loadErr
		}
		s.mu.Lock()
		s.setLocked(key, loaded, time.Now(), ttl, tags)
		s.mu.Unlock()
		return loaded, nil
	})
	if err != nil {
		var zero T
		return zero, err
	}
	typed, _ := val.(T) //nolint:errcheck // singleflight value matches loader return type T
	return typed, nil
}

// InvalidateTags deletes every cached entry carrying at least one of the given tags.
func (s *Store) InvalidateTags(tags ...string) {
	if s == nil || len(tags) == 0 {
		return
	}
	tagSet := make(map[string]struct{}, len(tags))
	for _, tag := range tags {
		if tag != "" {
			tagSet[tag] = struct{}{}
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for key, item := range s.entries {
		for _, tag := range item.tags {
			if _, hit := tagSet[tag]; hit {
				delete(s.entries, key)
				break
			}
		}
	}
}
