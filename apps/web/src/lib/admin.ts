import type { UserRole } from "@/profile/types";

const USER_MANAGEMENT_ROLES = new Set<UserRole>(["admin", "owner"]);
const ALL_USER_ROLES: UserRole[] = [
	"member",
	"volunteer",
	"writer",
	"vip",
	"admin",
	"owner",
];

function resolveUserRole(role?: UserRole | string | null): UserRole {
	const normalized = (role || "member").toString().toLowerCase();
	return ALL_USER_ROLES.includes(normalized as UserRole)
		? (normalized as UserRole)
		: "member";
}

export function canManageUsers(role?: UserRole | string | null) {
	return USER_MANAGEMENT_ROLES.has(resolveUserRole(role));
}
