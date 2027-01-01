import {
	createBotBrain,
	getTeamBaseCenter,
	isInsideEnemyBaseDanger,
	nextBotName,
	spendBotStatsAndUpgrades,
	updateBotAI,
} from "./ai";
import { TANK_CLASSES, getAvailableUpgrades, isManualDroneClass } from "./classes";
import { SpatialHash } from "./spatial";
import {
	BASE_GUARD_MARGIN,
	BASE_SIZE,
	type DeathSummary,
	type HudSnapshot,
	LEVEL_CAP,
	type LeaderboardRow,
	NEST_HALF,
	type Particle,
	type ProjectileEntity,
	type ShapeEntity,
	type ShapeKind,
	type StatKey,
	TAU,
	TEAMS,
	type TankClassId,
	type TankEntity,
	type TankStats,
	type TeamId,
	WORLD_SIZE,
	angleDiff,
	clamp,
	distanceOutsideTeamBase,
	getTeamBaseBounds,
} from "./types";

// Authentic brisk diep.io progression curve (Lv 1 -> 45 feels snappy & rewarding in a session!)
const XP_TABLE: number[] = (() => {
	const arr = [0];
	let total = 0;
	for (let lvl = 1; lvl < LEVEL_CAP; lvl += 1) {
		const step = Math.round(14 + lvl * 13 + Math.pow(lvl, 1.55) * 1.4);
		total += step;
		arr.push(total);
	}
	return arr;
})();

const LEVEL_TO_STAT_POINT = new Set<number>([
	2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
	28, 30, 33, 36, 39, 42, 45,
]);

const BOTS_PER_TEAM = 6; // 24 total tanks (player replaces 1 slot on player's team)
const TARGET_FIELD_SHAPES = 170;
const TARGET_NEST_SHAPES = 38;
const TARGET_ALPHA_PENTAGONS = 3;
const TARGET_CRASHERS = 15;
const PROTECTORS_PER_BASE = 12; // Classic diep.io 4-TDM 12 Base Drones per corner base
const MAX_PARTICLES = 180;

function emptyStats(): TankStats {
	return {
		regen: 0,
		maxHp: 0,
		bodyDmg: 0,
		bulletSpd: 0,
		bulletPen: 0,
		bulletDmg: 0,
		reload: 0,
		moveSpd: 0,
	};
}

export function radiusForLevel(level: number): number {
	return 21 + (clamp(level, 1, LEVEL_CAP) - 1) * 0.25;
}

export function maxHpForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	return 50 + (tank.level - 1) * 2 + tank.stats.maxHp * 22 + (def.maxHpBonus ?? 0);
}

export function moveSpeedForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	// Classic diep.io slight speed drop with level, strongly offset by Movement Speed stat
	const levelFactor = Math.pow(0.994, tank.level - 1);
	const statFactor = 1 + tank.stats.moveSpd * 0.085;
	return 255 * levelFactor * statFactor * (def.moveSpeedMul ?? 1);
}

export function reloadSecForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	const base = 0.62 * Math.pow(0.905, tank.stats.reload);
	return base * (def.reloadMul ?? 1);
}

export function bulletSpeedForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	return (410 + tank.stats.bulletSpd * 56) * (def.speedMul ?? 1);
}

export function bulletDamageForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	return (7 + tank.stats.bulletDmg * 2.4) * (def.damageMul ?? 1);
}

export function bulletHpForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	return (16 + tank.stats.bulletPen * 3.8) * (def.penMul ?? 1);
}

export function bodyDamageForTank(tank: TankEntity): number {
	const def = TANK_CLASSES[tank.classId];
	return 20 + tank.stats.bodyDmg * 5.5 + (def.bodyDmgBonus ?? 0);
}

export type PlayerInputState = {
	moveX: number;
	moveY: number;
	aimAngle: number;
	aimWorldX: number;
	aimWorldY: number;
	firing: boolean;
	repelling: boolean;
};

export class TankEngine {
	phase: "title" | "playing" | "dead" = "title";
	clock = 0;
	playerName = "Hunter";
	playerTeam: TeamId = 0;
	autoFire = false;
	autoSpin = false;

	tanks: TankEntity[] = [];
	shapes: ShapeEntity[] = [];
	projectiles: ProjectileEntity[] = [];
	particles: Particle[] = [];

	readonly shapeGrid = new SpatialHash(200, 1024);
	readonly projGrid = new SpatialHash(160, 2048);
	readonly tankGrid = new SpatialHash(240, 256);

	camX = WORLD_SIZE * 0.5;
	camY = WORLD_SIZE * 0.5;
	camZoom = 1;
	shakeMag = 0;
	shakeTime = 0;

	banner: string | null = null;
	bannerTimer = 0;
	lastDeath: DeathSummary | null = null;
	fpsSmoothed = 60;

	private nextId = 1;
	private spawnTick = 0;
	private playerId = 0;
	private botSeed = 0;

	constructor() {
		this.initWorld(0, "Hunter");
	}

	getPlayer(): TankEntity {
		const found = this.tanks.find((t) => t.id === this.playerId);
		return found ?? this.tanks[0];
	}

	showBanner(msg: string, duration = 2.6): void {
		this.banner = msg;
		this.bannerTimer = duration;
	}

	initWorld(team: TeamId, name: string): void {
		this.playerTeam = team;
		this.playerName = name.trim() || "Hunter";
		this.tanks = [];
		this.shapes = [];
		this.projectiles = [];
		this.particles = [];
		this.clock = 0;
		this.lastDeath = null;
		this.banner = null;
		this.bannerTimer = 0;

		// Spawn Player Tank
		const player = this.createTank(this.playerName, true, this.playerTeam, 1);
		this.playerId = player.id;
		this.tanks.push(player);
		// Place title camera over the lively central Pentagon Nest!
		this.camX = WORLD_SIZE * 0.5;
		this.camY = WORLD_SIZE * 0.5;
		this.camZoom = 0.88;

		// Populate balanced 4-team arena (5 tanks per team = 20 total)
		for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
			const botCount = t === this.playerTeam ? BOTS_PER_TEAM - 1 : BOTS_PER_TEAM;
			for (let i = 0; i < botCount; i += 1) {
				// Start bots across early/mid tiers (Lv 3..26) so the arena is lively without instant Lv 32 bullies
				const startLvl = i === 0 ? 26 : i === 1 ? 18 : i === 2 ? 12 : i === 3 ? 6 : 3;
				const bot = this.createTank(nextBotName(), false, t, startLvl);
				this.tanks.push(bot);
			}
		}

		// Spawn Base Guardian Protectors around all 4 corner bases
		for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
			for (let i = 0; i < PROTECTORS_PER_BASE; i += 1) {
				this.spawnBaseProtector(t, (i / PROTECTORS_PER_BASE) * TAU);
			}
		}

		// Seed field polygons, central Pentagon Nest, Alpha Pentagons & Crashers
		for (let i = 0; i < TARGET_FIELD_SHAPES; i += 1) this.spawnFieldShape();
		for (let i = 0; i < TARGET_NEST_SHAPES; i += 1) this.spawnNestShape(false);
		for (let i = 0; i < TARGET_ALPHA_PENTAGONS; i += 1) this.spawnNestShape(true);
		for (let i = 0; i < TARGET_CRASHERS; i += 1) this.spawnCrasher();

		// Rebuild initial spatial hashes
		this.rebuildSpatialGrids();
	}

	startPlayerMatch(name: string, team: TeamId): void {
		const cleanName = name.trim() || "Hunter";
		const player = this.getPlayer();
		const teamChanged = team !== this.playerTeam;
		this.playerName = cleanName;
		this.playerTeam = team;

		if (this.phase === "title") {
			if (teamChanged) {
				this.initWorld(team, cleanName);
			} else {
				player.name = cleanName;
				player.spawnProtection = 4.0;
			}
			this.phase = "playing";
			const pNow = this.getPlayer();
			this.camX = pNow.x;
			this.camY = pNow.y;
			this.camZoom = 1;
			this.showBanner(`Joined ${TEAMS[team].name} Team · Level up to unlock classes!`, 3.0);
			return;
		}

		// Respawn from death (classic diep.io keeps partial progress: half level!)
		const respawnLevel = Math.max(1, Math.min(22, Math.floor(player.level * 0.5)));
		this.respawnTank(player, respawnLevel, team);
		player.name = cleanName;
		this.lastDeath = null;
		this.phase = "playing";
		this.showBanner(
			respawnLevel > 1 ? `Respawned at Level ${respawnLevel}!` : "Back in the Arena!",
			2.4,
		);
	}

	private spawnPosForTeam(team: TeamId): { x: number; y: number } {
		const innerPad = 140;
		const outerPad = 240;
		const span = Math.max(120, BASE_SIZE - innerPad - outerPad);
		const rx = innerPad + Math.random() * span;
		const ry = innerPad + Math.random() * span;
		if (team === 0) return { x: rx, y: ry };
		if (team === 1) return { x: WORLD_SIZE - rx, y: WORLD_SIZE - ry };
		if (team === 2) return { x: WORLD_SIZE - rx, y: ry };
		return { x: rx, y: WORLD_SIZE - ry };
	}

	private createTank(
		name: string,
		isPlayer: boolean,
		team: TeamId,
		startLevel: number,
	): TankEntity {
		const pos = this.spawnPosForTeam(team);
		const lvl = clamp(startLevel, 1, LEVEL_CAP);
		const xp = XP_TABLE[lvl - 1] ?? 0;
		let statPoints = 0;
		for (let l = 2; l <= lvl; l += 1) {
			if (LEVEL_TO_STAT_POINT.has(l)) statPoints += 1;
		}

		const tank: TankEntity = {
			id: this.nextId++,
			name,
			isPlayer,
			team,
			classId: "basic",
			x: pos.x,
			y: pos.y,
			vx: 0,
			vy: 0,
			radius: radiusForLevel(lvl),
			angle: Math.atan2(WORLD_SIZE * 0.5 - pos.y, WORLD_SIZE * 0.5 - pos.x),
			hp: 50,
			maxHp: 50,
			hpDisplay: 50,
			level: lvl,
			xp,
			score: xp,
			kills: 0,
			statPoints,
			stats: emptyStats(),
			barrelTimers: [0],
			barrelKicks: [0],
			droneTimer: 0,
			hitFlash: 0,
			lastDamagedAt: -99,
			lastDamagedById: 0,
			lastDamagedByName: "",
			lastDamagedByClass: null,
			lastDamagedByTeam: null,
			spawnProtection: isPlayer ? 4.5 : 3.0,
			dead: false,
			respawnTimer: 0,
			aliveTime: 0,
			decoAngle: 0,
			firing: false,
			repelling: false,
			aimX: WORLD_SIZE * 0.5,
			aimY: WORLD_SIZE * 0.5,
			bot: isPlayer ? null : createBotBrain(this.botSeed++),
		};

		this.syncTankDerived(tank, true);
		if (!isPlayer) {
			spendBotStatsAndUpgrades(
				tank,
				(t, cls) => this.applyUpgrade(t, cls),
				(t, k) => this.spendStat(t, k),
			);
			this.syncTankDerived(tank, true);
		}
		return tank;
	}

	private respawnTank(tank: TankEntity, level: number, team = tank.team): void {
		this.clearOwnedDrones(tank.id);
		const pos = this.spawnPosForTeam(team);
		const lvl = clamp(level, 1, LEVEL_CAP);
		const xp = XP_TABLE[lvl - 1] ?? 0;
		let statPoints = 0;
		for (let l = 2; l <= lvl; l += 1) {
			if (LEVEL_TO_STAT_POINT.has(l)) statPoints += 1;
		}

		tank.team = team;
		tank.classId = "basic";
		tank.x = pos.x;
		tank.y = pos.y;
		tank.vx = 0;
		tank.vy = 0;
		tank.level = lvl;
		tank.xp = xp;
		tank.score = xp;
		tank.kills = 0;
		tank.statPoints = statPoints;
		tank.stats = emptyStats();
		tank.dead = false;
		tank.respawnTimer = 0;
		tank.aliveTime = 0;
		tank.hitFlash = 0;
		tank.lastDamagedAt = -99;
		tank.lastDamagedById = 0;
		tank.lastDamagedByName = "";
		tank.lastDamagedByClass = null;
		tank.lastDamagedByTeam = null;
		tank.spawnProtection = tank.isPlayer ? 4.5 : 3.0;
		this.resetBarrelState(tank);

		if (!tank.isPlayer) {
			tank.bot = createBotBrain(this.botSeed++);
			spendBotStatsAndUpgrades(
				tank,
				(t, cls) => this.applyUpgrade(t, cls),
				(t, k) => this.spendStat(t, k),
			);
		}
		this.syncTankDerived(tank, true);
	}

	private resetBarrelState(tank: TankEntity): void {
		const def = TANK_CLASSES[tank.classId];
		const baseReload = reloadSecForTank(tank);
		tank.barrelTimers = def.barrels.map((b) => (b.delay ?? 0) * baseReload);
		tank.barrelKicks = def.barrels.map(() => 0);
		tank.droneTimer = 0.25;
	}

	private syncTankDerived(tank: TankEntity, refillHp = false): void {
		const prevMax = tank.maxHp || 50;
		tank.radius = radiusForLevel(tank.level);
		tank.maxHp = maxHpForTank(tank);
		if (refillHp) {
			tank.hp = tank.maxHp;
			tank.hpDisplay = tank.maxHp;
		} else if (tank.maxHp > prevMax) {
			tank.hp = Math.min(tank.maxHp, tank.hp + (tank.maxHp - prevMax));
		} else {
			tank.hp = Math.min(tank.maxHp, tank.hp);
		}
	}

	spendStat(tank: TankEntity, key: StatKey): boolean {
		if (tank.dead || tank.statPoints <= 0) return false;
		const def = TANK_CLASSES[tank.classId];
		const isBodyKey = key === "regen" || key === "maxHp" || key === "bodyDmg" || key === "moveSpd";
		if (def.meleeOnly && !isBodyKey) return false;
		const cap = def.meleeOnly ? 10 : 7;
		if (tank.stats[key] >= cap) return false;

		tank.stats[key] += 1;
		tank.statPoints -= 1;
		this.syncTankDerived(tank, false);
		return true;
	}

	applyUpgrade(tank: TankEntity, nextClass: TankClassId): boolean {
		const allowed = getAvailableUpgrades(tank.classId, tank.level);
		if (!allowed.includes(nextClass)) return false;

		const prevDef = TANK_CLASSES[tank.classId];
		const nextDef = TANK_CLASSES[nextClass];

		if ((prevDef.droneCap ?? 0) > 0 && nextDef.droneShape !== prevDef.droneShape) {
			this.clearOwnedDrones(tank.id);
		}

		tank.classId = nextClass;
		// Refund bullet stats into statPoints if switching to Melee-only Smasher!
		if (nextDef.meleeOnly) {
			const refundKeys: readonly StatKey[] = ["bulletSpd", "bulletPen", "bulletDmg", "reload"];
			for (const k of refundKeys) {
				tank.statPoints += tank.stats[k];
				tank.stats[k] = 0;
			}
		}

		this.resetBarrelState(tank);
		this.syncTankDerived(tank, false);
		if (tank.isPlayer) {
			this.showBanner(`Upgraded to ${nextDef.name}!`, 2.4);
		}
		return true;
	}

	private grantXp(tank: TankEntity, amount: number): void {
		if (tank.dead || amount <= 0) return;
		tank.xp += amount;
		tank.score += Math.round(amount);

		while (tank.level < LEVEL_CAP && tank.xp >= XP_TABLE[tank.level]) {
			tank.level += 1;
			if (LEVEL_TO_STAT_POINT.has(tank.level)) {
				tank.statPoints += 1;
			}
			this.syncTankDerived(tank, false);
			if (tank.isPlayer && (tank.level === 15 || tank.level === 30 || tank.level === 45)) {
				this.showBanner(`Level ${tank.level}! New Tank Upgrades Available!`, 3.2);
			}
		}

		if (!tank.isPlayer && tank.bot) {
			spendBotStatsAndUpgrades(
				tank,
				(t, cls) => this.applyUpgrade(t, cls),
				(t, k) => this.spendStat(t, k),
			);
		}
	}

	private clearOwnedDrones(ownerId: number): void {
		for (const pr of this.projectiles) {
			if (pr.kind === "drone" && pr.ownerId === ownerId) {
				pr.dead = true;
			}
		}
	}

	private countOwnedDrones(ownerId: number, autoOnly = false): number {
		let n = 0;
		for (const pr of this.projectiles) {
			if (
				!pr.dead &&
				!pr.dying &&
				pr.kind === "drone" &&
				pr.ownerId === ownerId &&
				(!autoOnly || pr.autoDrone)
			) {
				n += 1;
			}
		}
		return n;
	}

	private spawnParticles(x: number, y: number, color: string, count: number, speed = 140): void {
		for (let i = 0; i < count; i += 1) {
			if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
			const a = Math.random() * TAU;
			const spd = (0.3 + Math.random() * 0.85) * speed;
			this.particles.push({
				x,
				y,
				vx: Math.cos(a) * spd,
				vy: Math.sin(a) * spd,
				radius: 3 + Math.random() * 3.5,
				color,
				life: 0.25 + Math.random() * 0.22,
				maxLife: 0.47,
			});
		}
	}

	private isInAnyBase(x: number, y: number, pad = 90): boolean {
		const s = BASE_SIZE + pad;
		if (x < s && y < s) return true;
		if (x > WORLD_SIZE - s && y > WORLD_SIZE - s) return true;
		if (x > WORLD_SIZE - s && y < s) return true;
		if (x < s && y > WORLD_SIZE - s) return true;
		return false;
	}

	private spawnBaseProtector(team: TeamId, phase: number): void {
		const c = getTeamBaseCenter(team);
		const hx = clamp(c.x + Math.cos(phase) * (BASE_SIZE * 0.36), 60, WORLD_SIZE - 60);
		const hy = clamp(c.y + Math.sin(phase) * (BASE_SIZE * 0.36), 60, WORLD_SIZE - 60);
		this.projectiles.push({
			id: this.nextId++,
			kind: "protector",
			ownerId: 0,
			team,
			x: hx,
			y: hy,
			vx: 0,
			vy: 0,
			radius: 13,
			hp: 360,
			maxHp: 360,
			damage: 24,
			speed: 450,
			life: 999999,
			maxLife: 999999,
			rot: phase,
			shape: "triangle",
			autoDrone: true,
			hitFlash: 0,
			dying: false,
			dieTimer: 0,
			dead: false,
			homeX: hx,
			homeY: hy,
			patrolPhase: phase,
		});
	}

	private isInNest(x: number, y: number, extraMargin = 0): boolean {
		const mid = WORLD_SIZE * 0.5;
		const half = NEST_HALF + extraMargin;
		return Math.abs(x - mid) <= half && Math.abs(y - mid) <= half;
	}

	private createShape(kind: ShapeKind, x: number, y: number, inNest: boolean): ShapeEntity {
		const shiny = kind !== "crasher" && kind !== "alphaPentagon" && Math.random() < 0.006;
		const mult = shiny ? 12 : 1;
		let radius = 20;
		let hp = 12;
		let bodyDmg = 8;
		let xp = 14;
		let rotSpeed = 0.25;
		let crasherSize: "small" | "large" | undefined;

		if (kind === "triangle") {
			radius = 24;
			hp = 30;
			bodyDmg = 10;
			xp = 36;
			rotSpeed = 0.22;
		} else if (kind === "pentagon") {
			radius = 36;
			hp = 110;
			bodyDmg = 14;
			xp = 155;
			rotSpeed = 0.14;
		} else if (kind === "alphaPentagon") {
			radius = 90;
			hp = 2400;
			bodyDmg = 24;
			xp = 1750;
			rotSpeed = 0.07;
		} else if (kind === "crasher") {
			// Authentic Diep.io Small (~72%) & Large (~28%) Pink Crasher variants
			const isLarge = Math.random() < 0.28;
			crasherSize = isLarge ? "large" : "small";
			radius = isLarge ? 18.5 : 11.5;
			hp = isLarge ? 34 : 10;
			bodyDmg = isLarge ? 12 : 7;
			xp = isLarge ? 45 : 18;
			rotSpeed = 0;
		}

		const finalHp = hp * mult;
		return {
			id: this.nextId++,
			kind,
			x,
			y,
			vx: 0,
			vy: 0,
			radius,
			rot: Math.random() * TAU,
			rotSpeed: (Math.random() < 0.5 ? 1 : -1) * rotSpeed,
			driftAngle: Math.random() * TAU,
			hp: finalHp,
			maxHp: finalHp,
			bodyDmg,
			xp: xp * mult,
			shiny,
			hitFlash: 0,
			dying: false,
			dieTimer: 0,
			dead: false,
			lastDamagedAt: -99,
			inNest,
			crasherSize,
		};
	}

	private spawnFieldShape(): void {
		for (let tries = 0; tries < 10; tries += 1) {
			const x = 140 + Math.random() * (WORLD_SIZE - 280);
			const y = 140 + Math.random() * (WORLD_SIZE - 280);
			if (this.isInAnyBase(x, y, 80) || this.isInNest(x, y)) continue;
			const roll = Math.random();
			const kind: ShapeKind = roll < 0.58 ? "square" : roll < 0.88 ? "triangle" : "pentagon";
			this.shapes.push(this.createShape(kind, x, y, false));
			return;
		}
	}

	private spawnNestShape(alpha: boolean): void {
		const mid = WORLD_SIZE * 0.5;
		const span = alpha ? NEST_HALF * 0.55 : NEST_HALF * 0.92;
		const x = mid + (Math.random() * 2 - 1) * span;
		const y = mid + (Math.random() * 2 - 1) * span;
		const kind: ShapeKind = alpha ? "alphaPentagon" : "pentagon";
		this.shapes.push(this.createShape(kind, x, y, true));
	}

	private spawnCrasher(): void {
		const mid = WORLD_SIZE * 0.5;
		const x = mid + (Math.random() * 2 - 1) * NEST_HALF * 0.85;
		const y = mid + (Math.random() * 2 - 1) * NEST_HALF * 0.85;
		this.shapes.push(this.createShape("crasher", x, y, true));
	}

	private rebuildSpatialGrids(): void {
		this.shapeGrid.clear();
		for (let i = 0; i < this.shapes.length; i += 1) {
			const s = this.shapes[i];
			if (!s.dead && !s.dying) {
				this.shapeGrid.insert(i, s.x, s.y, s.radius);
			}
		}

		this.projGrid.clear();
		for (let i = 0; i < this.projectiles.length; i += 1) {
			const p = this.projectiles[i];
			if (!p.dead && !p.dying) {
				this.projGrid.insert(i, p.x, p.y, p.radius);
			}
		}

		this.tankGrid.clear();
		for (let i = 0; i < this.tanks.length; i += 1) {
			const t = this.tanks[i];
			if (!t.dead) {
				this.tankGrid.insert(i, t.x, t.y, t.radius);
			}
		}
	}

	private damageTank(
		victim: TankEntity,
		dmg: number,
		attackerTank: TankEntity | null,
		sourceLabel: string,
	): void {
		if (victim.dead || victim.spawnProtection > 0 || dmg <= 0) return;
		victim.hp -= dmg;
		victim.hitFlash = 1;
		victim.lastDamagedAt = this.clock;
		if (attackerTank) {
			victim.lastDamagedById = attackerTank.id;
			victim.lastDamagedByName = attackerTank.name;
			victim.lastDamagedByClass = attackerTank.classId;
			victim.lastDamagedByTeam = attackerTank.team;
		} else if (sourceLabel) {
			victim.lastDamagedById = 0;
			victim.lastDamagedByName = sourceLabel;
			victim.lastDamagedByClass = null;
			victim.lastDamagedByTeam = null;
		}

		if (victim.hp <= 0.01) {
			this.killTank(victim);
		}
	}

	private killTank(victim: TankEntity): void {
		if (victim.dead) return;
		victim.dead = true;
		victim.hp = 0;
		victim.respawnTimer = 3.2;
		this.clearOwnedDrones(victim.id);
		this.spawnParticles(victim.x, victim.y, TEAMS[victim.team].fill, 18, 210);

		const killer = victim.lastDamagedById
			? (this.tanks.find((t) => t.id === victim.lastDamagedById && !t.dead) ?? null)
			: null;
		if (killer) {
			killer.kills += 1;
			const bounty = clamp(Math.round(victim.xp * 0.45 + 65), 65, 2200);
			this.grantXp(killer, bounty);
			if (killer.isPlayer) {
				this.showBanner(`Eliminated ${victim.name}! +${bounty} XP`, 2.2);
			}
		}

		if (victim.isPlayer) {
			this.shakeMag = 10;
			this.shakeTime = 0.25;
			this.lastDeath = {
				killerName: victim.lastDamagedByName || "A Polygon",
				killerClass: victim.lastDamagedByClass,
				killerTeam: victim.lastDamagedByTeam,
				score: victim.score,
				level: victim.level,
				kills: victim.kills,
				aliveSec: victim.aliveTime,
				classId: victim.classId,
			};
			this.phase = "dead";
		}
	}

	private killShape(sh: ShapeEntity, killerTank: TankEntity | null): void {
		if (sh.dying || sh.dead) return;
		sh.dying = true;
		sh.dieTimer = 0.16;
		sh.hp = 0;
		const color = sh.shiny
			? "#69f5c8"
			: sh.kind === "square"
				? "#ffe869"
				: sh.kind === "triangle"
					? "#fc7677"
					: sh.kind === "crasher"
						? "#f177dd"
						: "#768dfc";
		this.spawnParticles(
			sh.x,
			sh.y,
			color,
			sh.kind === "alphaPentagon" ? 20 : 6,
			sh.kind === "alphaPentagon" ? 220 : 120,
		);

		if (killerTank && !killerTank.dead) {
			this.grantXp(killerTank, sh.xp);
			// Necromancer converts destroyed Yellow Squares into loyal Square Drones!
			if (sh.kind === "square" && TANK_CLASSES[killerTank.classId].infectSquares) {
				const cap = TANK_CLASSES[killerTank.classId].droneCap ?? 24;
				if (this.countOwnedDrones(killerTank.id) < cap) {
					this.spawnDroneAt(killerTank, sh.x, sh.y, sh.rot, false);
				}
			}
		}
	}

	private spawnDroneAt(
		owner: TankEntity,
		x: number,
		y: number,
		angle: number,
		autoDrone: boolean,
	): void {
		const def = TANK_CLASSES[owner.classId];
		const spd = (340 + owner.stats.bulletSpd * 42) * (def.droneSpeedMul ?? 1);
		const hp = (14 + owner.stats.bulletPen * 3.2) * (def.droneHpMul ?? 1);
		const dmg = (8 + owner.stats.bulletDmg * 2.0) * (def.droneDmgMul ?? 1);
		const shape = def.droneShape ?? "triangle";
		this.projectiles.push({
			id: this.nextId++,
			kind: "drone",
			ownerId: owner.id,
			team: owner.team,
			x,
			y,
			vx: Math.cos(angle) * spd * 0.5,
			vy: Math.sin(angle) * spd * 0.5,
			radius: shape === "square" ? 13 : 14,
			hp,
			maxHp: hp,
			damage: dmg,
			speed: spd,
			life: 99999,
			maxLife: 99999,
			rot: angle,
			shape,
			autoDrone,
			hitFlash: 0,
			dying: false,
			dieTimer: 0,
			dead: false,
		});
	}

	private fireTankWeapons(tank: TankEntity, dt: number): void {
		const def = TANK_CLASSES[tank.classId];
		const barrels = def.barrels;
		if (barrels.length === 0) return;

		const baseReload = reloadSecForTank(tank);

		// 1. Standard gun barrels with per-barrel reload timer & recoil kick
		for (let i = 0; i < barrels.length; i += 1) {
			const spec = barrels[i];
			tank.barrelKicks[i] = Math.max(0, (tank.barrelKicks[i] ?? 0) * Math.exp(-15 * dt));

			if (spec.canFire === false || spec.isSpawner || spec.autoDrone) continue;

			const cd = baseReload * (spec.reloadMul ?? 1);
			tank.barrelTimers[i] = (tank.barrelTimers[i] ?? 0) - dt;

			if (tank.firing && tank.barrelTimers[i] <= 0) {
				tank.barrelTimers[i] = cd;
				tank.barrelKicks[i] = 1;

				const spread = (spec.spread ?? 0.03) * (Math.random() * 2 - 1);
				const fireAngle = tank.angle + spec.angle + spread;
				const cosA = Math.cos(tank.angle);
				const sinA = Math.sin(tank.angle);
				const ox = (spec.offsetX ?? 0) * tank.radius;
				const oy = (spec.offsetY ?? 0) * tank.radius;
				const mountX = tank.x + ox * cosA - oy * sinA;
				const mountY = tank.y + ox * sinA + oy * cosA;
				const muzzleDist = tank.radius * (spec.length - 0.15);
				const bx = mountX + Math.cos(fireAngle) * muzzleDist;
				const by = mountY + Math.sin(fireAngle) * muzzleDist;

				const spd = bulletSpeedForTank(tank) * (spec.speedMul ?? 1);
				const dmg = bulletDamageForTank(tank) * (spec.damageMul ?? 1);
				const hp = bulletHpForTank(tank) * (spec.penMul ?? 1);
				const bRadius = tank.radius * spec.width * 0.48 * (spec.bulletSizeMul ?? 1);
				const life = (1.85 + tank.stats.bulletSpd * 0.05) * (spec.lifeMul ?? 1);

				this.projectiles.push({
					id: this.nextId++,
					kind: "bullet",
					ownerId: tank.id,
					team: tank.team,
					x: bx,
					y: by,
					vx: Math.cos(fireAngle) * spd,
					vy: Math.sin(fireAngle) * spd,
					radius: bRadius,
					hp,
					maxHp: hp,
					damage: dmg,
					speed: spd,
					life,
					maxLife: life,
					rot: fireAngle,
					shape: "circle",
					autoDrone: false,
					hitFlash: 0,
					dying: false,
					dieTimer: 0,
					dead: false,
				});

				// Crisp diep.io barrel recoil (powers Tri-Angle/Booster/Fighter & Destroyer kick!)
				const recoil = (spec.recoilMul ?? 1) * (def.recoilMul ?? 1);
				if (recoil > 0) {
					const impulse = 56 * recoil;
					tank.vx -= Math.cos(fireAngle) * impulse;
					tank.vy -= Math.sin(fireAngle) * impulse;
				}
			} else if (!tank.firing && tank.barrelTimers[i] < 0) {
				// Preserve authentic staggered phase when player starts firing again
				tank.barrelTimers[i] = (spec.delay ?? 0) * cd * 0.65;
			}
		}

		// 2. Drone Spawners (Overseer, Overlord, Hybrid, & Necromancer starter fallback)
		const droneCap = def.droneCap ?? 0;
		if (droneCap > 0) {
			tank.droneTimer -= dt;
			if (tank.droneTimer <= 0) {
				const isNecro = Boolean(def.infectSquares);
				const spawnerBarrels = barrels.filter((b) => b.isSpawner || b.autoDrone);
				if (spawnerBarrels.length > 0) {
					const currentDrones = this.countOwnedDrones(tank.id);
					// Necromancer primarily infects squares, but passively replenishes up to 4 starter drones if empty
					const effectiveCap = isNecro ? 4 : droneCap;
					if (currentDrones < effectiveCap) {
						const spawnIdx = Math.floor(this.clock * 4) % spawnerBarrels.length;
						const sp = spawnerBarrels[spawnIdx];
						const barrelIndex = barrels.indexOf(sp);
						if (barrelIndex >= 0) tank.barrelKicks[barrelIndex] = 0.8;

						const ang = tank.angle + sp.angle;
						const sx = tank.x + Math.cos(ang) * (tank.radius * 1.35);
						const sy = tank.y + Math.sin(ang) * (tank.radius * 1.35);
						this.spawnDroneAt(tank, sx, sy, ang, Boolean(sp.autoDrone));
					}
				}
				const spawnRate =
					tank.classId === "overlord"
						? 0.95
						: tank.classId === "hybrid"
							? 2.2
							: isNecro
								? 2.8
								: 1.65;
				tank.droneTimer = spawnRate * Math.pow(0.91, tank.stats.reload);
			}
		}
	}

	step(rawDt: number, playerInput: PlayerInputState): void {
		const dt = Math.min(0.05, Math.max(0.001, rawDt));
		this.clock += dt;
		const instFps = 1 / Math.max(0.001, rawDt);
		this.fpsSmoothed = this.fpsSmoothed * 0.9 + instFps * 0.1;

		if (this.bannerTimer > 0) {
			this.bannerTimer = Math.max(0, this.bannerTimer - dt);
			if (this.bannerTimer === 0) this.banner = null;
		}
		if (this.shakeTime > 0) {
			this.shakeTime = Math.max(0, this.shakeTime - dt);
			if (this.shakeTime === 0) this.shakeMag = 0;
		}

		// Rebuild spatial grids before AI & collisions
		this.rebuildSpatialGrids();

		// ---- 1. Update All Tanks (Player + Bots) ----
		const player = this.getPlayer();
		for (const tank of this.tanks) {
			if (tank.dead) {
				if (!tank.isPlayer) {
					tank.respawnTimer -= dt;
					if (tank.respawnTimer <= 0) {
						const respawnLvl = Math.max(1, Math.min(20, Math.floor(tank.level * 0.55)));
						this.respawnTank(tank, respawnLvl, tank.team);
					}
				}
				continue;
			}

			tank.aliveTime += dt;
			tank.hitFlash = Math.max(0, tank.hitFlash - dt * 6);
			if (tank.spawnProtection > 0) {
				tank.spawnProtection = Math.max(0, tank.spawnProtection - dt);
			}

			const def = TANK_CLASSES[tank.classId];
			if (def.decoration) {
				tank.decoAngle = (tank.decoAngle + def.decoration.spinSpeed * dt) % TAU;
			}

			// Classic diep.io steady regen + brisk out-of-combat recovery after 10s
			if (tank.hp < tank.maxHp) {
				const outOfCombat = this.clock - tank.lastDamagedAt > 10;
				const baseRegen = (0.004 + tank.stats.regen * 0.007) * tank.maxHp;
				const rate = outOfCombat ? baseRegen * 4.2 + tank.maxHp * 0.035 : baseRegen;
				tank.hp = Math.min(tank.maxHp, tank.hp + rate * dt);
			}
			tank.hpDisplay += (tank.hp - tank.hpDisplay) * Math.min(1, 14 * dt);

			let mx = 0;
			let my = 0;
			if (tank.isPlayer) {
				if (this.phase === "playing") {
					mx = playerInput.moveX;
					my = playerInput.moveY;
					if (this.autoSpin) {
						tank.angle = (tank.angle + 1.8 * dt) % TAU;
					} else {
						tank.angle = playerInput.aimAngle;
					}
					tank.aimX = playerInput.aimWorldX;
					tank.aimY = playerInput.aimWorldY;
					tank.firing = playerInput.firing || this.autoFire;
					tank.repelling = playerInput.repelling;
					// Moving or firing ends spawn protection early (except gentle idle on title)
					if (
						tank.spawnProtection > 0 &&
						tank.aliveTime > 0.6 &&
						(Math.hypot(mx, my) > 0.2 || tank.firing)
					) {
						tank.spawnProtection = Math.min(tank.spawnProtection, 0.35);
					}
				} else {
					tank.firing = false;
					tank.repelling = false;
				}
			} else if (tank.bot) {
				const ownedDrones = isManualDroneClass(tank.classId) ? this.countOwnedDrones(tank.id) : 0;
				const ctrl = updateBotAI(
					tank,
					dt,
					this.clock,
					ownedDrones,
					this.tanks,
					this.shapes,
					this.shapeGrid,
					this.tankGrid,
					bulletSpeedForTank(tank),
				);
				mx = ctrl.moveX;
				my = ctrl.moveY;
				tank.angle = ctrl.aimAngle;
				tank.aimX = ctrl.aimX;
				tank.aimY = ctrl.aimY;
				tank.firing = ctrl.firing;
				tank.repelling = ctrl.repelling;
			}

			// Smooth diep.io tank acceleration & damping
			const maxSpd = moveSpeedForTank(tank);
			const accel = maxSpd * 7.2;
			tank.vx += mx * accel * dt;
			tank.vy += my * accel * dt;
			const drag = Math.exp(-6.2 * dt);
			tank.vx *= drag;
			tank.vy *= drag;

			tank.x = clamp(tank.x + tank.vx * dt, tank.radius, WORLD_SIZE - tank.radius);
			tank.y = clamp(tank.y + tank.vy * dt, tank.radius, WORLD_SIZE - tank.radius);

			// Safe-zone physical barrier: firmly repel enemies who cross into another team's colored base box
			for (let teamId = 0 as TeamId; teamId < 4; teamId = (teamId + 1) as TeamId) {
				if (teamId === tank.team) continue;
				if (distanceOutsideTeamBase(teamId, tank.x, tank.y) === 0) {
					const b = getTeamBaseBounds(teamId);
					const c = getTeamBaseCenter(teamId);
					const dx = tank.x - c.x;
					const dy = tank.y - c.y;
					const d = Math.hypot(dx, dy) || 1;
					const pushOut = 760 * dt;
					tank.vx += (dx / d) * pushOut;
					tank.vy += (dy / d) * pushOut;
					// Clamp out if deeply embedded past the inner edge
					if (tank.x > b.minX && tank.x < b.maxX && tank.y > b.minY && tank.y < b.maxY) {
						const penX = teamId === 0 || teamId === 3 ? b.maxX - tank.x : tank.x - b.minX;
						const penY = teamId === 0 || teamId === 2 ? b.maxY - tank.y : tank.y - b.minY;
						if (penX < penY) {
							tank.vx += (teamId === 0 || teamId === 3 ? 1 : -1) * 520 * dt;
						} else {
							tank.vy += (teamId === 0 || teamId === 2 ? 1 : -1) * 520 * dt;
						}
					}
				}
			}

			// Weapons & Spawners
			this.fireTankWeapons(tank, dt);
		}

		// ---- 2. Update Shapes (Drift, Crasher Hunt, Regen) ----
		for (let i = this.shapes.length - 1; i >= 0; i -= 1) {
			const sh = this.shapes[i];
			if (sh.dying) {
				sh.dieTimer -= dt;
				if (sh.dieTimer <= 0) {
					sh.dead = true;
					this.shapes.splice(i, 1);
				}
				continue;
			}
			sh.hitFlash = Math.max(0, sh.hitFlash - dt * 6);
			sh.rot = (sh.rot + sh.rotSpeed * dt) % TAU;

			// Regenerate untouched polygons slowly
			if (sh.hp < sh.maxHp && this.clock - sh.lastDamagedAt > 8) {
				sh.hp = Math.min(sh.maxHp, sh.hp + sh.maxHp * 0.08 * dt);
			}

			if (sh.kind === "crasher") {
				// Authentic Diep.io Pink Crasher Swarm AI:
				// - Small Crashers are fast nimble hornets (~290 px/s); Large Crashers are tougher bruisers (~225 px/s).
				// - Patrol the Pentagon Nest, aggro intruders in/around the Nest (or attackers who provoke them),
				//   pursue up to a soft Nest leash, separate cleanly into a swarm, and never enter team bases.
				const isLarge = sh.crasherSize === "large";
				const maxSpd = isLarge ? 225 : 290;
				const chaseAccel = isLarge ? 720 : 920;
				const aggroRange = isLarge ? 540 : 600;
				const provoked = (sh.provokedUntil ?? 0) > this.clock;
				const withinLeash = this.isInNest(sh.x, sh.y, 290);

				let target: TankEntity | null = null;
				let bestScore = Infinity;

				if (withinLeash) {
					// Check sticky current target first if still valid and within leash
					if (sh.crasherTargetId) {
						const cur = this.tanks.find(
							(t) =>
								t.id === sh.crasherTargetId &&
								!t.dead &&
								t.spawnProtection <= 0 &&
								this.isInNest(t.x, t.y, 280) &&
								!this.isInAnyBase(t.x, t.y, 140),
						);
						if (cur) {
							const d = Math.hypot(cur.x - sh.x, cur.y - sh.y);
							if (d < aggroRange * 1.25) {
								target = cur;
								bestScore = d - 70; // sticky hysteresis prevents target ping-pong
							}
						}
					}

					this.tankGrid.query(sh.x, sh.y, aggroRange, (tIdx) => {
						const t = this.tanks[tIdx];
						if (!t || t.dead || t.spawnProtection > 0) return;
						if (this.isInAnyBase(t.x, t.y, 140)) return;
						const inAggroZone = this.isInNest(t.x, t.y, provoked ? 240 : 135);
						if (!inAggroZone) return;
						const d = Math.hypot(t.x - sh.x, t.y - sh.y);
						if (d < aggroRange && d < bestScore) {
							bestScore = d;
							target = t;
						}
					});
				}

				let desiredAng = sh.rot;
				if (target) {
					const t = target as TankEntity;
					sh.crasherTargetId = t.id;
					const dx = t.x - sh.x;
					const dy = t.y - sh.y;
					const dist = Math.hypot(dx, dy) || 1;
					// Subtle intercept lead so agile Crashers curve realistically into moving targets
					const leadT = clamp((dist / maxSpd) * 0.22, 0, 0.28);
					const tx = t.x + t.vx * leadT;
					const ty = t.y + t.vy * leadT;
					desiredAng = Math.atan2(ty - sh.y, tx - sh.x);
					sh.vx += Math.cos(desiredAng) * chaseAccel * dt;
					sh.vy += Math.sin(desiredAng) * chaseAccel * dt;
				} else {
					sh.crasherTargetId = 0;
					const mid = WORLD_SIZE * 0.5;
					const toMid = Math.atan2(mid - sh.y, mid - sh.x);
					sh.driftAngle += (Math.random() - 0.5) * 1.6 * dt;
					desiredAng = this.isInNest(sh.x, sh.y, -40) ? sh.driftAngle : toMid;
					const patrolAccel = this.isInNest(sh.x, sh.y) ? 210 : 480;
					sh.vx += Math.cos(desiredAng) * patrolAccel * dt;
					sh.vy += Math.sin(desiredAng) * patrolAccel * dt;
				}

				// Swarm separation between sibling Crashers so they fan out naturally instead of stacking
				this.shapeGrid.query(sh.x, sh.y, sh.radius * 3.2, (otherIdx) => {
					const o = this.shapes[otherIdx];
					if (!o || o.id === sh.id || o.dead || o.dying || o.kind !== "crasher") return;
					const sx = sh.x - o.x;
					const sy = sh.y - o.y;
					const sd = Math.hypot(sx, sy) || 1;
					const minSep = (sh.radius + o.radius) * 1.45;
					if (sd < minSep) {
						const push = ((minSep - sd) / minSep) * 460;
						sh.vx += (sx / sd) * push * dt;
						sh.vy += (sy / sd) * push * dt;
					}
				});

				// Never wander near team bases
				for (let teamId = 0 as TeamId; teamId < 4; teamId = (teamId + 1) as TeamId) {
					if (distanceOutsideTeamBase(teamId, sh.x, sh.y) < BASE_GUARD_MARGIN + 120) {
						const c = getTeamBaseCenter(teamId);
						const rx = sh.x - c.x;
						const ry = sh.y - c.y;
						const rd = Math.hypot(rx, ry) || 1;
						sh.vx += (rx / rd) * 600 * dt;
						sh.vy += (ry / rd) * 600 * dt;
					}
				}

				const cDrag = Math.exp(-3.2 * dt);
				sh.vx *= cDrag;
				sh.vy *= cDrag;
				const spdNow = Math.hypot(sh.vx, sh.vy);
				if (spdNow > maxSpd) {
					sh.vx = (sh.vx / spdNow) * maxSpd;
					sh.vy = (sh.vy / spdNow) * maxSpd;
				}
				const targetRot = spdNow > 25 ? Math.atan2(sh.vy, sh.vx) : desiredAng;
				sh.rot += angleDiff(sh.rot, targetRot) * Math.min(1, 10 * dt);
			} else {
				sh.driftAngle += (Math.random() - 0.5) * 0.5 * dt;
				const drift = sh.kind === "alphaPentagon" ? 6 : 18;
				sh.vx += Math.cos(sh.driftAngle) * drift * dt;
				sh.vy += Math.sin(sh.driftAngle) * drift * dt;
				const sDrag = Math.exp(-3.8 * dt);
				sh.vx *= sDrag;
				sh.vy *= sDrag;
			}

			sh.x = clamp(sh.x + sh.vx * dt, sh.radius + 16, WORLD_SIZE - sh.radius - 16);
			sh.y = clamp(sh.y + sh.vy * dt, sh.radius + 16, WORLD_SIZE - sh.radius - 16);
		}

		// ---- 3. Update Projectiles (Bullets, Controllable Drones, Base Protectors) ----
		for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
			const pr = this.projectiles[i];
			if (pr.dying) {
				pr.dieTimer -= dt;
				if (pr.dieTimer <= 0) {
					pr.dead = true;
					this.projectiles.splice(i, 1);
				}
				continue;
			}
			if (pr.dead) {
				this.projectiles.splice(i, 1);
				continue;
			}

			pr.hitFlash = Math.max(0, pr.hitFlash - dt * 7);

			if (pr.kind === "bullet") {
				pr.life -= dt;
				if (pr.life <= 0) {
					pr.dying = true;
					pr.dieTimer = 0.12;
					continue;
				}
				// Slight diep.io air friction near end of life
				const drag = Math.exp(-0.22 * dt);
				pr.vx *= drag;
				pr.vy *= drag;
				pr.x += pr.vx * dt;
				pr.y += pr.vy * dt;
				if (pr.x < -40 || pr.x > WORLD_SIZE + 40 || pr.y < -40 || pr.y > WORLD_SIZE + 40) {
					this.projectiles.splice(i, 1);
					continue;
				}
				// Classic diep.io safe-base protection: enemy bullets fizzle upon entering another team's base
				for (let teamId = 0 as TeamId; teamId < 4; teamId = (teamId + 1) as TeamId) {
					if (teamId === pr.team) continue;
					if (distanceOutsideTeamBase(teamId, pr.x, pr.y) === 0) {
						pr.dying = true;
						pr.dieTimer = 0.08;
						break;
					}
				}
			} else if (pr.kind === "drone") {
				const owner = this.tanks.find((t) => t.id === pr.ownerId && !t.dead);
				if (!owner) {
					this.projectiles.splice(i, 1);
					continue;
				}

				// Clean golden-angle idle orbit around owner
				const orbitAng = this.clock * 1.35 + pr.id * 2.39996;
				let tx = owner.x + Math.cos(orbitAng) * 84;
				let ty = owner.y + Math.sin(orbitAng) * 84;
				let manualRepel = false;

				if (!pr.autoDrone && isManualDroneClass(owner.classId)) {
					if (owner.repelling) {
						manualRepel = true;
						const dx = pr.x - owner.aimX;
						const dy = pr.y - owner.aimY;
						const d = Math.hypot(dx, dy) || 1;
						tx = pr.x + (dx / d) * 260;
						ty = pr.y + (dy / d) * 260;
					} else if (owner.firing) {
						tx = owner.aimX;
						ty = owner.aimY;
					} else {
						// Idle auto-defend nearest enemy or shape within 460px of owner
						const autoTarget = this.findNearestDroneTarget(owner, 460);
						if (autoTarget) {
							tx = autoTarget.x;
							ty = autoTarget.y;
						}
					}
				} else {
					// Hybrid auto guard drones seek nearby enemies/shapes
					const autoTarget = this.findNearestDroneTarget(owner, 480);
					if (autoTarget) {
						tx = autoTarget.x;
						ty = autoTarget.y;
					}
				}

				// Soft leash so repelled drones don't wander across the whole map
				const distOwner = Math.hypot(pr.x - owner.x, pr.y - owner.y);
				if (distOwner > 860 && !manualRepel) {
					tx = owner.x;
					ty = owner.y;
				}

				const dx = tx - pr.x;
				const dy = ty - pr.y;
				const dist = Math.hypot(dx, dy) || 1;
				const accel = pr.speed * 4.8;
				pr.vx += (dx / dist) * accel * dt;
				pr.vy += (dy / dist) * accel * dt;

				// Soft separation between sibling drones so swarms spread cleanly instead of stacking into 1 pixel
				this.projGrid.query(pr.x, pr.y, 44, (otherIdx) => {
					const o = this.projectiles[otherIdx];
					if (
						!o ||
						o.id === pr.id ||
						o.dead ||
						o.dying ||
						o.kind !== "drone" ||
						o.ownerId !== pr.ownerId
					) {
						return;
					}
					const sx = pr.x - o.x;
					const sy = pr.y - o.y;
					const sd = Math.hypot(sx, sy) || 1;
					const minSep = pr.radius * 2.15;
					if (sd < minSep) {
						const push = ((minSep - sd) / minSep) * 420;
						pr.vx += (sx / sd) * push * dt;
						pr.vy += (sy / sd) * push * dt;
					}
				});

				const spdNow = Math.hypot(pr.vx, pr.vy);
				if (spdNow > pr.speed) {
					pr.vx = (pr.vx / spdNow) * pr.speed;
					pr.vy = (pr.vy / spdNow) * pr.speed;
				}
				const dDrag = Math.exp(-2.4 * dt);
				pr.vx *= dDrag;
				pr.vy *= dDrag;
				pr.x = clamp(pr.x + pr.vx * dt, pr.radius, WORLD_SIZE - pr.radius);
				pr.y = clamp(pr.y + pr.vy * dt, pr.radius, WORLD_SIZE - pr.radius);
				pr.rot = Math.atan2(pr.vy, pr.vx);
			} else if (pr.kind === "protector") {
				// Rebalanced Diep.io Base Guardian Drones:
				// - Uniform box-margin guard zone (BASE_GUARD_MARGIN = 260px outside colored base).
				// - Intercepts BOTH enemy tanks AND enemy drones entering the defended zone.
				// - Smooth perimeter patrol + sibling separation so they fan out into a readable swarm.
				// - Passive HP regen when undamaged; capped speed (450 px/s) so edge grazes are reactable.
				if (pr.hp < pr.maxHp && pr.hitFlash <= 0) {
					pr.hp = Math.min(pr.maxHp, pr.hp + 38 * dt);
				}

				const baseC = getTeamBaseCenter(pr.team);
				const bounds = getTeamBaseBounds(pr.team);
				const triggerMargin = BASE_GUARD_MARGIN;
				const leashMargin = BASE_GUARD_MARGIN + 110;
				const prOutside = distanceOutsideTeamBase(pr.team, pr.x, pr.y);

				let targetX = baseC.x;
				let targetY = baseC.y;
				let hasTarget = false;
				let bestPriority = Infinity;

				if (prOutside <= leashMargin + 80) {
					// 1. Prioritize enemy tanks inside/near base (closest to THIS protector so swarm splits naturally!)
					for (const t of this.tanks) {
						if (t.dead || t.team === pr.team || t.spawnProtection > 0) continue;
						const outD = distanceOutsideTeamBase(pr.team, t.x, t.y);
						if (outD > triggerMargin) continue;
						const selfD = Math.hypot(t.x - pr.x, t.y - pr.y);
						// Tanks physically inside the colored safe zone get highest urgency
						const score = selfD + outD * 0.65 - (outD === 0 ? 500 : 0);
						if (score < bestPriority) {
							bestPriority = score;
							targetX = t.x + t.vx * 0.14;
							targetY = t.y + t.vy * 0.14;
							hasTarget = true;
						}
					}

					// 2. Also intercept enemy drones invading the base guard zone (prevents Overlord base-raiding!)
					if (!hasTarget) {
						for (const o of this.projectiles) {
							if (o.dead || o.dying || o.kind !== "drone" || o.team === pr.team) {
								continue;
							}
							const outD = distanceOutsideTeamBase(pr.team, o.x, o.y);
							if (outD > triggerMargin + 20) continue;
							const selfD = Math.hypot(o.x - pr.x, o.y - pr.y);
							if (selfD < bestPriority) {
								bestPriority = selfD;
								targetX = o.x;
								targetY = o.y;
								hasTarget = true;
							}
						}
					}
				}

				if (!hasTarget) {
					// Smooth animated patrol hovering inside the outer half of the team's colored base
					const phase = (pr.patrolPhase ?? 0) + this.clock * 0.55;
					const orbitR = BASE_SIZE * 0.34;
					targetX = clamp(baseC.x + Math.cos(phase) * orbitR, bounds.minX + 55, bounds.maxX - 55);
					targetY = clamp(baseC.y + Math.sin(phase) * orbitR, bounds.minY + 55, bounds.maxY - 55);
				}

				const dx = targetX - pr.x;
				const dy = targetY - pr.y;
				const dist = Math.hypot(dx, dy) || 1;
				const maxSpd = hasTarget ? pr.speed : 185;
				const accel = hasTarget ? pr.speed * 4.4 : 420;
				pr.vx += (dx / dist) * accel * dt;
				pr.vy += (dy / dist) * accel * dt;

				// Soft separation between sibling protectors so they form a crisp swarm instead of 1 stacked pixel
				this.projGrid.query(pr.x, pr.y, 64, (otherIdx) => {
					const o = this.projectiles[otherIdx];
					if (
						!o ||
						o.id === pr.id ||
						o.dead ||
						o.dying ||
						o.kind !== "protector" ||
						o.team !== pr.team
					) {
						return;
					}
					const sx = pr.x - o.x;
					const sy = pr.y - o.y;
					const sd = Math.hypot(sx, sy) || 1;
					const minSep = pr.radius * 2.7;
					if (sd < minSep) {
						const push = ((minSep - sd) / minSep) * 520;
						pr.vx += (sx / sd) * push * dt;
						pr.vy += (sy / sd) * push * dt;
					}
				});

				const pDrag = Math.exp(-3.4 * dt);
				pr.vx *= pDrag;
				pr.vy *= pDrag;
				const spdNow = Math.hypot(pr.vx, pr.vy);
				if (spdNow > maxSpd) {
					pr.vx = (pr.vx / spdNow) * maxSpd;
					pr.vy = (pr.vy / spdNow) * maxSpd;
				}
				pr.x = clamp(pr.x + pr.vx * dt, 20, WORLD_SIZE - 20);
				pr.y = clamp(pr.y + pr.vy * dt, 20, WORLD_SIZE - 20);
				if (spdNow > 15) {
					pr.rot += angleDiff(pr.rot, Math.atan2(pr.vy, pr.vx)) * Math.min(1, 12 * dt);
				}
			}
		}

		// ---- 4. Rebuild Spatial Grids for Crisp Collision Resolution ----
		this.rebuildSpatialGrids();
		this.resolveCollisions(dt);

		// ---- 5. Maintain Ecosystem Population ----
		this.spawnTick += dt;
		if (this.spawnTick >= 0.45) {
			this.spawnTick = 0;
			let fieldCount = 0;
			let nestCount = 0;
			let alphaCount = 0;
			let crasherCount = 0;
			for (const sh of this.shapes) {
				if (sh.dead || sh.dying) continue;
				if (sh.kind === "crasher") crasherCount += 1;
				else if (sh.kind === "alphaPentagon") alphaCount += 1;
				else if (sh.inNest) nestCount += 1;
				else fieldCount += 1;
			}
			for (let k = 0; k < Math.min(4, TARGET_FIELD_SHAPES - fieldCount); k += 1) {
				this.spawnFieldShape();
			}
			for (let k = 0; k < Math.min(2, TARGET_NEST_SHAPES - nestCount); k += 1) {
				this.spawnNestShape(false);
			}
			if (alphaCount < TARGET_ALPHA_PENTAGONS) this.spawnNestShape(true);
			if (crasherCount < TARGET_CRASHERS) this.spawnCrasher();

			// Replenish any destroyed Base Protectors smoothly
			const protCounts = [0, 0, 0, 0];
			for (const pr of this.projectiles) {
				if (!pr.dead && !pr.dying && pr.kind === "protector") {
					protCounts[pr.team] += 1;
				}
			}
			for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
				if (protCounts[t] < PROTECTORS_PER_BASE) {
					this.spawnBaseProtector(t, Math.random() * TAU);
				}
			}
		}

		// ---- 6. Update Particles ----
		for (let i = this.particles.length - 1; i >= 0; i -= 1) {
			const pt = this.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			const drag = Math.exp(-5 * dt);
			pt.vx *= drag;
			pt.vy *= drag;
			pt.life -= dt;
			if (pt.life <= 0) this.particles.splice(i, 1);
		}

		// ---- 7. Smooth Diep.io Camera Tracking & FoV Zoom ----
		if (this.phase === "title") {
			// Gentle scenic orbit over the central Pentagon Nest while on title card!
			const mid = WORLD_SIZE * 0.5;
			const targetX = mid + Math.cos(this.clock * 0.14) * 340;
			const targetY = mid + Math.sin(this.clock * 0.11) * 260;
			const camLerp = 1 - Math.exp(-3.5 * dt);
			this.camX += (targetX - this.camX) * camLerp;
			this.camY += (targetY - this.camY) * camLerp;
			this.camZoom += (0.86 - this.camZoom) * (1 - Math.exp(-3 * dt));
		} else {
			const camTargetX = player.x;
			const camTargetY = player.y;
			const targetFov = TANK_CLASSES[player.classId].fovMul;
			const targetZoom = 1 / targetFov;
			const camLerp = 1 - Math.exp(-8.5 * dt);
			this.camX += (camTargetX - this.camX) * camLerp;
			this.camY += (camTargetY - this.camY) * camLerp;
			this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-5 * dt));
		}
	}

	private findNearestDroneTarget(
		owner: TankEntity,
		range: number,
	): { x: number; y: number } | null {
		// 1. Defend owner immediately from close Crashers!
		let bestCrasher: ShapeEntity | null = null;
		let bestCrasherD = Math.min(290, range * 0.65);
		this.shapeGrid.query(owner.x, owner.y, bestCrasherD, (idx) => {
			const s = this.shapes[idx];
			if (!s || s.dead || s.dying || s.kind !== "crasher") return;
			const d = Math.hypot(s.x - owner.x, s.y - owner.y);
			if (d < bestCrasherD) {
				bestCrasherD = d;
				bestCrasher = s;
			}
		});
		if (bestCrasher) return bestCrasher;

		// 2. Attack nearby enemy tanks outside enemy base safe zones (with slight intercept lead)
		let bestTank: TankEntity | null = null;
		let bestTankD = range;
		this.tankGrid.query(owner.x, owner.y, range, (idx) => {
			const t = this.tanks[idx];
			if (!t || t.dead || t.team === owner.team || t.spawnProtection > 0) return;
			if (isInsideEnemyBaseDanger(owner.team, t.x, t.y, 40)) return;
			const d = Math.hypot(t.x - owner.x, t.y - owner.y);
			if (d < bestTankD) {
				bestTankD = d;
				bestTank = t;
			}
		});
		if (bestTank) {
			const t = bestTank as TankEntity;
			return { x: t.x + t.vx * 0.14, y: t.y + t.vy * 0.14 };
		}

		// 3. Farm safe nearby shapes (Necro prioritizes Squares; skip full-HP Alpha Pentagons so auto-drones don't suicide)
		let bestShape: ShapeEntity | null = null;
		let bestShapeScore = -Infinity;
		const isNecro = Boolean(TANK_CLASSES[owner.classId].infectSquares);
		const shapeRange = range * 0.85;
		this.shapeGrid.query(owner.x, owner.y, shapeRange, (idx) => {
			const s = this.shapes[idx];
			if (!s || s.dead || s.dying) return;
			if (isInsideEnemyBaseDanger(owner.team, s.x, s.y, 40)) return;
			if (s.kind === "alphaPentagon" && s.hp > s.maxHp * 0.3) return;
			const d = Math.hypot(s.x - owner.x, s.y - owner.y);
			if (d > shapeRange) return;
			const score = (isNecro && s.kind === "square" ? 420 : s.kind === "pentagon" ? 120 : 60) - d;
			if (score > bestShapeScore) {
				bestShapeScore = score;
				bestShape = s;
			}
		});
		return bestShape;
	}

	private resolveCollisions(dt: number): void {
		const tankById = new Map<number, TankEntity>();
		for (const t of this.tanks) tankById.set(t.id, t);

		// A. Shape vs Shape soft separation (keeps polygons spaced cleanly!)
		for (let i = 0; i < this.shapes.length; i += 1) {
			const a = this.shapes[i];
			if (a.dead || a.dying) continue;
			this.shapeGrid.query(a.x, a.y, a.radius + 95, (j) => {
				if (j <= i) return;
				const b = this.shapes[j];
				if (!b || b.dead || b.dying) return;
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const minD = a.radius + b.radius + 4;
				const d2 = dx * dx + dy * dy;
				if (d2 > 0.001 && d2 < minD * minD) {
					const d = Math.sqrt(d2);
					const overlap = (minD - d) * 0.5;
					const nx = dx / d;
					const ny = dy / d;
					const massA = a.kind === "alphaPentagon" ? 0.1 : 1;
					const massB = b.kind === "alphaPentagon" ? 0.1 : 1;
					a.x -= nx * overlap * massA;
					a.y -= ny * overlap * massA;
					b.x += nx * overlap * massB;
					b.y += ny * overlap * massB;
				}
			});
		}

		// B. Tank vs Tank collisions (friendly soft bounce + enemy Body Damage ramming!)
		for (let i = 0; i < this.tanks.length; i += 1) {
			const a = this.tanks[i];
			if (a.dead) continue;
			this.tankGrid.query(a.x, a.y, a.radius + 45, (j) => {
				if (j <= i) return;
				const b = this.tanks[j];
				if (!b || b.dead) return;
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const minD = a.radius + b.radius;
				const d2 = dx * dx + dy * dy;
				if (d2 >= minD * minD) return;

				const d = Math.sqrt(d2) || 1;
				const nx = dx / d;
				const ny = dy / d;
				const overlap = (minD - d) * 0.52;
				a.x -= nx * overlap;
				a.y -= ny * overlap;
				b.x += nx * overlap;
				b.y += ny * overlap;

				const knock = a.team === b.team ? 110 : 220;
				a.vx -= nx * knock;
				a.vy -= ny * knock;
				b.vx += nx * knock;
				b.vy += ny * knock;

				if (a.team !== b.team) {
					const dmgA = bodyDamageForTank(a) * dt * 11;
					const dmgB = bodyDamageForTank(b) * dt * 11;
					this.damageTank(b, dmgA, a, a.name);
					this.damageTank(a, dmgB, b, b.name);
				}
			});
		}

		// C. Tank vs Shape collisions (authentic body damage trade + bounce!)
		for (const tank of this.tanks) {
			if (tank.dead) continue;
			const tankBodyDmg = bodyDamageForTank(tank);
			this.shapeGrid.query(tank.x, tank.y, tank.radius + 95, (sIdx) => {
				const sh = this.shapes[sIdx];
				if (!sh || sh.dead || sh.dying) return;
				const dx = tank.x - sh.x;
				const dy = tank.y - sh.y;
				const minD = tank.radius + sh.radius;
				const d2 = dx * dx + dy * dy;
				if (d2 >= minD * minD) return;

				const d = Math.sqrt(d2) || 1;
				const nx = dx / d;
				const ny = dy / d;
				const overlap = minD - d;
				const shapeMove = sh.kind === "alphaPentagon" ? 0.12 : 0.6;
				tank.x += nx * overlap * (1 - shapeMove);
				tank.y += ny * overlap * (1 - shapeMove);
				sh.x -= nx * overlap * shapeMove;
				sh.y -= ny * overlap * shapeMove;

				tank.vx += nx * 135;
				tank.vy += ny * 135;
				sh.vx -= nx * (sh.kind === "alphaPentagon" ? 28 : 140);
				sh.vy -= ny * (sh.kind === "alphaPentagon" ? 28 : 140);

				// Mutual body damage (rammers shred shapes cleanly!)
				const shHit = tankBodyDmg * dt * 14;
				const tkHit = sh.bodyDmg * dt * 10;
				sh.hp -= shHit;
				sh.hitFlash = 1;
				sh.lastDamagedAt = this.clock;
				if (sh.hp <= 0) {
					this.killShape(sh, tank);
				}
				const shapeName =
					sh.kind === "alphaPentagon"
						? "Alpha Pentagon"
						: sh.kind === "pentagon"
							? "Pentagon"
							: sh.kind === "triangle"
								? "Triangle"
								: sh.kind === "crasher"
									? "Crasher"
									: "Square";
				this.damageTank(tank, tkHit, null, shapeName);
			});
		}

		// D. Projectiles (Bullets, Drones, Protectors) vs Tanks, Shapes, & Enemy Projectiles
		for (let i = 0; i < this.projectiles.length; i += 1) {
			const pr = this.projectiles[i];
			if (pr.dead || pr.dying) continue;
			const owner = pr.ownerId ? (tankById.get(pr.ownerId) ?? null) : null;

			// D1. Projectile vs Enemy Tanks
			this.tankGrid.query(pr.x, pr.y, pr.radius + 42, (tIdx) => {
				if (pr.dead || pr.dying) return false;
				const tank = this.tanks[tIdx];
				if (!tank || tank.dead || tank.team === pr.team || tank.spawnProtection > 0) {
					return;
				}
				const dx = tank.x - pr.x;
				const dy = tank.y - pr.y;
				const minD = tank.radius + pr.radius;
				if (dx * dx + dy * dy >= minD * minD) return;

				const d = Math.hypot(dx, dy) || 1;
				const nx = dx / d;
				const ny = dy / d;

				if (pr.kind === "protector") {
					// Push intruder firmly OUTWARD away from base center (not inward!)
					const baseC = getTeamBaseCenter(pr.team);
					const outX = tank.x - baseC.x;
					const outY = tank.y - baseC.y;
					const outD = Math.hypot(outX, outY) || 1;
					const inSafeZone = distanceOutsideTeamBase(pr.team, tank.x, tank.y) === 0;
					const push = inSafeZone ? 340 : 210;
					tank.vx += (outX / outD) * push * dt * 14;
					tank.vy += (outY / outD) * push * dt * 14;
					pr.vx -= nx * 140;
					pr.vy -= ny * 140;

					// Decisive but reactable DPS (stronger if deep inside colored base box)
					const dpsScale = inSafeZone ? 12.5 : 8.5;
					this.damageTank(
						tank,
						pr.damage * dt * dpsScale,
						null,
						`${TEAMS[pr.team].name} Base Protector`,
					);
					pr.hp -= bodyDamageForTank(tank) * dt * 5;
					pr.hitFlash = 1;
					if (pr.hp <= 0) {
						pr.dying = true;
						pr.dieTimer = 0.12;
					}
					return;
				}

				// Authentic diep.io penetration trade (frame-rate independent!):
				// Bullet deals damage proportional to penetration spent against the tank's body damage,
				// only piercing through if lethal; drones grind continuously over dt using the same invariant.
				const tankBody = bodyDamageForTank(tank);
				if (pr.kind === "drone") {
					const hpDrain = Math.min(pr.hp, tankBody * 10 * dt);
					const dmgToTank = pr.damage * (hpDrain / tankBody);
					const kb = 130 * Math.min(1, dt * 14);
					tank.vx += nx * kb;
					tank.vy += ny * kb;
					pr.vx -= nx * 160 * Math.min(1, dt * 14);
					pr.vy -= ny * 160 * Math.min(1, dt * 14);
					this.damageTank(tank, dmgToTank, owner, owner?.name ?? "Enemy Tank");
					pr.hp -= hpDrain;
				} else {
					const hpNeededToKill = (tank.hp / Math.max(0.01, pr.damage)) * tankBody;
					const hpSpent = Math.min(pr.hp, hpNeededToKill);
					const dmgToTank =
						pr.hp >= hpNeededToKill ? tank.hp + 0.1 : pr.damage * (hpSpent / tankBody);
					const kb = clamp(pr.radius * 7.5, 45, 250);
					tank.vx += nx * kb;
					tank.vy += ny * kb;
					this.damageTank(tank, dmgToTank, owner, owner?.name ?? "Enemy Tank");
					pr.hp -= hpSpent;
				}
				pr.hitFlash = 1;
				if (pr.hp <= 0.05) {
					pr.dying = true;
					pr.dieTimer = 0.1;
				}
			});
			if (pr.dead || pr.dying) continue;

			// D2. Projectile vs Shapes (Protectors ignore neutral polygons)
			if (pr.kind !== "protector") {
				this.shapeGrid.query(pr.x, pr.y, pr.radius + 95, (sIdx) => {
					if (pr.dead || pr.dying) return false;
					const sh = this.shapes[sIdx];
					if (!sh || sh.dead || sh.dying) return;
					const dx = sh.x - pr.x;
					const dy = sh.y - pr.y;
					const minD = sh.radius + pr.radius;
					if (dx * dx + dy * dy >= minD * minD) return;

					const d = Math.hypot(dx, dy) || 1;
					const nx = dx / d;
					const ny = dy / d;

					if (pr.kind === "drone") {
						const hpDrain = Math.min(pr.hp, sh.bodyDmg * 10 * dt);
						const dmgToShape = pr.damage * (hpDrain / sh.bodyDmg);
						const kb = (sh.kind === "alphaPentagon" ? 12 : 90) * Math.min(1, dt * 14);
						sh.vx += nx * kb;
						sh.vy += ny * kb;
						pr.vx -= nx * 110 * Math.min(1, dt * 14);
						pr.vy -= ny * 110 * Math.min(1, dt * 14);
						sh.hp -= dmgToShape;
						pr.hp -= hpDrain;
					} else {
						const hpNeededToKill = (sh.hp / Math.max(0.01, pr.damage)) * sh.bodyDmg;
						const hpSpent = Math.min(pr.hp, hpNeededToKill);
						const dmgToShape =
							pr.hp >= hpNeededToKill ? sh.hp + 0.1 : pr.damage * (hpSpent / sh.bodyDmg);
						const kb = sh.kind === "alphaPentagon" ? 12 : 90;
						sh.vx += nx * kb;
						sh.vy += ny * kb;
						sh.hp -= dmgToShape;
						pr.hp -= hpSpent;
					}
					sh.hitFlash = 1;
					sh.lastDamagedAt = this.clock;
					if (sh.kind === "crasher") {
						sh.provokedUntil = this.clock + 4.5;
					}
					pr.hitFlash = 1;

					if (sh.hp <= 0.01) {
						this.killShape(sh, owner);
					}
					if (pr.hp <= 0.05) {
						pr.dying = true;
						pr.dieTimer = 0.1;
					}
				});
			}
			if (pr.dead || pr.dying) continue;

			// D3. Projectile vs Enemy Projectiles (Authentic diep.io bullet clashing + Protector interception!)
			this.projGrid.query(pr.x, pr.y, pr.radius + 32, (j) => {
				if (j <= i || pr.dead || pr.dying) return;
				const o = this.projectiles[j];
				if (!o || o.dead || o.dying || o.team === pr.team) {
					return;
				}
				const dx = o.x - pr.x;
				const dy = o.y - pr.y;
				const minD = pr.radius + o.radius;
				if (dx * dx + dy * dy >= minD * minD) return;

				if (pr.kind === "protector" || o.kind === "protector") {
					const prot = pr.kind === "protector" ? pr : o;
					const enemyProj = pr.kind === "protector" ? o : pr;
					if (enemyProj.kind === "protector") return;
					// Base Protectors shred enemy bullets & drones invading base space!
					if (enemyProj.kind === "drone") {
						enemyProj.hp -= prot.damage * dt * 18;
						prot.hp -= enemyProj.damage * dt * 5;
					} else {
						enemyProj.hp = 0;
						prot.hp -= enemyProj.damage * 0.45;
					}
					enemyProj.hitFlash = 1;
					prot.hitFlash = 1;
					if (enemyProj.hp <= 0.05) {
						enemyProj.dying = true;
						enemyProj.dieTimer = 0.09;
					}
					if (prot.hp <= 0.05) {
						prot.dying = true;
						prot.dieTimer = 0.12;
					}
					return;
				}

				if (pr.kind === "drone" && o.kind === "drone") {
					const mult = dt * 10;
					o.hp -= pr.damage * mult;
					pr.hp -= o.damage * mult;
				} else {
					// Frame-rate-independent clash: weaker projectile pops, stronger retains exact leftover HP
					const tA = pr.hp / Math.max(0.01, o.damage);
					const tB = o.hp / Math.max(0.01, pr.damage);
					const t = Math.min(tA, tB);
					pr.hp -= o.damage * t;
					o.hp -= pr.damage * t;
				}
				o.hitFlash = 1;
				pr.hitFlash = 1;

				if (o.hp <= 0.05) {
					o.dying = true;
					o.dieTimer = 0.09;
				}
				if (pr.hp <= 0.05) {
					pr.dying = true;
					pr.dieTimer = 0.09;
				}
			});
		}
	}

	getLeaderboard(): LeaderboardRow[] {
		const alive = this.tanks.filter((t) => !t.dead);
		alive.sort((a, b) => b.score - a.score);
		return alive.slice(0, 8).map((t) => ({
			id: t.id,
			name: t.name,
			team: t.team,
			score: t.score,
			classId: t.classId,
			isPlayer: t.isPlayer,
		}));
	}

	getHudSnapshot(): HudSnapshot {
		const p = this.getPlayer();
		const def = TANK_CLASSES[p.classId];
		const curBase = XP_TABLE[p.level - 1] ?? 0;
		const nextBase = p.level < LEVEL_CAP ? XP_TABLE[p.level] : curBase + 1;
		return {
			phase: this.phase,
			playerName: p.name,
			playerTeam: p.team,
			classId: p.classId,
			className: def.name,
			level: p.level,
			xpInLevel: p.level >= LEVEL_CAP ? 1 : Math.max(0, p.xp - curBase),
			xpForNext: p.level >= LEVEL_CAP ? 1 : Math.max(1, nextBase - curBase),
			score: p.score,
			kills: p.kills,
			hp: Math.ceil(p.hp),
			maxHp: Math.ceil(p.maxHp),
			statPoints: p.statPoints,
			stats: { ...p.stats },
			meleeOnly: Boolean(def.meleeOnly),
			upgrades: p.dead ? [] : getAvailableUpgrades(p.classId, p.level),
			leaderboard: this.getLeaderboard(),
			fps: Math.round(this.fpsSmoothed),
			autoFire: this.autoFire,
			autoSpin: this.autoSpin,
			banner: this.banner,
			death: this.lastDeath,
		};
	}
}
