import { describe, expect, it } from "bun:test";
import { getTeamBaseCenter, updateBotAI } from "./ai";
import { TankEngine, bulletSpeedForTank } from "./engine";
import { WORLD_SIZE, angleDiff } from "./types";

describe("Tank Shooter human-like bot AI", () => {
	it("aims toward home on Booster retreat (rear thrusters) and away on Destroyer retreat (front recoil)", () => {
		const engine = new TankEngine();
		const home = getTeamBaseCenter(0);

		const bots = engine.tanks.filter((t) => !t.isPlayer && t.team === 0);
		const booster = bots[0];
		const destroyer = bots[1];
		expect(booster).toBeDefined();
		expect(destroyer).toBeDefined();

		// Put both bots at low HP in the center of the arena with no enemies nearby
		booster.classId = "booster";
		booster.x = WORLD_SIZE * 0.5;
		booster.y = WORLD_SIZE * 0.5;
		booster.hp = booster.maxHp * 0.15;
		if (booster.bot) {
			booster.bot.state = "retreat";
			booster.bot.thinkTimer = 1;
		}

		destroyer.classId = "destroyer";
		destroyer.x = WORLD_SIZE * 0.5 + 300;
		destroyer.y = WORLD_SIZE * 0.5 + 300;
		destroyer.hp = destroyer.maxHp * 0.15;
		if (destroyer.bot) {
			destroyer.bot.state = "retreat";
			destroyer.bot.thinkTimer = 1;
		}

		// Clear nearby enemy tanks and shapes so recoil-retreat behavior is isolated
		engine.tanks = [engine.getPlayer(), booster, destroyer];
		engine.shapes = [];

		const toHomeFromBooster = Math.atan2(home.y - booster.y, home.x - booster.x);
		const awayHomeFromDestroyer = Math.atan2(
			destroyer.y - home.y,
			destroyer.x - home.x,
		);

		// Step a few ticks so smooth barrel rotation converges
		let boosterOut = updateBotAI(
			booster,
			0.05,
			10,
			0,
			engine.tanks,
			engine.shapes,
			engine.shapeGrid,
			engine.tankGrid,
			bulletSpeedForTank(booster),
		);
		let destroyerOut = updateBotAI(
			destroyer,
			0.05,
			10,
			0,
			engine.tanks,
			engine.shapes,
			engine.shapeGrid,
			engine.tankGrid,
			bulletSpeedForTank(destroyer),
		);
		for (let i = 0; i < 30; i += 1) {
			boosterOut = updateBotAI(
				booster,
				0.05,
				10 + i * 0.05,
				0,
				engine.tanks,
				engine.shapes,
				engine.shapeGrid,
				engine.tankGrid,
				bulletSpeedForTank(booster),
			);
			destroyerOut = updateBotAI(
				destroyer,
				0.05,
				10 + i * 0.05,
				0,
				engine.tanks,
				engine.shapes,
				engine.shapeGrid,
				engine.tankGrid,
				bulletSpeedForTank(destroyer),
			);
		}

		expect(boosterOut.firing).toBe(true);
		expect(Math.abs(angleDiff(boosterOut.aimAngle, toHomeFromBooster))).toBeLessThan(0.25);

		expect(destroyerOut.firing).toBe(true);
		expect(
			Math.abs(angleDiff(destroyerOut.aimAngle, awayHomeFromDestroyer)),
		).toBeLessThan(0.25);
	});

	it("steers away from Alpha Pentagons and enemy team bases", () => {
		const engine = new TankEngine();
		const bot = engine.tanks.find((t) => !t.isPlayer && t.team === 0)!;
		bot.classId = "twin";
		bot.x = 2500;
		bot.y = 2500;
		bot.vx = 180;
		bot.vy = 0;
		if (bot.bot) {
			bot.bot.archetype = "spammer";
			bot.bot.state = "roam";
			bot.bot.roamX = 3200;
			bot.bot.roamY = 2500;
			bot.bot.thinkTimer = 2;
		}

		// Place an Alpha Pentagon directly in the bot's path
		const alpha = engine.shapes.find((s) => s.kind === "alphaPentagon")!;
		alpha.x = 2640;
		alpha.y = 2500;
		engine.tanks = [engine.getPlayer(), bot];
		engine.shapes = [alpha];
		engine.shapeGrid.clear();
		engine.shapeGrid.insert(0, alpha.x, alpha.y, alpha.radius);

		const out = updateBotAI(
			bot,
			1 / 30,
			5,
			0,
			engine.tanks,
			engine.shapes,
			engine.shapeGrid,
			engine.tankGrid,
			bulletSpeedForTank(bot),
		);
		// Must not keep driving blindly straight into the Alpha Pentagon
		expect(out.moveX).toBeLessThan(0.2);

		// Place bot right outside Red enemy base (bottom-right) and verify strong escape vector
		const redBase = getTeamBaseCenter(1);
		bot.x = redBase.x - 650;
		bot.y = redBase.y - 650;
		bot.vx = 0;
		bot.vy = 0;
		engine.shapes = [];
		engine.shapeGrid.clear();

		const baseOut = updateBotAI(
			bot,
			1 / 30,
			6,
			0,
			engine.tanks,
			engine.shapes,
			engine.shapeGrid,
			engine.tankGrid,
			bulletSpeedForTank(bot),
		);
		expect(baseOut.moveX).toBeLessThan(-0.4);
		expect(baseOut.moveY).toBeLessThan(-0.4);
	});

	it("runs a 60-second arena simulation with zero NaN coords and active bot combat", () => {
		const engine = new TankEngine();
		const idle = {
			moveX: 0,
			moveY: 0,
			aimAngle: 0,
			aimWorldX: 0,
			aimWorldY: 0,
			firing: false,
			repelling: false,
		};

		let pvpDeaths = 0;
		let nonRammerShapeDeaths = 0;
		const prevDead = new Map<number, boolean>();

		for (let i = 0; i < 60 * 30; i += 1) {
			engine.step(1 / 30, idle);
			for (const t of engine.tanks) {
				expect(Number.isFinite(t.x)).toBe(true);
				expect(Number.isFinite(t.y)).toBe(true);
				if (t.isPlayer) continue;
				const wasDead = prevDead.get(t.id) ?? false;
				if (t.dead && !wasDead) {
					if (t.lastDamagedByTeam !== null) {
						pvpDeaths += 1;
					} else if (t.bot?.archetype !== "rammer") {
						nonRammerShapeDeaths += 1;
					}
				}
				prevDead.set(t.id, t.dead);
			}
		}

		expect(pvpDeaths).toBeGreaterThanOrEqual(4);
		expect(nonRammerShapeDeaths).toBeLessThanOrEqual(1);
	});
});
