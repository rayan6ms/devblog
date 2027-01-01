import { apiFetchJson } from "@/api/client";
import type { Locale } from "@/lib/i18n-shared";
import type { PostCatalogResponse, PostListItem } from "@/lib/post-catalog";
import { FALLBACK_POST_IMAGE } from "@/lib/post-fallback";

function normalizePost(post: PostListItem): PostListItem {
	return {
		...post,
		image: post.image?.trim() || FALLBACK_POST_IMAGE,
		imageAlt: post.imageAlt?.trim() || post.title,
		locale: post.locale?.trim() || post.originalLocale?.trim() || "en",
		originalLocale: post.originalLocale?.trim() || post.locale?.trim() || "en",
		isTranslated: Boolean(post.isTranslated),
		author: post.author?.trim() || post.authorSlug?.trim() || "",
		authorSlug: post.authorSlug?.trim() || "",
		description: post.description?.trim() || "",
		mainTag: post.mainTag?.trim() || "",
		tags: Array.isArray(post.tags) ? post.tags : [],
		views: typeof post.views === "number" ? post.views : 0,
		bookmarks: typeof post.bookmarks === "number" ? post.bookmarks : 0,
		isBookmarked: Boolean(post.isBookmarked),
		hasStartedReading: Boolean(post.hasStartedReading),
		percentRead: typeof post.percentRead === "number" ? post.percentRead : 0,
	};
}

export async function getSearchSuggestions(
	query: string,
	locale?: Locale,
	signal?: AbortSignal,
): Promise<PostListItem[]> {
	const trimmed = query.trim();
	if (!trimmed) {
		return [];
	}

	const params = new URLSearchParams({ q: trimmed, limit: "5" });
	if (locale) {
		params.set("lang", locale);
	}

	const res = await apiFetchJson<PostCatalogResponse>(`/api/post?${params.toString()}`, {
		cache: "no-store",
		signal,
	});
	if (!res.ok || !res.data?.posts) {
		return [];
	}

	return res.data.posts.map(normalizePost);
}
