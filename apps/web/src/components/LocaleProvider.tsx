"use client";

import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
} from "react";
import {
	LOCALE_QUERY_PARAM,
	type Locale,
	persistLocaleCookie,
	resolveLocale,
} from "@/lib/i18n-shared";
import type { MessageDictionary } from "@/lib/messages/en";

type LocaleContextValue = {
	locale: Locale;
	messages: MessageDictionary;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export default function LocaleProvider({
	children,
	locale,
	messages,
}: {
	children: ReactNode;
	locale: Locale;
	messages: MessageDictionary;
}) {
	useEffect(() => {
		if (typeof window === "undefined") {
			return;
		}

		const queryLocale = resolveLocale(
			new URLSearchParams(window.location.search).get(LOCALE_QUERY_PARAM),
		);
		if (queryLocale) {
			persistLocaleCookie(queryLocale);
		}
	}, [locale]);

	const value = useMemo(
		() => ({
			locale,
			messages,
		}),
		[locale, messages],
	);

	return (
		<LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
	);
}

export function useI18n() {
	const context = useContext(LocaleContext);

	if (!context) {
		throw new Error("useI18n must be used within LocaleProvider.");
	}

	return context;
}
