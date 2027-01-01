import { memo, type ReactElement, useEffect, useRef } from "react";
import {
	buildPaletteLut,
	CURATED_PALETTES,
	createNoiseGridState,
	createPerlinTable,
	FRAME_INTERVAL_MS,
	FRAME_TIME_STEP,
	type NoiseGridState,
	renderNoisePixels,
} from "./noise-engine";

function containerSize(canvas: HTMLCanvasElement): { width: number; height: number } {
	const parent = canvas.parentElement;
	const width = parent?.clientWidth || window.innerWidth;
	const height = parent?.clientHeight || window.innerHeight;
	return {
		width: Math.max(1, Math.floor(width)),
		height: Math.max(1, Math.floor(height)),
	};
}

const NoiseBackground = memo(function NoiseBackground(): ReactElement {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const context = canvas.getContext("2d", { alpha: false });
		if (!context) return;

		const palette =
			CURATED_PALETTES[Math.floor(Math.random() * CURATED_PALETTES.length)] ?? CURATED_PALETTES[0];
		const paletteLut = buildPaletteLut(palette);
		const perlin = createPerlinTable();

		let frameTime = 0;
		let gridState: NoiseGridState | null = null;
		let imageData: ImageData | null = null;
		let pixels32: Uint32Array | null = null;
		let rafId = 0;
		let resizeRafId = 0;
		let lastDraw = 0;
		let isVisible = true;

		const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

		const syncCanvasSize = () => {
			const size = containerSize(canvas);
			const nextGrid = createNoiseGridState(size.width, size.height);
			if (
				gridState &&
				gridState.gridWidth === nextGrid.gridWidth &&
				gridState.gridHeight === nextGrid.gridHeight
			) {
				return;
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
		};

		const renderFrame = () => {
			if (!gridState || !imageData || !pixels32) return;
			renderNoisePixels(gridState, frameTime, perlin, paletteLut, pixels32);
			context.putImageData(imageData, 0, 0);
			frameTime += FRAME_TIME_STEP;
		};

		const stopLoop = () => {
			if (rafId) {
				cancelAnimationFrame(rafId);
				rafId = 0;
			}
		};

		const tick = (now: number) => {
			rafId = requestAnimationFrame(tick);
			if (now - lastDraw < FRAME_INTERVAL_MS) return;
			lastDraw = now;
			renderFrame();
		};

		const startLoop = () => {
			if (reducedMotionQuery.matches || document.hidden || !isVisible || rafId) return;
			lastDraw = performance.now();
			rafId = requestAnimationFrame(tick);
		};

		const handleResize = () => {
			if (resizeRafId) return;
			resizeRafId = requestAnimationFrame(() => {
				resizeRafId = 0;
				syncCanvasSize();
				renderFrame();
			});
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

		let observer: IntersectionObserver | null = null;
		if (typeof IntersectionObserver !== "undefined") {
			observer = new IntersectionObserver(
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
			observer.observe(canvas);
		}

		syncCanvasSize();
		renderFrame();
		startLoop();

		window.addEventListener("resize", handleResize, { passive: true });
		document.addEventListener("visibilitychange", handleVisibility);
		reducedMotionQuery.addEventListener("change", handleMotionChange);

		return () => {
			stopLoop();
			if (resizeRafId) cancelAnimationFrame(resizeRafId);
			observer?.disconnect();
			window.removeEventListener("resize", handleResize);
			document.removeEventListener("visibilitychange", handleVisibility);
			reducedMotionQuery.removeEventListener("change", handleMotionChange);
		};
	}, []);

	return (
		<canvas
			ref={canvasRef}
			aria-hidden="true"
			className="pointer-events-none block h-full w-full [image-rendering:pixelated]"
		/>
	);
});

export default NoiseBackground;
