"use client";

import Image from "@/components/AppImage";
import slugify from "slugify";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getPostHref, type IPost } from "@/lib/posts-client";
import Popover from "./Popover";

interface RecommendedItemProps {
	post: IPost;
	addSeparation?: boolean;
	section?: boolean;
}

export default function RecommendedItem({
	post,
	addSeparation,
}: RecommendedItemProps) {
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
			className={`group flex min-h-[92px] w-full items-center rounded-xl transition-colors duration-300 hover:bg-[#1d2026] ${addSeparation ? "mt-5" : ""}`}
		>
			<div className="flex min-w-0 flex-1 flex-col justify-center pr-4">
				<div className="flex items-center justify-between gap-2">
					<button
						type="button"
						onClick={(e) => handleRouteButtonClick(e, `/tag?selected=${tagId}`)}
						className="text-xs tracking-[.06em] leading-5 w-fit font-sans text-zinc-400 hover:text-purpleContrast uppercase transition-all ease-in-out duration-300"
					>
						{mainTag}
					</button>
					<Popover post={post} iconSize="lg" />
				</div>
				<h3
					className="mt-1 w-full text-lg font-sans font-semibold leading-6 line-clamp-2"
					title={title}
				>
					{title}
				</h3>
			</div>
			<div className="relative flex h-[92px] w-[92px] shrink-0 overflow-hidden rounded-lg border border-zinc-700/50">
				<Image
					src={image}
					alt={imageAlt}
					fill
					sizes="320px"
					quality={90}
					className="w-full h-full rounded-lg object-cover transform group-hover:scale-110 transition-transform group-hover:duration-1000 duration-1000 ease-out"
				/>
			</div>
		</LocalizedLink>
	);
}
