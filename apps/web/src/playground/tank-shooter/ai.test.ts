import { describe, expect, it } from "bun:test";
import { getTeamBaseCenter, updateBotAI } from "./ai";
import { TankEngine, bulletSpeedForTank } from "./engine";
import { BASE_SIZE, WORLD_SIZE, angleDiff, distanceOutsideTeamBase } from "./types";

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
		const awayHomeFromDestroyer = Math.atan2(destroyer.y - home.y, destroyer.x - home.x);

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
		expect(Math.abs(angleDiff(destroyerOut.aimAngle, awayHomeFromDestroyer))).toBeLessThan(0.25);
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

	it("gives Pink Crashers Small/Large variants and active Nest pursuit", () => {
		const engine = new TankEngine();
		engine.startPlayerMatch("NestRunner", 0);
		const p = engine.getPlayer();
		p.spawnProtection = 0;
		p.x = WORLD_SIZE * 0.5;
		p.y = WORLD_SIZE * 0.5;
		p.hp = 500;
		p.maxHp = 500;

		// Keep only player and Crashers to observe Crasher pursuit cleanly
		engine.tanks = [p];
		const crashers = engine.shapes.filter((s) => s.kind === "crasher");
		expect(crashers.length).toBeGreaterThanOrEqual(10);
		for (const c of crashers) {
			expect(c.crasherSize === "small" || c.crasherSize === "large").toBe(true);
		}

		// Place one Small Crasher 280px away and verify it accelerates aggressively toward the Nest intruder
		const chaser = crashers[0];
		chaser.crasherSize = "small";
		chaser.x = p.x + 280;
		chaser.y = p.y;
		chaser.vx = 0;
		chaser.vy = 0;
		engine.shapes = [chaser];

		const idle = {
			moveX: 0,
			moveY: 0,
			aimAngle: 0,
			aimWorldX: 0,
			aimWorldY: 0,
			firing: false,
			repelling: false,
		};

		let peakSpeed = 0;
		for (let i = 0; i < 30; i += 1) {
			engine.step(1 / 30, idle);
			const spd = Math.hypot(chaser.vx, chaser.vy);
			if (spd > peakSpeed) peakSpeed = spd;
		}

		expect(peakSpeed).toBeGreaterThan(220);
		expect(Math.hypot(chaser.x - p.x, chaser.y - p.y)).toBeLessThan(180);
	});

	it("has Base Protectors repel base divers and shred invading enemy drones", () => {
		const engine = new TankEngine();
		engine.startPlayerMatch("Diver", 0);
		const p = engine.getPlayer();
		p.spawnProtection = 0;
		p.hp = 200;
		p.maxHp = 200;
		// Place player inside Red team's colored safe zone (bottom-right)
		p.x = WORLD_SIZE - BASE_SIZE + 120;
		p.y = WORLD_SIZE - BASE_SIZE + 120;
		engine.tanks = [p];
		engine.shapes = [];

		const idle = {
			moveX: 0,
			moveY: 0,
			aimAngle: 0,
			aimWorldX: 0,
			aimWorldY: 0,
			firing: false,
			repelling: false,
		};

		for (let i = 0; i < 90; i += 1) {
			engine.step(1 / 30, { ...idle, moveX: 0.71, moveY: 0.71 });
			if (p.dead) break;
		}
		expect(p.dead).toBe(true);
		expect(distanceOutsideTeamBase(1, p.x, p.y)).toBeGreaterThan(0);

		// Also verify Red Protectors actively intercept and destroy an invading Blue drone
		engine.phase = "playing";
		p.dead = false;
		p.hp = 200;
		p.x = WORLD_SIZE - BASE_SIZE - 420;
		p.y = WORLD_SIZE - BASE_SIZE - 420;
		engine.projectiles.push({
			id: 99999,
			kind: "drone",
			ownerId: p.id,
			team: 0,
			x: WORLD_SIZE - BASE_SIZE - 80,
			y: WORLD_SIZE - BASE_SIZE - 80,
			vx: 0,
			vy: 0,
			radius: 14,
			hp: 40,
			maxHp: 40,
			damage: 15,
			speed: 350,
			life: 9999,
			maxLife: 9999,
			rot: 0,
			shape: "triangle",
			autoDrone: false,
			hitFlash: 0,
			dying: false,
			dieTimer: 0,
			dead: false,
		});
		p.classId = "overlord";
		p.aimX = WORLD_SIZE - BASE_SIZE - 80;
		p.aimY = WORLD_SIZE - BASE_SIZE - 80;

		for (let i = 0; i < 90; i += 1) {
			engine.step(1 / 30, {
				...idle,
				firing: true,
				aimWorldX: WORLD_SIZE - BASE_SIZE - 80,
				aimWorldY: WORLD_SIZE - BASE_SIZE - 80,
			});
		}
		const invadingDrone = engine.projectiles.find((pr) => pr.id === 99999);
		expect(invadingDrone === undefined || invadingDrone.dead || invadingDrone.dying).toBe(true);
	});

	it("resolves bullet damage frame-rate independently without multi-frame damage inflation", () => {
		const idle = {
			moveX: 0,
			moveY: 0,
			aimAngle: 0,
			aimWorldX: 0,
			aimWorldY: 0,
			firing: false,
			repelling: false,
		};

		const runSingleShot = (fps: number, targetBodyStat: number): number => {
			const engine = new TankEngine();
			engine.startPlayerMatch("Target", 0);
			const target = engine.getPlayer();
			target.spawnProtection = 0;
			target.level = 45;
			target.stats.bodyDmg = targetBodyStat;
			target.hp = 138;
			target.maxHp = 138;
			target.x = WORLD_SIZE * 0.5;
			target.y = WORLD_SIZE * 0.5;
			engine.tanks = [target];
			engine.shapes = [];
			engine.projectiles = [
				{
					id: 88888,
					kind: "bullet",
					ownerId: 0,
					team: 1,
					x: target.x - 100,
					y: target.y,
					vx: 800,
					vy: 0,
					radius: 14,
					hp: 42.6,
					maxHp: 42.6,
					damage: 23.8,
					speed: 800,
					life: 2,
					maxLife: 2,
					rot: 0,
					shape: "circle",
					autoDrone: false,
					hitFlash: 0,
					dying: false,
					dieTimer: 0,
					dead: false,
				},
			];

			for (let i = 0; i < Math.round(0.35 * fps); i += 1) {
				engine.step(1 / fps, idle);
			}
			return 138 - target.hp;
		};

		const dmg30 = runSingleShot(30, 0);
		const dmg60 = runSingleShot(60, 0);
		const dmg120 = runSingleShot(120, 0);

		// Identical across refresh rates and realistic (~50 dmg, ~3 shots to kill a 138 HP Lv 45 glass tank)
		expect(Math.abs(dmg30 - dmg60)).toBeLessThan(0.5);
		expect(Math.abs(dmg60 - dmg120)).toBeLessThan(0.5);
		expect(dmg60).toBeGreaterThan(45);
		expect(dmg60).toBeLessThan(56);

		// Investing in Body Damage noticeably mitigates incoming bullet damage
		const dmgWithBody = runSingleShot(60, 5);
		expect(dmgWithBody).toBeLessThan(dmg60 * 0.55);
	});

	it("uses diep.io 40-grid corner bases and neutralizes invading enemy bullets while letting friendly fire exit", () => {
		expect(BASE_SIZE).toBe(1280);

		const engine = new TankEngine();
		engine.startPlayerMatch("Defender", 0);
		const player = engine.getPlayer();
		player.spawnProtection = 0;
		player.x = 420;
		player.y = 420;
		engine.tanks = [player];
		engine.shapes = [];
		engine.projectiles = [
			// Enemy Red bullet crossing into Blue's top-left base
			{
				id: 77701,
				kind: "bullet",
				ownerId: 0,
				team: 1,
				x: BASE_SIZE + 20,
				y: 420,
				vx: -600,
				vy: 0,
				radius: 12,
				hp: 30,
				maxHp: 30,
				damage: 20,
				speed: 600,
				life: 2,
				maxLife: 2,
				rot: Math.PI,
				shape: "circle",
				autoDrone: false,
				hitFlash: 0,
				dying: false,
				dieTimer: 0,
				dead: false,
			},
			// Friendly Blue bullet fired from inside Blue's base outward
			{
				id: 77702,
				kind: "bullet",
				ownerId: player.id,
				team: 0,
				x: 600,
				y: 420,
				vx: 600,
				vy: 0,
				radius: 12,
				hp: 30,
				maxHp: 30,
				damage: 20,
				speed: 600,
				life: 2,
				maxLife: 2,
				rot: 0,
				shape: "circle",
				autoDrone: false,
				hitFlash: 0,
				dying: false,
				dieTimer: 0,
				dead: false,
			},
		];

		const idle = {
			moveX: 0,
			moveY: 0,
			aimAngle: 0,
			aimWorldX: 0,
			aimWorldY: 0,
			firing: false,
			repelling: false,
		};

		for (let i = 0; i < 15; i += 1) {
			engine.step(1 / 30, idle);
		}

		const enemyBullet = engine.projectiles.find((pr) => pr.id === 77701);
		const friendlyBullet = engine.projectiles.find((pr) => pr.id === 77702);
		expect(enemyBullet === undefined || enemyBullet.dead || enemyBullet.dying).toBe(true);
		expect(friendlyBullet).toBeDefined();
		expect(friendlyBullet!.dead).toBe(false);
		expect(friendlyBullet!.dying).toBe(false);
	});
});
