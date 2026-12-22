import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { loadMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";

const htmlLang = resolveLocale(document.documentElement.lang) ?? DEFAULT_LOCALE;

loadMessages(htmlLang).finally(() => {
	startTransition(() => {
		hydrateRoot(
			document,
			<StrictMode>
				<StartClient />
			</StrictMode>,
		);
	});
});
