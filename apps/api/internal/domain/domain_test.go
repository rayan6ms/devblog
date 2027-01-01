package domain_test

import (
	"strings"
	"testing"

	"github.com/rayan6ms/devblog/apps/api/internal/domain"
)

func TestPasswordScryptParity(t *testing.T) {
	hash, err := domain.HashPassword("super-secret-password")
	if err != nil {
		t.Fatalf("HashPassword failed: %v", err)
	}
	if !strings.HasPrefix(hash, "scrypt:") {
		t.Fatalf("expected scrypt prefix, got %q", hash)
	}
	if !domain.VerifyPassword("super-secret-password", hash) {
		t.Fatalf("expected VerifyPassword to succeed")
	}
	if domain.VerifyPassword("wrong-password", hash) {
		t.Fatalf("expected VerifyPassword to reject wrong password")
	}
}

func TestResolveLocale(t *testing.T) {
	cases := map[string]string{
		"en":    "en",
		"en-US": "en",
		"pt":    "pt-BR",
		"pt-br": "pt-BR",
		"pt_BR": "pt-BR",
		"es-ES": "es",
		"ja-JP": "ja",
		"xx":    "",
	}
	for input, want := range cases {
		if got := domain.ResolveLocale(input); got != want {
			t.Errorf("ResolveLocale(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestRBACRules(t *testing.T) {
	if !domain.CanWriteRole(domain.RoleWriter) || domain.CanWriteRole(domain.RoleMember) {
		t.Fatal("unexpected CanWriteRole result")
	}
	if !domain.CanManageUserRole(domain.RoleOwner, domain.RoleAdmin) {
		t.Fatal("owner should manage admin")
	}
	if domain.CanManageUserRole(domain.RoleAdmin, domain.RoleAdmin) {
		t.Fatal("admin must not manage another admin")
	}
	if !domain.CanManageUserRole(domain.RoleAdmin, domain.RoleWriter) {
		t.Fatal("admin should manage writer")
	}
}

func TestSlugifyAndDescription(t *testing.T) {
	slugCases := map[string]string{
		"":                              "",
		"   ":                           "",
		"---":                           "",
		"go":                            "go",
		"web-dev":                       "web-dev",
		"  Web--Dev!  ":                 "web-dev",
		"Go & Rust 2026":                "go-rust-2026",
		"Olá Mundo! Rust & Go 2026":     "ola-mundo-rust-go-2026",
		"Café Über Naïve résumé":        "cafe-uber-naive-resume",
		"leading-and-trailing-":         "leading-and-trailing",
		"-leading-and-trailing":         "leading-and-trailing",
		"C++ / Node.js / TanStack_v1.2": "c-node-js-tanstack-v1-2",
	}
	for input, want := range slugCases {
		if got := domain.Slugify(input); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", input, got, want)
		}
	}
	md := "# Title\n\n```go\nfmt.Println(\"hi\")\n```\n\nThis article explains how to migrate a full-stack web application cleanly into TanStack Start and Go."
	desc := domain.BuildPostDescription(md, "")
	if !strings.Contains(desc, "TanStack Start and Go") {
		t.Fatalf("unexpected description: %q", desc)
	}
}

func TestReadingProgressThresholds(t *testing.T) {
	if domain.ShouldPersistReadingProgress(10) {
		t.Fatal("10% should not persist")
	}
	if !domain.ShouldPersistReadingProgress(45) {
		t.Fatal("45% should persist")
	}
	if !domain.ShouldClearReadingProgress(100) {
		t.Fatal("100% should clear")
	}
}

func TestSocialLinksAndAvatar(t *testing.T) {
	errs := domain.ValidateSocialLinks(domain.SocialLinks{
		GitHub:  "https://github.com/rayan6ms",
		Twitter: "https://evil.example/rayan",
	})
	if errs["github"] != "" {
		t.Fatalf("expected valid github URL, got %q", errs["github"])
	}
	if errs["twitter"] == "" {
		t.Fatal("expected invalid twitter URL error")
	}
	avatar := domain.BuildLetterAvatar("Rayan")
	if !domain.IsGeneratedAvatar(avatar) {
		t.Fatalf("expected generated avatar data URL, got %q", avatar)
	}
	// Spoofed base64 SVG labeled as PNG must be rejected by magic-byte sniffing.
	if msg := domain.ValidateCustomAvatarDataURL("data:image/png;base64,PHN2Zz48L3N2Zz4="); msg == "" {
		t.Fatal("expected spoofed PNG avatar data URL to be rejected")
	}
	// Protocol-relative and SVG data URIs must be rejected as post thumbnails.
	if domain.ValidateImageSource("//evil.example/a.png") {
		t.Fatal("expected protocol-relative image URL to be rejected")
	}
	if domain.ValidateImageSource("data:image/svg+xml,<svg/>") {
		t.Fatal("expected SVG data URI thumbnail to be rejected")
	}
	if !domain.ValidateImageSource("/playground/chess.png") {
		t.Fatal("expected local image path to be accepted")
	}
}
