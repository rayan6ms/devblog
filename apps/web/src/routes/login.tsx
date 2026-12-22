import { createFileRoute } from "@tanstack/react-router";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import LoginClient from "@/login/LoginClient";

export const Route = createFileRoute("/login")({
	loader: ({ context }) => ({ locale: context.locale ?? DEFAULT_LOCALE }),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.common.login,
			description: messages.login.title,
			path: "/login",
			locale,
			index: false,
		});
	},
	component: LoginClient,
});
