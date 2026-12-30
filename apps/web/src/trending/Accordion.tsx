"use client";

import { useEffect, useMemo, useState } from "react";
import { FaArrowRight, FaEye, FaPause, FaPlay } from "react-icons/fa6";
import slugify from "slugify";
import Image from "@/components/AppImage";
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
	const [windowWidth, setWindowWidth] = useState(0);
	const [isHoverOrFocusPaused, setIsHoverOrFocusPaused] = useState(false);
	const [isUserPaused, setIsUserPaused] = useState(false);
	const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
	const isMobile = windowWidth > 0 && windowWidth < 960;

	useEffect(() => {
		const handleResize = () => {
			setWindowWidth(window.innerWidth);
		};

		handleResize();
		window.addEventListener("resize", handleResize);

		return () => {
			window.removeEventListener("resize", handleResize);
		};
	}, []);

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
		const maxPanels = windowWidth > 0 && windowWidth < 1280 ? 5 : 7;
		return posts.slice(0, maxPanels);
	}, [posts, windowWidth]);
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
			setActivePanel((current) => (current + 1) % visiblePosts.length);
		}, 6000);

		return () => {
			window.clearInterval(intervalId);
		};
	}, [autoRotatePaused, visiblePosts.length]);

	if (visiblePosts.length === 0) {
		return null;
	}

	const trackStyle = isMobile
		? {
				gridTemplateRows: visiblePosts
					.map((_, index) => (index === currentPanel ? "3.4fr" : "1fr"))
					.join(" "),
			}
		: {
				gridTemplateColumns: visiblePosts
					.map((_, index) => (index === currentPanel ? "3.4fr" : "1fr"))
					.join(" "),
			};

	return (
		<div
			onMouseEnter={() => setIsHoverOrFocusPaused(true)}
			onMouseLeave={() => setIsHoverOrFocusPaused(false)}
			onFocusCapture={() => setIsHoverOrFocusPaused(true)}
			onBlurCapture={() => setIsHoverOrFocusPaused(false)}
		>
			<div
				className={`grid gap-4 transition-[grid-template-columns,grid-template-rows] duration-500 ease-out motion-reduce:transition-none ${
					isMobile ? "h-[720px] grid-cols-1" : "h-[520px]"
				}`}
				style={trackStyle}
			>
				{visiblePosts.map((post, index) => {
					const isActive = currentPanel === index;
					const postHref = getPostHref(post);

					return (
						<article
							key={`${post.id}-${index}`}
							className={`group relative min-w-0 overflow-hidden rounded-[28px] border border-zinc-700/50 bg-greyBg shadow-lg shadow-zinc-950/20 transition-colors duration-300 ${
								isActive ? "shadow-zinc-950/30" : "hover:border-zinc-500/60"
							}`}
						>
							<Image
								fill
								src={post.image}
								alt={post.imageAlt}
								quality={90}
								className={`object-cover transition-[filter,transform] duration-500 ease-out motion-reduce:transition-none ${
									isActive
										? "scale-100 brightness-[0.74]"
										: "scale-105 brightness-[0.80] motion-reduce:scale-100"
								}`}
								sizes="(max-width: 960px) 100vw, 65vw"
							/>
							<div
								className={`absolute inset-0 bg-gradient-to-t from-darkBg/95 via-darkBg/65 to-darkBg/5 transition-opacity duration-300 motion-reduce:transition-none ${
									isActive ? "opacity-100" : "opacity-0"
								}`}
							/>

							{!isActive && (
								<button
									type="button"
									className="absolute inset-0 z-20 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-purpleContrast"
									aria-label={messages.trending.focusPost(post.title)}
									onClick={() => setActivePanel(index)}
								/>
							)}

							<div className="relative z-10 h-full p-5">
								<div
									className={`absolute top-5 z-20 flex items-center gap-3 ${
										isActive ? "left-5" : "left-1/2 -translate-x-1/2"
									}`}
								>
									<span className="inline-flex h-[50px] w-[50px] items-center justify-center rounded-[18px] border border-zinc-700/60 bg-darkBg/72 shadow-lg shadow-zinc-950/15 backdrop-blur-sm">
										<span className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-[14px] border border-purpleContrast/30 bg-purpleContrast/15 px-2 text-sm font-semibold tabular-nums text-zinc-100">
											{index + 1}
										</span>
									</span>
									{isActive ? (
										<LocalizedLink
											href={`/tag?selected=${normalizeValue(post.mainTag)}`}
											className="inline-flex w-fit rounded-full border border-zinc-500/80 bg-black/35 px-4 py-2 text-xs uppercase tracking-[0.16em] text-zinc-100 transition-colors hover:border-zinc-300 hover:text-wheat"
										>
											<span className="whitespace-nowrap">{post.mainTag}</span>
										</LocalizedLink>
									) : null}
								</div>

								<div
									aria-hidden={!isActive || undefined}
									inert={!isActive || undefined}
									className={`absolute right-5 top-5 z-20 text-right transition-[opacity,transform] duration-300 motion-reduce:transition-none ${
										isActive
											? "translate-y-0 opacity-100"
											: "pointer-events-none -translate-y-2 opacity-0"
									}`}
								>
									<p className="text-xs uppercase tracking-[0.18em] text-zinc-300/90">
										{messages.common.views}
									</p>
									<p className="mt-1 flex items-center justify-end gap-1 text-sm font-medium tabular-nums text-wheat drop-shadow-[0_3px_10px_rgba(0,0,0,0.7)]">
										<FaEye className="text-xs" aria-hidden="true" />
										{formatViews(post.views)}
									</p>
								</div>

								<div
									aria-hidden={!isActive || undefined}
									inert={!isActive || undefined}
									className={`absolute inset-x-5 bottom-5 transition-[opacity,transform] duration-300 motion-reduce:transition-none ${
										isActive
											? "translate-y-0 opacity-100"
											: "pointer-events-none translate-y-4 opacity-0"
									}`}
								>
									<h2 className="max-w-xl text-2xl font-semibold leading-tight text-wheat drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)] sm:text-3xl">
										{post.title}
									</h2>
									<p className="mt-3 max-w-2xl line-clamp-4 text-sm leading-7 text-zinc-100/90 drop-shadow-[0_4px_14px_rgba(0,0,0,0.7)] sm:text-base">
										{post.description}
									</p>

									<div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-zinc-200/85">
										<LocalizedLink
											href={getAuthorHref(post)}
											tabIndex={isActive ? undefined : -1}
											className="transition-colors hover:text-wheat"
										>
											{post.author}
										</LocalizedLink>
										<span
											className="h-1 w-1 rounded-full bg-zinc-500/80"
											aria-hidden="true"
										/>
										<time dateTime={post.date}>
											{new Intl.DateTimeFormat(getIntlLocale(locale), {
												month: "short",
												day: "numeric",
											}).format(new Date(post.date))}
										</time>
									</div>

									<LocalizedLink
										href={postHref}
										tabIndex={isActive ? undefined : -1}
										className="mt-6 inline-flex items-center gap-2 rounded-full border border-zinc-400/80 bg-darkBg/80 px-4 py-2 text-sm font-semibold text-wheat transition-colors hover:border-zinc-200 hover:bg-black/40"
									>
										{messages.trending.readPost}
										<FaArrowRight className="text-xs" aria-hidden="true" />
									</LocalizedLink>
								</div>
							</div>
						</article>
					);
				})}
			</div>

			{visiblePosts.length > 1 ? (
				<div className="mt-3 flex items-center justify-between gap-3">
					<div className="flex flex-wrap items-center gap-1.5">
						{visiblePosts.map((post, index) => {
							const isActive = index === currentPanel;
							return (
								<button
									key={post.id}
									type="button"
									onClick={() => setActivePanel(index)}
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
