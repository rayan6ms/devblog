import {
	BG_PACKED,
	FULL_SV_HUE_LUT,
	NOISE_Z1,
	NOISE_Z2,
	fastNoise,
	fastNoiseDrift,
	fastNoiseSign,
	hsvToPacked,
	lerpHue,
	noiseValue3D,
	packCellMeta,
	unpackMetaHue,
	unpackMetaVMul,
	wrap360,
} from "./color";
import {
	BRUSH_DENSITY,
	type DirtyRect,
	GRAVITY,
	SLEEP_CHECK,
	type SettingsSnapshot,
	VEL_MAX,
} from "./types";

export const CELL_EMPTY = 0;
export const CELL_WALL = 1;
export const CELL_SAND = 2;
const CELL_SKIP_BIT = 0x80;

// Q4.4 fixed-point velocity stored in a single Uint8Array (1.0 = 16, max 14.0 = 224).
const VEL_ONE = 16;
const VEL_MAX_Q4 = VEL_MAX * 16; // 224

const CHUNK_SHIFT = 5; // 32x32 spatial chunks
const CHUNK_SIZE = 1 << CHUNK_SHIFT;
const CHUNK_MASK = CHUNK_SIZE - 1;

const ANALOGOUS_OFFSETS = [-30, -15, 0, 15, 30] as const;
const TRIAD_OFFSETS = [0, 120, 240] as const;

/**
 * High-performance falling sand simulation engine.
 *
 * Architecture highlights:
 * - Structure-of-Arrays (SoA) flat TypedArrays (zero per-particle objects, zero GC).
 * - 1-cell solid WALL sentinel border around the grid eliminates all bounds checks
 *   from the inner physics raycast loop.
 * - Row-major 32x32 double-buffered spatial dirty-rect chunks (`cy -> ly -> cx -> lx`):
 *   every row completes across all dirty chunks in strict monotonic X order before the
 *   row above starts—guaranteeing bit-exact parity with a full-board row-by-row scan
 *   with ZERO vertical chunk seams, while skipping sleeping chunks in O(1).
 * - Deferred single-write velocity raycasting: resolves full multi-step path in read-only
 *   L1/L2-cached `type[]`, then writes `src`/`dst` once.
 * - Direct packed RGBA `Uint32Array` framebuffer + tight global dirty bounding box for
 *   zero-copy sub-rectangle WebGL2 `texSubImage2D` / Canvas2D `putImageData` uploads.
 */
export class FallingSandEngine {
	cols = 0;
	rows = 0;
	stride = 0;
	chunkCols = 0;
	chunkRows = 0;
	chunkCount = 0;

	// Padded (cols + 2) x (rows + 2) simulation arrays
	type = new Uint8Array(0);
	vel = new Uint8Array(0);
	stuck = new Uint8Array(0);
	meta = new Uint16Array(0);
	pixels = new Uint32Array(0);
	pixelBytes = new Uint8Array(0);

	// Double-buffered 32x32 chunk dirty bounding boxes (local coords 0..31)
	private currMinX = new Uint8Array(0);
	private currMinY = new Uint8Array(0);
	private currMaxX = new Uint8Array(0);
	private currMaxY = new Uint8Array(0);
	private nextMinX = new Uint8Array(0);
	private nextMinY = new Uint8Array(0);
	private nextMaxX = new Uint8Array(0);
	private nextMaxY = new Uint8Array(0);

	// Per-chunk-row Y bounds so clean chunk rows are skipped in O(1)
	private currRowMinY = new Uint8Array(0);
	private currRowMaxY = new Uint8Array(0);
	private nextRowMinY = new Uint8Array(0);
	private nextRowMaxY = new Uint8Array(0);

	// Global render dirty bounding box (world coords 0..cols-1, 0..rows-1)
	private dirtyMinX = 0;
	private dirtyMinY = 0;
	private dirtyMaxX = -1;
	private dirtyMaxY = -1;
	private readonly dirtyOut: DirtyRect = {
		dirty: false,
		minX: 0,
		minY: 0,
		maxX: -1,
		maxY: -1,
	};

	// Reusable list of cells temporarily tagged with CELL_SKIP_BIT when sliding
	// horizontally ahead of the scan cursor (cleared at end of step — never stale).
	private skipClearBuf = new Int32Array(256);
	private skipClearCount = 0;

	frameId = 0;
	hueValue = 200;
	private gravAccum = 0;
	private rngState = 0x9e3779b9;

	constructor(cols = 1, rows = 1) {
		this.resize(cols, rows);
	}

	private nextRandU32(): number {
		let x = this.rngState | 0;
		x ^= x << 13;
		x ^= x >>> 17;
		x ^= x << 5;
		this.rngState = x;
		return x >>> 0;
	}

	private nextRand01(): number {
		return this.nextRandU32() * 2.3283064365386963e-10; // 1 / 2^32
	}

	resize(cols: number, rows: number): void {
		const nextCols = Math.max(1, cols | 0);
		const nextRows = Math.max(1, rows | 0);

		this.cols = nextCols;
		this.rows = nextRows;
		this.stride = nextCols + 2;
		this.chunkCols = (nextCols + CHUNK_MASK) >> CHUNK_SHIFT;
		this.chunkRows = (nextRows + CHUNK_MASK) >> CHUNK_SHIFT;
		this.chunkCount = this.chunkCols * this.chunkRows;

		const total = this.stride * (nextRows + 2);
		this.type = new Uint8Array(total);
		this.vel = new Uint8Array(total);
		this.stuck = new Uint8Array(total);
		this.meta = new Uint16Array(total);
		this.pixels = new Uint32Array(total);
		this.pixelBytes = new Uint8Array(this.pixels.buffer);

		this.currMinX = new Uint8Array(this.chunkCount);
		this.currMinY = new Uint8Array(this.chunkCount);
		this.currMaxX = new Uint8Array(this.chunkCount);
		this.currMaxY = new Uint8Array(this.chunkCount);
		this.nextMinX = new Uint8Array(this.chunkCount);
		this.nextMinY = new Uint8Array(this.chunkCount);
		this.nextMaxX = new Uint8Array(this.chunkCount);
		this.nextMaxY = new Uint8Array(this.chunkCount);

		this.currRowMinY = new Uint8Array(this.chunkRows);
		this.currRowMaxY = new Uint8Array(this.chunkRows);
		this.nextRowMinY = new Uint8Array(this.chunkRows);
		this.nextRowMaxY = new Uint8Array(this.chunkRows);

		this.clear();
	}

	clear(): void {
		const stride = this.stride;
		const cols = this.cols;
		const rows = this.rows;

		this.type.fill(CELL_EMPTY);
		this.vel.fill(0);
		this.stuck.fill(0);
		this.meta.fill(0);
		this.pixels.fill(BG_PACKED);

		// Install 1-cell solid WALL sentinel border around the entire simulation area.
		const bottomRow = (rows + 1) * stride;
		for (let x = 0; x < stride; x++) {
			this.type[x] = CELL_WALL;
			this.type[bottomRow + x] = CELL_WALL;
		}
		for (let y = 0; y < rows + 2; y++) {
			const rowStart = y * stride;
			this.type[rowStart] = CELL_WALL;
			this.type[rowStart + cols + 1] = CELL_WALL;
		}

		this.currMinX.fill(255);
		this.currMinY.fill(255);
		this.currMaxX.fill(0);
		this.currMaxY.fill(0);
		this.nextMinX.fill(255);
		this.nextMinY.fill(255);
		this.nextMaxX.fill(0);
		this.nextMaxY.fill(0);

		this.currRowMinY.fill(255);
		this.currRowMaxY.fill(0);
		this.nextRowMinY.fill(255);
		this.nextRowMaxY.fill(0);

		this.frameId = 0;
		this.gravAccum = 0;
		this.skipClearCount = 0;
		this.markFullDirty();
	}

	markFullDirty(): void {
		this.dirtyMinX = 0;
		this.dirtyMinY = 0;
		this.dirtyMaxX = this.cols - 1;
		this.dirtyMaxY = this.rows - 1;
	}

	private markDirtyCell(c: number, r: number): void {
		if (c < this.dirtyMinX) this.dirtyMinX = c;
		if (c > this.dirtyMaxX) this.dirtyMaxX = c;
		if (r < this.dirtyMinY) this.dirtyMinY = r;
		if (r > this.dirtyMaxY) this.dirtyMaxY = r;
	}

	consumeDirtyRect(): DirtyRect {
		const out = this.dirtyOut;
		if (this.dirtyMinX > this.dirtyMaxX || this.dirtyMinY > this.dirtyMaxY) {
			out.dirty = false;
			return out;
		}
		out.dirty = true;
		out.minX = this.dirtyMinX < 0 ? 0 : this.dirtyMinX;
		out.minY = this.dirtyMinY < 0 ? 0 : this.dirtyMinY;
		out.maxX = this.dirtyMaxX >= this.cols ? this.cols - 1 : this.dirtyMaxX;
		out.maxY = this.dirtyMaxY >= this.rows ? this.rows - 1 : this.dirtyMaxY;

		this.dirtyMinX = this.cols;
		this.dirtyMinY = this.rows;
		this.dirtyMaxX = -1;
		this.dirtyMaxY = -1;
		return out;
	}

	private wakeCell3x3Next(c: number, r: number): void {
		const x0 = c > 0 ? c - 1 : 0;
		const x1 = c + 1 < this.cols ? c + 1 : this.cols - 1;
		const y0 = r > 0 ? r - 1 : 0;
		const y1 = r + 1 < this.rows ? r + 1 : this.rows - 1;
		const cx0 = x0 >> CHUNK_SHIFT;
		const cx1 = x1 >> CHUNK_SHIFT;
		const cy0 = y0 >> CHUNK_SHIFT;
		const cy1 = y1 >> CHUNK_SHIFT;
		const ccols = this.chunkCols;
		const nMinX = this.nextMinX;
		const nMaxX = this.nextMaxX;
		const nMinY = this.nextMinY;
		const nMaxY = this.nextMaxY;
		const nRowMinY = this.nextRowMinY;
		const nRowMaxY = this.nextRowMaxY;

		for (let ncy = cy0; ncy <= cy1; ncy++) {
			const r0 = ncy === cy0 ? y0 & CHUNK_MASK : 0;
			const r1 = ncy === cy1 ? y1 & CHUNK_MASK : CHUNK_MASK;
			if (r0 < nRowMinY[ncy]) nRowMinY[ncy] = r0;
			if (r1 > nRowMaxY[ncy]) nRowMaxY[ncy] = r1;
			const rowOff = ncy * ccols;
			for (let ncx = cx0; ncx <= cx1; ncx++) {
				const l0 = ncx === cx0 ? x0 & CHUNK_MASK : 0;
				const l1 = ncx === cx1 ? x1 & CHUNK_MASK : CHUNK_MASK;
				const ci = rowOff + ncx;
				if (l0 < nMinX[ci]) nMinX[ci] = l0;
				if (l1 > nMaxX[ci]) nMaxX[ci] = l1;
				if (r0 < nMinY[ci]) nMinY[ci] = r0;
				if (r1 > nMaxY[ci]) nMaxY[ci] = r1;
			}
		}
	}

	private wakeRectIn(
		minX: Uint8Array,
		minY: Uint8Array,
		maxX: Uint8Array,
		maxY: Uint8Array,
		rowMinY: Uint8Array,
		rowMaxY: Uint8Array,
		cy: number,
		ci: number,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
	): void {
		if (x0 < minX[ci]) minX[ci] = x0;
		if (x1 > maxX[ci]) maxX[ci] = x1;
		if (y0 < minY[ci]) minY[ci] = y0;
		if (y1 > maxY[ci]) maxY[ci] = y1;
		if (y0 < rowMinY[cy]) rowMinY[cy] = y0;
		if (y1 > rowMaxY[cy]) rowMaxY[cy] = y1;
	}

	private colorForCell(
		c: number,
		r: number,
		hue: number,
		vMul: number,
		cfg: SettingsSnapshot,
	): number {
		if (cfg.palette === "mono") {
			const freq = 1 / Math.max(0.0001, cfg.noiseScale);
			const n = noiseValue3D(c / freq, r / freq, this.frameId * 0.01);
			const s255 = (160 + n * 95 + 0.5) | 0;
			const baseV = (160 + (1 - n) * 95 + 0.5) | 0;
			const v255 = Math.max(0, Math.min(255, (baseV * vMul + 0.5) | 0));
			return hsvToPacked(hue, s255, v255);
		}

		if (cfg.hueMode !== "single" && vMul >= 0.999) {
			const hInt = ((Math.round(wrap360(hue)) % 360) + 360) % 360;
			return FULL_SV_HUE_LUT[hInt];
		}

		const s255 = cfg.hueMode === "single" ? (cfg.singleS * 255 + 0.5) | 0 : 255;
		const baseV = cfg.hueMode === "single" ? (cfg.singleV * 255 + 0.5) | 0 : 255;
		const v255 = Math.max(0, Math.min(255, (baseV * vMul + 0.5) | 0));
		return hsvToPacked(hue, s255, v255);
	}

	private applyPalette(baseHue: number, cfg: SettingsSnapshot): number {
		const origin = wrap360(baseHue);
		const pal = cfg.palette;
		if (pal === "off" || pal === "mono") return origin;

		if (pal === "analogous") {
			const idx = (this.nextRandU32() % 5) | 0;
			return wrap360(origin + ANALOGOUS_OFFSETS[idx] + (this.nextRand01() * 12 - 6));
		}
		if (pal === "complementary") {
			const offset = this.nextRand01() < 0.55 ? 180 : this.nextRand01() < 0.5 ? -20 : 20;
			return wrap360(origin + offset + (this.nextRand01() * 12 - 6));
		}
		if (pal === "triad") {
			const idx = (this.nextRandU32() % 3) | 0;
			const jitter = this.nextRand01() < 0.5 ? this.nextRand01() * 12 - 6 : 0;
			return wrap360(origin + TRIAD_OFFSETS[idx] + jitter);
		}
		return origin;
	}

	private sampleHue(c: number, r: number, cfg: SettingsSnapshot): number {
		let baseHue: number;
		switch (cfg.hueMode) {
			case "single":
				baseHue = cfg.singleHue;
				break;
			case "random":
				baseHue = this.nextRand01() * 360;
				break;
			case "randomLerp": {
				const t = cfg.randT < 0 ? 0 : cfg.randT > 1 ? 1 : cfg.randT;
				const lerped = lerpHue(cfg.randCurrentHue, cfg.randTargetHue, t);
				baseHue = wrap360(lerped + (this.nextRand01() * 70 - 35));
				break;
			}
			case "cycle":
			default:
				baseHue = this.hueValue;
				break;
		}

		let nextHue = this.applyPalette(baseHue, cfg);
		if (cfg.noiseMode === "hue") {
			const freq = 1 / Math.max(0.0001, cfg.noiseScale);
			const n = fastNoise(
				Math.floor(c / freq),
				Math.floor(r / freq),
				Math.floor(this.frameId * 0.6),
			);
			nextHue = wrap360(nextHue + n * 90);
		}
		return nextHue;
	}

	addSandCell(c: number, r: number, color: number, hue = 0, vMul = 1): boolean {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
		const idx = (r + 1) * this.stride + (c + 1);
		if (this.type[idx] !== CELL_EMPTY) return false;
		this.type[idx] = CELL_SAND;
		this.vel[idx] = VEL_ONE;
		this.stuck[idx] = 0;
		this.meta[idx] = packCellMeta(hue, vMul);
		this.pixels[idx] = color;
		this.wakeCell3x3Next(c, r);
		this.markDirtyCell(c, r);
		return true;
	}

	addWallCell(c: number, r: number, color: number): boolean {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
		const idx = (r + 1) * this.stride + (c + 1);
		if (this.type[idx] !== CELL_EMPTY) return false;
		this.type[idx] = CELL_WALL;
		this.vel[idx] = 0;
		this.stuck[idx] = 0;
		this.pixels[idx] = color;
		this.markDirtyCell(c, r);
		return true;
	}

	eraseCell(c: number, r: number): boolean {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
		const idx = (r + 1) * this.stride + (c + 1);
		if (this.type[idx] === CELL_EMPTY) return false;
		this.type[idx] = CELL_EMPTY;
		this.vel[idx] = 0;
		this.stuck[idx] = 0;
		this.meta[idx] = 0;
		this.pixels[idx] = BG_PACKED;
		this.wakeCell3x3Next(c, r);
		this.markDirtyCell(c, r);
		return true;
	}

	private applyShadow(c: number, r: number, hue: number, cfg: SettingsSnapshot): void {
		const layers = Math.max(1, cfg.shadowLayers);
		const dist = Math.max(0, cfg.shadowDist);
		const rows = this.rows;
		const cols = this.cols;
		if (c < 0 || c >= cols) return;

		for (let i = 1; i <= layers; i++) {
			const shadowRow = r + i * dist;
			if (shadowRow < 0 || shadowRow >= rows) continue;
			if (((c + shadowRow) & 1) !== 0) continue;

			const idx = (shadowRow + 1) * this.stride + (c + 1);
			if (this.type[idx] !== CELL_EMPTY) continue;

			const t = i / (layers + 1);
			const vMul = Math.max(0.18, 0.38 - 0.06 * (i - 1)) * (0.9 + 0.05 * t);
			const color = this.colorForCell(c, shadowRow, hue, vMul, cfg);

			if (cfg.solid) {
				this.type[idx] = CELL_WALL;
				this.pixels[idx] = color;
				this.markDirtyCell(c, shadowRow);
			} else {
				this.type[idx] = CELL_SAND;
				this.vel[idx] = VEL_ONE;
				this.stuck[idx] = 0;
				this.meta[idx] = packCellMeta(hue, vMul);
				this.pixels[idx] = color;
				this.wakeCell3x3Next(c, shadowRow);
				this.markDirtyCell(c, shadowRow);
			}
		}
	}

	private applyBrushCell(c: number, r: number, cfg: SettingsSnapshot): void {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return;
		if (this.nextRand01() >= BRUSH_DENSITY) return;

		if (cfg.eraser) {
			this.eraseCell(c, r);
			return;
		}

		const idx = (r + 1) * this.stride + (c + 1);
		if (this.type[idx] !== CELL_EMPTY) return;

		const hue = this.sampleHue(c, r, cfg);
		if (cfg.shadow) {
			this.applyShadow(c, r, hue, cfg);
		}

		const color = this.colorForCell(c, r, hue, 1, cfg);
		if (cfg.solid) {
			this.type[idx] = CELL_WALL;
			this.vel[idx] = 0;
			this.stuck[idx] = 0;
			this.pixels[idx] = color;
			this.markDirtyCell(c, r);
		} else {
			this.type[idx] = CELL_SAND;
			this.vel[idx] = VEL_ONE;
			this.stuck[idx] = 0;
			this.meta[idx] = packCellMeta(hue, 1);
			this.pixels[idx] = color;
			this.wakeCell3x3Next(c, r);
			this.markDirtyCell(c, r);
		}
	}

	private advanceHue(cfg: SettingsSnapshot, fraction = 1): void {
		if (cfg.hueMode === "cycle") {
			this.hueValue = (this.hueValue + 0.9 * fraction) % 360;
		} else if (cfg.hueMode === "randomLerp") {
			cfg.randT += 0.08 * fraction;
			if (cfg.randT >= 1) {
				cfg.randCurrentHue = cfg.randTargetHue;
				cfg.randTargetHue = this.nextRand01() * 360;
				cfg.randT = 0;
			}
		}
	}

	/**
	 * Stamp the current brush once centered at grid cell (midCol, midRow).
	 */
	stampBrush(midCol: number, midRow: number, cfg: SettingsSnapshot, hueFraction = 1): void {
		this.advanceHue(cfg, hueFraction);

		const brushExtent = cfg.brushDiam >> 1;
		const r2 = brushExtent * brushExtent;
		const cohesion = cfg.cohesion;
		const brush = cfg.brush;

		if (brush === "spray") {
			const span = brushExtent * 2 + 1;
			for (let i = 0; i < 96; i++) {
				const dx = ((this.nextRandU32() % span) | 0) - brushExtent;
				const dy = ((this.nextRandU32() % span) | 0) - brushExtent;
				if (dx * dx + dy * dy > r2) continue;
				if (cohesion !== "none" && !matchesCohesion(cohesion, dx, dy)) continue;
				this.applyBrushCell(midCol + dx, midRow + dy, cfg);
			}
			return;
		}

		const isCircle = brush === "circle";
		for (let dy = -brushExtent; dy <= brushExtent; dy++) {
			const dy2 = dy * dy;
			for (let dx = -brushExtent; dx <= brushExtent; dx++) {
				if (isCircle && dx * dx + dy2 > r2) continue;
				if (cohesion !== "none" && !matchesCohesion(cohesion, dx, dy)) continue;
				this.applyBrushCell(midCol + dx, midRow + dy, cfg);
			}
		}
	}

	/**
	 * Smoothly interpolate a brush stroke from (x0, y0) to (x1, y1) in grid coordinates.
	 * Eliminates dotted gaps when swinging the brush fast across the board while
	 * preserving steady density when holding still.
	 */
	strokeBrush(x0: number, y0: number, x1: number, y1: number, cfg: SettingsSnapshot): void {
		const dx = x1 - x0;
		const dy = y1 - y0;
		const dist = Math.hypot(dx, dy);
		const brushExtent = Math.max(1, cfg.brushDiam >> 1);
		const spacing =
			cfg.solid || cfg.eraser
				? Math.max(1, Math.floor(brushExtent * 0.35))
				: Math.max(1, Math.floor(brushExtent * 0.55));

		if (dist < spacing) {
			this.stampBrush(x1 | 0, y1 | 0, cfg, 1);
			return;
		}

		const steps = Math.min(48, Math.max(1, Math.ceil(dist / spacing)));
		const hueFrac = 1 / steps;
		for (let s = 1; s <= steps; s++) {
			const t = s / steps;
			const cx = Math.floor(x0 + dx * t);
			const cy = Math.floor(y0 + dy * t);
			this.stampBrush(cx, cy, cfg, hueFrac);
		}
	}

	/**
	 * Advance the falling sand simulation by 1 tick.
	 * Iterates strictly row-by-row (`cy -> ly -> cx -> lx`) across dirty 32x32 chunks so
	 * every row completes horizontally before the row above runs—zero chunk seams.
	 */
	step(cfg: SettingsSnapshot): number {
		this.frameId += 1;

		// Swap current and next chunk dirty rects (O(1) reference swap + tiny memset).
		let tmp = this.currMinX;
		this.currMinX = this.nextMinX;
		this.nextMinX = tmp;
		tmp = this.currMinY;
		this.currMinY = this.nextMinY;
		this.nextMinY = tmp;
		tmp = this.currMaxX;
		this.currMaxX = this.nextMaxX;
		this.nextMaxX = tmp;
		tmp = this.currMaxY;
		this.currMaxY = this.nextMaxY;
		this.nextMaxY = tmp;
		tmp = this.currRowMinY;
		this.currRowMinY = this.nextRowMinY;
		this.nextRowMinY = tmp;
		tmp = this.currRowMaxY;
		this.currRowMaxY = this.nextRowMaxY;
		this.nextRowMaxY = tmp;

		this.nextMinX.fill(255);
		this.nextMinY.fill(255);
		this.nextMaxX.fill(0);
		this.nextMaxY.fill(0);
		this.nextRowMinY.fill(255);
		this.nextRowMaxY.fill(0);

		const nm = cfg.noiseMode;
		const isOff = nm === "off";
		const isLiquid = nm === "liquid";
		const isGranular = nm === "granular";
		const isDrift = nm === "hue" || isLiquid;
		const isMono = cfg.palette === "mono";

		// Exact fractional Q4.4 gravity accumulation (preserves exact 0.12 / 0.084 / 0.132 rates).
		const gravMul = isLiquid ? 0.7 : isGranular ? 1.1 : 1;
		this.gravAccum += GRAVITY * gravMul * 16;
		const gravStep = this.gravAccum | 0;
		this.gravAccum -= gravStep;

		const sleepThresh = isLiquid
			? Math.round(SLEEP_CHECK * 1.8)
			: isGranular
				? Math.max(3, Math.round(SLEEP_CHECK * 0.75))
				: SLEEP_CHECK;

		const cols = this.cols;
		const rows = this.rows;
		const stride = this.stride;
		const ccols = this.chunkCols;
		const crows = this.chunkRows;

		const type = this.type;
		const vel = this.vel;
		const stuck = this.stuck;
		const meta = this.meta;
		const pixels = this.pixels;

		const cMinX = this.currMinX;
		const cMaxX = this.currMaxX;
		const cMinY = this.currMinY;
		const cMaxY = this.currMaxY;
		const nMinX = this.nextMinX;
		const nMaxX = this.nextMaxX;
		const nMinY = this.nextMinY;
		const nMaxY = this.nextMaxY;
		const cRowMinY = this.currRowMinY;
		const cRowMaxY = this.currRowMaxY;
		const nRowMinY = this.nextRowMinY;
		const nRowMaxY = this.nextRowMaxY;

		const leftFirst = (this.frameId & 1) === 0;
		const diag1 = leftFirst ? stride - 1 : stride + 1;
		const diag2 = leftFirst ? stride + 1 : stride - 1;
		const diag1Dx = leftFirst ? -1 : 1;
		const diag2Dx = -diag1Dx;

		const cxStart = leftFirst ? 0 : ccols - 1;
		const cxEnd = leftFirst ? ccols : -1;
		const cxStep = leftFirst ? 1 : -1;
		const xStep = leftFirst ? 1 : -1;

		// Hoisted pure-integer noise hashes (computed once per frame)
		const z1Hash = Math.imul(this.frameId * 3 + NOISE_Z2, NOISE_Z1) | 0;
		const z2Hash = Math.imul(this.frameId * 2 + NOISE_Z2, NOISE_Z1) | 0;
		const monoInvFreq = isMono ? Math.max(0.0001, cfg.noiseScale) : 0;
		const monoZ = isMono ? this.frameId * 0.01 : 0;

		let rMinX = this.dirtyMinX;
		let rMinY = this.dirtyMinY;
		let rMaxX = this.dirtyMaxX;
		let rMaxY = this.dirtyMaxY;
		let rng = this.rngState | 0;
		let moves = 0;

		for (let cy = crows - 1; cy >= 0; cy--) {
			const rowMaxYRaw = cRowMaxY[cy];
			if (cRowMinY[cy] > rowMaxYRaw) continue;

			const baseR = cy << CHUNK_SHIFT;
			const maxLyCap = baseR + CHUNK_MASK < rows ? CHUNK_MASK : rows - 1 - baseR;
			const startLy = rowMaxYRaw > maxLyCap ? maxLyCap : rowMaxYRaw;
			const rowChunkBase = cy * ccols;

			// Note: cRowMinY[cy] can expand upward dynamically as rows below vacate cells.
			for (let ly = startLy; ly >= cRowMinY[cy]; ly--) {
				const r = baseR + ly;
				const gridRowStart = (r + 1) * stride + 1;

				for (let cx = cxStart; cx !== cxEnd; cx += cxStep) {
					const ci = rowChunkBase + cx;
					if (ly < cMinY[ci] || ly > cMaxY[ci]) continue;

					const minX = cMinX[ci];
					let maxX = cMaxX[ci];
					if (minX > maxX) continue;

					const baseC = cx << CHUNK_SHIFT;
					const maxLxCap = baseC + CHUNK_MASK < cols ? CHUNK_MASK : cols - 1 - baseC;
					if (maxX > maxLxCap) maxX = maxLxCap;

					const rowBase = gridRowStart + baseC;
					const xStart = leftFirst ? minX : maxX;
					const xEnd = leftFirst ? maxX + 1 : minX - 1;

					// Register-accumulated X span for cells that moved on this (cy, ly, cx) slice.
					let moveMinX = 255;
					let moveMaxX = 0;
					// Register-accumulated X span for noise cells still waiting to settle.
					let wakeOnlyMinX = 255;
					let wakeOnlyMaxX = 0;

					for (let lx = xStart; lx !== xEnd; lx += xStep) {
						const src = rowBase + lx;
						if (type[src] !== CELL_SAND) {
							continue;
						}

						let v = vel[src] + gravStep;
						if (v > VEL_MAX_Q4) v = VEL_MAX_Q4;
						const steps = v >> 4;

						let cur = src;
						let dc = baseC + lx;
						let dr = r;

						if (isOff) {
							// Ultra-tight default falling sand fast path: zero bounds checks!
							for (let s = 0; s < steps; s++) {
								if (type[cur + stride] === 0) {
									cur += stride;
									dr++;
								} else if (type[cur + diag1] === 0) {
									cur += diag1;
									dr++;
									dc += diag1Dx;
								} else if (type[cur + diag2] === 0) {
									cur += diag2;
									dr++;
									dc += diag2Dx;
								} else {
									break;
								}
							}
						} else {
							let driftComputed = false;
							let driftDir = 0;
							let jitterComputed = false;
							let jitterDir = 0;

							for (let s = 0; s < steps; s++) {
								if (type[cur + stride] === 0) {
									cur += stride;
									dr++;
								} else if (type[cur + diag1] === 0) {
									cur += diag1;
									dr++;
									dc += diag1Dx;
								} else if (type[cur + diag2] === 0) {
									cur += diag2;
									dr++;
									dc += diag2Dx;
								} else if (isDrift) {
									if (!driftComputed) {
										driftComputed = true;
										driftDir = fastNoiseDrift(dc, dr, z1Hash);
									}
									if (driftDir !== 0 && type[cur + driftDir] === 0) {
										cur += driftDir;
										dc += driftDir;
									} else {
										break;
									}
								} else if (isGranular) {
									if (!jitterComputed) {
										jitterComputed = true;
										rng ^= rng << 13;
										rng ^= rng >>> 17;
										rng ^= rng << 5;
										if ((rng & 3) === 0) {
											jitterDir = (rng & 4) === 0 ? -1 : 1;
										}
									}
									if (jitterDir !== 0 && type[cur + jitterDir] === 0) {
										cur += jitterDir;
										dc += jitterDir;
									} else {
										break;
									}
								} else {
									break;
								}
							}

							if (cur === src && isLiquid) {
								const flowDir = fastNoiseSign(dc, dr, z2Hash);
								if (type[cur + flowDir] === 0) {
									cur += flowDir;
									dc += flowDir;
								}
							}
						}

						if (cur !== src) {
							// If a grain slid horizontally ahead of our scan cursor on the SAME row,
							// tag it with CELL_SKIP_BIT so it isn't stepped twice this frame.
							if (dr === r && (cur - src) * xStep > 0) {
								type[cur] = CELL_SAND | CELL_SKIP_BIT;
								if (this.skipClearCount >= this.skipClearBuf.length) {
									const nextBuf = new Int32Array(this.skipClearBuf.length * 2);
									nextBuf.set(this.skipClearBuf);
									this.skipClearBuf = nextBuf;
								}
								this.skipClearBuf[this.skipClearCount++] = cur;
							} else {
								type[cur] = CELL_SAND;
							}
							type[src] = CELL_EMPTY;
							vel[cur] = v;
							vel[src] = 0;
							stuck[cur] = 0;
							const cellMeta = meta[src];
							meta[cur] = cellMeta;
							meta[src] = 0;

							if (isMono) {
								const n = noiseValue3D(dc * monoInvFreq, dr * monoInvFreq, monoZ);
								const s255 = (160 + n * 95 + 0.5) | 0;
								const baseV = (160 + (1 - n) * 95 + 0.5) | 0;
								const v255 = Math.max(
									0,
									Math.min(255, (baseV * unpackMetaVMul(cellMeta) + 0.5) | 0),
								);
								pixels[cur] = hsvToPacked(unpackMetaHue(cellMeta), s255, v255);
							} else {
								pixels[cur] = pixels[src];
							}
							pixels[src] = BG_PACKED;
							moves++;

							if (lx < moveMinX) moveMinX = lx;
							if (lx > moveMaxX) moveMaxX = lx;

							// Wake destination 3x3 in next (fast path when interior to chunk).
							const dcx = dc >> CHUNK_SHIFT;
							const dcy = dr >> CHUNK_SHIFT;
							const dlx = dc & CHUNK_MASK;
							const dly = dr & CHUNK_MASK;
							const dci = dcy * ccols + dcx;
							const dx0 = dlx > 0 ? dlx - 1 : 0;
							const dx1 = dlx < CHUNK_MASK ? dlx + 1 : CHUNK_MASK;
							const dy0 = dly > 0 ? dly - 1 : 0;
							const dy1 = dly < CHUNK_MASK ? dly + 1 : CHUNK_MASK;

							if (dx0 < nMinX[dci]) nMinX[dci] = dx0;
							if (dx1 > nMaxX[dci]) nMaxX[dci] = dx1;
							if (dy0 < nMinY[dci]) nMinY[dci] = dy0;
							if (dy1 > nMaxY[dci]) nMaxY[dci] = dy1;
							if (dy0 < nRowMinY[dcy]) nRowMinY[dcy] = dy0;
							if (dy1 > nRowMaxY[dcy]) nRowMaxY[dcy] = dy1;

							if (dlx === 0 && dcx > 0) {
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									dcy,
									dci - 1,
									CHUNK_MASK,
									dy0,
									CHUNK_MASK,
									dy1,
								);
							}
							if (dlx === CHUNK_MASK && dcx + 1 < ccols) {
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									dcy,
									dci + 1,
									0,
									dy0,
									0,
									dy1,
								);
							}
							if (dly === 0 && dcy > 0) {
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									dcy - 1,
									dci - ccols,
									dx0,
									CHUNK_MASK,
									dx1,
									CHUNK_MASK,
								);
							}
							if (dly === CHUNK_MASK && dcy + 1 < crows) {
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									dcy + 1,
									dci + ccols,
									dx0,
									0,
									dx1,
									0,
								);
							}

							if (dc < rMinX) rMinX = dc;
							if (dc > rMaxX) rMaxX = dc;
							if (dr < rMinY) rMinY = dr;
							if (dr > rMaxY) rMaxY = dr;
						} else {
							vel[src] = VEL_ONE;

							// In noise-driven modes, keep blocked particles awake briefly so they
							// can sample horizontal drift/flow/jitter before going to sleep.
							if (!isOff && stuck[src] < sleepThresh) {
								stuck[src] += 1;
								if (lx < wakeOnlyMinX) wakeOnlyMinX = lx;
								if (lx > wakeOnlyMaxX) wakeOnlyMaxX = lx;
							}
						}
					}

					// Flush source wakes ONCE per 32-cell horizontal segment!
					if (moveMinX <= moveMaxX) {
						const worldX0 = baseC + moveMinX;
						const worldX1 = baseC + moveMaxX;
						if (worldX0 < rMinX) rMinX = worldX0;
						if (worldX1 > rMaxX) rMaxX = worldX1;
						if (r < rMinY) rMinY = r;
						if (r > rMaxY) rMaxY = r;

						const ex0 = moveMinX > 0 ? moveMinX - 1 : 0;
						const ex1 = moveMaxX < CHUNK_MASK ? moveMaxX + 1 : CHUNK_MASK;
						const ey0 = ly > 0 ? ly - 1 : 0;
						const ey1 = ly < CHUNK_MASK ? ly + 1 : CHUNK_MASK;

						// Wake 3x3 around vacated source span in NEXT frame.
						this.wakeRectIn(
							nMinX,
							nMinY,
							nMaxX,
							nMaxY,
							nRowMinY,
							nRowMaxY,
							cy,
							ci,
							ex0,
							ey0,
							ex1,
							ey1,
						);

						// Wake row (r - 1) in CURRENT frame so cells directly/diagonally above
						// fall into vacated cells in the exact same tick—matching full-grid scan!
						if (ly > 0) {
							const upLy = ly - 1;
							this.wakeRectIn(
								cMinX,
								cMinY,
								cMaxX,
								cMaxY,
								cRowMinY,
								cRowMaxY,
								cy,
								ci,
								ex0,
								upLy,
								ex1,
								upLy,
							);
							if (moveMinX === 0 && cx > 0) {
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									cy,
									ci - 1,
									CHUNK_MASK,
									upLy,
									CHUNK_MASK,
									upLy,
								);
							}
							if (moveMaxX === CHUNK_MASK && cx + 1 < ccols) {
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									cy,
									ci + 1,
									0,
									upLy,
									0,
									upLy,
								);
							}
						} else if (cy > 0) {
							const upCy = cy - 1;
							const upCi = ci - ccols;
							this.wakeRectIn(
								cMinX,
								cMinY,
								cMaxX,
								cMaxY,
								cRowMinY,
								cRowMaxY,
								upCy,
								upCi,
								ex0,
								CHUNK_MASK,
								ex1,
								CHUNK_MASK,
							);
							this.wakeRectIn(
								nMinX,
								nMinY,
								nMaxX,
								nMaxY,
								nRowMinY,
								nRowMaxY,
								upCy,
								upCi,
								ex0,
								CHUNK_MASK,
								ex1,
								CHUNK_MASK,
							);
							if (moveMinX === 0 && cx > 0) {
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									upCy,
									upCi - 1,
									CHUNK_MASK,
									CHUNK_MASK,
									CHUNK_MASK,
									CHUNK_MASK,
								);
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									upCy,
									upCi - 1,
									CHUNK_MASK,
									CHUNK_MASK,
									CHUNK_MASK,
									CHUNK_MASK,
								);
							}
							if (moveMaxX === CHUNK_MASK && cx + 1 < ccols) {
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									upCy,
									upCi + 1,
									0,
									CHUNK_MASK,
									0,
									CHUNK_MASK,
								);
								this.wakeRectIn(
									nMinX,
									nMinY,
									nMaxX,
									nMaxY,
									nRowMinY,
									nRowMaxY,
									upCy,
									upCi + 1,
									0,
									CHUNK_MASK,
									0,
									CHUNK_MASK,
								);
							}
						}

						// Cross-chunk lateral & bottom wakes for next frame.
						if (moveMinX === 0 && cx > 0) {
							this.wakeRectIn(
								nMinX,
								nMinY,
								nMaxX,
								nMaxY,
								nRowMinY,
								nRowMaxY,
								cy,
								ci - 1,
								CHUNK_MASK,
								ey0,
								CHUNK_MASK,
								ey1,
							);
							if (!isOff && !leftFirst) {
								// Same-row neighbor ahead in right-to-left scan (for lateral noise modes).
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									cy,
									ci - 1,
									CHUNK_MASK,
									ly,
									CHUNK_MASK,
									ly,
								);
							}
						}
						if (moveMaxX === CHUNK_MASK && cx + 1 < ccols) {
							this.wakeRectIn(
								nMinX,
								nMinY,
								nMaxX,
								nMaxY,
								nRowMinY,
								nRowMaxY,
								cy,
								ci + 1,
								0,
								ey0,
								0,
								ey1,
							);
							if (!isOff && leftFirst) {
								// Same-row neighbor ahead in left-to-right scan (for lateral noise modes).
								this.wakeRectIn(
									cMinX,
									cMinY,
									cMaxX,
									cMaxY,
									cRowMinY,
									cRowMaxY,
									cy,
									ci + 1,
									0,
									ly,
									0,
									ly,
								);
							}
						}
						if (ly === CHUNK_MASK && cy + 1 < crows) {
							this.wakeRectIn(
								nMinX,
								nMinY,
								nMaxX,
								nMaxY,
								nRowMinY,
								nRowMaxY,
								cy + 1,
								ci + ccols,
								ex0,
								0,
								ex1,
								0,
							);
						}
					}

					if (wakeOnlyMinX <= wakeOnlyMaxX) {
						this.wakeRectIn(
							nMinX,
							nMinY,
							nMaxX,
							nMaxY,
							nRowMinY,
							nRowMaxY,
							cy,
							ci,
							wakeOnlyMinX,
							ly,
							wakeOnlyMaxX,
							ly,
						);
					}
				}
			}
		}

		// Clear any temporary same-row skip bits so sleeping cells are never skipped later.
		if (this.skipClearCount > 0) {
			const buf = this.skipClearBuf;
			for (let i = 0; i < this.skipClearCount; i++) {
				type[buf[i]] &= ~CELL_SKIP_BIT;
			}
			this.skipClearCount = 0;
		}

		this.rngState = rng;
		this.dirtyMinX = rMinX;
		this.dirtyMinY = rMinY;
		this.dirtyMaxX = rMaxX;
		this.dirtyMaxY = rMaxY;
		return moves;
	}

	getCellType(c: number, r: number): number {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return CELL_WALL;
		return this.type[(r + 1) * this.stride + (c + 1)] & 0x7f;
	}

	getCellPixel(c: number, r: number): number {
		if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return BG_PACKED;
		return this.pixels[(r + 1) * this.stride + (c + 1)];
	}

	countSandCells(): number {
		const cols = this.cols;
		const rows = this.rows;
		const stride = this.stride;
		const type = this.type;
		let count = 0;
		for (let r = 1; r <= rows; r++) {
			const rowStart = r * stride;
			for (let c = 1; c <= cols; c++) {
				if ((type[rowStart + c] & CELL_SAND) !== 0) count++;
			}
		}
		return count;
	}

	countActiveChunks(): number {
		let count = 0;
		for (let i = 0; i < this.chunkCount; i++) {
			if (this.nextMinX[i] <= this.nextMaxX[i]) count++;
		}
		return count;
	}
}

function matchesCohesion(cohesion: SettingsSnapshot["cohesion"], dx: number, dy: number): boolean {
	switch (cohesion) {
		case "checker":
			return ((dx & 1) ^ (dy & 1)) === 0;
		case "rings":
			return (Math.floor(Math.hypot(dx, dy)) & 1) === 0;
		case "cross":
			return dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy);
		default:
			return true;
	}
}
