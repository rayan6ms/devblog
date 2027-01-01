import { describe, expect, it } from "bun:test";
import { AntColonyEngine } from "./engine";

describe("AntColonyEngine obstacle navigation & steering", () => {
	it("never deposits or diffuses pheromones inside rock cells", () => {
		const engine = new AntColonyEngine();
		const nx = engine.antNest.x;
		const ny = engine.antNest.y;
		engine.placeRockAt(nx + 160, ny);
		engine.placeRockAt(nx + 160, ny - 60);

		for (let i = 0; i < 60 * 30; i += 1) {
			engine.step(1 / 60);
		}

		const g = engine.pheromones;
		let blockedCount = 0;
		let leakedCells = 0;
		for (let i = 0; i < g.cols * g.rows; i += 1) {
			if (g.blocked[i] === 1) {
				blockedCount += 1;
				if (g.food[i] > 0 || g.home[i] > 0 || g.alarm[i] > 0) {
					leakedCells += 1;
				}
			}
		}

		expect(blockedCount).toBeGreaterThan(20);
		expect(leakedCells).toBe(0);
	});

	it("guides carrying ants around a concave U-shaped rock wall to deliver food", () => {
		const engine = new AntColonyEngine();
		const nx = engine.antNest.x;
		const ny = engine.antNest.y;
		engine.foods.length = 0;
		engine.rocks.length = 0;

		const wall: ReadonlyArray<readonly [number, number]> = [
			[nx + 210, ny - 100],
			[nx + 165, ny - 55],
			[nx + 150, ny],
			[nx + 165, ny + 55],
			[nx + 210, ny + 100],
		];
		for (const [rx, ry] of wall) {
			engine.placeRockAt(rx, ry);
		}
		expect(engine.rocks.length).toBeGreaterThanOrEqual(4);
		expect(engine.dropFoodAt(nx + 255, ny, "apple")).toBe(true);

		// Seed carrying ants inside the pocket behind the wall
		for (let i = 0; i < 6 && i < engine.ants.length; i += 1) {
			const ant = engine.ants[i];
			if (ant.caste === "soldier") continue;
			ant.x = nx + 235;
			ant.y = ny + (i - 3) * 10;
			ant.carrying = 1.5;
			ant.state = "return";
		}

		let insideRock = 0;
		for (let step = 0; step < 60 * 60; step += 1) {
			engine.step(1 / 60);
			if (step % 15 === 0) {
				for (const ant of engine.ants) {
					for (const rock of engine.rocks) {
						if (Math.hypot(ant.x - rock.x, ant.y - rock.y) < rock.radius - 1) {
							insideRock += 1;
						}
					}
				}
			}
		}

		expect(insideRock).toBe(0);
		expect(engine.getHudSnapshot().foodDelivered).toBeGreaterThanOrEqual(20);
	});

	it("keeps spider patrol targets outside rocks and navigates fleeing spiders around boulders", () => {
		const engine = new AntColonyEngine();
		const dx = engine.spiderDen.x;
		const dy = engine.spiderDen.y;

		// Place a rock directly between the spider and its den
		engine.rocks.length = 0;
		expect(engine.placeRockAt(dx - 160, dy + 90)).toBe(true);
		const rock = engine.rocks[0];

		const spider = engine.spiders[0];
		expect(spider).toBeDefined();
		spider.x = dx - 290;
		spider.y = dy + 160;
		spider.hp = spider.maxHp * 0.25;
		spider.state = "flee";

		let minDenDist = Infinity;
		let clippedRock = false;
		for (let step = 0; step < 60 * 14; step += 1) {
			engine.step(1 / 60);
			if (!spider.alive) break;
			const dDen = Math.hypot(spider.x - dx, spider.y - dy);
			if (dDen < minDenDist) minDenDist = dDen;
			if (Math.hypot(spider.x - rock.x, spider.y - rock.y) < rock.radius - 1) {
				clippedRock = true;
			}
			expect(Math.hypot(spider.patrolX - rock.x, spider.patrolY - rock.y)).toBeGreaterThanOrEqual(
				rock.radius,
			);
		}

		expect(clippedRock).toBe(false);
		expect(minDenDist).toBeLessThan(engine.spiderDen.radius + 45);
	});

	it("pushes ants safely outside newly placed rocks and supports removing rocks", () => {
		const engine = new AntColonyEngine();
		engine.foods.length = 0;
		engine.rocks.length = 0;

		const rx = engine.worldW * 0.5;
		const ry = engine.worldH * 0.5;
		const ant = engine.ants[0];
		ant.x = rx;
		ant.y = ry;

		const prevVersion = engine.terrainVersion;
		expect(engine.placeRockAt(rx, ry)).toBe(true);
		expect(engine.terrainVersion).toBe(prevVersion + 1);
		const rock = engine.rocks[engine.rocks.length - 1];

		// Ant was pushed outside the new rock immediately
		expect(Math.hypot(ant.x - rock.x, ant.y - rock.y)).toBeGreaterThan(rock.radius + ant.size);

		// Cannot drop food or spawn spider inside the rock
		expect(engine.dropFoodAt(rx, ry, "berry")).toBe(false);
		expect(engine.spawnSpiderAt(rx, ry)).toBe(false);

		// Removing the rock updates terrainVersion and frees the blocked grid cells
		expect(engine.removeRockAt(rx, ry)).toBe(true);
		expect(engine.rocks.length).toBe(0);
		expect(engine.terrainVersion).toBe(prevVersion + 2);
		const c = Math.floor(rx / engine.pheromones.cellSize);
		const r = Math.floor(ry / engine.pheromones.cellSize);
		expect(engine.pheromones.blocked[r * engine.pheromones.cols + c]).toBe(0);
	});

	it("maintains smooth ant steering and finite in-bounds state over a 60s run", () => {
		const engine = new AntColonyEngine();
		const prevAngle = new Map<number, number>();
		let turnSum = 0;
		let turnSamples = 0;

		for (let step = 0; step < 60 * 60; step += 1) {
			engine.step(1 / 60);
			if (step % 6 === 0) {
				for (const ant of engine.ants) {
					expect(Number.isFinite(ant.x)).toBe(true);
					expect(Number.isFinite(ant.y)).toBe(true);
					expect(Number.isFinite(ant.angle)).toBe(true);
					expect(ant.x).toBeGreaterThanOrEqual(0);
					expect(ant.x).toBeLessThanOrEqual(engine.worldW);
					expect(ant.y).toBeGreaterThanOrEqual(0);
					expect(ant.y).toBeLessThanOrEqual(engine.worldH);

					const prev = prevAngle.get(ant.id);
					if (prev !== undefined) {
						turnSum +=
							Math.abs(Math.atan2(Math.sin(ant.angle - prev), Math.cos(ant.angle - prev))) * 10;
						turnSamples += 1;
					}
					prevAngle.set(ant.id, ant.angle);
				}
			}
		}

		const avgTurnRate = turnSum / Math.max(1, turnSamples);
		// Calm sweeping paths (previously ~3.3 rad/s from tight spinning + bang-bang steering)
		expect(avgTurnRate).toBeLessThan(1.8);
		expect(engine.getHudSnapshot().foodDelivered).toBeGreaterThan(25);
	});
});
