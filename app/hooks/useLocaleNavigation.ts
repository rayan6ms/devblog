"use client";

import { usePathname, useRouter } from "next/navigation";
import { useI18n } from "@/components/LocaleProvider";
import {
	type Locale,
	normalizeAppPathname,
	persistLocaleCookie,
	withLocaleQuery,
} from "@/lib/i18n-shared";

function buildRelativeHref(pathname: string, href: string, search: string) {
	if (href.startsWith("?")) {
		return `${pathname}${href}`;
	}

	if (href.startsWith("#")) {
		return `${pathname}${search}${href}`;
	}

	return href;
}

export function useLocaleNavigation() {
	const router = useRouter();
	const rawPathname = usePathname();
	const pathname = normalizeAppPathname(rawPathname);
	const { locale } = useI18n();

	function localizeHref(href: string, nextLocale = locale) {
		const currentSearch =
			href.startsWith("#") && typeof window !== "undefined"
				? window.location.search
				: "";

		return withLocaleQuery(
			buildRelativeHref(pathname, href, currentSearch),
			nextLocale,
		);
	}

	function push(href: string, options?: Parameters<typeof router.push>[1]) {
		router.push(localizeHref(href), options);
	}

	function replace(
		href: string,
		options?: Parameters<typeof router.replace>[1],
	) {
		router.replace(localizeHref(href), options);
	}

	function replaceWithLocale(
		href: string,
		nextLocale: Locale,
		options?: Parameters<typeof router.replace>[1],
	) {
		persistLocaleCookie(nextLocale);
		router.replace(localizeHref(href, nextLocale), options);
		router.refresh();
	}

	return {
		locale,
		localizeHref,
		push,
		replace,
		replaceWithLocale,
	};
}
