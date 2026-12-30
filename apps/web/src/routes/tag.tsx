import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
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
	loaderDeps: ({ search }) => ({
		lang: search.lang,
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
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.tags ?? "Tags",
			description: messages?.tag.description ?? SITE_DESCRIPTION,
			path: "/tag",
			locale,
		});
	},
	component: TagsPage,
});

function TagsPage() {
	const { posts, tagCatalog } = Route.useLoaderData();
	const { selected } = Route.useSearch();
	return (
		<TagsPageClient
			allPosts={posts}
			tagCatalog={tagCatalog}
			selectedParam={selected}
		/>
	);
}
