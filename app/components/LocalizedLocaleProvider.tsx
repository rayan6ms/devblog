"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n-shared";

const EnLocaleProvider = dynamic(() => import("./locale-providers/en"));
const PtBrLocaleProvider = dynamic(() => import("./locale-providers/pt-BR"));
const EsLocaleProvider = dynamic(() => import("./locale-providers/es"));
const DeLocaleProvider = dynamic(() => import("./locale-providers/de"));
const RuLocaleProvider = dynamic(() => import("./locale-providers/ru"));
const FrLocaleProvider = dynamic(() => import("./locale-providers/fr"));
const JaLocaleProvider = dynamic(() => import("./locale-providers/ja"));

export default function LocalizedLocaleProvider({
	children,
	locale,
}: {
	children: ReactNode;
	locale: Locale;
}) {
	switch (locale) {
		case "pt-BR":
			return <PtBrLocaleProvider>{children}</PtBrLocaleProvider>;
		case "es":
			return <EsLocaleProvider>{children}</EsLocaleProvider>;
		case "de":
			return <DeLocaleProvider>{children}</DeLocaleProvider>;
		case "ru":
			return <RuLocaleProvider>{children}</RuLocaleProvider>;
		case "fr":
			return <FrLocaleProvider>{children}</FrLocaleProvider>;
		case "ja":
			return <JaLocaleProvider>{children}</JaLocaleProvider>;
		default:
			return <EnLocaleProvider>{children}</EnLocaleProvider>;
	}
}
