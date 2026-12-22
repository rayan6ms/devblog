import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";
import RecentPageClient from "@/recent/RecentPageClient";

export const Route = createFileRoute("/recent")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "recent" },
		});
		const posts = catalog.posts;
		const totalViews = posts.reduce((sum, post) => sum + post.views, 0);
		const topicCounts = new Map<string, number>();

		for (const post of posts.slice(0, 18)) {
			topicCounts.set(post.mainTag, (topicCounts.get(post.mainTag) ?? 0) + 1);
		}

		const recentTopics = [...topicCounts.entries()]
			.map(([label, count]) => ({ count, label }))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
			.slice(0, 6);

		return { locale, posts, recentTopics, totalViews };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.common.recent,
			description: messages.recent.description,
			path: "/recent",
			locale,
		});
	},
	component: RecentPage,
});

function RecentPage() {
	const { posts, recentTopics, totalViews } = Route.useLoaderData();
	return (
		<RecentPageClient
			allPosts={posts}
			recentTopics={recentTopics}
			totalViews={totalViews}
		/>
	);
}
