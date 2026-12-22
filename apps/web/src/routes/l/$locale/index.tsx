import { createFileRoute, redirect } from "@tanstack/react-router";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";

export const Route = createFileRoute("/l/$locale/")({
	beforeLoad: ({ params }) => {
		const locale = resolveLocale(params.locale) || DEFAULT_LOCALE;
		throw redirect({
			to: "/",
			search: locale !== DEFAULT_LOCALE ? { lang: locale } : {},
			statusCode: 301,
		});
	},
});
