import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead, SITE_DESCRIPTION } from "@/lib/seo";
import PlaygroundClient from "@/playground/PlaygroundClient";

export const Route = createFileRoute("/playground")({
	staleTime: Number.POSITIVE_INFINITY,
	preloadStaleTime: Number.POSITIVE_INFINITY,
	head: ({ match }) => {
		const locale = match.context.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		const pageHead = buildPageHead({
			title: messages?.common.playground ?? "Playground",
			description: messages?.playgroundPage.description ?? SITE_DESCRIPTION,
			path: "/playground",
			locale,
		});
		pageHead.links.push({
			rel: "preload",
			as: "image",
			href: "/playground/chess.webp",
			type: "image/webp",
			fetchPriority: "high",
		} as (typeof pageHead.links)[number]);
		return pageHead;
	},
	component: PlaygroundPage,
});

function PlaygroundPage() {
	return <PlaygroundClient />;
}
