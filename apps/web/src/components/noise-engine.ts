export const CELL_SIZE = 20;
export const NOISE_SCALE = 0.002;
export const FRAME_INTERVAL_MS = 1000 / 30;
export const FRAME_TIME_STEP = 0.002;

const PERLIN_YWRAPB = 4;
const PERLIN_YWRAP = 1 << PERLIN_YWRAPB;
const PERLIN_SIZE = 4095;
const PERLIN_OCTAVES = 4;
const PALETTE_LUT_SIZE = 2048;

export type RGBTuple = readonly [number, number, number];
export type Palette = readonly [RGBTuple, RGBTuple, RGBTuple, RGBTuple];
export type NoiseOverlayTint = {
	readonly color: RGBTuple;
	readonly alpha: number;
};

export const CURATED_PALETTES: readonly Palette[] = [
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

/**
 * Builds an endian-safe packed RGBA Uint32 lookup table for a 4-stop palette.
 * When `overlayTint` is supplied, blends the flat source-over overlay color directly
 * into the LUT so callers can avoid a separate full-viewport composited overlay layer.
 * Writing via Uint8ClampedArray guarantees identical rounding and byte order
 * to direct ImageData.data writes on any CPU architecture.
 */
export function buildPaletteLut(palette: Palette, overlayTint?: NoiseOverlayTint): Uint32Array {
	const [c0, c1, c2, c3] = palette;
	const bytes = new Uint8ClampedArray(PALETTE_LUT_SIZE * 4);
	const denom = PALETTE_LUT_SIZE - 1;
	const tintAlpha = overlayTint ? Math.max(0, Math.min(1, overlayTint.alpha)) : 0;
	const invTintAlpha = 1 - tintAlpha;
	const tintR = overlayTint ? overlayTint.color[0] * tintAlpha : 0;
	const tintG = overlayTint ? overlayTint.color[1] * tintAlpha : 0;
	const tintB = overlayTint ? overlayTint.color[2] * tintAlpha : 0;

	for (let i = 0; i < PALETTE_LUT_SIZE; i++) {
		const noiseValue = i / denom;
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

		const r = start[0] + (end[0] - start[0]) * amount;
		const g = start[1] + (end[1] - start[1]) * amount;
		const b = start[2] + (end[2] - start[2]) * amount;
		const offset = i * 4;
		if (tintAlpha > 0) {
			bytes[offset] = r * invTintAlpha + tintR;
			bytes[offset + 1] = g * invTintAlpha + tintG;
			bytes[offset + 2] = b * invTintAlpha + tintB;
		} else {
			bytes[offset] = r;
			bytes[offset + 1] = g;
			bytes[offset + 2] = b;
		}
		bytes[offset + 3] = 255;
	}

	return new Uint32Array(bytes.buffer);
}

const paletteLutCache = new Map<string, Uint32Array>();

export function getCachedPaletteLut(
	paletteIndex: number,
	overlayTint?: NoiseOverlayTint,
): Uint32Array {
	const safeIndex = paletteIndex >= 0 && paletteIndex < CURATED_PALETTES.length ? paletteIndex : 0;
	const tintAlpha = overlayTint ? Math.max(0, Math.min(1, overlayTint.alpha)) : 0;
	const key =
		tintAlpha > 0 && overlayTint
			? `${safeIndex}:${overlayTint.color[0]},${overlayTint.color[1]},${overlayTint.color[2]},${tintAlpha}`
			: `${safeIndex}`;

	let cached = paletteLutCache.get(key);
	if (!cached) {
		cached = buildPaletteLut(
			CURATED_PALETTES[safeIndex] ?? CURATED_PALETTES[0],
			tintAlpha > 0 ? overlayTint : undefined,
		);
		paletteLutCache.set(key, cached);
	}
	return cached;
}

export type NoiseGridState = {
	gridWidth: number;
	gridHeight: number;
	drawWidth: number;
	drawHeight: number;
	xNoise: Float32Array;
	// Precomputed per-octave X buffers (length = gridWidth * PERLIN_OCTAVES)
	xIndex: Int32Array;
	xFade: Float32Array;
	// Precomputed per-octave Y buffers (length = gridHeight * PERLIN_OCTAVES)
	yShiftedIndex: Int32Array;
	yFade: Float32Array;
};

export function createPerlinTable(random: () => number = Math.random): Float32Array {
	const table = new Float32Array(PERLIN_SIZE + 1);
	for (let i = 0; i <= PERLIN_SIZE; i++) {
		table[i] = random();
	}
	return table;
}

export function createNoiseGridState(width: number, height: number): NoiseGridState {
	const gridWidth = Math.max(1, Math.ceil(width / CELL_SIZE));
	const gridHeight = Math.max(1, Math.ceil(height / CELL_SIZE));
	const xNoise = new Float32Array(gridWidth);
	const xIndex = new Int32Array(gridWidth * PERLIN_OCTAVES);
	const xFade = new Float32Array(gridWidth * PERLIN_OCTAVES);
	const yShiftedIndex = new Int32Array(gridHeight * PERLIN_OCTAVES);
	const yFade = new Float32Array(gridHeight * PERLIN_OCTAVES);

	for (let x = 0; x < gridWidth; x++) {
		xNoise[x] = x * CELL_SIZE * NOISE_SCALE;
	}

	// Y coordinates never change across frames, so precompute all 4 octaves once per resize.
	for (let y = 0; y < gridHeight; y++) {
		const rawY = y * CELL_SIZE * NOISE_SCALE;
		let yi = Math.floor(rawY);
		let yf = rawY - yi;
		const base = y * PERLIN_OCTAVES;

		for (let octave = 0; octave < PERLIN_OCTAVES; octave++) {
			yShiftedIndex[base + octave] = yi << PERLIN_YWRAPB;
			yFade[base + octave] = 0.5 * (1 - Math.cos(yf * Math.PI));

			yi <<= 1;
			yf *= 2;
			if (yf >= 1) {
				yi++;
				yf--;
			}
		}
	}

	return {
		gridWidth,
		gridHeight,
		drawWidth: gridWidth * CELL_SIZE,
		drawHeight: gridHeight * CELL_SIZE,
		xNoise,
		xIndex,
		xFade,
		yShiftedIndex,
		yFade,
	};
}

/**
 * Renders 4-octave 2D Perlin noise (z = 0) into a packed Uint32 RGBA pixel buffer.
 * Precomputing X octaves once per column and Y octaves once per resize cuts
 * Math.cos calls by >150x and removes all dead Z-slice work.
 */
export function renderNoisePixels(
	state: NoiseGridState,
	time: number,
	perlin: Float32Array,
	paletteLut: Uint32Array,
	pixels32: Uint32Array,
): void {
	const { gridWidth, gridHeight, xNoise, xIndex, xFade, yShiftedIndex, yFade } = state;
	const lutScale = PALETTE_LUT_SIZE - 1;

	// Precompute all 4 octaves for each column once per frame.
	for (let x = 0; x < gridWidth; x++) {
		let rawX = xNoise[x] + time;
		if (rawX < 0) rawX = -rawX;
		let xi = Math.floor(rawX);
		let xf = rawX - xi;
		const base = x * PERLIN_OCTAVES;

		for (let octave = 0; octave < PERLIN_OCTAVES; octave++) {
			xIndex[base + octave] = xi;
			xFade[base + octave] = 0.5 * (1 - Math.cos(xf * Math.PI));

			xi <<= 1;
			xf *= 2;
			if (xf >= 1) {
				xi++;
				xf--;
			}
		}
	}

	for (let y = 0; y < gridHeight; y++) {
		const yBase = y * PERLIN_OCTAVES;
		const y0 = yShiftedIndex[yBase];
		const y1 = yShiftedIndex[yBase + 1];
		const y2 = yShiftedIndex[yBase + 2];
		const y3 = yShiftedIndex[yBase + 3];
		const ry0 = yFade[yBase];
		const ry1 = yFade[yBase + 1];
		const ry2 = yFade[yBase + 2];
		const ry3 = yFade[yBase + 3];
		const rowOffset = y * gridWidth;

		for (let x = 0; x < gridWidth; x++) {
			const xBase = x * PERLIN_OCTAVES;

			// Octave 0 (amplitude 0.5)
			let off = xIndex[xBase] + y0;
			let rx = xFade[xBase];
			let n1 = perlin[off & PERLIN_SIZE];
			n1 += rx * (perlin[(off + 1) & PERLIN_SIZE] - n1);
			let n2 = perlin[(off + PERLIN_YWRAP) & PERLIN_SIZE];
			n2 += rx * (perlin[(off + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n2);
			let total = (n1 + ry0 * (n2 - n1)) * 0.5;

			// Octave 1 (amplitude 0.25)
			off = xIndex[xBase + 1] + y1;
			rx = xFade[xBase + 1];
			n1 = perlin[off & PERLIN_SIZE];
			n1 += rx * (perlin[(off + 1) & PERLIN_SIZE] - n1);
			n2 = perlin[(off + PERLIN_YWRAP) & PERLIN_SIZE];
			n2 += rx * (perlin[(off + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n2);
			total += (n1 + ry1 * (n2 - n1)) * 0.25;

			// Octave 2 (amplitude 0.125)
			off = xIndex[xBase + 2] + y2;
			rx = xFade[xBase + 2];
			n1 = perlin[off & PERLIN_SIZE];
			n1 += rx * (perlin[(off + 1) & PERLIN_SIZE] - n1);
			n2 = perlin[(off + PERLIN_YWRAP) & PERLIN_SIZE];
			n2 += rx * (perlin[(off + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n2);
			total += (n1 + ry2 * (n2 - n1)) * 0.125;

			// Octave 3 (amplitude 0.0625)
			off = xIndex[xBase + 3] + y3;
			rx = xFade[xBase + 3];
			n1 = perlin[off & PERLIN_SIZE];
			n1 += rx * (perlin[(off + 1) & PERLIN_SIZE] - n1);
			n2 = perlin[(off + PERLIN_YWRAP) & PERLIN_SIZE];
			n2 += rx * (perlin[(off + PERLIN_YWRAP + 1) & PERLIN_SIZE] - n2);
			total += (n1 + ry3 * (n2 - n1)) * 0.0625;

			let lutIdx = (total * lutScale + 0.5) | 0;
			if (lutIdx < 0) lutIdx = 0;
			else if (lutIdx > lutScale) lutIdx = lutScale;

			pixels32[rowOffset + x] = paletteLut[lutIdx];
		}
	}
}
