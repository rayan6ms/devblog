export type Vec2 = {
	x: number;
	y: number;
};

export type Rgb = {
	r: number;
	g: number;
	b: number;
};

export type ThemeId = "citadel" | "obsidian" | "frost" | "ember";

export type MazeTheme = {
	id: ThemeId;
	name: string;
	skyTop: string;
	skyBottom: string;
	floorTop: string;
	floorBottom: string;
	fogRgb: Rgb;
	wallBase: Rgb;
	wallMortar: Rgb;
	wallAccent: Rgb;
	floorBase: Rgb;
	floorAccent: Rgb;
	ceilBase: Rgb;
	torchRgb: Rgb;
	shardColor: string;
	goalColor: string;
	mapWall: string;
	mapWallTop: string;
	mapFloor: string;
};

export type MazeCell = {
	walls: [boolean, boolean, boolean, boolean]; // N, E, S, W
};

export type MazeData = {
	cols: number;
	rows: number;
	mapWidth: number;
	mapHeight: number;
	grid: Uint8Array; // 0 = open, 1 = standard wall, 2 = accented wall
	explored: Uint8Array;
	cells: MazeCell[];
	start: Vec2;
	goal: Vec2;
	startCell: number;
	goalCell: number;
};

export type RayHit = {
	distance: number;
	perpDist: number;
	hitX: number;
	hitY: number;
	cellX: number;
	cellY: number;
	wallType: number;
	side: 0 | 1;
	texU: number;
};

export type PickupKind = "shard" | "medkit";

export type Pickup = {
	id: number;
	x: number;
	y: number;
	kind: PickupKind;
	collected: boolean;
};

export type EnemyKind = "stalker" | "wraith" | "brute";

export type Enemy = {
	id: number;
	kind: EnemyKind;
	x: number;
	y: number;
	vx: number;
	vy: number;
	hp: number;
	maxHp: number;
	speed: number;
	alert: boolean;
	lostTimer: number;
	attackCooldown: number;
	windupTimer: number;
	hitFlash: number;
	revealedUntil: number;
	patrolTarget: Vec2 | null;
	animPhase: number;
};

export type Projectile = {
	id: number;
	fromPlayer: boolean;
	x: number;
	y: number;
	vx: number;
	vy: number;
	color: string;
	life: number;
};

export type WallDecal = {
	x: number;
	y: number;
	side: 0 | 1;
	heightRatio: number; // 0..1 vertical coordinate on wall where the shot struck
	age: number;
	maxAge: number;
};

export type Spark3D = {
	x: number;
	y: number;
	z: number; // 0 = floor, 1 = ceiling
	vx: number;
	vy: number;
	vz: number;
	color: string;
	life: number;
	maxLife: number;
	size: number;
};

export type TracerBeam = {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	z2: number;
	life: number;
	maxLife: number;
};

export type GamePhase = "intro" | "playing" | "paused" | "floorClear" | "gameover";

export type EndReason = "none" | "death" | "time";

export type HitMarkerState = {
	timer: number;
	kind: "hit" | "crit" | "kill";
};

export type HudSnapshot = {
	phase: GamePhase;
	endReason: EndReason;
	floor: number;
	score: number;
	bestScore: number;
	timeLeft: number;
	hp: number;
	maxHp: number;
	ammo: number;
	magSize: number;
	reloading: boolean;
	reloadProgress: number;
	shardsCollected: number;
	shardsTotal: number;
	totalShardsRun: number;
	enemiesAlive: number;
	goalDistance: number;
	themeName: string;
	radarReady: boolean;
	radarCooldown: number;
	pointerLocked: boolean;
	banner: string | null;
};

export const TAU = Math.PI * 2;
export const FOV = Math.PI / 2.85; // ~63 deg crisp FPS FOV
export const PLAYER_RADIUS = 0.24;
export const ENEMY_RADIUS = 0.26;
export const GOAL_RADIUS = 0.65;
export const PICKUP_RADIUS = 0.55;
export const LOOK_PITCH_LIMIT = 0.34;
export const MAX_RAY_DIST = 48;

export const BEST_SCORE_KEY = "playground.labyrinth-explorer.best-score";
export const SENSITIVITY_KEY = "playground.labyrinth-explorer.mouse-sensitivity";

export const THEMES: readonly MazeTheme[] = [
	{
		id: "citadel",
		name: "Sunken Citadel",
		skyTop: "#090c14",
		skyBottom: "#121b2b",
		floorTop: "#0c111a",
		floorBottom: "#17202e",
		fogRgb: { r: 11, g: 16, b: 26 },
		wallBase: { r: 96, g: 108, b: 124 },
		wallMortar: { r: 28, g: 34, b: 46 },
		wallAccent: { r: 72, g: 196, b: 238 },
		floorBase: { r: 58, g: 66, b: 79 },
		floorAccent: { r: 84, g: 98, b: 114 },
		ceilBase: { r: 44, g: 50, b: 64 },
		torchRgb: { r: 255, g: 176, b: 76 },
		shardColor: "#56ccf2",
		goalColor: "#34d399",
		mapWall: "#2c384a",
		mapWallTop: "#495b75",
		mapFloor: "#111722",
	},
	{
		id: "obsidian",
		name: "Obsidian Vault",
		skyTop: "#0c0814",
		skyBottom: "#1c1230",
		floorTop: "#0f0b1a",
		floorBottom: "#1e1630",
		fogRgb: { r: 16, g: 11, b: 28 },
		wallBase: { r: 92, g: 82, b: 116 },
		wallMortar: { r: 26, g: 20, b: 42 },
		wallAccent: { r: 196, g: 132, b: 252 },
		floorBase: { r: 54, g: 46, b: 74 },
		floorAccent: { r: 86, g: 72, b: 116 },
		ceilBase: { r: 40, g: 34, b: 58 },
		torchRgb: { r: 232, g: 152, b: 255 },
		shardColor: "#c084fc",
		goalColor: "#34d399",
		mapWall: "#352852",
		mapWallTop: "#54427d",
		mapFloor: "#120d21",
	},
	{
		id: "ember",
		name: "Ember Catacombs",
		skyTop: "#140908",
		skyBottom: "#29120e",
		floorTop: "#170b0a",
		floorBottom: "#2b1612",
		fogRgb: { r: 24, g: 11, b: 10 },
		wallBase: { r: 122, g: 84, b: 70 },
		wallMortar: { r: 38, g: 22, b: 18 },
		wallAccent: { r: 251, g: 146, b: 60 },
		floorBase: { r: 74, g: 50, b: 44 },
		floorAccent: { r: 108, g: 72, b: 58 },
		ceilBase: { r: 54, g: 34, b: 30 },
		torchRgb: { r: 255, g: 156, b: 64 },
		shardColor: "#fbbf24",
		goalColor: "#4ade80",
		mapWall: "#4d2b22",
		mapWallTop: "#754335",
		mapFloor: "#1a0e0c",
	},
	{
		id: "frost",
		name: "Glacial Archive",
		skyTop: "#08121b",
		skyBottom: "#12293b",
		floorTop: "#0b1925",
		floorBottom: "#183246",
		fogRgb: { r: 12, g: 28, b: 42 },
		wallBase: { r: 104, g: 132, b: 152 },
		wallMortar: { r: 34, g: 54, b: 70 },
		wallAccent: { r: 103, g: 232, b: 249 },
		floorBase: { r: 62, g: 84, b: 102 },
		floorAccent: { r: 96, g: 128, b: 150 },
		ceilBase: { r: 46, g: 64, b: 80 },
		torchRgb: { r: 130, g: 228, b: 255 },
		shardColor: "#67e8f9",
		goalColor: "#fbbf24",
		mapWall: "#27475e",
		mapWallTop: "#426f8f",
		mapFloor: "#0d1c29",
	},
];

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

export function wrapAngle(angle: number): number {
	let a = angle;
	while (a <= -Math.PI) a += TAU;
	while (a > Math.PI) a -= TAU;
	return a;
}

export function dist2D(ax: number, ay: number, bx: number, by: number): number {
	return Math.hypot(ax - bx, ay - by);
}

export function createRng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
		return s / 4_294_967_296;
	};
}
