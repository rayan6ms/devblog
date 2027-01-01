import { memo } from "react";
import type { IconType } from "react-icons";
import { FaGithub, FaLinkedin, FaPaperPlane, FaRss, FaTwitter, FaYoutube } from "react-icons/fa6";
import { useI18n } from "./LocaleProvider";
import LocalizedLink from "./LocalizedLink";

const navLinks = [
	{ href: "/", key: "home" },
	{ href: "/recent", key: "recent" },
	{ href: "/trending", key: "trending" },
	{ href: "/tag", key: "tags" },
	{ href: "/about", key: "about" },
	{ href: "/playground", key: "playground" },
];

const socialLinks: { href: string; icon: IconType; label: string }[] = [
	{ href: "https://github.com/rayan6ms", icon: FaGithub, label: "GitHub" },
	{ href: "https://twitter.com/rayan6ms", icon: FaTwitter, label: "Twitter" },
	{
		href: "https://linkedin.com/in/rayan6ms",
		icon: FaLinkedin,
		label: "LinkedIn",
	},
	{ href: "https://youtube.com/@migole", icon: FaYoutube, label: "YouTube" },
	{
		href: "https://t.me/+d-L4_z7gQjg5ZWQx",
		icon: FaPaperPlane,
		label: "Telegram",
	},
];

const Footer = memo(function Footer() {
	const { messages } = useI18n();

	return (
		<footer className="border-t border-zinc-800/80 bg-lessDarkBg/65">
			<div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
				<div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
					<div className="flex flex-col gap-1.5">
						<LocalizedLink
							href="/"
							className="w-fit text-2xl leading-none font-somerton text-wheat transition-colors hover:text-zinc-100"
						>
							{messages.footer.title}
						</LocalizedLink>
						<p className="max-w-md text-sm leading-6 text-zinc-400">
							{messages.footer.description}
						</p>
					</div>

					<nav
						aria-label={messages.footer.navigate}
						className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-zinc-400"
					>
						{navLinks.map((item) => (
							<LocalizedLink
								key={item.href}
								href={item.href}
								className="transition-colors hover:text-wheat"
							>
								{messages.common[item.key as keyof typeof messages.common] as string}
							</LocalizedLink>
						))}
						<a
							href="/feed.xml"
							className="inline-flex items-center gap-1.5 transition-colors hover:text-wheat"
						>
							<FaRss className="h-3 w-3" aria-hidden="true" />
							<span>RSS</span>
						</a>
					</nav>

					<div className="flex items-center gap-1.5">
						{socialLinks.map(({ href, icon: Icon, label }) => (
							<a
								key={href}
								href={href}
								target="_blank"
								rel="noopener noreferrer"
								aria-label={label}
								title={label}
								className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-greyBg/60 text-zinc-300 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
							>
								<Icon className="h-4 w-4" aria-hidden="true" />
							</a>
						))}
					</div>
				</div>

				<div className="mt-6 flex flex-col gap-2 border-t border-zinc-800/70 pt-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
					<p>&copy; {new Date().getFullYear()} devblog.</p>
					<p>{messages.footer.closing}</p>
				</div>
			</div>
		</footer>
	);
});

export default Footer;
