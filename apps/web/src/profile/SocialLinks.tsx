import { memo, useMemo } from "react";
import type { IconType } from "react-icons";
import { FaGithub, FaLinkedin, FaXTwitter, FaYoutube } from "react-icons/fa6";
import { isValidHttpUrl, type SocialProvider } from "@/lib/social-links";

type SocialLinkConfig = {
	key: SocialProvider;
	provider: string;
	icon: IconType;
	bgColor: string;
	hoverBgColor: string;
};

type SocialLink = SocialLinkConfig & {
	url: string;
};

type SocialLinksProps = {
	links: Record<string, string>;
};

const SOCIAL_LINK_CONFIG: readonly SocialLinkConfig[] = [
	{
		key: "linkedin",
		provider: "LinkedIn",
		icon: FaLinkedin,
		bgColor: "bg-blue-500/15 border-blue-400/30",
		hoverBgColor: "hover:bg-blue-500/25",
	},
	{
		key: "github",
		provider: "GitHub",
		icon: FaGithub,
		bgColor: "bg-zinc-800/80 border-zinc-600/40",
		hoverBgColor: "hover:bg-zinc-700/80",
	},
	{
		key: "youtube",
		provider: "YouTube",
		icon: FaYoutube,
		bgColor: "bg-red-500/15 border-red-400/30",
		hoverBgColor: "hover:bg-red-500/25",
	},
	{
		key: "twitter",
		provider: "X",
		icon: FaXTwitter,
		bgColor: "bg-zinc-800/80 border-zinc-600/45",
		hoverBgColor: "hover:bg-zinc-700/80",
	},
];

function SocialLinkItem({ link }: { link: SocialLink }) {
	const Icon = link.icon;

	return (
		<a
			href={link.url}
			className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium text-zinc-100 transition-colors duration-200 ${link.bgColor} ${link.hoverBgColor}`}
			target="_blank"
			rel="noopener noreferrer"
		>
			<Icon aria-hidden="true" className="h-3.5 w-3.5" />
			<span>{link.provider}</span>
		</a>
	);
}

const SocialLinks = memo(function SocialLinks({ links }: SocialLinksProps) {
	const active = useMemo(() => {
		const result: SocialLink[] = [];
		for (const config of SOCIAL_LINK_CONFIG) {
			const url = links[config.key];
			if (isValidHttpUrl(url)) {
				result.push({ ...config, url });
			}
		}
		return result;
	}, [links.github, links.linkedin, links.twitter, links.youtube]);

	if (active.length === 0) {
		return null;
	}

	return (
		<div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
			{active.map((link) => (
				<SocialLinkItem key={link.provider} link={link} />
			))}
		</div>
	);
});

export default SocialLinks;
