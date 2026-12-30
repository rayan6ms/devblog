import { createFileRoute } from "@tanstack/react-router";
import HomePageClient from "@/HomePageClient";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";
import { getHomeCatalogsServerFn } from "@/lib/server-api";

export const Route = createFileRoute("/")({
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalogs = await getHomeCatalogsServerFn({ data: { lang: locale } });
		return { locale, catalogs };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.home.title ?? SITE_NAME,
			description: messages?.home.description ?? SITE_DESCRIPTION,
			path: "/",
			locale,
		});
	},
	component: HomePage,
});

function HomePage() {
	const { catalogs } = Route.useLoaderData();
	return (
		<HomePageClient
			popularPosts={catalogs.popular}
			recentPosts={catalogs.recent}
			recommendedPosts={catalogs.recommended}
			trendingPosts={catalogs.trending}
		/>
	);
}
