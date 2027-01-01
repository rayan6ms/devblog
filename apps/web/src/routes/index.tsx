import { createFileRoute } from "@tanstack/react-router";
import HomePageClient from "@/HomePageClient";
import { getHomeHeroPreloads } from "@/home/types";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";
import { getHomePageServerFn } from "@/lib/server-api";

export const Route = createFileRoute("/")({
	staleTime: 60_000,
	preloadStaleTime: 60_000,
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const homeData = await getHomePageServerFn({ data: { lang: locale } });
		return { locale, homeData };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		const pageHead = buildPageHead({
			title: messages?.home.title ?? SITE_NAME,
			description: messages?.home.description ?? SITE_DESCRIPTION,
			path: "/",
			locale,
		});
		for (const preload of getHomeHeroPreloads(loaderData?.homeData)) {
			pageHead.links.push({
				rel: "preload",
				as: "image",
				href: preload.href,
				fetchPriority: "high",
				...(preload.media ? { media: preload.media } : {}),
			} as (typeof pageHead.links)[number]);
		}
		return pageHead;
	},
	component: HomePage,
});

function HomePage() {
	const { homeData } = Route.useLoaderData();
	return <HomePageClient data={homeData} />;
}
