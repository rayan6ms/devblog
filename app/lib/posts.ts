import "server-only";

import type { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import prisma from "@/database/prisma";
import { CACHE_TAGS, postSlugCacheTag } from "@/lib/cache-invalidation";
import { DEFAULT_LOCALE, type Locale, resolveLocale } from "@/lib/i18n-shared";
import {
	FALLBACK_POST_IMAGE,
	getPostSlug,
	type PostCatalogResponse,
	type PostListItem,
	type PostTagCatalogResponse,
	type PostTagOption,
} from "@/lib/post-catalog";
import {
	buildPostDescription,
	type PostPageData,
	slugifyPostValue,
} from "@/lib/post-shared";
import {
	clampReadingProgress,
	shouldPersistReadingProgress,
} from "@/lib/reading-progress";
import { emptySocialLinks, normalizeSocialLinks } from "@/lib/social-links";

const POST_CACHE_REVALIDATE_SECONDS = 300;
const TRENDING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export type PostWithAuthor = Prisma.PostGetPayload<{
	include: { author: true };
}>;

export type PostWithAuthorAndTranslations = Prisma.PostGetPayload<{
	include: { author: true; translations: true };
}>;

const postListAuthorSelect = {
	id: true,
	name: true,
	username: true,
	slug: true,
} satisfies Prisma.UserSelect;

const postPageAuthorSelect = {
	id: true,
	name: true,
	username: true,
	slug: true,
	image: true,
	profilePic: true,
	socialLinks: true,
} satisfies Prisma.UserSelect;

type PostListAuthor = Prisma.UserGetPayload<{
	select: typeof postListAuthorSelect;
}>;

type PostListRecord = {
	id: string;
	slug: string;
	locale: string;
	title: string;
	description: string | null;
	thumbnail: string | null;
	thumbnailAlt: string | null;
	mainTag: string;
	tags: string[];
	views: number;
	bookmarks: number;
	postedAt: Date;
	lastEditedAt: Date | null;
	updatedAt: Date;
	authorId: string;
	author: PostListAuthor;
	translations?: Array<{
		locale: string;
		title: string;
		description: string | null;
		thumbnailAlt: string | null;
	}>;
};

type PostPageRecord = {
	id: string;
	locale: string;
	title: string;
	slug: string;
	content: string;
	thumbnail: string | null;
	thumbnailAlt: string | null;
	mainTag: string;
	tags: string[];
	description: string | null;
	views: number;
	bookmarks: number;
	edited: boolean;
	postedAt: Date;
	lastEditedAt: Date | null;
	updatedAt: Date;
	status: PostPageData["status"];
	authorId: string;
	author: Prisma.UserGetPayload<{ select: typeof postPageAuthorSelect }>;
	translations?: Array<{
		locale: string;
		title: string;
		content: string;
		description: string | null;
		thumbnailAlt: string | null;
	}>;
};

export type CachedPublishedPostPage = {
	post: PostPageData;
	updatedAt: string;
};

export type RelatedPostSummary = {
	id: string;
	slug: string;
	title: string;
	description: string;
	thumbnail: string | null;
	thumbnailAlt: string;
	mainTag: string;
};

type RecommendationSignals = {
	authorWeights: Map<string, number>;
	tagWeights: Map<string, number>;
	excludedIds: Set<string>;
	hasSignals: boolean;
};

function normalizePostLocale(locale?: string | null): Locale {
	return resolveLocale(locale) || DEFAULT_LOCALE;
}

function resolveAuthorName(author: {
	id: string;
	name: string | null;
	username: string | null;
	slug: string | null;
}) {
	return (
		author.name?.trim() ||
		author.username?.trim() ||
		author.slug?.trim() ||
		author.id
	);
}

function getLocalizedPostSnapshot(
	post: PostPageRecord | PostWithAuthor | PostWithAuthorAndTranslations,
	locale?: Locale | null,
) {
	const originalLocale = normalizePostLocale(post.locale);
	const translations =
		"translations" in post && Array.isArray(post.translations)
			? post.translations
			: [];
	const translation =
		locale && locale !== originalLocale
			? translations.find(
					(entry) => normalizePostLocale(entry.locale) === locale,
				)
			: null;
	const content = translation?.content?.trim() || post.content;
	const title = translation?.title?.trim() || post.title;

	return {
		title,
		content,
		description: translation
			? buildPostDescription(content, translation.description)
			: buildPostDescription(post.content, post.description),
		thumbnailAlt:
			translation?.thumbnailAlt?.trim() || post.thumbnailAlt?.trim() || title,
		locale: translation
			? normalizePostLocale(translation.locale)
			: originalLocale,
		originalLocale,
		isTranslated: Boolean(translation),
	};
}

function getLocalizedListSnapshot(
	post: PostListRecord,
	locale?: Locale | null,
) {
	const originalLocale = normalizePostLocale(post.locale);
	const translations = post.translations ?? [];
	const translation =
		locale && locale !== originalLocale
			? translations.find(
					(entry) => normalizePostLocale(entry.locale) === locale,
				)
			: null;
	const title = translation?.title?.trim() || post.title;
	const description =
		translation?.description?.trim() || post.description?.trim() || "";

	return {
		title,
		description,
		thumbnailAlt:
			translation?.thumbnailAlt?.trim() || post.thumbnailAlt?.trim() || title,
		locale: translation
			? normalizePostLocale(translation.locale)
			: originalLocale,
		originalLocale,
		isTranslated: Boolean(translation),
	};
}

export async function ensureUniquePostSlug(
	value: string,
	excludeId?: string,
): Promise<string> {
	const base = slugifyPostValue(value) || "post";
	let candidate = base;
	let suffix = 2;

	for (;;) {
		const existing = await prisma.post.findFirst({
			where: {
				slug: candidate,
				...(excludeId ? { id: { not: excludeId } } : {}),
			},
			select: { id: true },
		});

		if (!existing) {
			return candidate;
		}

		candidate = `${base}-${suffix}`;
		suffix += 1;
	}
}

export function mapPostForPage(
	post: PostPageRecord | PostWithAuthor | PostWithAuthorAndTranslations,
	locale?: Locale | null,
): PostPageData {
	const authorName = resolveAuthorName(post.author);
	const localized = getLocalizedPostSnapshot(post, locale);

	return {
		id: post.id,
		title: localized.title,
		slug: post.slug,
		content: localized.content,
		locale: localized.locale,
		originalLocale: localized.originalLocale,
		isTranslated: localized.isTranslated,
		thumbnail: post.thumbnail,
		thumbnailAlt: localized.thumbnailAlt,
		mainTag: post.mainTag,
		tags: post.tags,
		description: localized.description,
		views: post.views,
		bookmarks: post.bookmarks,
		edited: post.edited,
		postedAt: post.postedAt.toISOString(),
		lastEditedAt: post.lastEditedAt?.toISOString() || null,
		status: post.status,
		authorId: post.authorId,
		author: {
			id: post.author.id,
			name: authorName,
			slug: post.author.slug || post.author.id,
			profilePicture: post.author.profilePic || post.author.image || "",
			socialLinks: normalizeSocialLinks(post.author.socialLinks),
		},
	};
}

function mapSlimRecordForList(
	post: PostListRecord,
	locale?: Locale | null,
): PostListItem {
	const localized = getLocalizedListSnapshot(post, locale);

	return {
		id: post.id,
		slug: post.slug,
		image: post.thumbnail?.trim() || FALLBACK_POST_IMAGE,
		imageAlt: localized.thumbnailAlt,
		locale: localized.locale,
		originalLocale: localized.originalLocale,
		isTranslated: localized.isTranslated,
		mainTag: post.mainTag,
		tags: post.tags,
		title: localized.title,
		author: resolveAuthorName(post.author),
		authorSlug: post.author.slug?.trim() || "",
		date: post.postedAt.toISOString(),
		updatedAt: (post.lastEditedAt ?? post.updatedAt).toISOString(),
		views: post.views,
		bookmarks: post.bookmarks,
		isBookmarked: false,
		hasStartedReading: false,
		percentRead: 0,
		description: localized.description,
	};
}

export async function getPostEditorMainTags() {
	const rows = await prisma.post.findMany({
		select: { mainTag: true },
		distinct: ["mainTag"],
		orderBy: { mainTag: "asc" },
	});

	return rows.map((row) => row.mainTag.trim()).filter(Boolean);
}

export async function getPostBySlugWithAuthor(slug: string) {
	return prisma.post.findUnique({
		where: { slug },
		include: { author: true },
	});
}

export async function getPostBySlugWithTranslations(slug: string) {
	return prisma.post.findUnique({
		where: { slug },
		include: {
			author: true,
			translations: {
				orderBy: { locale: "asc" },
			},
		},
	});
}

export const getLocalizedPostBySlugWithAuthor = cache(
	async (slug: string, locale?: Locale | null) => {
		return prisma.post.findUnique({
			where: { slug },
			select: {
				id: true,
				locale: true,
				title: true,
				slug: true,
				content: true,
				thumbnail: true,
				thumbnailAlt: true,
				mainTag: true,
				tags: true,
				description: true,
				views: true,
				bookmarks: true,
				edited: true,
				postedAt: true,
				lastEditedAt: true,
				updatedAt: true,
				status: true,
				authorId: true,
				author: {
					select: postPageAuthorSelect,
				},
				translations: locale
					? {
							where: { locale },
							take: 1,
							select: {
								locale: true,
								title: true,
								content: true,
								description: true,
								thumbnailAlt: true,
							},
						}
					: false,
			},
		});
	},
);

export const getCachedPublishedPostBySlug = cache(
	async (
		slug: string,
		locale: Locale,
	): Promise<CachedPublishedPostPage | null> => {
		const cachedQuery = unstable_cache(
			async (): Promise<CachedPublishedPostPage | null> => {
				const record = await prisma.post.findFirst({
					where: {
						slug,
						status: "published",
					},
					select: {
						id: true,
						locale: true,
						title: true,
						slug: true,
						content: true,
						thumbnail: true,
						thumbnailAlt: true,
						mainTag: true,
						tags: true,
						description: true,
						views: true,
						bookmarks: true,
						edited: true,
						postedAt: true,
						lastEditedAt: true,
						updatedAt: true,
						status: true,
						authorId: true,
						author: {
							select: postPageAuthorSelect,
						},
						translations: {
							where: { locale },
							take: 1,
							select: {
								locale: true,
								title: true,
								content: true,
								description: true,
								thumbnailAlt: true,
							},
						},
					},
				});

				if (!record) {
					return null;
				}

				return {
					post: mapPostForPage(record, locale),
					updatedAt: record.updatedAt.toISOString(),
				};
			},
			["published-post-by-slug", slug, locale],
			{
				revalidate: POST_CACHE_REVALIDATE_SECONDS,
				tags: [CACHE_TAGS.posts, postSlugCacheTag(slug)],
			},
		);

		return cachedQuery();
	},
);

const getCachedPublishedPostSlugsInner = unstable_cache(
	async (): Promise<string[]> => {
		const rows = await prisma.post.findMany({
			where: { status: "published" },
			select: { slug: true },
			orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
		});

		return rows.map((row) => row.slug);
	},
	["published-post-slugs"],
	{
		revalidate: POST_CACHE_REVALIDATE_SECONDS,
		tags: [CACHE_TAGS.posts],
	},
);

export const getPublishedPostSlugs = cache(async (): Promise<string[]> => {
	return getCachedPublishedPostSlugsInner();
});

export const getRelatedPostsSummary = cache(
	async (
		post: Pick<PostPageData, "id" | "mainTag" | "tags">,
		locale: Locale,
		limit = 3,
	): Promise<RelatedPostSummary[]> => {
		const normalizedTags = [...post.tags].sort();
		const cachedQuery = unstable_cache(
			async (): Promise<RelatedPostSummary[]> => {
				const related = await prisma.post.findMany({
					where: {
						id: { not: post.id },
						status: "published",
						OR: [{ mainTag: post.mainTag }, { tags: { hasSome: post.tags } }],
					},
					select: {
						id: true,
						slug: true,
						locale: true,
						title: true,
						description: true,
						thumbnail: true,
						thumbnailAlt: true,
						mainTag: true,
						tags: true,
						views: true,
						bookmarks: true,
						postedAt: true,
						lastEditedAt: true,
						updatedAt: true,
						authorId: true,
						author: { select: postListAuthorSelect },
						translations: {
							where: { locale },
							take: 1,
							select: {
								locale: true,
								title: true,
								description: true,
								thumbnailAlt: true,
							},
						},
					},
					orderBy: [{ views: "desc" }, { postedAt: "desc" }],
					take: limit,
				});

				return related.map((entry) => {
					const localized = getLocalizedListSnapshot(entry, locale);
					return {
						id: entry.id,
						slug: entry.slug,
						title: localized.title,
						description: localized.description,
						thumbnail: entry.thumbnail,
						thumbnailAlt: localized.thumbnailAlt,
						mainTag: entry.mainTag,
					};
				});
			},
			[
				"related-posts-summary",
				post.id,
				post.mainTag,
				normalizedTags.join(","),
				locale,
				String(limit),
			],
			{
				revalidate: POST_CACHE_REVALIDATE_SECONDS,
				tags: [CACHE_TAGS.posts],
			},
		);

		return cachedQuery();
	},
);

export function emptyAuthorSocialLinks() {
	return emptySocialLinks();
}

async function hydratePostUserState(
	posts: PostListItem[],
	userId?: string | null,
) {
	if (posts.length === 0) {
		return posts;
	}

	if (!userId) {
		return posts;
	}

	const postIds = posts.map((post) => post.id);
	const [progressRows, bookmarkRows] = await Promise.all([
		prisma.progress.findMany({
			where: {
				userId,
				postId: {
					in: postIds,
				},
			},
			select: {
				postId: true,
				percentageRead: true,
			},
		}),
		prisma.userBookmark.findMany({
			where: {
				userId,
				postId: {
					in: postIds,
				},
			},
			select: {
				postId: true,
			},
		}),
	]);
	const progressByPostId = new Map(
		progressRows
			.filter((row) => shouldPersistReadingProgress(row.percentageRead))
			.map((row) => [row.postId, clampReadingProgress(row.percentageRead)]),
	);
	const bookmarkedPostIds = new Set(bookmarkRows.map((row) => row.postId));

	return posts.map((post) => {
		const percentRead = progressByPostId.get(post.id);
		return {
			...post,
			isBookmarked: bookmarkedPostIds.has(post.id),
			hasStartedReading: typeof percentRead === "number",
			percentRead: typeof percentRead === "number" ? percentRead : 0,
		};
	});
}

type PublishedPostSummaryWithAuthorId = PostListItem & {
	authorId: string;
};

const getCachedPublishedPostSummariesInner = unstable_cache(
	async (localeKey: string): Promise<PublishedPostSummaryWithAuthorId[]> => {
		const locale = resolveLocale(localeKey);
		const posts = await prisma.post.findMany({
			where: { status: "published" },
			select: {
				id: true,
				slug: true,
				locale: true,
				title: true,
				description: true,
				thumbnail: true,
				thumbnailAlt: true,
				mainTag: true,
				tags: true,
				views: true,
				bookmarks: true,
				postedAt: true,
				lastEditedAt: true,
				updatedAt: true,
				authorId: true,
				author: {
					select: postListAuthorSelect,
				},
				translations: locale
					? {
							where: { locale },
							take: 1,
							select: {
								locale: true,
								title: true,
								description: true,
								thumbnailAlt: true,
							},
						}
					: false,
			},
			orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
		});

		return posts.map((post) => ({
			...mapSlimRecordForList(post, locale),
			authorId: post.authorId,
		}));
	},
	["published-post-summaries"],
	{
		revalidate: POST_CACHE_REVALIDATE_SECONDS,
		tags: [CACHE_TAGS.posts],
	},
);

const getPublishedPostSummariesWithAuthorId = cache(
	async (
		locale?: Locale | null,
	): Promise<PublishedPostSummaryWithAuthorId[]> => {
		return getCachedPublishedPostSummariesInner(locale ?? DEFAULT_LOCALE);
	},
);

export const getPublishedPostList = cache(
	async (locale?: Locale | null): Promise<PostListItem[]> => {
		const posts = await getPublishedPostSummariesWithAuthorId(locale);
		return posts.map(({ authorId: _authorId, ...item }) => item);
	},
);

export const getPublishedPostsForFeed = cache(
	async (): Promise<PostPageData[]> => {
		const posts = await prisma.post.findMany({
			where: { status: "published" },
			select: {
				id: true,
				locale: true,
				title: true,
				slug: true,
				content: true,
				thumbnail: true,
				thumbnailAlt: true,
				mainTag: true,
				tags: true,
				description: true,
				views: true,
				bookmarks: true,
				edited: true,
				postedAt: true,
				lastEditedAt: true,
				updatedAt: true,
				status: true,
				authorId: true,
				author: {
					select: postPageAuthorSelect,
				},
			},
			orderBy: [{ postedAt: "desc" }, { createdAt: "desc" }],
		});

		return posts.map((post) =>
			mapPostForPage(post, normalizePostLocale(post.locale)),
		);
	},
);

const getCachedRecentViewCountsInner = unstable_cache(
	async (): Promise<Array<[string, number]>> => {
		const recentWindowStart = Date.now() - TRENDING_WINDOW_MS;
		const recentViews = await prisma.userView.groupBy({
			by: ["postId"],
			where: {
				createdAt: {
					gte: new Date(recentWindowStart),
				},
			},
			_count: {
				postId: true,
			},
		});

		return recentViews.map((view) => [view.postId, view._count.postId]);
	},
	["trending-view-counts"],
	{
		revalidate: POST_CACHE_REVALIDATE_SECONDS,
		tags: [CACHE_TAGS.posts, CACHE_TAGS.trending],
	},
);

const getRecentViewCountMap = cache(async () => {
	const entries = await getCachedRecentViewCountsInner();
	return new Map<string, number>(entries);
});

function sortRecentPosts(posts: PostListItem[]) {
	return [...posts].sort((a, b) => {
		const aActivityDate = a.updatedAt || a.date;
		const bActivityDate = b.updatedAt || b.date;

		return (
			bActivityDate.localeCompare(aActivityDate) ||
			b.date.localeCompare(a.date)
		);
	});
}

function sortPopularPosts(posts: PostListItem[], limit?: number) {
	const sorted = [...posts].sort(
		(a, b) =>
			b.views - a.views ||
			b.bookmarks - a.bookmarks ||
			b.date.localeCompare(a.date),
	);

	return limit ? sorted.slice(0, limit) : sorted;
}

function sortTrendingPostsWithCounts(
	posts: PostListItem[],
	recentViewCountByPostId: Map<string, number>,
	limit?: number,
) {
	if (posts.length === 0) {
		return posts;
	}

	const hasRelevantViews = posts.some(
		(post) => (recentViewCountByPostId.get(post.id) ?? 0) > 0,
	);

	if (!hasRelevantViews) {
		return sortPopularPosts(posts, limit);
	}

	const sorted = [...posts].sort(
		(a, b) =>
			(recentViewCountByPostId.get(b.id) ?? 0) -
				(recentViewCountByPostId.get(a.id) ?? 0) ||
			b.views - a.views ||
			b.bookmarks - a.bookmarks ||
			b.date.localeCompare(a.date),
	);

	return limit ? sorted.slice(0, limit) : sorted;
}

async function sortTrendingPosts(posts: PostListItem[], limit?: number) {
	if (posts.length === 0) {
		return posts;
	}

	const recentViewCountByPostId = await getRecentViewCountMap();
	return sortTrendingPostsWithCounts(posts, recentViewCountByPostId, limit);
}

function sortFallbackRecommendedPosts(posts: PostListItem[], limit?: number) {
	const blended = mergeUniquePostLists(
		[sortPopularPosts(posts, Math.max(limit ?? 10, 10)), sortRecentPosts(posts)],
		limit,
	);

	return limit ? blended.slice(0, limit) : blended;
}

function mergeUniquePostLists(lists: PostListItem[][], limit?: number) {
	const seen = new Set<string>();
	const merged: PostListItem[] = [];

	for (const list of lists) {
		for (const post of list) {
			if (seen.has(post.id)) {
				continue;
			}

			seen.add(post.id);
			merged.push(post);

			if (typeof limit === "number" && merged.length >= limit) {
				return merged;
			}
		}
	}

	return merged;
}

function matchesQuery(post: PostListItem, query: string) {
	const normalizedQuery = query.toLowerCase();

	return (
		post.title.toLowerCase().includes(normalizedQuery) ||
		post.author.toLowerCase().includes(normalizedQuery) ||
		post.mainTag.toLowerCase().includes(normalizedQuery) ||
		post.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery)) ||
		post.description.toLowerCase().includes(normalizedQuery)
	);
}

function matchesTagSlugs(post: PostListItem, tagSlugs: string[]) {
	if (tagSlugs.length === 0) {
		return true;
	}

	const normalizedMainTag = getPostSlug(post.mainTag);
	const normalizedTags = post.tags.map((tag) => getPostSlug(tag));

	return tagSlugs.some(
		(tagSlug) =>
			tagSlug === normalizedMainTag || normalizedTags.includes(tagSlug),
	);
}

function paginatePosts(posts: PostListItem[], page?: number, limit?: number) {
	if (!limit) {
		return posts;
	}

	const safePage = Math.max(1, page ?? 1);
	const start = (safePage - 1) * limit;
	return posts.slice(start, start + limit);
}

function buildTagOptions(
	tags: string[],
	counts: Map<string, number>,
): PostTagOption[] {
	const uniqueBySlug = new Map<string, PostTagOption>();

	for (const rawTag of tags) {
		const name = rawTag.trim();
		if (!name) {
			continue;
		}

		const slug = getPostSlug(name);
		const existing = uniqueBySlug.get(slug);
		const nextOption = {
			name,
			slug,
			count: counts.get(slug) ?? 0,
		};

		if (
			!existing ||
			nextOption.count > existing.count ||
			nextOption.name.localeCompare(existing.name) < 0
		) {
			uniqueBySlug.set(slug, nextOption);
		}
	}

	return Array.from(uniqueBySlug.values()).sort(
		(a, b) => b.count - a.count || a.name.localeCompare(b.name),
	);
}

export async function getHomePageCatalogs(locale: Locale) {
	const [posts, recentViewCounts] = await Promise.all([
		getPublishedPostList(locale),
		getRecentViewCountMap(),
	]);

	const recent = sortRecentPosts(posts).slice(0, 3);
	const excludedIds = new Set(recent.map((post) => post.id));
	const trending = sortTrendingPostsWithCounts(posts, recentViewCounts, 6);
	const popular = sortPopularPosts(posts, 3);
	const recommended = sortFallbackRecommendedPosts(
		posts.filter((post) => !excludedIds.has(post.id)),
		5,
	);

	return {
		popular,
		recent,
		recommended,
		trending,
	};
}

export async function getPostCatalog(options?: {
	page?: number;
	limit?: number;
	query?: string;
	tagSlugs?: string[];
	sort?: "recent" | "trending" | "popular";
	userId?: string | null;
	locale?: Locale | null;
}): Promise<PostCatalogResponse> {
	const [posts, recentViewCounts] = await Promise.all([
		getPublishedPostList(options?.locale),
		options?.sort === "trending"
			? getRecentViewCountMap()
			: Promise.resolve(null),
	]);
	const query = options?.query?.trim();
	const tagSlugs = options?.tagSlugs ?? [];

	let filtered = posts;

	if (query) {
		filtered = filtered.filter((post) => matchesQuery(post, query));
	}
	if (tagSlugs.length > 0) {
		filtered = filtered.filter((post) => matchesTagSlugs(post, tagSlugs));
	}

	const sorted =
		options?.sort === "trending"
			? sortTrendingPostsWithCounts(
					filtered,
					recentViewCounts ?? new Map<string, number>(),
				)
			: options?.sort === "popular"
				? sortPopularPosts(filtered)
				: sortRecentPosts(filtered);
	const hydrated = await hydratePostUserState(
		paginatePosts(sorted, options?.page, options?.limit),
		options?.userId,
	);

	return {
		posts: hydrated,
		total: sorted.length,
	};
}

function addWeight(map: Map<string, number>, key: string, amount: number) {
	map.set(key, (map.get(key) ?? 0) + amount);
}

async function getRecommendationSignals(
	userId: string,
): Promise<RecommendationSignals> {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		select: {
			bookmarks: {
				select: {
					post: {
						select: {
							id: true,
							authorId: true,
							mainTag: true,
							tags: true,
						},
					},
				},
			},
			views: {
				select: {
					post: {
						select: {
							id: true,
							authorId: true,
							mainTag: true,
							tags: true,
						},
					},
				},
			},
			feedback: {
				select: {
					score: true,
					post: {
						select: {
							id: true,
							authorId: true,
							mainTag: true,
							tags: true,
						},
					},
				},
			},
		},
	});

	if (!user) {
		return {
			authorWeights: new Map(),
			tagWeights: new Map(),
			excludedIds: new Set(),
			hasSignals: false,
		};
	}

	const authorWeights = new Map<string, number>();
	const tagWeights = new Map<string, number>();
	const excludedIds = new Set<string>();
	let hasSignals = false;

	for (const bookmark of user.bookmarks) {
		excludedIds.add(bookmark.post.id);
		hasSignals = true;
		addWeight(authorWeights, bookmark.post.authorId, 5);
		addWeight(tagWeights, bookmark.post.mainTag, 4);
		for (const tag of bookmark.post.tags) {
			addWeight(tagWeights, tag, 3);
		}
	}

	for (const feedback of user.feedback) {
		if (feedback.score < 0) {
			excludedIds.add(feedback.post.id);
			continue;
		}

		excludedIds.add(feedback.post.id);
		hasSignals = true;
		const weight = Math.max(2, feedback.score + 1);
		addWeight(authorWeights, feedback.post.authorId, weight * 2);
		addWeight(tagWeights, feedback.post.mainTag, weight * 2);
		for (const tag of feedback.post.tags) {
			addWeight(tagWeights, tag, weight);
		}
	}

	for (const view of user.views) {
		excludedIds.add(view.post.id);
		hasSignals = true;
		addWeight(authorWeights, view.post.authorId, 1);
		addWeight(tagWeights, view.post.mainTag, 1);
		for (const tag of view.post.tags) {
			addWeight(tagWeights, tag, 0.5);
		}
	}

	return {
		authorWeights,
		tagWeights,
		excludedIds,
		hasSignals,
	};
}

function scoreRecommendedPost(
	post: PublishedPostSummaryWithAuthorId,
	signals: RecommendationSignals,
) {
	const postedTime = Date.parse(post.date);
	const ageInDays = Math.max(
		0,
		(Date.now() - (Number.isNaN(postedTime) ? Date.now() : postedTime)) /
			(1000 * 60 * 60 * 24),
	);
	const recencyScore = Math.max(0, 6 - ageInDays / 10);
	const popularityScore = post.views * 0.02 + post.bookmarks * 0.35;
	const authorScore = signals.authorWeights.get(post.authorId) ?? 0;
	const tagScore =
		(signals.tagWeights.get(post.mainTag) ?? 0) +
		post.tags.reduce((sum, tag) => sum + (signals.tagWeights.get(tag) ?? 0), 0);

	return tagScore + authorScore + popularityScore + recencyScore;
}

function stripAuthorId(post: PublishedPostSummaryWithAuthorId): PostListItem {
	const { authorId: _authorId, ...item } = post;
	return item;
}

export async function getRecommendedPostCatalog(options?: {
	userId?: string | null;
	limit?: number;
	locale?: Locale | null;
	excludeIds?: string[];
}): Promise<PostCatalogResponse> {
	const limit = options?.limit ?? 10;
	const excludedIds = new Set(options?.excludeIds ?? []);
	const [allPosts, signals] = await Promise.all([
		getPublishedPostSummariesWithAuthorId(options?.locale),
		options?.userId
			? getRecommendationSignals(options.userId)
			: Promise.resolve(null),
	]);
	const candidateItems = allPosts
		.filter((post) => !excludedIds.has(post.id))
		.map(stripAuthorId);
	const fallbackItems = sortFallbackRecommendedPosts(candidateItems, limit);

	if (!options?.userId || !signals?.hasSignals) {
		const hydratedFallback = await hydratePostUserState(
			fallbackItems,
			options?.userId,
		);
		return {
			posts: hydratedFallback,
			total: hydratedFallback.length,
		};
	}

	const scoredPosts = allPosts
		.filter((post) => !signals.excludedIds.has(post.id))
		.filter((post) => !excludedIds.has(post.id))
		.map((post) => ({
			post,
			score: scoreRecommendedPost(post, signals),
		}))
		.filter((entry) => entry.score > 0)
		.sort(
			(a, b) =>
				b.score - a.score ||
				b.post.views - a.post.views ||
				b.post.date.localeCompare(a.post.date),
		)
		.map((entry) => stripAuthorId(entry.post));

	const mergedPosts = mergeUniquePostLists([scoredPosts, fallbackItems], limit);
	const hydratedPosts = await hydratePostUserState(mergedPosts, options.userId);

	return {
		posts: hydratedPosts,
		total: hydratedPosts.length,
	};
}

export async function getPostTagCatalog(
	locale?: Locale | null,
): Promise<PostTagCatalogResponse> {
	const posts = await getPublishedPostList(locale);
	const counts = new Map<string, number>();

	for (const post of posts) {
		const uniqueTags = new Set([post.mainTag, ...post.tags]);
		for (const tag of uniqueTags) {
			const slug = getPostSlug(tag);
			counts.set(slug, (counts.get(slug) ?? 0) + 1);
		}
	}

	const mainTags = Array.from(
		new Set(posts.map((post) => post.mainTag.trim()).filter(Boolean)),
	);
	const otherTags = Array.from(
		new Set(
			posts.flatMap((post) =>
				post.tags.map((tag) => tag.trim()).filter(Boolean),
			),
		),
	);

	return {
		mainTags: buildTagOptions(mainTags, counts),
		otherTags: buildTagOptions(otherTags, counts),
	};
}
