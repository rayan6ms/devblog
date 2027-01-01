import { getIntlLocale, type Locale } from "@/lib/i18n-shared";
import { FALLBACK_POST_IMAGE } from "@/lib/post-fallback";
import type { SocialLinks } from "@/lib/social-links";

export type UserRole = "member" | "volunteer" | "writer" | "vip" | "admin" | "owner";

export type ProfileAvatarMode = "provider" | "generated" | "custom";

export type ProfilePost = {
	id: string;
	title: string;
	slug: string;
	thumbnail?: string | null;
	thumbnailAlt?: string | null;
	mainTag: string;
	tags?: string[] | null;
	description?: string | null;
	authorName?: string | null;
	authorSlug?: string | null;
};

export type ProfileComment = {
	id: string;
	content: string;
	postTitle: string;
	postSlug: string;
	postedAt: string;
	edited: boolean;
	editedAt?: string | null;
};

export type ConnectedAccount = {
	provider: string;
	type: string;
};

export type ProfileStats = {
	bookmarks: number;
	views: number;
	comments: number;
};

export type ProfileUser = {
	id: string;
	name: string;
	email?: string | null;
	username: string;
	slug: string;
	role: UserRole;
	description: string;
	profilePicture: string;
	providerPicture?: string | null;
	generatedProfilePicture?: string;
	avatarMode: ProfileAvatarMode;
	hasPassword: boolean;
	socialLinks: SocialLinks;
	connectedAccounts?: ConnectedAccount[] | null;
	stats: ProfileStats;
	bookmarks?: ProfilePost[] | null;
	viewedPosts?: ProfilePost[] | null;
	draftPosts?: ProfilePost[] | null;
	comments?: ProfileComment[] | null;
	isCurrentUser: boolean;
};

export type ProfilePostView = {
	id: string;
	title: string;
	slug: string;
	thumbnail: string;
	thumbnailAlt: string;
	mainTag: string;
	mainTagSlug: string;
	tags: string[];
	description: string | null;
	authorName: string | null;
	authorHref: string | null;
};

export type ProfileCommentView = {
	id: string;
	content: string;
	postTitle: string;
	postSlug: string;
	postedAt: string;
	edited: boolean;
	editedAt: string | null;
	formattedDate: string;
};

export type ProfileUserView = {
	id: string;
	name: string;
	email: string | null;
	username: string;
	slug: string;
	role: UserRole;
	description: string;
	profilePicture: string;
	providerPicture: string | null;
	avatarMode: ProfileAvatarMode;
	hasPassword: boolean;
	socialLinks: SocialLinks;
	connectedAccounts: ConnectedAccount[];
	stats: ProfileStats;
	bookmarks: ProfilePostView[];
	viewedPosts: ProfilePostView[];
	draftPosts: ProfilePostView[];
	comments: ProfileCommentView[];
	isCurrentUser: boolean;
};

export type ProfileUpdatePayload = {
	name: string;
	handle: string;
	description: string;
	avatarMode: ProfileAvatarMode;
	profilePicture: string;
	socialLinks: SocialLinks;
	password: {
		currentPassword: string;
		newPassword: string;
		confirmPassword: string;
	};
};

const activityDateFormatters = new Map<string, Intl.DateTimeFormat>();

function getActivityDateFormatter(intlLocale: string) {
	let formatter = activityDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			month: "short",
			day: "numeric",
			year: "numeric",
			timeZone: "UTC",
		});
		activityDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

export function formatProfileActivityDate(isoDate: string, locale: Locale): string {
	return getActivityDateFormatter(getIntlLocale(locale)).format(new Date(isoDate));
}

export function slugifyProfileClientValue(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

function toProfilePostView(
	item: ProfilePost,
	resolveSlug: (value: string) => string,
): ProfilePostView {
	const authorName = item.authorName?.trim() || null;
	const authorSlug = item.authorSlug?.trim() || (authorName ? resolveSlug(authorName) : "");
	return {
		id: item.id,
		title: item.title,
		slug: item.slug,
		thumbnail: item.thumbnail?.trim() || FALLBACK_POST_IMAGE,
		thumbnailAlt: item.thumbnailAlt?.trim() || item.title,
		mainTag: item.mainTag,
		mainTagSlug: resolveSlug(item.mainTag),
		tags: Array.isArray(item.tags) ? item.tags.slice(0, 3) : [],
		description: item.description ?? null,
		authorName,
		authorHref: authorName && authorSlug ? `/profile/${authorSlug}` : null,
	};
}

export function toProfileUserView(
	raw: ProfileUser,
	locale: Locale,
	options?: {
		resolveSlug?: (value: string) => string;
		existingTagSlugs?: ReadonlyMap<string, string>;
	},
): ProfileUserView {
	const cache = new Map<string, string>(options?.existingTagSlugs);
	const baseSlugify = options?.resolveSlug ?? slugifyProfileClientValue;
	const resolveSlug = (value: string) => {
		const cached = cache.get(value);
		if (cached !== undefined) {
			return cached;
		}
		const slug = baseSlugify(value);
		cache.set(value, slug);
		return slug;
	};

	const mapPosts = (items?: ProfilePost[] | null): ProfilePostView[] =>
		Array.isArray(items) ? items.map((item) => toProfilePostView(item, resolveSlug)) : [];

	const comments: ProfileCommentView[] = Array.isArray(raw.comments)
		? raw.comments.map((comment) => {
				const editedAt = comment.editedAt ?? null;
				const activityIso = comment.edited ? editedAt || comment.postedAt : comment.postedAt;
				return {
					id: comment.id,
					content: comment.content,
					postTitle: comment.postTitle,
					postSlug: comment.postSlug,
					postedAt: comment.postedAt,
					edited: comment.edited,
					editedAt,
					formattedDate: formatProfileActivityDate(activityIso, locale),
				};
			})
		: [];

	return {
		id: raw.id,
		name: raw.name,
		email: raw.isCurrentUser ? (raw.email ?? null) : null,
		username: raw.username,
		slug: raw.slug,
		role: raw.role,
		description: raw.description,
		profilePicture: raw.profilePicture,
		providerPicture: raw.isCurrentUser ? (raw.providerPicture ?? null) : null,
		avatarMode: raw.avatarMode,
		hasPassword: raw.hasPassword,
		socialLinks: raw.socialLinks,
		connectedAccounts:
			raw.isCurrentUser && Array.isArray(raw.connectedAccounts) ? raw.connectedAccounts : [],
		stats: raw.stats,
		bookmarks: mapPosts(raw.bookmarks),
		viewedPosts: mapPosts(raw.viewedPosts),
		draftPosts: raw.isCurrentUser ? mapPosts(raw.draftPosts) : [],
		comments,
		isCurrentUser: raw.isCurrentUser,
	};
}

function isPreloadableImageUrl(value?: string | null): value is string {
	const trimmed = value?.trim();
	return Boolean(trimmed && !trimmed.startsWith("data:"));
}

export function getProfilePreloadImages(user: ProfileUserView | null | undefined): string[] {
	if (!user) {
		return [];
	}

	const preloads: string[] = [];
	const pushUnique = (href?: string | null) => {
		if (!isPreloadableImageUrl(href)) {
			return;
		}
		const trimmed = href.trim();
		if (!preloads.includes(trimmed)) {
			preloads.push(trimmed);
		}
	};

	pushUnique(user.profilePicture);

	const primaryThumbnail = user.bookmarks[0]?.thumbnail ?? user.viewedPosts[0]?.thumbnail;
	pushUnique(primaryThumbnail);

	return preloads;
}
