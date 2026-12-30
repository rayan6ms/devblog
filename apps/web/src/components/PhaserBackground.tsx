"use client";

import { type ReactElement, useEffect, useRef } from "react";

const CELL_SIZE = 20;
const NOISE_SCALE = 0.002;
const FADE_ALPHA = 25 / 255;
const FRAME_INTERVAL_MS = 1000 / 30;
const PERLIN_YWRAPB = 4;
const PERLIN_YWRAP = 1 << PERLIN_YWRAPB;
const PERLIN_ZWRAPB = 8;
const PERLIN_ZWRAP = 1 << PERLIN_ZWRAPB;
const PERLIN_SIZE = 4095;

type RGBColor = {
	r: number;
	g: number;
	b: number;
};

type Palette = {
	baseColor: RGBColor;
	secondColor: RGBColor;
	thirdColor: RGBColor;
	fourthColor: RGBColor;
};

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
	private perlin = Array.from({ length: PERLIN_SIZE + 1 }, () => Math.random());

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

function getRandomColor(): RGBColor {
	return {
		r: Math.random() * 255,
		g: Math.random() * 255,
		b: Math.random() * 255,
	};
}

function colorDistance(c1: RGBColor, c2: RGBColor): number {
	const rDiff = c1.r - c2.r;
	const gDiff = c1.g - c2.g;
	const bDiff = c1.b - c2.b;

	return Math.sqrt(rDiff * rDiff + gDiff * gDiff + bDiff * bDiff);
}

function selectColors(): Palette {
	const base = getRandomColor();
	let second = getRandomColor();
	let third = getRandomColor();
	let fourth = getRandomColor();

	while (colorDistance(base, second) < 50) {
		second = getRandomColor();
	}
	while (colorDistance(base, third) < 50 || colorDistance(second, third) < 50) {
		third = getRandomColor();
	}
	while (
		colorDistance(base, fourth) < 50 ||
		colorDistance(second, fourth) < 50 ||
		colorDistance(third, fourth) < 50
	) {
		fourth = getRandomColor();
	}

	return {
		baseColor: base,
		secondColor: second,
		thirdColor: third,
		fourthColor: fourth,
	};
}

function mapValue(
	value: number,
	start1: number,
	stop1: number,
	start2: number,
	stop2: number,
): number {
	return start2 + ((stop2 - start2) * (value - start1)) / (stop1 - start1);
}

function lerpColor(start: RGBColor, end: RGBColor, amount: number): RGBColor {
	return {
		r: start.r + (end.r - start.r) * amount,
		g: start.g + (end.g - start.g) * amount,
		b: start.b + (end.b - start.b) * amount,
	};
}

function colorForNoiseValue(noiseValue: number, palette: Palette): RGBColor {
	if (noiseValue < 0.33) {
		return lerpColor(
			palette.baseColor,
			palette.secondColor,
			mapValue(noiseValue, 0, 0.33, 0, 1),
		);
	}

	if (noiseValue < 0.66) {
		return lerpColor(
			palette.secondColor,
			palette.thirdColor,
			mapValue(noiseValue, 0.33, 0.66, 0, 1),
		);
	}

	return lerpColor(
		palette.thirdColor,
		palette.fourthColor,
		mapValue(noiseValue, 0.66, 1, 0, 1),
	);
}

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

	for (let y = 0; y < gridHeight; y++) {
		const yOffset = y * gridWidth;
		const noiseY = yNoise[y];

		for (let x = 0; x < gridWidth; x++) {
			const noiseValue = noise.noise(xNoise[x] + time, noiseY);
			const color = colorForNoiseValue(noiseValue, palette);
			const index = (yOffset + x) * 4;

			pixels[index] = color.r;
			pixels[index + 1] = color.g;
			pixels[index + 2] = color.b;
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

// Native Canvas 2D Perlin noise background (replaces Phaser 4 runtime on auth & 404 pages).
export default function PhaserBackground(): ReactElement {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const context = canvas.getContext("2d", { alpha: false });
		if (!context) return;

		const palette = selectColors();
		const noise = new PerlinNoise();
		let frameTime = 0;
		let size = viewportSize();
		let surface = createGridSurface(size);
		let rafId = 0;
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

		const renderFrame = (fade: boolean) => {
			context.imageSmoothingEnabled = false;
			if (fade) {
				context.fillStyle = `rgba(255, 255, 255, ${FADE_ALPHA})`;
				context.fillRect(0, 0, size.width, size.height);
			}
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
			renderFrame(true);
		};

		const startLoop = () => {
			if (reducedMotionQuery.matches || document.hidden || rafId) return;
			lastDraw = performance.now();
			rafId = requestAnimationFrame(tick);
		};

		const handleResize = () => {
			syncCanvasSize();
			renderFrame(false);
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
		renderFrame(false);
		startLoop();

		window.addEventListener("resize", handleResize, { passive: true });
		document.addEventListener("visibilitychange", handleVisibility);
		reducedMotionQuery.addEventListener("change", handleMotionChange);

		return () => {
			stopLoop();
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
