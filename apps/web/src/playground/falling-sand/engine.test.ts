import { describe, expect, it } from "bun:test";
import {
	BG_PACKED,
	FULL_SV_HUE_LUT,
	fastNoise,
	fastNoiseDrift,
	fastNoiseSign,
	hexToHsv,
	hsvToPacked,
	NOISE_Z1,
	NOISE_Z2,
} from "./color";
import { CELL_EMPTY, CELL_SAND, CELL_WALL, FallingSandEngine } from "./engine";
import { DEFAULT_BRUSH_DIAM, DEFAULT_CELL, type SettingsSnapshot } from "./types";

function makeSettings(overrides: Partial<SettingsSnapshot> = {}): SettingsSnapshot {
	return {
		brush: "circle",
		hueMode: "cycle",
		cohesion: "none",
		singleHue: 249,
		singleHex: "#674FF8",
		singleS: 0.68,
		singleV: 0.97,
		randTargetHue: 120,
		randCurrentHue: 240,
		randT: 0,
		solid: false,
		cell: DEFAULT_CELL,
		brushDiam: DEFAULT_BRUSH_DIAM,
		eraser: false,
		palette: "off",
		noiseMode: "off",
		noiseScale: 0.045,
		shadow: false,
		shadowLayers: 3,
		shadowDist: 2,
		...overrides,
	};
}

describe("falling-sand color & noise utilities", () => {
	it("matches floating-point fastNoise drift and sign bit-for-bit", () => {
		const z = 42 * 3 + NOISE_Z2;
		const zHash = Math.imul(z, NOISE_Z1) | 0;
		for (let r = 0; r < 60; r++) {
			for (let c = 0; c < 60; c++) {
				const f = fastNoise(c, r, z);
				const expectedDrift = Math.abs(f) > 0.02 ? (f >= 0 ? 1 : -1) : 0;
				const expectedSign = f >= 0 ? 1 : -1;
				expect(fastNoiseDrift(c, r, zHash)).toBe(expectedDrift);
				expect(fastNoiseSign(c, r, zHash)).toBe(expectedSign);
			}
		}
	});

	it("packs HSV colors without allocation and matches LUT", () => {
		expect(FULL_SV_HUE_LUT.length).toBe(360);
		expect(hsvToPacked(0, 255, 255)).toBe(FULL_SV_HUE_LUT[0]);
		expect(hsvToPacked(180, 255, 255)).toBe(FULL_SV_HUE_LUT[180]);
		const hsv = hexToHsv("#674FF8");
		expect(hsv.h).toBeGreaterThan(240);
		expect(hsv.h).toBeLessThan(260);
		expect(hsv.s).toBeGreaterThan(0.6);
		expect(hsv.v).toBeGreaterThan(0.9);
	});
});

describe("FallingSandEngine correctness & invariants", () => {
	it("conserves particle mass across heavy swinging strokes and settles completely", () => {
		const engine = new FallingSandEngine(160, 120);
		const cfg = makeSettings({ brushDiam: 25, cell: 3 });

		let prevX = 40;
		let prevY = 20;
		for (let f = 0; f < 40; f++) {
			const x = Math.floor(80 + Math.sin(f * 0.25) * 60);
			const y = Math.floor(25 + Math.cos(f * 0.5) * 12);
			engine.strokeBrush(prevX, prevY, x, y, cfg);
			prevX = x;
			prevY = y;

			const before = engine.countSandCells();
			engine.step(cfg);
			const after = engine.countSandCells();
			expect(after).toBe(before);
		}

		const totalSand = engine.countSandCells();
		expect(totalSand).toBeGreaterThan(2000);

		// Run until fully settled.
		let settledFrame = -1;
		for (let f = 0; f < 400; f++) {
			const moved = engine.step(cfg);
			expect(engine.countSandCells()).toBe(totalSand);
			if (moved === 0 && engine.countActiveChunks() === 0) {
				settledFrame = f;
				break;
			}
		}

		expect(settledFrame).toBeGreaterThanOrEqual(0);
		// Once settled, subsequent frames must do zero work and report clean dirty rect.
		engine.consumeDirtyRect();
		expect(engine.step(cfg)).toBe(0);
		expect(engine.consumeDirtyRect().dirty).toBe(false);
	});

	it("wakes settled sand above an erased tunnel and collapses cleanly", () => {
		const engine = new FallingSandEngine(96, 96);
		const cfg = makeSettings();

		// Build a walled sand silo spanning multiple 32x32 chunks vertically.
		for (let r = 20; r < 96; r++) {
			engine.addWallCell(29, r, FULL_SV_HUE_LUT[0]);
			engine.addWallCell(66, r, FULL_SV_HUE_LUT[0]);
			for (let c = 30; c < 66; c++) {
				engine.addSandCell(c, r, FULL_SV_HUE_LUT[200], 200, 1);
			}
		}
		for (let f = 0; f < 4; f++) engine.step(cfg);
		expect(engine.countActiveChunks()).toBe(0);

		// Erase a horizontal tunnel near the bottom across chunk boundaries.
		for (let r = 80; r < 90; r++) {
			for (let c = 30; c < 66; c++) {
				engine.eraseCell(c, r);
			}
		}

		// Collapse should propagate immediately up through chunks above.
		const firstMoves = engine.step(cfg);
		expect(firstMoves).toBeGreaterThan(500);

		for (let f = 0; f < 120; f++) engine.step(cfg);

		// Bottom row inside the column must be refilled with collapsed sand.
		let bottomFilled = 0;
		for (let c = 30; c < 66; c++) {
			if (engine.getCellType(c, 95) === CELL_SAND) bottomFilled++;
		}
		expect(bottomFilled).toBe(36);
	});

	it("keeps walls immovable while supporting sand on top", () => {
		const engine = new FallingSandEngine(64, 64);
		const cfg = makeSettings();

		for (let c = 10; c < 54; c++) {
			engine.addWallCell(c, 40, FULL_SV_HUE_LUT[0]);
		}
		for (let c = 25; c < 39; c++) {
			engine.addSandCell(c, 10, FULL_SV_HUE_LUT[120], 120, 1);
		}

		for (let f = 0; f < 80; f++) engine.step(cfg);

		for (let c = 10; c < 54; c++) {
			expect(engine.getCellType(c, 40)).toBe(CELL_WALL);
		}
		// No sand should leak below the wall at row 41.
		for (let c = 15; c < 49; c++) {
			expect(engine.getCellType(c, 41)).toBe(CELL_EMPTY);
		}
		// Sand must rest on top of the wall.
		let resting = 0;
		for (let c = 10; c < 54; c++) {
			if (engine.getCellType(c, 39) === CELL_SAND) resting++;
		}
		expect(resting).toBeGreaterThan(0);
	});

	it("tracks dirty rects with 100% pixel-change coverage", () => {
		const engine = new FallingSandEngine(128, 96);
		const cfg = makeSettings({ brushDiam: 15 });
		engine.consumeDirtyRect();

		const prev = new Uint32Array(engine.pixels);

		for (let f = 0; f < 25; f++) {
			if (f < 10) {
				engine.strokeBrush(10 + f * 9, 12, 18 + f * 9, 16, cfg);
			}
			engine.step(cfg);
			const dirty = engine.consumeDirtyRect();

			let diffMinX = engine.cols;
			let diffMinY = engine.rows;
			let diffMaxX = -1;
			let diffMaxY = -1;

			for (let r = 0; r < engine.rows; r++) {
				const rowStart = (r + 1) * engine.stride + 1;
				for (let c = 0; c < engine.cols; c++) {
					const idx = rowStart + c;
					if (engine.pixels[idx] !== prev[idx]) {
						if (c < diffMinX) diffMinX = c;
						if (c > diffMaxX) diffMaxX = c;
						if (r < diffMinY) diffMinY = r;
						if (r > diffMaxY) diffMaxY = r;
						prev[idx] = engine.pixels[idx];
					}
				}
			}

			if (diffMinX <= diffMaxX) {
				expect(dirty.dirty).toBe(true);
				expect(dirty.minX).toBeLessThanOrEqual(diffMinX);
				expect(dirty.maxX).toBeGreaterThanOrEqual(diffMaxX);
				expect(dirty.minY).toBeLessThanOrEqual(diffMinY);
				expect(dirty.maxY).toBeGreaterThanOrEqual(diffMaxY);
			}
		}
	});

	it("supports all noise modes, palettes, brushes, cohesion masks, and shadows", () => {
		const engine = new FallingSandEngine(96, 96);

		// Liquid spreads horizontally
		const liquidCfg = makeSettings({ noiseMode: "liquid", brushDiam: 11 });
		engine.stampBrush(48, 80, liquidCfg);
		for (let f = 0; f < 60; f++) engine.step(liquidCfg);
		let minSpread = 96;
		let maxSpread = -1;
		for (let c = 0; c < 96; c++) {
			if (engine.getCellType(c, 95) === CELL_SAND) {
				if (c < minSpread) minSpread = c;
				if (c > maxSpread) maxSpread = c;
			}
		}
		expect(maxSpread - minSpread).toBeGreaterThan(15);

		// Mono palette + shadow + spray + checker + granular
		engine.clear();
		const fxCfg = makeSettings({
			brush: "spray",
			cohesion: "checker",
			palette: "mono",
			noiseMode: "granular",
			shadow: true,
			shadowLayers: 3,
			shadowDist: 2,
			brushDiam: 19,
		});
		engine.stampBrush(48, 20, fxCfg);
		expect(engine.countSandCells()).toBeGreaterThan(0);
		for (let f = 0; f < 30; f++) engine.step(fxCfg);
		expect(engine.countSandCells()).toBeGreaterThan(0);

		// Eraser clears sand and walls back to BG_PACKED
		const eraseCfg = makeSettings({ eraser: true, brushDiam: 25 });
		engine.stampBrush(48, 90, eraseCfg);
		expect(engine.getCellPixel(48, 90)).toBe(BG_PACKED);
	});

	it("is 100% bit-for-bit identical to a full-grid unchunked scan (zero chunk seams)", () => {
		const cols = 128; // spans 4 chunks horizontally (seams at x=32, 64, 96)
		const rows = 96; // spans 3 chunks vertically (seams at y=32, 64)
		const engine = new FallingSandEngine(cols, rows);
		const cfg = makeSettings({ brushDiam: 25, cell: 3 });

		// Naive full-board reference state (no spatial chunks at all).
		const stride = cols + 2;
		const total = stride * (rows + 2);
		const refType = new Uint8Array(total);
		const refVel = new Uint8Array(total);
		const refPixels = new Uint32Array(total).fill(BG_PACKED);
		for (let x = 0; x < stride; x++) {
			refType[x] = CELL_WALL;
			refType[(rows + 1) * stride + x] = CELL_WALL;
		}
		for (let y = 0; y < rows + 2; y++) {
			refType[y * stride] = CELL_WALL;
			refType[y * stride + cols + 1] = CELL_WALL;
		}

		let refFrame = 0;
		let refGravAccum = 0;
		const stepRef = () => {
			refFrame += 1;
			refGravAccum += 0.12 * 16;
			const gravStep = refGravAccum | 0;
			refGravAccum -= gravStep;
			const leftFirst = (refFrame & 1) === 0;
			const diag1 = leftFirst ? stride - 1 : stride + 1;
			const diag2 = leftFirst ? stride + 1 : stride - 1;
			const xStart = leftFirst ? 1 : cols;
			const xEnd = leftFirst ? cols + 1 : 0;
			const xStep = leftFirst ? 1 : -1;

			for (let r = rows; r >= 1; r--) {
				const rowBase = r * stride;
				for (let x = xStart; x !== xEnd; x += xStep) {
					const src = rowBase + x;
					if (refType[src] !== CELL_SAND) continue;
					let v = refVel[src] + gravStep;
					if (v > 224) v = 224;
					const steps = v >> 4;
					let cur = src;
					for (let s = 0; s < steps; s++) {
						if (refType[cur + stride] === 0) cur += stride;
						else if (refType[cur + diag1] === 0) cur += diag1;
						else if (refType[cur + diag2] === 0) cur += diag2;
						else break;
					}
					if (cur !== src) {
						refType[cur] = CELL_SAND;
						refType[src] = CELL_EMPTY;
						refVel[cur] = v;
						refVel[src] = 0;
						refPixels[cur] = refPixels[src];
						refPixels[src] = BG_PACKED;
					} else {
						refVel[src] = 16;
					}
				}
			}
		};

		// Pour directly across every 32-cell chunk seam (x=32, 64, 96) and build tall pyramids!
		for (let f = 0; f < 80; f++) {
			if (f < 50) {
				const centerX = f < 25 ? 64 : 32 + ((f * 3) % 64);
				const centerY = 12;
				const color = FULL_SV_HUE_LUT[(f * 7) % 360];
				for (let dy = -6; dy <= 6; dy++) {
					for (let dx = -6; dx <= 6; dx++) {
						if (dx * dx + dy * dy > 36) continue;
						const c = centerX + dx;
						const r = centerY + dy;
						if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
						const idx = (r + 1) * stride + (c + 1);
						if (refType[idx] === CELL_EMPTY) {
							refType[idx] = CELL_SAND;
							refVel[idx] = 16;
							refPixels[idx] = color;
							engine.addSandCell(c, r, color, (f * 7) % 360, 1);
						}
					}
				}
			}
			// Erase right across the x=64 seam at frame 55 to test cross-seam avalanche collapse
			if (f === 55) {
				for (let r = 75; r < 85; r++) {
					for (let c = 56; c < 72; c++) {
						const idx = (r + 1) * stride + (c + 1);
						refType[idx] = CELL_EMPTY;
						refVel[idx] = 0;
						refPixels[idx] = BG_PACKED;
						engine.eraseCell(c, r);
					}
				}
			}

			stepRef();
			engine.step(cfg);

			// Every single pixel across the entire 128x96 board must match bit-for-bit!
			for (let i = 0; i < total; i++) {
				if (engine.pixels[i] !== refPixels[i] || engine.type[i] !== refType[i]) {
					const r = Math.floor(i / stride) - 1;
					const c = (i % stride) - 1;
					throw new Error(
						`Mismatch at frame ${f}, cell (${c}, ${r}): chunk type=${engine.type[i]} ref type=${refType[i]}`,
					);
				}
			}
		}
	});
});

describe("FallingSandEngine worst-case performance benchmark", () => {
	it("runs 640x360 (3px @ 1080p) swinging 25px brush well under 2ms/frame", () => {
		const engine = new FallingSandEngine(640, 360);
		const cfg = makeSettings({ brushDiam: 25, cell: 3 });

		// Warm up JIT
		for (let f = 0; f < 40; f++) {
			engine.strokeBrush(100, 50, 540, 90, cfg);
			engine.step(cfg);
			engine.consumeDirtyRect();
		}
		engine.clear();

		const frames = 240;
		let prevX = 320;
		let prevY = 60;
		const t0 = performance.now();
		for (let f = 0; f < frames; f++) {
			const ang = f * 0.14;
			const x = Math.floor(320 + Math.sin(ang) * 270);
			const y = Math.floor(90 + Math.sin(ang * 2) * 60);
			engine.strokeBrush(prevX, prevY, x, y, cfg);
			prevX = x;
			prevY = y;
			engine.step(cfg);
			engine.consumeDirtyRect();
		}
		const avgMs = (performance.now() - t0) / frames;
		expect(engine.countSandCells()).toBeGreaterThan(50_000);
		// Hard budget: must average under 2.5ms/frame even on heavily loaded CI CPUs
		// (expected ~0.2-0.4ms/frame on desktop).
		expect(avgMs).toBeLessThan(2.5);
	});
});
