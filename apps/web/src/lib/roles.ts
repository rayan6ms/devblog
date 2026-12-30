import type { Locale } from "@/lib/i18n-shared";
import type { UserRole } from "@/profile/types";

type RoleLabelMap = Record<UserRole, string>;

const defaultRoleLabels: RoleLabelMap = {
	member: "Member",
	volunteer: "Volunteer",
	writer: "Writer",
	vip: "VIP",
	admin: "Admin",
	owner: "Owner",
};

const roleLabelsByLocale: Record<Locale, RoleLabelMap> = {
	en: defaultRoleLabels,
	"pt-BR": {
		member: "Membro",
		volunteer: "Voluntário",
		writer: "Autor",
		vip: "VIP",
		admin: "Admin",
		owner: "Dono",
	},
	es: {
		member: "Miembro",
		volunteer: "Voluntario",
		writer: "Autor",
		vip: "VIP",
		admin: "Admin",
		owner: "Propietario",
	},
	de: {
		member: "Mitglied",
		volunteer: "Helfer",
		writer: "Autor",
		vip: "VIP",
		admin: "Admin",
		owner: "Inhaber",
	},
	fr: {
		member: "Membre",
		volunteer: "Bénévole",
		writer: "Auteur",
		vip: "VIP",
		admin: "Admin",
		owner: "Propriétaire",
	},
	ru: {
		member: "Участник",
		volunteer: "Волонтёр",
		writer: "Автор",
		vip: "VIP",
		admin: "Админ",
		owner: "Владелец",
	},
	ja: {
		member: "メンバー",
		volunteer: "ボランティア",
		writer: "ライター",
		vip: "VIP",
		admin: "管理者",
		owner: "オーナー",
	},
};

export function getLocalizedRoleLabel(role: string, locale: Locale): string {
	const normalized = (role || "member").toLowerCase() as UserRole;
	const labels = roleLabelsByLocale[locale] ?? defaultRoleLabels;
	return labels[normalized] || role;
}
