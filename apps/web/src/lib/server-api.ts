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
	PostTagCatalogResponse,
	ProfileUser,
} from "@/api/generated/types.gen";
import { apiFetchJson } from "@/api/client";
import type { AuthSessionState } from "@/lib/auth-client";
import { loadMessages } from "@/lib/i18n-loader";
import {
	DEFAULT_LOCALE,
	LOCALE_COOKIE,
	type Locale,
	resolveLocale,
} from "@/lib/i18n-shared";
import type { IPost } from "@/lib/posts-client";
import { renderArticleMarkdownHtml } from "@/lib/render-markdown.server";

function getServerFetchOptions() {
	const cookieHeader = getRequestHeader("cookie") || undefined;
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

export const getSessionServerFn = createServerFn({ method: "GET" })
	.validator((input: { includeProviders?: boolean } | undefined) => input ?? {})
	.handler(async ({ data }): Promise<AuthSessionState> => {
		const hasSessionCookie = Boolean(getCookie(SESSION_COOKIE_NAME));
		if (!hasSessionCookie && !data.includeProviders) {
			return {
				authenticated: false,
				user: null,
				providers: [],
				providersLoaded: false,
			};
		}

		const res = await apiFetchJson<AuthSessionState>(
			"/api/auth/session",
			getServerFetchOptions(),
		);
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
		return {
			authenticated: Boolean(res.data.authenticated),
			user: res.data.user ?? null,
			providers: res.data.providers ?? [],
			providersLoaded: true,
		};
	});

export const getHomeCatalogsServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }) => {
		const res = await apiFetchJson<HomeCatalogsResponse>(
			`/api/post/home?lang=${encodeURIComponent(data.lang)}`,
			getServerFetchOptions(),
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

export const getTagCatalogServerFn = createServerFn({ method: "GET" })
	.validator((input: { lang: Locale }) => input)
	.handler(async ({ data }) => {
		const res = await apiFetchJson<PostTagCatalogResponse>(
			`/api/post/tags?lang=${encodeURIComponent(data.lang)}`,
			getServerFetchOptions(),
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
			getServerFetchOptions(),
		);
		return res.ok && res.data?.mainTags ? res.data.mainTags : [];
	},
);

export type RenderedPostPageBundle = PostPageBundle & {
	renderedHtml: string;
};

export const getPostBundleServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string; lang: Locale }) => input)
	.handler(async ({ data }): Promise<RenderedPostPageBundle | null> => {
		const [res, messages] = await Promise.all([
			apiFetchJson<PostPageBundle>(
				`/api/post/${encodeURIComponent(data.slug)}/bundle?lang=${encodeURIComponent(data.lang)}`,
				getServerFetchOptions(),
			),
			loadMessages(data.lang),
		]);
		if (!res.ok || !res.data) {
			return null;
		}
		const renderedHtml = await renderArticleMarkdownHtml(
			res.data.post.content,
			messages.post.galleryOpenImage,
			messages.common.copyCode,
		);
		return {
			...res.data,
			renderedHtml,
		};
	});

export const getPostEditBundleServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string }) => input)
	.handler(
		async ({
			data,
		}): Promise<{ status: number; bundle: PostEditBundle | null }> => {
			const res = await apiFetchJson<PostEditBundle>(
				`/api/post/${encodeURIComponent(data.slug)}/edit-bundle`,
				getServerFetchOptions(),
			);
			return { status: res.status, bundle: res.ok ? res.data : null };
		},
	);

export const getUserProfileServerFn = createServerFn({ method: "GET" })
	.validator((input: { slug: string; lang?: Locale }) => input)
	.handler(
		async ({
			data,
		}): Promise<{ status: number; user: ProfileUser | null }> => {
			const langQuery = data.lang
				? `?lang=${encodeURIComponent(data.lang)}`
				: "";
			const res = await apiFetchJson<ProfileUser>(
				`/api/user/${encodeURIComponent(data.slug)}${langQuery}`,
				getServerFetchOptions(),
			);
			return {
				status: res.status,
				user: res.ok ? res.data : null,
			};
		},
	);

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
			pendingReviewPosts:
				res.ok && res.data?.pendingReviewPosts
					? res.data.pendingReviewPosts
					: [],
		};
	},
);
