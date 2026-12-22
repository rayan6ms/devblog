import { createFileRoute } from "@tanstack/react-router";
import HomePageClient from "@/HomePageClient";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getHomeCatalogsServerFn } from "@/lib/server-api";

export const Route = createFileRoute("/")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalogs = await getHomeCatalogsServerFn({ data: { lang: locale } });
		return { locale, catalogs };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.home.title,
			description: messages.home.description,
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
