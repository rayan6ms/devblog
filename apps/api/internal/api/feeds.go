package api

import (
	"bytes"
	"context"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/yuin/goldmark"
	highlighting "github.com/yuin/goldmark-highlighting/v2"
	"github.com/yuin/goldmark/extension"

	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

const (
	siteName        = "DevBlog"
	siteDescription = "Articles, software engineering notes, experiments, and interactive playgrounds."
	feedCacheTTL    = 10 * time.Minute
	sitemapCacheTTL = 5 * time.Minute
)

var (
	feedMarkdownOnce sync.Once
	feedMarkdownInst goldmark.Markdown

	xmlEscaper = strings.NewReplacer(
		"&", "&amp;",
		"<", "&lt;",
		">", "&gt;",
		`"`, "&quot;",
		"'", "&apos;",
	)
)

// getFeedMarkdown lazily initializes goldmark + chroma syntax highlighting only when /feed.xml is requested.
func getFeedMarkdown() goldmark.Markdown {
	feedMarkdownOnce.Do(func() {
		feedMarkdownInst = goldmark.New(
			goldmark.WithExtensions(
				extension.GFM,
				highlighting.NewHighlighting(highlighting.WithStyle("dracula")),
			),
		)
	})
	return feedMarkdownInst
}

func (s *Server) registerFeedRoutes() {
	s.router.Get("/feed.xml", s.handleRSSFeed)
	s.router.Get("/sitemap.xml", s.handleSitemap)
}

func (s *Server) handleRSSFeed(w http.ResponseWriter, r *http.Request) {
	if s.store == nil {
		http.Error(w, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	payload, err := s.store.CachedPostBytes(r.Context(), "feed-xml", feedCacheTTL, func(ctx context.Context) ([]byte, error) {
		return s.renderRSSFeed(ctx)
	})
	if err != nil {
		s.logger.Error("failed to generate RSS feed", "error", err)
		http.Error(w, "unable to generate feed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/rss+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload) //nolint:errcheck // response write error is terminal
}

func (s *Server) renderRSSFeed(ctx context.Context) ([]byte, error) {
	posts, err := s.store.GetPublishedPostsForFeed(ctx)
	if err != nil {
		return nil, err
	}

	siteURL := strings.TrimRight(s.cfg.SiteURL, "/")
	feedURL := siteURL + "/feed.xml"
	lastBuild := time.Now().UTC()
	if len(posts) > 0 {
		latest := posts[0].PostedAt
		if posts[0].LastEditedAt != nil && *posts[0].LastEditedAt > latest {
			latest = *posts[0].LastEditedAt
		}
		if parsed, parseErr := time.Parse(time.RFC3339, latest); parseErr == nil {
			lastBuild = parsed.UTC()
		}
	}

	var buf strings.Builder
	buf.Grow(4096 + len(posts)*2048)
	buf.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	buf.WriteString(`<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">` + "\n")
	buf.WriteString("<channel>\n")
	fmt.Fprintf(&buf, "<title>%s</title>\n", escapeXML(siteName))
	fmt.Fprintf(&buf, "<link>%s</link>\n", escapeXML(siteURL))
	fmt.Fprintf(&buf, "<description>%s</description>\n", escapeXML(siteDescription))
	buf.WriteString("<language>en-US</language>\n")
	fmt.Fprintf(&buf, `<atom:link href="%s" rel="self" type="application/rss+xml" />`+"\n", escapeXML(feedURL))
	fmt.Fprintf(&buf, "<lastBuildDate>%s</lastBuildDate>\n", lastBuild.Format(time.RFC1123Z))
	buf.WriteString("<generator>DevBlog Go API</generator>\n")

	md := getFeedMarkdown()
	var htmlBuf bytes.Buffer
	for i := range posts {
		post := &posts[i]
		postURL := buildLocalizedSiteURL(siteURL, "/post/"+post.Slug, post.OriginalLocale)
		htmlBuf.Reset()
		if err := md.Convert([]byte(post.Content), &htmlBuf); err != nil {
			htmlBuf.WriteString("<p>" + html.EscapeString(post.Description) + "</p>")
		}
		var featured string
		var media string
		if post.Thumbnail != nil {
			trimmedThumb := strings.TrimSpace(*post.Thumbnail)
			if trimmedThumb != "" && !strings.HasPrefix(strings.ToLower(trimmedThumb), "data:") {
				imgURL := escapeXML(resolveAbsoluteURL(siteURL, trimmedThumb))
				featured = `<p><img src="` + imgURL + `" alt="` + escapeXML(post.ThumbnailAlt) + `" /></p>`
				media = "\n<media:content url=\"" + imgURL + "\" medium=\"image\" />\n<media:thumbnail url=\"" + imgURL + "\" />"
			}
		}
		fullContent := strings.ReplaceAll(featured+htmlBuf.String(), "]]>", "]]]]><![CDATA[>")
		pubDate := time.Now().UTC()
		if parsed, parseErr := time.Parse(time.RFC3339, post.PostedAt); parseErr == nil {
			pubDate = parsed.UTC()
		}

		buf.WriteString("<item>\n")
		fmt.Fprintf(&buf, "<title>%s</title>\n", escapeXML(post.Title))
		fmt.Fprintf(&buf, "<link>%s</link>\n", escapeXML(postURL))
		fmt.Fprintf(&buf, `<guid isPermaLink="true">%s</guid>`+"\n", escapeXML(postURL))
		fmt.Fprintf(&buf, "<pubDate>%s</pubDate>\n", pubDate.Format(time.RFC1123Z))
		fmt.Fprintf(&buf, "<description>%s</description>\n", escapeXML(post.Description))
		fmt.Fprintf(&buf, "<content:encoded><![CDATA[%s]]></content:encoded>\n", fullContent)
		if post.MainTag != "" {
			fmt.Fprintf(&buf, "<category>%s</category>", escapeXML(post.MainTag))
		}
		for _, tag := range post.Tags {
			if tag != "" {
				fmt.Fprintf(&buf, "<category>%s</category>", escapeXML(tag))
			}
		}
		buf.WriteString(media + "\n</item>\n")
	}

	buf.WriteString("</channel>\n</rss>")
	return []byte(buf.String()), nil
}

func (s *Server) handleSitemap(w http.ResponseWriter, r *http.Request) {
	var payload []byte
	var err error
	if s.store != nil {
		payload, err = s.store.CachedPostBytes(r.Context(), "sitemap-xml", sitemapCacheTTL, func(ctx context.Context) ([]byte, error) {
			return s.renderSitemap(ctx), nil
		})
	} else {
		payload = s.renderSitemap(r.Context())
	}
	if err != nil {
		s.logger.Error("failed to generate sitemap", "error", err)
		http.Error(w, "unable to generate sitemap", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload) //nolint:errcheck // response write error is terminal
}

func (s *Server) renderSitemap(ctx context.Context) []byte {
	siteURL := strings.TrimRight(s.cfg.SiteURL, "/")
	staticPaths := []struct {
		path       string
		changeFreq string
		priority   string
	}{
		{"/", "daily", "1.0"},
		{"/about", "monthly", "0.6"},
		{"/recent", "daily", "0.9"},
		{"/trending", "daily", "0.8"},
		{"/popular", "daily", "0.8"},
		{"/tag", "daily", "0.8"},
		{"/playground", "weekly", "0.7"},
	}

	var buf strings.Builder
	buf.Grow(8192)
	buf.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	buf.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` + "\n")

	for _, entry := range staticPaths {
		writeSitemapURL(&buf, siteURL, entry.path, domain.DefaultLocale, domain.SupportedLocales, time.Time{}, entry.changeFreq, entry.priority)
	}

	if s.store != nil {
		posts, authors, err := s.store.GetSitemapData(ctx)
		if err != nil {
			s.logger.Warn("failed to load dynamic sitemap entries", "error", err)
		} else {
			for _, post := range posts {
				lastMod := post.UpdatedAt
				if post.LastEditedAt != nil {
					lastMod = *post.LastEditedAt
				}
				canonical := domain.DefaultLocale
				if len(post.Locales) > 0 {
					canonical = post.Locales[0]
				}
				writeSitemapURL(&buf, siteURL, "/post/"+post.Slug, canonical, post.Locales, lastMod, "weekly", "0.92")
			}
			for _, author := range authors {
				key := author.Slug
				if key == "" {
					key = author.ID
				}
				writeSitemapURL(&buf, siteURL, "/profile/"+key, domain.DefaultLocale, domain.SupportedLocales, author.UpdatedAt, "weekly", "0.55")
			}
		}
	}

	buf.WriteString("</urlset>")
	return []byte(buf.String())
}

func writeSitemapURL(buf *strings.Builder, siteURL, routePath, canonicalLocale string, locales []string, lastMod time.Time, changeFreq, priority string) {
	loc := buildLocalizedSiteURL(siteURL, routePath, canonicalLocale)
	buf.WriteString("  <url>\n")
	fmt.Fprintf(buf, "    <loc>%s</loc>\n", escapeXML(loc))
	if !lastMod.IsZero() {
		fmt.Fprintf(buf, "    <lastmod>%s</lastmod>\n", lastMod.UTC().Format(time.RFC3339))
	}
	fmt.Fprintf(buf, "    <changefreq>%s</changefreq>\n", changeFreq)
	fmt.Fprintf(buf, "    <priority>%s</priority>\n", priority)
	for _, locale := range locales {
		href := buildLocalizedSiteURL(siteURL, routePath, locale)
		fmt.Fprintf(buf, `    <xhtml:link rel="alternate" hreflang="%s" href="%s" />`+"\n", escapeXML(domain.IntlLocale(locale)), escapeXML(href))
	}
	buf.WriteString("  </url>\n")
}

func buildLocalizedSiteURL(siteURL, routePath, locale string) string {
	base := strings.TrimRight(siteURL, "/") + routePath
	if locale == "" || locale == domain.DefaultLocale {
		return base
	}
	return base + "?lang=" + url.QueryEscape(locale)
}

func resolveAbsoluteURL(siteURL, raw string) string {
	trimmed := strings.TrimSpace(raw)
	if strings.HasPrefix(trimmed, "http://") || strings.HasPrefix(trimmed, "https://") {
		return trimmed
	}
	if !strings.HasPrefix(trimmed, "/") {
		trimmed = "/" + trimmed
	}
	return strings.TrimRight(siteURL, "/") + trimmed
}

func escapeXML(value string) string {
	return xmlEscaper.Replace(value)
}
