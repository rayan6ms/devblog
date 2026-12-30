import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";
import { FaArrowRight, FaEye, FaPause, FaPlay } from "react-icons/fa6";
import slugify from "slugify";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale } from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref, type IPost } from "@/lib/posts-client";

type AccordionProps = {
	posts: IPost[];
};

function normalizeValue(value: string) {
	return slugify(value, { lower: true, strict: true });
}

function formatViews(views: number) {
	return views >= 1000 ? `${(views / 1000).toFixed(1)}k` : `${views}`;
}

export default function Accordion({ posts }: AccordionProps) {
	const { locale, messages } = useI18n();
	const [activePanel, setActivePanel] = useState(0);
	const [hasSwitchedPanel, setHasSwitchedPanel] = useState(false);
	const [isHoverOrFocusPaused, setIsHoverOrFocusPaused] = useState(false);
	const [isUserPaused, setIsUserPaused] = useState(false);
	const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

	const selectPanel = (index: number) => {
		setHasSwitchedPanel(true);
		setActivePanel(index);
	};

	useEffect(() => {
		const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncMotion = () => setPrefersReducedMotion(mediaQuery.matches);

		syncMotion();
		mediaQuery.addEventListener("change", syncMotion);

		return () => {
			mediaQuery.removeEventListener("change", syncMotion);
		};
	}, []);

	const visiblePosts = useMemo(() => {
		const formatter = new Intl.DateTimeFormat(getIntlLocale(locale), {
			month: "short",
			day: "numeric",
		});

		return posts.slice(0, 5).map((post) => ({
			post,
			postHref: getPostHref(post),
			authorHref: getAuthorHref(post),
			tagSlug: normalizeValue(post.mainTag),
			formattedDate: formatter.format(new Date(post.date)),
			formattedViews: formatViews(post.views),
		}));
	}, [locale, posts]);

	const currentPanel =
		visiblePosts.length === 0
			? 0
			: Math.min(activePanel, visiblePosts.length - 1);
	const autoRotatePaused =
		isUserPaused || isHoverOrFocusPaused || prefersReducedMotion;

	useEffect(() => {
		if (visiblePosts.length <= 1 || autoRotatePaused) {
			return;
		}

		const intervalId = window.setInterval(() => {
			setHasSwitchedPanel(true);
			setActivePanel((current) => (current + 1) % visiblePosts.length);
		}, 6000);

		return () => {
			window.clearInterval(intervalId);
		};
	}, [autoRotatePaused, visiblePosts.length]);

	if (visiblePosts.length === 0) {
		return null;
	}

	const desktopCols = visiblePosts
		.map((_, index) => (index === currentPanel ? "3.4fr" : "1fr"))
		.join(" ");
	const mobileRows = visiblePosts
		.map((_, index) =>
			index === currentPanel ? "var(--accordion-active-row)" : "5rem",
		)
		.join(" ");
	const inactiveCount = visiblePosts.length - 1;

	const trackStyle = {
		"--accordion-cols": desktopCols,
		"--accordion-rows": mobileRows,
		"--accordion-mobile-height": `calc(var(--accordion-active-row) + ${inactiveCount} * (5rem + var(--accordion-gap)))`,
	} as CSSProperties;

	const revealClass = hasSwitchedPanel ? "animate-accordion-reveal" : "";

	return (
		<div
			onMouseEnter={() => setIsHoverOrFocusPaused(true)}
			onMouseLeave={() => setIsHoverOrFocusPaused(false)}
			onFocusCapture={() => setIsHoverOrFocusPaused(true)}
			onBlurCapture={() => setIsHoverOrFocusPaused(false)}
		>
			<div
				className="grid h-[var(--accordion-mobile-height)] grid-cols-1 grid-rows-[var(--accordion-rows)] gap-[var(--accordion-gap)] [contain:layout_style] [--accordion-active-row:25rem] [--accordion-gap:0.75rem] sm:[--accordion-active-row:27rem] sm:[--accordion-gap:1rem] transition-[grid-template-columns,grid-template-rows] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:h-[520px] lg:grid-cols-[var(--accordion-cols)] lg:grid-rows-1"
				style={trackStyle}
			>
				{visiblePosts.map(
					(
						{
							post,
							postHref,
							authorHref,
							tagSlug,
							formattedDate,
							formattedViews,
						},
						index,
					) => {
						const isActive = currentPanel === index;

						return (
							<article
								key={`${post.id}-${index}`}
								className={`group relative min-h-0 min-w-0 overflow-clip rounded-[28px] border bg-greyBg [contain:layout_paint] transition-colors duration-200 ${
									isActive
										? "border-zinc-600/60"
										: "border-zinc-700/50 hover:border-zinc-500/60"
								}`}
							>
								<img
									src={post.image}
									alt={post.imageAlt}
									loading="eager"
									fetchPriority={index === 0 ? "high" : undefined}
									decoding="async"
									className="pointer-events-none absolute inset-x-0 top-1/2 h-[var(--accordion-active-row)] w-full -translate-y-1/2 object-cover lg:inset-0 lg:h-full lg:translate-y-0"
								/>
								<div
									aria-hidden="true"
									className="pointer-events-none absolute inset-0 bg-darkBg/25"
								/>
								<div
									aria-hidden="true"
									className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-darkBg/95 via-darkBg/65 to-darkBg/30 transition-opacity duration-200 motion-reduce:transition-none ${
										isActive ? "opacity-100" : "opacity-0"
									}`}
								/>

								{!isActive && (
									<button
										type="button"
										className="absolute inset-0 z-20 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-purpleContrast"
										aria-label={messages.trending.focusPost(post.title)}
										onClick={() => selectPanel(index)}
									/>
								)}

								<div
									className={`relative z-10 flex flex-col p-4 sm:p-5 ${
										isActive
											? "h-[var(--accordion-active-row)] justify-between gap-4 sm:gap-6 lg:h-full"
											: "h-full items-center justify-center lg:justify-start"
									}`}
								>
									<div
										className={`flex shrink-0 items-start gap-3 ${
											isActive ? "w-full justify-between" : "justify-center"
										}`}
									>
										<div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
											<span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] border border-zinc-700/60 bg-darkBg/85 sm:h-[50px] sm:w-[50px] sm:rounded-[18px]">
												<span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[12px] border border-purpleContrast/30 bg-purpleContrast/15 px-2 text-sm font-semibold tabular-nums text-zinc-100 sm:h-[38px] sm:w-[38px] sm:rounded-[14px]">
													{index + 1}
												</span>
											</span>
											{isActive ? (
												<LocalizedLink
													href={`/tag?selected=${tagSlug}`}
													className={`inline-flex max-w-full min-w-0 rounded-full border border-zinc-500/80 bg-darkBg/70 px-3 py-1.5 text-xs uppercase tracking-[0.16em] text-zinc-100 transition-colors hover:border-zinc-300 hover:text-wheat sm:px-4 sm:py-2 ${revealClass}`}
												>
													<span className="truncate">{post.mainTag}</span>
												</LocalizedLink>
											) : null}
										</div>

										{isActive ? (
											<div className={`shrink-0 text-right ${revealClass}`}>
												<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-300/90 sm:text-xs">
													{messages.common.views}
												</p>
												<p className="mt-1 flex items-center justify-end gap-1 text-sm font-medium tabular-nums text-wheat [text-shadow:0_2px_8px_rgba(0,0,0,0.7)]">
													<FaEye className="text-xs" aria-hidden="true" />
													{formattedViews}
												</p>
											</div>
										) : null}
									</div>

									{isActive ? (
										<div className={`min-w-0 ${revealClass}`}>
											<h2 className="max-w-xl line-clamp-3 text-xl font-semibold leading-snug text-wheat [text-shadow:0_3px_14px_rgba(0,0,0,0.75)] sm:text-2xl sm:leading-tight lg:text-3xl">
												{post.title}
											</h2>
											<p className="mt-2.5 max-w-2xl line-clamp-4 text-sm leading-6 text-zinc-100/90 [text-shadow:0_2px_10px_rgba(0,0,0,0.65)] sm:mt-3 sm:text-base sm:leading-7">
												{post.description}
											</p>

											<div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-zinc-200/85 sm:mt-5">
												<LocalizedLink
													href={authorHref}
													className="transition-colors hover:text-wheat"
												>
													{post.author}
												</LocalizedLink>
												<span
													className="h-1 w-1 rounded-full bg-zinc-500/80"
													aria-hidden="true"
												/>
												<time dateTime={post.date}>{formattedDate}</time>
											</div>

											<LocalizedLink
												href={postHref}
												className="mt-4 inline-flex items-center gap-2 rounded-full border border-zinc-400/80 bg-darkBg/85 px-4 py-2 text-sm font-semibold text-wheat transition-colors hover:border-zinc-200 hover:bg-black/40 sm:mt-6"
											>
												{messages.trending.readPost}
												<FaArrowRight className="text-xs" aria-hidden="true" />
											</LocalizedLink>
										</div>
									) : null}
								</div>
							</article>
						);
					},
				)}
			</div>

			{visiblePosts.length > 1 ? (
				<div className="mt-3 flex items-center justify-between gap-3">
					<div className="flex flex-wrap items-center gap-1.5">
						{visiblePosts.map(({ post }, index) => {
							const isActive = index === currentPanel;
							return (
								<button
									key={post.id}
									type="button"
									onClick={() => selectPanel(index)}
									aria-label={messages.trending.focusPost(post.title)}
									aria-current={isActive ? "true" : undefined}
									className={`h-2.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none ${
										isActive
											? "w-7 bg-purpleContrast"
											: "w-2.5 bg-zinc-700 hover:bg-zinc-500"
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
								isUserPaused
									? messages.common.playAnimation
									: messages.common.pauseAnimation
							}
							title={
								isUserPaused
									? messages.common.playAnimation
									: messages.common.pauseAnimation
							}
							className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
						>
							{isUserPaused ? (
								<FaPlay className="h-2.5 w-2.5" aria-hidden="true" />
							) : (
								<FaPause className="h-2.5 w-2.5" aria-hidden="true" />
							)}
							<span>
								{isUserPaused
									? messages.common.playAnimation
									: messages.common.pauseAnimation}
							</span>
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
