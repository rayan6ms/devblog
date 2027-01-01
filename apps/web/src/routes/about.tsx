import { createFileRoute } from "@tanstack/react-router";
import AboutView from "@/about/AboutView";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";

export const Route = createFileRoute("/about")({
	staleTime: Number.POSITIVE_INFINITY,
	preloadStaleTime: Number.POSITIVE_INFINITY,
	loader: () => ({
		seed: Math.floor(Math.random() * 0x1_0000_0000),
	}),
	head: ({ match }) => {
		const locale = match.context.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.about ?? "About",
			description: messages?.about.description ?? SITE_DESCRIPTION,
			path: "/about",
			locale,
		});
	},
	component: AboutPage,
});

function AboutPage() {
	const { seed } = Route.useLoaderData();
	return <AboutView seed={seed} />;
}
