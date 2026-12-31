/**
 * Deterministic 1D ridged multifractal mountain terrain & world-anchored alpine flora.
 * Every sample is a pure function of (worldX, layerIndex, seed) so mountains glide
 * smoothly across the viewport as solid, coherent landscapes rather than wobbling waves.
 */

export interface MountainLayerSpec {
	index: number;
	/** Relative horizontal scroll speed (0.06 = distant massif, 1.0 = foreground ridge) */
	parallax: number;
	/** Vertical baseline fraction of sky-to-shore height (0 = top, 1 = lake shore) */
	baseYFrac: number;
	/** Peak height amplitude fraction of viewport height */
	amplitudeFrac: number;
	/** Spatial frequency in world pixels */
	frequency: number;
	/** Sharpness exponent for ridged alpine peaks */
	sharpness: number;
	/** Number of fractal octaves */
	octaves: number;
	/** Whether this layer renders snow caps above a relative elevation threshold */
	snowLine: number | null;
	/** Whether this layer renders faceted sunlit/shadowed ridge faces */
	hasFacets: boolean;
	/** Pine forest density (0 = barren rocky alpine, >0 = conifer treeline) */
	treeDensity: number;
	/** Pine tree average height in px at 800px reference viewport height */
	treeScale: number;
	/** Mist band strength sitting directly in front of this ridge */
	mistStrength: number;
}

export const MOUNTAIN_LAYERS: MountainLayerSpec[] = [
	// 0: Distant towering snow-capped alpine massif
	{
		index: 0,
		parallax: 0.065,
		baseYFrac: 0.59,
		amplitudeFrac: 0.36,
		frequency: 0.0029,
		sharpness: 1.9,
		octaves: 5,
		snowLine: 0.44,
		hasFacets: true,
		treeDensity: 0,
		treeScale: 0,
		mistStrength: 1.0,
	},
	// 1: High jagged secondary range
	{
		index: 1,
		parallax: 0.14,
		baseYFrac: 0.67,
		amplitudeFrac: 0.28,
		frequency: 0.0036,
		sharpness: 1.75,
		octaves: 5,
		snowLine: 0.56,
		hasFacets: true,
		treeDensity: 0,
		treeScale: 0,
		mistStrength: 0.85,
	},
	// 2: Mid-range dramatic rocky peaks
	{
		index: 2,
		parallax: 0.26,
		baseYFrac: 0.74,
		amplitudeFrac: 0.22,
		frequency: 0.0044,
		sharpness: 1.58,
		octaves: 4,
		snowLine: null,
		hasFacets: true,
		treeDensity: 0.18,
		treeScale: 8,
		mistStrength: 0.72,
	},
	// 3: Wooded foothills & valleys
	{
		index: 3,
		parallax: 0.43,
		baseYFrac: 0.79,
		amplitudeFrac: 0.16,
		frequency: 0.0044,
		sharpness: 1.38,
		octaves: 4,
		snowLine: null,
		hasFacets: true,
		treeDensity: 0.42,
		treeScale: 12,
		mistStrength: 0.58,
	},
	// 4: Near forested mountain ridge
	{
		index: 4,
		parallax: 0.68,
		baseYFrac: 0.86,
		amplitudeFrac: 0.125,
		frequency: 0.0052,
		sharpness: 1.25,
		octaves: 3,
		snowLine: null,
		hasFacets: false,
		treeDensity: 0.72,
		treeScale: 18,
		mistStrength: 0.42,
	},
	// 5: Foreground pine shoreline silhouettes framing the lake
	{
		index: 5,
		parallax: 1.0,
		baseYFrac: 0.945,
		amplitudeFrac: 0.075,
		frequency: 0.0062,
		sharpness: 1.15,
		octaves: 3,
		snowLine: null,
		hasFacets: false,
		treeDensity: 0.88,
		treeScale: 26,
		mistStrength: 0.22,
	},
];

/** Fast deterministic hash from integer -> [0, 1) */
export function hash1i(n: number, seed: number): number {
	let x = (n | 0) ^ ((seed | 0) * 0x27d4eb2d);
	x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
	x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
	x ^= x >>> 16;
	return (x >>> 0) / 4294967296;
}

function fade(t: number): number {
	return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Smooth 1D value noise in [-1, 1] */
export function valueNoise1D(x: number, seed: number): number {
	const xi = Math.floor(x);
	const xf = x - xi;
	const a = hash1i(xi, seed) * 2 - 1;
	const b = hash1i(xi + 1, seed) * 2 - 1;
	return a + (b - a) * fade(xf);
}

/**
 * Ridged multifractal 1D elevation in [0, 1].
 * Uses gentle domain warp for asymmetric geological peaks + weighted ridged octaves
 * so valleys sweep smoothly while peaks crest cleanly like real alpine ranges.
 */
export function sampleMountainElevation(
	worldX: number,
	layer: MountainLayerSpec,
	seed: number,
): number {
	const layerSeed = seed * 31 + layer.index * 997 + 131;
	const scaledX = worldX * layer.frequency;

	// Subtle domain warping makes mountain flanks asymmetric and geological
	const warp = valueNoise1D(scaledX * 0.42 + 19.3, layerSeed + 17) * 0.52;
	let x = scaledX + warp;

	let sum = 0;
	let weight = 1;
	let amp = 0.54;
	let norm = 0;

	for (let o = 0; o < layer.octaves; o++) {
		const n = valueNoise1D(x, layerSeed + o * 53);
		// Ridge transform: sharp crests at zero crossings
		let signal = 1 - Math.abs(n);
		signal = Math.pow(Math.max(0, signal), layer.sharpness);
		signal *= weight;
		// Modulate finer detail by broader ridge elevation so valleys stay calm
		weight = Math.max(0.22, Math.min(1, signal * 1.65));

		sum += signal * amp;
		norm += amp;
		x = x * 2.08 + 11.73;
		amp *= 0.48;
	}

	// Add broad macro swell so there are dramatic alpine massifs & graceful saddles
	const macro = (valueNoise1D(scaledX * 0.32 - 7.1, layerSeed + 409) + 1) * 0.5;
	const macroEnvelope = 0.56 + 0.44 * Math.pow(macro, 1.05);

	const normalized = norm > 0 ? sum / norm : 0;
	// Gently lift upper ridges so prominent peaks stand out dramatically
	return Math.max(0, Math.min(1, Math.pow(normalized, 0.92) * macroEnvelope));
}

export interface SampledLayer {
	spec: MountainLayerSpec;
	xs: Float32Array;
	ys: Float32Array;
	elevations: Float32Array;
	worldXs: Float32Array;
	count: number;
}

export function createSampleBuffers(maxSamples: number): SampledLayer[] {
	return MOUNTAIN_LAYERS.map((spec) => ({
		spec,
		xs: new Float32Array(maxSamples),
		ys: new Float32Array(maxSamples),
		elevations: new Float32Array(maxSamples),
		worldXs: new Float32Array(maxSamples),
		count: 0,
	}));
}
