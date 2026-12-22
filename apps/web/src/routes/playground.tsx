import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import PlaygroundClient from "@/playground/PlaygroundClient";

export const Route = createFileRoute("/playground")({
	ssr: false,
	head: () => {
		const messages = getMessages(DEFAULT_LOCALE);
		return buildPageHead({
			title: messages.common.playground,
			description: messages.playgroundPage.description,
			path: "/playground",
			locale: DEFAULT_LOCALE,
		});
	},
	component: PlaygroundPage,
});

function PlaygroundPage() {
	return <PlaygroundClient />;
}
