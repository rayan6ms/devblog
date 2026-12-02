import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import { buildPageMetadata } from "@/lib/seo";

type EditPostLayoutProps = {
	children: ReactNode;
	params: Promise<{ locale: string; slug: string }>;
};

export async function generateMetadata({
	params,
}: EditPostLayoutProps): Promise<Metadata> {
	const { locale: rawLocale, slug } = await params;
	const locale = resolveLocale(rawLocale) || DEFAULT_LOCALE;
	const messages = getMessages(locale);

	return buildPageMetadata({
		title: messages.newPost.editPageTitle,
		description: messages.newPost.editPageDescription,
		path: `/post/${slug}/edit`,
		locale,
		index: false,
	});
}

export default function EditPostLayout({ children }: EditPostLayoutProps) {
	return children;
}
