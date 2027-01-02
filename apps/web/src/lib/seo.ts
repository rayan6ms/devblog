import {
	DEFAULT_LOCALE,
	getIntlLocale,
	LOCALES,
	LOCALE_QUERY_PARAM,
	type Locale,
} from "@/lib/i18n-shared";

export const SITE_NAME = "DevBlog";
export const SITE_DESCRIPTION =
	"DevBlog is a personal software development blog with tutorials, opinions, frontend notes, and interactive side projects.";

export const DEFAULT_OG_IMAGE = "/og-image.png?v=2";
export const DEFAULT_OG_IMAGE_WIDTH = "1200";
export const DEFAULT_OG_IMAGE_HEIGHT = "630";
export const DEFAULT_OG_IMAGE_TYPE = "image/png";
export const DEFAULT_OG_IMAGE_ALT =
	"DevBlog — Posts about frontend development, UI, and small side projects.";

function normalizeSiteUrl(value?: string | null) {
	if (!value) {
		return null;
	}
	const trimmed = value.trim();
	if (!trimmed) {
		return null;
	}
	const withProtocol = /^https?:\/\//i.test(trimmed)
		? trimmed
		: trimmed.includes("localhost") || trimmed.startsWith("127.0.0.1")
			? `http://${trimmed}`
			: `https://${trimmed}`;
	try {
		return new URL(withProtocol).origin;
	} catch {
		return null;
	}
}

export function getSiteUrl() {
	if (typeof window !== "undefined") {
		return window.location.origin;
	}
	return (
		normalizeSiteUrl(process.env.SITE_URL) ||
		normalizeSiteUrl(process.env.VITE_SITE_URL) ||
		normalizeSiteUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
		normalizeSiteUrl(process.env.VERCEL_URL) ||
		"http://localhost:3000"
	);
}

function normalizePath(path: string) {
	return path.startsWith("/") ? path : `/${path}`;
}

export function buildLocalizedPath(path: string, locale: Locale) {
	const url = new URL(normalizePath(path), "http://localhost");
	if (locale !== DEFAULT_LOCALE) {
		url.searchParams.set(LOCALE_QUERY_PARAM, locale);
	}
	return `${url.pathname}${url.search}${url.hash}`;
}

export function buildLocalizedUrl(path: string, locale: Locale) {
	return new URL(buildLocalizedPath(path, locale), getSiteUrl()).toString();
}

export function resolveSeoImage(image?: string | null) {
	const value = image?.trim();
	if (!value || value.startsWith("data:")) {
		return DEFAULT_OG_IMAGE;
	}
	if (/^https?:\/\//i.test(value) || value.startsWith("/")) {
		return value;
	}
	return `/${value.replace(/^\/+/, "")}`;
}

export function resolveAbsoluteSeoImage(image?: string | null) {
	const normalized = resolveSeoImage(image);
	if (/^https?:\/\//i.test(normalized)) {
		return normalized;
	}
	return new URL(normalized, getSiteUrl()).toString();
}

export function serializeJsonLd(value: unknown) {
	return JSON.stringify(value).replace(/</g, "\\u003c");
}

export type PageHeadOptions = {
	title?: string;
	description: string;
	path: string;
	locale: Locale;
	index?: boolean;
	type?: "website" | "article" | "profile";
	image?: string | null;
	keywords?: string[];
};

export function buildPageHead({
	title,
	description,
	path,
	locale,
	index = true,
	type = "website",
	image,
	keywords,
}: PageHeadOptions) {
	const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
	const trimmedImage = image?.trim();
	const usesDefaultImage = !trimmedImage || trimmedImage.startsWith("data:");
	const absoluteImage = resolveAbsoluteSeoImage(usesDefaultImage ? DEFAULT_OG_IMAGE : trimmedImage);
	const imageAlt = usesDefaultImage ? DEFAULT_OG_IMAGE_ALT : title || SITE_NAME;
	const canonicalUrl = buildLocalizedUrl(path, locale);

	const meta = [
		{ title: fullTitle },
		{ name: "description", content: description },
		{
			name: "robots",
			content: index ? "index, follow" : "noindex, follow",
		},
		...(keywords?.length ? [{ name: "keywords", content: keywords.join(", ") }] : []),
		{ property: "og:type", content: type },
		{ property: "og:site_name", content: SITE_NAME },
		{ property: "og:title", content: title || SITE_NAME },
		{ property: "og:description", content: description },
		{ property: "og:url", content: canonicalUrl },
		{ property: "og:locale", content: getIntlLocale(locale).replace("-", "_") },
		{ property: "og:image", content: absoluteImage },
		...(absoluteImage.startsWith("https://")
			? [{ property: "og:image:secure_url", content: absoluteImage }]
			: []),
		...(usesDefaultImage
			? [
					{ property: "og:image:type", content: DEFAULT_OG_IMAGE_TYPE },
					{ property: "og:image:width", content: DEFAULT_OG_IMAGE_WIDTH },
					{ property: "og:image:height", content: DEFAULT_OG_IMAGE_HEIGHT },
				]
			: []),
		{ property: "og:image:alt", content: imageAlt },
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:title", content: title || SITE_NAME },
		{ name: "twitter:description", content: description },
		{ name: "twitter:creator", content: "@rayan6ms" },
		{ name: "twitter:image", content: absoluteImage },
		{ name: "twitter:image:alt", content: imageAlt },
	];

	const links = [
		{ rel: "canonical", href: canonicalUrl },
		{
			rel: "alternate",
			hrefLang: "x-default",
			href: new URL(normalizePath(path), getSiteUrl()).toString(),
		},
		...LOCALES.map((entry) => ({
			rel: "alternate",
			hrefLang: getIntlLocale(entry),
			href: buildLocalizedUrl(path, entry),
		})),
	];

	return { meta, links };
}
