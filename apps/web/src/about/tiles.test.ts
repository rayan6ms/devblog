import { describe, expect, test } from "bun:test";
import { buildAboutTiles, createSeededRandom, DEFAULT_ABOUT_SEED, TILE_ZONES } from "./tiles";

describe("about tile generation", () => {
	test("is deterministic for the same seed across server and client renders", () => {
		const first = buildAboutTiles(DEFAULT_ABOUT_SEED);
		const second = buildAboutTiles(DEFAULT_ABOUT_SEED);

		expect(first).toEqual(second);
		expect(first).toHaveLength(TILE_ZONES.length);
	});

	test("keeps every tile within its zone bounds and precomputes combined rotation angles", () => {
		const tiles = buildAboutTiles(1337);
		const rand = createSeededRandom(1337);
		const between = (min: number, max: number) => min + rand() * (max - min);
		const sign = () => (rand() < 0.5 ? -1 : 1);
		rand(); // hueOffset

		for (let i = 0; i < TILE_ZONES.length; i++) {
			const zone = TILE_ZONES[i];
			const tile = tiles[i];
			rand(); // kind

			const size = Math.round(between(zone.sizeRange[0], zone.sizeRange[1]));
			const x = between(zone.xRange[0], zone.xRange[1]);
			const y = between(zone.yRange[0], zone.yRange[1]);
			const rawRotate = between(-16, 16);
			const duration = between(9.5, 15.5);
			const phase = -between(0, duration);
			const dxA = sign() * between(14, 28);
			const dyA = sign() * between(14, 28);
			const dxB = -dxA * between(0.45, 0.95) + sign() * between(4, 10);
			const dyB = -dyA * between(0.45, 0.95) + sign() * between(4, 10);
			const rawSpinA = sign() * between(7, 15);
			const rawSpinB = -rawSpinA * between(0.55, 1.05);
			const rotate = Number(rawRotate.toFixed(1));
			const spinA = Number(rawSpinA.toFixed(1));
			const spinB = Number(rawSpinB.toFixed(1));

			expect(tile.id).toBe(zone.id);
			expect(tile.visibility).toBe(zone.visibility);
			if (zone.preferredKinds) {
				expect(zone.preferredKinds).toContain(tile.kind);
			}
			expect(tile.style[zone.anchorX]).toBe(`${x.toFixed(1)}%`);
			expect(tile.style[zone.anchorY]).toBe(`${y.toFixed(1)}%`);
			expect(tile.style.width).toBe(`${size}px`);
			expect(tile.style.height).toBe(`${size}px`);
			expect(tile.style["--tile-rotate"]).toBe(`${rotate.toFixed(1)}deg`);
			expect(tile.style["--tile-pos-a"]).toBe(`${dxA.toFixed(1)}px ${dyA.toFixed(1)}px`);
			expect(tile.style["--tile-pos-b"]).toBe(`${dxB.toFixed(1)}px ${dyB.toFixed(1)}px`);
			expect(tile.style["--tile-rot-a"]).toBe(`${(rotate + spinA).toFixed(1)}deg`);
			expect(tile.style["--tile-rot-b"]).toBe(`${(rotate + spinB).toFixed(1)}deg`);
			expect(tile.style["--tile-duration"]).toBe(`${duration.toFixed(1)}s`);
			expect(tile.style["--tile-phase"]).toBe(`${phase.toFixed(1)}s`);
			expect(tile.style["--tile-delay"]).toBe(`${(0.04 + i * 0.04).toFixed(2)}s`);
		}
	});
});
