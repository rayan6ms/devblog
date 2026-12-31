import { useEffect, useRef, useState } from "react";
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

	const handleReseed = () => {
		const w = worldRef.current;
		if (!w) return;
		worldRef.current = createVoronoiWorld(w.width, w.height, density);
	};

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
	const btnClass =
		"inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.97] @[440px]:px-3 @[440px]:text-xs";

	return (
		<div
			ref={containerRef}
			className="relative h-full w-full overflow-hidden select-none touch-none @container"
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

			{/* Minimal top-left gallery label */}
			<div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 rounded-full border border-white/12 bg-slate-950/42 px-2.5 py-1 text-[11px] font-medium text-white/85 backdrop-blur-md @[480px]:top-3.5 @[480px]:left-3.5">
				<span
					className="h-2 w-2 shrink-0 rounded-full"
					style={{
						backgroundColor: `rgb(${palette.stops[2].r},${palette.stops[2].g},${palette.stops[2].b})`,
					}}
				/>
				<span className="leading-none">
					{STYLE_LABELS[style]} · {palette.label}
				</span>
			</div>

			{/* Compact single-row floating control pill */}
			<div className="pointer-events-none absolute inset-x-2 bottom-2.5 flex justify-center @[480px]:bottom-3.5">
				<div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded-full border border-white/14 bg-slate-950/58 p-1 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md @[440px]:gap-1">
					<button
						type="button"
						onClick={handleCycleStyle}
						aria-label={`Style: ${STYLE_LABELS[style]}`}
						className={btnClass}
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							className="h-3.5 w-3.5 shrink-0 opacity-85"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.4"
							strokeLinejoin="round"
						>
							<polygon points="8,1.8 13.8,5.2 13.8,10.8 8,14.2 2.2,10.8 2.2,5.2" />
							<path d="M8 1.8v6.2l5.8 2.8M8 8 2.2 10.8" />
						</svg>
						<span>{STYLE_LABELS[style]}</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={handleCyclePalette}
						aria-label={`Palette: ${palette.label}`}
						className={btnClass}
					>
						<span className="inline-flex -space-x-1">
							<span
								className="h-2.5 w-2.5 rounded-full border border-black/35"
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
						<span className="hidden @[380px]:inline">{palette.label}</span>
						<span className="@[380px]:hidden">{palette.shortLabel}</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={handleCycleDensity}
						aria-label={`Cells: ${density}`}
						className={`${btnClass} tabular-nums`}
					>
						<span>{density}</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={() => setPaused((p) => !p)}
						aria-label={paused ? "Play" : "Pause"}
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.95]"
					>
						{paused ? (
							<svg
								aria-hidden="true"
								viewBox="0 0 16 16"
								className="h-3.5 w-3.5 translate-x-[0.5px]"
								fill="currentColor"
							>
								<path d="M4.5 3.2v9.6L12.8 8 4.5 3.2Z" />
							</svg>
						) : (
							<svg
								aria-hidden="true"
								viewBox="0 0 16 16"
								className="h-3.5 w-3.5"
								fill="currentColor"
							>
								<rect x="4" y="3.2" width="2.8" height="9.6" rx="0.8" />
								<rect x="9.2" y="3.2" width="2.8" height="9.6" rx="0.8" />
							</svg>
						)}
					</button>

					<button
						type="button"
						onClick={handleReseed}
						aria-label="New tessellation"
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.95]"
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							className="h-3.5 w-3.5"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M13 8a5 5 0 1 1-1.46-3.54L13 6" />
							<path d="M13 2.8V6H9.8" />
						</svg>
					</button>
				</div>
			</div>
		</div>
	);
}
