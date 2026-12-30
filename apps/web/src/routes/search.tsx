import { createFileRoute, redirect } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";
import SearchPageClient from "@/search/SearchPageClient";

const ITEMS_PER_PAGE = 24;

export const Route = createFileRoute("/search")({
	validateSearch: (search: Record<string, unknown>) => {
		const q = typeof search.q === "string" ? search.q.trim() : "";
		const rawPage = Number(search.page ?? 1);
		const page =
			Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
		return {
			q,
			page,
			lang: typeof search.lang === "string" ? search.lang : undefined,
		};
	},
	loaderDeps: ({ search }) => ({
		q: search.q,
		page: search.page,
		lang: search.lang,
	}),
	loader: async ({ context, deps }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		if (!deps.q) {
			throw redirect({
				to: "/recent",
				search: locale !== DEFAULT_LOCALE ? { lang: locale } : {},
			});
		}
		const { posts, total } = await getPostCatalogServerFn({
			data: {
				lang: locale,
				q: deps.q,
				page: deps.page,
				limit: ITEMS_PER_PAGE,
			},
		});
		const totalPages = Math.max(1, Math.ceil(total / ITEMS_PER_PAGE));
		return {
			locale,
			q: deps.q,
			currentPage: Math.min(deps.page, totalPages),
			posts,
			totalPages,
			totalResults: total,
		};
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title:
				loaderData?.q && messages
					? messages.search.resultsFor(loaderData.q)
					: (messages?.common.search ?? "Search"),
			description: messages?.search.description ?? SITE_DESCRIPTION,
			path: "/search",
			locale,
			index: false,
		});
	},
	component: SearchPage,
});

function SearchPage() {
	const { currentPage, posts, q, totalPages, totalResults } =
		Route.useLoaderData();
	return (
		<SearchPageClient
			currentPage={currentPage}
			posts={posts}
			q={q}
			totalPages={totalPages}
			totalResults={totalResults}
		/>
	);
}
