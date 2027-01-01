import { describe, expect, it } from "bun:test";
import {
	buildPaletteLut,
	CELL_SIZE,
	CURATED_PALETTES,
	createNoiseGridState,
	createPerlinTable,
	getCachedPaletteLut,
	NOISE_SCALE,
	type NoiseOverlayTint,
	type Palette,
	type RGBTuple,
	renderNoisePixels,
} from "./noise-engine";

// Reference implementation matching the original 3D PerlinNoise + RGB interpolation.
function referenceRender(
	width: number,
	height: number,
	time: number,
	perlin: Float32Array,
	palette: Palette,
): Uint8ClampedArray {
	const gridWidth = Math.ceil(width / CELL_SIZE);
	const gridHeight = Math.ceil(height / CELL_SIZE);
	const pixels = new Uint8ClampedArray(gridWidth * gridHeight * 4);
	const [c0, c1, c2, c3] = palette;

	const scaledCosine = (v: number) => 0.5 * (1 - Math.cos(v * Math.PI));
	const noise3d = (x: number, y: number, z = 0) => {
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
		for (let octave = 0; octave < 4; octave++) {
			let offset = xi + (yi << 4) + (zi << 8);
			const rxf = scaledCosine(xf);
			const ryf = scaledCosine(yf);
			let n1 = perlin[offset & 4095];
			n1 += rxf * (perlin[(offset + 1) & 4095] - n1);
			let n2 = perlin[(offset + 16) & 4095];
			n2 += rxf * (perlin[(offset + 16 + 1) & 4095] - n2);
			n1 += ryf * (n2 - n1);

			offset += 256;
			n2 = perlin[offset & 4095];
			n2 += rxf * (perlin[(offset + 1) & 4095] - n2);
			let n3 = perlin[(offset + 16) & 4095];
			n3 += rxf * (perlin[(offset + 16 + 1) & 4095] - n3);
			n2 += ryf * (n3 - n2);

			n1 += scaledCosine(zf) * (n2 - n1);
			total += n1 * amplitude;
			amplitude *= 0.5;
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
	};

	for (let y = 0; y < gridHeight; y++) {
		for (let x = 0; x < gridWidth; x++) {
			const noiseValue = noise3d(x * CELL_SIZE * NOISE_SCALE + time, y * CELL_SIZE * NOISE_SCALE);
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
			const idx = (y * gridWidth + x) * 4;
			pixels[idx] = start[0] + (end[0] - start[0]) * amount;
			pixels[idx + 1] = start[1] + (end[1] - start[1]) * amount;
			pixels[idx + 2] = start[2] + (end[2] - start[2]) * amount;
			pixels[idx + 3] = 255;
		}
	}

	return pixels;
}

describe("noise-engine", () => {
	it("matches reference 3D Perlin noise output within <=1 LSB per channel across palettes and frames", () => {
		let seed = 42;
		const deterministicRandom = () => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 0x100000000;
		};
		const perlin = createPerlinTable(deterministicRandom);
		const width = 640;
		const height = 360;
		const state = createNoiseGridState(width, height);

		for (const palette of CURATED_PALETTES) {
			const lut = buildPaletteLut(palette);
			for (const time of [0, 0.002, 0.5, 3.14159]) {
				const expected = referenceRender(width, height, time, perlin, palette);
				const actualBytes = new Uint8ClampedArray(state.gridWidth * state.gridHeight * 4);
				const actual32 = new Uint32Array(actualBytes.buffer);
				renderNoisePixels(state, time, perlin, lut, actual32);

				expect(actualBytes.length).toBe(expected.length);
				let maxDiff = 0;
				for (let i = 0; i < expected.length; i++) {
					const diff = Math.abs(actualBytes[i] - expected[i]);
					if (diff > maxDiff) maxDiff = diff;
				}
				// 2048-entry LUT quantization produces at most +/- 1 LSB per channel.
				expect(maxDiff).toBeLessThanOrEqual(1);
			}
		}
	});

	it("bakes flat overlay tint into the palette LUT matching sRGB source-over compositing within <=1 LSB", () => {
		const tint: NoiseOverlayTint = { color: [20, 23, 26], alpha: 0.35 };
		const invAlpha = 1 - tint.alpha;

		for (let i = 0; i < CURATED_PALETTES.length; i++) {
			const palette = CURATED_PALETTES[i];
			const untintedBytes = new Uint8ClampedArray(buildPaletteLut(palette).buffer);
			const tintedBytes = new Uint8ClampedArray(buildPaletteLut(palette, tint).buffer);

			expect(tintedBytes.length).toBe(untintedBytes.length);
			let maxDiff = 0;
			for (let offset = 0; offset < untintedBytes.length; offset += 4) {
				const expR = Math.round(untintedBytes[offset] * invAlpha + tint.color[0] * tint.alpha);
				const expG = Math.round(untintedBytes[offset + 1] * invAlpha + tint.color[1] * tint.alpha);
				const expB = Math.round(untintedBytes[offset + 2] * invAlpha + tint.color[2] * tint.alpha);
				maxDiff = Math.max(
					maxDiff,
					Math.abs(tintedBytes[offset] - expR),
					Math.abs(tintedBytes[offset + 1] - expG),
					Math.abs(tintedBytes[offset + 2] - expB),
				);
				expect(tintedBytes[offset + 3]).toBe(255);
			}
			expect(maxDiff).toBeLessThanOrEqual(1);

			// Cached LUT returns the exact same Uint32Array instance for identical inputs
			expect(getCachedPaletteLut(i, tint)).toBe(getCachedPaletteLut(i, tint));
			expect(getCachedPaletteLut(i)).toBe(getCachedPaletteLut(i));
			expect(getCachedPaletteLut(i, tint)).not.toBe(getCachedPaletteLut(i));
		}
	});
});
