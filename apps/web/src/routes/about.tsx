import { createFileRoute } from "@tanstack/react-router";
import AboutView from "@/about/AboutView";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/about")({
	loader: ({ context }) => ({
		locale: context.locale ?? DEFAULT_LOCALE,
	}),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.common.about,
			description: messages.about.description,
			path: "/about",
			locale,
		});
	},
	component: AboutPage,
});

function AboutPage() {
	const { locale } = Route.useLoaderData();
	return <AboutView locale={locale} />;
}
