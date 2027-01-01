import { createServerFn } from "@tanstack/react-start";
import {
	appendResponseHeader,
	getCookie,
	getRequestHeader,
	getRequestUrl,
} from "@tanstack/react-start/server";
import type {
	AdminManagedUser,
	AdminPendingPost,
	HomeCatalogsResponse,
	PostCatalogResponse,
	PostEditBundle,
	PostListItem,
	PostPageBundle,
	PostPageData as ApiPostPageData,
	PostTagCatalogResponse,
	ProfileUser,
} from "@/api/generated/types.gen";
import {
	formatHomeAuthor,
	type HomeCompactPost,
	type HomePageData,
	type HomeRecentPost,
	selectHomeExploreSources,
} from "@/home/types";
import { apiFetchJson } from "@/api/client";
import type { AuthSessionState } from "@/lib/auth-client";
import { loadMessages } from "@/lib/i18n-loader";
import {
	DEFAULT_LOCALE,
	getIntlLocale,
	LOCALE_COOKIE,
	type Locale,
	resolveLocale,
} from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref } from "@/lib/post-catalog";
import { getReadingTimeMinutes, slugifyPostValue } from "@/lib/post-shared";
import type { IPost } from "@/lib/posts-client";
import { renderArticleMarkdownHtml } from "@/lib/render-markdown.server";
import {
	formatPostShortDate,
	getNameInitials,
	type PostPageViewData,
	type RelatedPostItem,
	type RenderedPostPageBundle,
	toPostCommentItem,
} from "@/post/[slug]/types";
import {
	type ProfileUser as LocalProfileUser,
	type ProfileUserView,
	toProfileUserView,
} from "@/profile/types";
import type { RecentPageData, RecentPostItem } from "@/recent/types";
import {
	dedupeTagOptions,
	sortTagOptions,
	type TagOption,
	type TagPostBadge,
	type TagPostItem,
	type TagsPageData,
} from "@/tag/types";
import type { TrendingPageData, TrendingPostItem } from "@/trending/types";

function getServerFetchOptions(options?: { includeCookies?: boolean }) {
	const includeCookies = options?.includeCookies ?? true;
	const cookieHeader = includeCookies ? getRequestHeader("cookie") || undefined : undefined;
	const headers = new Headers();
	const bypassHeader = getRequestHeader("x-vercel-protection-bypass");
	if (bypassHeader) {
		headers.set("x-vercel-protection-bypass", bypassHeader);
	}

	let baseUrl: string | undefined;
	if (!process.env.API_INTERNAL_URL && process.env.VERCEL) {
		try {
			baseUrl = getRequestUrl({
				xForwardedHost: true,
				xForwardedProto: true,
			}).origin;
		} catch {
			// Fall back to getServerApiBaseUrl() (VERCEL_URL / localhost).
		}
	}

	return {
		baseUrl,
		cookieHeader,
		headers,
	};
}

function asPosts(items: Array<PostListItem> | null | undefined): IPost[] {
	return (items ?? []).map((item) => ({
		...item,
		tags: item.tags ?? [],
	}));
}

export const resolveRequestLocaleServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang?: string } | undefined) => input ?? {})
	.handler(async ({ data }): Promise<Locale> => {
		const fromQuery = resolveLocale(data.lang);
		if (fromQuery) {
			return fromQuery;
		}
		const fromCookie = resolveLocale(getCookie(LOCALE_COOKIE));
		if (fromCookie) {
			return fromCookie;
		}
		return DEFAULT_LOCALE;
	});

const SESSION_COOKIE_NAME = "devblog_session";
const AUTH_PROVIDERS_CACHE_TTL_MS = 5 * 60_000;

let cachedAuthProviders: { providers: string[]; expiresAt: number } | null = null;
let inFlightAuthProviders: Promise<string[]> | null = null;

function setCachedAuthProviders(providers: string[]) {
	cachedAuthProviders = {
		providers,
		expiresAt: Date.now() + AUTH_PROVIDERS_CACHE_TTL_MS,
	};
}

async function getAnonymousAuthProviders(): Promise<string[]> {
	const now = Date.now();
	if (cachedAuthProviders && cachedAuthProviders.expiresAt > now) {
		return cachedAuthProviders.providers;
	}
	if (!inFlightAuthProviders) {
		const fetchOptions = getServerFetchOptions({ includeCookies: false });
		inFlightAuthProviders = apiFetchJson<AuthSessionState>("/api/auth/session", fetchOptions)
			.then((res) => {
				if (res.ok && res.data) {
					const providers = res.data.providers ?? [];
					setCachedAuthProviders(providers);
					return providers;
				}
				return [];
			})
			.finally(() => {
				inFlightAuthProviders = null;
			});
	}
	return inFlightAuthProviders;
}

async function resolveServerSession(options?: {
	includeProviders?: boolean;
	skipRemote?: boolean;
}): Promise<AuthSessionState | null> {
	const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
	if (!hasSessionCookie) {
		if (!options?.includeProviders) {
			return {
				authenticated: false,
				user: null,
				providers: [],
				providersLoaded: false,
			};
		}
		const providers = await getAnonymousAuthProviders();
		return {
			authenticated: false,
			user: null,
			providers,
			providersLoaded: true,
		};
	}

	if (options?.skipRemote) {
		return null;
	}

	const res = await apiFetchJson<AuthSessionState>("/api/auth/session", getServerFetchOptions());
	if (res.setCookieHeaders?.length) {
		for (const cookie of res.setCookieHeaders) {
			appendResponseHeader("set-cookie", cookie);
		}
	}
	if (!res.ok || !res.data) {
		return {
			authenticated: false,
			user: null,
			providers: [],
			providersLoaded: true,
		};
	}
	const providers = res.data.providers ?? [];
	setCachedAuthProviders(providers);
	return {
		authenticated: Boolean(res.data.authenticated),
		user: res.data.user ?? null,
		providers,
		providersLoaded: true,
	};
}

export const getSessionServerFn = createServerFn({ method: "GET" })
	.validator((input: { includeProviders?: boolean } | undefined) => input ?? {})
	.handler(async ({ data }): Promise<AuthSessionState> => {
		const session = await resolveServerSession({
			includeProviders: data.includeProviders,
		});
		return (
			session ?? {
				authenticated: false,
				user: null,
				providers: [],
				providersLoaded: false,
			}
		);
	});

export const getRootBootstrapServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang?: string; skipRemoteSession?: boolean } | undefined) => input ?? {})
	.handler(async ({ data }): Promise<{ locale: Locale; session: AuthSessionState | null }> => {
		const locale =
			resolveLocale(data.lang) || resolveLocale(getCookie(LOCALE_COOKIE)) || DEFAULT_LOCALE;
		const session = await resolveServerSession({
			skipRemote: data.skipRemoteSession,
		});
		return { locale, session };
	});

export const getHomeCatalogsServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }) => {
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		const res = await apiFetchJson<HomeCatalogsResponse>(
			`/api/post/home?lang=${encodeURIComponent(data.lang)}`,
			getServerFetchOptions({ includeCookies: hasSessionCookie }),
		);
		return {
			popular: asPosts(res.data?.popular),
			recent: asPosts(res.data?.recent),
			recommended: asPosts(res.data?.recommended),
			trending: asPosts(res.data?.trending),
		};
	});

export const getPostCatalogServerFn = createServerFn({ method: "GET" })
	.validator(
		(input: {
			lang: Locale;
			sort?: string;
			q?: string;
			tags?: string[];
			page?: number;
			limit?: number;
		}) => input,
	)
	.handler(async ({ data }) => {
		const params = new URLSearchParams();
		params.set("lang", data.lang);
		if (data.sort) params.set("sort", data.sort);
		if (data.q) params.set("q", data.q);
		if (data.tags?.length) params.set("tags", data.tags.join(","));
		if (data.page) params.set("page", String(data.page));
		if (data.limit) params.set("limit", String(data.limit));

		const res = await apiFetchJson<PostCatalogResponse>(
			`/api/post?${params.toString()}`,
			getServerFetchOptions(),
		);
		return {
			posts: asPosts(res.data?.posts),
			total: res.data?.total ?? 0,
		};
	});

const longDateFormatters = new Map<string, Intl.DateTimeFormat>();
const shortDateFormatters = new Map<string, Intl.DateTimeFormat>();
const homeDateFormatters = new Map<string, Intl.DateTimeFormat>();
const homeFullDateFormatters = new Map<string, Intl.DateTimeFormat>();

function getHomeDateFormatter(intlLocale: string) {
	let formatter = homeDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			day: "2-digit",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		});
		homeDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

function getHomeFullDateFormatter(intlLocale: string) {
	let formatter = homeFullDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			weekday: "long",
			day: "2-digit",
			month: "long",
			year: "numeric",
			timeZone: "UTC",
		});
		homeFullDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

export const getHomePageServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }): Promise<HomePageData> => {
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		const res = await apiFetchJson<HomeCatalogsResponse>(
			`/api/post/home?lang=${encodeURIComponent(data.lang)}`,
			getServerFetchOptions({ includeCookies: hasSessionCookie }),
		);

		const rawPopular = res.data?.popular ?? [];
		const rawRecent = res.data?.recent ?? [];
		const rawRecommended = res.data?.recommended ?? [];
		const rawTrending = res.data?.trending ?? [];

		const intlLocale = getIntlLocale(data.lang);
		const dateFormatter = getHomeDateFormatter(intlLocale);
		const fullDateFormatter = getHomeFullDateFormatter(intlLocale);
		const tagSlugCache = new Map<string, string>();
		const compactCache = new Map<string, HomeCompactPost>();
		const recentCache = new Map<string, HomeRecentPost>();

		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		const toCompactPost = (post: PostListItem): HomeCompactPost => {
			const cached = compactCache.get(post.id);
			if (cached) {
				return cached;
			}
			const compact: HomeCompactPost = {
				id: post.id,
				slug: post.slug,
				title: post.title,
				image: post.image,
				imageAlt: post.imageAlt,
				mainTag: post.mainTag,
				tagSlug: resolveTagSlug(post.mainTag),
				postHref: getPostHref(post),
				isBookmarked: Boolean(post.isBookmarked),
			};
			compactCache.set(post.id, compact);
			return compact;
		};

		const toRecentPost = (post: PostListItem): HomeRecentPost => {
			const cached = recentCache.get(post.id);
			if (cached) {
				return cached;
			}
			const parsedDate = new Date(post.date);
			const recentPost: HomeRecentPost = {
				...toCompactPost(post),
				formattedAuthor: formatHomeAuthor(post.author),
				authorHref: getAuthorHref(post),
				date: post.date,
				formattedDate: dateFormatter.format(parsedDate),
				fullFormattedDate: fullDateFormatter.format(parsedDate),
				hasStartedReading: Boolean(post.hasStartedReading),
				percentRead: typeof post.percentRead === "number" ? post.percentRead : 0,
			};
			recentCache.set(post.id, recentPost);
			return recentPost;
		};

		const recentHighlights = rawRecent.slice(0, 2).map(toRecentPost);
		const featuredRecent = rawRecent[2] ? toRecentPost(rawRecent[2]) : null;
		const recommendedPosts = rawRecommended.slice(0, 5).map(toCompactPost);
		const trendingHighlights = rawTrending.slice(0, 4).map(toCompactPost);
		const exploreColumns = selectHomeExploreSources({
			trending: rawTrending,
			recent: rawRecent,
			popular: rawPopular,
		}).map((column) => ({
			key: column.key,
			path: column.path,
			featuredPost: column.posts[0] ? toRecentPost(column.posts[0]) : null,
			calloutPosts: column.posts.slice(1, 3).map(toCompactPost),
		}));

		return {
			recentHighlights,
			featuredRecent,
			recommendedPosts,
			trendingHighlights,
			exploreColumns,
		};
	});

function getLongDateFormatter(intlLocale: string) {
	let formatter = longDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			month: "short",
			day: "numeric",
			year: "numeric",
			timeZone: "UTC",
		});
		longDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

function getShortDateFormatter(intlLocale: string) {
	let formatter = shortDateFormatters.get(intlLocale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(intlLocale, {
			month: "short",
			day: "numeric",
			timeZone: "UTC",
		});
		shortDateFormatters.set(intlLocale, formatter);
	}
	return formatter;
}

function formatTrendingViews(views: number) {
	return views >= 1000 ? `${(views / 1000).toFixed(1)}k` : `${views}`;
}

export const getRecentPageServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }): Promise<RecentPageData> => {
		const res = await apiFetchJson<PostCatalogResponse>(
			`/api/post?lang=${encodeURIComponent(data.lang)}&sort=recent`,
			getServerFetchOptions({ includeCookies: false }),
		);
		const rawPosts = res.data?.posts ?? [];
		const intlLocale = getIntlLocale(data.lang);
		const longDateFormatter = getLongDateFormatter(intlLocale);
		const tagSlugCache = new Map<string, string>();
		const topicCounts = new Map<string, number>();

		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		const posts: RecentPostItem[] = rawPosts.map((post, index) => {
			if (index < 18) {
				topicCounts.set(post.mainTag, (topicCounts.get(post.mainTag) ?? 0) + 1);
			}
			const rawTags = post.tags ?? [];
			const visibleTags =
				index === 0
					? []
					: rawTags.slice(0, 4).map((label) => ({
							label,
							slug: resolveTagSlug(label),
						}));
			return {
				id: post.id,
				title: post.title,
				description: post.description,
				mainTag: post.mainTag,
				tagSlug: resolveTagSlug(post.mainTag),
				author: post.author,
				date: post.date,
				formattedDate: longDateFormatter.format(new Date(post.date)),
				image: post.image,
				imageAlt: post.imageAlt,
				postHref: getPostHref(post),
				authorHref: getAuthorHref(post),
				tagCount: rawTags.length,
				tags: visibleTags,
			};
		});

		const recentTopics = [...topicCounts.entries()]
			.map(([label, count]) => ({
				count,
				label,
				slug: resolveTagSlug(label),
			}))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
			.slice(0, 6);

		return { posts, recentTopics };
	});

export const getTrendingPageServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }): Promise<TrendingPageData> => {
		const res = await apiFetchJson<PostCatalogResponse>(
			`/api/post?lang=${encodeURIComponent(data.lang)}&sort=trending`,
			getServerFetchOptions({ includeCookies: false }),
		);
		const rawPosts = res.data?.posts ?? [];
		const intlLocale = getIntlLocale(data.lang);
		const longDateFormatter = getLongDateFormatter(intlLocale);
		const shortDateFormatter = getShortDateFormatter(intlLocale);
		const tagSlugCache = new Map<string, string>();
		const topicCounts = new Map<string, number>();

		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		const posts: TrendingPostItem[] = rawPosts.map((post, index) => {
			topicCounts.set(post.mainTag, (topicCounts.get(post.mainTag) ?? 0) + 1);
			const parsedDate = new Date(post.date);
			const item: TrendingPostItem = {
				id: post.id,
				title: post.title,
				description: post.description,
				mainTag: post.mainTag,
				tagSlug: resolveTagSlug(post.mainTag),
				author: post.author,
				date: post.date,
				image: post.image,
				imageAlt: post.imageAlt,
				postHref: getPostHref(post),
				authorHref: getAuthorHref(post),
				formattedViews: formatTrendingViews(post.views),
				formattedDate: longDateFormatter.format(parsedDate),
			};
			if (index < 5) {
				item.shortDate = shortDateFormatter.format(parsedDate);
			}
			return item;
		});

		const topTopics = [...topicCounts.entries()]
			.map(([label, count]) => ({
				count,
				label,
				slug: resolveTagSlug(label),
			}))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
			.slice(0, 6);

		return { posts, topTopics };
	});

export const getTagsPageServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }): Promise<TagsPageData> => {
		const res = await apiFetchJson<PostCatalogResponse>(
			`/api/post?lang=${encodeURIComponent(data.lang)}&sort=recent`,
			getServerFetchOptions({ includeCookies: false }),
		);
		const rawPosts = res.data?.posts ?? [];
		const intlLocale = getIntlLocale(data.lang);
		const longDateFormatter = getLongDateFormatter(intlLocale);
		const tagSlugCache = new Map<string, string>();
		const countsBySlug = new Map<string, number>();
		const mainTagNames = new Set<string>();
		const otherTagNames = new Set<string>();

		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		const posts: TagPostItem[] = rawPosts.map((post) => {
			const seenSlugsInPost = new Set<string>();
			const trimmedMainTag = post.mainTag.trim();
			const mainTagSlug = trimmedMainTag ? resolveTagSlug(trimmedMainTag) : "";
			if (trimmedMainTag) {
				mainTagNames.add(trimmedMainTag);
				if (mainTagSlug) {
					seenSlugsInPost.add(mainTagSlug);
				}
			}

			const visibleTags: TagPostBadge[] = [];
			const seenVisibleLabels = new Set<string>();
			const visibleSlugs = new Set<string>();
			if (mainTagSlug) {
				visibleSlugs.add(mainTagSlug);
			}
			const extraSlugsSet = new Set<string>();

			for (const rawTag of post.tags ?? []) {
				const trimmedTag = rawTag.trim();
				if (!trimmedTag) {
					continue;
				}
				otherTagNames.add(trimmedTag);
				const slug = resolveTagSlug(trimmedTag);
				if (slug) {
					seenSlugsInPost.add(slug);
				}
				if (visibleTags.length < 3 && !seenVisibleLabels.has(trimmedTag)) {
					seenVisibleLabels.add(trimmedTag);
					visibleTags.push({ label: trimmedTag, slug });
					if (slug) {
						visibleSlugs.add(slug);
					}
				} else if (slug && !visibleSlugs.has(slug)) {
					extraSlugsSet.add(slug);
				}
			}

			for (const slug of seenSlugsInPost) {
				countsBySlug.set(slug, (countsBySlug.get(slug) ?? 0) + 1);
			}

			const item: TagPostItem = {
				id: post.id,
				title: post.title,
				description: post.description,
				mainTag: post.mainTag,
				mainTagSlug,
				author: post.author,
				date: post.date,
				formattedDate: longDateFormatter.format(new Date(post.date)),
				image: post.image,
				imageAlt: post.imageAlt,
				postHref: getPostHref(post),
				authorHref: getAuthorHref(post),
				visibleTags,
			};
			if (extraSlugsSet.size > 0) {
				item.extraTagSlugs = Array.from(extraSlugsSet);
			}
			return item;
		});

		const buildOptions = (names: Set<string>): TagOption[] => {
			const rawOptions: TagOption[] = [];
			for (const name of names) {
				const slug = resolveTagSlug(name);
				if (!slug) {
					continue;
				}
				rawOptions.push({
					name,
					slug,
					count: countsBySlug.get(slug) ?? 0,
				});
			}
			return sortTagOptions(dedupeTagOptions(rawOptions));
		};

		const mainTags = buildOptions(mainTagNames);
		const otherTags = buildOptions(otherTagNames);
		const featuredTags = sortTagOptions(dedupeTagOptions([...mainTags, ...otherTags])).slice(0, 8);

		return {
			posts,
			mainTags,
			otherTags,
			featuredTags,
		};
	});

export const getTagCatalogServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }) => {
		const res = await apiFetchJson<PostTagCatalogResponse>(
			`/api/post/tags?lang=${encodeURIComponent(data.lang)}`,
			getServerFetchOptions({ includeCookies: false }),
		);
		return {
			mainTags: res.data?.mainTags ?? [],
			otherTags: res.data?.otherTags ?? [],
		};
	});

export const getPostMainTagsServerFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<string[]> => {
		const res = await apiFetchJson<{ mainTags: string[] | null }>(
			"/api/post/main-tags",
			getServerFetchOptions({ includeCookies: false }),
		);
		return res.ok && res.data?.mainTags ? res.data.mainTags : [];
	},
);

export type { RenderedPostPageBundle } from "@/post/[slug]/types";

export type RenderedPostPreviewBundle = {
	post: PostPageViewData;
	renderedHtml: string;
};

function toPostPageViewData(
	rawPost: ApiPostPageData,
	lang: Locale,
	resolveTagSlug: (tag: string) => string,
): PostPageViewData {
	const tags = rawPost.tags ?? [];
	const formattedDate = formatPostShortDate(rawPost.postedAt, lang);
	const formattedEditedDate =
		rawPost.edited && rawPost.lastEditedAt ? formatPostShortDate(rawPost.lastEditedAt, lang) : null;
	const showEditedDate = Boolean(formattedEditedDate) && formattedEditedDate !== formattedDate;

	return {
		id: rawPost.id,
		title: rawPost.title,
		slug: rawPost.slug,
		locale: rawPost.locale as Locale,
		originalLocale: rawPost.originalLocale as Locale,
		isTranslated: rawPost.isTranslated,
		thumbnail: rawPost.thumbnail ?? null,
		thumbnailAlt: rawPost.thumbnailAlt,
		mainTag: rawPost.mainTag,
		mainTagSlug: resolveTagSlug(rawPost.mainTag),
		tags,
		tagItems: tags.map((label) => ({
			label,
			slug: resolveTagSlug(label),
		})),
		description: rawPost.description,
		views: rawPost.views,
		bookmarks: rawPost.bookmarks,
		edited: rawPost.edited,
		postedAt: rawPost.postedAt,
		lastEditedAt: rawPost.lastEditedAt ?? null,
		updatedAt: rawPost.updatedAt,
		status: rawPost.status as PostPageViewData["status"],
		authorId: rawPost.authorId,
		author: rawPost.author,
		authorInitials: getNameInitials(rawPost.author.name),
		readTimeMinutes: getReadingTimeMinutes(rawPost.content),
		formattedDate,
		formattedEditedDate,
		showEditedDate,
	};
}

export const getPostPreviewServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string; lang: Locale }) => input)
	.handler(async ({ data }): Promise<RenderedPostPreviewBundle | null> => {
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		const [res, messages] = await Promise.all([
			apiFetchJson<ApiPostPageData>(
				`/api/post/${encodeURIComponent(data.slug)}?lang=${encodeURIComponent(data.lang)}`,
				getServerFetchOptions({ includeCookies: hasSessionCookie }),
			),
			loadMessages(data.lang),
		]);
		if (!res.ok || !res.data) {
			return null;
		}
		const rawPost = res.data;
		const renderedHtml = await renderArticleMarkdownHtml(
			rawPost.content,
			messages.post.galleryOpenImage,
			messages.common.copyCode,
		);
		const tagSlugCache = new Map<string, string>();
		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		return {
			post: toPostPageViewData(rawPost, data.lang, resolveTagSlug),
			renderedHtml,
		};
	});

export const getPostBundleServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string; lang: Locale }) => input)
	.handler(async ({ data }): Promise<RenderedPostPageBundle | null> => {
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		const [res, messages] = await Promise.all([
			apiFetchJson<PostPageBundle>(
				`/api/post/${encodeURIComponent(data.slug)}/bundle?lang=${encodeURIComponent(data.lang)}`,
				getServerFetchOptions({ includeCookies: hasSessionCookie }),
			),
			loadMessages(data.lang),
		]);
		if (!res.ok || !res.data) {
			return null;
		}
		const { post: rawPost, relatedPosts: rawRelated, comments: rawComments } = res.data;
		const renderedHtml = await renderArticleMarkdownHtml(
			rawPost.content,
			messages.post.galleryOpenImage,
			messages.common.copyCode,
		);

		const tagSlugCache = new Map<string, string>();
		const resolveTagSlug = (tag: string) => {
			const cached = tagSlugCache.get(tag);
			if (cached !== undefined) {
				return cached;
			}
			const slug = slugifyPostValue(tag);
			tagSlugCache.set(tag, slug);
			return slug;
		};

		const post = toPostPageViewData(rawPost, data.lang, resolveTagSlug);

		const relatedPosts: RelatedPostItem[] = (rawRelated ?? []).map((item) => ({
			id: item.id,
			slug: item.slug,
			title: item.title,
			description: item.description,
			thumbnail: item.thumbnail ?? null,
			thumbnailAlt: item.thumbnailAlt,
			mainTag: item.mainTag,
			mainTagSlug: resolveTagSlug(item.mainTag),
		}));

		const comments = (rawComments ?? []).map((comment) => toPostCommentItem(comment, data.lang));

		return {
			post,
			relatedPosts,
			comments,
			renderedHtml,
		};
	});

export const getPostEditBundleServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string }) => input)
	.handler(async ({ data }): Promise<{ status: number; bundle: PostEditBundle | null }> => {
		if (!getCookie(SESSION_COOKIE_NAME)) {
			return { status: 401, bundle: null };
		}
		const res = await apiFetchJson<PostEditBundle>(
			`/api/post/${encodeURIComponent(data.slug)}/edit-bundle`,
			getServerFetchOptions(),
		);
		return { status: res.status, bundle: res.ok ? res.data : null };
	});

export const getUserProfileServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string; lang?: Locale }) => input)
	.handler(async ({ data }): Promise<{ status: number; user: ProfileUserView | null }> => {
		const locale = data.lang ?? DEFAULT_LOCALE;
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		if (data.slug === "me" && !hasSessionCookie) {
			return { status: 401, user: null };
		}
		const res = await apiFetchJson<ProfileUser>(
			`/api/user/${encodeURIComponent(data.slug)}?lang=${encodeURIComponent(locale)}`,
			getServerFetchOptions({ includeCookies: hasSessionCookie }),
		);
		if (!res.ok || !res.data) {
			return {
				status: res.status,
				user: null,
			};
		}
		return {
			status: res.status,
			user: toProfileUserView(res.data as unknown as LocalProfileUser, locale, {
				resolveSlug: slugifyPostValue,
			}),
		};
	});

export const getAdminUsersServerFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<{
		status: number;
		users: AdminManagedUser[];
		pendingReviewPosts: AdminPendingPost[];
	}> => {
		const res = await apiFetchJson<{
			users: AdminManagedUser[] | null;
			pendingReviewPosts: AdminPendingPost[] | null;
		}>("/api/admin/users", getServerFetchOptions());
		return {
			status: res.status,
			users: res.ok && res.data?.users ? res.data.users : [],
			pendingReviewPosts: res.ok && res.data?.pendingReviewPosts ? res.data.pendingReviewPosts : [],
		};
	},
);
