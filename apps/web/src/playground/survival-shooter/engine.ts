import { type BladePos, type RavenPos } from "./renderer";
import {
	ALL_SKILL_IDS,
	BASE_MAX_HP,
	HP_PER_LEVEL,
	MAX_PASSIVE_SLOTS,
	PASSIVE_IDS,
	SKILL_DEFS,
	STARTING_BANISHES,
	STARTING_REROLLS,
	STARTING_SKIPS,
	WEAPON_IDS,
	buildDraftChoices,
	canRerollDraft,
	getArcBoltStats,
	getAstralMagnetStats,
	getBlightFlaskStats,
	getBloodWhipStats,
	getChronoHourglassStats,
	getCrimsonAuraStats,
	getCryptBoneStats,
	getCursedSkullStats,
	getDuskFamiliarStats,
	getDuskSealStats,
	getEchoRingStats,
	getEligibleEvolutions,
	getEmberStaffStats,
	getFocusLensStats,
	getFortuneCloverStats,
	getFrostNovaStats,
	getIronAegisStats,
	getIronAxeStats,
	getLevelDraftMilestone,
	getMirrorShardStats,
	getPhantomDaggersStats,
	getPlayerLevelBonuses,
	getPlayerMaxHp,
	getRitualCenserStats,
	getRoyalCrownStats,
	getRuneChakramStats,
	getSilverCrossStats,
	getSolarBladesStats,
	getSoulChaliceStats,
	getStormCoilStats,
	getSwiftBootsStats,
	getVenomTrailStats,
	getVitalHeartStats,
	getWarBracerStats,
	xpRequiredForLevel,
} from "./skills";
import { EnemySpatialHash } from "./spatialHash";
import {
	type ChestReveal,
	type ChestRewardItem,
	type DraftChoice,
	type EnemyKind,
	type EnemyState,
	type FloatingText,
	type GamePhase,
	type GroundPool,
	type HazardZone,
	type HudSnapshot,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PassiveId,
	type PlayerState,
	type Projectile,
	type ScorchMark,
	type SkillId,
	TAU,
	type Vec2,
	type WeaponId,
	type WhipSlash,
	type WorldPickup,
	type XpGem,
	clamp,
} from "./types";

export const MAX_DT = 0.05;
export const SPATIAL_CELL = 64;
export const MAX_ENEMIES = 120;
export const MAX_LATE_ENEMIES = 185;
export const MAX_POOLS = 84;
export const MAX_PARTICLES = 220;
export const MAX_SCORCHES = 48;
export const MAX_TEXTS = 60;
export const MAX_GEMS = 150;
export const MAX_NOVAS = 22;
export const MAX_HAZARDS = 20;
export const MAX_LIGHTNINGS = 14;
export const MAX_WHIP_SLASHES = 12;
/** Number of distinct floating passive relics scattered around the gothic map each run (Vampire Survivors stage pickups). */
export const STAGE_PASSIVE_COUNT = 4;
/** 7-minute Vampire Survivors–style chapter cadence with Bosses at 1:45, 3:30, 5:15, and Final Overlord at 7:00. */
export const VICTORY_BOSS_TIME = 420;
export const BOSS_INTERVALS = [105, 210, 315, 420] as const;

export type WaveProfile = {
	waveIndex: number;
	title: string;
	spawnRate: number;
	maxEnemies: number;
	eliteInterval: number;
	/** Cumulative probability table for regular spawns: [kind, cumulativeWeight <= 1] */
	spawnTable: ReadonlyArray<readonly [EnemyKind, number]>;
};

export function pickWaveEnemyKind(wave: WaveProfile, roll: number): EnemyKind {
	const table = wave.spawnTable;
	for (let i = 0; i < table.length; i += 1) {
		if (roll < table[i][1]) return table[i][0];
	}
	return table[table.length - 1]?.[0] ?? "ghoul";
}

const WAVE_TABLE_1: ReadonlyArray<readonly [EnemyKind, number]> = [
	["swarmer", 0.44],
	["ghoul", 1.0],
];
const WAVE_TABLE_2: ReadonlyArray<readonly [EnemyKind, number]> = [
	["wraith", 0.44],
	["ghoul", 0.78],
	["swarmer", 1.0],
];
const WAVE_TABLE_3: ReadonlyArray<readonly [EnemyKind, number]> = [
	["charger", 0.3],
	["spitter", 0.56],
	["gargoyle", 0.78],
	["wraith", 0.9],
	["ghoul", 1.0],
];
const WAVE_TABLE_4: ReadonlyArray<readonly [EnemyKind, number]> = [
	["knight", 0.3],
	["bloater", 0.56],
	["vampire", 0.78],
	["gargoyle", 0.9],
	["charger", 1.0],
];
const WAVE_TABLE_5: ReadonlyArray<readonly [EnemyKind, number]> = [
	["golem", 0.2],
	["necromancer", 0.42],
	["executioner", 0.62],
	["vampire", 0.78],
	["knight", 0.9],
	["bloater", 1.0],
];
const WAVE_TABLE_6: ReadonlyArray<readonly [EnemyKind, number]> = [
	["knight", 0.16],
	["vampire", 0.3],
	["executioner", 0.44],
	["gargoyle", 0.56],
	["bloater", 0.68],
	["spitter", 0.78],
	["necromancer", 0.88],
	["golem", 1.0],
];
const WAVE_TABLE_7: ReadonlyArray<readonly [EnemyKind, number]> = [
	["executioner", 0.18],
	["vampire", 0.34],
	["knight", 0.48],
	["bloater", 0.6],
	["necromancer", 0.72],
	["golem", 0.84],
	["gargoyle", 0.92],
	["charger", 1.0],
];

/**
 * 7 distinct 60-second themed chapters (plus Endless) modeled after Vampire Survivors' Mad Forest:
 * Each minute spotlights 1-2 new enemy archetypes so players genuinely learn each mob's rhythm
 * and feel real escalating horde pressure rather than rushing through an instant 9-mob soup.
 */
export function getWaveProfile(elapsed: number): WaveProfile {
	const t = Math.max(0, elapsed);
	if (t < 60) {
		const p = t / 60;
		return {
			waveIndex: 1,
			title: "Min 1 · Crypt Awakening",
			spawnRate: 1.55 + p * 0.95,
			maxEnemies: 95,
			eliteInterval: 55,
			spawnTable: WAVE_TABLE_1,
		};
	}
	if (t < 120) {
		const p = (t - 60) / 60;
		return {
			waveIndex: 2,
			title: "Min 2 · Phantom Fog",
			spawnRate: 2.5 + p * 1.15,
			maxEnemies: 115,
			eliteInterval: 46,
			spawnTable: WAVE_TABLE_2,
		};
	}
	if (t < 180) {
		const p = (t - 120) / 60;
		return {
			waveIndex: 3,
			title: "Min 3 · The Wild Hunt",
			spawnRate: 3.65 + p * 1.25,
			maxEnemies: 132,
			eliteInterval: 42,
			spawnTable: WAVE_TABLE_3,
		};
	}
	if (t < 240) {
		const p = (t - 180) / 60;
		return {
			waveIndex: 4,
			title: "Min 4 · Cinder & Steel",
			spawnRate: 4.9 + p * 1.2,
			maxEnemies: 148,
			eliteInterval: 38,
			spawnTable: WAVE_TABLE_4,
		};
	}
	if (t < 300) {
		const p = (t - 240) / 60;
		return {
			waveIndex: 5,
			title: "Min 5 · Stone & Sorcery",
			spawnRate: 6.1 + p * 1.2,
			maxEnemies: 162,
			eliteInterval: 36,
			spawnTable: WAVE_TABLE_5,
		};
	}
	if (t < 360) {
		const p = (t - 300) / 60;
		return {
			waveIndex: 6,
			title: "Min 6 · Crimson Siege",
			spawnRate: 7.3 + p * 1.2,
			maxEnemies: 175,
			eliteInterval: 34,
			spawnTable: WAVE_TABLE_6,
		};
	}
	if (t < VICTORY_BOSS_TIME) {
		const p = (t - 360) / 60;
		return {
			waveIndex: 7,
			title: "Min 7 · Abyssal Reckoning",
			spawnRate: 8.5 + p * 1.3,
			maxEnemies: MAX_LATE_ENEMIES,
			eliteInterval: 32,
			spawnTable: WAVE_TABLE_7,
		};
	}
	const endlessMin = (t - VICTORY_BOSS_TIME) / 60;
	return {
		waveIndex: 8,
		title: "Endless Onslaught",
		spawnRate: clamp(9.8 + endlessMin * 0.95, 9.8, 12.8),
		maxEnemies: MAX_LATE_ENEMIES,
		eliteInterval: 30,
		spawnTable: WAVE_TABLE_7,
	};
}

export function waveTitleForTime(elapsed: number): string {
	return getWaveProfile(elapsed).title;
}

/**
 * Single-source-of-truth Vampire Survivors–inspired enemy stat scaling across the 7-minute arc + Endless.
 * Mobs have enough durability to march onto screen, form threatening hordes, and force real positioning
 * & build decisions — no more vaporizing entire waves offscreen!
 */
export function computeEnemyStats(
	kind: EnemyKind,
	elapsed: number,
	elite = false,
	endless = false,
): {
	maxHp: number;
	speed: number;
	radius: number;
	damage: number;
	xpValue: number;
} {
	const t = Math.max(0, elapsed);
	const m = t / 60; // elapsed minutes
	const endlessMin =
		endless || t > VICTORY_BOSS_TIME ? Math.max(0, (t - VICTORY_BOSS_TIME) / 60) : 0;

	// True Vampire Survivors–style durability curve across 7 chapters:
	// 0m: 1.0x | 1m: 1.55x | 2m: 2.55x | 3m: 4.15x | 4m: 6.5x | 5m: 9.7x | 6m: 14.0x | 7m: 19.5x
	// Endless scales *1.48^min so Endless eventually overwhelms even god builds.
	const bm = Math.min(m, 7);
	const hpTimeScale =
		(1 + 0.34 * bm + 0.18 * bm * bm + 0.021 * bm * bm * bm) * Math.pow(1.48, endlessMin);

	// Readable escalating speed (+0% -> +36% by 7:00, cap +56% in Endless)
	// Still keeps all non-dashing enemies below BASE_MOVE_SPEED (182 px/s) across the 7-minute run!
	const speedScale = 1 + Math.min(0.36, t / 1166) + Math.min(0.2, endlessMin * 0.045);

	// Real incoming damage pressure: sloppy hits hurt, forcing dodging & defensive passives
	const dmgScale = (1 + m * 0.25 + Math.max(0, m - 3) * 0.09) * Math.pow(1.22, endlessMin);

	let baseHp = 30;
	let baseSpeed = 70;
	let radius = 14;
	let baseDamage = 11;
	let xpValue = 2;

	if (kind === "swarmer") {
		baseHp = 15;
		baseSpeed = 94;
		radius = 11;
		baseDamage = 8;
		xpValue = t >= 300 ? 4 : t >= 150 ? 2 : 1;
	} else if (kind === "ghoul") {
		baseHp = 30;
		baseSpeed = 70;
		radius = 14;
		baseDamage = 11;
		xpValue = t >= 300 ? 5 : t >= 150 ? 3 : 2;
	} else if (kind === "wraith") {
		baseHp = 26;
		baseSpeed = 89;
		radius = 13;
		baseDamage = 11;
		xpValue = t >= 300 ? 6 : t >= 180 ? 4 : 3;
	} else if (kind === "charger") {
		baseHp = 50;
		baseSpeed = 84;
		radius = 15;
		baseDamage = 15;
		xpValue = t >= 240 ? 7 : 5;
	} else if (kind === "spitter") {
		baseHp = 40;
		baseSpeed = 66;
		radius = 14;
		baseDamage = 13;
		xpValue = t >= 240 ? 8 : 6;
	} else if (kind === "gargoyle") {
		baseHp = 58;
		baseSpeed = 74;
		radius = 15;
		baseDamage = 14;
		xpValue = t >= 240 ? 8 : 6;
	} else if (kind === "bloater") {
		baseHp = 64;
		baseSpeed = 62;
		radius = 16;
		baseDamage = 15;
		xpValue = t >= 300 ? 10 : 7;
	} else if (kind === "knight") {
		baseHp = 86;
		baseSpeed = 64;
		radius = 16;
		baseDamage = 16;
		xpValue = t >= 300 ? 11 : 8;
	} else if (kind === "vampire") {
		baseHp = 78;
		baseSpeed = 82;
		radius = 15;
		baseDamage = 16;
		xpValue = t >= 300 ? 11 : 8;
	} else if (kind === "necromancer") {
		baseHp = 54;
		baseSpeed = 60;
		radius = 15;
		baseDamage = 14;
		xpValue = t >= 360 ? 14 : 10;
	} else if (kind === "executioner") {
		baseHp = 132;
		baseSpeed = 59;
		radius = 18;
		baseDamage = 19;
		xpValue = t >= 360 ? 15 : 12;
	} else if (kind === "golem") {
		baseHp = 150;
		baseSpeed = 54;
		radius = 20;
		baseDamage = 21;
		xpValue = t >= 360 ? 18 : 14;
	} else if (kind === "boss") {
		// Calibrated Boss HP duels: 1:45 ~2.4k | 3:30 ~8.1k | 5:15 ~19.5k | 7:00 Final Overlord ~38k
		const bossHp =
			(560 + bm * 420 + bm * bm * 390 + bm * bm * bm * 45) * Math.pow(1.48, endlessMin);
		const bossXp = Math.round(44 + bm * 12 + endlessMin * 16);
		return {
			maxHp: Math.round(bossHp),
			speed: 80 * (1 + Math.min(0.35, t / 1200) + Math.min(0.2, endlessMin * 0.04)),
			radius: 32,
			damage: Math.round(23 * dmgScale),
			xpValue: bossXp,
		};
	}

	const eliteHpMult = elite ? 3.2 : 1;
	const eliteSpeedMult = elite ? 1.1 : 1;
	const eliteDmgMult = elite ? 1.25 : 1;
	const eliteXp = elite ? Math.max(18, Math.round(xpValue * 3.5)) : xpValue;

	return {
		maxHp: Math.round(baseHp * hpTimeScale * eliteHpMult),
		speed: baseSpeed * speedScale * eliteSpeedMult,
		radius: elite ? radius * 1.24 : radius,
		damage: Math.round(baseDamage * dmgScale * eliteDmgMult),
		xpValue: eliteXp,
	};
}

export type SimInput = {
	moveX: number;
	moveY: number;
};

export type SimViewport = {
	width: number;
	height: number;
};

export type SimCallbacks = {
	onAuraPulseSound?: (evolved: boolean) => void;
	onBanishSound?: () => void;
	onBestScore?: (score: number) => void;
	onBoltSound?: () => void;
	onBossHornSound?: () => void;
	onChestSound?: () => void;
	onCrossSound?: (evolved: boolean) => void;
	onDaggerSound?: (evolved: boolean) => void;
	onDodgeSound?: () => void;
	onEliteAlertSound?: () => void;
	onEnemyDeathSound?: (tier: "normal" | "elite" | "boss") => void;
	onEnemyHitSound?: (crit: boolean) => void;
	onEvolutionSound?: () => void;
	onExplosionSound?: (heavy: boolean) => void;
	onFireballSound?: () => void;
	onFlaskShatterSound?: (evolved: boolean) => void;
	onGameOverSound?: () => void;
	onGemSound?: (tier?: 1 | 2 | 3 | 4) => void;
	onHealSound?: () => void;
	onHurtSound?: () => void;
	onLevelUpSound?: () => void;
	onLightningSound?: () => void;
	onMagnetSound?: () => void;
	onNovaSound?: () => void;
	onPhaseChange?: () => void;
	onRavenSound?: (evolved: boolean) => void;
	onRelicSound?: () => void;
	onRerollSound?: () => void;
	onRicochetSound?: () => void;
	onSelectSkillSound?: () => void;
	onSkipSound?: () => void;
	onThrowSound?: () => void;
	onVictorySound?: () => void;
	onWhipSound?: () => void;
};

/** 4-tier Vampire Survivors XP gem progression: Sapphire (1-3), Emerald (4-13), Crimson Ruby (14-39), Solar Star (40+). */
export function xpGemTierForValue(value: number): 1 | 2 | 3 | 4 {
	if (value >= 40) return 4;
	if (value >= 14) return 3;
	if (value >= 4) return 2;
	return 1;
}

export type SimState = {
	phase: GamePhase;
	elapsed: number;
	clock: number;
	endless: boolean;
	victoryTriggered: boolean;
	player: PlayerState;
	skills: Partial<Record<SkillId, number>>;
	evolved: Partial<Record<WeaponId, boolean>>;
	banned: Partial<Record<SkillId, boolean>>;
	rerolls: number;
	skips: number;
	banishes: number;
	draftChoices: DraftChoice[];
	pendingLevelUps: number;
	chestReveal: ChestReveal | null;
	pendingChests: number;
	enemies: EnemyState[];
	projectiles: Projectile[];
	whipSlashes: WhipSlash[];
	pools: GroundPool[];
	hazards: HazardZone[];
	lightnings: LightningBolt[];
	novas: NovaWave[];
	gems: XpGem[];
	pickups: WorldPickup[];
	particles: Particle[];
	scorches: ScorchMark[];
	texts: FloatingText[];
	// Weapon timers
	boltTimer: number;
	stormTimer: number;
	novaTimer: number;
	flaskTimer: number;
	daggerTimer: number;
	auraTimer: number;
	auraPulseFlash: number;
	requiemKillAcc: number;
	bladeAngle: number;
	whipTimer: number;
	whipCritHealAcc: number;
	axeTimer: number;
	crossTimer: number;
	fireballTimer: number;
	chakramTimer: number;
	boneTimer: number;
	ravenTimer: number;
	ravenAngle: number;
	// Wave director
	spawnAcc: number;
	ringTimer: number;
	eliteTimer: number;
	lastWaveIndex: number;
	nextBossIdx: number;
	nextEndlessBossAt: number;
	// Camera & screen shake
	camX: number;
	camY: number;
	shakeTime: number;
	shakeMag: number;
	// IDs & banner
	nextId: number;
	bestScore: number;
	banner: string | null;
	bannerTimer: number;
};

export function pickRandomStartingWeapon(): WeaponId {
	return WEAPON_IDS[Math.floor(Math.random() * WEAPON_IDS.length)] ?? "arcBolt";
}

export function createInitialSim(
	bestScore: number,
	phase: GamePhase,
	startingWeapon: WeaponId = "arcBolt",
): SimState {
	return {
		phase,
		elapsed: 0,
		clock: 0,
		endless: false,
		victoryTriggered: false,
		player: {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			facingAngle: 0,
			facingX: 1,
			leanAngle: 0,
			stepDustAcc: 0,
			radius: 15,
			hp: BASE_MAX_HP,
			maxHp: BASE_MAX_HP,
			invulnTimer: 0,
			hurtFlash: 0,
			walkCycle: 0,
			xp: 0,
			xpToNext: xpRequiredForLevel(1),
			level: 1,
			kills: 0,
			score: 0,
			regenAcc: 0,
			chaliceKillAcc: 0,
			trailDistAcc: 0,
		},
		skills: { [startingWeapon]: 1 },
		evolved: {},
		banned: {},
		rerolls: STARTING_REROLLS,
		skips: STARTING_SKIPS,
		banishes: STARTING_BANISHES,
		draftChoices: [],
		pendingLevelUps: 0,
		chestReveal: null,
		pendingChests: 0,
		enemies: [],
		projectiles: [],
		whipSlashes: [],
		pools: [],
		hazards: [],
		lightnings: [],
		novas: [],
		gems: [],
		pickups: [],
		particles: [],
		scorches: [],
		texts: [],
		boltTimer: 0.25,
		stormTimer: 0.8,
		novaTimer: 1.2,
		flaskTimer: 1.0,
		daggerTimer: 0.6,
		auraTimer: 0.15,
		auraPulseFlash: 0,
		requiemKillAcc: 0,
		bladeAngle: 0,
		whipTimer: 0.25,
		whipCritHealAcc: 0,
		axeTimer: 0.45,
		crossTimer: 0.55,
		fireballTimer: 0.65,
		chakramTimer: 0.45,
		boneTimer: 0.4,
		ravenTimer: 0.55,
		ravenAngle: 0,
		spawnAcc: 0,
		ringTimer: 48,
		eliteTimer: 55,
		lastWaveIndex: 1,
		nextBossIdx: 0,
		nextEndlessBossAt: VICTORY_BOSS_TIME + 60,
		camX: -320,
		camY: -220,
		shakeTime: 0,
		shakeMag: 0,
		nextId: 1,
		bestScore,
		banner: null,
		bannerTimer: 0,
	};
}

function projectileHasHit(proj: Projectile, enemyId: number): boolean {
	const c = proj.hitCount;
	if (c === 0) return false;
	if (proj.hitId0 === enemyId) return true;
	if (c >= 2 && proj.hitId1 === enemyId) return true;
	if (c >= 3 && proj.hitId2 === enemyId) return true;
	if (c > 3 && proj.extraHitIds !== undefined) return proj.extraHitIds.has(enemyId);
	return false;
}

function projectileMarkHit(proj: Projectile, enemyId: number): void {
	const c = proj.hitCount;
	if (c === 0) {
		proj.hitId0 = enemyId;
	} else if (c === 1) {
		proj.hitId1 = enemyId;
	} else if (c === 2) {
		proj.hitId2 = enemyId;
	} else {
		if (!proj.extraHitIds) proj.extraHitIds = new Set();
		proj.extraHitIds.add(enemyId);
	}
	proj.hitCount = c + 1;
}

/**
 * High-performance, scalable Vampire Survivors simulation engine.
 * Supports 15 weapons, 15 passives, 5+5 base slot limits (exceedable via floating map passives),
 * 15 weapon evolutions, telegraphed anti-AFK boss patterns, and zero-allocation spatial indexing.
 */
export class SurvivalSimEngine {
	state: SimState;
	readonly spatial = new EnemySpatialHash(SPATIAL_CELL);
	/** Preallocated reusable buffer for orbiting Solar Blade positions (shared with renderer). */
	readonly blades: BladePos[] = [];
	/** Preallocated reusable buffer for orbiting Dusk Raven / Eclipse Arch-Raven familiars. */
	readonly ravens: RavenPos[] = [];

	/** Reusable scratch buffers & pools to avoid per-frame GC allocations. */
	private readonly stormScratch: EnemyState[] = [];
	private readonly flaskScratch: EnemyState[] = [];
	private readonly burstScratch: EnemyState[] = [];
	private readonly deathBurstScratch: EnemyState[] = [];
	private readonly stormHitSet = new Set<number>();
	private sepXBuf = new Float32Array(256);
	private sepYBuf = new Float32Array(256);

	private readonly particlePool: Particle[] = [];
	private readonly textPool: FloatingText[] = [];
	private readonly scorchPool: ScorchMark[] = [];
	private readonly projectilePool: Projectile[] = [];
	private readonly gemPool: XpGem[] = [];
	private readonly enemyPool: EnemyState[] = [];
	private readonly novaPool: NovaWave[] = [];
	private readonly hazardPool: HazardZone[] = [];
	private readonly groundPoolPool: GroundPool[] = [];
	private readonly whipSlashPool: WhipSlash[] = [];

	private particleEvictIdx = 0;
	private textEvictIdx = 0;
	private scorchEvictIdx = 0;
	private novaEvictIdx = 0;

	/** Monotonic counter bumped when build/draft/chest/map-relic state changes (avoids redundant HUD pushes). */
	hudBuildVersion = 0;

	/** Reusable aura visual payload (avoids per-frame object allocation for renderer). */
	private readonly auraVisual = { radius: 0, evolved: false, pulseFlash: 0 };

	/** Fingerprint of inputs to syncDerivedSkillStats() so we skip 13+ stat object allocations when unchanged. */
	private derivedStatsKey = -1;

	/** Cached per-tick derived stats (avoids allocating stat objects inside hot damage loops). */
	private focusDmgMult = 1;
	private focusCritChance = 0.06;
	private critMult = 1.8;
	private luckMult = 1;
	private cooldownMult = 1;
	private areaMult = 1;
	private armorFlat = 0;
	private thornsDamage = 0;
	private thornsRadius = 92;
	private eliteDmgMult = 1;
	private chaliceKillsPerHeal = 0;
	private chaliceHealAmt = 0;
	private projSpeedMult = 1;
	private whipReachMult = 1;
	private bonusPierce = 0;
	private durationMult = 1;
	private knockbackMult = 1;
	private bonusAmount = 0;
	private dodgeChance = 0;
	private spawnRateMult = 1;
	private crownXpMult = 1;
	private regenPerSec = 0;
	private moveSpeed = 182;
	private magnetRadius = 74;
	private magnetXpMult = 1;
	private venomSlowMult = 1;
	private auraBaseRadius = 0;
	private auraEvolved = false;
	private requiemHealEveryKills = 7;
	private mireBurstRadius = 72;
	private mireBurstDamage = 26;
	private crucibleBurstDamage = 38;

	constructor(bestScore = 0, phase: GamePhase = "intro") {
		this.state = createInitialSim(bestScore, phase);
		this.syncDerivedSkillStats(true);
	}

	private computeDerivedStatsKey(): number {
		const s = this.state;
		const sk = s.skills;
		const ev = s.evolved;
		let h = s.player.level | 0;
		h = Math.imul(h ^ (sk.focusLens ?? 0), 31);
		h = Math.imul(h ^ (sk.fortuneClover ?? 0), 31);
		h = Math.imul(h ^ (sk.echoRing ?? 0), 31);
		h = Math.imul(h ^ (sk.mirrorShard ?? 0), 31);
		h = Math.imul(h ^ (sk.cursedSkull ?? 0), 31);
		h = Math.imul(h ^ (sk.royalCrown ?? 0), 31);
		h = Math.imul(h ^ (sk.chronoHourglass ?? 0), 31);
		h = Math.imul(h ^ (sk.ritualCenser ?? 0), 31);
		h = Math.imul(h ^ (sk.ironAegis ?? 0), 31);
		h = Math.imul(h ^ (sk.soulChalice ?? 0), 31);
		h = Math.imul(h ^ (sk.warBracer ?? 0), 31);
		h = Math.imul(h ^ (sk.duskSeal ?? 0), 31);
		h = Math.imul(h ^ (sk.vitalHeart ?? 0), 31);
		h = Math.imul(h ^ (sk.swiftBoots ?? 0), 31);
		h = Math.imul(h ^ (sk.astralMagnet ?? 0), 31);
		h = Math.imul(h ^ (sk.crimsonAura ?? 0), 31);
		h = Math.imul(h ^ (sk.venomTrail ?? 0), 31);
		const evBits = (ev.crimsonAura ? 1 : 0) | (ev.venomTrail ? 2 : 0) | (ev.blightFlask ? 4 : 0);
		return Math.imul(h ^ evBits, 31) >>> 0;
	}

	private syncDerivedSkillStats(force = false): void {
		const key = this.computeDerivedStatsKey();
		if (!force && key === this.derivedStatsKey) return;
		this.derivedStatsKey = key;

		const s = this.state;
		const sk = s.skills;
		const focus = getFocusLensStats(sk.focusLens ?? 0);
		const levelBonus = getPlayerLevelBonuses(s.player.level);
		const clover = getFortuneCloverStats(sk.fortuneClover ?? 0);
		const echo = getEchoRingStats(sk.echoRing ?? 0);
		const mirror = getMirrorShardStats(sk.mirrorShard ?? 0);
		const curse = getCursedSkullStats(sk.cursedSkull ?? 0);
		const crown = getRoyalCrownStats(sk.royalCrown ?? 0);

		this.focusDmgMult = focus.dmgMult * levelBonus.mightMult * echo.dmgMult * curse.dmgMult;
		this.focusCritChance = focus.critChance + clover.critBonus;
		this.critMult = clover.critMult;
		this.luckMult = clover.luckMult * crown.luckMult;
		this.bonusAmount = echo.bonusAmount;
		this.dodgeChance = mirror.dodgeChance;
		this.spawnRateMult = curse.spawnMult;
		this.crownXpMult = crown.xpMult;

		const baseCd = getChronoHourglassStats(sk.chronoHourglass ?? 0).cooldownMult;
		this.cooldownMult = Math.max(0.52, baseCd * mirror.cooldownMult);
		this.areaMult = getRitualCenserStats(sk.ritualCenser ?? 0).areaMult * curse.areaMult;

		const aegis = getIronAegisStats(sk.ironAegis ?? 0);
		this.armorFlat = aegis.armor;
		this.thornsDamage = aegis.thornsDamage;
		this.thornsRadius = aegis.thornsRadius;

		const chalice = getSoulChaliceStats(sk.soulChalice ?? 0);
		this.eliteDmgMult = chalice.eliteMult;
		this.chaliceKillsPerHeal = chalice.killsPerHeal;
		this.chaliceHealAmt = chalice.healAmount;

		const bracer = getWarBracerStats(sk.warBracer ?? 0);
		this.projSpeedMult = bracer.projSpeedMult;
		this.whipReachMult = bracer.reachMult;
		this.bonusPierce = bracer.bonusPierce;

		const dusk = getDuskSealStats(sk.duskSeal ?? 0);
		this.durationMult = dusk.durationMult;
		this.knockbackMult = dusk.knockbackMult;

		this.regenPerSec = getVitalHeartStats(sk.vitalHeart ?? 0).regenPerSec;
		this.moveSpeed = getSwiftBootsStats(sk.swiftBoots ?? 0).moveSpeed;
		const magnet = getAstralMagnetStats(sk.astralMagnet ?? 0);
		this.magnetRadius = magnet.pickupRadius;
		this.magnetXpMult = magnet.xpMult;

		const trailLv = sk.venomTrail ?? 0;
		const evolvedTrail = Boolean(s.evolved.venomTrail);
		this.venomSlowMult = trailLv > 0 ? getVenomTrailStats(trailLv, evolvedTrail).slowFactor : 1;
		if (evolvedTrail) {
			const mireStats = getVenomTrailStats(5, true);
			this.mireBurstRadius = mireStats.burstRadius;
			this.mireBurstDamage = mireStats.burstDamage;
		}

		const auraLv = sk.crimsonAura ?? 0;
		this.auraEvolved = Boolean(s.evolved.crimsonAura);
		if (auraLv > 0) {
			const auraStats = getCrimsonAuraStats(auraLv, this.auraEvolved);
			this.auraBaseRadius = auraStats.radius;
			this.requiemHealEveryKills = auraStats.healEveryKills;
		} else {
			this.auraBaseRadius = 0;
		}

		if (s.evolved.blightFlask) {
			this.crucibleBurstDamage = getBlightFlaskStats(5, true).burstDamage;
		}
	}

	getMagnetRadius(): number {
		this.syncDerivedSkillStats();
		return this.magnetRadius;
	}

	showBanner(text: string, duration = 2.2): void {
		this.state.banner = text;
		this.state.bannerTimer = duration;
	}

	/** Current effective Sanctum Aura radius (0 if unowned), used by renderer (reuses object). */
	getAuraVisualInfo(): { radius: number; evolved: boolean; pulseFlash: number } {
		this.syncDerivedSkillStats();
		const out = this.auraVisual;
		if (this.auraBaseRadius <= 0) {
			out.radius = 0;
			out.evolved = false;
			out.pulseFlash = 0;
		} else {
			out.radius = this.auraBaseRadius * this.areaMult;
			out.evolved = this.auraEvolved;
			out.pulseFlash = this.state.auraPulseFlash;
		}
		return out;
	}

	snapshotHud(): HudSnapshot {
		const s = this.state;
		let activeBoss = this.spatial.activeBoss;
		if (activeBoss && activeBoss.hp <= 0) activeBoss = null;
		if (!activeBoss && s.enemies.length > 0) {
			for (let i = 0; i < s.enemies.length; i += 1) {
				const e = s.enemies[i];
				if (e.kind === "boss" && e.hp > 0) {
					activeBoss = e;
					break;
				}
			}
		}
		return {
			phase: s.phase,
			elapsed: s.elapsed,
			level: s.player.level,
			xp: s.player.xp,
			xpToNext: s.player.xpToNext,
			hp: Math.ceil(s.player.hp),
			maxHp: s.player.maxHp,
			kills: s.player.kills,
			score: s.player.score,
			bestScore: s.bestScore,
			waveLabel: waveTitleForTime(s.elapsed),
			bossHp: activeBoss ? Math.ceil(activeBoss.hp) : 0,
			bossMaxHp: activeBoss ? activeBoss.maxHp : 0,
			bossName: activeBoss ? "Dread Warden" : null,
			skills: { ...s.skills },
			evolved: { ...s.evolved },
			banned: { ...s.banned },
			mapPassives: s.pickups
				.filter(
					(pk): pk is WorldPickup & { passiveId: PassiveId } =>
						pk.kind === "passive" && Boolean(pk.passiveId),
				)
				.map((pk) => pk.passiveId),
			rerolls: s.rerolls,
			skips: s.skips,
			banishes: s.banishes,
			canReroll: s.rerolls > 0 && canRerollDraft(s.skills, s.evolved, s.banned, s.draftChoices),
			draftChoices: s.draftChoices,
			chestReveal: s.chestReveal,
			banner: s.banner,
			endless: s.endless,
		};
	}

	startNewRun(viewport: SimViewport, forcedStarter?: WeaponId): void {
		const starter = forcedStarter ?? pickRandomStartingWeapon();
		const next = createInitialSim(this.state.bestScore, "playing", starter);
		next.camX = -viewport.width * 0.5;
		next.camY = -viewport.height * 0.5;

		// Seed an initial smoke puff if starting with Nightshade Trail so the weapon is immediately visible
		if (starter === "venomTrail") {
			const vStats = getVenomTrailStats(1, false);
			next.pools.push({
				kind: "venom",
				x: 0,
				y: 8,
				radius: vStats.poolRadius,
				dps: vStats.poolDps,
				life: vStats.poolDuration,
				maxLife: vStats.poolDuration,
				slowFactor: vStats.slowFactor,
				seed: Math.random() * 100,
				burstTimer: 0,
			});
		}

		// Scatter Vampire Survivors–style floating stage passive relics across the 4 compass quadrants.
		// Picking them up grants +1 level and can exceed the normal 5-passive slot cap!
		const passivePool: PassiveId[] = [...PASSIVE_IDS];
		for (let i = passivePool.length - 1; i > 0; i -= 1) {
			const j = Math.floor(Math.random() * (i + 1));
			const tmp = passivePool[i];
			passivePool[i] = passivePool[j];
			passivePool[j] = tmp;
		}
		const baseCompass = Math.random() * TAU;
		for (let i = 0; i < STAGE_PASSIVE_COUNT && i < passivePool.length; i += 1) {
			const angle = baseCompass + i * (TAU / STAGE_PASSIVE_COUNT) + (Math.random() - 0.5) * 0.42;
			const dist = i % 2 === 0 ? 840 + Math.random() * 150 : 1160 + Math.random() * 220;
			next.pickups.push({
				id: next.nextId++,
				x: Math.round(Math.cos(angle) * dist),
				y: Math.round(Math.sin(angle) * dist),
				kind: "passive",
				passiveId: passivePool[i],
				age: 0,
			});
		}

		// Opening welcoming ring so action starts cleanly without boxing the player in
		const openCount = 6;
		const openRadius = clamp(Math.min(viewport.width, viewport.height) * 0.48, 210, 290);
		for (let i = 0; i < openCount; i += 1) {
			const a = (i / openCount) * TAU + (Math.random() - 0.5) * 0.25;
			const kind: EnemyKind = i % 3 === 0 ? "ghoul" : "swarmer";
			const stats = computeEnemyStats(kind, 0, false, false);
			next.enemies.push({
				id: next.nextId++,
				kind,
				x: Math.cos(a) * openRadius,
				y: Math.sin(a) * openRadius,
				vx: 0,
				vy: 0,
				kbX: 0,
				kbY: 0,
				radius: stats.radius,
				hp: stats.maxHp,
				maxHp: stats.maxHp,
				speed: stats.speed,
				damage: stats.damage,
				xpValue: stats.xpValue,
				elite: false,
				hitFlash: 0,
				chillTimer: 0,
				curseTimer: 0,
				poisonTimer: 0,
				animPhase: Math.random() * TAU,
				actionTimer: 2,
				telegraphTimer: 0,
				dashDirX: 0,
				dashDirY: 0,
				dashTime: 0,
				bossPattern: 0,
				bladeCooldown: 0,
				poolCooldown: 0,
				auraCooldown: 0,
				trailCooldown: 0,
			});
		}

		this.state = next;
		this.blades.length = 0;
		this.ravens.length = 0;
		this.particleEvictIdx = 0;
		this.textEvictIdx = 0;
		this.scorchEvictIdx = 0;
		this.novaEvictIdx = 0;
		this.spatial.clear();
		this.syncDerivedSkillStats(true);
		this.hudBuildVersion += 1;
		this.showBanner(`Starting Weapon · ${SKILL_DEFS[starter].name}`, 2.4);
	}

	private applyEvolution(weaponId: WeaponId, callbacks: SimCallbacks): void {
		const s = this.state;
		const def = SKILL_DEFS[weaponId];
		if (!def.evolution || s.evolved[weaponId]) return;

		s.evolved[weaponId] = true;
		this.hudBuildVersion += 1;
		s.player.score += 300;
		if (s.player.score > s.bestScore) {
			s.bestScore = s.player.score;
			callbacks.onBestScore?.(s.bestScore);
		}
		this.spawnParticles(s.player.x, s.player.y, def.evolution.color, 26, 170);
		this.spawnParticles(s.player.x, s.player.y, def.evolution.accent, 16, 120);
		this.addShake(5, 0.2);
		callbacks.onEvolutionSound?.();
		this.showBanner(`EVOLVED · ${def.evolution.name}!`, 2.8);
	}

	/**
	 * Opens a Vampire Survivors–style Treasure Chest gamble (1, 3, or 5 rewards scaled by Luck).
	 * Weapon Evolutions are exclusively unlocked here and always take priority in the first slot(s).
	 * When the build is fully maxed with no evolutions or upgrades left (score/gold only),
	 * auto-collects rewards seamlessly in-world without pausing or rolling the chest modal.
	 */
	openTreasureChest(callbacks: SimCallbacks = {}, forcedTier?: 1 | 3 | 5): ChestReveal | null {
		const s = this.state;
		const p = s.player;

		const roll = Math.random();
		const p5 = Math.min(0.2, 0.06 * this.luckMult);
		const p3 = Math.min(0.42, 0.22 * this.luckMult);
		const tier: 1 | 3 | 5 = forcedTier ?? (roll < p5 ? 5 : roll < p5 + p3 ? 3 : 1);

		const items: ChestRewardItem[] = [];
		let hasEvolution = false;
		let hasUpgrade = false;
		let bonusScore = tier === 5 ? 1000 : tier === 3 ? 500 : 200;
		const bonusRerolls = tier === 5 ? 1 : 0;
		let extraHeal = 0;

		if (bonusRerolls > 0) {
			s.rerolls += bonusRerolls;
		}

		// 1. Prioritize eligible Weapon Evolutions first!
		const eligibleEvos = getEligibleEvolutions(s.skills, s.evolved);
		for (let i = 0; i < eligibleEvos.length && items.length < tier; i += 1) {
			const wId = eligibleEvos[i];
			const def = SKILL_DEFS[wId];
			if (!def.evolution) continue;
			this.applyEvolution(wId, callbacks);
			hasEvolution = true;
			items.push({
				kind: "evolution",
				skillId: wId,
				title: def.evolution.name,
				subtitle: `Evolved · ${def.name}`,
				accent: def.evolution.color,
				isEvolved: true,
			});
		}

		// 2. Fill remaining slots by upgrading owned non-maxed skills (or Sovereign Gold if all maxed)
		while (items.length < tier) {
			const upgradable: SkillId[] = [];
			for (let i = 0; i < ALL_SKILL_IDS.length; i += 1) {
				const id = ALL_SKILL_IDS[i];
				const lv = s.skills[id] ?? 0;
				if (lv > 0 && lv < SKILL_DEFS[id].maxLevel) {
					upgradable.push(id);
				}
			}

			if (upgradable.length > 0) {
				const chosenId = upgradable[Math.floor(Math.random() * upgradable.length)];
				const def = SKILL_DEFS[chosenId];
				const prevLv = s.skills[chosenId] ?? 0;
				const nextLv = Math.min(def.maxLevel, prevLv + 1);
				s.skills[chosenId] = nextLv;
				hasUpgrade = true;

				if (chosenId === "vitalHeart") {
					const vStats = getVitalHeartStats(nextLv);
					p.maxHp = getPlayerMaxHp(p.level, nextLv);
					extraHeal += vStats.instantHeal;
				}

				items.push({
					kind: "upgrade",
					skillId: chosenId,
					title: def.name,
					subtitle: nextLv >= def.maxLevel ? `Lv ${prevLv} → MAX` : `Lv ${prevLv} → ${nextLv}`,
					accent: def.color,
					fromLevel: prevLv,
					toLevel: nextLv,
					isEvolved: false,
				});
			} else {
				bonusScore += 250;
				extraHeal += 10;
				items.push({
					kind: "gold",
					title: "Sovereign Gold",
					subtitle: "+250 Score · +10 HP",
					accent: "#fcd36a",
				});
			}
		}

		const baseHeal = Math.round(p.maxHp * (hasEvolution ? 0.14 : 0.11));
		const hpBefore = p.hp;
		p.hp = Math.min(p.maxHp, p.hp + baseHeal + extraHeal);
		const healed = Math.round(p.hp - hpBefore);

		p.score += bonusScore;
		if (p.score > s.bestScore) {
			s.bestScore = p.score;
			callbacks.onBestScore?.(s.bestScore);
		}

		this.syncDerivedSkillStats(true);
		this.hudBuildVersion += 1;

		// Late-game QoL: if a chest only grants score/heal/reroll (no evolutions or skill upgrades),
		// auto-collect it seamlessly in-world instead of interrupting combat with a roulette modal.
		if (!hasEvolution && !hasUpgrade) {
			this.spawnParticles(p.x, p.y, "#fde047", tier === 5 ? 24 : 16, 130);
			this.addText(
				p.x,
				p.y - 24,
				`+${bonusScore} SCORE${healed > 0 ? ` · +${healed} HP` : ""}`,
				"#fde047",
				true,
			);
			if (bonusRerolls > 0) {
				this.addText(p.x, p.y - 42, `+${bonusRerolls} REROLL`, "#f59e0b", true);
			}
			callbacks.onChestSound?.();
			const tierPrefix = tier === 5 ? "5× Gold Chest" : tier === 3 ? "3× Gold Chest" : "Gold Chest";
			const parts = [`+${bonusScore} Score`];
			if (healed > 0) parts.push(`+${healed} HP`);
			if (bonusRerolls > 0) parts.push(`+${bonusRerolls} Reroll`);
			this.showBanner(`${tierPrefix} · ${parts.join(" · ")}`, 2.0);
			return null;
		}

		const reveal: ChestReveal = {
			id: s.nextId++,
			tier,
			items,
			healed,
			bonusScore,
			bonusRerolls,
			hasEvolution,
		};
		s.chestReveal = reveal;
		s.phase = "chest";
		callbacks.onPhaseChange?.();
		return reveal;
	}

	/** Closes the Treasure Chest gamble modal and resumes (or opens any queued chest / level-up). */
	collectChestReveal(callbacks: SimCallbacks = {}): void {
		const s = this.state;
		if (s.phase !== "chest") return;
		s.chestReveal = null;
		s.phase = "playing";

		while (s.pendingChests > 0) {
			s.pendingChests -= 1;
			if (this.openTreasureChest(callbacks)) return;
		}
		this.openNextDraftOrResume(callbacks);
	}

	private applySkillLevelUp(skillId: SkillId): number {
		const s = this.state;
		const prev = s.skills[skillId] ?? 0;
		const next = Math.min(SKILL_DEFS[skillId].maxLevel, prev + 1);
		s.skills[skillId] = next;

		if (skillId === "vitalHeart") {
			const stats = getVitalHeartStats(next);
			s.player.maxHp = getPlayerMaxHp(s.player.level, next);
			s.player.hp = Math.min(s.player.maxHp, s.player.hp + stats.instantHeal);
		}

		// Drop an immediate welcome puff when first unlocking Nightshade Trail
		if (skillId === "venomTrail" && prev === 0) {
			const vStats = getVenomTrailStats(1, false);
			this.pushGroundPool(
				"venom",
				s.player.x,
				s.player.y,
				vStats.poolRadius * this.areaMult,
				vStats.poolDps,
				vStats.poolDuration * this.durationMult,
				vStats.slowFactor,
			);
		}

		this.syncDerivedSkillStats(true);
		this.hudBuildVersion += 1;
		return next;
	}

	openNextDraftOrResume(callbacks: SimCallbacks = {}): void {
		const s = this.state;
		while (s.pendingLevelUps > 0) {
			const choices = buildDraftChoices(s.skills, s.player.level, s.evolved, s.banned);
			if (choices.length === 0) {
				// All slotted skills maxed: auto-collect repeatable mastery bonus without interrupting combat!
				const count = s.pendingLevelUps;
				s.pendingLevelUps = 0;
				const healAmt = 22 * count;
				const scoreAmt = 250 * count;
				s.player.hp = Math.min(s.player.maxHp, s.player.hp + healAmt);
				s.player.score += scoreAmt;
				if (s.player.score > s.bestScore) {
					s.bestScore = s.player.score;
					callbacks.onBestScore?.(s.bestScore);
				}
				this.spawnParticles(s.player.x, s.player.y, "#fde047", 10, 95);
				this.showBanner(`Build Maxed · +${healAmt} HP & +${scoreAmt} Score`, 2.0);
				break;
			}

			// Late-game QoL: if only 1 unique upgrade option remains, auto-collect it seamlessly instead of pausing!
			const allSame = choices.every((c) => c.id === choices[0].id);
			if (choices.length === 1 || allSame) {
				s.pendingLevelUps -= 1;
				const only = choices[0];
				const next = this.applySkillLevelUp(only.id);
				const def = SKILL_DEFS[only.id];
				this.spawnParticles(s.player.x, s.player.y, def.color, 12, 110);
				this.addText(
					s.player.x,
					s.player.y - 24,
					`${def.name} Lv ${next}`,
					def.accent,
					next >= def.maxLevel,
				);
				callbacks.onLevelUpSound?.();
				this.showBanner(
					`Auto-Upgraded · ${def.name} Lv ${next}${next >= def.maxLevel ? " · MAX!" : ""}`,
					2.0,
				);
				continue;
			}

			s.pendingLevelUps -= 1;
			s.draftChoices = choices;
			s.phase = "levelUp";
			callbacks.onLevelUpSound?.();
			callbacks.onPhaseChange?.();
			return;
		}
		s.draftChoices = [];
		s.phase = "playing";
		callbacks.onPhaseChange?.();
	}

	/** Spends 1 Reroll charge to draw a fresh hand of choices (prefers unseen skills). */
	rerollDraft(callbacks: SimCallbacks = {}): boolean {
		const s = this.state;
		if (s.phase !== "levelUp" || s.rerolls <= 0) return false;
		if (!canRerollDraft(s.skills, s.evolved, s.banned, s.draftChoices)) return false;

		const exclude = new Set<SkillId>(s.draftChoices.map((c) => c.id));
		const nextChoices = buildDraftChoices(s.skills, s.player.level, s.evolved, s.banned, exclude);
		if (nextChoices.length === 0) return false;

		s.rerolls -= 1;
		s.draftChoices = nextChoices;
		callbacks.onRerollSound?.();
		callbacks.onPhaseChange?.();
		return true;
	}

	/** Spends 1 Skip charge to pass on this draft for +20% next-level XP & +12 HP. */
	skipDraft(callbacks: SimCallbacks = {}): boolean {
		const s = this.state;
		if (s.phase !== "levelUp" || s.skips <= 0) return false;

		s.skips -= 1;
		const p = s.player;
		const maxSafeXp = Math.max(0, Math.floor(p.xpToNext - p.xp - 1));
		const xpGain = Math.min(Math.max(1, Math.round(p.xpToNext * 0.2)), maxSafeXp);
		if (xpGain > 0) p.xp += xpGain;

		const hpBefore = p.hp;
		p.hp = Math.min(p.maxHp, p.hp + 8);
		const healed = Math.round(p.hp - hpBefore);

		callbacks.onSkipSound?.();
		this.showBanner(
			healed > 0 ? `Skipped · +${xpGain} XP & +${healed} HP` : `Skipped · +${xpGain} XP`,
			1.8,
		);
		this.openNextDraftOrResume(callbacks);
		return true;
	}

	/** Spends 1 Banish charge to permanently remove a non-evolution skill from this run's pool. */
	banishDraftChoice(choice: DraftChoice, callbacks: SimCallbacks = {}): boolean {
		const s = this.state;
		if (s.phase !== "levelUp" || s.banishes <= 0 || choice.isEvolution) return false;
		if (!s.draftChoices.some((c) => c.id === choice.id && !c.isEvolution)) return false;

		s.banned[choice.id] = true;
		s.banishes -= 1;
		this.hudBuildVersion += 1;
		callbacks.onBanishSound?.();
		this.showBanner(`Banished · ${SKILL_DEFS[choice.id].name}`, 2.0);
		this.openNextDraftOrResume(callbacks);
		return true;
	}

	selectDraftChoice(choice: DraftChoice, callbacks: SimCallbacks = {}): void {
		const s = this.state;
		if (s.phase !== "levelUp") return;

		if (choice.isEvolution) {
			this.applyEvolution(choice.id as WeaponId, callbacks);
			this.syncDerivedSkillStats();
			this.openNextDraftOrResume(callbacks);
			return;
		}

		const next = this.applySkillLevelUp(choice.id);
		callbacks.onSelectSkillSound?.();
		this.showBanner(`${SKILL_DEFS[choice.id].name} Lv ${next}${next === 5 ? " · MAX!" : ""}`, 1.8);
		this.openNextDraftOrResume(callbacks);
	}

	computeBlades(): BladePos[] {
		const s = this.state;
		const lv = s.skills.solarBlades ?? 0;
		if (lv <= 0) {
			this.blades.length = 0;
			return this.blades;
		}
		const evolved = Boolean(s.evolved.solarBlades);
		const stats = getSolarBladesStats(lv, evolved);
		const count = stats.count + this.bonusAmount;
		while (this.blades.length < count) {
			this.blades.push({ x: 0, y: 0, angle: 0, evolved: false });
		}
		this.blades.length = count;
		const px = s.player.x;
		const py = s.player.y;
		const baseAngle = s.bladeAngle;
		const radius = stats.radius * this.areaMult;
		const stepAng = TAU / count;
		for (let i = 0; i < count; i += 1) {
			const a = baseAngle + i * stepAng;
			const slot = this.blades[i];
			slot.x = px + Math.cos(a) * radius;
			slot.y = py + Math.sin(a) * radius;
			slot.angle = a;
			slot.evolved = evolved;
		}
		return this.blades;
	}

	computeRavens(): RavenPos[] {
		const s = this.state;
		const lv = s.skills.duskFamiliar ?? 0;
		if (lv <= 0) {
			this.ravens.length = 0;
			return this.ravens;
		}
		const evolved = Boolean(s.evolved.duskFamiliar);
		const stats = getDuskFamiliarStats(lv, evolved);
		const count = stats.birds;
		while (this.ravens.length < count) {
			this.ravens.push({ x: 0, y: 0, facingX: 1, solar: false });
		}
		this.ravens.length = count;
		const px = s.player.x;
		const py = s.player.y - 16;
		const r = stats.orbitRadius;
		for (let i = 0; i < count; i += 1) {
			const a = s.ravenAngle + i * Math.PI;
			const slot = this.ravens[i];
			slot.x = px + Math.cos(a) * r;
			slot.y = py + Math.sin(a) * (r * 0.65);
			slot.facingX = -Math.sin(a) >= 0 ? 1 : -1;
			slot.solar = evolved && i === 0;
		}
		return this.ravens;
	}

	private pushGroundPool(
		kind: GroundPool["kind"],
		x: number,
		y: number,
		radius: number,
		dps: number,
		life: number,
		slowFactor: number,
		burstTimer = 0,
	): void {
		const pools = this.state.pools;
		if (pools.length >= MAX_POOLS) {
			// Evict oldest trail puddle first so flask pools aren't starved (O(1) swap-remove + reuse)
			let evictIdx = 0;
			for (let i = 0; i < pools.length; i += 1) {
				if (pools[i].kind === "venom" || pools[i].kind === "abyssalMire") {
					evictIdx = i;
					break;
				}
			}
			const reused = pools[evictIdx];
			reused.kind = kind;
			reused.x = x;
			reused.y = y;
			reused.radius = radius;
			reused.dps = dps;
			reused.life = life;
			reused.maxLife = life;
			reused.slowFactor = slowFactor;
			reused.seed = Math.random() * 100;
			reused.burstTimer = burstTimer;
			return;
		}
		const pool = this.groundPoolPool.pop();
		if (pool) {
			pool.kind = kind;
			pool.x = x;
			pool.y = y;
			pool.radius = radius;
			pool.dps = dps;
			pool.life = life;
			pool.maxLife = life;
			pool.slowFactor = slowFactor;
			pool.seed = Math.random() * 100;
			pool.burstTimer = burstTimer;
			pools.push(pool);
		} else {
			pools.push({
				kind,
				x,
				y,
				radius,
				dps,
				life,
				maxLife: life,
				slowFactor,
				seed: Math.random() * 100,
				burstTimer,
			});
		}
	}

	private pushNova(
		x: number,
		y: number,
		radius: number,
		maxRadius: number,
		color: string,
		life: number,
		kind: NovaWave["kind"],
	): void {
		const novas = this.state.novas;
		if (novas.length >= MAX_NOVAS) {
			const idx = this.novaEvictIdx % novas.length;
			this.novaEvictIdx = (idx + 1) % MAX_NOVAS;
			const n = novas[idx];
			n.x = x;
			n.y = y;
			n.radius = radius;
			n.maxRadius = maxRadius;
			n.color = color;
			n.life = life;
			n.maxLife = life;
			n.kind = kind;
			return;
		}
		const n = this.novaPool.pop();
		if (n) {
			n.x = x;
			n.y = y;
			n.radius = radius;
			n.maxRadius = maxRadius;
			n.color = color;
			n.life = life;
			n.maxLife = life;
			n.kind = kind;
			novas.push(n);
		} else {
			novas.push({ x, y, radius, maxRadius, color, life, maxLife: life, kind });
		}
	}

	private pushHazard(
		kind: HazardZone["kind"],
		x: number,
		y: number,
		casterX: number,
		casterY: number,
		radius: number,
		damage: number,
		timer: number,
		enemySplashDamage?: number,
	): void {
		const hazards = this.state.hazards;
		if (hazards.length >= MAX_HAZARDS) {
			if (kind === "cinderBlast") {
				// Reuse the oldest cinderBlast instead of starving or evicting boss sigils
				let evictIdx = -1;
				for (let i = 0; i < hazards.length; i += 1) {
					if (hazards[i].kind === "cinderBlast") {
						evictIdx = i;
						break;
					}
				}
				if (evictIdx < 0) return;
				const h = hazards[evictIdx];
				h.kind = kind;
				h.x = x;
				h.y = y;
				h.casterX = casterX;
				h.casterY = casterY;
				h.radius = radius;
				h.damage = damage;
				h.enemySplashDamage = enemySplashDamage;
				h.timer = timer;
				h.maxTimer = timer;
				h.detonated = false;
				h.linger = 0;
				return;
			}
		}
		const h = this.hazardPool.pop();
		if (h) {
			h.kind = kind;
			h.x = x;
			h.y = y;
			h.casterX = casterX;
			h.casterY = casterY;
			h.radius = radius;
			h.damage = damage;
			h.enemySplashDamage = enemySplashDamage;
			h.timer = timer;
			h.maxTimer = timer;
			h.detonated = false;
			h.linger = 0;
			hazards.push(h);
		} else {
			hazards.push({
				kind,
				x,
				y,
				casterX,
				casterY,
				radius,
				damage,
				enemySplashDamage,
				timer,
				maxTimer: timer,
				detonated: false,
				linger: 0,
			});
		}
	}

	private pushWhipSlash(
		x: number,
		y: number,
		dirX: 1 | -1,
		width: number,
		height: number,
		evolved: boolean,
		life: number,
	): void {
		const slashes = this.state.whipSlashes;
		if (slashes.length >= MAX_WHIP_SLASHES) {
			const w = slashes[0];
			w.x = x;
			w.y = y;
			w.dirX = dirX;
			w.width = width;
			w.height = height;
			w.evolved = evolved;
			w.life = life;
			w.maxLife = life;
			return;
		}
		const w = this.whipSlashPool.pop();
		if (w) {
			w.x = x;
			w.y = y;
			w.dirX = dirX;
			w.width = width;
			w.height = height;
			w.evolved = evolved;
			w.life = life;
			w.maxLife = life;
			slashes.push(w);
		} else {
			slashes.push({ x, y, dirX, width, height, evolved, life, maxLife: life });
		}
	}

	private pushParticle(
		x: number,
		y: number,
		vx: number,
		vy: number,
		radius: number,
		color: string,
		life: number,
		maxLife: number,
	): void {
		const particles = this.state.particles;
		if (particles.length >= MAX_PARTICLES) {
			const idx = this.particleEvictIdx % particles.length;
			this.particleEvictIdx = (idx + 1) % MAX_PARTICLES;
			const pt = particles[idx];
			pt.x = x;
			pt.y = y;
			pt.vx = vx;
			pt.vy = vy;
			pt.radius = radius;
			pt.color = color;
			pt.life = life;
			pt.maxLife = maxLife;
			return;
		}
		const pt = this.particlePool.pop();
		if (pt) {
			pt.x = x;
			pt.y = y;
			pt.vx = vx;
			pt.vy = vy;
			pt.radius = radius;
			pt.color = color;
			pt.life = life;
			pt.maxLife = maxLife;
			particles.push(pt);
		} else {
			particles.push({ x, y, vx, vy, radius, color, life, maxLife });
		}
	}

	spawnParticles(x: number, y: number, color: string, count: number, speed = 110): void {
		for (let i = 0; i < count; i += 1) {
			const a = Math.random() * TAU;
			const spd = (0.35 + Math.random() * 0.9) * speed;
			this.pushParticle(
				x,
				y,
				Math.cos(a) * spd,
				Math.sin(a) * spd,
				2 + Math.random() * 2.6,
				color,
				0.22 + Math.random() * 0.26,
				0.48,
			);
		}
	}

	private addText(x: number, y: number, text: string, color: string, crit = false): void {
		const texts = this.state.texts;
		const tx = x + (Math.random() - 0.5) * 14;
		const ty = y - 10;
		const vy = crit ? -46 : -34;
		const life = crit ? 0.65 : 0.48;
		if (texts.length >= MAX_TEXTS) {
			const idx = this.textEvictIdx % texts.length;
			this.textEvictIdx = (idx + 1) % MAX_TEXTS;
			const ft = texts[idx];
			ft.x = tx;
			ft.y = ty;
			ft.vy = vy;
			ft.text = text;
			ft.color = color;
			ft.crit = crit;
			ft.life = life;
			ft.maxLife = life;
			return;
		}
		const ft = this.textPool.pop();
		if (ft) {
			ft.x = tx;
			ft.y = ty;
			ft.vy = vy;
			ft.text = text;
			ft.color = color;
			ft.crit = crit;
			ft.life = life;
			ft.maxLife = life;
			texts.push(ft);
		} else {
			texts.push({ x: tx, y: ty, vy, text, color, crit, life, maxLife: life });
		}
	}

	private pushScorch(x: number, y: number, radius: number, color: string): void {
		const scorches = this.state.scorches;
		if (scorches.length >= MAX_SCORCHES) {
			const idx = this.scorchEvictIdx % scorches.length;
			this.scorchEvictIdx = (idx + 1) % MAX_SCORCHES;
			const sc = scorches[idx];
			sc.x = x;
			sc.y = y;
			sc.radius = radius;
			sc.color = color;
			sc.life = 9.5;
			sc.maxLife = 9.5;
			return;
		}
		const sc = this.scorchPool.pop();
		if (sc) {
			sc.x = x;
			sc.y = y;
			sc.radius = radius;
			sc.color = color;
			sc.life = 9.5;
			sc.maxLife = 9.5;
			scorches.push(sc);
		} else {
			scorches.push({ x, y, radius, color, life: 9.5, maxLife: 9.5 });
		}
	}

	private allocProjectile(
		fromPlayer: boolean,
		kind: Projectile["kind"],
		x: number,
		y: number,
		vx: number,
		vy: number,
		radius: number,
		damage: number,
		pierce: number,
		knockback: number,
		color: string,
		life: number,
		poolRadius?: number,
		poolDuration?: number,
		poolDps?: number,
		poolKind?: "blight" | "crucible",
		ax = 0,
		ay = 0,
		splashRadius = 0,
		bonusCrit = 0,
		bouncesLeft = 0,
	): void {
		const s = this.state;
		const proj = this.projectilePool.pop();
		if (proj) {
			proj.id = s.nextId++;
			proj.fromPlayer = fromPlayer;
			proj.kind = kind;
			proj.x = x;
			proj.y = y;
			proj.vx = vx;
			proj.vy = vy;
			proj.ax = ax;
			proj.ay = ay;
			proj.splashRadius = splashRadius;
			proj.bonusCrit = bonusCrit;
			proj.returned = false;
			proj.bouncesLeft = bouncesLeft;
			proj.radius = radius;
			proj.damage = damage;
			proj.pierce = pierce;
			proj.knockback = knockback;
			proj.color = color;
			proj.life = life;
			proj.maxLife = life;
			proj.hitCount = 0;
			proj.hitId0 = 0;
			proj.hitId1 = 0;
			proj.hitId2 = 0;
			if (proj.extraHitIds) proj.extraHitIds.clear();
			proj.poolRadius = poolRadius;
			proj.poolDuration = poolDuration;
			proj.poolDps = poolDps;
			proj.poolKind = poolKind;
			s.projectiles.push(proj);
		} else {
			s.projectiles.push({
				id: s.nextId++,
				fromPlayer,
				kind,
				x,
				y,
				vx,
				vy,
				ax,
				ay,
				splashRadius,
				bonusCrit,
				returned: false,
				bouncesLeft,
				radius,
				damage,
				pierce,
				knockback,
				color,
				life,
				maxLife: life,
				hitCount: 0,
				hitId0: 0,
				hitId1: 0,
				hitId2: 0,
				poolRadius,
				poolDuration,
				poolDps,
				poolKind,
			});
		}
	}

	private addShake(mag: number, duration = 0.14): void {
		const s = this.state;
		s.shakeMag = Math.max(s.shakeMag, mag);
		s.shakeTime = Math.max(s.shakeTime, duration);
	}

	private hurtPlayer(rawDamage: number, invulnDuration: number, callbacks: SimCallbacks): void {
		const s = this.state;
		const p = s.player;
		if (p.invulnTimer > 0) return;

		// Astral Prism phase-dodge evasion
		if (this.dodgeChance > 0 && Math.random() < this.dodgeChance) {
			p.invulnTimer = 0.28;
			this.addText(p.x, p.y - 20, "DODGE", "#7dd3fc", true);
			this.spawnParticles(p.x, p.y, "#38bdf8", 8, 120);
			callbacks.onDodgeSound?.();
			return;
		}

		const dmg = Math.max(1, Math.round(rawDamage - this.armorFlat));
		p.hp = Math.max(0, p.hp - dmg);
		p.invulnTimer = invulnDuration;
		p.hurtFlash = 1;
		callbacks.onHurtSound?.();
		this.addShake(6, 0.16);
		this.addText(p.x, p.y - 18, `-${dmg}`, "#fb7185", false);

		// Iron Aegis retaliatory thorns blast
		if (this.thornsDamage > 0) {
			const count = this.spatial.collectWithinRadius(
				s.enemies,
				p.x,
				p.y,
				this.thornsRadius,
				this.burstScratch,
				false,
			);
			for (let i = 0; i < count; i += 1) {
				const e = this.burstScratch[i];
				const dx = e.x - p.x;
				const dy = e.y - p.y;
				const d = Math.sqrt(dx * dx + dy * dy) || 1;
				this.damageEnemy(
					e,
					this.thornsDamage,
					(dx / d) * 110,
					(dy / d) * 110,
					false,
					callbacks,
					false,
				);
			}
			this.spawnParticles(p.x, p.y, "#cbd5e1", 10, 140);
		}
	}

	private dropXpGem(x: number, y: number, value: number): void {
		const s = this.state;
		const tier = xpGemTierForValue(value);
		const gem = this.gemPool.pop();
		if (gem) {
			gem.id = s.nextId++;
			gem.x = x;
			gem.y = y;
			gem.value = value;
			gem.tier = tier;
			gem.magnetized = false;
			gem.age = 0;
			s.gems.push(gem);
		} else {
			s.gems.push({
				id: s.nextId++,
				x,
				y,
				value,
				tier,
				magnetized: false,
				age: 0,
			});
		}

		// Smart gem merging if too many gems accumulate on the floor (O(1) swap-remove)
		if (s.gems.length > MAX_GEMS) {
			let mergeIdx = -1;
			let farthestD2 = -1;
			const px = s.player.x;
			const py = s.player.y;
			const lastIdx = s.gems.length - 1;
			for (let i = 0; i < lastIdx; i += 1) {
				const g = s.gems[i];
				if (g.magnetized) continue;
				const dx = g.x - px;
				const dy = g.y - py;
				const d2 = dx * dx + dy * dy;
				if (d2 > farthestD2) {
					farthestD2 = d2;
					mergeIdx = i;
				}
			}
			if (mergeIdx >= 0) {
				const removed = s.gems[mergeIdx];
				s.gems[mergeIdx] = s.gems[lastIdx];
				s.gems.pop();
				let best: XpGem | null = null;
				let bestD2 = Infinity;
				const rx = removed.x;
				const ry = removed.y;
				for (let i = 0; i < s.gems.length; i += 1) {
					const g = s.gems[i];
					const dx = g.x - rx;
					const dy = g.y - ry;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = g;
					}
				}
				if (best) {
					best.value += removed.value;
					best.tier = xpGemTierForValue(best.value);
				}
				this.gemPool.push(removed);
			}
		}
	}

	spawnEnemyAt(kind: EnemyKind, x: number, y: number, elite = false): void {
		const s = this.state;
		const wave = getWaveProfile(s.elapsed);
		if (kind !== "boss" && !elite && s.enemies.length >= wave.maxEnemies) return;

		const stats = computeEnemyStats(kind, s.elapsed, elite, s.endless);
		const reused = this.enemyPool.pop();
		if (reused) {
			reused.id = s.nextId++;
			reused.kind = kind;
			reused.x = x;
			reused.y = y;
			reused.vx = 0;
			reused.vy = 0;
			reused.kbX = 0;
			reused.kbY = 0;
			reused.radius = stats.radius;
			reused.hp = stats.maxHp;
			reused.maxHp = stats.maxHp;
			reused.speed = stats.speed;
			reused.damage = stats.damage;
			reused.xpValue = stats.xpValue;
			reused.elite = elite;
			reused.hitFlash = 0;
			reused.chillTimer = 0;
			reused.curseTimer = 0;
			reused.poisonTimer = 0;
			reused.animPhase = Math.random() * TAU;
			reused.actionTimer = kind === "boss" ? 2.1 : 1.4 + Math.random() * 1.4;
			reused.telegraphTimer = 0;
			reused.dashDirX = 0;
			reused.dashDirY = 0;
			reused.dashTime = 0;
			reused.bossPattern = 0;
			reused.bladeCooldown = 0;
			reused.poolCooldown = 0;
			reused.auraCooldown = 0;
			reused.trailCooldown = 0;
			s.enemies.push(reused);
		} else {
			s.enemies.push({
				id: s.nextId++,
				kind,
				x,
				y,
				vx: 0,
				vy: 0,
				kbX: 0,
				kbY: 0,
				radius: stats.radius,
				hp: stats.maxHp,
				maxHp: stats.maxHp,
				speed: stats.speed,
				damage: stats.damage,
				xpValue: stats.xpValue,
				elite,
				hitFlash: 0,
				chillTimer: 0,
				curseTimer: 0,
				poisonTimer: 0,
				animPhase: Math.random() * TAU,
				actionTimer: kind === "boss" ? 2.1 : 1.4 + Math.random() * 1.4,
				telegraphTimer: 0,
				dashDirX: 0,
				dashDirY: 0,
				dashTime: 0,
				bossPattern: 0,
				bladeCooldown: 0,
				poolCooldown: 0,
				auraCooldown: 0,
				trailCooldown: 0,
			});
		}
	}

	private spawnOutsideViewport(kind: EnemyKind, vp: SimViewport, elite = false): void {
		const s = this.state;
		const halfW = Math.min(vp.width * 0.5 + 36, 490);
		const halfH = Math.min(vp.height * 0.5 + 36, 390);
		const edge = Math.floor(Math.random() * 4);
		let ex = s.player.x;
		let ey = s.player.y;
		if (edge === 0) {
			ex += (Math.random() * 2 - 1) * halfW;
			ey -= halfH;
		} else if (edge === 1) {
			ex += halfW;
			ey += (Math.random() * 2 - 1) * halfH;
		} else if (edge === 2) {
			ex += (Math.random() * 2 - 1) * halfW;
			ey += halfH;
		} else {
			ex -= halfW;
			ey += (Math.random() * 2 - 1) * halfH;
		}
		this.spawnEnemyAt(kind, ex, ey, elite);
	}

	private damageEnemy(
		enemy: EnemyState,
		rawDamage: number,
		kbX: number,
		kbY: number,
		allowCrit: boolean,
		callbacks: SimCallbacks,
		allowDeathBurst = true,
		bonusCrit = 0,
	): boolean {
		const s = this.state;
		if (enemy.hp <= 0) return false;

		const critRate = Math.min(0.95, this.focusCritChance + bonusCrit);
		const isCrit = allowCrit && Math.random() < critRate;
		const curseMult = enemy.curseTimer > 0 ? 1.25 : 1;
		const bossEliteMult = enemy.elite || enemy.kind === "boss" ? this.eliteDmgMult : 1;
		const finalDmg = Math.max(
			1,
			Math.round(
				rawDamage * this.focusDmgMult * curseMult * bossEliteMult * (isCrit ? this.critMult : 1),
			),
		);

		enemy.hp -= finalDmg;
		enemy.hitFlash = 0.1;

		// Dashing chargers, golems, executioners, knights, gargoyles, elites, and bosses resist knockback
		let kbResist = 1;
		if (enemy.kind === "boss") {
			kbResist = 0.05;
		} else if (enemy.kind === "charger" && enemy.dashTime > 0) {
			kbResist = 0.12;
		} else if (enemy.kind === "golem") {
			kbResist = 0.2;
		} else if (enemy.kind === "executioner") {
			kbResist = 0.22;
		} else if (enemy.kind === "knight") {
			kbResist = 0.26;
		} else if (enemy.kind === "gargoyle") {
			kbResist = 0.28;
		} else if (enemy.elite) {
			kbResist = 0.42;
		} else if (enemy.kind === "vampire") {
			kbResist = 0.45;
		} else if (enemy.kind === "bloater") {
			kbResist = 0.55;
		}
		enemy.kbX += kbX * kbResist * this.knockbackMult;
		enemy.kbY += kbY * kbResist * this.knockbackMult;

		this.addText(
			enemy.x,
			enemy.y - enemy.radius * 0.6,
			`${finalDmg}`,
			isCrit ? "#fde047" : enemy.curseTimer > 0 ? "#fda4af" : "#f8fafc",
			isCrit,
		);
		callbacks.onEnemyHitSound?.(isCrit);

		if (enemy.hp <= 0) {
			s.player.kills += 1;
			callbacks.onEnemyDeathSound?.(
				enemy.kind === "boss" ? "boss" : enemy.elite ? "elite" : "normal",
			);

			// Blood Chalice deterministic kill siphon
			if (this.chaliceKillsPerHeal > 0) {
				s.player.chaliceKillAcc += 1;
				if (s.player.chaliceKillAcc >= this.chaliceKillsPerHeal) {
					s.player.chaliceKillAcc = 0;
					if (s.player.hp < s.player.maxHp) {
						s.player.hp = Math.min(s.player.maxHp, s.player.hp + this.chaliceHealAmt);
						this.addText(
							s.player.x,
							s.player.y - 20,
							`+${this.chaliceHealAmt} HP`,
							"#ff7a90",
							false,
						);
					}
				}
			}

			// Evolved Soul Requiem life-drain on cursed kills
			if (s.evolved.crimsonAura && enemy.curseTimer > 0) {
				s.requiemKillAcc += 1;
				if (s.requiemKillAcc >= this.requiemHealEveryKills) {
					s.requiemKillAcc = 0;
					if (s.player.hp < s.player.maxHp) {
						s.player.hp = Math.min(s.player.maxHp, s.player.hp + 2);
						this.addText(s.player.x, s.player.y - 24, "+2 HP", "#e879f9", false);
						this.spawnParticles(s.player.x, s.player.y, "#c084fc", 5, 65);
					}
				}
			}

			// Evolved Abyssal Mire toxic detonation when poisoned foes die!
			if (allowDeathBurst && s.evolved.venomTrail && enemy.poisonTimer > 0) {
				const burstR = this.mireBurstRadius * this.areaMult;
				this.pushNova(enemy.x, enemy.y, 10, burstR, "#f43f8e", 0.26, "venomBurst");
				this.spawnParticles(enemy.x, enemy.y, "#f43f8e", 8, 135);
				this.spawnParticles(enemy.x, enemy.y, "#fde047", 4, 95);
				callbacks.onExplosionSound?.(false);
				const nearby = this.spatial.collectWithinRadius(
					s.enemies,
					enemy.x,
					enemy.y,
					burstR,
					this.deathBurstScratch,
					false,
				);
				for (let bi = 0; bi < nearby; bi += 1) {
					const other = this.deathBurstScratch[bi];
					if (other.id === enemy.id || other.hp <= 0) continue;
					this.damageEnemy(other, this.mireBurstDamage, 0, 0, false, callbacks, false);
				}
			}

			// Cinder Husk (bloater) leaves a telegraphed volatile molten core that erupts after 0.72s!
			if (enemy.kind === "bloater") {
				this.pushHazard(
					"cinderBlast",
					enemy.x,
					enemy.y,
					enemy.x,
					enemy.y,
					enemy.elite ? 58 : 48,
					Math.round(enemy.damage * 1.25),
					0.72,
					Math.round(enemy.maxHp * 0.45),
				);
			}

			const pts =
				enemy.kind === "boss"
					? 800
					: enemy.elite
						? 140
						: enemy.kind === "golem"
							? 60
							: enemy.kind === "executioner"
								? 55
								: enemy.kind === "vampire" || enemy.kind === "gargoyle"
									? 45
									: enemy.kind === "knight" ||
										  enemy.kind === "necromancer" ||
										  enemy.kind === "bloater"
										? 40
										: 20;
			s.player.score += pts;
			if (s.player.score > s.bestScore) {
				s.bestScore = s.player.score;
				callbacks.onBestScore?.(s.bestScore);
			}

			const deathColor =
				enemy.kind === "boss"
					? "#d9485b"
					: enemy.poisonTimer > 0
						? "#a855f7"
						: enemy.kind === "wraith"
							? "#8cd9f0"
							: enemy.kind === "bloater"
								? "#f97316"
								: enemy.kind === "knight"
									? "#cbd5e1"
									: enemy.kind === "gargoyle"
										? "#7c88a3"
										: enemy.kind === "vampire"
											? "#e63956"
											: enemy.kind === "executioner"
												? "#b82e3d"
												: enemy.kind === "necromancer"
													? "#c084fc"
													: enemy.kind === "spitter"
														? "#62c96b"
														: enemy.kind === "charger"
															? "#d97a38"
															: enemy.kind === "golem"
																? "#e5b85c"
																: enemy.kind === "ghoul"
																	? "#d8d1c2"
																	: "#b83649";
			this.spawnParticles(
				enemy.x,
				enemy.y,
				deathColor,
				enemy.kind === "boss" ? 32 : enemy.elite ? 14 : 7,
				enemy.kind === "boss" ? 210 : 120,
			);

			// Subtle charred/crimson ground mark on the flagstones
			this.pushScorch(
				enemy.x,
				enemy.y + enemy.radius * 0.55,
				enemy.kind === "boss" ? 24 : enemy.kind === "golem" ? 15 : 9,
				enemy.poisonTimer > 0 ? "#241133" : enemy.kind === "spitter" ? "#1d3826" : "#24111a",
			);

			this.dropXpGem(enemy.x, enemy.y, enemy.xpValue);

			// Guaranteed Golden Chest from Bosses & Elites! Bosses also award +1 Reroll!
			if (enemy.kind === "boss" || enemy.elite) {
				s.pickups.push({
					id: s.nextId++,
					x: enemy.x + 12,
					y: enemy.y,
					kind: "chest",
					age: 0,
				});
				if (enemy.kind === "boss") {
					s.rerolls += 1;
					this.addText(enemy.x, enemy.y - 24, "+1 Reroll", "#fcd36a", true);
				}
				this.addShake(enemy.kind === "boss" ? 9 : 4, 0.22);

				// Defeating the 7:00 Final Overlord triggers Victory (with Endless option!)
				if (enemy.kind === "boss" && s.elapsed >= VICTORY_BOSS_TIME - 5 && !s.victoryTriggered) {
					s.victoryTriggered = true;
					s.phase = "victory";
					callbacks.onVictorySound?.();
					callbacks.onPhaseChange?.();
				}
			} else if (Math.random() < 0.011 * this.luckMult) {
				let groundDropCount = 0;
				for (let pi = 0; pi < s.pickups.length; pi += 1) {
					const k = s.pickups[pi].kind;
					if (k === "heart" || k === "magnet") groundDropCount += 1;
				}
				if (groundDropCount < 28) {
					s.pickups.push({
						id: s.nextId++,
						x: enemy.x,
						y: enemy.y,
						kind: Math.random() < 0.72 ? "heart" : "magnet",
						age: 0,
					});
				}
			}
		}
		return isCrit;
	}

	step(dt: number, input: SimInput, vp: SimViewport, callbacks: SimCallbacks = {}): void {
		const s = this.state;
		s.clock += dt;

		if (s.bannerTimer > 0) {
			s.bannerTimer = Math.max(0, s.bannerTimer - dt);
			if (s.bannerTimer === 0) s.banner = null;
		}

		if (s.shakeTime > 0) {
			s.shakeTime = Math.max(0, s.shakeTime - dt);
			if (s.shakeTime === 0) s.shakeMag = 0;
		}

		if (s.auraPulseFlash > 0) {
			s.auraPulseFlash = Math.max(0, s.auraPulseFlash - dt * 3.8);
		}

		if (s.phase !== "playing") {
			this.computeBlades();
			this.computeRavens();
			return;
		}

		this.syncDerivedSkillStats();
		s.elapsed += dt;
		const p = s.player;
		p.invulnTimer = Math.max(0, p.invulnTimer - dt);
		p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3.5);

		// Passive HP regen from Vital Heart
		if (this.regenPerSec > 0 && p.hp < p.maxHp) {
			p.hp = Math.min(p.maxHp, p.hp + this.regenPerSec * dt);
		}

		// 1. Player Movement
		let moveX = input.moveX;
		let moveY = input.moveY;
		const magSq = moveX * moveX + moveY * moveY;
		const mag = magSq > 0 ? Math.sqrt(magSq) : 0;
		if (mag > 1) {
			moveX /= mag;
			moveY /= mag;
		}

		const moveSpeed = this.moveSpeed;
		const targetVx = moveX * moveSpeed;
		const targetVy = moveY * moveSpeed;
		const accelRate = mag > 0.05 ? 21 : 25;
		const velBlend = 1 - Math.exp(-dt * accelRate);
		p.vx += (targetVx - p.vx) * velBlend;
		p.vy += (targetVy - p.vy) * velBlend;
		if (mag <= 0.05 && p.vx * p.vx + p.vy * p.vy < 9) {
			p.vx = 0;
			p.vy = 0;
		}

		const prevX = p.x;
		const prevY = p.y;
		p.x += p.vx * dt;
		p.y += p.vy * dt;
		const mdx = p.x - prevX;
		const mdy = p.y - prevY;
		const movedDist = Math.sqrt(mdx * mdx + mdy * mdy);

		const curSpeed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
		if (mag > 0.08) {
			p.facingAngle = Math.atan2(moveY, moveX);
			if (Math.abs(moveX) > 0.12) {
				p.facingX = moveX < 0 ? -1 : 1;
			}
		} else if (curSpeed > 18) {
			p.facingAngle = Math.atan2(p.vy, p.vx);
		}

		const invMoveSpeed = 1 / Math.max(1, moveSpeed);
		const targetLean = clamp(p.vx * invMoveSpeed, -1, 1) * 0.075;
		p.leanAngle += (targetLean - p.leanAngle) * (1 - Math.exp(-dt * 14));

		if (curSpeed > 16) {
			const speedRatio = clamp(curSpeed * invMoveSpeed, 0.25, 1.35);
			p.walkCycle += dt * 11.5 * speedRatio;
			p.stepDustAcc += dt * speedRatio;
			if (p.stepDustAcc >= 0.24) {
				p.stepDustAcc = 0;
				this.pushParticle(
					p.x - (p.vx / curSpeed) * 6 + (Math.random() - 0.5) * 6,
					p.y + p.radius * 0.85,
					-p.vx * 0.12 + (Math.random() - 0.5) * 18,
					-p.vy * 0.12 - 8 - Math.random() * 10,
					1.8,
					"#5b556b",
					0.24,
					0.24,
				);
			}
		} else {
			p.stepDustAcc = 0;
		}

		// Nightshade Trail / Abyssal Mire: drops purple venom puddles behind your footsteps while moving!
		const trailLv = s.skills.venomTrail ?? 0;
		if (trailLv > 0 && movedDist > 0.05) {
			const evolvedTrail = Boolean(s.evolved.venomTrail);
			const tStats = getVenomTrailStats(trailLv, evolvedTrail);
			p.trailDistAcc += movedDist;
			if (p.trailDistAcc >= tStats.dropDistance) {
				p.trailDistAcc -= tStats.dropDistance;
				const backX = curSpeed > 1 ? -(p.vx / curSpeed) * 10 : 0;
				const backY = curSpeed > 1 ? -(p.vy / curSpeed) * 10 : 0;
				this.pushGroundPool(
					evolvedTrail ? "abyssalMire" : "venom",
					p.x + backX + (Math.random() - 0.5) * 6,
					p.y + 8 + backY + (Math.random() - 0.5) * 6,
					tStats.poolRadius * this.areaMult,
					tStats.poolDps,
					tStats.poolDuration * this.durationMult,
					tStats.slowFactor,
				);
				this.pushParticle(
					p.x + backX,
					p.y + 8 + backY,
					(Math.random() - 0.5) * 28,
					-12 - Math.random() * 20,
					2.2,
					evolvedTrail ? "#f43f8e" : "#a855f7",
					0.36,
					0.36,
				);
			}
		}

		// Smooth spring-damped camera follow with subtle directional lead
		const leadX = p.vx * invMoveSpeed * 16;
		const leadY = p.vy * invMoveSpeed * 11;
		const targetCamX = p.x + leadX - vp.width * 0.5;
		const targetCamY = p.y + leadY - vp.height * 0.5;
		const camBlend = 1 - Math.exp(-dt * 10.5);
		s.camX += (targetCamX - s.camX) * camBlend;
		s.camY += (targetCamY - s.camY) * camBlend;

		// 2. Structured 7-Minute Vampire-Survivors Chapter Director
		const wave = getWaveProfile(s.elapsed);
		if (wave.waveIndex !== s.lastWaveIndex) {
			s.lastWaveIndex = wave.waveIndex;
			this.showBanner(wave.title, 2.5);
		}
		s.spawnAcc += dt * wave.spawnRate * this.spawnRateMult;
		while (s.spawnAcc >= 1) {
			s.spawnAcc -= 1;
			const kind = pickWaveEnemyKind(wave, Math.random());
			this.spawnOutsideViewport(kind, vp, false);
		}

		// Scheduled Elite Mini-Bosses matched to the current minute's mob spotlight!
		s.eliteTimer -= dt;
		if (s.eliteTimer <= 0) {
			s.eliteTimer = wave.eliteInterval;
			const elitePool: EnemyKind[] =
				s.elapsed < 60
					? ["ghoul"]
					: s.elapsed < 120
						? ["wraith", "ghoul"]
						: s.elapsed < 180
							? ["charger", "spitter", "gargoyle"]
							: s.elapsed < 240
								? ["knight", "bloater", "vampire"]
								: s.elapsed < 300
									? ["golem", "necromancer", "executioner", "vampire"]
									: ["knight", "vampire", "executioner", "bloater", "necromancer", "golem"];
			const eliteKind = elitePool[Math.floor(Math.random() * elitePool.length)];
			this.spawnOutsideViewport(eliteKind, vp, true);
			callbacks.onEliteAlertSound?.();
			this.showBanner("Gilded Elite Spotted!", 1.8);
		}

		// Periodic encircling Swarm Ring matched to the current minute's theme!
		s.ringTimer -= dt;
		if (s.ringTimer <= 0) {
			s.ringTimer = clamp(42 - s.elapsed * 0.035, 22, 42);
			const count = clamp(12 + Math.floor(s.elapsed / 42), 12, 22);
			const ringR = Math.max(vp.width, vp.height) * 0.62 + 45;
			for (let i = 0; i < count; i += 1) {
				const a = (i / count) * TAU;
				const ringKind: EnemyKind =
					s.elapsed >= 300
						? i % 4 === 0
							? "knight"
							: i % 4 === 2
								? "bloater"
								: "charger"
						: s.elapsed >= 180
							? i % 3 === 0
								? "knight"
								: "bloater"
							: s.elapsed >= 120
								? i % 3 === 0
									? "charger"
									: "wraith"
								: s.elapsed >= 60
									? "wraith"
									: i % 3 === 0
										? "ghoul"
										: "swarmer";
				this.spawnEnemyAt(ringKind, p.x + Math.cos(a) * ringR, p.y + Math.sin(a) * ringR);
			}
			this.showBanner(
				s.elapsed >= 300
					? "Crimson Siege Encirclement!"
					: s.elapsed >= 180
						? "Iron & Cinder Phalanx!"
						: s.elapsed >= 60
							? "Phantom Ring Closing In!"
							: "Crypt Swarm Closing In!",
				1.8,
			);
		}

		// Timed Boss Spawns (1:45, 3:30, 5:15, 7:00 Final Overlord, then every 60s in Endless)
		const nextBossTime =
			s.nextBossIdx < BOSS_INTERVALS.length ? BOSS_INTERVALS[s.nextBossIdx] : s.nextEndlessBossAt;
		if (s.elapsed >= nextBossTime) {
			if (s.nextBossIdx < BOSS_INTERVALS.length) {
				s.nextBossIdx += 1;
			} else {
				s.nextEndlessBossAt += 60;
			}
			this.spawnOutsideViewport("boss", vp);
			callbacks.onBossHornSound?.();
			this.showBanner(
				s.elapsed >= VICTORY_BOSS_TIME - 5 && !s.endless
					? "Final Overlord Awakens!"
					: "Dread Warden Approaches!",
				2.6,
			);
			this.addShake(5, 0.3);
		}

		// Build reusable zero-allocation spatial hash ONCE per tick for all weapon, pool, projectile & AI queries!
		const enemies = s.enemies;
		const spatial = this.spatial;
		spatial.rebuild(enemies);
		const invCell = spatial.invCellSize;
		const nextIdx = spatial.nextIdx;
		const maxEnemyR = spatial.maxRadius;
		const cdMult = this.cooldownMult;
		const areaMult = this.areaMult;

		// 3. Auto-Firing Weapons (all spatial-indexed!)
		// 3a. Arc Bolt / Astral Barrage
		const boltLv = s.skills.arcBolt ?? 0;
		if (boltLv > 0) {
			s.boltTimer -= dt;
			if (s.boltTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.arcBolt);
				const stats = getArcBoltStats(boltLv, evolved);
				const nearest = spatial.findNearest(enemies, p.x, p.y, evolved ? 500 : 440);
				if (nearest) {
					s.boltTimer = stats.cooldown * cdMult;
					const baseAng = Math.atan2(nearest.y - p.y, nearest.x - p.x);
					const boltColor = evolved ? "#fde047" : boltLv === 5 ? "#8cd9f0" : "#67c6e3";
					const count = stats.count + this.bonusAmount;
					const spd = stats.speed * this.projSpeedMult;
					for (let i = 0; i < count; i += 1) {
						const spread = (i - (count - 1) * 0.5) * (evolved ? 0.11 : 0.14);
						const a = baseAng + spread;
						this.allocProjectile(
							true,
							evolved ? "astralLance" : "bolt",
							p.x,
							p.y,
							Math.cos(a) * spd,
							Math.sin(a) * spd,
							evolved ? 7.5 : 6,
							stats.damage,
							stats.pierce + this.bonusPierce,
							stats.knockback,
							boltColor,
							1.15,
						);
					}
					callbacks.onBoltSound?.();
				}
			}
		}

		// 3b. Solar Blades / Crimson Halberds (Orbitals — spatial box query per blade)
		const bladeLv = s.skills.solarBlades ?? 0;
		if (bladeLv > 0) {
			const evolved = Boolean(s.evolved.solarBlades);
			const stats = getSolarBladesStats(bladeLv, evolved);
			s.bladeAngle = (s.bladeAngle + stats.rotSpeed * dt) % TAU;
			const blades = this.computeBlades();
			const bladeHitR = evolved ? 17 : 14;
			const queryR = bladeHitR + maxEnemyR;
			for (let bi = 0; bi < blades.length; bi += 1) {
				const b = blades[bi];
				const minCX = Math.floor((b.x - queryR) * invCell);
				const maxCX = Math.floor((b.x + queryR) * invCell);
				const minCY = Math.floor((b.y - queryR) * invCell);
				const maxCY = Math.floor((b.y + queryR) * invCell);
				for (let cy = minCY; cy <= maxCY; cy += 1) {
					for (let cx = minCX; cx <= maxCX; cx += 1) {
						let idx = spatial.bucketHead(cx, cy);
						while (idx !== -1) {
							const e = enemies[idx];
							idx = nextIdx[idx];
							if (e.hp <= 0 || e.bladeCooldown > 0) continue;
							const dx = e.x - b.x;
							const dy = e.y - b.y;
							const hitR = e.radius + bladeHitR;
							if (dx * dx + dy * dy <= hitR * hitR) {
								e.bladeCooldown = stats.hitCooldown;
								const ox = e.x - p.x;
								const oy = e.y - p.y;
								const outDist = Math.sqrt(ox * ox + oy * oy) || 1;
								this.damageEnemy(
									e,
									stats.damage,
									(ox / outDist) * stats.knockback,
									(oy / outDist) * stats.knockback,
									true,
									callbacks,
								);
								this.spawnParticles(b.x, b.y, evolved ? "#ff667c" : "#e5b85c", 4, 85);
							}
						}
					}
				}
			}
		} else {
			this.blades.length = 0;
		}

		// 3c. Storm Coil / Tempest Sovereign (Chain Lightning)
		const stormLv = s.skills.stormCoil ?? 0;
		if (stormLv > 0) {
			s.stormTimer -= dt;
			if (s.stormTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.stormCoil);
				const stats = getStormCoilStats(stormLv, evolved);
				const inRangeCount = spatial.collectWithinRadius(
					enemies,
					p.x,
					p.y,
					stats.range,
					this.stormScratch,
					false,
				);
				if (inRangeCount > 0) {
					s.stormTimer = stats.cooldown * cdMult;
					const hitSet = this.stormHitSet;
					const totalArcs = stats.arcs + (this.bonusAmount >= 2 ? 1 : 0);
					const totalJumps = stats.jumps + this.bonusAmount;
					for (let arc = 0; arc < totalArcs; arc += 1) {
						hitSet.clear();
						let cur: EnemyState | null =
							this.stormScratch[Math.floor(Math.random() * inRangeCount)];
						if (cur.hp <= 0) {
							cur = null;
							for (let k = 0; k < inRangeCount; k += 1) {
								if (this.stormScratch[k].hp > 0) {
									cur = this.stormScratch[k];
									break;
								}
							}
						}
						const pts: Vec2[] = [{ x: p.x, y: p.y }];
						let lastHit: EnemyState | null = null;

						for (let j = 0; j < totalJumps && cur !== null; j += 1) {
							hitSet.add(cur.id);
							lastHit = cur;
							const prevPt = pts[pts.length - 1];
							const midX = (prevPt.x + cur.x) * 0.5 + (Math.random() - 0.5) * 26;
							const midY = (prevPt.y + cur.y) * 0.5 + (Math.random() - 0.5) * 26;
							pts.push({ x: midX, y: midY }, { x: cur.x, y: cur.y });
							this.damageEnemy(cur, stats.damage, 0, 0, true, callbacks);
							this.spawnParticles(cur.x, cur.y, evolved ? "#fde68a" : "#b794f6", 5, 95);

							cur = spatial.findNearest(enemies, cur.x, cur.y, evolved ? 210 : 175, hitSet);
						}

						// Tempest Sovereign thunder detonation at final chain target
						if (evolved && lastHit && stats.blastRadius > 0) {
							const blastR = stats.blastRadius * areaMult;
							const bx = lastHit.x;
							const by = lastHit.y;
							this.spawnParticles(bx, by, "#fde68a", 12, 165);
							this.pushNova(bx, by, 12, blastR, "#fde68a", 0.28, "thunderBlast");
							const near = spatial.collectWithinRadius(
								enemies,
								bx,
								by,
								blastR,
								this.burstScratch,
								false,
							);
							for (let bi = 0; bi < near; bi += 1) {
								const target = this.burstScratch[bi];
								if (target.hp > 0) {
									this.damageEnemy(target, Math.round(stats.damage * 0.65), 0, 0, true, callbacks);
								}
							}
						}

						if (s.lightnings.length >= MAX_LIGHTNINGS) {
							const b = s.lightnings[0];
							b.points = pts;
							b.life = 0.22;
							b.maxLife = 0.22;
							b.evolved = evolved;
						} else {
							s.lightnings.push({ points: pts, life: 0.22, maxLife: 0.22, evolved });
						}
					}
					callbacks.onLightningSound?.();
				}
			}
		}

		// 3d. Frost Nova / Glacial Cataclysm (Chilling AoE Ring + evolved ice shards)
		const novaLv = s.skills.frostNova ?? 0;
		if (novaLv > 0) {
			s.novaTimer -= dt;
			if (s.novaTimer <= 0) {
				const evolved = Boolean(s.evolved.frostNova);
				const stats = getFrostNovaStats(novaLv, evolved);
				const effRadius = stats.radius * areaMult;
				s.novaTimer = stats.cooldown * cdMult;

				this.pushNova(
					p.x,
					p.y,
					16,
					effRadius,
					evolved ? "#a8ecff" : "#8cd9f0",
					0.36,
					evolved ? "cataclysm" : "frost",
				);
				callbacks.onNovaSound?.();

				const queryR = effRadius + maxEnemyR;
				const minCX = Math.floor((p.x - queryR) * invCell);
				const maxCX = Math.floor((p.x + queryR) * invCell);
				const minCY = Math.floor((p.y - queryR) * invCell);
				const maxCY = Math.floor((p.y + queryR) * invCell);
				for (let cy = minCY; cy <= maxCY; cy += 1) {
					for (let cx = minCX; cx <= maxCX; cx += 1) {
						let idx = spatial.bucketHead(cx, cy);
						while (idx !== -1) {
							const e = enemies[idx];
							idx = nextIdx[idx];
							if (e.hp <= 0) continue;
							const dx = e.x - p.x;
							const dy = e.y - p.y;
							const hitR = effRadius + e.radius;
							const d2 = dx * dx + dy * dy;
							if (d2 <= hitR * hitR) {
								e.chillTimer = Math.max(e.chillTimer, stats.chillDuration * this.durationMult);
								const d = Math.sqrt(d2);
								const inv = d > 1 ? 1 / d : 1;
								this.damageEnemy(
									e,
									stats.damage,
									dx * inv * stats.knockback,
									dy * inv * stats.knockback,
									true,
									callbacks,
								);
							}
						}
					}
				}

				// Glacial Cataclysm fires 8+ piercing frost crystal splinters outward
				if (evolved && stats.shardCount > 0) {
					const offset = (s.clock * 1.1) % TAU;
					const shardTotal = stats.shardCount + this.bonusAmount * 2;
					const shardSpd = 430 * this.projSpeedMult;
					for (let si = 0; si < shardTotal; si += 1) {
						const a = offset + (si / shardTotal) * TAU;
						this.allocProjectile(
							true,
							"frostShard",
							p.x + Math.cos(a) * 14,
							p.y + Math.sin(a) * 14,
							Math.cos(a) * shardSpd,
							Math.sin(a) * shardSpd,
							7,
							stats.shardDamage,
							4 + this.bonusPierce,
							44,
							"#a8ecff",
							0.95,
						);
					}
				}
			}
		}

		// 3e. Blight Flask / Plague Crucible (Arcing AoE DoT Zone)
		const flaskLv = s.skills.blightFlask ?? 0;
		if (flaskLv > 0) {
			s.flaskTimer -= dt;
			if (s.flaskTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.blightFlask);
				const stats = getBlightFlaskStats(flaskLv, evolved);
				const nearCount = spatial.collectWithinRadius(
					enemies,
					p.x,
					p.y,
					370,
					this.flaskScratch,
					true,
				);
				if (nearCount > 0) {
					s.flaskTimer = stats.cooldown * cdMult;
					const flightTime = 0.48;
					const invFlight = 1 / flightTime;
					const totalFlasks = stats.count + this.bonusAmount;
					for (let i = 0; i < totalFlasks; i += 1) {
						const target = this.flaskScratch[Math.floor(Math.random() * nearCount)];
						this.allocProjectile(
							true,
							evolved ? "crucibleFlask" : "flask",
							p.x,
							p.y,
							(target.x - p.x) * invFlight,
							(target.y - p.y) * invFlight,
							8,
							0,
							0,
							0,
							evolved ? "#8df06c" : "#62c96b",
							flightTime,
							stats.poolRadius * areaMult,
							stats.poolDuration * this.durationMult,
							stats.poolDps,
							evolved ? "crucible" : "blight",
						);
					}
				}
			}
		}

		// 3f. Phantom Daggers / Wraith Volley (Directional Fan + Evolved Rear Fan)
		const dagLv = s.skills.phantomDaggers ?? 0;
		if (dagLv > 0) {
			s.daggerTimer -= dt;
			if (s.daggerTimer <= 0) {
				const evolved = Boolean(s.evolved.phantomDaggers);
				const stats = getPhantomDaggersStats(dagLv, evolved);
				s.daggerTimer = stats.cooldown * cdMult;
				const kind = evolved ? "wraithDagger" : "dagger";
				const color = evolved ? "#2dd4bf" : "#e05263";
				const fwdCount = stats.count + this.bonusAmount;
				const dagSpd = stats.speed * this.projSpeedMult;

				for (let i = 0; i < fwdCount; i += 1) {
					const spread = (i - (fwdCount - 1) * 0.5) * 0.14;
					const a = p.facingAngle + spread;
					const ca = Math.cos(a);
					const sa = Math.sin(a);
					this.allocProjectile(
						true,
						kind,
						p.x + ca * 14,
						p.y + sa * 14,
						ca * dagSpd,
						sa * dagSpd,
						6,
						stats.damage,
						stats.pierce + this.bonusPierce,
						stats.knockback,
						color,
						0.76,
					);
				}

				if (evolved && stats.rearCount > 0) {
					const rearAngle = p.facingAngle + Math.PI;
					const rearTotal = stats.rearCount + Math.min(1, this.bonusAmount);
					for (let i = 0; i < rearTotal; i += 1) {
						const spread = (i - (rearTotal - 1) * 0.5) * 0.18;
						const a = rearAngle + spread;
						const ca = Math.cos(a);
						const sa = Math.sin(a);
						this.allocProjectile(
							true,
							kind,
							p.x + ca * 14,
							p.y + sa * 14,
							ca * dagSpd,
							sa * dagSpd,
							6,
							stats.damage,
							stats.pierce + this.bonusPierce,
							stats.knockback,
							color,
							0.72,
						);
					}
				}
				callbacks.onDaggerSound?.(evolved);
			}
		}

		// 3g. Sanctum Aura / Soul Requiem (Vampire Survivors-style continuous gothic damage aura!)
		const auraLv = s.skills.crimsonAura ?? 0;
		if (auraLv > 0) {
			s.auraTimer -= dt;
			if (s.auraTimer <= 0) {
				const evolved = Boolean(s.evolved.crimsonAura);
				const stats = getCrimsonAuraStats(auraLv, evolved);
				const effRadius = stats.radius * areaMult;
				s.auraTimer = stats.tickInterval * cdMult;
				s.auraPulseFlash = 1;

				let struckAny = false;
				const queryR = effRadius + maxEnemyR;
				const minCX = Math.floor((p.x - queryR) * invCell);
				const maxCX = Math.floor((p.x + queryR) * invCell);
				const minCY = Math.floor((p.y - queryR) * invCell);
				const maxCY = Math.floor((p.y + queryR) * invCell);
				for (let cy = minCY; cy <= maxCY; cy += 1) {
					for (let cx = minCX; cx <= maxCX; cx += 1) {
						let idx = spatial.bucketHead(cx, cy);
						while (idx !== -1) {
							const e = enemies[idx];
							idx = nextIdx[idx];
							if (e.hp <= 0 || e.auraCooldown > 0) continue;
							const dx = e.x - p.x;
							const dy = e.y - p.y;
							const hitR = effRadius + e.radius;
							const d2 = dx * dx + dy * dy;
							if (d2 <= hitR * hitR) {
								e.auraCooldown = stats.tickInterval * 0.72;
								if (evolved && stats.curseDuration > 0) {
									e.curseTimer = Math.max(e.curseTimer, stats.curseDuration * this.durationMult);
								}
								const d = Math.sqrt(d2);
								const inv = d > 1 ? 1 / d : 1;
								this.damageEnemy(
									e,
									stats.damage,
									dx * inv * stats.knockback,
									dy * inv * stats.knockback,
									false,
									callbacks,
								);
								if (Math.random() < 0.45) {
									this.spawnParticles(e.x, e.y, evolved ? "#e879f9" : "#d9485b", 2, 55);
								}
								struckAny = true;
							}
						}
					}
				}

				if (struckAny) {
					this.pushNova(
						p.x,
						p.y,
						effRadius * 0.74,
						effRadius,
						evolved ? "#c084fc" : "#c9304a",
						0.22,
						evolved ? "requiem" : "aura",
					);
					callbacks.onAuraPulseSound?.(evolved);
				}
			}
		}

		// 3h. Hunter's Whip / Sanguine Lash (Horizontal Crescent Cleave)
		const whipLv = s.skills.bloodWhip ?? 0;
		if (whipLv > 0) {
			s.whipTimer -= dt;
			if (s.whipTimer <= 0) {
				const evolved = Boolean(s.evolved.bloodWhip);
				const stats = getBloodWhipStats(whipLv, evolved);
				s.whipTimer = stats.cooldown * cdMult;

				const totalSlashes = stats.slashes + (this.bonusAmount >= 2 ? 1 : 0);
				const effW = stats.width * areaMult * this.whipReachMult;
				const effH = stats.height * areaMult * (0.55 + 0.45 * this.whipReachMult);
				const slashLife = evolved ? 0.28 : 0.22;
				const dirs: ReadonlyArray<1 | -1> = stats.bothSides
					? [p.facingX, p.facingX === 1 ? -1 : 1]
					: [p.facingX];

				for (let wIdx = 0; wIdx < totalSlashes; wIdx += 1) {
					const yOff = totalSlashes === 1 ? 0 : (wIdx - (totalSlashes - 1) * 0.5) * (effH * 0.76);
					for (let di = 0; di < dirs.length; di += 1) {
						const dirX = dirs[di];
						const cx = p.x + dirX * (effW * 0.5 + 8);
						const cy = p.y - 2 + yOff;

						this.pushWhipSlash(cx, cy, dirX, effW, effH, evolved, slashLife);

						const halfW = effW * 0.5;
						const halfH = effH * 0.5;
						const minCX = Math.floor((cx - halfW - maxEnemyR) * invCell);
						const maxCX = Math.floor((cx + halfW + maxEnemyR) * invCell);
						const minCY = Math.floor((cy - halfH - maxEnemyR) * invCell);
						const maxCY = Math.floor((cy + halfH + maxEnemyR) * invCell);
						for (let cyCell = minCY; cyCell <= maxCY; cyCell += 1) {
							for (let cxCell = minCX; cxCell <= maxCX; cxCell += 1) {
								let idx = spatial.bucketHead(cxCell, cyCell);
								while (idx !== -1) {
									const e = enemies[idx];
									idx = nextIdx[idx];
									if (e.hp <= 0) continue;
									if (
										Math.abs(e.x - cx) <= halfW + e.radius &&
										Math.abs(e.y - cy) <= halfH + e.radius
									) {
										const wasCrit = this.damageEnemy(
											e,
											stats.damage,
											dirX * stats.knockback,
											0,
											true,
											callbacks,
											true,
											stats.bonusCrit,
										);
										this.spawnParticles(e.x, e.y, evolved ? "#ffe49e" : "#e6495c", 3, 90);
										if (evolved && wasCrit && stats.healOnCritEvery > 0) {
											s.whipCritHealAcc += 1;
											if (s.whipCritHealAcc >= stats.healOnCritEvery) {
												s.whipCritHealAcc = 0;
												if (p.hp < p.maxHp) {
													p.hp = Math.min(p.maxHp, p.hp + 2);
													this.addText(p.x, p.y - 22, "+2 HP", "#ff8fa3", false);
													this.spawnParticles(p.x, p.y, "#ff5c72", 5, 70);
												}
											}
										}
									}
								}
							}
						}
					}
				}
				callbacks.onWhipSound?.();
			}
		}

		// 3i. Executioner's Axe / Death Spiral (Arcing Heavy Cleave / 360° Reaper Ring)
		const axeLv = s.skills.ironAxe ?? 0;
		if (axeLv > 0) {
			s.axeTimer -= dt;
			if (s.axeTimer <= 0) {
				const evolved = Boolean(s.evolved.ironAxe);
				const stats = getIronAxeStats(axeLv, evolved);
				s.axeTimer = stats.cooldown * cdMult;

				const totalAxes = stats.count + this.bonusAmount;
				const spd = stats.speed * this.projSpeedMult;

				if (evolved) {
					// Death Spiral: 360° ring of giant flaming reaper axes that pierce endlessly!
					const baseOffset = (s.clock * 0.65) % TAU;
					for (let i = 0; i < totalAxes; i += 1) {
						const a = baseOffset + (i / totalAxes) * TAU;
						const ca = Math.cos(a);
						const sa = Math.sin(a);
						this.allocProjectile(
							true,
							"deathAxe",
							p.x + ca * 14,
							p.y + sa * 14,
							ca * spd,
							sa * spd,
							16,
							stats.damage,
							stats.pierce,
							stats.knockback,
							"#f2576b",
							1.95,
						);
					}
				} else {
					// Base Executioner's Axe: thrown high in dramatic gravity arcs!
					const grav = stats.gravity * this.projSpeedMult;
					for (let i = 0; i < totalAxes; i += 1) {
						const spreadIdx = i - (totalAxes - 1) * 0.5;
						const vx =
							(p.facingX * 48 + spreadIdx * 82 + (Math.random() - 0.5) * 26) * this.projSpeedMult;
						const vy = -spd * (0.94 + (i % 2) * 0.08);
						this.allocProjectile(
							true,
							"axe",
							p.x,
							p.y - 8,
							vx,
							vy,
							12,
							stats.damage,
							stats.pierce + this.bonusPierce,
							stats.knockback,
							"#cbd5e1",
							1.85,
							undefined,
							undefined,
							undefined,
							undefined,
							0,
							grav,
						);
					}
				}
				callbacks.onThrowSound?.();
			}
		}

		// 3j. Silver Cross / Heaven Sword (Spinning Boomerang)
		const crossLv = s.skills.silverCross ?? 0;
		if (crossLv > 0) {
			s.crossTimer -= dt;
			if (s.crossTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.silverCross);
				const stats = getSilverCrossStats(crossLv, evolved);
				const nearest = spatial.findNearest(enemies, p.x, p.y, 480);
				const baseAng = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : p.facingAngle;
				s.crossTimer = stats.cooldown * cdMult;

				const totalCrosses = stats.count + this.bonusAmount;
				const spd = stats.speed * this.projSpeedMult;
				const retAccel = stats.returnAccel * this.projSpeedMult;
				for (let i = 0; i < totalCrosses; i += 1) {
					const spread = (i - (totalCrosses - 1) * 0.5) * 0.24;
					const a = baseAng + spread;
					const ca = Math.cos(a);
					const sa = Math.sin(a);
					this.allocProjectile(
						true,
						evolved ? "heavenSword" : "cross",
						p.x + ca * 10,
						p.y + sa * 10,
						ca * spd,
						sa * spd,
						evolved ? 15 : 11,
						stats.damage,
						stats.pierce,
						stats.knockback,
						evolved ? "#fde047" : "#7dd3fc",
						2.15,
						undefined,
						undefined,
						undefined,
						undefined,
						-ca * retAccel,
						-sa * retAccel,
						0,
						stats.bonusCrit,
					);
				}
				callbacks.onCrossSound?.(evolved);
			}
		}

		// 3k. Ember Staff / Inferno Meteor (Explosive Fireball / Piercing Blazing Meteor)
		const fireLv = s.skills.emberStaff ?? 0;
		if (fireLv > 0) {
			s.fireballTimer -= dt;
			if (s.fireballTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.emberStaff);
				const stats = getEmberStaffStats(fireLv, evolved);
				const nearCount = spatial.collectWithinRadius(
					enemies,
					p.x,
					p.y,
					460,
					this.flaskScratch,
					false,
				);
				if (nearCount > 0) {
					s.fireballTimer = stats.cooldown * cdMult;
					const target = this.flaskScratch[Math.floor(Math.random() * nearCount)];
					const baseAng = Math.atan2(target.y - p.y, target.x - p.x);
					const totalBalls = stats.count + this.bonusAmount;
					const spd = stats.speed * this.projSpeedMult;
					const effSplash = stats.splashRadius * areaMult;

					for (let i = 0; i < totalBalls; i += 1) {
						const spread = (i - (totalBalls - 1) * 0.5) * (evolved ? 0.16 : 0.14);
						const a = baseAng + spread;
						const ca = Math.cos(a);
						const sa = Math.sin(a);
						this.allocProjectile(
							true,
							evolved ? "meteor" : "fireball",
							p.x + ca * 12,
							p.y + sa * 12,
							ca * spd,
							sa * spd,
							evolved ? 14 : 9,
							stats.damage,
							stats.pierce + this.bonusPierce,
							stats.knockback,
							evolved ? "#ff6b35" : "#f97316",
							evolved ? 1.75 : 1.35,
							undefined,
							undefined,
							undefined,
							undefined,
							0,
							0,
							effSplash,
							0,
						);
					}
					callbacks.onFireballSound?.();
				}
			}
		}

		// 3l. Runetracer / Prism Supernova (Screen-Edge Ricocheting Rune Prisms)
		const chakramLv = s.skills.runeChakram ?? 0;
		if (chakramLv > 0) {
			s.chakramTimer -= dt;
			if (s.chakramTimer <= 0) {
				const evolved = Boolean(s.evolved.runeChakram);
				const stats = getRuneChakramStats(chakramLv, evolved);
				s.chakramTimer = stats.cooldown * cdMult;

				const total = stats.count + this.bonusAmount;
				const spd = stats.speed * this.projSpeedMult;
				const nearest = spatial.findNearest(enemies, p.x, p.y, 480);
				const baseAng = nearest
					? Math.atan2(nearest.y - p.y, nearest.x - p.x)
					: (s.clock * 1.7 + 0.65) % TAU;

				for (let i = 0; i < total; i += 1) {
					const a = baseAng + (i - (total - 1) * 0.5) * 0.52 + (Math.random() - 0.5) * 0.14;
					const ca = Math.cos(a);
					const sa = Math.sin(a);
					this.allocProjectile(
						true,
						evolved ? "prismStar" : "chakram",
						p.x + ca * 12,
						p.y + sa * 12,
						ca * spd,
						sa * spd,
						evolved ? 13 : 9,
						stats.damage,
						99,
						48,
						evolved ? "#fde047" : "#38bdf8",
						stats.life * this.durationMult,
						undefined,
						undefined,
						undefined,
						undefined,
						0,
						0,
						evolved ? stats.blastRadius * areaMult : 0,
						0,
						stats.bounces,
					);
				}
				callbacks.onRicochetSound?.();
			}
		}

		// 3m. Crypt Bone / Ossuary Storm (Mob-to-Mob Ricocheting Bones & Flaming Skulls)
		const boneLv = s.skills.cryptBone ?? 0;
		if (boneLv > 0) {
			s.boneTimer -= dt;
			if (s.boneTimer <= 0 && enemies.length > 0) {
				const evolved = Boolean(s.evolved.cryptBone);
				const stats = getCryptBoneStats(boneLv, evolved);
				const nearest = spatial.findNearest(enemies, p.x, p.y, 460);
				if (nearest) {
					s.boneTimer = stats.cooldown * cdMult;
					const total = stats.count + this.bonusAmount;
					const spd = stats.speed * this.projSpeedMult;
					const baseAng = Math.atan2(nearest.y - p.y, nearest.x - p.x);
					const totalBounces = stats.bounces + this.bonusPierce;

					for (let i = 0; i < total; i += 1) {
						const a = baseAng + (i - (total - 1) * 0.5) * 0.28;
						const ca = Math.cos(a);
						const sa = Math.sin(a);
						this.allocProjectile(
							true,
							evolved ? "ossuarySkull" : "bone",
							p.x + ca * 12,
							p.y + sa * 12,
							ca * spd,
							sa * spd,
							evolved ? 11 : 8,
							stats.damage,
							totalBounces + 1,
							54,
							evolved ? "#4ade80" : "#e2d9c8",
							2.4,
							undefined,
							undefined,
							undefined,
							undefined,
							0,
							0,
							evolved ? stats.splashRadius * areaMult : 0,
							0,
							totalBounces,
						);
					}
					callbacks.onThrowSound?.();
				}
			}
		}

		// 3n. Dusk Raven / Eclipse Sovereign (Orbiting Gothic Familiar Feather Bombardment)
		const ravenLv = s.skills.duskFamiliar ?? 0;
		if (ravenLv > 0) {
			const evolved = Boolean(s.evolved.duskFamiliar);
			const stats = getDuskFamiliarStats(ravenLv, evolved);
			s.ravenAngle = (s.ravenAngle + dt * (evolved ? 2.5 : 2.0)) % TAU;
			const ravens = this.computeRavens();

			s.ravenTimer -= dt;
			if (s.ravenTimer <= 0 && enemies.length > 0) {
				const target = spatial.findNearest(enemies, p.x, p.y, 460);
				if (target) {
					s.ravenTimer = stats.cooldown * cdMult;
					const volley = stats.volleyCount + Math.min(2, this.bonusAmount);
					const spd = stats.speed * this.projSpeedMult;
					const effSplash = stats.splashRadius * areaMult;

					for (let ri = 0; ri < ravens.length; ri += 1) {
						const rv = ravens[ri];
						const baseAng = Math.atan2(target.y - rv.y, target.x - rv.x);
						const isGoldFeather = evolved && rv.solar;
						for (let k = 0; k < volley; k += 1) {
							const a = baseAng + (k - (volley - 1) * 0.5) * 0.22;
							const ca = Math.cos(a);
							const sa = Math.sin(a);
							this.allocProjectile(
								true,
								isGoldFeather ? "eclipseFeather" : "ravenFeather",
								rv.x,
								rv.y,
								ca * spd,
								sa * spd,
								isGoldFeather ? 9 : 7,
								stats.damage,
								evolved ? 2 + this.bonusPierce : 1 + this.bonusPierce,
								42,
								isGoldFeather ? "#fde047" : "#a78bfa",
								1.1,
								undefined,
								undefined,
								undefined,
								undefined,
								0,
								0,
								effSplash,
								isGoldFeather ? 0.18 : 0,
							);
						}
					}
					callbacks.onRavenSound?.(evolved);
				}
			}
		} else {
			this.ravens.length = 0;
		}

		// 4. Update Ground Pools (Blight Flask, Plague Crucible, Nightshade Trail, Abyssal Mire)
		let poolWrite = 0;
		for (let i = 0; i < s.pools.length; i += 1) {
			const pool = s.pools[i];
			pool.life -= dt;
			if (pool.life <= 0) {
				this.groundPoolPool.push(pool);
				continue;
			}

			const isTrail = pool.kind === "venom" || pool.kind === "abyssalMire";
			const queryR = pool.radius + maxEnemyR;
			const minCX = Math.floor((pool.x - queryR) * invCell);
			const maxCX = Math.floor((pool.x + queryR) * invCell);
			const minCY = Math.floor((pool.y - queryR) * invCell);
			const maxCY = Math.floor((pool.y + queryR) * invCell);
			const tickInterval = isTrail ? 0.32 : 0.35;
			const tickDmg = pool.dps * tickInterval;

			// Evolved Plague Crucible volatile spore bursts
			let crucibleBurst = false;
			if (pool.kind === "crucible") {
				pool.burstTimer -= dt;
				if (pool.burstTimer <= 0) {
					pool.burstTimer = 1.25;
					crucibleBurst = true;
					this.spawnParticles(pool.x, pool.y, "#d9ff70", 10, 140);
					this.pushNova(pool.x, pool.y, 14, pool.radius * 1.08, "#d9ff70", 0.28, "crucibleBurst");
					callbacks.onExplosionSound?.(false);
				}
			}

			for (let cy = minCY; cy <= maxCY; cy += 1) {
				for (let cx = minCX; cx <= maxCX; cx += 1) {
					let idx = spatial.bucketHead(cx, cy);
					while (idx !== -1) {
						const e = enemies[idx];
						idx = nextIdx[idx];
						if (e.hp <= 0) continue;
						const dx = e.x - pool.x;
						const dy = e.y - pool.y;
						const hitR = pool.radius + e.radius;
						if (dx * dx + dy * dy <= hitR * hitR) {
							if (isTrail) {
								e.poisonTimer = Math.max(e.poisonTimer, 0.55);
								if (e.trailCooldown <= 0) {
									e.trailCooldown = tickInterval;
									this.damageEnemy(e, tickDmg, 0, 0, false, callbacks);
								}
							} else {
								if (e.poolCooldown <= 0) {
									e.poolCooldown = tickInterval;
									this.damageEnemy(e, tickDmg, 0, 0, false, callbacks);
								}
								if (crucibleBurst) {
									this.damageEnemy(e, this.crucibleBurstDamage, 0, 0, true, callbacks);
								}
							}
						}
					}
				}
			}
			s.pools[poolWrite++] = pool;
		}
		s.pools.length = poolWrite;

		// 4b. Update Ground Hazards (Dread Warden Boss Hellfire Sigils & Cinder Husk Death Blasts)
		let hazWrite = 0;
		for (let i = 0; i < s.hazards.length; i += 1) {
			const h = s.hazards[i];
			if (!h.detonated) {
				h.timer -= dt;
				if (h.timer <= 0) {
					h.detonated = true;
					h.linger = h.kind === "cinderBlast" ? 0.14 : 0.28;
					if (h.kind === "cinderBlast") {
						this.spawnParticles(h.x, h.y, "#f97316", 14, 155);
						this.spawnParticles(h.x, h.y, "#fde047", 8, 110);
						this.pushScorch(h.x, h.y, h.radius * 0.55, "#2b140d");
						this.pushNova(h.x, h.y, 10, h.radius, "#f97316", 0.26, "fireBurst");
						callbacks.onExplosionSound?.(true);
						// Cinder Husk explosion also blasts nearby monsters (satisfying tactical chain pop!)
						if (h.enemySplashDamage && h.enemySplashDamage > 0) {
							const near = spatial.collectWithinRadius(
								enemies,
								h.x,
								h.y,
								h.radius,
								this.burstScratch,
								false,
							);
							for (let bi = 0; bi < near; bi += 1) {
								const other = this.burstScratch[bi];
								if (other.hp <= 0) continue;
								const sdx = other.x - h.x;
								const sdy = other.y - h.y;
								const sd = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
								this.damageEnemy(
									other,
									h.enemySplashDamage,
									(sdx / sd) * 85,
									(sdy / sd) * 85,
									false,
									callbacks,
									false,
								);
							}
						}
					} else {
						this.spawnParticles(h.x, h.y, "#e63956", 14, 145);
						this.spawnParticles(h.x, h.y, "#f5b85b", 6, 90);
						this.pushScorch(h.x, h.y, h.radius * 0.55, "#260d18");
						this.pushNova(h.x, h.y, 8, h.radius, "#e63956", 0.25, "sigilBlast");
						callbacks.onExplosionSound?.(true);
					}
					const dx = p.x - h.x;
					const dy = p.y - h.y;
					const hitR = h.radius + p.radius * 0.45;
					if (dx * dx + dy * dy <= hitR * hitR) {
						this.hurtPlayer(h.damage, 0.52, callbacks);
					}
				}
				s.hazards[hazWrite++] = h;
			} else {
				h.linger -= dt;
				if (h.linger > 0) {
					s.hazards[hazWrite++] = h;
				} else {
					this.hazardPool.push(h);
				}
			}
		}
		s.hazards.length = hazWrite;

		// 5. Update Projectiles (acceleration, boomerangs, splash blasts, spatial box query + pooling)
		let projWrite = 0;
		for (let i = 0; i < s.projectiles.length; i += 1) {
			const proj = s.projectiles[i];
			if (proj.ax !== 0 || proj.ay !== 0) {
				proj.vx += proj.ax * dt;
				proj.vy += proj.ay * dt;
			}
			proj.x += proj.vx * dt;
			proj.y += proj.vy * dt;
			proj.life -= dt;

			// Boomerang reversal (Silver Cross & Heaven Sword): reset hit list once it whips back!
			if (
				(proj.kind === "cross" || proj.kind === "heavenSword") &&
				!proj.returned &&
				proj.vx * proj.ax + proj.vy * proj.ay > 0
			) {
				proj.returned = true;
				proj.hitCount = 0;
				if (proj.extraHitIds) proj.extraHitIds.clear();
			}

			// Screen-edge wall ricochet (Runetracer & Evolved Prism Supernova!)
			if ((proj.kind === "chakram" || proj.kind === "prismStar") && (proj.bouncesLeft ?? 0) > 0) {
				const minX = s.camX + 12;
				const maxX = s.camX + vp.width - 12;
				const minY = s.camY + 12;
				const maxY = s.camY + vp.height - 12;
				let bounced = false;
				if (proj.x < minX && proj.vx < 0) {
					proj.x = minX;
					proj.vx = -proj.vx;
					bounced = true;
				} else if (proj.x > maxX && proj.vx > 0) {
					proj.x = maxX;
					proj.vx = -proj.vx;
					bounced = true;
				}
				if (proj.y < minY && proj.vy < 0) {
					proj.y = minY;
					proj.vy = -proj.vy;
					bounced = true;
				} else if (proj.y > maxY && proj.vy > 0) {
					proj.y = maxY;
					proj.vy = -proj.vy;
					bounced = true;
				}
				if (bounced) {
					proj.bouncesLeft = (proj.bouncesLeft ?? 1) - 1;
					proj.hitCount = 0;
					if (proj.extraHitIds) proj.extraHitIds.clear();
					this.spawnParticles(proj.x, proj.y, proj.color, 5, 110);
					if (proj.kind === "chakram") {
						this.spawnParticles(proj.x, proj.y, "#fde047", 3, 145);
					}
					callbacks.onRicochetSound?.();

					// Evolved Prism Supernova erupts in a blinding prism blast on every wall bounce!
					if (proj.kind === "prismStar" && proj.splashRadius > 0) {
						const blastR = proj.splashRadius;
						this.pushNova(proj.x, proj.y, 10, blastR, "#fde047", 0.24, "prismBurst");
						const nearWall = spatial.collectWithinRadius(
							enemies,
							proj.x,
							proj.y,
							blastR,
							this.burstScratch,
							false,
						);
						const wallDmg = Math.round(proj.damage * 0.8);
						for (let wi = 0; wi < nearWall; wi += 1) {
							const target = this.burstScratch[wi];
							if (target.hp > 0) {
								this.damageEnemy(target, wallDmg, 0, 0, true, callbacks);
							}
						}
					}
				}
			}

			if (proj.kind === "flask" || proj.kind === "crucibleFlask") {
				if (proj.life <= 0) {
					const dur = proj.poolDuration ?? 3.5;
					const isCrucible = proj.poolKind === "crucible" || proj.kind === "crucibleFlask";
					this.pushGroundPool(
						isCrucible ? "crucible" : "blight",
						proj.x,
						proj.y,
						proj.poolRadius ?? 64,
						proj.poolDps ?? 22,
						dur,
						1,
						isCrucible ? 0.9 : 0,
					);
					this.spawnParticles(proj.x, proj.y, isCrucible ? "#d9ff70" : "#62c96b", 10, 95);
					callbacks.onFlaskShatterSound?.(isCrucible);
					this.projectilePool.push(proj);
				} else {
					s.projectiles[projWrite++] = proj;
				}
				continue;
			}

			if (proj.life <= 0) {
				this.projectilePool.push(proj);
				continue;
			}

			if (!proj.fromPlayer) {
				// Enemy projectile (Spitter blight bolt or Boss cursed shard) vs Player
				const dx = proj.x - p.x;
				const dy = proj.y - p.y;
				const hitR = proj.radius + p.radius - 3;
				if (dx * dx + dy * dy <= hitR * hitR) {
					this.projectilePool.push(proj);
					this.hurtPlayer(proj.damage, 0.48, callbacks);
				} else {
					// Subtle trailing ember/spores on boss & necromancer projectiles
					if ((proj.kind === "bossShard" || proj.kind === "hexBolt") && Math.random() < 0.25) {
						this.pushParticle(
							proj.x - proj.vx * 0.02,
							proj.y - proj.vy * 0.02,
							(Math.random() - 0.5) * 20,
							(Math.random() - 0.5) * 20,
							1.7,
							proj.kind === "hexBolt" ? "#a855f7" : "#a81d39",
							0.18,
							0.18,
						);
					}
					s.projectiles[projWrite++] = proj;
				}
				continue;
			}

			// Subtle pixel embers & sparkles along heavy fiery / evolved projectiles
			if (proj.kind === "meteor" && Math.random() < 0.5) {
				this.pushParticle(
					proj.x + (Math.random() - 0.5) * 10,
					proj.y + (Math.random() - 0.5) * 10,
					-proj.vx * 0.14 + (Math.random() - 0.5) * 35,
					-proj.vy * 0.14 + (Math.random() - 0.5) * 35,
					2.4,
					Math.random() < 0.5 ? "#fde047" : "#f97316",
					0.24,
					0.24,
				);
			} else if (proj.kind === "fireball" && Math.random() < 0.25) {
				this.pushParticle(
					proj.x,
					proj.y,
					-proj.vx * 0.12 + (Math.random() - 0.5) * 24,
					-proj.vy * 0.12 + (Math.random() - 0.5) * 24,
					1.9,
					"#fb923c",
					0.18,
					0.18,
				);
			} else if (proj.kind === "deathAxe" && Math.random() < 0.25) {
				this.pushParticle(
					proj.x,
					proj.y,
					(Math.random() - 0.5) * 30,
					(Math.random() - 0.5) * 30,
					2.0,
					Math.random() < 0.5 ? "#fcd36a" : "#ff5c72",
					0.2,
					0.2,
				);
			} else if (proj.kind === "heavenSword" && Math.random() < 0.25) {
				this.pushParticle(
					proj.x,
					proj.y,
					(Math.random() - 0.5) * 24,
					(Math.random() - 0.5) * 24,
					1.9,
					"#fef9c3",
					0.18,
					0.18,
				);
			}

			// Player projectile vs Enemies via spatial hash
			let consumed = false;
			const queryR = proj.radius + maxEnemyR;
			const minCX = Math.floor((proj.x - queryR) * invCell);
			const maxCX = Math.floor((proj.x + queryR) * invCell);
			const minCY = Math.floor((proj.y - queryR) * invCell);
			const maxCY = Math.floor((proj.y + queryR) * invCell);

			for (let cy = minCY; cy <= maxCY && !consumed; cy += 1) {
				for (let cx = minCX; cx <= maxCX && !consumed; cx += 1) {
					let idx = spatial.bucketHead(cx, cy);
					while (idx !== -1) {
						const e = enemies[idx];
						idx = nextIdx[idx];
						if (e.hp <= 0 || projectileHasHit(proj, e.id)) continue;
						const dx = e.x - proj.x;
						const dy = e.y - proj.y;
						const hitR = e.radius + proj.radius;
						if (dx * dx + dy * dy <= hitR * hitR) {
							projectileMarkHit(proj, e.id);
							if (proj.kind === "frostShard") {
								e.chillTimer = Math.max(e.chillTimer, 2.0 * this.durationMult);
							}
							const spd = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1;
							this.damageEnemy(
								e,
								proj.damage,
								(proj.vx / spd) * proj.knockback,
								(proj.vy / spd) * proj.knockback,
								true,
								callbacks,
								true,
								proj.bonusCrit,
							);
							this.spawnParticles(proj.x, proj.y, proj.color, 4, 80);

							// Explosive splash detonation (Ember Staff, Inferno Meteor, Ossuary Storm, Dusk Raven feathers)
							if (proj.splashRadius > 0 && proj.kind !== "prismStar") {
								const isMeteor = proj.kind === "meteor";
								const isOssuary = proj.kind === "ossuarySkull";
								const isFeather = proj.kind === "ravenFeather" || proj.kind === "eclipseFeather";
								const blastR = proj.splashRadius;
								this.pushNova(
									proj.x,
									proj.y,
									10,
									blastR,
									isOssuary ? "#4ade80" : isFeather ? proj.color : isMeteor ? "#ff6b35" : "#f97316",
									0.22,
									isOssuary ? "crucibleBurst" : isFeather ? "prismBurst" : "fireBurst",
								);
								this.spawnParticles(
									proj.x,
									proj.y,
									isOssuary ? "#fef08a" : isFeather ? proj.color : "#fde047",
									isMeteor ? 8 : 5,
									125,
								);
								if (!isFeather) {
									this.pushScorch(proj.x, proj.y, blastR * 0.42, "#29120e");
									callbacks.onExplosionSound?.(isMeteor);
								}
								const nearSplash = spatial.collectWithinRadius(
									enemies,
									proj.x,
									proj.y,
									blastR,
									this.burstScratch,
									false,
								);
								const splashDmg = Math.round(proj.damage * (isMeteor ? 0.72 : 0.62));
								for (let si = 0; si < nearSplash; si += 1) {
									const target = this.burstScratch[si];
									if (target.id === e.id || target.hp <= 0) continue;
									const sdx = target.x - proj.x;
									const sdy = target.y - proj.y;
									const sd = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
									this.damageEnemy(
										target,
										splashDmg,
										(sdx / sd) * proj.knockback * 0.65,
										(sdy / sd) * proj.knockback * 0.65,
										true,
										callbacks,
									);
								}
							}

							// Mob-to-mob ricochet (Crypt Bone & Evolved Ossuary Storm!)
							let ricocheted = false;
							if (
								(proj.kind === "bone" || proj.kind === "ossuarySkull") &&
								(proj.bouncesLeft ?? 0) > 0
							) {
								proj.bouncesLeft = (proj.bouncesLeft ?? 1) - 1;
								this.stormHitSet.clear();
								this.stormHitSet.add(e.id);
								const nextTarget = spatial.findNearest(enemies, e.x, e.y, 260, this.stormHitSet);
								if (nextTarget) {
									const bSpd = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 400;
									const ndx = nextTarget.x - e.x;
									const ndy = nextTarget.y - e.y;
									const nd = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
									proj.vx = (ndx / nd) * bSpd;
									proj.vy = (ndy / nd) * bSpd;
									// Allow hitting previously hit enemies again after bouncing elsewhere!
									proj.hitCount = 1;
									proj.hitId0 = e.id;
									if (proj.extraHitIds) proj.extraHitIds.clear();
									callbacks.onRicochetSound?.();
									ricocheted = true;
								}
							}

							proj.pierce -= 1;
							if (proj.pierce <= 0) {
								consumed = true;
								break;
							}
							if (ricocheted) {
								break;
							}
						}
					}
				}
			}
			if (consumed) {
				this.projectilePool.push(proj);
			} else {
				s.projectiles[projWrite++] = proj;
			}
		}
		s.projectiles.length = projWrite;

		// 6. Enemy AI + Symmetric Spatial-Hashed Soft Separation
		const kbDecay = Math.exp(-dt * 9);
		const cullDist2 = 1150 * 1150;
		const px = p.x;
		const py = p.y;
		const pRadius = p.radius;
		const enemyLen = enemies.length;

		if (enemyLen > this.sepXBuf.length) {
			let cap = this.sepXBuf.length;
			while (cap < enemyLen) cap *= 2;
			this.sepXBuf = new Float32Array(cap);
			this.sepYBuf = new Float32Array(cap);
		}
		const sepXBuf = this.sepXBuf;
		const sepYBuf = this.sepYBuf;
		sepXBuf.fill(0, 0, enemyLen);
		sepYBuf.fill(0, 0, enemyLen);

		// 6a. Symmetric pairwise separation pass (Spectral Wraiths phase smoothly through mobs!)
		for (let i = 0; i < enemyLen; i += 1) {
			const e = enemies[i];
			if (e.hp <= 0 || e.kind === "wraith") continue;
			const ex = e.x;
			const ey = e.y;
			const eRadius = e.radius;
			const maxSep = eRadius + maxEnemyR + 1;
			const minCX = Math.floor((ex - maxSep) * invCell);
			const maxCX = Math.floor((ex + maxSep) * invCell);
			const minCY = Math.floor((ey - maxSep) * invCell);
			const maxCY = Math.floor((ey + maxSep) * invCell);

			let accX = sepXBuf[i];
			let accY = sepYBuf[i];

			for (let cy = minCY; cy <= maxCY; cy += 1) {
				for (let cx = minCX; cx <= maxCX; cx += 1) {
					let nIdx = spatial.bucketHead(cx, cy);
					while (nIdx !== -1) {
						const j = nIdx;
						nIdx = nextIdx[nIdx];
						if (j <= i) continue;
						const other = enemies[j];
						if (other.hp <= 0 || other.kind === "wraith") continue;
						const dx = ex - other.x;
						const dy = ey - other.y;
						const minD = eRadius + other.radius + 1;
						const d2 = dx * dx + dy * dy;
						if (d2 > 0.001 && d2 < minD * minD) {
							const d = Math.sqrt(d2);
							const scale = ((minD - d) / (minD * d)) * 135;
							const fx = dx * scale;
							const fy = dy * scale;
							accX += fx;
							accY += fy;
							sepXBuf[j] -= fx;
							sepYBuf[j] -= fy;
						}
					}
				}
			}

			sepXBuf[i] = accX;
			sepYBuf[i] = accY;
		}

		// 6b. Archetype AI, movement integration, and player contact damage
		const venomSlowMult = this.venomSlowMult;

		for (let i = 0; i < enemyLen; i += 1) {
			const e = enemies[i];
			if (e.hp <= 0) continue;

			e.hitFlash = Math.max(0, e.hitFlash - dt);
			e.chillTimer = Math.max(0, e.chillTimer - dt);
			e.curseTimer = Math.max(0, e.curseTimer - dt);
			e.poisonTimer = Math.max(0, e.poisonTimer - dt);
			e.bladeCooldown = Math.max(0, e.bladeCooldown - dt);
			e.poolCooldown = Math.max(0, e.poolCooldown - dt);
			e.auraCooldown = Math.max(0, e.auraCooldown - dt);
			e.trailCooldown = Math.max(0, e.trailCooldown - dt);
			e.actionTimer = Math.max(0, e.actionTimer - dt);

			const toPX = px - e.x;
			const toPY = py - e.y;
			const dToP2 = toPX * toPX + toPY * toPY;

			// Cull super-distant offscreen non-boss enemies
			if (e.kind !== "boss" && dToP2 > cullDist2) {
				e.hp = -1;
				continue;
			}

			const dToP = Math.sqrt(dToP2) || 1;
			const dirX = toPX / dToP;
			const dirY = toPY / dToP;
			const chillMult = e.chillTimer > 0 ? 0.58 : 1;
			const poisonMult = e.poisonTimer > 0 ? venomSlowMult : 1;
			const speedMult = chillMult * poisonMult;

			// Archetype movement & special abilities
			if (
				(e.kind === "charger" || e.kind === "gargoyle" || e.kind === "executioner") &&
				e.telegraphTimer > 0
			) {
				e.telegraphTimer -= dt;
				e.vx = 0;
				e.vy = 0;
				if (e.telegraphTimer <= 0) {
					e.dashTime = e.kind === "gargoyle" ? 0.62 : e.kind === "executioner" ? 0.34 : 0.42;
				}
			} else if (
				(e.kind === "charger" || e.kind === "gargoyle" || e.kind === "executioner") &&
				e.dashTime > 0
			) {
				e.dashTime -= dt;
				const dashMult = e.kind === "charger" ? 2.75 : e.kind === "gargoyle" ? 1.9 : 1.8;
				e.vx = e.dashDirX * e.speed * dashMult * speedMult;
				e.vy = e.dashDirY * e.speed * dashMult * speedMult;
			} else if (e.kind === "vampire" && e.telegraphTimer > 0) {
				e.telegraphTimer -= dt;
				e.vx = 0;
				e.vy = 0;
				if (e.telegraphTimer <= 0) {
					// Crimson Count shadow-blink: teleports 125px toward a flanking angle (clamped safely away from player!)
					this.spawnParticles(e.x, e.y, "#e63956", 9, 100);
					const baseA = Math.atan2(toPY, toPX);
					const flank = (Math.random() < 0.5 ? 1 : -1) * 0.42;
					const stepDist = Math.min(125, Math.max(0, dToP - 76));
					e.x += Math.cos(baseA + flank) * stepDist;
					e.y += Math.sin(baseA + flank) * stepDist;
					this.spawnParticles(e.x, e.y, "#ff5c72", 9, 110);
					e.actionTimer = e.elite ? 3.2 : 4.1;
				}
			} else {
				if (e.kind === "charger" && e.actionTimer <= 0 && dToP < 260 && dToP > 52) {
					e.telegraphTimer = 0.58;
					e.dashDirX = dirX;
					e.dashDirY = dirY;
					e.actionTimer = 3.6;
				} else if (e.kind === "gargoyle" && e.actionTimer <= 0 && dToP < 310 && dToP > 56) {
					e.telegraphTimer = 0.38;
					e.dashDirX = dirX;
					e.dashDirY = dirY;
					e.actionTimer = 3.4;
				} else if (e.kind === "executioner" && e.actionTimer <= 0 && dToP < 125 && dToP > 32) {
					e.telegraphTimer = 0.44;
					e.dashDirX = dirX;
					e.dashDirY = dirY;
					e.actionTimer = 3.2;
				} else if (e.kind === "vampire" && e.actionTimer <= 0 && dToP < 340 && dToP > 92) {
					e.telegraphTimer = 0.52;
				} else if (e.kind === "spitter" && e.telegraphTimer > 0) {
					e.telegraphTimer -= dt;
					e.vx = 0;
					e.vy = 0;
					if (e.telegraphTimer <= 0) {
						const boltSpeed = 205 + Math.min(55, s.elapsed * 0.16);
						const baseA = Math.atan2(dirY, dirX);
						const fanCount = e.elite ? 3 : 1;
						for (let k = 0; k < fanCount; k += 1) {
							const a = baseA + (k - (fanCount - 1) * 0.5) * 0.24;
							this.allocProjectile(
								false,
								"spitterBolt",
								e.x,
								e.y,
								Math.cos(a) * boltSpeed,
								Math.sin(a) * boltSpeed,
								6.5,
								e.damage,
								1,
								0,
								"#62c96b",
								2.6,
							);
						}
						e.actionTimer = e.elite ? 2.2 : 2.45;
					}
				} else if (e.kind === "spitter" && e.actionTimer <= 0 && dToP < 345) {
					e.telegraphTimer = 0.42;
				} else if (e.kind === "necromancer" && e.telegraphTimer > 0) {
					e.telegraphTimer -= dt;
					e.vx = 0;
					e.vy = 0;
					if (e.telegraphTimer <= 0) {
						if (enemies.length < wave.maxEnemies) {
							const summonCount = e.elite ? 3 : 2;
							this.spawnParticles(e.x, e.y - 6, "#c084fc", 10, 110);
							for (let sc = 0; sc < summonCount; sc += 1) {
								const ang = (sc / summonCount) * TAU + s.clock;
								this.spawnEnemyAt("swarmer", e.x + Math.cos(ang) * 26, e.y + Math.sin(ang) * 26);
							}
							e.actionTimer = e.elite ? 4.4 : 5.4;
						} else {
							// At enemy cap: cast amethyst hex bolt(s) instead of over-spawning!
							const hexSpeed = 195 + Math.min(45, s.elapsed * 0.12);
							const baseA = Math.atan2(dirY, dirX);
							const hexCount = e.elite ? 3 : 1;
							for (let k = 0; k < hexCount; k += 1) {
								const a = baseA + (k - (hexCount - 1) * 0.5) * 0.26;
								this.allocProjectile(
									false,
									"hexBolt",
									e.x,
									e.y,
									Math.cos(a) * hexSpeed,
									Math.sin(a) * hexSpeed,
									6.5,
									e.damage,
									1,
									0,
									"#a855f7",
									2.7,
								);
							}
							e.actionTimer = 3.2;
						}
					}
				} else if (e.kind === "necromancer" && e.actionTimer <= 0 && dToP < 395) {
					e.telegraphTimer = 0.75;
				} else if (e.kind === "boss" && e.actionTimer <= 0 && dToP < 480) {
					// Dread Warden 3-Attack Rotation (punishes AFK standing still, clearly dodgeable!)
					const bossProjDmg = Math.round(e.damage * 0.65);
					const latePhase = s.elapsed >= 195;
					const pattern = e.bossPattern % 3;
					e.bossPattern += 1;

					if (pattern === 0) {
						// Pattern 0: Reaper Ring of jagged cursed blood-shards
						const shardCount = latePhase ? 12 : 9;
						const baseA = Math.atan2(toPY, toPX);
						const shardSpeed = latePhase ? 218 : 196;
						for (let k = 0; k < shardCount; k += 1) {
							const a = baseA + (k / shardCount) * TAU;
							this.allocProjectile(
								false,
								"bossShard",
								e.x,
								e.y,
								Math.cos(a) * shardSpeed,
								Math.sin(a) * shardSpeed,
								7.5,
								bossProjDmg,
								1,
								0,
								"#e63956",
								3.0,
							);
						}
						e.actionTimer = latePhase ? 2.8 : 3.2;
					} else if (pattern === 1) {
						// Pattern 1: Dread Warden Hellfire Rites — clearly cast by the Boss with crimson aura flash!
						const sigilDmg = Math.round(e.damage * 1.15);
						const sigilCount = latePhase ? 3 : 2;
						this.spawnParticles(e.x, e.y - 12, "#e63956", 12, 130);
						this.spawnParticles(e.x, e.y - 12, "#f5b85b", 6, 90);
						for (let k = 0; k < sigilCount; k += 1) {
							let hx = px;
							let hy = py;
							if (k > 0) {
								const ang = (k === 1 ? 0 : Math.PI) + Math.atan2(toPY, toPX) + Math.PI * 0.5;
								const dist = 62 + Math.random() * 24;
								hx = px + Math.cos(ang) * dist;
								hy = py + Math.sin(ang) * dist;
							}
							this.pushHazard("bossSigil", hx, hy, e.x, e.y - 10, 44, sigilDmg, 0.95);
						}
						e.actionTimer = latePhase ? 2.7 : 3.1;
					} else {
						// Pattern 2: Focused Blood-Shard Fan directly toward the Hunter
						const fanCount = latePhase ? 7 : 5;
						const baseA = Math.atan2(toPY, toPX);
						const fanSpeed = latePhase ? 248 : 224;
						for (let k = 0; k < fanCount; k += 1) {
							const spread = (k - (fanCount - 1) * 0.5) * 0.2;
							const a = baseA + spread;
							this.allocProjectile(
								false,
								"bossShard",
								e.x,
								e.y,
								Math.cos(a) * fanSpeed,
								Math.sin(a) * fanSpeed,
								7.5,
								bossProjDmg,
								1,
								0,
								"#e63956",
								2.8,
							);
						}
						e.actionTimer = latePhase ? 2.6 : 3.0;
					}
				}

				// Desired pursuit velocity (Spitters & Necromancers hold range; Wraiths weave spectrally!)
				if (e.kind === "wraith") {
					const weave = Math.sin(s.clock * 3.4 + e.animPhase) * 0.44;
					e.vx = (dirX - dirY * weave) * e.speed * speedMult;
					e.vy = (dirY + dirX * weave) * e.speed * speedMult;
				} else if (
					(e.kind === "spitter" && e.telegraphTimer > 0) ||
					(e.kind === "necromancer" && e.telegraphTimer > 0)
				) {
					e.vx = 0;
					e.vy = 0;
				} else {
					const holdRange =
						(e.kind === "spitter" && dToP < 185) || (e.kind === "necromancer" && dToP < 240);
					const moveFactor = holdRange ? -0.28 : 1;
					e.vx = dirX * e.speed * speedMult * moveFactor;
					e.vy = dirY * e.speed * speedMult * moveFactor;
				}
			}

			// Integrate velocity + symmetric separation + decaying knockback
			e.x += (e.vx + sepXBuf[i] + e.kbX) * dt;
			e.y += (e.vy + sepYBuf[i] + e.kbY) * dt;
			e.kbX *= kbDecay;
			e.kbY *= kbDecay;

			// Contact damage with Player
			const contactR = e.radius + pRadius - 4;
			const cdx = e.x - px;
			const cdy = e.y - py;
			if (cdx * cdx + cdy * cdy <= contactR * contactR && p.invulnTimer <= 0) {
				this.hurtPlayer(e.damage, 0.42, callbacks);
				// Gentle push away so player isn't glued to enemy center
				const pushKb = e.kind === "boss" ? 26 : 105;
				e.kbX -= dirX * pushKb;
				e.kbY -= dirY * pushKb;
			}
		}

		// Single O(N) in-place compaction pass for dead & culled enemies (with object recycling)
		let enemyWrite = 0;
		for (let i = 0; i < enemies.length; i += 1) {
			const e = enemies[i];
			if (e.hp > 0) {
				enemies[enemyWrite++] = e;
			} else if (this.enemyPool.length < MAX_LATE_ENEMIES + 64) {
				this.enemyPool.push(e);
			}
		}
		enemies.length = enemyWrite;

		// 7. XP Gem Magnet Pull & Level-Up Check
		const magnetR2 = this.magnetRadius * this.magnetRadius;
		const collectR2 = (pRadius + 10) * (pRadius + 10);
		const xpMult = this.magnetXpMult * this.crownXpMult;

		let gemWrite = 0;
		for (let i = 0; i < s.gems.length; i += 1) {
			const gem = s.gems[i];
			gem.age += dt;
			const dx = px - gem.x;
			const dy = py - gem.y;
			const d2 = dx * dx + dy * dy;

			if (!gem.magnetized && d2 <= magnetR2) {
				gem.magnetized = true;
			}

			if (gem.magnetized && d2 > 1) {
				const d = Math.sqrt(d2);
				const pullSpeed = 420 + Math.min(260, gem.age * 160);
				gem.x += (dx / d) * pullSpeed * dt;
				gem.y += (dy / d) * pullSpeed * dt;
			}

			if (d2 <= collectR2) {
				p.xp += gem.value * xpMult;
				p.score += gem.value * 2;
				callbacks.onGemSound?.(gem.tier);
				this.gemPool.push(gem);

				while (p.xp >= p.xpToNext) {
					p.xp -= p.xpToNext;
					p.level += 1;
					p.xpToNext = xpRequiredForLevel(p.level);
					// Innate per-level resilience (+3 Max HP & heal) + Might (+1.5%/lv)
					p.maxHp = getPlayerMaxHp(p.level, s.skills.vitalHeart ?? 0);
					p.hp = Math.min(p.maxHp, p.hp + HP_PER_LEVEL);

					// Balanced milestone draft-control refills every 8 levels (Reroll -> Banish -> Skip)
					const milestone = getLevelDraftMilestone(p.level);
					if (milestone === "reroll") {
						s.rerolls += 1;
						this.addText(p.x, p.y - 28, "+1 Reroll", "#fcd36a", true);
					} else if (milestone === "banish") {
						s.banishes += 1;
						this.addText(p.x, p.y - 28, "+1 Banish", "#fda4af", true);
					} else if (milestone === "skip") {
						s.skips += 1;
						this.addText(p.x, p.y - 28, "+1 Skip", "#7dd3fc", true);
					}

					s.pendingLevelUps += 1;
				}
			} else {
				s.gems[gemWrite++] = gem;
			}
		}
		s.gems.length = gemWrite;

		// 8. World Pickups (Hearts, Magnet Shrines, Golden Chests, and Floating Map Passives!)
		const pickupR2 = (pRadius + 20) * (pRadius + 20);
		let pkWrite = 0;
		for (let i = 0; i < s.pickups.length; i += 1) {
			const pk = s.pickups[i];
			pk.age += dt;
			const dx = pk.x - px;
			const dy = pk.y - py;
			if (dx * dx + dy * dy > pickupR2) {
				s.pickups[pkWrite++] = pk;
				continue;
			}

			if (pk.kind === "heart") {
				const heal = Math.round(p.maxHp * 0.2);
				p.hp = Math.min(p.maxHp, p.hp + heal);
				this.addText(px, py - 20, `+${heal} HP`, "#4ade80", true);
				callbacks.onHealSound?.();
			} else if (pk.kind === "magnet") {
				for (let gi = 0; gi < s.gems.length; gi += 1) s.gems[gi].magnetized = true;
				this.showBanner("Astral Vacuum · Pulling All XP!", 1.8);
				callbacks.onMagnetSound?.();
			} else if (pk.kind === "chest") {
				s.pendingChests += 1;
			} else if (pk.kind === "passive" && pk.passiveId) {
				const pid = pk.passiveId;
				const def = SKILL_DEFS[pid];
				const prevLv = s.skills[pid] ?? 0;
				if (prevLv < def.maxLevel) {
					// Ground passive relics bypass MAX_PASSIVE_SLOTS (authentic Vampire Survivors rule)
					const nextLv = this.applySkillLevelUp(pid);
					let ownedPassiveCount = 0;
					for (let pi = 0; pi < PASSIVE_IDS.length; pi += 1) {
						if ((s.skills[PASSIVE_IDS[pi]] ?? 0) > 0) ownedPassiveCount += 1;
					}
					const exceededLimit = prevLv === 0 && ownedPassiveCount > MAX_PASSIVE_SLOTS;
					this.spawnParticles(pk.x, pk.y, def.color, 20, 145);
					this.spawnParticles(pk.x, pk.y, def.accent, 12, 95);
					this.addText(
						px,
						py - 24,
						prevLv === 0 ? `${def.name} Lv 1` : `${def.name} Lv ${nextLv}`,
						def.accent,
						true,
					);
					this.showBanner(
						exceededLimit
							? `Bonus Relic · ${def.name} (+Slot!)`
							: `Map Relic · ${def.name} Lv ${nextLv}`,
						2.4,
					);
					callbacks.onRelicSound?.();
				} else {
					const heal = Math.round(p.maxHp * 0.15);
					p.hp = Math.min(p.maxHp, p.hp + heal);
					p.score += 150;
					this.hudBuildVersion += 1;
					if (p.score > s.bestScore) {
						s.bestScore = p.score;
						callbacks.onBestScore?.(s.bestScore);
					}
					this.spawnParticles(pk.x, pk.y, def.accent, 14, 110);
					this.addText(px, py - 22, "+150 Score", "#fde047", true);
					this.showBanner(`${def.name} Maxed · +150 Score · +${heal} HP`, 2.0);
					callbacks.onHealSound?.();
				}
			}
		}
		s.pickups.length = pkWrite;

		// 9. Update VFX (Whip Slashes, Novas, Lightnings, Particles, Scorches, Floating Texts)
		let whipWrite = 0;
		for (let i = 0; i < s.whipSlashes.length; i += 1) {
			const w = s.whipSlashes[i];
			w.life -= dt;
			if (w.life > 0) {
				s.whipSlashes[whipWrite++] = w;
			} else {
				this.whipSlashPool.push(w);
			}
		}
		s.whipSlashes.length = whipWrite;

		let novaWrite = 0;
		for (let i = 0; i < s.novas.length; i += 1) {
			const n = s.novas[i];
			n.life -= dt;
			if (n.life <= 0) {
				this.novaPool.push(n);
				continue;
			}
			const prog = 1 - clamp(n.life / n.maxLife, 0, 1);
			const invP = 1 - prog;
			const startR = n.kind === "aura" || n.kind === "requiem" ? n.maxRadius * 0.72 : 14;
			n.radius = startR + (n.maxRadius - startR) * (1 - invP * invP);
			s.novas[novaWrite++] = n;
		}
		s.novas.length = novaWrite;

		let boltWrite = 0;
		for (let i = 0; i < s.lightnings.length; i += 1) {
			const b = s.lightnings[i];
			b.life -= dt;
			if (b.life > 0) s.lightnings[boltWrite++] = b;
		}
		s.lightnings.length = boltWrite;

		const particleDrag = Math.exp(-dt * 4);
		let ptWrite = 0;
		for (let i = 0; i < s.particles.length; i += 1) {
			const pt = s.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			pt.vx *= particleDrag;
			pt.vy *= particleDrag;
			pt.life -= dt;
			if (pt.life > 0) {
				s.particles[ptWrite++] = pt;
			} else {
				this.particlePool.push(pt);
			}
		}
		s.particles.length = ptWrite;

		let scorchWrite = 0;
		for (let i = 0; i < s.scorches.length; i += 1) {
			const sc = s.scorches[i];
			sc.life -= dt;
			if (sc.life > 0) {
				s.scorches[scorchWrite++] = sc;
			} else {
				this.scorchPool.push(sc);
			}
		}
		s.scorches.length = scorchWrite;

		let textWrite = 0;
		for (let i = 0; i < s.texts.length; i += 1) {
			const ft = s.texts[i];
			ft.y += ft.vy * dt;
			ft.life -= dt;
			if (ft.life > 0) {
				s.texts[textWrite++] = ft;
			} else {
				this.textPool.push(ft);
			}
		}
		s.texts.length = textWrite;

		// 10. Death, Treasure Chest Gamble, or Level-Up Draft transition
		if (p.hp <= 0) {
			if (p.score > s.bestScore) {
				s.bestScore = p.score;
				callbacks.onBestScore?.(s.bestScore);
			}
			s.phase = "gameover";
			callbacks.onGameOverSound?.();
			callbacks.onPhaseChange?.();
			return;
		}

		while (s.pendingChests > 0) {
			s.pendingChests -= 1;
			if (this.openTreasureChest(callbacks)) return;
		}

		if (s.pendingLevelUps > 0) {
			this.openNextDraftOrResume(callbacks);
		}
	}
}
