import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import {
	getPostCatalogServerFn,
	getTagCatalogServerFn,
} from "@/lib/server-api";
import TagsPageClient from "@/tag/TagsPageClient";

export const Route = createFileRoute("/tag")({
	validateSearch: (search: Record<string, unknown>) => ({
		selected:
			typeof search.selected === "string" ? search.selected : undefined,
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const [catalog, tagCatalog] = await Promise.all([
			getPostCatalogServerFn({ data: { lang: locale, sort: "recent" } }),
			getTagCatalogServerFn({ data: { lang: locale } }),
		]);
		return { locale, posts: catalog.posts, tagCatalog };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.common.tags,
			description: messages.tag.description,
			path: "/tag",
			locale,
		});
	},
	component: TagsPage,
});

function TagsPage() {
	const { posts, tagCatalog } = Route.useLoaderData();
	return <TagsPageClient allPosts={posts} tagCatalog={tagCatalog} />;
}
