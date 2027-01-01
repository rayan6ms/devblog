import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getTrendingPageServerFn } from "@/lib/server-api";
import TrendingPageClient from "@/trending/TrendingPageClient";

export const Route = createFileRoute("/trending")({
	staleTime: 60_000,
	preloadStaleTime: 60_000,
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const { posts, topTopics } = await getTrendingPageServerFn({
			data: { lang: locale },
		});
		return { locale, posts, topTopics };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		const pageHead = buildPageHead({
			title: messages?.common.trending ?? "Trending",
			description: messages?.trending.description ?? SITE_DESCRIPTION,
			path: "/trending",
			locale,
		});
		const heroImage = loaderData?.posts[0]?.image;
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
	component: TrendingPage,
});

function TrendingPage() {
	const { posts, topTopics } = Route.useLoaderData();
	return <TrendingPageClient posts={posts} topTopics={topTopics} />;
}
