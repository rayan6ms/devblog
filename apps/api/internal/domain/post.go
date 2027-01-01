package domain

import (
	"crypto/rand"
	"encoding/hex"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"unicode"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

const (
	// MinReadingProgressToSave is the exclusive lower threshold for persisting progress.
	MinReadingProgressToSave = 10
	// MaxReadingProgressToSave is the completion threshold that clears saved progress.
	MaxReadingProgressToSave = 100
	// PendingImagePrefix marks unresolved client-side editor images.
	PendingImagePrefix = "devblog-upload://"
	// MaxUploadBytes is the 4MB upload size limit for post images.
	MaxUploadBytes = 4 * 1024 * 1024
)

// FallbackPostImage is the default card thumbnail SVG data URI.
var FallbackPostImage = "data:image/svg+xml;charset=UTF-8," + strings.ReplaceAll(url.QueryEscape(strings.TrimSpace(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" fill="none">
  <rect width="1200" height="675" fill="#1f2329"/>
  <rect x="52" y="52" width="1096" height="571" rx="32" fill="#2a3038" stroke="#4b5563" stroke-width="2"/>
  <circle cx="316" cy="270" r="88" fill="#4f46e5" fill-opacity="0.28"/>
  <circle cx="914" cy="210" r="126" fill="#f59e0b" fill-opacity="0.14"/>
  <circle cx="808" cy="462" r="72" fill="#06b6d4" fill-opacity="0.18"/>
  <rect x="148" y="432" width="332" height="24" rx="12" fill="#d4d4d8" fill-opacity="0.7"/>
  <rect x="148" y="474" width="492" height="18" rx="9" fill="#a1a1aa" fill-opacity="0.48"/>
  <rect x="148" y="510" width="428" height="18" rx="9" fill="#71717a" fill-opacity="0.58"/>
  <text x="148" y="238" fill="#f4f4f5" font-family="Arial, sans-serif" font-size="58" font-weight="700">DevBlog</text>
</svg>
`)), "+", "%20")

var (
	codeFenceRe      = regexp.MustCompile("(?s)```.*?```|~~~.*?~~~")
	htmlCommentRe    = regexp.MustCompile(`(?s)<!--.*?-->`)
	frontmatterRe    = regexp.MustCompile(`(?s)^---\s*\n.*?\n---\s*(?:\n|$)`)
	mdImageRe        = regexp.MustCompile(`!\[([^\]]*)\]\([^)]+\)`)
	mdLinkRe         = regexp.MustCompile(`\[([^\]]+)\]\([^)]+\)`)
	mdInlineCodeRe   = regexp.MustCompile("`([^`]+)`")
	mdSyntaxRe       = regexp.MustCompile("[`#>*_~|]")
	multiSpaceRe     = regexp.MustCompile(`\s+`)
	headingPrefixRe  = regexp.MustCompile(`(?m)^\s{0,3}#{1,6}\s+`)
	quotePrefixRe    = regexp.MustCompile(`(?m)^\s{0,3}>\s?`)
	listPrefixRe     = regexp.MustCompile(`(?m)^\s{0,3}(?:[-*+]|\d+\.)\s+`)
	allowedImageMIME = map[string]string{
		"image/jpeg": "jpg",
		"image/png":  "png",
		"image/webp": "webp",
		"image/gif":  "gif",
	}
	slugNormalizerPool = sync.Pool{
		New: func() any {
			return transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
		},
	}
)

// NewID generates a compact collision-resistant ID compatible with existing string PKs.
func NewID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b) //nolint:errcheck // crypto/rand.Read never fails on Linux getrandom
	return "c" + hex.EncodeToString(b)
}

// AllowedImageExtension returns the normalized file extension for a supported MIME type.
func AllowedImageExtension(mimeType string) (string, bool) {
	ext, ok := allowedImageMIME[strings.ToLower(strings.TrimSpace(mimeType))]
	return ext, ok
}

// Slugify converts a string into a strict lowercase ASCII URL slug.
func Slugify(input string) string {
	trimmed := strings.TrimSpace(input)
	if trimmed == "" {
		return ""
	}
	if isASCII(trimmed) {
		if isNormalizedSlug(trimmed) {
			return trimmed
		}
		return slugifyBytes(trimmed)
	}

	t, _ := slugNormalizerPool.Get().(transform.Transformer) //nolint:errcheck // pool only stores transform.Transformer
	t.Reset()
	normalized, _, err := transform.String(t, trimmed)
	slugNormalizerPool.Put(t)
	if err != nil {
		normalized = trimmed
	}
	return slugifyBytes(strings.ToLower(normalized))
}

func isASCII(s string) bool {
	for i := range len(s) {
		if s[i] >= 0x80 {
			return false
		}
	}
	return true
}

func isNormalizedSlug(s string) bool {
	if s == "" || s[0] == '-' || s[len(s)-1] == '-' {
		return false
	}
	prevDash := false
	for i := range len(s) {
		c := s[i]
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') {
			prevDash = false
			continue
		}
		if c == '-' && !prevDash {
			prevDash = true
			continue
		}
		return false
	}
	return true
}

func slugifyBytes(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	pendingDash := false
	for i := range len(s) {
		c := s[i]
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') {
			if pendingDash && b.Len() > 0 {
				b.WriteByte('-')
			}
			b.WriteByte(c)
			pendingDash = false
		} else if b.Len() > 0 {
			pendingDash = true
		}
	}
	return b.String()
}

// NormalizeHandle normalizes a user handle/slug.
func NormalizeHandle(value string) string {
	return Slugify(value)
}

// ValidateHandle validates a user handle length and characters.
func ValidateHandle(value string) string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return "Handle is required."
	}
	normalized := NormalizeHandle(trimmed)
	if normalized == "" {
		return "Use letters and numbers only."
	}
	if len(normalized) < 3 {
		return "Handle must be at least 3 characters."
	}
	if len(normalized) > 30 {
		return "Handle must be 30 characters or fewer."
	}
	return ""
}

// ClampReadingProgress bounds a reading percentage into [0, 100].
func ClampReadingProgress(value int) int {
	if value < 0 {
		return 0
	}
	if value > 100 {
		return 100
	}
	return value
}

// ShouldPersistReadingProgress reports whether percentageRead is between 11 and 99 inclusive.
func ShouldPersistReadingProgress(value int) bool {
	p := ClampReadingProgress(value)
	return p > MinReadingProgressToSave && p < MaxReadingProgressToSave
}

// ShouldClearReadingProgress reports whether percentageRead reached 100%.
func ShouldClearReadingProgress(value int) bool {
	return ClampReadingProgress(value) >= MaxReadingProgressToSave
}

// BuildPostDescription returns an explicit trimmed description or derives a clean excerpt from markdown.
func BuildPostDescription(content, description string) string {
	if trimmed := strings.TrimSpace(description); trimmed != "" {
		return trimmed
	}
	cleaned := content
	if strings.ContainsRune(cleaned, '\r') {
		cleaned = strings.ReplaceAll(cleaned, "\r", "")
	}
	if strings.HasPrefix(cleaned, "---") {
		cleaned = frontmatterRe.ReplaceAllString(cleaned, "")
	}
	if strings.Contains(cleaned, "<!--") {
		cleaned = htmlCommentRe.ReplaceAllString(cleaned, "\n\n")
	}
	if strings.Contains(cleaned, "```") || strings.Contains(cleaned, "~~~") {
		cleaned = codeFenceRe.ReplaceAllString(cleaned, "\n\n")
	}

	blocks := strings.Split(cleaned, "\n\n")
	var best string
	for _, block := range blocks {
		block = strings.TrimSpace(block)
		if block == "" {
			continue
		}
		block = headingPrefixRe.ReplaceAllString(block, "")
		block = quotePrefixRe.ReplaceAllString(block, "")
		block = listPrefixRe.ReplaceAllString(block, "")
		if strings.Contains(block, "![") {
			block = mdImageRe.ReplaceAllString(block, " ")
		}
		if strings.Contains(block, "](") {
			block = mdLinkRe.ReplaceAllString(block, " $1 ")
		}
		if strings.ContainsRune(block, '`') {
			block = mdInlineCodeRe.ReplaceAllString(block, " $1 ")
		}
		block = mdSyntaxRe.ReplaceAllString(block, " ")
		block = strings.TrimSpace(multiSpaceRe.ReplaceAllString(block, " "))
		if len(block) >= 48 {
			best = block
			break
		}
		if best == "" && block != "" {
			best = block
		}
	}

	if best == "" {
		return ""
	}
	return truncateExcerpt(best, 220)
}

func truncateExcerpt(text string, maxLen int) string {
	runesSlice := []rune(text)
	if len(runesSlice) <= maxLen {
		return text
	}
	hard := maxLen - 3
	if hard < 1 {
		return string(runesSlice[:maxLen])
	}
	cut := string(runesSlice[:hard])
	if idx := strings.LastIndex(cut, " "); idx >= (hard*6)/10 {
		cut = cut[:idx]
	}
	cut = strings.TrimRight(cut, ",:;!?- ")
	return cut + "..."
}

// ValidateImageSource validates a post thumbnail URL.
func ValidateImageSource(value string) bool {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return true
	}
	if strings.HasPrefix(trimmed, PendingImagePrefix) {
		return false
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		return true
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "data:image/jpeg;") ||
		strings.HasPrefix(lower, "data:image/png;") ||
		strings.HasPrefix(lower, "data:image/webp;") ||
		strings.HasPrefix(lower, "data:image/gif;") {
		return true
	}
	parsed, err := url.Parse(trimmed)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != ""
}
