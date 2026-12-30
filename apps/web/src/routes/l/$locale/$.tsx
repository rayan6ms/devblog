import { createFileRoute, redirect } from "@tanstack/react-router";
import { sanitizeReturnTo } from "@/lib/auth-client";
import {
	DEFAULT_LOCALE,
	resolveLocale,
	withLocaleQuery,
} from "@/lib/i18n-shared";

export const Route = createFileRoute("/l/$locale/$")({
	beforeLoad: ({ params }) => {
		const locale = resolveLocale(params.locale) || DEFAULT_LOCALE;
		const stripped = (params._splat ?? "").replace(/^\/+/, "");
		const safePath = sanitizeReturnTo(stripped ? `/${stripped}` : "/", "/");
		throw redirect({
			href: withLocaleQuery(safePath, locale),
			statusCode: 301,
		});
	},
});
