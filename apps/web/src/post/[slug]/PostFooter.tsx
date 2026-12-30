import type { IconType } from "react-icons";
import { FaGithub, FaLinkedin, FaTwitter, FaYoutube } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { Locale } from "@/lib/i18n-shared";
import { type PostPageData, slugifyPostValue } from "@/lib/post-shared";

const SOCIAL_ICON_MAP: Record<string, { icon: IconType; label: string }> = {
	twitter: { icon: FaTwitter, label: "Twitter" },
	linkedin: { icon: FaLinkedin, label: "LinkedIn" },
	youtube: { icon: FaYoutube, label: "YouTube" },
	github: { icon: FaGithub, label: "GitHub" },
};

function getInitials(name: string) {
	return name
		.split(" ")
		.slice(0, 2)
		.map((part) => part.charAt(0).toUpperCase())
		.join("");
}

export default function PostFooter({
	post,
}: {
	post: PostPageData;
	locale?: Locale;
}) {
	const { messages } = useI18n();
	const relatedTopics = post.tags.slice(0, 2);
	const authorDescription = messages.post.authorDescription(
		post.author.name,
		post.mainTag,
		relatedTopics,
	);
	const authorSocials = Object.entries(post.author.socialLinks).filter(
		([, link]) => Boolean(link),
	);

	return (
		<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/85 p-5 shadow-lg shadow-zinc-950/10 sm:p-6">
			<div className="rounded-[24px] border border-zinc-700/50 bg-darkBg/45 p-5">
				<div className="grid grid-cols-1 gap-5 sm:grid-cols-[80px_minmax(0,1fr)]">
					{post.author.profilePicture ? (
						<img
							src={post.author.profilePicture}
							alt={post.author.name}
							loading="lazy"
							decoding="async"
							className="h-20 w-20 rounded-[24px] border border-zinc-700/60 object-cover"
						/>
					) : (
						<div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[24px] border border-zinc-700/60 bg-greyBg/75 text-lg font-semibold text-wheat">
							{getInitials(post.author.name)}
						</div>
					)}

					<div className="min-w-0 self-center">
						<LocalizedLink
							href={`/profile/${post.author.slug}`}
							rel="author"
							className="block break-words text-2xl font-semibold text-zinc-100 transition-colors hover:text-wheat"
						>
							{post.author.name}
						</LocalizedLink>
					</div>

					<p className="break-words text-sm leading-7 text-zinc-400 sm:col-span-2">
						{authorDescription}
					</p>
				</div>

				<div className="mt-5 flex flex-wrap gap-2">
					<LocalizedLink
						className="rounded-full border border-zinc-700/60 bg-darkBg/60 px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300 transition-colors hover:border-zinc-500/70 hover:text-wheat"
						href={`/profile/${post.author.slug}`}
					>
						{messages.post.authorProfile}
					</LocalizedLink>
					<LocalizedLink
						className="rounded-full border border-zinc-700/60 bg-darkBg/60 px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300 transition-colors hover:border-zinc-500/70 hover:text-wheat"
						href={`/tag?selected=${slugifyPostValue(post.mainTag)}`}
					>
						{messages.post.moreIn(post.mainTag)}
					</LocalizedLink>
				</div>

				{authorSocials.length > 0 ? (
					<div className="mt-6 flex flex-wrap gap-3">
						{authorSocials.map(([provider, link]) => {
							const social = SOCIAL_ICON_MAP[provider];
							if (!social || !link) {
								return null;
							}
							const Icon = social.icon;

							return (
								<a
									key={provider}
									href={link}
									target="_blank"
									rel="noreferrer"
									aria-label={social.label}
									title={social.label}
									className="group flex rounded-2xl border border-zinc-700/60 bg-darkBg/60 p-3 transition-colors hover:border-zinc-500/70"
								>
									<Icon
										aria-hidden="true"
										className="text-base text-wheat transition-colors group-hover:text-purpleContrast"
									/>
								</a>
							);
						})}
					</div>
				) : null}
			</div>
		</section>
	);
}
