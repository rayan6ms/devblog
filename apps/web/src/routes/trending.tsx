import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";
import TrendingPageClient from "@/trending/TrendingPageClient";

export const Route = createFileRoute("/trending")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "trending" },
		});
		return { locale, posts: catalog.posts };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.common.trending,
			description: messages.trending.description,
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
