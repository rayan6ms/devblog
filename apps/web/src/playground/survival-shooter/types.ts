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
	| "phantomDaggers"
	| "crimsonAura"
	| "venomTrail"
	| "bloodWhip"
	| "ironAxe"
	| "silverCross"
	| "emberStaff"
	| "runeChakram"
	| "cryptBone"
	| "duskFamiliar";

export type PassiveId =
	| "swiftBoots"
	| "astralMagnet"
	| "vitalHeart"
	| "focusLens"
	| "ironAegis"
	| "chronoHourglass"
	| "ritualCenser"
	| "soulChalice"
	| "warBracer"
	| "duskSeal"
	| "fortuneClover"
	| "echoRing"
	| "mirrorShard"
	| "cursedSkull"
	| "royalCrown";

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
	/** Paired passive (for weapons) or paired weapon (for passives) that unlocks Evolution. */
	synergyWith: SkillId;
	/** Evolution metadata (only present on weapons). */
	evolution?: {
		name: string;
		shortTag: string;
		color: string;
		accent: string;
		summary: string;
		passiveId: PassiveId;
	};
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
	isEvolution: boolean;
	synergyId: SkillId;
	synergyOwned: boolean;
	title: string;
	shortTag: string;
	summary: string;
	changes: string[];
	stats: SkillStatDelta[];
};

export type EnemyKind =
	| "swarmer"
	| "ghoul"
	| "wraith"
	| "charger"
	| "spitter"
	| "gargoyle"
	| "bloater"
	| "knight"
	| "vampire"
	| "necromancer"
	| "executioner"
	| "golem"
	| "boss";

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
	/** Tracks kills toward Blood Chalice deterministic siphon heal */
	chaliceKillAcc: number;
	/** Distance traveled accumulator for Nightshade Trail puddle drops */
	trailDistAcc: number;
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
	/** Enemies cursed by evolved Sanctum Aura (Soul Requiem) take bonus damage */
	curseTimer: number;
	/** Enemies poisoned by Nightshade Trail (for Abyssal Mire death bursts & visual tint) */
	poisonTimer: number;
	animPhase: number;
	// Special behaviors (Charger dash / Spitter shoot / Boss attack cycle)
	actionTimer: number;
	telegraphTimer: number;
	dashDirX: number;
	dashDirY: number;
	dashTime: number;
	bossPattern: number;
	// Per-weapon damage throttles
	bladeCooldown: number;
	poolCooldown: number;
	auraCooldown: number;
	trailCooldown: number;
};

export type ProjectileKind =
	| "bolt"
	| "astralLance"
	| "dagger"
	| "wraithDagger"
	| "flask"
	| "crucibleFlask"
	| "frostShard"
	| "axe"
	| "deathAxe"
	| "cross"
	| "heavenSword"
	| "fireball"
	| "meteor"
	| "chakram"
	| "prismStar"
	| "bone"
	| "ossuarySkull"
	| "ravenFeather"
	| "eclipseFeather"
	| "spitterBolt"
	| "hexBolt"
	| "bossShard";

export type Projectile = {
	id: number;
	fromPlayer: boolean;
	kind: ProjectileKind;
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Optional acceleration (gravity for Executioner's Axe, return pull for Silver Cross boomerang) */
	ax: number;
	ay: number;
	/** Optional splash explosion radius on hit (Ember Staff fireball / Inferno Meteor) */
	splashRadius: number;
	/** Optional bonus crit chance on this projectile (e.g., Heaven Sword) */
	bonusCrit: number;
	/** Whether a boomerang projectile has reversed direction to slice foes again on return */
	returned?: boolean;
	/** Remaining screen-edge bounces (Runetracer / Prism Supernova) or mob-to-mob bounces (Crypt Bone / Ossuary Storm) */
	bouncesLeft?: number;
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
	// For arcing blight flask / plague crucible
	targetX?: number;
	targetY?: number;
	poolRadius?: number;
	poolDuration?: number;
	poolDps?: number;
	poolKind?: "blight" | "crucible";
};

/** Transient horizontal crescent slash from Hunter's Whip / Sanguine Lash */
export type WhipSlash = {
	x: number;
	y: number;
	dirX: 1 | -1;
	width: number;
	height: number;
	evolved: boolean;
	life: number;
	maxLife: number;
};

export type GroundPoolKind = "blight" | "crucible" | "venom" | "abyssalMire";

export type GroundPool = {
	kind: GroundPoolKind;
	x: number;
	y: number;
	radius: number;
	dps: number;
	life: number;
	maxLife: number;
	slowFactor: number;
	seed: number;
	/** Optional burst timer for evolved Plague Crucible spore pops */
	burstTimer: number;
};

/** Telegraphed ground hazard: Dread Warden hellfire rune sigil or Cinder Husk death blast. */
export type HazardZone = {
	kind: "bossSigil" | "cinderBlast";
	x: number;
	y: number;
	casterX: number;
	casterY: number;
	radius: number;
	damage: number;
	/** Optional friendly-fire splash damage dealt to nearby monsters on cinderBlast detonation */
	enemySplashDamage?: number;
	timer: number;
	maxTimer: number;
	detonated: boolean;
	linger: number;
};

export type LightningBolt = {
	points: Vec2[];
	life: number;
	maxLife: number;
	evolved: boolean;
};

export type NovaWave = {
	x: number;
	y: number;
	radius: number;
	maxRadius: number;
	color: string;
	life: number;
	maxLife: number;
	kind:
		| "frost"
		| "cataclysm"
		| "aura"
		| "requiem"
		| "venomBurst"
		| "sigilBlast"
		| "thunderBlast"
		| "crucibleBurst"
		| "fireBurst"
		| "prismBurst";
};

export type XpGem = {
	id: number;
	x: number;
	y: number;
	value: number;
	tier: 1 | 2 | 3 | 4;
	magnetized: boolean;
	age: number;
};

export type WorldPickup = {
	id: number;
	x: number;
	y: number;
	kind: "heart" | "magnet" | "chest" | "passive";
	/** Which passive item this floating map relic grants when kind === "passive" */
	passiveId?: PassiveId;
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

export type GamePhase =
	| "intro"
	| "playing"
	| "levelUp"
	| "chest"
	| "paused"
	| "victory"
	| "gameover";

export type ChestRewardItem = {
	kind: "evolution" | "upgrade" | "gold";
	skillId?: SkillId;
	title: string;
	subtitle: string;
	accent: string;
	fromLevel?: number;
	toLevel?: number;
	isEvolved?: boolean;
};

export type ChestReveal = {
	id: number;
	tier: 1 | 3 | 5;
	items: ChestRewardItem[];
	healed: number;
	bonusScore: number;
	bonusRerolls: number;
	hasEvolution: boolean;
};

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
	evolved: Partial<Record<WeaponId, boolean>>;
	banned: Partial<Record<SkillId, boolean>>;
	/** Uncollected passive relics currently floating on the map */
	mapPassives: PassiveId[];
	rerolls: number;
	skips: number;
	banishes: number;
	canReroll: boolean;
	draftChoices: DraftChoice[];
	chestReveal: ChestReveal | null;
	banner: string | null;
	endless: boolean;
};

export const TAU = Math.PI * 2;
export const BEST_SCORE_KEY = "playground.survival-shooter.best-v2";

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}
