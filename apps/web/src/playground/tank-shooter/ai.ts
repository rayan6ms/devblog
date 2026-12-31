import { TANK_CLASSES, getAvailableUpgrades, isManualDroneClass } from "./classes";
import { type SpatialHash } from "./spatial";
import {
	BASE_GUARD_MARGIN,
	BASE_SIZE,
	type BotArchetype,
	type BotBrain,
	type BotPersona,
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
	distanceOutsideTeamBase,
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
		reload: 3,
		moveSpd: 5,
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
	extraMargin = 140,
): boolean {
	const limit = BASE_GUARD_MARGIN + extraMargin;
	for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
		if (t === team) continue;
		if (distanceOutsideTeamBase(t, x, y) < limit) return true;
	}
	return false;
}

function isThrusterClass(cls: TankClassId): boolean {
	return cls === "triangle" || cls === "booster" || cls === "fighter";
}

function isHeavyRecoilCannon(cls: TankClassId): boolean {
	return cls === "destroyer" || cls === "annihilator" || cls === "hybrid";
}

function isSlowAimedCannon(cls: TankClassId): boolean {
	return (
		cls === "sniper" ||
		cls === "assassin" ||
		cls === "ranger" ||
		cls === "destroyer" ||
		cls === "annihilator" ||
		cls === "hybrid"
	);
}

function isOmniSpinClass(cls: TankClassId): boolean {
	return cls === "octoTank" || cls === "quadTank" || cls === "tripleTwin";
}

function rollPersona(): {
	persona: BotPersona;
	aimSkill: number;
	aggression: number;
	retreatHp: number;
	reactionDelay: number;
} {
	const roll = Math.random();
	if (roll < 0.26) {
		// Cautious farmer: loves shapes, avoids bad fights, retreats early
		return {
			persona: "farmer",
			aimSkill: 0.42 + Math.random() * 0.22,
			aggression: 0.52 + Math.random() * 0.22,
			retreatHp: 0.4 + Math.random() * 0.08,
			reactionDelay: 0.26 + Math.random() * 0.14,
		};
	}
	if (roll < 0.66) {
		// Average human player: balanced farm & skirmish, natural aim drift
		return {
			persona: "casual",
			aimSkill: 0.52 + Math.random() * 0.22,
			aggression: 0.78 + Math.random() * 0.24,
			retreatHp: 0.3 + Math.random() * 0.08,
			reactionDelay: 0.21 + Math.random() * 0.12,
		};
	}
	if (roll < 0.9) {
		// Bold skirmisher: hunts nearby/wounded tanks, commits harder (and can overextend!)
		return {
			persona: "hunter",
			aimSkill: 0.64 + Math.random() * 0.2,
			aggression: 1.05 + Math.random() * 0.25,
			retreatHp: 0.22 + Math.random() * 0.07,
			reactionDelay: 0.18 + Math.random() * 0.1,
		};
	}
	// Experienced lobby contender: strong fundamentals, still human (no bullet-matrix dodging)
	return {
		persona: "veteran",
		aimSkill: 0.76 + Math.random() * 0.16,
		aggression: 0.92 + Math.random() * 0.2,
		retreatHp: 0.34 + Math.random() * 0.06,
		reactionDelay: 0.15 + Math.random() * 0.08,
	};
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
	const profile = rollPersona();
	const initAngle = Math.random() * TAU;

	return {
		archetype,
		persona: profile.persona,
		preferredPath,
		targetTankId: 0,
		targetShapeId: 0,
		state: "farm",
		strafeDir: Math.random() < 0.5 ? 1 : -1,
		strafeTimer: 1.4 + Math.random() * 2.1,
		roamX: center + (Math.random() - 0.5) * 1800,
		roamY: center + (Math.random() - 0.5) * 1800,
		roamTimer: 4 + Math.random() * 4,
		aimAngle: initAngle,
		thinkTimer: Math.random() * profile.reactionDelay,
		aimLeadError: 0,
		aimNoiseTarget: (Math.random() - 0.5) * 0.22,
		aimNoiseTimer: 0.45 + Math.random() * 0.65,
		aimSkill: profile.aimSkill,
		aggression: profile.aggression,
		retreatHp: profile.retreatHp,
		reactionDelay: profile.reactionDelay,
		alertUntil: 0,
		alertX: center,
		alertY: center,
		lastNoticedDmgAt: -99,
		trackedVx: 0,
		trackedVy: 0,
		spinAngle: initAngle,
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
		// If bot plans to go Smasher (Basic -> Lv 30 Smasher), wait until Lv 30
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
		const progress = clamp(bot.level / 38, 0.2, 1);
		for (const key of order) {
			if (
				def.meleeOnly &&
				!["regen", "maxHp", "bodyDmg", "moveSpd"].includes(key)
			) {
				continue;
			}
			const goal = Math.min(capPerStat, Math.ceil(targetBuild[key] * progress));
			if (bot.stats[key] < goal && spendStat(bot, key)) {
				spent = true;
				break;
			}
		}
		if (!spent) {
			for (const key of order) {
				if (
					def.meleeOnly &&
					!["regen", "maxHp", "bodyDmg", "moveSpd"].includes(key)
				) {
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
	if (bot.bot?.archetype === "rammer") return 0;
	if (cls === "ranger") return 560;
	if (cls === "assassin" || cls === "sniper") return 460;
	if (cls === "overlord" || cls === "overseer" || cls === "necromancer") return 390;
	if (cls === "fighter") return 235;
	if (cls === "booster" || cls === "triangle") return 240;
	if (cls === "destroyer" || cls === "annihilator" || cls === "hybrid") return 300;
	if (cls === "pentaShot" || cls === "triplet" || cls === "streamliner") return 315;
	if (cls === "octoTank" || cls === "quadTank" || cls === "tripleTwin") return 260;
	return 270;
}

function pickSafeRoamPoint(
	team: TeamId,
	level: number,
	persona: BotPersona,
): { x: number; y: number } {
	const mid = WORLD_SIZE * 0.5;
	const nestChance =
		level < 14
			? 0.1
			: persona === "hunter"
				? 0.72
				: persona === "farmer"
					? 0.42
					: 0.58;
	const preferNest = Math.random() < nestChance;
	for (let attempt = 0; attempt < 12; attempt += 1) {
		const rx = preferNest
			? mid + (Math.random() - 0.5) * NEST_HALF * 2.0
			: 480 + Math.random() * (WORLD_SIZE - 960);
		const ry = preferNest
			? mid + (Math.random() - 0.5) * NEST_HALF * 2.0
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
 * Checks if another polygon directly blocks the line of fire from `bot` to `target`.
 * If so, returns the closer blocking shape so bots clear obstructions cleanly instead
 * of firing endlessly into an Alpha Pentagon blocking a Square behind it.
 */
function findBlockingShape(
	bot: TankEntity,
	target: ShapeEntity,
	shapes: readonly ShapeEntity[],
	shapeGrid: SpatialHash,
): ShapeEntity | null {
	const dx = target.x - bot.x;
	const dy = target.y - bot.y;
	const targetDist = Math.hypot(dx, dy);
	if (targetDist < 60) return null;
	const ux = dx / targetDist;
	const uy = dy / targetDist;

	let blocker: ShapeEntity | null = null;
	let blockerDist = targetDist - target.radius - 8;

	const midX = bot.x + dx * 0.5;
	const midY = bot.y + dy * 0.5;
	shapeGrid.query(midX, midY, targetDist * 0.5 + 100, (idx) => {
		const sh = shapes[idx];
		if (!sh || sh.dead || sh.dying || sh.id === target.id) return;
		const sx = sh.x - bot.x;
		const sy = sh.y - bot.y;
		const proj = sx * ux + sy * uy;
		if (proj <= bot.radius || proj >= blockerDist) return;
		const perpSq = sx * sx + sy * sy - proj * proj;
		const hitR = sh.radius + 10;
		if (perpSq < hitR * hitR) {
			blockerDist = proj;
			blocker = sh;
		}
	});
	return blocker;
}

/**
 * Human-like, fair, and survival-smart Diep.io Bot controller.
 * - Understands core game mechanics: efficient farming, class-specific recoil/thrusters/drones/ramming,
 *   safe base healing, and predictive tangential polygon avoidance (won't suicide into shapes).
 * - Feels genuinely human in PvP: natural reaction latency, persona variety, organic aim drift,
 *   and ZERO superhuman bullet-matrix dodging so players can outplay and kill bots naturally.
 */
export function updateBotAI(
	bot: TankEntity,
	dt: number,
	clock: number,
	ownedDroneCount: number,
	tanks: readonly TankEntity[],
	shapes: readonly ShapeEntity[],
	shapeGrid: SpatialHash,
	tankGrid: SpatialHash,
	bulletSpeedEstimate: number,
): BotControlOutput {
	const brain = bot.bot!;
	const def = TANK_CLASSES[bot.classId];
	const hpRatio = bot.hp / Math.max(1, bot.maxHp);
	const isRammer = Boolean(def.meleeOnly) || brain.archetype === "rammer";
	const isDrone = isManualDroneClass(bot.classId);
	const isThruster = isThrusterClass(bot.classId);
	const isHeavyRecoil = isHeavyRecoilCannon(bot.classId);
	const isOmni = isOmniSpinClass(bot.classId);

	// ---- 1. Human Cadence Timers (Strafe Rhythm, Aim Sway, Roam Waypoints) ----
	brain.strafeTimer -= dt;
	if (brain.strafeTimer <= 0) {
		brain.strafeDir = -brain.strafeDir;
		brain.strafeTimer = 1.4 + Math.random() * 2.1;
	}

	// Smoothly drifting aim noise (feels like human mouse tracking, not jitter or aimbot)
	brain.aimNoiseTimer -= dt;
	if (brain.aimNoiseTimer <= 0) {
		const maxSpread = 0.09 + (1 - brain.aimSkill) * 0.28; // ~5 deg (veteran) to ~17 deg (casual)
		brain.aimNoiseTarget = (Math.random() * 2 - 1) * maxSpread;
		brain.aimNoiseTimer = 0.4 + Math.random() * 0.65;
	}
	brain.aimLeadError += (brain.aimNoiseTarget - brain.aimLeadError) * Math.min(1, 3.4 * dt);

	brain.roamTimer -= dt;
	if (
		brain.roamTimer <= 0 ||
		Math.hypot(brain.roamX - bot.x, brain.roamY - bot.y) < 180
	) {
		const next = pickSafeRoamPoint(bot.team, bot.level, brain.persona);
		brain.roamX = next.x;
		brain.roamY = next.y;
		brain.roamTimer = 4.5 + Math.random() * 4.5;
	}

	// Notice incoming damage after a short human reaction delay
	if (
		bot.lastDamagedAt > brain.lastNoticedDmgAt &&
		clock - bot.lastDamagedAt >= brain.reactionDelay * 0.65 &&
		clock - bot.lastDamagedAt < 2.2
	) {
		brain.lastNoticedDmgAt = bot.lastDamagedAt;
		if (bot.lastDamagedById !== 0) {
			const attacker = tanks.find((t) => t.id === bot.lastDamagedById && !t.dead);
			if (attacker && attacker.team !== bot.team) {
				brain.alertUntil = clock + 2.4;
				brain.alertX = attacker.x;
				brain.alertY = attacker.y;
				// Immediately bump thinkTimer so bot reacts to getting ambushed
				brain.thinkTimer = Math.min(brain.thinkTimer, 0.05);
			}
		}
	}

	// ---- 2. Tactical Decision Tick (Human Reaction Cadence) ----
	const sightRadius = 640 * def.fovMul;
	brain.thinkTimer -= dt;

	// Resolve currently tracked targets first
	let bestEnemy: TankEntity | null =
		brain.targetTankId !== 0
			? (tanks.find(
					(t) =>
						t.id === brain.targetTankId &&
						!t.dead &&
						t.team !== bot.team &&
						t.spawnProtection <= 0,
				) ?? null)
			: null;
	if (
		bestEnemy &&
		(Math.hypot(bestEnemy.x - bot.x, bestEnemy.y - bot.y) > sightRadius * 1.18 ||
			isInsideEnemyBaseDanger(bot.team, bestEnemy.x, bestEnemy.y, 150))
	) {
		bestEnemy = null;
		brain.targetTankId = 0;
	}

	let bestShape: ShapeEntity | null =
		brain.targetShapeId !== 0
			? (shapes.find((s) => s.id === brain.targetShapeId && !s.dead && !s.dying) ??
				null)
			: null;
	if (
		bestShape &&
		(Math.hypot(bestShape.x - bot.x, bestShape.y - bot.y) > 580 ||
			isInsideEnemyBaseDanger(bot.team, bestShape.x, bestShape.y, 180))
	) {
		bestShape = null;
		brain.targetShapeId = 0;
	}

	// Immediate crasher perception (every frame for safety, cheap spatial query)
	let nearestCrasher: ShapeEntity | null = null;
	let nearestCrasherDist = 290;
	shapeGrid.query(bot.x, bot.y, nearestCrasherDist, (idx) => {
		const sh = shapes[idx];
		if (!sh || sh.dead || sh.dying || sh.kind !== "crasher") return;
		const d = Math.hypot(sh.x - bot.x, sh.y - bot.y);
		if (d < nearestCrasherDist) {
			nearestCrasherDist = d;
			nearestCrasher = sh;
		}
	});

	if (brain.thinkTimer <= 0 || (!bestEnemy && !bestShape)) {
		brain.thinkTimer = brain.reactionDelay * (0.85 + Math.random() * 0.35);

		// A. Evaluate enemy tanks within FoV (plus recent attacker awareness)
		let candidateEnemy: TankEntity | null = null;
		let candidateEnemyScore = -Infinity;
		const engageRadius =
			brain.persona === "farmer"
				? sightRadius * 0.78
				: brain.persona === "hunter"
					? sightRadius * 1.05
					: sightRadius * 0.92;

		tankGrid.query(bot.x, bot.y, sightRadius, (idx) => {
			const other = tanks[idx];
			if (!other || other.dead || other.id === bot.id || other.team === bot.team) {
				return;
			}
			if (other.spawnProtection > 0) return;
			if (isInsideEnemyBaseDanger(bot.team, other.x, other.y, 160)) return;

			const d = Math.hypot(other.x - bot.x, other.y - bot.y);
			const isRecentAttacker =
				other.id === bot.lastDamagedById && clock - bot.lastDamagedAt < 3.5;
			if (d > engageRadius && !isRecentAttacker) return;

			const otherHpRatio = other.hp / Math.max(1, other.maxHp);
			const levelGap = other.level - bot.level;

			// Early-game rammer (Lv 1-14 Basic) prefers farming up before dueling high-level gunners
			if (isRammer && bot.level < 12 && other.level > bot.level + 6 && !isRecentAttacker) {
				return;
			}

			let score = (sightRadius - d) * 1.1 + (1 - otherHpRatio) * 340;
			if (isRecentAttacker) score += 260;
			if (levelGap > 12 && otherHpRatio > 0.65) score -= 280;
			if (levelGap < -8) score += 70 * brain.aggression;
			if (other.id === brain.targetTankId) score += 110; // sticky human focus

			if (score > candidateEnemyScore) {
				candidateEnemyScore = score;
				candidateEnemy = other;
			}
		});
		bestEnemy = candidateEnemy;
		brain.targetTankId = bestEnemy ? (bestEnemy as TankEntity).id : 0;
		if (bestEnemy) {
			const e = bestEnemy as TankEntity;
			// Snapshot target velocity at human reaction cadence so sudden player jukes genuinely throw off bot lead!
			brain.trackedVx = e.vx;
			brain.trackedVy = e.vy;
		} else {
			brain.trackedVx = 0;
			brain.trackedVy = 0;
		}

		// B. Evaluate farm shapes with kill-time efficiency & wounded-shape finish priority
		let candidateShape: ShapeEntity | null = null;
		let candidateShapeScore = -Infinity;
		const necroNeedsDrones = bot.classId === "necromancer" && ownedDroneCount < 16;

		shapeGrid.query(bot.x, bot.y, 540, (idx) => {
			const sh = shapes[idx];
			if (!sh || sh.dead || sh.dying) return;
			if (isInsideEnemyBaseDanger(bot.team, sh.x, sh.y, 200)) return;

			const d = Math.hypot(sh.x - bot.x, sh.y - bot.y);
			if (d > 540) return;

			// Necromancers actively seek Yellow Squares to build their drone army
			if (necroNeedsDrones && sh.kind === "square") {
				const score = 780 - d * 0.75 + (sh.id === brain.targetShapeId ? 65 : 0);
				if (score > candidateShapeScore) {
					candidateShapeScore = score;
					candidateShape = sh;
				}
				return;
			}

			const hpFrac = sh.hp / Math.max(1, sh.maxHp);

			// Low-level bots skip full-HP Alpha Pentagons (way too slow to kill solo)
			if (sh.kind === "alphaPentagon" && bot.level < 18 && hpFrac > 0.45) {
				return;
			}
			// Rammers avoid full-HP Alpha Pentagons completely (suicide to ram!)
			if (isRammer && sh.kind === "alphaPentagon" && hpFrac > 0.2) {
				return;
			}
			// Very low-level non-rammers avoid full-HP Pentagons unless already weakened
			if (!isRammer && bot.level < 7 && sh.kind === "pentagon" && hpFrac > 0.65) {
				return;
			}

			let valueWeight = 85;
			if (sh.shiny) {
				valueWeight = 760;
			} else if (sh.kind === "alphaPentagon") {
				valueWeight = bot.level >= 26 ? 480 : 340;
			} else if (sh.kind === "pentagon") {
				valueWeight = isRammer
					? bot.level >= 20
						? 210
						: 90
					: bot.level >= 10
						? 265
						: 145;
			} else if (sh.kind === "triangle") {
				valueWeight = 145;
			} else if (sh.kind === "square") {
				valueWeight = isRammer ? 155 : 95;
			} else if (sh.kind === "crasher") {
				valueWeight = 90;
			}

			// Big bonus to finish off already-damaged Pentagons/Alphas (natural human opportunism!)
			const finishBonus =
				sh.kind === "alphaPentagon"
					? (1 - hpFrac) * 520
					: sh.kind === "pentagon"
						? (1 - hpFrac) * 230
						: (1 - hpFrac) * 55;

			const score =
				valueWeight +
				finishBonus -
				d * 0.68 +
				(sh.id === brain.targetShapeId ? 70 : 0);
			if (score > candidateShapeScore) {
				candidateShapeScore = score;
				candidateShape = sh;
			}
		});

		bestShape = candidateShape;
		brain.targetShapeId = bestShape ? (bestShape as ShapeEntity).id : 0;

		// C. High-Level Mode Selection with Hysteresis
		const home = getTeamBaseCenter(bot.team);
		const inOwnBase = Math.hypot(home.x - bot.x, home.y - bot.y) < BASE_SIZE * 0.56;
		const retreatExitHp = inOwnBase ? 0.76 : 0.6;
		const hasActiveThreat =
			Boolean(bestEnemy) ||
			clock - bot.lastDamagedAt < 4.5 ||
			Boolean(nearestCrasher);

		if (
			hpRatio < 0.22 ||
			(hpRatio < brain.retreatHp && hasActiveThreat)
		) {
			brain.state = "retreat";
		} else if (
			brain.state === "retreat" &&
			hpRatio < retreatExitHp &&
			(hasActiveThreat || inOwnBase)
		) {
			brain.state = "retreat";
		} else if (
			bestEnemy &&
			(hpRatio > brain.retreatHp + 0.1 ||
				(bestEnemy as TankEntity).id === bot.lastDamagedById)
		) {
			const e = bestEnemy as TankEntity;
			const eDist = Math.hypot(e.x - bot.x, e.y - bot.y);
			const wantFight =
				eDist < 420 ||
				e.id === bot.lastDamagedById ||
				brain.persona !== "farmer" ||
				e.hp / Math.max(1, e.maxHp) < 0.55;
			if (wantFight) {
				brain.state = "fight";
			} else if (bestShape) {
				brain.state = "farm";
			} else {
				brain.state = "roam";
			}
		} else if (bestShape) {
			brain.state = "farm";
		} else {
			brain.state = "roam";
		}
	}

	// Safety override: never ignore dropping below critical HP between think ticks
	if (hpRatio < 0.22 || (hpRatio < brain.retreatHp * 0.85 && Boolean(bestEnemy))) {
		brain.state = "retreat";
	}

	// ---- 3. Steering, Aiming & Class-Specific Mechanics ----
	let moveX = 0;
	let moveY = 0;
	let desiredAimAngle = brain.aimAngle;
	let aimX = bot.x + Math.cos(brain.aimAngle) * 260;
	let aimY = bot.y + Math.sin(brain.aimAngle) * 260;
	let firing = false;
	const repelling = false;

	const home = getTeamBaseCenter(bot.team);
	const combatRange = desiredCombatRange(bot);
	const wantForwardBoostMove = isThruster && !isRammer;

	if (brain.state === "retreat") {
		const hx = home.x - bot.x;
		const hy = home.y - bot.y;
		const hd = Math.hypot(hx, hy) || 1;
		const safelyInBase = hd < BASE_SIZE * 0.44;

		if (safelyInBase) {
			// Gently drift inside own base while regenerating instead of jamming into corner
			const orbitAng = clock * 0.9 + bot.id;
			moveX += Math.cos(orbitAng) * 0.25;
			moveY += Math.sin(orbitAng) * 0.25;
		} else {
			moveX += (hx / hd) * 1.35;
			moveY += (hy / hd) * 1.35;
		}

		const closeThreat = (nearestCrasher ?? bestEnemy) as TankEntity | ShapeEntity | null;
		const closeThreatDist = closeThreat
			? Math.hypot(closeThreat.x - bot.x, closeThreat.y - bot.y)
			: Infinity;

		if (isDrone) {
			// Pull drones back around self for protection while retreating
			if (closeThreat && closeThreatDist < 240) {
				desiredAimAngle = Math.atan2(closeThreat.y - bot.y, closeThreat.x - bot.x);
				aimX = bot.x + (closeThreat.x - bot.x) * 0.45;
				aimY = bot.y + (closeThreat.y - bot.y) * 0.45;
				firing = true;
			} else {
				firing = false;
			}
		} else if (isThruster && !safelyInBase) {
			// Thruster classes (Tri-Angle/Booster/Fighter) thrust FORWARD along aimAngle!
			// Aim TOWARD home base to rocket away from danger!
			desiredAimAngle = Math.atan2(hy, hx);
			firing = true;
		} else if (isHeavyRecoil && !safelyInBase && closeThreatDist > 260) {
			// Destroyer/Annihilator/Hybrid recoil BACKWARDS — aim away from home to boost home!
			desiredAimAngle = Math.atan2(-hy, -hx);
			firing = true;
		} else if (closeThreat && !def.meleeOnly) {
			// Defensively shoot chasing enemies/crashers while backing away
			desiredAimAngle =
				Math.atan2(closeThreat.y - bot.y, closeThreat.x - bot.x) +
				brain.aimLeadError * 0.7;
			aimX = closeThreat.x;
			aimY = closeThreat.y;
			firing = true;
		} else if (
			!def.meleeOnly &&
			!safelyInBase &&
			(bot.classId === "basic" || bot.classId === "machineGun" || bot.classId === "pentaShot")
		) {
			// Mild backward recoil boost when fleeing safely
			desiredAimAngle = Math.atan2(-hy, -hx);
			firing = true;
		}
	} else if (brain.state === "fight" && bestEnemy) {
		const enemy = bestEnemy as TankEntity;
		const dx = enemy.x - bot.x;
		const dy = enemy.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;

		// If a Crasher is literally chewing on us during a fight, swat it briefly
		if (nearestCrasher && nearestCrasherDist < 125 && !isRammer && !isDrone) {
			const cr = nearestCrasher as ShapeEntity;
			desiredAimAngle = Math.atan2(cr.y - bot.y, cr.x - bot.x);
			aimX = cr.x;
			aimY = cr.y;
			firing = !def.meleeOnly;
		} else {
			// Natural human-like lead prediction using reaction-delayed target velocity
			// (sudden human strafe reversals genuinely juke bot shots!)
			const leadScale = 0.3 + brain.aimSkill * 0.42;
			const leadTime = clamp(dist / Math.max(240, bulletSpeedEstimate), 0, 0.68);
			const leadX = enemy.x + brain.trackedVx * leadTime * leadScale;
			const leadY = enemy.y + brain.trackedVy * leadTime * leadScale;
			desiredAimAngle =
				Math.atan2(leadY - bot.y, leadX - bot.x) + brain.aimLeadError;
			aimX = leadX;
			aimY = leadY;

			if (def.meleeOnly) {
				firing = false;
			} else if (isSlowAimedCannon(bot.classId)) {
				// Trigger discipline: wait until sniper/destroyer barrel is mostly aligned
				firing = Math.abs(angleDiff(brain.aimAngle, desiredAimAngle)) < 0.25;
			} else if (isOmni) {
				// 360-degree classes spin smoothly while firing
				brain.spinAngle = (brain.spinAngle + 1.55 * dt) % TAU;
				desiredAimAngle = brain.spinAngle;
				firing = true;
			} else {
				firing = true;
			}
		}

		if (isRammer) {
			// Energetic pursuit with gentle human curve
			moveX += ux * 1.25 - uy * brain.strafeDir * 0.2;
			moveY += uy * 1.25 + ux * brain.strafeDir * 0.2;
			if (isThruster) {
				desiredAimAngle = Math.atan2(dy, dx);
				firing = true;
			} else if (!def.meleeOnly && dist > 180) {
				// Basic/Flank rammer uses backward recoil to close distance faster!
				desiredAimAngle = Math.atan2(-dy, -dx);
				firing = true;
			} else {
				firing = false;
			}
		} else if (bot.classId === "fighter") {
			// Fighter orbits at mid-close range so front + side cannons pressure target
			const radial = clamp((dist - combatRange) / 130, -0.9, 0.9);
			moveX += ux * radial * 0.75 - uy * brain.strafeDir * 0.95;
			moveY += uy * radial * 0.75 + ux * brain.strafeDir * 0.95;
		} else {
			// Maintain class combat distance + rhythmic human strafing (NO bullet-raycast dodging!)
			const rangeError = dist - combatRange;
			const radial = clamp(rangeError / 140, -1, 1);
			// Backpedal harder if an enemy rammer charges into personal space
			const enemyDef = TANK_CLASSES[enemy.classId];
			const panicBack =
				(enemyDef.meleeOnly || dist < 130) && dist < 210 ? -0.65 : 0;
			moveX += ux * clamp(radial * 0.85 + panicBack, -1.2, 1) - uy * brain.strafeDir * 0.7;
			moveY += uy * clamp(radial * 0.85 + panicBack, -1.2, 1) + ux * brain.strafeDir * 0.7;
		}
	} else if (nearestCrasher && nearestCrasherDist < 240) {
		// Swat pestering Crashers before they deal chip damage
		const cr = nearestCrasher as ShapeEntity;
		const dx = cr.x - bot.x;
		const dy = cr.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		desiredAimAngle = Math.atan2(dy, dx);
		aimX = cr.x;
		aimY = cr.y;
		firing = !def.meleeOnly;
		if (!isRammer && dist < 185) {
			moveX -= (dx / dist) * 0.95;
			moveY -= (dy / dist) * 0.95;
		}
	} else if (clock < brain.alertUntil && !isRammer) {
		// Got hit from off-focus/outside sight range: glance toward attacker & strafe cautiously
		const dx = brain.alertX - bot.x;
		const dy = brain.alertY - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;
		desiredAimAngle = Math.atan2(dy, dx) + brain.aimLeadError;
		aimX = brain.alertX;
		aimY = brain.alertY;
		firing = !def.meleeOnly && !isSlowAimedCannon(bot.classId);
		// Cautiously sidestep & back off slightly toward safety
		moveX += -ux * 0.45 - uy * brain.strafeDir * 0.85;
		moveY += -uy * 0.45 + ux * brain.strafeDir * 0.85;
	} else if (brain.state === "farm" && bestShape) {
		// Shoot any shape directly blocking line-of-fire first
		const rawTarget = bestShape as ShapeEntity;
		const blocker =
			!isRammer && !isDrone
				? findBlockingShape(bot, rawTarget, shapes, shapeGrid)
				: null;
		const sh = blocker ?? rawTarget;

		const dx = sh.x - bot.x;
		const dy = sh.y - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		const ux = dx / dist;
		const uy = dy / dist;

		desiredAimAngle = Math.atan2(dy, dx);
		aimX = sh.x;
		aimY = sh.y;

		const necroBodyTap =
			bot.classId === "necromancer" &&
			sh.kind === "square" &&
			ownedDroneCount < 2 &&
			hpRatio > 0.6;
		const rammerReadyForTriangles =
			Boolean(def.meleeOnly) || (bot.stats.bodyDmg >= 3 && bot.stats.maxHp >= 2);
		const rammerReadyForPentagons =
			Boolean(def.meleeOnly) || (bot.stats.bodyDmg >= 5 && bot.stats.maxHp >= 4);

		if (isRammer || necroBodyTap) {
			// Early-game rammers ram Squares cleanly and chip bigger shapes until body stats come online
			const safeToRam =
				sh.kind === "square" ||
				(sh.kind === "triangle" &&
					rammerReadyForTriangles &&
					hpRatio > 0.48) ||
				(sh.kind === "pentagon" &&
					rammerReadyForPentagons &&
					(hpRatio > 0.68 || sh.hp < sh.maxHp * 0.4)) ||
				(sh.kind === "alphaPentagon" &&
					rammerReadyForPentagons &&
					sh.hp < sh.maxHp * 0.12 &&
					hpRatio > 0.75);

			if (!safeToRam) {
				if (!def.meleeOnly && dist < 440) {
					// Chip bigger shapes safely from range until body damage is upgraded
					const farmDist = clamp(sh.radius + 175, 195, 290);
					const radial = clamp((dist - farmDist) / 110, -0.95, 0.9);
					moveX += ux * radial - uy * brain.strafeDir * 0.35;
					moveY += uy * radial + ux * brain.strafeDir * 0.35;
					firing = true;
				} else {
					moveX -= ux * 0.7;
					moveY -= uy * 0.7;
				}
			} else {
				moveX += ux * 1.15;
				moveY += uy * 1.15;
				if (isThruster) {
					desiredAimAngle = Math.atan2(dy, dx);
					firing = dist > sh.radius + bot.radius + 35;
				} else if (!def.meleeOnly && dist > 150) {
					// Basic/Flank rammer can recoil-boost toward farm shapes
					desiredAimAngle = Math.atan2(-dy, -dx);
					firing = true;
				} else {
					firing = false;
				}
			}
		} else if (isDrone) {
			// Drone classes stand safely back and sweep drones onto the polygon
			const farmDist = clamp(sh.radius + 230, 240, 360);
			const radial = clamp((dist - farmDist) / 120, -0.95, 0.9);
			moveX += ux * radial - uy * brain.strafeDir * 0.35;
			moveY += uy * radial + ux * brain.strafeDir * 0.35;
			firing = dist < 520;
		} else if (isOmni) {
			// Octo/Quad/TripleTwin spin smoothly while farming nearby cluster
			brain.spinAngle = (brain.spinAngle + 1.45 * dt) % TAU;
			desiredAimAngle = brain.spinAngle;
			const farmDist = clamp(sh.radius + 175, 195, 300);
			const radial = clamp((dist - farmDist) / 110, -0.9, 0.95);
			moveX += ux * radial - uy * brain.strafeDir * 0.5;
			moveY += uy * radial + ux * brain.strafeDir * 0.5;
			firing = dist < 480;
		} else if (wantForwardBoostMove) {
			// Gun-build Tri-Angle/Booster/Fighter: rear thrusters push forward when firing!
			// Hold extra standoff & counter-thrust backwards so it NEVER rockets into the polygon!
			const farmDist = clamp(sh.radius + 235, 250, 345);
			const radial = clamp((dist - farmDist) / 100, -1.25, 0.85);
			moveX += ux * radial - uy * brain.strafeDir * 0.65;
			moveY += uy * radial + ux * brain.strafeDir * 0.65;
			// Pause firing briefly if too close so rear thrusters don't shove us into the shape!
			firing = dist > sh.radius + bot.radius + 115 && dist < 490;
		} else {
			// Standard ranged farming: clean standoff + gentle orbit
			const farmDist = clamp(sh.radius + 190, 210, 325);
			const radial = clamp((dist - farmDist) / 110, -0.95, 1.0);
			moveX += ux * radial - uy * brain.strafeDir * 0.38;
			moveY += uy * radial + ux * brain.strafeDir * 0.38;
			if (isSlowAimedCannon(bot.classId)) {
				firing =
					dist < 520 &&
					Math.abs(angleDiff(brain.aimAngle, desiredAimAngle)) < 0.22;
			} else {
				firing = dist < 500;
			}
		}
	} else {
		// Roam safely across arena
		const dx = brain.roamX - bot.x;
		const dy = brain.roamY - bot.y;
		const dist = Math.hypot(dx, dy) || 1;
		moveX += dx / dist;
		moveY += dy / dist;
		if (isOmni) {
			brain.spinAngle = (brain.spinAngle + 1.3 * dt) % TAU;
			desiredAimAngle = brain.spinAngle;
			firing = true;
		} else if (isThruster) {
			// Thruster classes happily boost while roaming across the arena!
			desiredAimAngle = Math.atan2(dy, dx);
			firing = true;
		} else {
			desiredAimAngle = Math.atan2(dy, dx);
			firing = false;
		}
	}

	// ---- 4. PREDICTIVE + TANGENTIAL POLYGON OBSTACLE AVOIDANCE ----
	// Uses wide query radius (always catches radius-90 Alpha Pentagons!), checks short
	// velocity lookahead, and adds tangential sliding so bots smoothly curve around shapes
	// instead of ever stalling or dying to accidental polygon collisions.
	const predX = bot.x + bot.vx * 0.22;
	const predY = bot.y + bot.vy * 0.22;
	const avoidQueryRadius = bot.radius + 210;
	const extraCaution = hpRatio < 0.5 ? 24 : 0;

	shapeGrid.query(predX, predY, avoidQueryRadius, (idx) => {
		const sh = shapes[idx];
		if (!sh || sh.dead || sh.dying) return;

		// Allow intentional ramming ONLY of the specifically chosen safe farm target
		const canRamTriangle =
			Boolean(def.meleeOnly) || (bot.stats.bodyDmg >= 3 && bot.stats.maxHp >= 2);
		const canRamPentagon =
			Boolean(def.meleeOnly) || (bot.stats.bodyDmg >= 5 && bot.stats.maxHp >= 4);
		const intentionalRam =
			brain.state === "farm" &&
			sh.id === brain.targetShapeId &&
			sh.kind !== "alphaPentagon" &&
			(isRammer ||
				(bot.classId === "necromancer" &&
					sh.kind === "square" &&
					ownedDroneCount < 2 &&
					hpRatio > 0.6)) &&
			(sh.kind === "square" ||
				(sh.kind === "triangle" && canRamTriangle && hpRatio > 0.48) ||
				(sh.kind === "pentagon" && canRamPentagon && hpRatio > 0.68));
		if (intentionalRam) return;

		// Evaluate both current and predicted distances (pick whichever is tighter!)
		const cdx = bot.x - sh.x;
		const cdy = bot.y - sh.y;
		const cDist = Math.hypot(cdx, cdy) || 1;
		const pdx = predX - sh.x;
		const pdy = predY - sh.y;
		const pDist = Math.hypot(pdx, pdy) || 1;

		const dist = Math.min(cDist, pDist);
		const nx = cDist <= pDist ? cdx / cDist : pdx / pDist;
		const ny = cDist <= pDist ? cdy / cDist : pdy / pDist;

		const pad =
			sh.kind === "alphaPentagon"
				? 96
				: sh.kind === "pentagon"
					? 58
					: sh.kind === "crasher"
						? 64
						: 44;
		const safeGap = bot.radius + sh.radius + pad + extraCaution;

		if (dist < safeGap) {
			const ratio = (safeGap - dist) / safeGap;
			const urgency =
				ratio *
				(1 + ratio) *
				(sh.kind === "alphaPentagon" ? 3.8 : sh.kind === "pentagon" ? 2.6 : 2.1);

			// Radial repulsion away from shape
			moveX += nx * urgency;
			moveY += ny * urgency;

			// Tangential slide around the shape so bots don't stall head-on
			const tx = -ny * brain.strafeDir;
			const ty = nx * brain.strafeDir;
			moveX += tx * urgency * 0.45;
			moveY += ty * urgency * 0.45;
		}
	});

	// ---- 5. HARD ENEMY BASE EXCLUSION ----
	// Bots never wander or get baited into enemy base protector zones.
	for (let t = 0 as TeamId; t < 4; t = (t + 1) as TeamId) {
		if (t === bot.team) continue;
		const outsideDist = distanceOutsideTeamBase(t, bot.x, bot.y);
		const safeBuffer = BASE_GUARD_MARGIN + 220;
		if (outsideDist < safeBuffer) {
			const c = getTeamBaseCenter(t);
			const dx = bot.x - c.x;
			const dy = bot.y - c.y;
			const dist = Math.hypot(dx, dy) || 1;
			const ratio = (safeBuffer - outsideDist) / safeBuffer;
			const urgency = ratio * (1 + ratio) * 4.5;
			moveX += (dx / dist) * urgency;
			moveY += (dy / dist) * urgency;
		}
	}

	// ---- 6. Friendly Tank Spacing (prevents clumping) ----
	tankGrid.query(bot.x, bot.y, 125, (idx) => {
		const other = tanks[idx];
		if (!other || other.dead || other.id === bot.id || other.team !== bot.team) {
			return;
		}
		const dx = bot.x - other.x;
		const dy = bot.y - other.y;
		const dist = Math.hypot(dx, dy) || 1;
		const sep = bot.radius + other.radius + 48;
		if (dist < sep) {
			const push = ((sep - dist) / sep) * 1.15;
			moveX += (dx / dist) * push;
			moveY += (dy / dist) * push;
		}
	});

	// ---- 7. Arena Wall Cushion ----
	const wallMargin = 220;
	if (bot.x < wallMargin) moveX += ((wallMargin - bot.x) / wallMargin) * 2.6;
	else if (bot.x > WORLD_SIZE - wallMargin)
		moveX -= ((bot.x - (WORLD_SIZE - wallMargin)) / wallMargin) * 2.6;
	if (bot.y < wallMargin) moveY += ((wallMargin - bot.y) / wallMargin) * 2.6;
	else if (bot.y > WORLD_SIZE - wallMargin)
		moveY -= ((bot.y - (WORLD_SIZE - wallMargin)) / wallMargin) * 2.6;

	// Normalize steering vector
	const mag = Math.hypot(moveX, moveY);
	if (mag > 1) {
		moveX /= mag;
		moveY /= mag;
	}

	// ---- 8. Human-Like Barrel Turn Speed (Smooth, Never Robotic Snap!) ----
	const turnRate = isOmni
		? 3.2
		: isDrone
			? 5.6
			: 3.9 + brain.aimSkill * 1.8;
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
