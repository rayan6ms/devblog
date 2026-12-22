import { Link } from "@tanstack/react-router";
import { type AnchorHTMLAttributes, forwardRef } from "react";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { isExternalHref } from "@/lib/i18n-shared";

type LocalizedLinkProps = Omit<
	AnchorHTMLAttributes<HTMLAnchorElement>,
	"href"
> & {
	href: string;
};

const LocalizedLink = forwardRef<HTMLAnchorElement, LocalizedLinkProps>(
	function LocalizedLink({ href, ...props }, ref) {
		const { localizeHref } = useLocaleNavigation();
		const localized = localizeHref(href);

		if (isExternalHref(localized)) {
			return <a ref={ref} href={localized} {...props} />;
		}

		return <Link ref={ref} to={localized as string} {...props} />;
	},
);

export default LocalizedLink;
