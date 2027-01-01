import type { PostComment } from "@/lib/comments";
import { getIntlLocale, type Locale } from "@/lib/i18n-shared";
import type { PostPageAuthor } from "@/lib/post-shared";

export type PostTagBadge = {
	label: string;
	slug: string;
};

export type PostPageViewData = {
	id: string;
	title: string;
	slug: string;
	locale: Locale;
	originalLocale: Locale;
	isTranslated: boolean;
	thumbnail: string | null;
	thumbnailAlt: string;
	mainTag: string;
	mainTagSlug: string;
	tags: string[];
	tagItems: PostTagBadge[];
	description: string;
	views: number;
	bookmarks: number;
	edited: boolean;
	postedAt: string;
	lastEditedAt: string | null;
	updatedAt: string;
	status: "draft" | "pending_review" | "published";
	authorId: string;
	author: PostPageAuthor;
	authorInitials: string;
	readTimeMinutes: number;
	formattedDate: string;
	formattedEditedDate: string | null;
	showEditedDate: boolean;
};

export type RelatedPostItem = {
	id: string;
	slug: string;
	title: string;
	description: string;
	thumbnail: string | null;
	thumbnailAlt: string;
	mainTag: string;
	mainTagSlug: string;
};

export type PostCommentItem = PostComment & {
	formattedDate: string;
	fullFormattedDate: string;
	formattedAuthor: string;
	authorInitials: string;
};

export type RenderedPostPageBundle = {
	post: PostPageViewData;
	relatedPosts: RelatedPostItem[];
	comments: PostCommentItem[];
	renderedHtml: string;
};

const shortDateFormatters = new Map<string, Intl.DateTimeFormat>();
const fullDateFormatters = new Map<string, Intl.DateTimeFormat>();

function getShortDateFormatter(intlLocale: string) {
	let formatter = shortDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			day: "2-digit",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		});
		shortDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

function getFullDateFormatter(intlLocale: string) {
	let formatter = fullDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			weekday: "long",
			day: "2-digit",
			month: "long",
			year: "numeric",
			timeZone: "UTC",
		});
		fullDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

export function formatPostShortDate(isoDate: string, locale: Locale): string {
	return getShortDateFormatter(getIntlLocale(locale)).format(new Date(isoDate));
}

export function formatPostFullDate(isoDate: string, locale: Locale): string {
	const formatted = getFullDateFormatter(getIntlLocale(locale)).format(new Date(isoDate));
	return formatted ? formatted.charAt(0).toUpperCase() + formatted.slice(1) : formatted;
}

export function getNameInitials(name: string): string {
	return name
		.split(" ")
		.slice(0, 2)
		.map((part) => part.charAt(0).toUpperCase())
		.join("");
}

export function formatCommentAuthor(name: string): string {
	const truncated = name.length > 20 ? `${name.slice(0, 20)}...` : name;
	return truncated.toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export function toPostCommentItem(comment: PostComment, locale: Locale): PostCommentItem {
	return {
		...comment,
		formattedDate: formatPostShortDate(comment.postedAt, locale),
		fullFormattedDate: formatPostFullDate(comment.postedAt, locale),
		formattedAuthor: formatCommentAuthor(comment.author.name),
		authorInitials: getNameInitials(comment.author.name),
	};
}

export function getPostHeroPreloadImage(thumbnail?: string | null): string | null {
	const value = thumbnail?.trim();
	if (!value || value.startsWith("data:")) {
		return null;
	}
	return value;
}
