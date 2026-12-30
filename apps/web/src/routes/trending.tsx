import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";
import TrendingPageClient from "@/trending/TrendingPageClient";

export const Route = createFileRoute("/trending")({
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "trending" },
		});
		return { locale, posts: catalog.posts };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.trending ?? "Trending",
			description: messages?.trending.description ?? SITE_DESCRIPTION,
			path: "/trending",
			locale,
		});
	},
	component: TrendingPage,
});

function TrendingPage() {
	const { posts } = Route.useLoaderData();
	return <TrendingPageClient posts={posts} />;
}
