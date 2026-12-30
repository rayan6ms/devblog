"use client";

import slugify from "slugify";
import Image from "@/components/AppImage";
import LocalizedLink from "@/components/LocalizedLink";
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

	return (
		<article
			className={`group relative flex min-h-[92px] w-full items-center rounded-xl transition-colors duration-200 hover:bg-[#1d2026] focus-within:ring-2 focus-within:ring-purpleContrast/60 ${addSeparation ? "mt-5" : ""}`}
		>
			<div className="flex min-w-0 flex-1 flex-col justify-center pr-4">
				<div className="flex items-center justify-between gap-2">
					<LocalizedLink
						href={`/tag?selected=${tagId}`}
						className="relative z-10 w-fit font-sans text-xs leading-5 tracking-[.06em] text-zinc-400 uppercase transition-colors duration-200 hover:text-wheat"
					>
						{mainTag}
					</LocalizedLink>
					<div className="relative z-20">
						<Popover post={post} iconSize="lg" />
					</div>
				</div>
				<h3
					className="mt-1 w-full font-sans text-lg font-semibold leading-6 text-wheat line-clamp-2"
					title={title}
				>
					<LocalizedLink
						href={getPostHref(post)}
						className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
					>
						{title}
					</LocalizedLink>
				</h3>
			</div>
			<div className="relative flex h-[92px] w-[92px] shrink-0 overflow-hidden rounded-lg border border-zinc-700/50">
				<Image
					src={image}
					alt={imageAlt}
					fill
					sizes="320px"
					quality={90}
					className="h-full w-full rounded-lg object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
				/>
			</div>
		</article>
	);
}
