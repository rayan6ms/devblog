import { notFound } from "next/navigation";
import { resolveLocale } from "@/lib/i18n-shared";
import { getPostTagCatalog, getPublishedPostList } from "@/lib/posts";
import TagsPageClient from "@/tag/TagsPageClient";

export const revalidate = 300;

export default async function TagsPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const [posts, tagCatalog] = await Promise.all([
		getPublishedPostList(locale),
		getPostTagCatalog(locale),
	]);

	return <TagsPageClient allPosts={posts} tagCatalog={tagCatalog} />;
}
