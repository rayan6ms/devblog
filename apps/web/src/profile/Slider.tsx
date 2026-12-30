"use client";

import type { IconType } from "react-icons";
import { FaBookmark, FaClock, FaEye, FaFileLines } from "react-icons/fa6";
import slugify from "slugify";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { ProfilePost } from "@/profile/types";

type SliderProps = {
	title: string;
	iconKey: "bookmarks" | "viewedPosts" | "drafts" | "pendingReview";
	items?: ProfilePost[] | null;
};

const icons: Record<SliderProps["iconKey"], IconType> = {
	viewedPosts: FaEye,
	bookmarks: FaBookmark,
	drafts: FaFileLines,
	pendingReview: FaClock,
};

function SliderItem({
	item,
	isPreview = false,
}: {
	item: ProfilePost;
	isPreview?: boolean;
}) {
	const { messages } = useI18n();
	const postHref = isPreview
		? `/post/${item.slug}/preview`
		: `/post/${item.slug}`;
	const tagHref = `/tag?selected=${slugify(item.mainTag, { lower: true, strict: true })}`;

	return (
		<article className="group relative w-[min(280px,calc(100vw-4.5rem))] shrink-0 rounded-[24px] border border-zinc-700/50 bg-greyBg/65 p-3 shadow-lg shadow-zinc-950/10 transition-colors duration-200 hover:border-zinc-500/80 hover:bg-greyBg/85 focus-within:ring-2 focus-within:ring-purpleContrast/60 sm:w-[280px]">
			<div className="relative flex h-40 flex-col justify-end overflow-hidden rounded-[20px] border border-zinc-700/40 bg-[radial-gradient(circle_at_top_left,rgba(103,79,248,0.35),transparent_56%),linear-gradient(180deg,rgba(52,56,64,0.35),rgba(23,25,29,0.95))] p-4">
				<p className="truncate text-xs uppercase tracking-[0.3em] text-zinc-500">
					{item.slug}
				</p>
				<h4 className="mt-3 line-clamp-2 break-words text-2xl font-somerton uppercase text-wheat">
					<LocalizedLink
						href={postHref}
						className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
					>
						{item.title}
					</LocalizedLink>
				</h4>
				<LocalizedLink
					href={tagHref}
					className="relative z-10 mt-4 w-fit rounded-full bg-darkBg/85 px-3 py-1 text-xs uppercase tracking-[0.12em] text-zinc-200 transition-colors hover:bg-purpleContrast hover:text-white"
				>
					{item.mainTag}
				</LocalizedLink>
			</div>

			<div className="pt-4">
				<p className="line-clamp-3 text-sm leading-7 text-zinc-300">
					{item.description || messages.common.noItemsYet}
				</p>
				{item.authorName ? (
					<p className="mt-3 text-xs uppercase tracking-[0.14em] text-zinc-500">
						{item.authorName}
					</p>
				) : null}
				<div className="mt-3 flex flex-wrap gap-2">
					{item.tags.slice(0, 3).map((tag) => (
						<span
							key={tag}
							className="rounded-full border border-zinc-600/50 bg-zinc-800/60 px-2.5 py-1 text-xs text-zinc-300"
						>
							{tag}
						</span>
					))}
				</div>
			</div>
		</article>
	);
}

export default function Slider({ title, iconKey, items = [] }: SliderProps) {
	const list: ProfilePost[] = Array.isArray(items) ? items : [];
	const { messages } = useI18n();
	const Icon = icons[iconKey];

	return (
		<section className="min-w-0 w-full rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 p-4 shadow-xl shadow-zinc-950/20 sm:p-6">
			<div className="mb-5 flex items-center gap-3 text-wheat">
				<div className="shrink-0 rounded-full border border-zinc-600/50 bg-greyBg/80 p-2">
					{Icon ? <Icon aria-hidden="true" /> : null}
				</div>
				<div className="min-w-0">
					<h3 className="font-somerton text-2xl uppercase">{title}</h3>
					<p className="text-sm text-zinc-400">
						{messages.profile.itemCount(list.length)}
					</p>
				</div>
			</div>

			<div className="flex max-w-full gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
				{list.map((item) => (
					<SliderItem
						key={item.id}
						item={item}
						isPreview={iconKey === "drafts" || iconKey === "pendingReview"}
					/>
				))}
				{list.length === 0 ? (
					<div className="rounded-2xl border border-dashed border-zinc-700/60 bg-greyBg/45 px-4 py-6 text-sm text-zinc-400">
						{messages.common.noItemsYet}
					</div>
				) : null}
			</div>
		</section>
	);
}
