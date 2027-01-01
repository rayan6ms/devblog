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
		soilBase: "#2d241b",
		soilMid: "#382c21",
		soilDark: "#1f1812",
		sunDapple: "rgba(235, 206, 146, 0.085)",
		leafColors: ["#465934", "#5c6d3a", "#6e522f", "#3a4a2c"],
		rockFill: "#5c5750",
		rockHighlight: "#7a7369",
		rockShadow: "#2b2723",
		mossColor: "#4f6e3c",
		moundOuter: "#4f3a27",
		moundMid: "#6b4f35",
		moundInner: "#876646",
		foodTrailRgb: [242, 186, 78],
		homeTrailRgb: [116, 184, 168],
		alarmTrailRgb: [224, 88, 76],
	},
	{
		id: "redclay",
		name: "Redclay Hollow",
		soilBase: "#36221a",
		soilMid: "#472c21",
		soilDark: "#241610",
		sunDapple: "rgba(247, 198, 134, 0.09)",
		leafColors: ["#6e5c34", "#8a5a32", "#4d5932", "#75442b"],
		rockFill: "#69584d",
		rockHighlight: "#8a7567",
		rockShadow: "#332822",
		mossColor: "#5e703a",
		moundOuter: "#693e28",
		moundMid: "#8a5436",
		moundInner: "#ab6d48",
		foodTrailRgb: [247, 206, 89],
		homeTrailRgb: [122, 194, 182],
		alarmTrailRgb: [237, 84, 74],
	},
	{
		id: "autumn",
		name: "Autumn Leaf Litter",
		soilBase: "#2b211a",
		soilMid: "#382a20",
		soilDark: "#1d1510",
		sunDapple: "rgba(242, 189, 118, 0.09)",
		leafColors: ["#8f4929", "#a8692c", "#733926", "#5e6132"],
		rockFill: "#5c554f",
		rockHighlight: "#7d746b",
		rockShadow: "#2b2622",
		mossColor: "#556b38",
		moundOuter: "#543825",
		moundMid: "#704d33",
		moundInner: "#8f6545",
		foodTrailRgb: [245, 194, 76],
		homeTrailRgb: [118, 186, 178],
		alarmTrailRgb: [228, 82, 74],
	},
	{
		id: "fern",
		name: "Mossy Fern Glade",
		soilBase: "#20261e",
		soilMid: "#293326",
		soilDark: "#151a14",
		sunDapple: "rgba(205, 232, 165, 0.075)",
		leafColors: ["#3c5c36", "#4f7541", "#314a2e", "#636b38"],
		rockFill: "#545952",
		rockHighlight: "#737a70",
		rockShadow: "#242923",
		mossColor: "#548244",
		moundOuter: "#423a29",
		moundMid: "#5c5038",
		moundInner: "#78694a",
		foodTrailRgb: [242, 202, 82],
		homeTrailRgb: [108, 194, 168],
		alarmTrailRgb: [232, 92, 82],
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
