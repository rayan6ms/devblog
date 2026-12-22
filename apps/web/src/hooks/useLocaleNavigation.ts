import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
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
	const navigate = useNavigate();
	const router = useRouter();
	const location = useLocation();
	const pathname = normalizeAppPathname(location.pathname);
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

	function push(href: string) {
		void navigate({ href: localizeHref(href) });
	}

	function replace(href: string) {
		void navigate({ href: localizeHref(href), replace: true });
	}

	function replaceWithLocale(
		href: string,
		nextLocale: Locale,
		_options?: unknown,
	) {
		persistLocaleCookie(nextLocale);
		void navigate({ href: localizeHref(href, nextLocale), replace: true }).then(
			() => router.invalidate(),
		);
	}

	return {
		locale,
		pathname,
		localizeHref,
		push,
		replace,
		replaceWithLocale,
	};
}
