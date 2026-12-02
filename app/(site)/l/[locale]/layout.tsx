import "@/globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import AuthProvider from "@/components/AuthProvider";
import Header from "@/components/Header";
import LocalizedLocaleProvider from "@/components/LocalizedLocaleProvider";
import NavBar from "@/components/NavBar";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import {
	getMetadataBase,
	getSiteUrl,
	SITE_DESCRIPTION,
	SITE_NAME,
	serializeJsonLd,
} from "@/lib/seo";

const ibmPlexSans = IBM_Plex_Sans({
	subsets: ["latin", "latin-ext", "cyrillic"],
	weight: ["400", "500", "600", "700"],
	variable: "--font-ibm-plex-sans",
	display: "swap",
});
const somerton = localFont({
	src: "../../../SomertonDense-Regular.otf",
	variable: "--font-somerton",
	display: "swap",
});

export const metadata: Metadata = {
	metadataBase: getMetadataBase(),
	title: {
		default: SITE_NAME,
		template: `%s | ${SITE_NAME}`,
	},
	description: SITE_DESCRIPTION,
	applicationName: SITE_NAME,
	category: "technology",
	alternates: {
		types: {
			"application/rss+xml": [
				{
					url: "/feed.xml",
					title: `${SITE_NAME} RSS Feed`,
				},
			],
		},
	},
	openGraph: {
		type: "website",
		url: getSiteUrl(),
		siteName: SITE_NAME,
		title: SITE_NAME,
		description: SITE_DESCRIPTION,
		images: ["/opengraph-image"],
	},
	twitter: {
		card: "summary_large_image",
		title: SITE_NAME,
		description: SITE_DESCRIPTION,
		creator: "@rayan6ms",
		images: ["/twitter-image"],
	},
};

export function generateStaticParams() {
	return [{ locale: DEFAULT_LOCALE }];
}

export default async function LocaleRootLayout({
	children,
	params,
}: {
	children: ReactNode;
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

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
				<script
					type="application/ld+json"
					dangerouslySetInnerHTML={{
						__html: serializeJsonLd(websiteJsonLd),
					}}
				/>
			</head>
			<body
				className={`${ibmPlexSans.className} ${ibmPlexSans.variable} ${somerton.variable}`}
			>
				<LocalizedLocaleProvider locale={locale}>
					<AuthProvider>
						<Header />
						<NavBar />
						{children}
					</AuthProvider>
				</LocalizedLocaleProvider>
				<Analytics />
				<SpeedInsights />
			</body>
		</html>
	);
}
