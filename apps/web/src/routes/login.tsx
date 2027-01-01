import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	AUTH_SESSION_QUERY_KEY,
	type AuthSessionState,
	authSessionQueryOptions,
	sanitizeReturnTo,
} from "@/lib/auth-client";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE, withLocaleQuery } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getSessionServerFn } from "@/lib/server-api";
import LoginClient from "@/login/LoginClient";

type LoginSearch = {
	error?: string;
	returnTo?: string;
};

export const Route = createFileRoute("/login")({
	validateSearch: (search: Record<string, unknown>): LoginSearch => {
		const error = typeof search.error === "string" ? search.error : undefined;
		const returnTo =
			typeof search.returnTo === "string"
				? search.returnTo
				: typeof search.callbackUrl === "string"
					? search.callbackUrl
					: undefined;
		return {
			...(error ? { error } : {}),
			...(returnTo ? { returnTo } : {}),
		};
	},
	beforeLoad: ({ context, search }) => {
		const existing = context.queryClient.getQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY);
		if (existing?.authenticated && existing.user?.id) {
			const locale = context.locale ?? DEFAULT_LOCALE;
			const target = sanitizeReturnTo(search.returnTo, "/profile/me");
			throw redirect({
				href: withLocaleQuery(target, locale),
				replace: true,
			});
		}
	},
	loader: async ({ context }) => {
		const existing = context.queryClient.getQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY);
		if (!existing?.providersLoaded) {
			if (typeof window === "undefined") {
				const session = await getSessionServerFn({
					data: { includeProviders: true },
				});
				context.queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
			} else {
				await context.queryClient.fetchQuery({
					...authSessionQueryOptions(),
					staleTime: 0,
				});
			}
		}
		return { locale: context.locale ?? DEFAULT_LOCALE };
	},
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
	component: LoginRouteComponent,
});

function LoginRouteComponent() {
	const { error, returnTo } = Route.useSearch();
	return <LoginClient oauthError={error} returnTo={returnTo} />;
}
