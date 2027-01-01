import type { CSSProperties, FocusEvent } from "react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { FaArrowRight, FaEye, FaPause, FaPlay } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { TrendingPostItem } from "@/trending/types";

type AccordionProps = {
	posts: TrendingPostItem[];
};

const AUTO_ROTATE_INTERVAL_MS = 6000;
const CARD_INDEX_STYLES: ReadonlyArray<CSSProperties> = Array.from(
	{ length: 5 },
	(_, index) =>
		({
			"--acc-index": index,
		}) as CSSProperties,
);

type AccordionCardProps = {
	post: TrendingPostItem;
	index: number;
	isActive: boolean;
	isAfterActive: boolean;
	focusLabel: string;
	viewsLabel: string;
	readPostLabel: string;
	onSelect: (index: number) => void;
};

const AccordionCard = memo(function AccordionCard({
	post,
	index,
	isActive,
	isAfterActive,
	focusLabel,
	viewsLabel,
	readPostLabel,
	onSelect,
}: AccordionCardProps) {
	const cardStyle = CARD_INDEX_STYLES[index] ?? ({ "--acc-index": index } as CSSProperties);

	return (
		<article
			data-active={isActive ? "true" : "false"}
			data-after={isAfterActive ? "true" : undefined}
			className="trending-accordion__card"
			style={cardStyle}
		>
			<div className="trending-accordion__surface">
				<img
					src={post.image}
					alt={post.imageAlt}
					loading="eager"
					fetchPriority={index === 0 ? "high" : "low"}
					decoding="async"
					className="trending-accordion__img"
				/>
				<div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-darkBg/25" />
				<div aria-hidden="true" className="trending-accordion__scrim" />

				{!isActive && (
					<button
						type="button"
						className="trending-accordion__trigger focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-purpleContrast"
						aria-label={focusLabel}
						onClick={() => onSelect(index)}
					/>
				)}

				<div
					aria-hidden={isActive || undefined}
					className="trending-accordion__collapsed-badge z-10"
				>
					<span className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] border border-zinc-700/60 bg-darkBg/85 sm:h-[50px] sm:w-[50px] sm:rounded-[18px]">
						<span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[12px] border border-purpleContrast/30 bg-purpleContrast/15 px-2 text-sm font-semibold tabular-nums text-zinc-100 sm:h-[38px] sm:w-[38px] sm:rounded-[14px]">
							{index + 1}
						</span>
					</span>
				</div>

				<div
					aria-hidden={!isActive || undefined}
					inert={!isActive || undefined}
					className="trending-accordion__active-content gap-4 p-4 sm:gap-6 sm:p-5"
				>
					<div className="flex w-full shrink-0 items-start justify-between gap-3">
						<div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
							<span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] border border-zinc-700/60 bg-darkBg/85 sm:h-[50px] sm:w-[50px] sm:rounded-[18px]">
								<span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[12px] border border-purpleContrast/30 bg-purpleContrast/15 px-2 text-sm font-semibold tabular-nums text-zinc-100 sm:h-[38px] sm:w-[38px] sm:rounded-[14px]">
									{index + 1}
								</span>
							</span>
							<LocalizedLink
								href={`/tag?selected=${post.tagSlug}`}
								tabIndex={isActive ? undefined : -1}
								className="inline-flex max-w-full min-w-0 rounded-full border border-zinc-500/80 bg-darkBg/70 px-3 py-1.5 text-xs uppercase tracking-[0.16em] text-zinc-100 transition-colors hover:border-zinc-300 hover:text-wheat sm:px-4 sm:py-2"
							>
								<span className="truncate">{post.mainTag}</span>
							</LocalizedLink>
						</div>

						<div className="shrink-0 text-right">
							<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-300/90 sm:text-xs">
								{viewsLabel}
							</p>
							<p className="mt-1 flex items-center justify-end gap-1 text-sm font-medium tabular-nums text-wheat [text-shadow:0_2px_8px_rgba(0,0,0,0.7)]">
								<FaEye className="text-xs" aria-hidden="true" />
								{post.formattedViews}
							</p>
						</div>
					</div>

					<div className="min-w-0">
						<h2 className="max-w-xl line-clamp-3 text-xl font-semibold leading-snug text-wheat [text-shadow:0_3px_14px_rgba(0,0,0,0.75)] sm:text-2xl sm:leading-tight lg:text-3xl">
							{post.title}
						</h2>
						<p className="mt-2.5 max-w-2xl line-clamp-4 text-sm leading-6 text-zinc-100/90 [text-shadow:0_2px_10px_rgba(0,0,0,0.65)] sm:mt-3 sm:text-base sm:leading-7">
							{post.description}
						</p>

						<div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-zinc-200/85 sm:mt-5">
							<LocalizedLink
								href={post.authorHref}
								tabIndex={isActive ? undefined : -1}
								className="transition-colors hover:text-wheat"
							>
								{post.author}
							</LocalizedLink>
							<span className="h-1 w-1 rounded-full bg-zinc-500/80" aria-hidden="true" />
							<time dateTime={post.date}>{post.shortDate ?? post.formattedDate}</time>
						</div>

						<LocalizedLink
							href={post.postHref}
							tabIndex={isActive ? undefined : -1}
							className="mt-4 inline-flex items-center gap-2 rounded-full border border-zinc-400/80 bg-darkBg/85 px-4 py-2 text-sm font-semibold text-wheat transition-colors hover:border-zinc-200 hover:bg-black/40 sm:mt-6"
						>
							{readPostLabel}
							<FaArrowRight className="text-xs" aria-hidden="true" />
						</LocalizedLink>
					</div>
				</div>
			</div>
		</article>
	);
});

export default function Accordion({ posts }: AccordionProps) {
	const { messages } = useI18n();
	const [activePanel, setActivePanel] = useState(0);
	const [isUserPaused, setIsUserPaused] = useState(false);
	const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

	const containerRef = useRef<HTMLDivElement>(null);
	const intervalRef = useRef<number | null>(null);
	const isHoveredRef = useRef(false);
	const isFocusedRef = useRef(false);
	const isOffscreenRef = useRef(false);
	const isDocumentHiddenRef = useRef(false);
	const isUserPausedRef = useRef(false);
	const prefersReducedMotionRef = useRef(false);

	const visiblePosts = posts.length > 5 ? posts.slice(0, 5) : posts;
	const postCount = visiblePosts.length;
	const hasPosts = postCount > 0;
	const postCountRef = useRef(postCount);
	postCountRef.current = postCount;
	isUserPausedRef.current = isUserPaused;
	prefersReducedMotionRef.current = prefersReducedMotion;

	const stopTimer = useCallback(() => {
		if (intervalRef.current !== null) {
			window.clearInterval(intervalRef.current);
			intervalRef.current = null;
		}
	}, []);

	const syncTimer = useCallback(
		(reset = false) => {
			const shouldPause =
				postCountRef.current <= 1 ||
				isUserPausedRef.current ||
				prefersReducedMotionRef.current ||
				isHoveredRef.current ||
				isFocusedRef.current ||
				isOffscreenRef.current ||
				isDocumentHiddenRef.current;

			if (shouldPause) {
				stopTimer();
				return;
			}

			if (reset) {
				stopTimer();
			}

			if (intervalRef.current === null) {
				intervalRef.current = window.setInterval(() => {
					const count = postCountRef.current;
					if (count <= 1) {
						return;
					}
					setActivePanel((current) => (current + 1) % count);
				}, AUTO_ROTATE_INTERVAL_MS);
			}
		},
		[stopTimer],
	);

	useEffect(() => {
		const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncMotion = () => {
			prefersReducedMotionRef.current = mediaQuery.matches;
			setPrefersReducedMotion(mediaQuery.matches);
			syncTimer();
		};

		syncMotion();
		mediaQuery.addEventListener("change", syncMotion);

		return () => {
			mediaQuery.removeEventListener("change", syncMotion);
		};
	}, [syncTimer]);

	useEffect(() => {
		if (!hasPosts) {
			isOffscreenRef.current = false;
			stopTimer();
			return;
		}

		isDocumentHiddenRef.current = document.visibilityState === "hidden";
		const handleVisibilityChange = () => {
			isDocumentHiddenRef.current = document.visibilityState === "hidden";
			syncTimer();
		};
		document.addEventListener("visibilitychange", handleVisibilityChange);

		let observer: IntersectionObserver | null = null;
		const element = containerRef.current;
		if (element && typeof IntersectionObserver !== "undefined") {
			observer = new IntersectionObserver(
				(entries) => {
					const entry = entries[0];
					if (!entry) {
						return;
					}
					isOffscreenRef.current = !entry.isIntersecting;
					syncTimer();
				},
				{ threshold: 0 },
			);
			observer.observe(element);
		}

		syncTimer();

		return () => {
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			observer?.disconnect();
			stopTimer();
		};
	}, [hasPosts, stopTimer, syncTimer]);

	useEffect(() => {
		syncTimer();
	}, [isUserPaused, postCount, prefersReducedMotion, syncTimer]);

	const handleSelectPanel = useCallback(
		(index: number) => {
			setActivePanel(index);
			syncTimer(true);
		},
		[syncTimer],
	);

	const handleMouseEnter = useCallback(() => {
		isHoveredRef.current = true;
		syncTimer();
	}, [syncTimer]);

	const handleMouseLeave = useCallback(() => {
		isHoveredRef.current = false;
		syncTimer();
	}, [syncTimer]);

	const handleFocusCapture = useCallback(() => {
		isFocusedRef.current = true;
		syncTimer();
	}, [syncTimer]);

	const handleBlurCapture = useCallback(
		(event: FocusEvent<HTMLDivElement>) => {
			if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
				isFocusedRef.current = false;
				syncTimer();
			}
		},
		[syncTimer],
	);

	if (postCount === 0) {
		return null;
	}

	const currentPanel = Math.min(activePanel, postCount - 1);
	const containerStyle = {
		"--acc-count": postCount,
	} as CSSProperties;

	return (
		<div
			ref={containerRef}
			onMouseEnter={handleMouseEnter}
			onMouseLeave={handleMouseLeave}
			onFocusCapture={handleFocusCapture}
			onBlurCapture={handleBlurCapture}
		>
			<div className="trending-accordion" style={containerStyle}>
				{visiblePosts.map((post, index) => (
					<AccordionCard
						key={`${post.id}-${index}`}
						post={post}
						index={index}
						isActive={currentPanel === index}
						isAfterActive={index > currentPanel}
						focusLabel={messages.trending.focusPost(post.title)}
						viewsLabel={messages.common.views}
						readPostLabel={messages.trending.readPost}
						onSelect={handleSelectPanel}
					/>
				))}
			</div>

			{postCount > 1 ? (
				<div className="mt-3 flex items-center justify-between gap-3">
					<div className="flex flex-wrap items-center gap-1.5">
						{visiblePosts.map((post, index) => {
							const isActive = index === currentPanel;
							return (
								<button
									key={post.id}
									type="button"
									onClick={() => handleSelectPanel(index)}
									aria-label={messages.trending.focusPost(post.title)}
									aria-current={isActive ? "true" : undefined}
									className={`h-2.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none ${
										isActive ? "w-7 bg-purpleContrast" : "w-2.5 bg-zinc-700 hover:bg-zinc-500"
									}`}
								/>
							);
						})}
					</div>

					{!prefersReducedMotion ? (
						<button
							type="button"
							onClick={() => setIsUserPaused((current) => !current)}
							aria-label={
								isUserPaused ? messages.common.playAnimation : messages.common.pauseAnimation
							}
							title={isUserPaused ? messages.common.playAnimation : messages.common.pauseAnimation}
							className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
						>
							{isUserPaused ? (
								<FaPlay className="h-2.5 w-2.5" aria-hidden="true" />
							) : (
								<FaPause className="h-2.5 w-2.5" aria-hidden="true" />
							)}
							<span>
								{isUserPaused ? messages.common.playAnimation : messages.common.pauseAnimation}
							</span>
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
