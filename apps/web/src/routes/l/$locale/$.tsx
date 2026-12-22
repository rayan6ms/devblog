import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	DEFAULT_LOCALE,
	resolveLocale,
	withLocaleQuery,
} from "@/lib/i18n-shared";

export const Route = createFileRoute("/l/$locale/$")({
	beforeLoad: ({ params }) => {
		const locale = resolveLocale(params.locale) || DEFAULT_LOCALE;
		const rest = params._splat ? `/${params._splat}` : "/";
		throw redirect({
			href: withLocaleQuery(rest, locale),
			statusCode: 301,
		});
	},
});
