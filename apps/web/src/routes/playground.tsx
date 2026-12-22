import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import PlaygroundClient from "@/playground/PlaygroundClient";

export const Route = createFileRoute("/playground")({
	ssr: false,
	head: ({ match }) => {
		const locale = match.context.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.playground ?? "Playground",
			description: messages?.playgroundPage.description ?? SITE_DESCRIPTION,
			path: "/playground",
			locale,
		});
	},
	component: PlaygroundPage,
});

function PlaygroundPage() {
	return <PlaygroundClient />;
}
