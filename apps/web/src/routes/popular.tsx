import { createFileRoute } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import PostsGrid from "@/components/PostsGrid";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";

export const Route = createFileRoute("/popular")({
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "popular" },
		});
		return { locale, posts: catalog.posts };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.home.browseByTag ?? "Popular",
			description: messages?.home.exploreDescription ?? SITE_DESCRIPTION,
			path: "/popular",
			locale,
		});
	},
	component: PopularPage,
});

function PopularPage() {
	const { posts } = Route.useLoaderData();
	const { messages } = useI18n();

	return (
		<>
			<main
				id="main-content"
				className="min-h-screen bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8"
			>
				<section className="mx-auto w-full max-w-[1440px]">
					<PostsGrid posts={posts} heading={messages.home.browseByTag} />
				</section>
			</main>
			<Footer />
		</>
	);
}
