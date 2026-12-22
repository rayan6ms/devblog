import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import slugify from "slugify";

interface InfiniteScrollerProps {
	tags: string[];
	direction: "left" | "right";
	label: string;
	selectedTags?: string[];
	onSelectTag?: (tag: string) => void;
}

export default function InfiniteScroller({
	tags,
	direction,
	label,
	selectedTags = [],
	onSelectTag,
}: InfiniteScrollerProps) {
	const [isPaused, setIsPaused] = useState(false);
	const marqueeStyle = useMemo(
		() =>
			({
				"--marquee-duration": `${Math.max(tags.length * 4, 24)}s`,
				animationDirection: direction === "left" ? "normal" : "reverse",
				animationPlayState: isPaused ? "paused" : "running",
			}) as CSSProperties,
		[direction, isPaused, tags.length],
	);

	if (tags.length === 0) {
		return null;
	}

	const renderTags = (suffix: string, hidden = false) => (
		<div
			className="flex shrink-0 items-center gap-2 pr-2"
			aria-hidden={hidden || undefined}
		>
			{tags.map((tag) => {
				const isSelected = selectedTags.includes(
					slugify(tag, { lower: true, strict: true }),
				);

				return (
					<button
						key={`${tag}-${suffix}`}
						type="button"
						className={`inline-flex h-8 items-center rounded-full border px-3.5 text-xs font-medium uppercase tracking-[0.12em] transition-colors ${
							isSelected
								? "border-purpleContrast/60 bg-purpleContrast/20 text-wheat"
								: "border-zinc-700/60 bg-greyBg/85 text-zinc-300 hover:border-zinc-500 hover:text-wheat"
						}`}
						onClick={() => onSelectTag?.(tag)}
					>
						{tag}
					</button>
				);
			})}
		</div>
	);

	return (
		<div className="flex items-center gap-3 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/80 px-3 py-2.5">
			<span className="hidden shrink-0 pl-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500 sm:inline">
				{label}
			</span>
			<div
				className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]"
				onMouseEnter={() => setIsPaused(true)}
				onMouseLeave={() => setIsPaused(false)}
				onFocusCapture={() => setIsPaused(true)}
				onBlurCapture={() => setIsPaused(false)}
			>
				<div className="animate-tag-marquee flex w-max" style={marqueeStyle}>
					{renderTags("primary")}
					{renderTags("duplicate", true)}
				</div>
			</div>
		</div>
	);
}
