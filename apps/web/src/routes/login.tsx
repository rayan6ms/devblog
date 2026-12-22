import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import LoginClient from "@/login/LoginClient";

export const Route = createFileRoute("/login")({
	loader: ({ context }) => ({ locale: context.locale ?? DEFAULT_LOCALE }),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.common.login ?? "Login",
			description: messages?.login.title ?? "Login to DevBlog",
			path: "/login",
			locale,
			index: false,
		});
	},
	component: LoginClient,
});
