import { type ReactElement, useEffect, useRef } from "react";

const CELL_SIZE = 20;
const NOISE_SCALE = 0.002;
const FRAME_INTERVAL_MS = 1000 / 30;
const PERLIN_YWRAPB = 4;
const PERLIN_YWRAP = 1 << PERLIN_YWRAPB;
const PERLIN_ZWRAPB = 8;
const PERLIN_ZWRAP = 1 << PERLIN_ZWRAPB;
const PERLIN_SIZE = 4095;

type RGBTuple = readonly [number, number, number];
type Palette = readonly [RGBTuple, RGBTuple, RGBTuple, RGBTuple];

type GridSurface = {
	canvas: HTMLCanvasElement;
	context: CanvasRenderingContext2D;
	imageData: ImageData;
	pixels: Uint8ClampedArray;
	gridWidth: number;
	gridHeight: number;
	drawWidth: number;
	drawHeight: number;
	xNoise: Float32Array;
	yNoise: Float32Array;
};

class PerlinNoise {
	private readonly perlin = Float32Array.from(
		{ length: PERLIN_SIZE + 1 },
		() => Math.random(),
	);

	private readonly octaves = 4;
	private readonly ampFalloff = 0.5;

	private scaledCosine(value: number): number {
		return 0.5 * (1 - Math.cos(value * Math.PI));
	}

	noise(x: number, y = 0, z = 0): number {
		if (x < 0) x = -x;
		if (y < 0) y = -y;
		if (z < 0) z = -z;

		let xi = Math.floor(x);
		let yi = Math.floor(y);
		let zi = Math.floor(z);
		let xf = x - xi;
		let yf = y - yi;
		let zf = z - zi;
		let total = 0;
		let amplitude = 0.5;

		for (let octave = 0; octave < this.octaves; octave++) {
			let offset = xi + (yi << PERLIN_YWRAPB) + (zi << PERLIN_ZWRAPB);
			const rxf = this.scaledCosine(xf);
			const ryf = this.scaledCosine(yf);

			let n1 = this.perlin[offset & PERLIN_SIZE];
			n1 += rxf * (this.perlin[(offset + 1) & PERLIN_SIZE] - n1);
			let n2 = this.perlin[(offset + PERLIN_YWRAP) & PERLIN_SIZE];
			n2 += rxf * (this.perlin[(offset + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n2);
			n1 += ryf * (n2 - n1);

			offset += PERLIN_ZWRAP;
			n2 = this.perlin[offset & PERLIN_SIZE];
			n2 += rxf * (this.perlin[(offset + 1) & PERLIN_SIZE] - n2);
			let n3 = this.perlin[(offset + PERLIN_YWRAP) & PERLIN_SIZE];
			n3 += rxf * (this.perlin[(offset + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n3);
			n2 += ryf * (n3 - n2);

			n1 += this.scaledCosine(zf) * (n2 - n1);
			total += n1 * amplitude;
			amplitude *= this.ampFalloff;

			xi <<= 1;
			yi <<= 1;
			zi <<= 1;
			xf *= 2;
			yf *= 2;
			zf *= 2;

			if (xf >= 1) {
				xi++;
				xf--;
			}
			if (yf >= 1) {
				yi++;
				yf--;
			}
			if (zf >= 1) {
				zi++;
				zf--;
			}
		}

		return total;
	}
}

const CURATED_PALETTES: readonly Palette[] = [
	[
		[20, 23, 28],
		[34, 37, 52],
		[72, 58, 162],
		[103, 79, 248],
	],
	[
		[18, 22, 28],
		[32, 40, 58],
		[58, 74, 138],
		[103, 79, 248],
	],
	[
		[22, 22, 28],
		[44, 38, 62],
		[92, 64, 158],
		[146, 112, 214],
	],
	[
		[20, 23, 26],
		[36, 44, 52],
		[64, 72, 118],
		[114, 98, 218],
	],
];

function createGridSurface(size: {
	width: number;
	height: number;
}): GridSurface {
	const gridWidth = Math.ceil(size.width / CELL_SIZE);
	const gridHeight = Math.ceil(size.height / CELL_SIZE);
	const canvas = document.createElement("canvas");
	canvas.width = gridWidth;
	canvas.height = gridHeight;

	const context = canvas.getContext("2d", { alpha: false });
	if (!context) {
		throw new Error("Unable to create background canvas context.");
	}

	const imageData = context.createImageData(gridWidth, gridHeight);
	const xNoise = new Float32Array(gridWidth);
	const yNoise = new Float32Array(gridHeight);

	for (let x = 0; x < gridWidth; x++) {
		xNoise[x] = x * CELL_SIZE * NOISE_SCALE;
	}
	for (let y = 0; y < gridHeight; y++) {
		yNoise[y] = y * CELL_SIZE * NOISE_SCALE;
	}

	return {
		canvas,
		context,
		imageData,
		pixels: imageData.data,
		gridWidth,
		gridHeight,
		drawWidth: gridWidth * CELL_SIZE,
		drawHeight: gridHeight * CELL_SIZE,
		xNoise,
		yNoise,
	};
}

function drawGrid(
	surface: GridSurface,
	time: number,
	palette: Palette,
	noise: PerlinNoise,
): void {
	const { pixels, gridWidth, gridHeight, xNoise, yNoise } = surface;
	const [c0, c1, c2, c3] = palette;

	for (let y = 0; y < gridHeight; y++) {
		const yOffset = y * gridWidth;
		const noiseY = yNoise[y];

		for (let x = 0; x < gridWidth; x++) {
			const noiseValue = noise.noise(xNoise[x] + time, noiseY);
			let start: RGBTuple;
			let end: RGBTuple;
			let amount: number;

			if (noiseValue < 0.33) {
				start = c0;
				end = c1;
				amount = noiseValue / 0.33;
			} else if (noiseValue < 0.66) {
				start = c1;
				end = c2;
				amount = (noiseValue - 0.33) / 0.33;
			} else {
				start = c2;
				end = c3;
				amount = (noiseValue - 0.66) / 0.34;
			}

			const index = (yOffset + x) * 4;
			pixels[index] = start[0] + (end[0] - start[0]) * amount;
			pixels[index + 1] = start[1] + (end[1] - start[1]) * amount;
			pixels[index + 2] = start[2] + (end[2] - start[2]) * amount;
			pixels[index + 3] = 255;
		}
	}

	surface.context.putImageData(surface.imageData, 0, 0);
}

function viewportSize(): { width: number; height: number } {
	return {
		width: Math.max(1, Math.floor(window.innerWidth)),
		height: Math.max(1, Math.floor(window.innerHeight)),
	};
}

export default function NoiseBackground(): ReactElement {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const context = canvas.getContext("2d", { alpha: false });
		if (!context) return;

		const palette =
			CURATED_PALETTES[Math.floor(Math.random() * CURATED_PALETTES.length)] ??
			CURATED_PALETTES[0];
		const noise = new PerlinNoise();
		let frameTime = 0;
		let size = viewportSize();
		let surface = createGridSurface(size);
		let rafId = 0;
		let resizeRafId = 0;
		let lastDraw = 0;

		const reducedMotionQuery = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		);

		const syncCanvasSize = () => {
			size = viewportSize();
			canvas.width = size.width;
			canvas.height = size.height;
			surface = createGridSurface(size);
			context.imageSmoothingEnabled = false;
		};

		const renderFrame = () => {
			context.imageSmoothingEnabled = false;
			drawGrid(surface, frameTime, palette, noise);
			context.drawImage(
				surface.canvas,
				0,
				0,
				surface.drawWidth,
				surface.drawHeight,
			);
			frameTime += 0.002;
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
			if (reducedMotionQuery.matches || document.hidden || rafId) return;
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

		syncCanvasSize();
		renderFrame();
		startLoop();

		window.addEventListener("resize", handleResize, { passive: true });
		document.addEventListener("visibilitychange", handleVisibility);
		reducedMotionQuery.addEventListener("change", handleMotionChange);

		return () => {
			stopLoop();
			if (resizeRafId) cancelAnimationFrame(resizeRafId);
			window.removeEventListener("resize", handleResize);
			document.removeEventListener("visibilitychange", handleVisibility);
			reducedMotionQuery.removeEventListener("change", handleMotionChange);
		};
	}, []);

	return (
		<canvas
			ref={canvasRef}
			aria-hidden="true"
			className="block h-full w-full"
		/>
	);
}
