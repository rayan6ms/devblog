import { Link } from "@tanstack/react-router";
import { type AnchorHTMLAttributes, forwardRef } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { isExternalHref, withLocaleQuery } from "@/lib/i18n-shared";

type LocalizedLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
	href: string;
};

const RelativeLocalizedLink = forwardRef<HTMLAnchorElement, LocalizedLinkProps>(
	function RelativeLocalizedLink({ href, ...props }, ref) {
		const { localizeHref } = useLocaleNavigation();
		const localized = localizeHref(href);

		return <Link ref={ref} to={localized as string} {...props} />;
	},
);

const LocalizedLink = forwardRef<HTMLAnchorElement, LocalizedLinkProps>(function LocalizedLink(
	{ href, ...props },
	ref,
) {
	const { locale } = useI18n();

	if (href.startsWith("?") || href.startsWith("#")) {
		return <RelativeLocalizedLink ref={ref} href={href} {...props} />;
	}

	if (isExternalHref(href)) {
		return <a ref={ref} href={href} {...props} />;
	}

	const localized = withLocaleQuery(href, locale);
	return <Link ref={ref} to={localized as string} {...props} />;
});

export default LocalizedLink;
