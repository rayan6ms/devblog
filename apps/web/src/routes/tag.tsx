import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getTagsPageServerFn } from "@/lib/server-api";
import TagsPageClient from "@/tag/TagsPageClient";
import { getTagsHeroImage } from "@/tag/types";

export const Route = createFileRoute("/tag")({
	staleTime: 60_000,
	preloadStaleTime: 60_000,
	validateSearch: (search: Record<string, unknown>): { selected?: string; lang?: string } => {
		const selected =
			typeof search.selected === "string" && search.selected ? search.selected : undefined;
		const lang = typeof search.lang === "string" && search.lang ? search.lang : undefined;
		return {
			...(selected ? { selected } : {}),
			...(lang ? { lang } : {}),
		};
	},
	loaderDeps: ({ search }) => ({
		lang: search.lang,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const { posts, mainTags, otherTags, featuredTags } = await getTagsPageServerFn({
			data: { lang: locale },
		});
		return { locale, posts, mainTags, otherTags, featuredTags };
	},
	head: ({ loaderData, match }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		const pageHead = buildPageHead({
			title: messages?.common.tags ?? "Tags",
			description: messages?.tag.description ?? SITE_DESCRIPTION,
			path: "/tag",
			locale,
		});
		const heroImage = getTagsHeroImage(
			loaderData?.posts,
			match.search.selected,
			loaderData?.mainTags,
			loaderData?.otherTags,
		);
		if (heroImage) {
			pageHead.links.push({
				rel: "preload",
				as: "image",
				href: heroImage,
				fetchPriority: "high",
			} as (typeof pageHead.links)[number]);
		}
		return pageHead;
	},
	component: TagsPage,
});

function TagsPage() {
	const { posts, mainTags, otherTags, featuredTags } = Route.useLoaderData();
	const { selected } = Route.useSearch();
	return (
		<TagsPageClient
			allPosts={posts}
			mainTags={mainTags}
			otherTags={otherTags}
			featuredTags={featuredTags}
			selectedParam={selected}
		/>
	);
}
