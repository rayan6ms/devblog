import { createFileRoute } from "@tanstack/react-router";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import RegisterClient from "@/register/RegisterClient";

export const Route = createFileRoute("/register")({
	loader: ({ context }) => ({ locale: context.locale ?? DEFAULT_LOCALE }),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.register.title ?? "Register",
			description: messages?.register.title ?? "Create a DevBlog account",
			path: "/register",
			locale,
			index: false,
		});
	},
	component: RegisterClient,
});
