// Package cache provides a thread-safe TTL cache with tag invalidation and singleflight deduplication.
package cache

import (
	"context"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

type entry struct {
	value     any
	expiresAt time.Time
	tags      []string
}

// Store is an in-memory TTL cache supporting tag-based invalidation.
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

// GetOrLoad returns a cached value or loads it once across concurrent callers.
func GetOrLoad[T any](ctx context.Context, s *Store, key string, ttl time.Duration, tags []string, loader func(context.Context) (T, error)) (T, error) {
	if s == nil {
		return loader(ctx)
	}

	now := time.Now()
	s.mu.RLock()
	if item, ok := s.entries[key]; ok && now.Before(item.expiresAt) {
		if typed, valid := item.value.(T); valid {
			s.mu.RUnlock()
			return typed, nil
		}
	}
	s.mu.RUnlock()

	val, err, _ := s.group.Do(key, func() (any, error) {
		loaded, loadErr := loader(ctx)
		if loadErr != nil {
			return nil, loadErr
		}
		s.mu.Lock()
		s.entries[key] = entry{
			value:     loaded,
			expiresAt: time.Now().Add(ttl),
			tags:      append([]string(nil), tags...),
		}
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
