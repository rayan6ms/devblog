import { describe, expect, it } from "bun:test";
import { MAX_GEMS, MAX_PARTICLES, MAX_SCORCHES, MAX_TEXTS, SurvivalSimEngine } from "./engine";
import { EnemySpatialHash } from "./spatialHash";
import { type EnemyState, TAU } from "./types";

function makeEnemy(
	id: number,
	x: number,
	y: number,
	overrides: Partial<EnemyState> = {},
): EnemyState {
	return {
		id,
		kind: "ghoul",
		x,
		y,
		vx: 0,
		vy: 0,
		kbX: 0,
		kbY: 0,
		radius: 14,
		hp: 100,
		maxHp: 100,
		speed: 66,
		damage: 11,
		xpValue: 2,
		elite: false,
		hitFlash: 0,
		chillTimer: 0,
		animPhase: 0,
		actionTimer: 2,
		telegraphTimer: 0,
		dashDirX: 0,
		dashDirY: 0,
		dashTime: 0,
		bladeCooldown: 0,
		poolCooldown: 0,
		...overrides,
	};
}

describe("EnemySpatialHash exact parity & scalability", () => {
	it("matches brute-force nearest and radius queries across dense & far-offset worlds", () => {
		const grid = new EnemySpatialHash(36, 128, 64); // small initial table to exercise growTable()
		const enemies: EnemyState[] = [];

		// Mix dense cluster near origin and far-out coordinates (tests infinite-world hashing + table resize)
		for (let i = 0; i < 400; i += 1) {
			const a = (i / 400) * TAU * 13;
			const r = 10 + (i % 50) * 14;
			const offX = i >= 300 ? -520_000 : 0;
			const offY = i >= 300 ? 610_000 : 0;
			enemies.push(
				makeEnemy(i + 1, offX + Math.cos(a) * r, offY + Math.sin(a) * r, {
					hp: i % 17 === 0 ? 0 : 100, // include dead enemies to ensure filtering
				}),
			);
		}

		grid.rebuild(enemies);

		// Verify findNearest against brute-force scan (with and without excludeIds)
		const exclude = new Set<number>([1, 2, 3, 4, 5]);
		const probePoints: ReadonlyArray<readonly [number, number, number]> = [
			[0, 0, 440],
			[120, -85, 175],
			[-210, 190, 320],
			[-520_015, 610_030, 440],
			[99_999, 99_999, 440],
		];

		for (const [qx, qy, maxD] of probePoints) {
			for (const ex of [undefined, exclude]) {
				const got = grid.findNearest(enemies, qx, qy, maxD, ex);

				let brute: EnemyState | null = null;
				let bestD2 = maxD * maxD;
				for (const e of enemies) {
					if (e.hp <= 0) continue;
					if (ex && ex.has(e.id)) continue;
					const d2 = (e.x - qx) ** 2 + (e.y - qy) ** 2;
					if (d2 < bestD2) {
						bestD2 = d2;
						brute = e;
					}
				}

				if (brute === null) {
					expect(got).toBeNull();
				} else {
					expect(got).not.toBeNull();
					const gotD2 = ((got as EnemyState).x - qx) ** 2 + ((got as EnemyState).y - qy) ** 2;
					expect(Math.abs(gotD2 - bestD2)).toBeLessThan(1e-6);
				}
			}
		}

		// Verify collectWithinRadius returns exact set with zero duplicates
		const out: EnemyState[] = [];
		for (const strictLess of [false, true]) {
			grid.collectWithinRadius(enemies, 40, -30, 260, out, strictLess);
			const gotIds = new Set(out.map((e) => e.id));
			expect(gotIds.size).toBe(out.length); // zero duplicates

			const bruteIds = new Set<number>();
			for (const e of enemies) {
				if (e.hp <= 0) continue;
				const d2 = (e.x - 40) ** 2 + (e.y + 30) ** 2;
				if (strictLess ? d2 < 260 * 260 : d2 <= 260 * 260) {
					bruteIds.add(e.id);
				}
			}
			expect(gotIds.size).toBe(bruteIds.size);
			for (const id of bruteIds) {
				expect(gotIds.has(id)).toBe(true);
			}
		}
	});
});

describe("SurvivalSimEngine gameplay parity & high-load scalability", () => {
	it("fires all 6 weapons, pierces distinct enemies, and preserves enemy archetype AI", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.skills = {
			arcBolt: 5,
			solarBlades: 5,
			stormCoil: 5,
			frostNova: 5,
			blightFlask: 5,
			phantomDaggers: 5,
			focusLens: 3,
		};
		s.player.hp = 500;
		s.player.maxHp = 500;
		s.boltTimer = 0;
		s.stormTimer = 0;
		s.novaTimer = 0;
		s.flaskTimer = 0;
		s.daggerTimer = 0;

		// Place high-HP target dummies across weapon ranges including Charger & Spitter
		s.enemies.push(
			makeEnemy(101, 90, 0, { hp: 5000, maxHp: 5000 }),
			makeEnemy(102, 130, 12, { hp: 5000, maxHp: 5000 }),
			makeEnemy(103, 175, -18, { kind: "charger", hp: 5000, maxHp: 5000, actionTimer: 0 }),
			makeEnemy(104, 240, 20, { kind: "spitter", hp: 5000, maxHp: 5000, actionTimer: 0 }),
		);

		const vp = { width: 1024, height: 640 };
		for (let i = 0; i < 60; i += 1) {
			eng.step(1 / 60, { moveX: 1, moveY: 0 }, vp);
		}

		// Weapons triggered damage, chills, novas, lightnings, pools, and projectiles
		const damagedAny = s.enemies.some((e) => e.hp < e.maxHp);
		const chilledAny = s.enemies.some((e) => e.chillTimer > 0);
		expect(damagedAny).toBe(true);
		expect(chilledAny).toBe(true);
		expect(s.pools.length).toBeGreaterThan(0);
		expect(eng.blades.length).toBe(5);

		// Spitter or Charger fired special behavior (orb or dash/telegraph)
		const enemyOrbs = s.projectiles.some((pr) => !pr.fromPlayer && pr.kind === "enemyOrb");
		const chargerActed = s.enemies.some(
			(e) => e.kind === "charger" && (e.actionTimer > 1 || e.dashTime > 0 || e.telegraphTimer > 0),
		);
		expect(enemyOrbs || chargerActed).toBe(true);
	});

	it("merges XP gems past MAX_GEMS and enforces VFX caps cleanly", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 9999;
		s.player.maxHp = 9999;
		s.skills = { frostNova: 5, focusLens: 5 };
		s.novaTimer = 0;

		// Spawn 200 fragile swarmers inside Frost Nova radius -> kills all at once!
		for (let i = 0; i < 200; i += 1) {
			const a = (i / 200) * TAU;
			const r = 30 + (i % 8) * 14;
			s.enemies.push(
				makeEnemy(1000 + i, Math.cos(a) * r, Math.sin(a) * r, {
					kind: "swarmer",
					hp: 5,
					maxHp: 5,
					xpValue: 2,
				}),
			);
		}

		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 1024, height: 640 });

		expect(s.player.kills).toBe(200);
		expect(s.enemies.length).toBe(0);
		expect(s.gems.length).toBeLessThanOrEqual(MAX_GEMS);
		expect(s.particles.length).toBeLessThanOrEqual(MAX_PARTICLES);
		expect(s.scorches.length).toBeLessThanOrEqual(MAX_SCORCHES);
		expect(s.texts.length).toBeLessThanOrEqual(MAX_TEXTS);

		// Total XP preserved across gem merging!
		const totalGemXp = s.gems.reduce((sum, g) => sum + g.value, 0);
		expect(totalGemXp).toBe(400);
	});

	it("scales smoothly at 600 enemies with all maxed weapons and zero NaNs", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.skills = {
			arcBolt: 5,
			solarBlades: 5,
			stormCoil: 5,
			frostNova: 5,
			blightFlask: 5,
			phantomDaggers: 5,
			swiftBoots: 5,
			astralMagnet: 5,
			vitalHeart: 5,
			focusLens: 5,
		};
		s.player.hp = 999_999;
		s.player.maxHp = 999_999;

		for (let i = 0; i < 600; i += 1) {
			const a = (i / 600) * TAU * 7;
			const r = 45 + (i % 45) * 8;
			s.enemies.push(
				makeEnemy(i + 1, Math.cos(a) * r, Math.sin(a) * r, {
					kind: i % 10 === 0 ? "spitter" : i % 7 === 0 ? "charger" : "swarmer",
					hp: 50_000,
					maxHp: 50_000,
				}),
			);
		}

		const vp = { width: 1280, height: 720 };
		const input = { moveX: 0.7, moveY: 0.4 };
		const frames = 120;
		const t0 = performance.now();
		for (let f = 0; f < frames; f += 1) {
			eng.step(1 / 60, input, vp);
		}
		const msPerFrame = (performance.now() - t0) / frames;

		expect(msPerFrame).toBeLessThan(5);
		expect(Number.isFinite(s.player.x)).toBe(true);
		expect(Number.isFinite(s.player.y)).toBe(true);
		for (const e of s.enemies) {
			expect(Number.isFinite(e.x)).toBe(true);
			expect(Number.isFinite(e.y)).toBe(true);
		}
	});
});
