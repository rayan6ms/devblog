import type { IconType } from "react-icons";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getOAuthStartUrl } from "@/lib/auth-client";

type SocialAuthButtonProps = {
	provider: "github" | "google";
	icon: IconType;
	bgColor: string;
	hoverBgColor: string;
	callbackUrl?: string;
};

export default function SocialAuthButton({
	provider,
	icon: Icon,
	bgColor,
	hoverBgColor,
	callbackUrl = "/profile/me",
}: SocialAuthButtonProps) {
	const { localizeHref } = useLocaleNavigation();

	return (
		<a
			href={getOAuthStartUrl(provider, localizeHref(callbackUrl))}
			className={`flex h-12 w-full items-center justify-center rounded-2xl shadow-md ${bgColor} ${hoverBgColor} text-white transition-colors duration-300`}
			aria-label={`Continue with ${provider}`}
		>
			<Icon />
		</a>
	);
}
