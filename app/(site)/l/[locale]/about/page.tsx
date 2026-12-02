import { notFound } from "next/navigation";
import AboutView from "@/about/AboutView";
import { resolveLocale } from "@/lib/i18n-shared";

export default async function AboutPage({
	params,
}: {
	params: Promise<{ locale: string }>;
}) {
	const { locale: rawLocale } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	return <AboutView locale={locale} />;
}
