export const TAU = Math.PI * 2;

export type BiomeId = "forest" | "redclay" | "autumn" | "fern";

export type BiomeTheme = {
	id: BiomeId;
	name: string;
	soilBase: string;
	soilMid: string;
	soilDark: string;
	sunDapple: string;
	leafColors: readonly string[];
	rockFill: string;
	rockHighlight: string;
	rockShadow: string;
	mossColor: string;
	moundOuter: string;
	moundMid: string;
	moundInner: string;
	foodTrailRgb: readonly [number, number, number];
	homeTrailRgb: readonly [number, number, number];
	alarmTrailRgb: readonly [number, number, number];
};

export const BIOMES: readonly BiomeTheme[] = [
	{
		id: "forest",
		name: "Sunlit Forest Floor",
		soilBase: "#2f2519",
		soilMid: "#433423",
		soilDark: "#1d160e",
		sunDapple: "rgba(252, 224, 148, 0.135)",
		leafColors: ["#58783e", "#7a8f40", "#966934", "#446132"],
		rockFill: "#5c5750",
		rockHighlight: "#827a6f",
		rockShadow: "#292520",
		mossColor: "#53783d",
		moundOuter: "#543b24",
		moundMid: "#755335",
		moundInner: "#966d48",
		foodTrailRgb: [242, 186, 78],
		homeTrailRgb: [116, 184, 168],
		alarmTrailRgb: [224, 88, 76],
	},
	{
		id: "redclay",
		name: "Redclay Hollow",
		soilBase: "#472318",
		soilMid: "#5c2e1f",
		soilDark: "#2b130c",
		sunDapple: "rgba(255, 198, 128, 0.12)",
		leafColors: ["#9e6530", "#b87a35", "#6e5c32", "#874026"],
		rockFill: "#7a5b4a",
		rockHighlight: "#a17d68",
		rockShadow: "#3b281f",
		mossColor: "#6d7d3d",
		moundOuter: "#7a3b24",
		moundMid: "#a15132",
		moundInner: "#c46b45",
		foodTrailRgb: [252, 212, 92],
		homeTrailRgb: [122, 206, 194],
		alarmTrailRgb: [242, 84, 74],
	},
	{
		id: "autumn",
		name: "Autumn Leaf Litter",
		soilBase: "#2a1e16",
		soilMid: "#3b291d",
		soilDark: "#1a110c",
		sunDapple: "rgba(250, 186, 98, 0.11)",
		leafColors: ["#b53d22", "#d47924", "#cfa030", "#822d1e"],
		rockFill: "#5c534b",
		rockHighlight: "#82766b",
		rockShadow: "#2b241f",
		mossColor: "#637338",
		moundOuter: "#593822",
		moundMid: "#7a4f30",
		moundInner: "#9c6840",
		foodTrailRgb: [248, 196, 78],
		homeTrailRgb: [118, 192, 182],
		alarmTrailRgb: [232, 82, 74],
	},
	{
		id: "fern",
		name: "Mossy Fern Glade",
		soilBase: "#18281c",
		soilMid: "#223827",
		soilDark: "#0f1a12",
		sunDapple: "rgba(170, 232, 148, 0.105)",
		leafColors: ["#3e733b", "#549144", "#2e5930", "#6da14c"],
		rockFill: "#4d5950",
		rockHighlight: "#708074",
		rockShadow: "#202922",
		mossColor: "#589444",
		moundOuter: "#3b3a24",
		moundMid: "#575234",
		moundInner: "#756d46",
		foodTrailRgb: [246, 206, 86],
		homeTrailRgb: [108, 204, 178],
		alarmTrailRgb: [236, 92, 82],
	},
];

export type AntCaste = "worker" | "scout" | "soldier";

export type AntState = "forage" | "return" | "defend" | "flee";

export type AntEntity = {
	id: number;
	caste: AntCaste;
	x: number;
	y: number;
	vx: number;
	vy: number;
	angle: number;
	targetAngle: number;
	/** Smooth persistent wander drift so ants walk calmly instead of jittering */
	wanderTurn: number;
	smoothedWander: number;
	wanderTimer: number;
	avoidSide: 1 | -1;
	avoidTimer: number;
	turnBoostTimer: number;
	trailAffinity: number;
	stuckTimer: number;
	stuckCheckTimer: number;
	lastCheckX: number;
	lastCheckY: number;
	speed: number;
	size: number;
	hp: number;
	maxHp: number;
	stridePhase: number;
	antennaPhase: number;
	jawPhase: number;
	state: AntState;
	carrying: number; // 0 = empty, >0 = food weight
	carryColor: string;
	trailBudget: number;
	biteCooldown: number;
	hitFlash: number;
	staggerTimer: number;
	panicTimer: number;
	age: number;
	alive: boolean;
};

export type SpiderState = "patrol" | "stalk" | "lunge" | "return" | "flee";

export type SpiderEntity = {
	id: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	angle: number;
	size: number;
	hp: number;
	maxHp: number;
	speed: number;
	stridePhase: number;
	state: SpiderState;
	stateTimer: number;
	targetAntId: number;
	patrolX: number;
	patrolY: number;
	wanderTurn: number;
	avoidSide: 1 | -1;
	avoidTimer: number;
	stuckTimer: number;
	stuckCheckTimer: number;
	lastCheckX: number;
	lastCheckY: number;
	carryingPrey: boolean;
	preyCaste: AntCaste;
	biteCooldown: number;
	lungeCooldown: number;
	sweepCooldown: number;
	sweepFlash: number;
	hitFlash: number;
	alive: boolean;
};

export type FoodKind = "berry" | "apple" | "seeds" | "carcass";

export type FoodCrumb = {
	dx: number;
	dy: number;
	radius: number;
	amount: number;
	maxAmount: number;
	shade: number;
};

export type FoodPatch = {
	id: number;
	kind: FoodKind;
	x: number;
	y: number;
	angle: number;
	radius: number;
	color: string;
	highlight: string;
	stroke: string;
	crumbs: FoodCrumb[];
	totalAmount: number;
	maxAmount: number;
};

export type FallenAnt = {
	x: number;
	y: number;
	angle: number;
	size: number;
	caste: AntCaste;
	age: number;
	maxAge: number;
};

export type RockObstacle = {
	id: number;
	x: number;
	y: number;
	radius: number;
	seed: number;
	vertices: Array<{ x: number; y: number }>;
	mossAngle: number;
	userPlaced?: boolean;
};

export type BroodEgg = {
	timer: number;
	maxTimer: number;
	caste: AntCaste;
	angle: number;
	dist: number;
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

export type PheromoneGrid = {
	cols: number;
	rows: number;
	cellSize: number;
	food: Float32Array;
	home: Float32Array;
	alarm: Float32Array;
	scratch: Float32Array;
	blocked: Uint8Array;
	clearance: Float32Array;
	nestDist: Float32Array;
	nestFlowX: Float32Array;
	nestFlowY: Float32Array;
	denDist: Float32Array;
	denFlowX: Float32Array;
	denFlowY: Float32Array;
};

export type SandboxTool = "watch" | "food" | "rock" | "spider";

export type SimHudSnapshot = {
	biomeName: string;
	biomeId: BiomeId;
	workers: number;
	scouts: number;
	soldiers: number;
	totalAnts: number;
	antCap: number;
	spiders: number;
	foodDelivered: number;
	colonyFood: number;
	foodPatches: number;
	spidersSlain: number;
	antsLost: number;
	broodCount: number;
	elapsedSec: number;
	eventText: string | null;
	fps: number;
};

export function clamp(v: number, min: number, max: number): number {
	return v < min ? min : v > max ? max : v;
}

export function angleDiff(from: number, to: number): number {
	return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
