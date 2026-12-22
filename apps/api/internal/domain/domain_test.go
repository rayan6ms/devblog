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
	if got := domain.Slugify("Olá Mundo! Rust & Go 2026"); got != "ola-mundo-rust-go-2026" {
		t.Fatalf("Slugify = %q", got)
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
}
