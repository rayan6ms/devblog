package domain

import "strings"

// Role represents a DevBlog user authorization role matching Postgres enum "Role".
type Role string

// Supported Role values.
const (
	RoleMember    Role = "member"
	RoleVolunteer Role = "volunteer"
	RoleWriter    Role = "writer"
	RoleVIP       Role = "vip"
	RoleAdmin     Role = "admin"
	RoleOwner     Role = "owner"
)

// AllRoles lists every valid Role.
var AllRoles = []Role{
	RoleMember,
	RoleVolunteer,
	RoleWriter,
	RoleVIP,
	RoleAdmin,
	RoleOwner,
}

// PostStatus represents the publication lifecycle of a post.
type PostStatus string

// Supported PostStatus values.
const (
	PostStatusDraft         PostStatus = "draft"
	PostStatusPendingReview PostStatus = "pending_review"
	PostStatusPublished     PostStatus = "published"
)

// NormalizeEmail lowercases and trims an email address.
func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// ParseRole parses an arbitrary role string into a valid Role, returning ok=false if unknown.
func ParseRole(raw string) (Role, bool) {
	switch Role(strings.ToLower(strings.TrimSpace(raw))) {
	case RoleMember:
		return RoleMember, true
	case RoleVolunteer:
		return RoleVolunteer, true
	case RoleWriter:
		return RoleWriter, true
	case RoleVIP:
		return RoleVIP, true
	case RoleAdmin:
		return RoleAdmin, true
	case RoleOwner:
		return RoleOwner, true
	default:
		return RoleMember, false
	}
}

// ResolveRole normalizes a role string to a known Role, defaulting to RoleMember.
func ResolveRole(raw string) Role {
	role, ok := ParseRole(raw)
	if !ok {
		return RoleMember
	}
	return role
}

// ParsePostStatus validates a post status string.
func ParsePostStatus(raw string) (PostStatus, bool) {
	switch PostStatus(strings.ToLower(strings.TrimSpace(raw))) {
	case PostStatusDraft:
		return PostStatusDraft, true
	case PostStatusPendingReview:
		return PostStatusPendingReview, true
	case PostStatusPublished:
		return PostStatusPublished, true
	default:
		return PostStatusDraft, false
	}
}

// CanWriteRole reports whether the role can author or edit posts and upload media.
func CanWriteRole(role Role) bool {
	switch role {
	case RoleVolunteer, RoleWriter, RoleAdmin, RoleOwner:
		return true
	case RoleMember, RoleVIP:
		return false
	default:
		return false
	}
}

// CanManageAllPosts reports whether the role can edit or view any author's posts.
func CanManageAllPosts(role Role) bool {
	return role == RoleAdmin || role == RoleOwner
}

// CanEditPost reports whether the viewer can edit a post owned by authorID.
func CanEditPost(authorID, viewerID string, viewerRole Role) bool {
	if viewerID == "" {
		return false
	}
	return viewerID == authorID || CanManageAllPosts(viewerRole)
}

// CanViewPost reports whether a viewer may read a post with the given status and author.
func CanViewPost(status PostStatus, authorID, viewerID string, viewerRole Role) bool {
	return status == PostStatusPublished || CanEditPost(authorID, viewerID, viewerRole)
}

// CanManageUsers reports whether the role can access user role administration.
func CanManageUsers(role Role) bool {
	return role == RoleAdmin || role == RoleOwner
}

// CanManageUserRole reports whether actorRole may edit a target user with targetRole.
func CanManageUserRole(actorRole, targetRole Role) bool {
	if actorRole == RoleOwner {
		return true
	}
	if actorRole != RoleAdmin {
		return false
	}
	switch targetRole {
	case RoleMember, RoleVolunteer, RoleWriter, RoleVIP:
		return true
	case RoleAdmin, RoleOwner:
		return false
	default:
		return false
	}
}

// CanAssignUserRole reports whether actorRole may assign nextRole to another user.
func CanAssignUserRole(actorRole, nextRole Role) bool {
	return CanManageUserRole(actorRole, nextRole)
}

// IsOwnerEmail reports whether email matches the configured owner email.
func IsOwnerEmail(email, configuredOwnerEmail string) bool {
	if configuredOwnerEmail == "" || email == "" {
		return false
	}
	return NormalizeEmail(email) == NormalizeEmail(configuredOwnerEmail)
}

// ResolveRoleForAuthenticatedUser promotes the configured owner email to RoleOwner.
func ResolveRoleForAuthenticatedUser(currentRole Role, email, configuredOwnerEmail string) Role {
	if IsOwnerEmail(email, configuredOwnerEmail) {
		return RoleOwner
	}
	return ResolveRole(string(currentRole))
}

// ResolveRoleForNewUser determines the initial role for newly registered accounts.
func ResolveRoleForNewUser(email, configuredOwnerEmail string) Role {
	if IsOwnerEmail(email, configuredOwnerEmail) {
		return RoleOwner
	}
	return RoleMember
}
