import { notFound } from "next/navigation";
import { resolveLocale } from "@/lib/i18n-shared";
import { getPostCatalog } from "@/lib/posts";
import TrendingPageClient from "@/trending/TrendingPageClient";

export const revalidate = 300;

export default async function TrendingPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const { posts } = await getPostCatalog({ sort: "trending", locale });

	return <TrendingPageClient posts={posts} />;
}
