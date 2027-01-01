import { memo, type ReactElement, useEffect, useRef } from "react";
import {
	CURATED_PALETTES,
	createNoiseGridState,
	createPerlinTable,
	FRAME_INTERVAL_MS,
	FRAME_TIME_STEP,
	getCachedPaletteLut,
	type NoiseGridState,
	type NoiseOverlayTint,
	renderNoisePixels,
} from "./noise-engine";

// Small rAF jitter tolerance so 60Hz displays (~33.1ms two-frame intervals)
// stay locked to the 30fps target instead of spuriously dropping to 20fps.
const FRAME_INTERVAL_THRESHOLD_MS = FRAME_INTERVAL_MS - 2;

type NoiseBackgroundProps = {
	overlayTint?: NoiseOverlayTint;
};

function containerSize(canvas: HTMLCanvasElement): { width: number; height: number } {
	const parent = canvas.parentElement;
	const width = parent?.clientWidth || window.innerWidth;
	const height = parent?.clientHeight || window.innerHeight;
	return {
		width: Math.max(1, Math.floor(width)),
		height: Math.max(1, Math.floor(height)),
	};
}

const NoiseBackground = memo(function NoiseBackground({
	overlayTint,
}: NoiseBackgroundProps): ReactElement {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const tintR = overlayTint?.color[0];
	const tintG = overlayTint?.color[1];
	const tintB = overlayTint?.color[2];
	const tintAlpha = overlayTint?.alpha;

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const context = canvas.getContext("2d", { alpha: false });
		if (!context) return;

		const resolvedTint: NoiseOverlayTint | undefined =
			tintR !== undefined &&
			tintG !== undefined &&
			tintB !== undefined &&
			tintAlpha !== undefined &&
			tintAlpha > 0
				? { color: [tintR, tintG, tintB], alpha: tintAlpha }
				: undefined;
		const paletteIndex = Math.floor(Math.random() * CURATED_PALETTES.length);
		const paletteLut = getCachedPaletteLut(paletteIndex, resolvedTint);
		const perlin = createPerlinTable();

		let frameTime = 0;
		let gridState: NoiseGridState | null = null;
		let imageData: ImageData | null = null;
		let pixels32: Uint32Array | null = null;
		let rafId = 0;
		let resizeRafId = 0;
		let pendingWidth: number | undefined;
		let pendingHeight: number | undefined;
		let lastDraw = 0;
		let isVisible = true;

		const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

		const syncCanvasSize = (explicitWidth?: number, explicitHeight?: number): boolean => {
			const width =
				explicitWidth !== undefined && explicitWidth > 0
					? Math.max(1, Math.floor(explicitWidth))
					: containerSize(canvas).width;
			const height =
				explicitHeight !== undefined && explicitHeight > 0
					? Math.max(1, Math.floor(explicitHeight))
					: containerSize(canvas).height;
			const nextGrid = createNoiseGridState(width, height);
			if (
				gridState &&
				gridState.gridWidth === nextGrid.gridWidth &&
				gridState.gridHeight === nextGrid.gridHeight
			) {
				return false;
			}
			gridState = nextGrid;
			// Backing buffer stays at grid resolution (~96x54 instead of 1920x1080) and
			// is nearest-neighbor upscaled on the GPU via CSS image-rendering: pixelated.
			canvas.width = nextGrid.gridWidth;
			canvas.height = nextGrid.gridHeight;
			canvas.style.width = `${nextGrid.drawWidth}px`;
			canvas.style.height = `${nextGrid.drawHeight}px`;
			imageData = context.createImageData(nextGrid.gridWidth, nextGrid.gridHeight);
			pixels32 = new Uint32Array(imageData.data.buffer);
			return true;
		};

		const drawCurrentFrame = () => {
			if (!gridState || !imageData || !pixels32) return;
			renderNoisePixels(gridState, frameTime, perlin, paletteLut, pixels32);
			context.putImageData(imageData, 0, 0);
		};

		const stopLoop = () => {
			if (rafId) {
				cancelAnimationFrame(rafId);
				rafId = 0;
			}
		};

		const tick = (now: number) => {
			rafId = requestAnimationFrame(tick);
			if (now - lastDraw < FRAME_INTERVAL_THRESHOLD_MS) return;
			lastDraw = now;
			frameTime += FRAME_TIME_STEP;
			drawCurrentFrame();
		};

		const startLoop = () => {
			if (reducedMotionQuery.matches || document.hidden || !isVisible || rafId) return;
			lastDraw = performance.now();
			rafId = requestAnimationFrame(tick);
		};

		const scheduleResizeSync = (width?: number, height?: number) => {
			pendingWidth = width;
			pendingHeight = height;
			if (resizeRafId) return;
			resizeRafId = requestAnimationFrame(() => {
				resizeRafId = 0;
				const nextW = pendingWidth;
				const nextH = pendingHeight;
				pendingWidth = undefined;
				pendingHeight = undefined;
				// Only redraw if grid cell counts changed; preserves static frame on resize
				// when prefers-reduced-motion is active and skips sub-cell resize churn.
				if (syncCanvasSize(nextW, nextH)) {
					drawCurrentFrame();
				}
			});
		};

		const handleWindowResize = () => {
			scheduleResizeSync();
		};

		const handleVisibility = () => {
			if (document.hidden) {
				stopLoop();
			} else {
				startLoop();
			}
		};

		const handleMotionChange = () => {
			if (reducedMotionQuery.matches) {
				stopLoop();
			} else {
				startLoop();
			}
		};

		let intersectionObserver: IntersectionObserver | null = null;
		if (typeof IntersectionObserver !== "undefined") {
			intersectionObserver = new IntersectionObserver(
				(entries) => {
					const entry = entries[0];
					isVisible = entry ? entry.isIntersecting : true;
					if (isVisible) {
						startLoop();
					} else {
						stopLoop();
					}
				},
				{ threshold: 0 },
			);
			intersectionObserver.observe(canvas);
		}

		const parent = canvas.parentElement;
		let resizeObserver: ResizeObserver | null = null;
		if (parent && typeof ResizeObserver !== "undefined") {
			resizeObserver = new ResizeObserver((entries) => {
				const entry = entries[0];
				if (!entry) return;
				scheduleResizeSync(entry.contentRect.width, entry.contentRect.height);
			});
			resizeObserver.observe(parent);
		} else {
			window.addEventListener("resize", handleWindowResize, { passive: true });
		}

		syncCanvasSize();
		drawCurrentFrame();
		startLoop();

		document.addEventListener("visibilitychange", handleVisibility);
		reducedMotionQuery.addEventListener("change", handleMotionChange);

		return () => {
			stopLoop();
			if (resizeRafId) cancelAnimationFrame(resizeRafId);
			intersectionObserver?.disconnect();
			resizeObserver?.disconnect();
			if (!resizeObserver) {
				window.removeEventListener("resize", handleWindowResize);
			}
			document.removeEventListener("visibilitychange", handleVisibility);
			reducedMotionQuery.removeEventListener("change", handleMotionChange);
		};
	}, [tintR, tintG, tintB, tintAlpha]);

	return (
		<canvas
			ref={canvasRef}
			aria-hidden="true"
			className="pointer-events-none block h-full w-full [image-rendering:pixelated]"
		/>
	);
});

export default NoiseBackground;
