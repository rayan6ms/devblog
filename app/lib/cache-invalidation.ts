import "server-only";

import { revalidatePath, revalidateTag } from "next/cache";
import { LOCALES } from "@/lib/i18n-shared";

export const CACHE_TAGS = {
	posts: "posts",
	trending: "trending-views",
} as const;

export function postSlugCacheTag(slug: string) {
	return `post:${slug}`;
}

export function postCommentsCacheTag(postId: string) {
	return `comments:${postId}`;
}

export function revalidatePostCaches(slugs: Array<string | null | undefined> = []) {
	revalidateTag(CACHE_TAGS.posts, { expire: 0 });
	revalidateTag(CACHE_TAGS.trending, { expire: 0 });

	for (const rawSlug of slugs) {
		const slug = rawSlug?.trim();
		if (slug) {
			revalidateTag(postSlugCacheTag(slug), { expire: 0 });
		}
	}

	revalidatePath("/feed.xml");
	revalidatePath("/sitemap.xml");

	for (const locale of LOCALES) {
		revalidatePath(`/l/${locale}`);
		revalidatePath(`/l/${locale}/recent`);
		revalidatePath(`/l/${locale}/trending`);
		revalidatePath(`/l/${locale}/popular`);
		revalidatePath(`/l/${locale}/tag`);

		for (const rawSlug of slugs) {
			const slug = rawSlug?.trim();
			if (slug) {
				revalidatePath(`/l/${locale}/post/${slug}`);
			}
		}
	}
}

export function revalidateCommentCaches(
	postId: string,
	slug?: string | null,
) {
	revalidateTag(postCommentsCacheTag(postId), { expire: 0 });

	const trimmedSlug = slug?.trim();
	if (trimmedSlug) {
		for (const locale of LOCALES) {
			revalidatePath(`/l/${locale}/post/${trimmedSlug}`);
		}
	}
}
