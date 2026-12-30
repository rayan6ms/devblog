import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";
import RecentPageClient from "@/recent/RecentPageClient";

export const Route = createFileRoute("/recent")({
	validateSearch: (
		search: Record<string, unknown>,
	): { page?: number; lang?: string } => {
		const rawPage = Number(search.page ?? 1);
		const page =
			Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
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
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "recent" },
		});
		const posts = catalog.posts;
		const topicCounts = new Map<string, number>();

		for (const post of posts.slice(0, 18)) {
			topicCounts.set(post.mainTag, (topicCounts.get(post.mainTag) ?? 0) + 1);
		}

		const recentTopics = [...topicCounts.entries()]
			.map(([label, count]) => ({ count, label }))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
			.slice(0, 6);

		return { locale, posts, recentTopics };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.recent ?? "Recent",
			description: messages?.recent.description ?? SITE_DESCRIPTION,
			path: "/recent",
			locale,
		});
	},
	component: RecentPage,
});

function RecentPage() {
	const { posts, recentTopics } = Route.useLoaderData();
	const { page } = Route.useSearch();
	return (
		<RecentPageClient
			allPosts={posts}
			recentTopics={recentTopics}
			initialPage={page ?? 1}
		/>
	);
}
