"use client";

import Image from "@/components/AppImage";
import slugify from "slugify";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getPostHref, type IPost } from "@/lib/posts-client";
import Popover from "./Popover";

type TrendingItemProps = {
	post: IPost;
	section?: boolean;
	addSeparation?: boolean;
};

export default function TrendingItem({
	post,
	section = false,
	addSeparation,
}: TrendingItemProps) {
	const { image, imageAlt, mainTag, title } = post;

	const tagId = slugify(mainTag, { lower: true, strict: true });
	const { push } = useLocaleNavigation();

	function handleRouteButtonClick(
		e: React.MouseEvent<HTMLButtonElement, MouseEvent>,
		path: string,
	) {
		e.preventDefault();
		e.stopPropagation();
		push(path);
	}

	return (
		<LocalizedLink
			href={getPostHref(post)}
			className={`group flex gap-4 transition-colors duration-300
        ${
					section
						? "w-full max-w-none items-center border-r border-zinc-700/70 pr-4 hover:bg-[#1d2026]/70"
						: "h-[112px] w-full items-center overflow-hidden rounded-[18px] border border-zinc-700/50 bg-greyBg/70 pr-3 shadow-lg shadow-zinc-950/10 hover:bg-[#1d2026]"
				}
        ${addSeparation ? "mt-5" : ""}`}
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
					quality={90}
					className={`w-full h-full object-cover transform group-hover:scale-110 transition-transform group-hover:duration-1000 duration-1000 ease-out ${
						section ? "rounded-lg" : "rounded-l-[18px]"
					}`}
					sizes="320px"
				/>
			</div>
			<div className="flex min-w-0 flex-1 flex-col justify-center py-2">
				<div className="flex items-center justify-between gap-2">
					<button
						type="button"
						onClick={(e) => handleRouteButtonClick(e, `/tag?selected=${tagId}`)}
						className="text-xs tracking-[.06em] leading-5 w-fit font-sans text-zinc-400 hover:text-purpleContrast uppercase transition-all ease-in-out duration-300"
					>
						{mainTag}
					</button>
					<Popover post={post} iconSize="lg" hoverBg="[#34373d]" />
				</div>
				<h3
					className={`mt-1 w-full break-words font-sans font-semibold line-clamp-2 ${
						section
							? "text-base leading-6 sm:text-lg"
							: "text-base leading-snug"
					}`}
					title={title}
				>
					{title}
				</h3>
			</div>
		</LocalizedLink>
	);
}
