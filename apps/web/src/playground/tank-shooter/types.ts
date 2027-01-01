export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI * 0.5;

export type TeamId = 0 | 1 | 2 | 3;

export type TeamMeta = {
	id: TeamId;
	name: string;
	fill: string;
	stroke: string;
	baseFill: string;
	minimapFill: string;
	corner: "tl" | "tr" | "bl" | "br";
};

export const TEAMS: readonly TeamMeta[] = [
	{
		id: 0,
		name: "Blue",
		fill: "#00b2e1",
		stroke: "#0085a8",
		baseFill: "rgba(0, 178, 225, 0.22)",
		minimapFill: "rgba(0, 178, 225, 0.55)",
		corner: "tl",
	},
	{
		id: 1,
		name: "Red",
		fill: "#f14e54",
		stroke: "#b43a3f",
		baseFill: "rgba(241, 78, 84, 0.22)",
		minimapFill: "rgba(241, 78, 84, 0.55)",
		corner: "br",
	},
	{
		id: 2,
		name: "Purple",
		fill: "#bf7ff5",
		stroke: "#8f5fb8",
		baseFill: "rgba(191, 127, 245, 0.22)",
		minimapFill: "rgba(191, 127, 245, 0.55)",
		corner: "tr",
	},
	{
		id: 3,
		name: "Green",
		fill: "#00e16e",
		stroke: "#00a852",
		baseFill: "rgba(0, 225, 110, 0.22)",
		minimapFill: "rgba(0, 225, 110, 0.55)",
		corner: "bl",
	},
];

export type StatKey =
	| "regen"
	| "maxHp"
	| "bodyDmg"
	| "bulletSpd"
	| "bulletPen"
	| "bulletDmg"
	| "reload"
	| "moveSpd";

export const STAT_KEYS: readonly StatKey[] = [
	"regen",
	"maxHp",
	"bodyDmg",
	"bulletSpd",
	"bulletPen",
	"bulletDmg",
	"reload",
	"moveSpd",
];

export const MELEE_STAT_KEYS: readonly StatKey[] = ["regen", "maxHp", "bodyDmg", "moveSpd"];

export type StatMeta = {
	key: StatKey;
	label: string;
	shortLabel: string;
	color: string;
	hotkey: number;
};

export const STAT_META: readonly StatMeta[] = [
	{ key: "regen", label: "Health Regen", shortLabel: "Regen", color: "#e7b089", hotkey: 1 },
	{ key: "maxHp", label: "Max Health", shortLabel: "Max HP", color: "#e566ea", hotkey: 2 },
	{ key: "bodyDmg", label: "Body Damage", shortLabel: "Body", color: "#a64dff", hotkey: 3 },
	{ key: "bulletSpd", label: "Bullet Speed", shortLabel: "B. Spd", color: "#6690ea", hotkey: 4 },
	{ key: "bulletPen", label: "Bullet Penetration", shortLabel: "Pen", color: "#ead266", hotkey: 5 },
	{ key: "bulletDmg", label: "Bullet Damage", shortLabel: "B. Dmg", color: "#ea6666", hotkey: 6 },
	{ key: "reload", label: "Reload", shortLabel: "Reload", color: "#92ea66", hotkey: 7 },
	{ key: "moveSpd", label: "Movement Speed", shortLabel: "Speed", color: "#66eae5", hotkey: 8 },
];

export type TankStats = Record<StatKey, number>;

export type TankClassId =
	| "basic"
	| "twin"
	| "sniper"
	| "machineGun"
	| "flankGuard"
	| "smasher"
	| "tripleShot"
	| "quadTank"
	| "twinFlank"
	| "assassin"
	| "overseer"
	| "destroyer"
	| "gunner"
	| "triangle"
	| "triplet"
	| "pentaShot"
	| "octoTank"
	| "tripleTwin"
	| "ranger"
	| "overlord"
	| "necromancer"
	| "annihilator"
	| "hybrid"
	| "streamliner"
	| "booster"
	| "fighter"
	| "spike";

export type BarrelShape = "rect" | "trapezoid" | "spawner" | "reverseTrapezoid";

export type BarrelSpec = {
	angle: number; // relative to tank facing angle (radians)
	length: number; // multiplier of tank radius
	width: number; // multiplier of tank radius
	offsetX?: number; // forward offset along barrel axis (radius mul)
	offsetY?: number; // lateral offset perpendicular to barrel axis (radius mul)
	shape?: BarrelShape;
	delay?: number; // 0..1 phase offset in reload cycle
	canFire?: boolean; // false for cosmetic base collars (e.g. Ranger base)
	isSpawner?: boolean; // spawns controllable drones
	autoDrone?: boolean; // spawns autonomous guard drones (Hybrid)
	maxAutoDrones?: number;
	damageMul?: number;
	penMul?: number;
	speedMul?: number;
	reloadMul?: number;
	recoilMul?: number;
	spread?: number; // radians random half-spread
	lifeMul?: number;
	bulletSizeMul?: number;
};

export type BodyDecoration =
	| { kind: "hex"; radiusMul: number; spinSpeed: number }
	| { kind: "spikes"; outerMul: number; innerMul: number; count: number; spinSpeed: number };

export type TankClassDef = {
	id: TankClassId;
	name: string;
	tier: 0 | 1 | 2 | 3;
	role: string;
	bodyShape: "circle" | "square";
	meleeOnly?: boolean;
	fovMul: number; // camera zoom-out multiplier (1.0 = Basic, 1.38 = Ranger)
	moveSpeedMul?: number;
	bodyDmgBonus?: number;
	maxHpBonus?: number;
	damageMul?: number;
	penMul?: number;
	speedMul?: number;
	reloadMul?: number;
	recoilMul?: number;
	droneCap?: number;
	droneShape?: "triangle" | "square";
	droneSpeedMul?: number;
	droneHpMul?: number;
	droneDmgMul?: number;
	infectSquares?: boolean;
	decoration?: BodyDecoration;
	barrels: readonly BarrelSpec[];
	upgrades: readonly TankClassId[];
	cardTop: string;
	cardBottom: string;
};

export type ShapeKind = "square" | "triangle" | "pentagon" | "alphaPentagon" | "crasher";

export type ShapeEntity = {
	id: number;
	kind: ShapeKind;
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	rot: number;
	rotSpeed: number;
	driftAngle: number;
	hp: number;
	maxHp: number;
	bodyDmg: number;
	xp: number;
	shiny: boolean;
	hitFlash: number;
	dying: boolean;
	dieTimer: number;
	dead: boolean;
	lastDamagedAt: number;
	inNest: boolean;
	crasherSize?: "small" | "large";
	crasherTargetId?: number;
	provokedUntil?: number;
};

export type ProjectileKind = "bullet" | "drone" | "protector";

export type ProjectileEntity = {
	id: number;
	kind: ProjectileKind;
	ownerId: number;
	team: TeamId;
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	hp: number;
	maxHp: number;
	damage: number;
	speed: number;
	life: number;
	maxLife: number;
	rot: number;
	shape: "circle" | "triangle" | "square";
	autoDrone: boolean;
	hitFlash: number;
	dying: boolean;
	dieTimer: number;
	dead: boolean;
	// Protector home anchor & patrol metadata
	homeX?: number;
	homeY?: number;
	patrolPhase?: number;
	respawnTimer?: number;
};

export type BotArchetype = "sniper" | "spammer" | "flanker" | "drone" | "rammer";

export type BotPersona = "farmer" | "casual" | "hunter" | "veteran";

export type BotBrain = {
	archetype: BotArchetype;
	persona: BotPersona;
	preferredPath: readonly TankClassId[];
	targetTankId: number;
	targetShapeId: number;
	state: "farm" | "fight" | "retreat" | "roam";
	strafeDir: number;
	strafeTimer: number;
	roamX: number;
	roamY: number;
	roamTimer: number;
	aimAngle: number;
	thinkTimer: number;
	aimLeadError: number;
	aimNoiseTarget: number;
	aimNoiseTimer: number;
	aimSkill: number;
	aggression: number;
	retreatHp: number;
	reactionDelay: number;
	alertUntil: number;
	alertX: number;
	alertY: number;
	lastNoticedDmgAt: number;
	trackedVx: number;
	trackedVy: number;
	spinAngle: number;
};

export type TankEntity = {
	id: number;
	name: string;
	isPlayer: boolean;
	team: TeamId;
	classId: TankClassId;
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	angle: number;
	hp: number;
	maxHp: number;
	hpDisplay: number;
	level: number;
	xp: number;
	score: number;
	kills: number;
	statPoints: number;
	stats: TankStats;
	barrelTimers: number[];
	barrelKicks: number[];
	droneTimer: number;
	hitFlash: number;
	lastDamagedAt: number;
	lastDamagedById: number;
	lastDamagedByName: string;
	lastDamagedByClass: TankClassId | null;
	lastDamagedByTeam: TeamId | null;
	spawnProtection: number;
	dead: boolean;
	respawnTimer: number;
	aliveTime: number;
	decoAngle: number;
	firing: boolean;
	repelling: boolean;
	aimX: number;
	aimY: number;
	bot: BotBrain | null;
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

export type LeaderboardRow = {
	id: number;
	name: string;
	team: TeamId;
	score: number;
	classId: TankClassId;
	isPlayer: boolean;
};

export type DeathSummary = {
	killerName: string;
	killerClass: TankClassId | null;
	killerTeam: TeamId | null;
	score: number;
	level: number;
	kills: number;
	aliveSec: number;
	classId: TankClassId;
};

export type TouchStickState = {
	active: boolean;
	pointerId: number;
	originX: number;
	originY: number;
	curX: number;
	curY: number;
	maxRadius: number;
};

export type HudSnapshot = {
	phase: "title" | "playing" | "dead";
	playerName: string;
	playerTeam: TeamId;
	classId: TankClassId;
	className: string;
	level: number;
	xpInLevel: number;
	xpForNext: number;
	score: number;
	kills: number;
	hp: number;
	maxHp: number;
	statPoints: number;
	stats: TankStats;
	meleeOnly: boolean;
	upgrades: readonly TankClassId[];
	leaderboard: LeaderboardRow[];
	fps: number;
	autoFire: boolean;
	autoSpin: boolean;
	banner: string | null;
	death: DeathSummary | null;
};

export const WORLD_SIZE = 6400;
export const BASE_SIZE = 1280; // 40 x 40 grid squares (32px/tile), matching original diep.io 4-TDM
export const BASE_GUARD_MARGIN = 280;
export const BASE_GUARD_RADIUS = BASE_SIZE + BASE_GUARD_MARGIN;
export const NEST_HALF = 820;
export const LEVEL_CAP = 45;

export function getTeamBaseBounds(team: TeamId): {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
} {
	if (team === 0) {
		return { minX: 0, minY: 0, maxX: BASE_SIZE, maxY: BASE_SIZE };
	}
	if (team === 1) {
		return {
			minX: WORLD_SIZE - BASE_SIZE,
			minY: WORLD_SIZE - BASE_SIZE,
			maxX: WORLD_SIZE,
			maxY: WORLD_SIZE,
		};
	}
	if (team === 2) {
		return {
			minX: WORLD_SIZE - BASE_SIZE,
			minY: 0,
			maxX: WORLD_SIZE,
			maxY: BASE_SIZE,
		};
	}
	return {
		minX: 0,
		minY: WORLD_SIZE - BASE_SIZE,
		maxX: BASE_SIZE,
		maxY: WORLD_SIZE,
	};
}

/**
 * Exact Euclidean distance outside a team's colored safe base box.
 * Returns 0 when inside the base box.
 */
export function distanceOutsideTeamBase(team: TeamId, x: number, y: number): number {
	const b = getTeamBaseBounds(team);
	const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
	const dy = y < b.minY ? b.minY - y : y > b.maxY ? y - b.maxY : 0;
	return Math.hypot(dx, dy);
}

export function clamp(v: number, min: number, max: number): number {
	return v < min ? min : v > max ? max : v;
}

export function angleDiff(from: number, to: number): number {
	return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
