import { createFileRoute } from "@tanstack/react-router";
import {
	AUTH_SESSION_QUERY_KEY,
	type AuthSessionState,
	authSessionQueryOptions,
} from "@/lib/auth-client";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getSessionServerFn } from "@/lib/server-api";
import RegisterClient from "@/register/RegisterClient";

type RegisterSearch = {
	returnTo?: string;
};

export const Route = createFileRoute("/register")({
	validateSearch: (search: Record<string, unknown>): RegisterSearch => {
		const returnTo =
			typeof search.returnTo === "string"
				? search.returnTo
				: typeof search.callbackUrl === "string"
					? search.callbackUrl
					: undefined;
		return returnTo ? { returnTo } : {};
	},
	loader: async ({ context }) => {
		const existing = context.queryClient.getQueryData<AuthSessionState>(
			AUTH_SESSION_QUERY_KEY,
		);
		if (!existing?.providersLoaded) {
			if (typeof window === "undefined") {
				const session = await getSessionServerFn({
					data: { includeProviders: true },
				});
				context.queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
			} else {
				await context.queryClient.fetchQuery(authSessionQueryOptions());
			}
		}
		return { locale: context.locale ?? DEFAULT_LOCALE };
	},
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
	component: RegisterRouteComponent,
});

function RegisterRouteComponent() {
	const { returnTo } = Route.useSearch();
	return <RegisterClient returnTo={returnTo} />;
}
