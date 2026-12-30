// Package domain contains pure DevBlog business rules, validation, and models.
package domain

import "strings"

// DefaultLocale is the canonical fallback locale.
const DefaultLocale = "en"

// SupportedLocales lists every canonical locale supported by DevBlog.
var SupportedLocales = []string{"en", "pt-BR", "es", "de", "ru", "fr", "ja"}

// ResolveLocale normalizes a locale string or alias to a canonical locale.
// It returns an empty string when the input does not match a supported locale.
func ResolveLocale(raw string) string {
	cleaned := strings.TrimSpace(strings.ReplaceAll(raw, "_", "-"))
	if cleaned == "" {
		return ""
	}
	lower := strings.ToLower(cleaned)
	switch lower {
	case "en", "en-us", "en-gb":
		return "en"
	case "pt", "pt-br":
		return "pt-BR"
	case "es", "es-es", "es-mx":
		return "es"
	case "de", "de-de":
		return "de"
	case "ru", "ru-ru":
		return "ru"
	case "fr", "fr-fr":
		return "fr"
	case "ja", "ja-jp":
		return "ja"
	default:
		return ""
	}
}

// NormalizeLocale returns the resolved locale or DefaultLocale if invalid/empty.
func NormalizeLocale(raw string) string {
	if resolved := ResolveLocale(raw); resolved != "" {
		return resolved
	}
	return DefaultLocale
}

// IntlLocale maps a canonical locale to its full BCP-47 region tag for sitemaps/SEO.
func IntlLocale(locale string) string {
	switch NormalizeLocale(locale) {
	case "pt-BR":
		return "pt-BR"
	case "es":
		return "es-ES"
	case "de":
		return "de-DE"
	case "ru":
		return "ru-RU"
	case "fr":
		return "fr-FR"
	case "ja":
		return "ja-JP"
	default:
		return "en-US"
	}
}
