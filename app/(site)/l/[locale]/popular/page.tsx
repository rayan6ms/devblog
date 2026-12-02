import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import PostsGrid from "@/components/PostsGrid";
import { getMessages } from "@/lib/i18n";
import { resolveLocale } from "@/lib/i18n-shared";
import { getPostCatalog } from "@/lib/posts";

export const revalidate = 300;

export default async function PopularPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const messages = getMessages(locale);
	const { posts } = await getPostCatalog({ sort: "popular", locale });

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
