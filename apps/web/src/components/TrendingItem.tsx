import { memo } from "react";
import Image from "@/components/AppImage";
import LocalizedLink from "@/components/LocalizedLink";
import type { HomeCompactPost } from "@/home/types";
import Popover from "./Popover";

type TrendingItemProps = {
	post: HomeCompactPost;
	section?: boolean;
	addSeparation?: boolean;
};

const TrendingItem = memo(function TrendingItem({
	post,
	section = false,
	addSeparation,
}: TrendingItemProps) {
	const { image, imageAlt, mainTag, tagSlug, title, postHref } = post;

	return (
		<article
			className={`group relative flex gap-4 transition-colors duration-200 focus-within:ring-2 focus-within:ring-purpleContrast/60 ${
				section
					? "w-full max-w-none items-center rounded-xl border-r border-zinc-700/70 pr-4 hover:bg-[#1d2026]/70"
					: "h-[112px] w-full items-center rounded-[18px] border border-zinc-700/50 bg-greyBg/70 pr-3 shadow-lg shadow-zinc-950/10 hover:border-zinc-600/80 hover:bg-[#1d2026]"
			} ${addSeparation ? "mt-5" : ""}`}
		>
			<div
				className={`relative flex shrink-0 overflow-hidden ${
					section
						? "h-[96px] w-[96px] rounded-lg border border-zinc-700/50 sm:h-[108px] sm:w-[108px]"
						: "h-full w-[112px] rounded-l-[18px] border-r border-zinc-700/50 sm:w-[124px]"
				}`}
			>
				<Image
					src={image}
					alt={imageAlt}
					fill
					width={section ? 108 : 124}
					height={section ? 108 : 112}
					className={`h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100 ${
						section ? "rounded-lg" : "rounded-l-[18px]"
					}`}
				/>
			</div>
			<div className="flex min-w-0 flex-1 flex-col justify-center py-2">
				<div className="flex items-center justify-between gap-2">
					<LocalizedLink
						href={`/tag?selected=${tagSlug}`}
						className="relative z-10 w-fit font-sans text-xs leading-5 tracking-[.06em] text-zinc-400 uppercase transition-colors duration-200 hover:text-wheat"
					>
						{mainTag}
					</LocalizedLink>
					<div className="relative z-20">
						<Popover post={post} iconSize="lg" hoverBg="[#34373d]" />
					</div>
				</div>
				<h3
					className={`mt-1 w-full break-words font-sans font-semibold text-wheat line-clamp-2 ${
						section ? "text-base leading-6 sm:text-lg" : "text-base leading-snug"
					}`}
					title={title}
				>
					<LocalizedLink
						href={postHref}
						className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
					>
						{title}
					</LocalizedLink>
				</h3>
			</div>
		</article>
	);
});

export default TrendingItem;
