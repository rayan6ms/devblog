import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getRecentPageServerFn } from "@/lib/server-api";
import RecentPageClient from "@/recent/RecentPageClient";
import { clampRecentPage, RECENT_ITEMS_PER_PAGE } from "@/recent/types";

export const Route = createFileRoute("/recent")({
	staleTime: 60_000,
	preloadStaleTime: 60_000,
	validateSearch: (search: Record<string, unknown>): { page?: number; lang?: string } => {
		const rawPage = Number(search.page ?? 1);
		const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
		const lang = typeof search.lang === "string" ? search.lang : undefined;
		return {
			...(page > 1 ? { page } : {}),
			...(lang ? { lang } : {}),
		};
	},
	loaderDeps: ({ search }) => ({
		lang: search.lang,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const { posts, recentTopics } = await getRecentPageServerFn({
			data: { lang: locale },
		});
		return { locale, posts, recentTopics };
	},
	head: ({ loaderData, match }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		const pageHead = buildPageHead({
			title: messages?.common.recent ?? "Recent",
			description: messages?.recent.description ?? SITE_DESCRIPTION,
			path: "/recent",
			locale,
		});
		const posts = loaderData?.posts ?? [];
		const { safeCurrentPage } = clampRecentPage(match.search.page, posts.length);
		const heroImage = posts[(safeCurrentPage - 1) * RECENT_ITEMS_PER_PAGE]?.image;
		if (heroImage && !heroImage.startsWith("data:")) {
			pageHead.links.push({
				rel: "preload",
				as: "image",
				href: heroImage,
				fetchPriority: "high",
			} as (typeof pageHead.links)[number]);
		}
		return pageHead;
	},
	component: RecentPage,
});

function RecentPage() {
	const { posts, recentTopics } = Route.useLoaderData();
	const { page } = Route.useSearch();
	return <RecentPageClient allPosts={posts} recentTopics={recentTopics} initialPage={page ?? 1} />;
}
