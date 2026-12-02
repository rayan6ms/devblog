import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HomePageClient from "@/HomePageClient";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import { getHomePageCatalogs } from "@/lib/posts";
import { buildPageMetadata } from "@/lib/seo";

export const revalidate = 300;

type HomePageProps = {
	params: Promise<{ locale: string }>;
};

export async function generateMetadata({
	params,
}: HomePageProps): Promise<Metadata> {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale) || DEFAULT_LOCALE;
	const messages = getMessages(locale);

	return buildPageMetadata({
		title: messages.home.title,
		description: messages.home.description,
		path: "/",
		locale,
	});
}

export default async function HomePage({ params }: HomePageProps) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const { popular, recent, recommended, trending } =
		await getHomePageCatalogs(locale);

	return (
		<HomePageClient
			popularPosts={popular}
			recentPosts={recent}
			recommendedPosts={recommended}
			trendingPosts={trending}
		/>
	);
}
