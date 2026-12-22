import { createFileRoute } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import PostsGrid from "@/components/PostsGrid";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostCatalogServerFn } from "@/lib/server-api";

export const Route = createFileRoute("/popular")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const catalog = await getPostCatalogServerFn({
			data: { lang: locale, sort: "popular" },
		});
		return { locale, posts: catalog.posts };
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.home.browseByTag,
			description: messages.home.exploreDescription,
			path: "/popular",
			locale,
		});
	},
	component: PopularPage,
});

function PopularPage() {
	const { locale, posts } = Route.useLoaderData();
	const messages = getMessages(locale);

	return (
		<>
			<main className="min-h-screen bg-darkBg px-4 py-10 text-gray sm:px-6 lg:px-8">
				<section className="mx-auto grid w-full max-w-[1440px] grid-cols-1 grid-rows-[auto_1fr] gap-5">
					<PostsGrid posts={posts} heading={messages.home.browseByTag} />
				</section>
			</main>
			<Footer />
		</>
	);
}
