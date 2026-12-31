import { TANK_CLASSES, getAvailableUpgrades, isManualDroneClass } from "./classes";
import { type SpatialHash } from "./spatial";
import {
	BASE_GUARD_RADIUS,
	BASE_SIZE,
	type BotArchetype,
	type BotBrain,
	NEST_HALF,
	type ShapeEntity,
	type StatKey,
	TAU,
	type TankClassId,
	type TankEntity,
	type TeamId,
	WORLD_SIZE,
	angleDiff,
	clamp,
} from "./types";

const BOT_NAMES = [
	"Vortex",
	"Kestrel",
	"Cobalt",
	"Nova",
	"Riptide",
	"Strider",
	"Pyro",
	"Zephyr",
	"Bastian",
	"Cinder",
	"Orion",
	"Valkyrie",
	"Helix",
	"Apex",
	"Talon",
	"Warden",
	"Mirage",
	"Sable",
	"Drift",
	"Mantis",
	"Pulse",
	"Vector",
	"Atlas",
	"Echo",
	"Quasar",
	"Prism",
	"Fang",
	"Lancer",
];

const ARCHETYPE_PATHS: Record<BotArchetype, ReadonlyArray<readonly TankClassId[]>> = {
	sniper: [
		["sniper", "assassin", "ranger"],
		["machineGun", "destroyer", "annihilator"],
		["machineGun", "destroyer", "hybrid"],
	],
	spammer: [
		["twin", "tripleShot", "triplet"],
		["twin", "tripleShot", "pentaShot"],
		["twin", "quadTank", "octoTank"],
		["machineGun", "gunner", "streamliner"],
	],
	flanker: [
		["flankGuard", "triangle", "fighter"],
		["flankGuard", "triangle", "booster"],
		["twin", "twinFlank", "tripleTwin"],
	],
	drone: [
		["sniper", "overseer", "overlord"],
		["sniper", "overseer", "necromancer"],
	],
	rammer: [
		["smasher", "spike"],
		["flankGuard", "triangle", "booster"],
	],
};

// Target stat caps (sum <= 33) for each archetype so bots build realistic diep.io tanks
const ARCHETYPE_BUILDS: Record<BotArchetype, Record<StatKey, number>> = {
	sniper: {
		regen: 1,
		maxHp: 2,
		bodyDmg: 0,
		bulletSpd: 7,
		bulletPen: 7,
		bulletDmg: 7,
		reload: 5,
		moveSpd: 4,
	},
	spammer: {
		regen: 1,
		maxHp: 2,
		bodyDmg: 0,
		bulletSpd: 5,
		bulletPen: 7,
		bulletDmg: 7,
		reload: 7,
		moveSpd: 4,
	},
	flanker: {
		regen: 2,
		maxHp: 3,
		bodyDmg: 1,
		bulletSpd: 5,
		bulletPen: 6,
		bulletDmg: 6,
		reload: 5,
		moveSpd: 5,
	},
	drone: {
		regen: 1,
		maxHp: 3,
		bodyDmg: 0,
		bulletSpd: 7,
		bulletPen: 7,
		bulletDmg: 7,
		reload: 2,
		moveSpd: 6,
	},
	rammer: {
		regen: 7,
		maxHp: 10,
		bodyDmg: 10,
		bulletSpd: 0,
		bulletPen: 0,
		bulletDmg: 0,
		reload: 0,
		moveSpd: 6,
	},
};

const STAT_PRIORITY: Record<BotArchetype, readonly StatKey[]> = {
	sniper: ["bulletPen", "bulletDmg", "bulletSpd", "reload", "moveSpd", "maxHp", "regen"],
	spammer: ["bulletPen", "bulletDmg", "reload", "bulletSpd", "moveSpd", "maxHp", "regen"],
	flanker: ["bulletDmg", "bulletPen", "reload", "moveSpd", "bulletSpd", "maxHp", "regen", "bodyDmg"],
	drone: ["bulletSpd", "bulletPen", "bulletDmg", "moveSpd", "maxHp", "reload", "regen"],
	rammer: ["moveSpd", "bodyDmg", "maxHp", "regen"],
};

let nameCursor = 0;

export function nextBotName(): string {
	const name = BOT_NAMES[nameCursor % BOT_NAMES.length];
	nameCursor += 1;
	return name;
}

export function getTeamBaseCenter(team: TeamId): { x: number; y: number } {
	const half = BASE_SIZE * 0.5;
	if (team === 0) return { x: half, y: half }; // Top-Left (Blue)
	if (team === 1) return { x: WORLD_SIZE - half, y: WORLD_SIZE - half }; // Bottom-Right (Red)
	if (team === 2) return { x: WORLD_SIZE - half, y: half }; // Top-Right (Purple)
	return { x: half, y: WORLD_SIZE - half }; // Bottom-Left (Green)
}

export function isInsideEnemyBaseDanger(
	team: TeamId,
	x: number,
	y: number,
	extraMargin = 220,
): boolean {
	const limit = BASE_GUARD_RADIUS + extraMargin;
	const limitSq = limit * limit;
	for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
		if (t === team) continue;
		const c = getTeamBaseCenter(t);
		const dx = x - c.x;
		const dy = y - c.y;
		if (dx * dx + dy * dy < limitSq) return true;
	}
	return false;
}

export function createBotBrain(seedIndex: number): BotBrain {
	const pool: readonly BotArchetype[] = [
		"spammer",
		"sniper",
		"flanker",
		"drone",
		"rammer",
	];
	const archetype = pool[seedIndex % pool.length];
	const paths = ARCHETYPE_PATHS[archetype];
	const preferredPath = paths[Math.floor(Math.random() * paths.length)];
	const center = WORLD_SIZE * 0.5;
	return {
		archetype,
		preferredPath,
		targetTankId: 0,
		targetShapeId: 0,
		state: "farm",
		strafeDir: Math.random() < 0.5 ? 1 : -1,
		strafeTimer: 1.5 + Math.random() * 2.0,
		roamX: center + (Math.random() - 0.5) * 1800,
		roamY: center + (Math.random() - 0.5) * 1800,
		roamTimer: 4 + Math.random() * 4,
		aimAngle: Math.random() * TAU,
		thinkTimer: Math.random() * 0.12,
		aimLeadError: (Math.random() - 0.5) * 0.14,
		aggression: 0.72 + Math.random() * 0.45,
	};
}

export function spendBotStatsAndUpgrades(
	bot: TankEntity,
	applyUpgrade: (tank: TankEntity, nextClass: TankClassId) => void,
	spendStat: (tank: TankEntity, key: StatKey) => boolean,
): void {
	const brain = bot.bot;
	if (!brain) return;

	// 1. Check class upgrades along preferred path
	const choices = getAvailableUpgrades(bot.classId, bot.level);
	if (choices.length > 0) {
		// If bot plans to go Smasher (Basic -> Lv 30 Smasher), wait until Lv 30!
		const wantsSmasher =
			brain.preferredPath[0] === "smasher" &&
			bot.classId === "basic" &&
			bot.level < 30;
		if (!wantsSmasher) {
			const preferred = choices.find((c) => brain.preferredPath.includes(c));
			const pick =
				preferred ?? choices[Math.floor(Math.random() * choices.length)];
			applyUpgrade(bot, pick);
		}
	}

	// 2. Spend stat points according to archetype build
	if (bot.statPoints <= 0) return;
	const def = TANK_CLASSES[bot.classId];
	const targetBuild = ARCHETYPE_BUILDS[brain.archetype];
	const order = STAT_PRIORITY[brain.archetype];
	const capPerStat = def.meleeOnly ? 10 : 7;

	let guard = 0;
	while (bot.statPoints > 0 && guard < 16) {
		guard += 1;
		let spent = false;
		// First fill stats that are still below their target ratio for current level
		const progress = clamp(bot.level / 38, 0.2, 1);
		for (const key of order) {
			if (def.meleeOnly && !["regen", "maxHp", "bodyDmg", "moveSpd"].includes(key)) {
				continue;
			}
			const goal = Math.min(capPerStat, Math.ceil(targetBuild[key] * progress));
			if (bot.stats[key] < goal && spendStat(bot, key)) {
				spent = true;
				break;
			}
		}
		if (!spent) {
			// Fallback: spend on any remaining desired stat under targetBuild
			for (const key of order) {
				if (def.meleeOnly && !["regen", "maxHp", "bodyDmg", "moveSpd"].includes(key)) {
					continue;
				}
				const goal = Math.min(capPerStat, targetBuild[key]);
				if (bot.stats[key] < goal && spendStat(bot, key)) {
					spent = true;
					break;
				}
			}
		}
		if (!spent) break;
	}
}

export type BotControlOutput = {
	moveX: number;
	moveY: number;
	aimAngle: number;
	aimX: number;
	aimY: number;
	firing: boolean;
	repelling: boolean;
};

function desiredCombatRange(bot: TankEntity): number {
	const cls = bot.classId;
	if (cls === "smasher" || cls === "spike") return 0;
	if (cls === "ranger") return 560;
	if (cls === "assassin" || cls === "sniper") return 460;
	if (cls === "overlord" || cls === "overseer" || cls === "necromancer") return 370;
	if (cls === "booster" || cls === "triangle") {
		return bot.bot?.archetype === "rammer" ? 0 : 210;
	}
	if (cls === "destroyer" || cls === "annihilator" || cls === "hybrid") return 290;
	if (cls === "pentaShot" || cls === "triplet" || cls === "streamliner") return 310;
	return 260;
}

function pickSafeRoamPoint(team: TeamId, level: number): { x: number; y: number } {
	const mid = WORLD_SIZE * 0.5;
	// Higher-level bots gravitate toward the lucrative central Pentagon Nest; lower-level farm mid-ring safely
	const preferNest = level >= 16 && Math.random() < 0.55;
	for (let attempt = 0; attempt < 10; attempt += 1) {
		const rx = preferNest
			? mid + (Math.random() - 0.5) * NEST_HALF * 2.1
			: 480 + Math.random() * (WORLD_SIZE - 960);
		const ry = preferNest
			? mid + (Math.random() - 0.5) * NEST_HALF * 2.1
			: 480 + Math.random() * (WORLD_SIZE - 960);
		if (!isInsideEnemyBaseDanger(team, rx, ry, 280)) {
			return { x: rx, y: ry };
		}
	}
	const home = getTeamBaseCenter(team);
	return {
		x: home.x + (mid - home.x) * 0.45,
		y: home.y + (mid - home.y) * 0.45,
	};
}

/**
 * Human-like, fair, and survival-smart Diep.io Bot controller.
 * - Strictly avoids enemy team bases (never suicides into base protectors).
 * - Smoothly steers around polygons (never accidentally dies face-tanking shapes).
 * - Retreats intelligently toward own base when low HP.
 * - Zero superhuman bullet-dodging raycasts: strafes rhythmically like a real player so duels feel fair & rewarding!
 */
export function updateBotAI(
	bot: TankEntity,
	dt: number,
	tanks: readonly TankEntity[],
	shapes: readonly ShapeEntity[],
	shapeGrid: SpatialHash,
	tankGrid: SpatialHash,
	bulletSpeedEstimate: number,
): BotControlOutput {
	const brain = bot.bot!;
	const def = TANK_CLASSES[bot.classId];
	const hpRatio = bot.hp / Math.max(1, bot.maxHp);
	const isRammer =
		Boolean(def.meleeOnly) ||
		(brain.archetype === "rammer" &&
			(bot.classId === "booster" || bot.classId === "triangle"));
	const isDrone = isManualDroneClass(bot.classId);

	brain.strafeTimer -= dt;
	if (brain.strafeTimer <= 0) {
		brain.strafeDir = -brain.strafeDir;
		brain.strafeTimer = 1.6 + Math.random() * 2.2;
		brain.aimLeadError = (Math.random() - 0.5) * 0.14;
	}

	brain.roamTimer -= dt;
	if (
		brain.roamTimer <= 0 ||
		Math.hypot(brain.roamX - bot.x, brain.roamY - bot.y) < 180
	) {
		const next = pickSafeRoamPoint(bot.team, bot.level);
		brain.roamX = next.x;
		brain.roamY = next.y;
		brain.roamTimer = 4.5 + Math.random() * 4.5;
	}

	// ---- 1. Local Target Perception via O(1) Spatial Hash ----
	const sightRadius = 640 * def.fovMul;
	let bestEnemy: TankEntity | null = null;
	let bestEnemyScore = -Infinity;

	tankGrid.query(bot.x, bot.y, sightRadius, (idx) => {
		const other = tanks[idx];
		if (!other || other.dead || other.id === bot.id || other.team === bot.team) {
			return;
		}
		if (other.spawnProtection > 0) return;
		// NEVER chase targets sitting inside an enemy team's safe base!
		if (isInsideEnemyBaseDanger(bot.team, other.x, other.y, 160)) return;

		const d = Math.hypot(other.x - bot.x, other.y - bot.y);
		if (d > sightRadius) return;

		const otherHpRatio = other.hp / Math.max(1, other.maxHp);
		const levelGap = other.level - bot.level;
		// Prefer closer, wounded, or comparable-level enemies; be slightly wary of much higher-level apex tanks
		let score = (sightRadius - d) * 1.15 + (1 - otherHpRatio) * 320;
		if (levelGap > 12 && otherHpRatio > 0.65) score -= 240;
		if (other.id === brain.targetTankId) score += 95; // sticky focus avoids jitter

		if (score > bestEnemyScore) {
			bestEnemyScore = score;
			bestEnemy = other;
		}
	});

	// Query nearby shapes for farming AND immediate Crasher self-defense!
	let bestShape: ShapeEntity | null = null;
	let bestShapeScore = -Infinity;
	let nearestCrasher: ShapeEntity | null = null;
	let nearestCrasherDist = 290;

	shapeGrid.query(bot.x, bot.y, 520, (idx) => {
		const sh = shapes[idx];
		if (!sh || sh.dead || sh.dying) return;
		if (isInsideEnemyBaseDanger(bot.team, sh.x, sh.y, 200)) return;

		const d = Math.hypot(sh.x - bot.x, sh.y - bot.y);
		if (sh.kind === "crasher" && d < nearestCrasherDist) {
			nearestCrasherDist = d;
			nearestCrasher = sh;
		}

		// Necromancers strongly prioritize Yellow Squares to rebuild their drone army!
		if (bot.classId === "necromancer" && sh.kind === "square" && d < 500) {
			const score = 700 - d;
			if (score > bestShapeScore) {
				bestShapeScore = score;
				bestShape = sh;
			}
			return;
		}

		// Low-level bots avoid wasting 30 seconds shooting Alpha Pentagons alone
		if (sh.kind === "alphaPentagon" && bot.level < 18) return;

		const valueWeight =
			sh.shiny
				? 650
				: sh.kind === "alphaPentagon"
					? 420
					: sh.kind === "pentagon"
						? 240
						: sh.kind === "triangle"
							? 125
							: sh.kind === "square"
								? 85
								: 60;

		const score = valueWeight - d * 0.65 + (sh.id === brain.targetShapeId ? 55 : 0);
		if (score > bestShapeScore) {
			bestShapeScore = score;
			bestShape = sh;
		}
	});

	// ---- 2. High-Level Mode Selection ----
	const retreatThreshold = isRammer ? 0.36 : 0.32;
	if (hpRatio < retreatThreshold) {
		brain.state = "retreat";
	} else if (brain.state === "retreat" && hpRatio < 0.62) {
		brain.state = "retreat";
	} else if (bestEnemy && (hpRatio > 0.42 || brain.aggression > 1.0)) {
		brain.state = "fight";
		brain.targetTankId = (bestEnemy as TankEntity).id;
	} else if (bestShape) {
		brain.state = "farm";
		brain.targetShapeId = (bestShape as ShapeEntity).id;
	} else {
		brain.state = "roam";
	}

	// ---- 3. Steering Vector (Natural Movement + Strict Safety!) ----
	let moveX = 0;
	let moveY = 0;
	let desiredAimAngle = brain.aimAngle;
	let aimX = bot.x + Math.cos(brain.aimAngle) * 260;
	let aimY = bot.y + Math.sin(brain.aimAngle) * 260;
	let firing = false;
	const repelling = false;

	const home = getTeamBaseCenter(bot.team);
	const combatRange = desiredCombatRange(bot);

	if (brain.state === "retreat") {
		const hx = home.x - bot.x;
		const hy = home.y - bot.y;
		const hd = Math.hypot(hx, hy) || 1;
		moveX += (hx / hd) * 1.35;
		moveY += (hy / hd) * 1.35;

		// Defensively shoot chasing enemies or Crashers while backing away!
		const threat = (nearestCrasher ?? bestEnemy) as TankEntity | ShapeEntity | null;
		if (threat) {
			const tx = threat.x - bot.x;
			const ty = threat.y - bot.y;
			desiredAimAngle = Math.atan2(ty, tx);
			aimX = threat.x;
			aimY = threat.y;
			firing = !def.meleeOnly;
		} else {
			// Recoil boost away if Thruster/Destroyer!
			desiredAimAngle = Math.atan2(-hy, -hx);
			firing =
				bot.classId === "booster" ||
				bot.classId === "triangle" ||
				bot.classId === "fighter";
		}
	} else if (brain.state === "fight" && bestEnemy) {
		const enemy = bestEnemy as TankEntity;
		const dx = enemy.x - bot.x;
		const dy = enemy.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;

		// Natural human-like lead prediction (imperfect, never robotic)
		const leadTime = clamp(dist / Math.max(240, bulletSpeedEstimate), 0, 0.75);
		const leadX = enemy.x + enemy.vx * leadTime * 0.72;
		const leadY = enemy.y + enemy.vy * leadTime * 0.72;
		desiredAimAngle = Math.atan2(leadY - bot.y, leadX - bot.x) + brain.aimLeadError;
		aimX = leadX;
		aimY = leadY;
		firing = !def.meleeOnly;

		if (isRammer) {
			// Direct energetic pursuit (slightly curved)
			moveX += ux * 1.25 - uy * brain.strafeDir * 0.2;
			moveY += uy * 1.25 + ux * brain.strafeDir * 0.2;
			// Thruster rammers face target and hold fire for forward thrust
			if (bot.classId === "booster" || bot.classId === "triangle") {
				desiredAimAngle = Math.atan2(dy, dx);
				firing = true;
			}
		} else {
			// Maintain class combat distance + rhythmic human strafing!
			const rangeError = dist - combatRange;
			const radial = clamp(rangeError / 140, -1, 1);
			moveX += ux * radial * 0.85 - uy * brain.strafeDir * 0.72;
			moveY += uy * radial * 0.85 + ux * brain.strafeDir * 0.72;
		}
	} else if (nearestCrasher) {
		// Shoot pestering Crashers before they deal chip damage
		const cr = nearestCrasher as ShapeEntity;
		const dx = cr.x - bot.x;
		const dy = cr.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		desiredAimAngle = Math.atan2(dy, dx);
		aimX = cr.x;
		aimY = cr.y;
		firing = !def.meleeOnly;
		if (!isRammer && dist < 160) {
			moveX -= (dx / dist) * 0.85;
			moveY -= (dy / dist) * 0.85;
		}
	} else if (brain.state === "farm" && bestShape) {
		const sh = bestShape as ShapeEntity;
		const dx = sh.x - bot.x;
		const dy = sh.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;

		desiredAimAngle = Math.atan2(dy, dx);
		aimX = sh.x;
		aimY = sh.y;

		if (
			isRammer ||
			(bot.classId === "necromancer" && sh.kind === "square" && hpRatio > 0.55)
		) {
			// Rammers cleanly ram squares/triangles; avoid face-tanking huge Alpha Pentagons when under 70% HP
			if (sh.kind === "alphaPentagon" && hpRatio < 0.75) {
				moveX -= ux * 0.6;
				moveY -= uy * 0.6;
			} else {
				moveX += ux * 1.1;
				moveY += uy * 1.1;
				firing = bot.classId === "booster" || bot.classId === "triangle";
			}
		} else {
			// Ranged bots hold safe standoff distance and shoot the polygon cleanly!
			const farmDist = clamp(sh.radius + 175, 195, 310);
			const radial = clamp((dist - farmDist) / 110, -0.95, 1.0);
			moveX += ux * radial + -uy * brain.strafeDir * 0.35;
			moveY += uy * radial + ux * brain.strafeDir * 0.35;
			firing = dist < 490;
		}
	} else {
		// Roam safely across arena
		const dx = brain.roamX - bot.x;
		const dy = brain.roamY - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		moveX += dx / dist;
		moveY += dy / dist;
		desiredAimAngle = Math.atan2(dy, dx);
		firing = false;
	}

	// ---- 4. CRITICAL SURVIVAL STEERING: Polygon Obstacle Avoidance ----
	// Stops bots from ever brainlessly driving into Pentagons/Alpha Pentagons and dying!
	const avoidRange = bot.radius + 115;
	shapeGrid.query(bot.x, bot.y, avoidRange, (idx) => {
		const sh = shapes[idx];
		if (!sh || sh.dead || sh.dying) return;
		// Allow intentional ramming of chosen farm shape for rammers / necromancers infecting squares
		if (
			(isRammer || (bot.classId === "necromancer" && sh.kind === "square")) &&
			brain.state === "farm" &&
			sh.id === brain.targetShapeId &&
			sh.kind !== "alphaPentagon"
		) {
			return;
		}
		const dx = bot.x - sh.x;
		const dy = bot.y - sh.y;
		const dist = Math.hypot(dx, dy) || 1;
		const safeGap = bot.radius + sh.radius + (sh.kind === "alphaPentagon" ? 78 : 42);
		if (dist < safeGap) {
			const push = ((safeGap - dist) / safeGap) * (sh.kind === "alphaPentagon" ? 3.2 : 2.1);
			moveX += (dx / dist) * push;
			moveY += (dy / dist) * push;
		}
	});

	// ---- 5. CRITICAL SURVIVAL STEERING: Hard Enemy Base Exclusion ----
	// Bots will NEVER wander or get pulled into enemy team bases & guardian drones!
	for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
		if (t === bot.team) continue;
		const c = getTeamBaseCenter(t);
		const dx = bot.x - c.x;
		const dy = bot.y - c.y;
		const dist = Math.hypot(dx, dy) || 1;
		const repelR = BASE_GUARD_RADIUS + 260;
		if (dist < repelR) {
			const urgency = ((repelR - dist) / repelR) * 5.2;
			moveX += (dx / dist) * urgency;
			moveY += (dy / dist) * urgency;
		}
	}

	// ---- 6. Friendly Tank Spacing (prevents bots clumping into a single pile) ----
	tankGrid.query(bot.x, bot.y, 125, (idx) => {
		const other = tanks[idx];
		if (!other || other.dead || other.id === bot.id || other.team !== bot.team) {
			return;
		}
		const dx = bot.x - other.x;
		const dy = bot.y - other.y;
		const dist = Math.hypot(dx, dy) || 1;
		const sep = bot.radius + other.radius + 46;
		if (dist < sep) {
			const push = ((sep - dist) / sep) * 1.15;
			moveX += (dx / dist) * push;
			moveY += (dy / dist) * push;
		}
	});

	// ---- 7. Arena Wall Cushion ----
	const wallMargin = 220;
	if (bot.x < wallMargin) moveX += ((wallMargin - bot.x) / wallMargin) * 2.5;
	else if (bot.x > WORLD_SIZE - wallMargin)
		moveX -= ((bot.x - (WORLD_SIZE - wallMargin)) / wallMargin) * 2.5;
	if (bot.y < wallMargin) moveY += ((wallMargin - bot.y) / wallMargin) * 2.5;
	else if (bot.y > WORLD_SIZE - wallMargin)
		moveY -= ((bot.y - (WORLD_SIZE - wallMargin)) / wallMargin) * 2.5;

	// Normalize steering vector
	const mag = Math.hypot(moveX, moveY);
	if (mag > 1) {
		moveX /= mag;
		moveY /= mag;
	}

	// Smooth human-like barrel rotation (not robotic instant snap!)
	const turnRate = isDrone ? 7.5 : 6.4;
	const deltaAng = angleDiff(brain.aimAngle, desiredAimAngle);
	const maxStep = turnRate * dt;
	brain.aimAngle += clamp(deltaAng, -maxStep, maxStep);

	return {
		moveX,
		moveY,
		aimAngle: brain.aimAngle,
		aimX,
		aimY,
		firing,
		repelling,
	};
}
