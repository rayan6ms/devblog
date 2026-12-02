import { notFound } from "next/navigation";
import { resolveLocale } from "@/lib/i18n-shared";
import { getPublishedPostList } from "@/lib/posts";
import RecentPageClient from "@/recent/RecentPageClient";

export const revalidate = 300;

export default async function RecentPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const posts = await getPublishedPostList(locale);
	const totalViews = posts.reduce((sum, post) => sum + post.views, 0);
	const topicCounts = new Map<string, number>();

	for (const post of posts.slice(0, 18)) {
		topicCounts.set(post.mainTag, (topicCounts.get(post.mainTag) ?? 0) + 1);
	}

	const recentTopics = [...topicCounts.entries()]
		.map(([label, count]) => ({ count, label }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.slice(0, 6);

	return (
		<RecentPageClient
			allPosts={posts}
			recentTopics={recentTopics}
			totalViews={totalViews}
		/>
	);
}
