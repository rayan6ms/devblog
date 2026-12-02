import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import { buildPageMetadata } from "@/lib/seo";

type LocaleLayoutProps = {
	children: ReactNode;
	params: Promise<{ locale: string }>;
};

export async function generateMetadata({
	params,
}: LocaleLayoutProps): Promise<Metadata> {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale) || DEFAULT_LOCALE;
	const messages = getMessages(locale);

	return buildPageMetadata({
		title: messages.search.eyebrow,
		description: messages.search.description,
		path: "/search",
		locale,
		index: false,
	});
}

export default function SearchLayout({ children }: LocaleLayoutProps) {
	return children;
}
