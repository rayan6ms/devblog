import type { CSSProperties } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FaPause, FaPlay } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import type { TagOption } from "@/tag/types";

interface InfiniteScrollerProps {
	tags: TagOption[];
	direction: "left" | "right";
	label: string;
	selectedTagSet: ReadonlySet<string>;
	onSelectTag?: (tagSlug: string) => void;
}

const InfiniteScroller = memo(function InfiniteScroller({
	tags,
	direction,
	label,
	selectedTagSet,
	onSelectTag,
}: InfiniteScrollerProps) {
	const { messages } = useI18n();
	const [isUserPaused, setIsUserPaused] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const trackRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const container = containerRef.current;
		const track = trackRef.current;
		if (!container || !track || typeof IntersectionObserver === "undefined") {
			return;
		}
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			return;
		}

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (!entry) {
					return;
				}
				if (entry.isIntersecting) {
					delete track.dataset.offscreen;
				} else {
					track.dataset.offscreen = "true";
				}
			},
			{ rootMargin: "100px 0px" },
		);

		observer.observe(container);
		return () => {
			observer.disconnect();
			delete track.dataset.offscreen;
		};
	}, []);

	const marqueeStyle = useMemo(
		() =>
			({
				"--marquee-duration": `${Math.max(tags.length * 4, 24)}s`,
				animationDirection: direction === "left" ? "normal" : "reverse",
			}) as CSSProperties,
		[direction, tags.length],
	);

	if (tags.length === 0) {
		return null;
	}

	const renderTags = (suffix: string, hidden = false) => (
		<div
			className={`flex shrink-0 items-center gap-2 pr-2 ${hidden ? "motion-reduce:hidden" : ""}`}
			aria-hidden={hidden || undefined}
			inert={hidden || undefined}
		>
			{tags.map((tag) => {
				const isSelected = selectedTagSet.has(tag.slug);

				return (
					<button
						key={`${tag.slug}-${suffix}`}
						type="button"
						tabIndex={hidden ? -1 : undefined}
						aria-pressed={hidden ? undefined : isSelected}
						className={`inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-medium uppercase tracking-[0.12em] transition-colors ${
							isSelected
								? "border-purpleContrast/60 bg-purpleContrast/20 text-wheat"
								: "border-zinc-700/60 bg-greyBg/85 text-zinc-300 hover:border-zinc-500 hover:text-wheat"
						}`}
						onClick={() => onSelectTag?.(tag.slug)}
					>
						{tag.name}
					</button>
				);
			})}
		</div>
	);

	return (
		<div
			ref={containerRef}
			className="flex items-center gap-3 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/80 px-3 py-2.5"
		>
			<span className="hidden shrink-0 pl-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500 sm:inline">
				{label}
			</span>
			<div className="tag-marquee-viewport min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)] motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]">
				<div
					ref={trackRef}
					className="animate-tag-marquee flex w-max"
					data-paused={isUserPaused ? "true" : undefined}
					style={marqueeStyle}
				>
					{renderTags("primary")}
					{renderTags("duplicate", true)}
				</div>
			</div>
			<button
				type="button"
				onClick={() => setIsUserPaused((current) => !current)}
				aria-label={isUserPaused ? messages.common.playAnimation : messages.common.pauseAnimation}
				title={isUserPaused ? messages.common.playAnimation : messages.common.pauseAnimation}
				className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-darkBg/70 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat motion-reduce:hidden"
			>
				{isUserPaused ? (
					<FaPlay className="ml-0.5 h-3 w-3" aria-hidden="true" />
				) : (
					<FaPause className="h-3 w-3" aria-hidden="true" />
				)}
			</button>
		</div>
	);
});

export default InfiniteScroller;
