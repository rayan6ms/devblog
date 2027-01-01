export type Vec2 = {
	x: number;
	y: number;
};

export type WeaponId =
	| "arcBolt"
	| "solarBlades"
	| "stormCoil"
	| "frostNova"
	| "blightFlask"
	| "phantomDaggers";

export type PassiveId = "swiftBoots" | "astralMagnet" | "vitalHeart" | "focusLens";

export type SkillId = WeaponId | PassiveId;

export type SkillCategory = "weapon" | "passive";

export type SkillDef = {
	id: SkillId;
	name: string;
	category: SkillCategory;
	color: string;
	accent: string;
	maxLevel: number;
	shortTag: string;
	summary: string;
};

export type SkillStatDelta = {
	label: string;
	before?: string;
	value: string;
};

export type DraftChoice = {
	id: SkillId;
	currentLevel: number;
	nextLevel: number;
	isNew: boolean;
	isMax: boolean;
	summary: string;
	changes: string[];
	stats: SkillStatDelta[];
};

export type EnemyKind = "swarmer" | "ghoul" | "charger" | "spitter" | "golem" | "boss";

export type PlayerState = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	facingAngle: number;
	facingX: 1 | -1;
	leanAngle: number;
	stepDustAcc: number;
	radius: number;
	hp: number;
	maxHp: number;
	invulnTimer: number;
	hurtFlash: number;
	walkCycle: number;
	xp: number;
	xpToNext: number;
	level: number;
	kills: number;
	score: number;
	regenAcc: number;
};

export type EnemyState = {
	id: number;
	kind: EnemyKind;
	x: number;
	y: number;
	vx: number;
	vy: number;
	kbX: number;
	kbY: number;
	radius: number;
	hp: number;
	maxHp: number;
	speed: number;
	damage: number;
	xpValue: number;
	elite: boolean;
	hitFlash: number;
	chillTimer: number;
	animPhase: number;
	// Special behaviors (Charger dash / Spitter shoot / Boss nova)
	actionTimer: number;
	telegraphTimer: number;
	dashDirX: number;
	dashDirY: number;
	dashTime: number;
	// Per-weapon damage throttle
	bladeCooldown: number;
	poolCooldown: number;
};

export type Projectile = {
	id: number;
	fromPlayer: boolean;
	kind: "bolt" | "dagger" | "flask" | "enemyOrb";
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	damage: number;
	pierce: number;
	knockback: number;
	color: string;
	life: number;
	maxLife: number;
	/** Inline zero-allocation pierce hit tracking (covers pierce 1..3 with integer compares) */
	hitCount: number;
	hitId0: number;
	hitId1: number;
	hitId2: number;
	extraHitIds?: Set<number>;
	// For arcing blight flask
	targetX?: number;
	targetY?: number;
	poolRadius?: number;
	poolDuration?: number;
	poolDps?: number;
};

export type GroundPool = {
	x: number;
	y: number;
	radius: number;
	dps: number;
	life: number;
	maxLife: number;
};

export type LightningBolt = {
	points: Vec2[];
	life: number;
	maxLife: number;
};

export type NovaWave = {
	x: number;
	y: number;
	radius: number;
	maxRadius: number;
	color: string;
	life: number;
	maxLife: number;
};

export type XpGem = {
	id: number;
	x: number;
	y: number;
	value: number;
	tier: 1 | 2 | 3;
	magnetized: boolean;
	age: number;
};

export type WorldPickup = {
	id: number;
	x: number;
	y: number;
	kind: "heart" | "magnet" | "chest";
	age: number;
};

export type Particle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	color: string;
	life: number;
	maxLife: number;
};

export type ScorchMark = {
	x: number;
	y: number;
	radius: number;
	color: string;
	life: number;
	maxLife: number;
};

export type FloatingText = {
	x: number;
	y: number;
	vy: number;
	text: string;
	color: string;
	crit: boolean;
	life: number;
	maxLife: number;
};

export type GamePhase = "intro" | "playing" | "levelUp" | "paused" | "victory" | "gameover";

export type HudSnapshot = {
	phase: GamePhase;
	elapsed: number;
	level: number;
	xp: number;
	xpToNext: number;
	hp: number;
	maxHp: number;
	kills: number;
	score: number;
	bestScore: number;
	waveLabel: string;
	bossHp: number;
	bossMaxHp: number;
	bossName: string | null;
	skills: Partial<Record<SkillId, number>>;
	draftChoices: DraftChoice[];
	banner: string | null;
	endless: boolean;
};

export const TAU = Math.PI * 2;
export const BEST_SCORE_KEY = "playground.survival-shooter.best-v2";

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}
