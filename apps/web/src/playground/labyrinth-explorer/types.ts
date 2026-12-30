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
	shardColor: string;
	goalColor: string;
	mapWall: string;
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
		skyTop: "#060e1a",
		skyBottom: "#10253a",
		floorTop: "#0a1724",
		floorBottom: "#16293a",
		fogRgb: { r: 10, g: 24, b: 39 },
		wallBase: { r: 78, g: 112, b: 138 },
		wallMortar: { r: 32, g: 50, b: 68 },
		wallAccent: { r: 56, g: 189, b: 248 },
		shardColor: "#38bdf8",
		goalColor: "#34d399",
		mapWall: "#1b3347",
		mapFloor: "#0a1520",
	},
	{
		id: "obsidian",
		name: "Obsidian Vault",
		skyTop: "#0b0716",
		skyBottom: "#1f1238",
		floorTop: "#110a1f",
		floorBottom: "#221536",
		fogRgb: { r: 20, g: 12, b: 36 },
		wallBase: { r: 86, g: 76, b: 124 },
		wallMortar: { r: 38, g: 30, b: 62 },
		wallAccent: { r: 192, g: 132, b: 252 },
		shardColor: "#c084fc",
		goalColor: "#34d399",
		mapWall: "#2c2046",
		mapFloor: "#0f0a1c",
	},
	{
		id: "ember",
		name: "Ember Catacombs",
		skyTop: "#140807",
		skyBottom: "#2d130e",
		floorTop: "#170b09",
		floorBottom: "#2c1712",
		fogRgb: { r: 30, g: 14, b: 11 },
		wallBase: { r: 124, g: 82, b: 68 },
		wallMortar: { r: 56, g: 33, b: 26 },
		wallAccent: { r: 251, g: 146, b: 60 },
		shardColor: "#fbbf24",
		goalColor: "#4ade80",
		mapWall: "#45261e",
		mapFloor: "#170b09",
	},
	{
		id: "frost",
		name: "Glacial Archive",
		skyTop: "#07131d",
		skyBottom: "#133146",
		floorTop: "#0c1f2e",
		floorBottom: "#1b394e",
		fogRgb: { r: 14, g: 36, b: 52 },
		wallBase: { r: 108, g: 148, b: 172 },
		wallMortar: { r: 46, g: 76, b: 98 },
		wallAccent: { r: 103, g: 232, b: 249 },
		shardColor: "#67e8f9",
		goalColor: "#fbbf24",
		mapWall: "#25465d",
		mapFloor: "#0b1a26",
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
