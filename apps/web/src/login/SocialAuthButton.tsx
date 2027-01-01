import { memo } from "react";
import type { IconType } from "react-icons";
import { useI18n } from "@/components/LocaleProvider";
import { getOAuthStartUrl } from "@/lib/auth-client";
import { withLocaleQuery } from "@/lib/i18n-shared";

type SocialAuthButtonProps = {
	provider: "github" | "google";
	icon: IconType;
	bgColor: string;
	hoverBgColor: string;
	callbackUrl?: string;
};

const SocialAuthButton = memo(function SocialAuthButton({
	provider,
	icon: Icon,
	bgColor,
	hoverBgColor,
	callbackUrl = "/profile/me",
}: SocialAuthButtonProps) {
	const { locale } = useI18n();
	const localizedCallback = withLocaleQuery(callbackUrl, locale);

	return (
		<a
			href={getOAuthStartUrl(provider, localizedCallback)}
			className={`flex h-12 w-full items-center justify-center rounded-2xl shadow-md ${bgColor} ${hoverBgColor} text-white transition-colors duration-300`}
			aria-label={`Continue with ${provider}`}
		>
			<Icon aria-hidden="true" />
		</a>
	);
});

export default SocialAuthButton;
