/** @type {import('next').NextConfig} */
const remotePatterns = [
	{
		protocol: "https",
		hostname: "avatars.githubusercontent.com",
		port: "",
		pathname: "/**",
	},
	{
		protocol: "https",
		hostname: "lh3.googleusercontent.com",
		port: "",
		pathname: "/**",
	},
	{
		protocol: "https",
		hostname: "**.public.blob.vercel-storage.com",
		port: "",
		pathname: "/**",
	},
];

const CANONICAL_LOCALE_REGEX = "(?<locale>en|pt-BR|es|de|ru|fr|ja)";
const SUBPATH_SOURCE =
	"/:path((?!api(?:/|$)|_next(?:/|$)|l(?:/|$)|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|feed\\.xml$|opengraph-image$|twitter-image$|.*\\.[^/]+$).+)";

const LOCALE_ALIAS_REWRITES = [
	{ pattern: "(?:pt|pt-br|pt_br|PT|PT-BR)", target: "pt-BR" },
	{ pattern: "(?:en-us|en-US|EN|EN-US)", target: "en" },
	{ pattern: "(?:es-es|es-ES|ES)", target: "es" },
	{ pattern: "(?:de-de|de-DE|DE)", target: "de" },
	{ pattern: "(?:ru-ru|ru-RU|RU)", target: "ru" },
	{ pattern: "(?:fr-fr|fr-FR|FR)", target: "fr" },
	{ pattern: "(?:ja-jp|ja-JP|JA)", target: "ja" },
];

const nextConfig = {
	images: {
		qualities: [75, 90],
		remotePatterns,
	},
	async rewrites() {
		return {
			beforeFiles: [
				// 1. Explicit canonical ?lang= query parameter
				{
					source: "/",
					has: [
						{ type: "query", key: "lang", value: CANONICAL_LOCALE_REGEX },
					],
					destination: "/l/:locale",
				},
				{
					source: SUBPATH_SOURCE,
					has: [
						{ type: "query", key: "lang", value: CANONICAL_LOCALE_REGEX },
					],
					destination: "/l/:locale/:path",
				},
				// 2. Common ?lang= aliases (e.g. ?lang=pt, ?lang=pt-br)
				...LOCALE_ALIAS_REWRITES.flatMap(({ pattern, target }) => [
					{
						source: "/",
						has: [{ type: "query", key: "lang", value: pattern }],
						destination: `/l/${target}`,
					},
					{
						source: SUBPATH_SOURCE,
						has: [{ type: "query", key: "lang", value: pattern }],
						destination: `/l/${target}/:path`,
					},
				]),
				// 3. Saved devblog-locale cookie
				{
					source: "/",
					has: [
						{
							type: "cookie",
							key: "devblog-locale",
							value: CANONICAL_LOCALE_REGEX,
						},
					],
					destination: "/l/:locale",
				},
				{
					source: SUBPATH_SOURCE,
					has: [
						{
							type: "cookie",
							key: "devblog-locale",
							value: CANONICAL_LOCALE_REGEX,
						},
					],
					destination: "/l/:locale/:path",
				},
				// 4. Default locale fallback (English)
				{
					source: "/",
					destination: "/l/en",
				},
				{
					source: SUBPATH_SOURCE,
					destination: "/l/en/:path",
				},
			],
		};
	},
};

const withBundleAnalyzer = require("@next/bundle-analyzer")({
	enabled: process.env.ANALYZE === "true",
});

module.exports = withBundleAnalyzer(nextConfig);
