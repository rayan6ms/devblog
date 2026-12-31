import { useCallback, useEffect, useRef, useState } from "react";
import { FaPause, FaPlay, FaRotateRight, FaShapes } from "react-icons/fa6";
import {
	getPalette,
	type PaletteId,
	VORONOI_PALETTES,
	type VoronoiStyle,
} from "./palettes";
import { renderVoronoiWall } from "./renderer";
import {
	createVoronoiWorld,
	resizeVoronoiWorld,
	stepVoronoiWorld,
	triggerRipple,
	type VoronoiWorld,
} from "./voronoi";

const STYLE_ORDER: VoronoiStyle[] = ["glass", "cells", "ridges", "wire"];
const STYLE_LABELS: Record<VoronoiStyle, string> = {
	glass: "Glass",
	cells: "Cells",
	ridges: "Ridges",
	wire: "Wire",
};

const DENSITY_OPTIONS = [24, 38, 56] as const;
type DensityOption = (typeof DENSITY_OPTIONS)[number];

export default function VoronoiWall() {
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const worldRef = useRef<VoronoiWorld | null>(null);

	const [style, setStyle] = useState<VoronoiStyle>("glass");
	const [paletteId, setPaletteId] = useState<PaletteId>("seaGlass");
	const [density, setDensity] = useState<DensityOption>(38);
	const [paused, setPaused] = useState(false);

	const configRef = useRef({ style, paletteId, density, paused });
	configRef.current = { style, paletteId, density, paused };

	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;

		const ctx = canvas.getContext("2d", { alpha: false });
		if (!ctx) return;

		const syncSize = () => {
			const rect = container.getBoundingClientRect();
			const w = Math.max(1, Math.round(rect.width));
			const h = Math.max(1, Math.round(rect.height));
			const dpr = Math.min(window.devicePixelRatio || 1, 2);

			const targetW = Math.round(w * dpr);
			const targetH = Math.round(h * dpr);
			if (canvas.width !== targetW || canvas.height !== targetH) {
				canvas.width = targetW;
				canvas.height = targetH;
			}

			if (!worldRef.current) {
				worldRef.current = createVoronoiWorld(w, h, configRef.current.density);
			} else {
				resizeVoronoiWorld(worldRef.current, w, h);
			}
		};

		syncSize();
		const observer = new ResizeObserver(() => {
			syncSize();
			const w = worldRef.current;
			if (w) {
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				renderVoronoiWall(
					ctx,
					w,
					getPalette(configRef.current.paletteId),
					configRef.current.style,
					dpr,
				);
			}
		});
		observer.observe(container);

		let rafId = 0;
		let lastTs = performance.now();

		const frame = (now: number) => {
			const dt = Math.max(0.001, (now - lastTs) / 1000);
			lastTs = now;

			const w = worldRef.current;
			if (w && w.width > 1 && w.height > 1) {
				stepVoronoiWorld(w, dt, configRef.current.paused);
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				renderVoronoiWall(
					ctx,
					w,
					getPalette(configRef.current.paletteId),
					configRef.current.style,
					dpr,
				);
			}

			rafId = window.requestAnimationFrame(frame);
		};

		rafId = window.requestAnimationFrame(frame);

		return () => {
			window.cancelAnimationFrame(rafId);
			observer.disconnect();
		};
	}, []);

	// Rebuild seeds cleanly when density changes
	const handleCycleDensity = () => {
		setDensity((prev) => {
			const next =
				DENSITY_OPTIONS[
					(DENSITY_OPTIONS.indexOf(prev) + 1) % DENSITY_OPTIONS.length
				];
			const w = worldRef.current;
			if (w) {
				worldRef.current = createVoronoiWorld(w.width, w.height, next);
			}
			return next;
		});
	};

	const handleReseed = useCallback(() => {
		const w = worldRef.current;
		if (!w) return;
		worldRef.current = createVoronoiWorld(w.width, w.height, configRef.current.density);
	}, []);

	// Focus container on mount so Space toggles pause instead of activating modal close button
	useEffect(() => {
		containerRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard shortcuts: Space pause/resume, R new tessellation
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement) {
				if (
					target.isContentEditable ||
					target.closest("input, textarea, select")
				) {
					return;
				}
				if (
					(event.code === "Space" || event.code === "Enter") &&
					target.closest("button, a")
				) {
					return;
				}
			}

			if (event.code === "Space" && !event.repeat) {
				event.preventDefault();
				setPaused((p) => !p);
			} else if (event.code === "KeyR" && !event.repeat) {
				event.preventDefault();
				handleReseed();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [handleReseed]);

	const handleCycleStyle = () => {
		setStyle(
			(prev) =>
				STYLE_ORDER[(STYLE_ORDER.indexOf(prev) + 1) % STYLE_ORDER.length],
		);
	};

	const handleCyclePalette = () => {
		setPaletteId((prev) => {
			const idx = VORONOI_PALETTES.findIndex((p) => p.id === prev);
			return VORONOI_PALETTES[(idx + 1) % VORONOI_PALETTES.length].id;
		});
	};

	const updatePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const w = worldRef.current;
		const canvas = canvasRef.current;
		if (!w || !canvas) return;
		const rect = canvas.getBoundingClientRect();
		w.pointerX = e.clientX - rect.left;
		w.pointerY = e.clientY - rect.top;
		w.pointerActive = true;
	};

	const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		updatePointer(e);
		const w = worldRef.current;
		if (w) {
			triggerRipple(w, w.pointerX, w.pointerY);
		}
	};

	const handlePointerLeave = () => {
		const w = worldRef.current;
		if (w) {
			w.pointerActive = false;
		}
	};

	const palette = getPalette(paletteId);
	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const btnClass = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-medium leading-none text-wheat/95 transition-colors hover:bg-greyBg/90 active:scale-[0.98] @[520px]:h-9 @[520px]:px-3 ${focusRing}`;
	const iconBtnClass = `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] leading-none text-wheat/95 transition-colors hover:bg-greyBg/90 active:scale-[0.96] @[520px]:h-9 @[520px]:w-9 ${focusRing}`;

	return (
		<div
			ref={containerRef}
			tabIndex={-1}
			className="@container relative h-full w-full select-none overflow-hidden bg-darkBg font-sans touch-none outline-none"
			style={{ backgroundColor: palette.groutHex }}
		>
			<canvas
				ref={canvasRef}
				aria-label="Voronoi Wall tessellation"
				className="block h-full w-full cursor-pointer"
				onPointerDown={handlePointerDown}
				onPointerMove={updatePointer}
				onPointerLeave={handlePointerLeave}
				onPointerCancel={handlePointerLeave}
			/>

			{/* Compact single-row floating control dock */}
			<div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex justify-center @[520px]:bottom-4">
				<div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/85 p-1 shadow-2xl shadow-black/50 backdrop-blur-md @[520px]:gap-1">
					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							handleCycleStyle();
						}}
						aria-label={`Style: ${STYLE_LABELS[style]}`}
						title="Cycle tessellation style"
						className={btnClass}
					>
						<FaShapes className="h-3.5 w-3.5 shrink-0 text-[#c8c0ff]" aria-hidden="true" />
						<span className="whitespace-nowrap">{STYLE_LABELS[style]}</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							handleCyclePalette();
						}}
						aria-label={`Palette: ${palette.label}`}
						title="Cycle color palette"
						className={btnClass}
					>
						<span className="inline-flex shrink-0 -space-x-1" aria-hidden="true">
							<span
								className="h-2.5 w-2.5 rounded-full border border-black/40"
								style={{
									backgroundColor: `rgb(${palette.stops[1].r},${palette.stops[1].g},${palette.stops[1].b})`,
								}}
							/>
							<span
								className="h-2.5 w-2.5 rounded-full border border-white/25"
								style={{
									backgroundColor: `rgb(${palette.stops[3].r},${palette.stops[3].g},${palette.stops[3].b})`,
								}}
							/>
						</span>
						<span className="hidden whitespace-nowrap @[420px]:inline">
							{palette.label}
						</span>
						<span className="whitespace-nowrap @[420px]:hidden">
							{palette.shortLabel}
						</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							handleCycleDensity();
						}}
						aria-label={`Cell density: ${density} cells`}
						title="Cycle cell density"
						className={`${btnClass} min-w-11 font-mono tabular-nums @[520px]:min-w-10`}
					>
						<span>{density}</span>
						<span className="hidden font-sans text-zinc-400 @[520px]:inline">
							cells
						</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						aria-pressed={paused}
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							setPaused((p) => !p);
						}}
						aria-label={paused ? "Resume animation" : "Pause animation"}
						title={paused ? "Resume (Space)" : "Pause (Space)"}
						className={
							paused
								? `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] bg-purpleContrast leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.96] @[520px]:h-9 @[520px]:w-9 ${focusRing}`
								: iconBtnClass
						}
					>
						{paused ? (
							<FaPlay className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
						) : (
							<FaPause className="h-3.5 w-3.5" aria-hidden="true" />
						)}
					</button>

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							handleReseed();
						}}
						aria-label="New tessellation"
						title="New tessellation (R)"
						className={iconBtnClass}
					>
						<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
					</button>
				</div>
			</div>
		</div>
	);
}
