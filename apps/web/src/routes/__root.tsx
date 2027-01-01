import "@fontsource-variable/ibm-plex-sans";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import NavBar from "@/components/NavBar";
import NotFoundView from "@/components/NotFoundView";
import {
	AUTH_SESSION_QUERY_KEY,
	type AuthSessionState,
	authSessionQueryOptions,
} from "@/lib/auth-client";
import { getLoadedMessages, loadMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale, resolveLocale } from "@/lib/i18n-shared";
import { getSiteUrl, SITE_DESCRIPTION, SITE_NAME, serializeJsonLd } from "@/lib/seo";
import { getSessionServerFn, resolveRequestLocaleServerFn } from "@/lib/server-api";
import globalsCss from "@/styles/globals.css?url";

const Devtools = lazy(() => import("@/components/Devtools"));

export type RootRouterContext = {
	queryClient: QueryClient;
	locale?: Locale;
};

export const Route = createRootRouteWithContext<RootRouterContext>()({
	validateSearch: (search: Record<string, unknown>): { lang?: string } => {
		const raw = typeof search.lang === "string" ? search.lang : undefined;
		return raw ? { lang: raw } : {};
	},
	beforeLoad: async ({ context, search }) => {
		const langParam = typeof search?.lang === "string" ? search.lang : undefined;

		if (typeof window === "undefined") {
			const [resolvedLocale, session] = await Promise.all([
				resolveRequestLocaleServerFn({ data: { lang: langParam } }),
				getSessionServerFn(),
			]);
			const locale = resolveLocale(resolvedLocale) || DEFAULT_LOCALE;
			await loadMessages(locale);
			context.queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
			return {
				locale,
			};
		}

		// Client navigation: resolve locale synchronously and reuse cached session (0ms, no RPC).
		const cookieMatch = document.cookie
			.split(";")
			.map((part) => part.trim())
			.find((part) => part.startsWith(`${LOCALE_COOKIE}=`));
		const cookieLocale = cookieMatch
			? decodeURIComponent(cookieMatch.slice(LOCALE_COOKIE.length + 1))
			: undefined;
		const locale =
			resolveLocale(langParam) ||
			resolveLocale(cookieLocale) ||
			resolveLocale(document.documentElement.lang) ||
			DEFAULT_LOCALE;

		const cachedSession =
			context.queryClient.getQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY);
		await Promise.all([
			loadMessages(locale),
			cachedSession
				? Promise.resolve(cachedSession)
				: context.queryClient.ensureQueryData(authSessionQueryOptions()),
		]);

		return {
			locale,
		};
	},
	head: () => {
		const siteUrl = getSiteUrl();
		return {
			meta: [
				{ charSet: "utf-8" },
				{
					name: "viewport",
					content:
						"width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
				},
				{ title: SITE_NAME },
				{ name: "description", content: SITE_DESCRIPTION },
				{ name: "application-name", content: SITE_NAME },
				{ property: "og:type", content: "website" },
				{ property: "og:site_name", content: SITE_NAME },
				{ property: "og:url", content: siteUrl },
				{ property: "og:title", content: SITE_NAME },
				{ property: "og:description", content: SITE_DESCRIPTION },
				{ property: "og:image", content: `${siteUrl}/og-image.png` },
				{ name: "twitter:card", content: "summary_large_image" },
				{ name: "twitter:creator", content: "@rayan6ms" },
				{ name: "twitter:image", content: `${siteUrl}/og-image.png` },
			],
			links: [
				{
					rel: "preload",
					href: "/fonts/SomertonDense-Regular.woff2",
					as: "font",
					type: "font/woff2",
					crossOrigin: "anonymous",
				},
				{ rel: "stylesheet", href: globalsCss },
				{ rel: "icon", href: "/favicon.ico" },
				{
					rel: "alternate",
					type: "application/rss+xml",
					title: `${SITE_NAME} RSS Feed`,
					href: "/feed.xml",
				},
			],
		};
	},
	notFoundComponent: NotFoundView,
	component: RootDocument,
});

function RootDocument() {
	const { locale: resolvedLocale } = Route.useRouteContext();
	const locale = resolvedLocale ?? DEFAULT_LOCALE;
	const messages = getLoadedMessages(locale);
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	const websiteJsonLd = {
		"@context": "https://schema.org",
		"@type": "WebSite",
		name: SITE_NAME,
		description: SITE_DESCRIPTION,
		url: getSiteUrl(),
		inLanguage: locale,
		potentialAction: {
			"@type": "SearchAction",
			target: `${getSiteUrl()}/search?q={search_term_string}`,
			"query-input": "required name=search_term_string",
		},
	};

	return (
		<html lang={locale} data-scroll-behavior="smooth">
			<head>
				<HeadContent />
				<script
					type="application/ld+json"
					dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
				/>
			</head>
			<body className="font-sans">
				<LocaleProvider locale={locale} messages={messages}>
					<HotkeysProvider>
						<a
							href="#main-content"
							className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-xl focus:border focus:border-purpleContrast/60 focus:bg-lessDarkBg focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-wheat focus:shadow-xl"
						>
							{messages.nav.skipToContent}
						</a>
						<NavBar />
						<Outlet />
					</HotkeysProvider>
				</LocaleProvider>
				{import.meta.env.DEV && mounted ? (
					<Suspense fallback={null}>
						<Devtools />
					</Suspense>
				) : null}
				<Scripts />
			</body>
		</html>
	);
}
