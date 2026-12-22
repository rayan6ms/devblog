package domain

import (
	"encoding/json"
	"net/url"
	"strings"
)

// SocialLinks stores validated profile social URLs.
type SocialLinks struct {
	LinkedIn string `json:"linkedin"`
	GitHub   string `json:"github"`
	YouTube  string `json:"youtube"`
	Twitter  string `json:"twitter"`
}

// ParseSocialLinks unmarshals raw JSONB social links into normalized SocialLinks.
func ParseSocialLinks(raw []byte) SocialLinks {
	if len(raw) == 0 {
		return SocialLinks{}
	}
	var links SocialLinks
	if err := json.Unmarshal(raw, &links); err != nil {
		return SocialLinks{}
	}
	return NormalizeSocialLinks(links)
}

// NormalizeSocialLinks trims all social link fields.
func NormalizeSocialLinks(links SocialLinks) SocialLinks {
	return SocialLinks{
		LinkedIn: strings.TrimSpace(links.LinkedIn),
		GitHub:   strings.TrimSpace(links.GitHub),
		YouTube:  strings.TrimSpace(links.YouTube),
		Twitter:  strings.TrimSpace(links.Twitter),
	}
}

func hostMatches(rawURL string, allowedHosts ...string) bool {
	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	for _, allowed := range allowedHosts {
		if host == allowed || strings.HasSuffix(host, "."+allowed) {
			return true
		}
	}
	return false
}

// ValidateSocialLinks validates each non-empty social link against its allowed hosts.
func ValidateSocialLinks(links SocialLinks) map[string]string {
	errs := map[string]string{}
	if links.LinkedIn != "" && !hostMatches(links.LinkedIn, "linkedin.com") {
		errs["linkedin"] = "Invalid linkedin URL."
	}
	if links.GitHub != "" && !hostMatches(links.GitHub, "github.com") {
		errs["github"] = "Invalid github URL."
	}
	if links.YouTube != "" && !hostMatches(links.YouTube, "youtube.com", "youtu.be") {
		errs["youtube"] = "Invalid youtube URL."
	}
	if links.Twitter != "" && !hostMatches(links.Twitter, "twitter.com", "x.com") {
		errs["twitter"] = "Invalid twitter URL."
	}
	return errs
}
