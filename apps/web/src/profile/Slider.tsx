import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
	FaBookmark,
	FaChevronLeft,
	FaChevronRight,
	FaClock,
	FaEye,
	FaFileLines,
} from "react-icons/fa6";
import Image from "@/components/AppImage";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { ProfilePostView } from "@/profile/types";

type SliderProps = {
	title: string;
	iconKey: "bookmarks" | "viewedPosts" | "drafts" | "pendingReview";
	items?: ProfilePostView[] | null;
	aboveFold?: boolean;
	priorityFirstImage?: boolean;
};

const icons: Record<SliderProps["iconKey"], IconType> = {
	viewedPosts: FaEye,
	bookmarks: FaBookmark,
	drafts: FaFileLines,
	pendingReview: FaClock,
};

type SliderImagePriority = "high" | "eager" | "offscreen-carousel" | "lazy";

function getSliderImagePriority(
	index: number,
	aboveFold: boolean,
	priorityFirstImage: boolean,
): SliderImagePriority {
	if (priorityFirstImage && index === 0) {
		return "high";
	}
	if (aboveFold) {
		return index < 2 ? "eager" : "offscreen-carousel";
	}
	return "lazy";
}

const SliderItem = memo(function SliderItem({
	item,
	isPreview = false,
	imagePriority,
	noItemsFallback,
}: {
	item: ProfilePostView;
	isPreview?: boolean;
	imagePriority: SliderImagePriority;
	noItemsFallback: string;
}) {
	const postHref = isPreview ? `/post/${item.slug}/preview` : `/post/${item.slug}`;
	const tagHref = `/tag?selected=${item.mainTagSlug}`;

	return (
		<article className="group relative flex w-[min(288px,calc(100vw-4.5rem))] shrink-0 flex-col overflow-hidden rounded-[22px] border border-zinc-700/50 bg-greyBg/65 shadow-lg shadow-zinc-950/10 transition-colors duration-200 [contain:layout_style] hover:border-zinc-500/80 hover:bg-greyBg/85 focus-within:ring-2 focus-within:ring-purpleContrast/60 sm:w-[288px]">
			<div className="relative aspect-[16/10] w-full overflow-hidden border-b border-zinc-700/45 bg-darkBg">
				<Image
					src={item.thumbnail}
					alt={item.thumbnailAlt}
					fill
					width={288}
					height={180}
					priority={imagePriority === "high"}
					loading={imagePriority === "eager" ? "eager" : undefined}
					fetchPriority={imagePriority === "offscreen-carousel" ? "low" : undefined}
					className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
				/>
			</div>

			<div className="flex flex-1 flex-col p-4">
				<LocalizedLink
					href={tagHref}
					className="relative z-10 w-fit text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
				>
					{item.mainTag}
				</LocalizedLink>

				<h3
					className="mt-2 line-clamp-2 break-words text-base font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100"
					title={item.title}
				>
					<LocalizedLink
						href={postHref}
						className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
					>
						{item.title}
					</LocalizedLink>
				</h3>

				<p className="mt-2 line-clamp-2 text-sm leading-6 text-zinc-400">
					{item.description || noItemsFallback}
				</p>

				<div className="mt-auto pt-3">
					{item.authorName && item.authorHref ? (
						<LocalizedLink
							href={item.authorHref}
							className="relative z-10 inline-block text-xs font-medium text-zinc-400 transition-colors hover:text-wheat"
						>
							{item.authorName}
						</LocalizedLink>
					) : null}

					{item.tags.length > 0 ? (
						<div className="mt-2.5 flex flex-wrap gap-1.5">
							{item.tags.map((tag) => (
								<span
									key={tag}
									className="rounded-lg border border-zinc-700/60 bg-darkBg/65 px-2 py-0.5 text-[11px] text-zinc-300"
								>
									{tag}
								</span>
							))}
						</div>
					) : null}
				</div>
			</div>
		</article>
	);
});

const Slider = memo(function Slider({
	title,
	iconKey,
	items = [],
	aboveFold = false,
	priorityFirstImage = false,
}: SliderProps) {
	const list: ProfilePostView[] = Array.isArray(items) ? items : [];
	const { messages } = useI18n();
	const Icon = icons[iconKey];
	const scrollerRef = useRef<HTMLDivElement>(null);
	const [scrollState, setScrollState] = useState({
		canPrev: false,
		canNext: false,
	});

	const syncScrollState = useCallback(() => {
		const el = scrollerRef.current;
		if (!el) return;
		const maxScroll = el.scrollWidth - el.clientWidth;
		const nextCanPrev = el.scrollLeft > 4;
		const nextCanNext = maxScroll - el.scrollLeft > 4;
		setScrollState((prev) =>
			prev.canPrev === nextCanPrev && prev.canNext === nextCanNext
				? prev
				: { canPrev: nextCanPrev, canNext: nextCanNext },
		);
	}, []);

	useEffect(() => {
		const el = scrollerRef.current;
		if (!el) return;
		syncScrollState();

		let rafId = 0;
		const scheduleSync = () => {
			if (rafId !== 0) {
				return;
			}
			rafId = window.requestAnimationFrame(() => {
				rafId = 0;
				syncScrollState();
			});
		};

		const observer = new ResizeObserver(scheduleSync);
		observer.observe(el);
		el.addEventListener("scroll", scheduleSync, { passive: true });
		return () => {
			if (rafId !== 0) {
				window.cancelAnimationFrame(rafId);
			}
			observer.disconnect();
			el.removeEventListener("scroll", scheduleSync);
		};
	}, [list.length, syncScrollState]);

	const scrollByStep = useCallback((direction: -1 | 1) => {
		const el = scrollerRef.current;
		if (!el) return;
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		el.scrollBy({
			left: direction * Math.max(304, Math.round(el.clientWidth * 0.75)),
			behavior: reducedMotion ? "auto" : "smooth",
		});
	}, []);

	const handlePrev = useCallback(() => scrollByStep(-1), [scrollByStep]);
	const handleNext = useCallback(() => scrollByStep(1), [scrollByStep]);

	const showControls = scrollState.canPrev || scrollState.canNext;
	const isPreview = iconKey === "drafts" || iconKey === "pendingReview";

	return (
		<section className="min-w-0 w-full rounded-[28px] border border-zinc-800/90 bg-lessDarkBg/90 p-4 shadow-xl shadow-zinc-950/20 [contain:layout_style] sm:p-6">
			<div className="mb-5 flex items-center justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3 text-wheat">
					<div className="shrink-0 rounded-full border border-zinc-700/70 bg-greyBg/80 p-2.5">
						{Icon ? <Icon aria-hidden="true" className="h-4 w-4" /> : null}
					</div>
					<div className="min-w-0">
						<h2 className="font-somerton text-2xl uppercase">{title}</h2>
						<p className="text-sm text-zinc-400">{messages.profile.itemCount(list.length)}</p>
					</div>
				</div>

				{showControls ? (
					<div className="flex shrink-0 items-center gap-1.5">
						<button
							type="button"
							onClick={handlePrev}
							disabled={!scrollState.canPrev}
							aria-label={`${messages.common.previous}: ${title}`}
							className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-700/70 bg-darkBg/65 text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-35"
						>
							<FaChevronLeft aria-hidden="true" className="h-3 w-3" />
						</button>
						<button
							type="button"
							onClick={handleNext}
							disabled={!scrollState.canNext}
							aria-label={`${messages.common.next}: ${title}`}
							className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-700/70 bg-darkBg/65 text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-35"
						>
							<FaChevronRight aria-hidden="true" className="h-3 w-3" />
						</button>
					</div>
				) : null}
			</div>

			<div
				ref={scrollerRef}
				className="flex max-w-full items-stretch gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
			>
				{list.map((item, index) => (
					<SliderItem
						key={item.id}
						item={item}
						isPreview={isPreview}
						imagePriority={getSliderImagePriority(index, aboveFold, priorityFirstImage)}
						noItemsFallback={messages.common.noItemsYet}
					/>
				))}
				{list.length === 0 ? (
					<div className="w-full rounded-2xl border border-dashed border-zinc-700/60 bg-greyBg/45 px-4 py-6 text-sm text-zinc-400">
						{messages.common.noItemsYet}
					</div>
				) : null}
			</div>
		</section>
	);
});

export default Slider;
