import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import RegisterClient from "@/register/RegisterClient";

export const Route = createFileRoute("/register")({
	loader: ({ context }) => ({ locale: context.locale ?? DEFAULT_LOCALE }),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.register.title,
			description: messages.register.title,
			path: "/register",
			locale,
			index: false,
		});
	},
	component: RegisterClient,
});
