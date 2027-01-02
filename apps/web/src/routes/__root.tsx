import "@fontsource-variable/ibm-plex-sans";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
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
import { isNotFoundMatches } from "@/lib/not-found";
import {
	DEFAULT_OG_IMAGE,
	DEFAULT_OG_IMAGE_ALT,
	getSiteUrl,
	SITE_DESCRIPTION,
	SITE_NAME,
	serializeJsonLd,
} from "@/lib/seo";
import { getRootBootstrapServerFn } from "@/lib/server-api";
import globalsCss from "@/styles/globals.css?url";

const Devtools = import.meta.env.DEV ? lazy(() => import("@/components/Devtools")) : null;

export type RootRouterContext = {
	queryClient: QueryClient;
	locale?: Locale;
};

export const Route = createRootRouteWithContext<RootRouterContext>()({
	validateSearch: (search: Record<string, unknown>): { lang?: string } => {
		const raw = typeof search.lang === "string" ? search.lang : undefined;
		return raw ? { lang: raw } : {};
	},
	beforeLoad: async ({ context, matches, search }) => {
		const langParam = typeof search?.lang === "string" ? search.lang : undefined;
		const isGlobalNotFound = isNotFoundMatches(matches);

		if (typeof window === "undefined") {
			const { locale: resolvedLocale, session } = await getRootBootstrapServerFn({
				data: {
					lang: langParam,
					skipRemoteSession: isGlobalNotFound,
				},
			});
			const locale = resolveLocale(resolvedLocale) || DEFAULT_LOCALE;
			await loadMessages(locale);
			if (session) {
				context.queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, session);
			}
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
			cachedSession || isGlobalNotFound
				? Promise.resolve(cachedSession)
				: context.queryClient.ensureQueryData(authSessionQueryOptions()),
		]);

		return {
			locale,
		};
	},
	headers: ({ matches }) => {
		if (isNotFoundMatches(matches)) {
			return {
				"Cache-Control": "private, no-cache",
			};
		}
		return undefined;
	},
	head: ({ match }) => {
		const siteUrl = getSiteUrl();
		const baseMeta = [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content:
					"width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
			},
		];
		const baseLinks = [
			{
				rel: "preload",
				href: "/fonts/SomertonDense-Regular.woff2",
				as: "font",
				type: "font/woff2",
				crossOrigin: "anonymous" as const,
			},
			{ rel: "stylesheet", href: globalsCss },
			{ rel: "icon", href: "/favicon.ico" },
		];

		if (match._notFound) {
			const locale = match.context.locale ?? DEFAULT_LOCALE;
			const messages = getLoadedMessages(locale);
			return {
				meta: [
					...baseMeta,
					{ title: `404 | ${SITE_NAME}` },
					{ name: "description", content: messages.notFound.description },
					{ name: "application-name", content: SITE_NAME },
					{ name: "robots", content: "noindex, follow" },
				],
				links: baseLinks,
			};
		}

		return {
			meta: [
				...baseMeta,
				{ title: SITE_NAME },
				{ name: "description", content: SITE_DESCRIPTION },
				{ name: "application-name", content: SITE_NAME },
				{ property: "og:type", content: "website" },
				{ property: "og:site_name", content: SITE_NAME },
				{ property: "og:url", content: siteUrl },
				{ property: "og:title", content: SITE_NAME },
				{ property: "og:description", content: SITE_DESCRIPTION },
				{ property: "og:image", content: `${siteUrl}${DEFAULT_OG_IMAGE}` },
				{ property: "og:image:alt", content: DEFAULT_OG_IMAGE_ALT },
				{ name: "twitter:card", content: "summary_large_image" },
				{ name: "twitter:creator", content: "@rayan6ms" },
				{ name: "twitter:image", content: `${siteUrl}${DEFAULT_OG_IMAGE}` },
				{ name: "twitter:image:alt", content: DEFAULT_OG_IMAGE_ALT },
			],
			links: [
				...baseLinks,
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

function DevtoolsGate() {
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	if (!mounted || !Devtools) {
		return null;
	}

	return (
		<Suspense fallback={null}>
			<Devtools />
		</Suspense>
	);
}

function RootDocument() {
	const { locale: resolvedLocale } = Route.useRouteContext();
	const locale = resolvedLocale ?? DEFAULT_LOCALE;
	const messages = getLoadedMessages(locale);
	const isNotFound = useRouterState({
		select: (state) => isNotFoundMatches(state.matches),
	});

	const websiteJsonLdHtml = useMemo(() => {
		if (isNotFound) {
			return null;
		}
		const siteUrl = getSiteUrl();
		return serializeJsonLd({
			"@context": "https://schema.org",
			"@type": "WebSite",
			name: SITE_NAME,
			description: SITE_DESCRIPTION,
			url: siteUrl,
			inLanguage: locale,
			potentialAction: {
				"@type": "SearchAction",
				target: `${siteUrl}/search?q={search_term_string}`,
				"query-input": "required name=search_term_string",
			},
		});
	}, [isNotFound, locale]);

	return (
		<html lang={locale} data-scroll-behavior="smooth">
			<head>
				<HeadContent />
				{websiteJsonLdHtml ? (
					<script
						type="application/ld+json"
						dangerouslySetInnerHTML={{ __html: websiteJsonLdHtml }}
					/>
				) : null}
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
				{import.meta.env.DEV ? <DevtoolsGate /> : null}
				<Scripts />
			</body>
		</html>
	);
}
