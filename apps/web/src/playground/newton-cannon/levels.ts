import {
	type GravityBody,
	type HazardRock,
	PLANET_CENTER,
	PLANET_RADIUS,
	polarPos,
	type RingObjective,
	surfacePoint,
	type TargetObjective,
} from "./physics";

export type MissionDef = {
	id: string;
	name: string;
	objective: string;
	hint: string;
	defaultSpeedPct: number;
	defaultAimDeg: number;
	atmosphere: boolean;
	requireOrbits: number;
	requireEscape?: boolean;
	moons: GravityBody[];
	rings: RingObjective[];
	targets: TargetObjective[];
	hazards: HazardRock[];
	parShots: number;
};

export const SANDBOX_MOON: GravityBody = {
	id: "moon-sandbox",
	pos: { x: PLANET_CENTER.x + 345, y: PLANET_CENTER.y - 125 },
	radius: 40,
	mu: 56_000,
};

export const MISSIONS: MissionDef[] = [
	{
		id: "first-arc",
		name: "First Launch",
		objective: "Hit the coastal beacon on the eastern horizon.",
		hint: "Suborbital shots curve down under gravity — drag to aim or lower launch speed.",
		defaultSpeedPct: 68,
		defaultAimDeg: 10,
		atmosphere: false,
		requireOrbits: 0,
		moons: [],
		rings: [],
		targets: [
			{
				id: "t1",
				pos: surfacePoint(-20, 6),
				radius: 18,
			},
		],
		hazards: [],
		parShots: 2,
	},
	{
		id: "first-orbit",
		name: "Newton's Orbit",
		objective: "Pass through all 3 orbital gates and complete 1 full orbit.",
		hint: "Fire near 100% circular speed around 0° so your projectile falls cleanly around the world.",
		defaultSpeedPct: 86,
		defaultAimDeg: 0,
		atmosphere: false,
		requireOrbits: 1,
		moons: [],
		rings: [
			{ id: "r1", pos: polarPos(PLANET_RADIUS + 28, 0), radius: 26 },
			{ id: "r2", pos: polarPos(PLANET_RADIUS + 28, 90), radius: 26 },
			{ id: "r3", pos: polarPos(PLANET_RADIUS + 28, 180), radius: 26 },
		],
		targets: [],
		hazards: [],
		parShots: 2,
	},
	{
		id: "far-side-strike",
		name: "Far-Side Strike",
		objective: "Pass the eastern gate and curve around the planet into the southern beacon.",
		hint: "You can't shoot through the planet — let gravity bend a near-orbital arc around the far side.",
		defaultSpeedPct: 84,
		defaultAimDeg: 0,
		atmosphere: false,
		requireOrbits: 0,
		moons: [],
		rings: [{ id: "r1", pos: polarPos(PLANET_RADIUS + 24, 0), radius: 25 }],
		targets: [
			{
				id: "t1",
				pos: surfacePoint(78, 6),
				radius: 19,
			},
		],
		hazards: [],
		parShots: 2,
	},
	{
		id: "elliptical-sweep",
		name: "Elliptical Sweep",
		objective: "Swing through both high-altitude gates and complete 1 full orbit.",
		hint: "Boost above circular speed (~118%) so your apoapsis swings wide around the southern side.",
		defaultSpeedPct: 100,
		defaultAimDeg: 0,
		atmosphere: false,
		requireOrbits: 1,
		moons: [],
		rings: [
			{ id: "r1", pos: polarPos(PLANET_RADIUS + 82, 0), radius: 28 },
			{ id: "r2", pos: polarPos(PLANET_RADIUS + 185, 90), radius: 30 },
		],
		targets: [],
		hazards: [],
		parShots: 2,
	},
	{
		id: "lunar-slingshot",
		name: "Lunar Gravity Assist",
		objective: "Use the Moon's pull to bend your trajectory into the deep-space beacon.",
		hint: "Aim near the Moon's upper rim (~118% speed) so its gravity swings your shot downward.",
		defaultSpeedPct: 108,
		defaultAimDeg: 6,
		atmosphere: false,
		requireOrbits: 0,
		moons: [
			{
				id: "moon-1",
				pos: { x: PLANET_CENTER.x + 295, y: PLANET_CENTER.y - 75 },
				radius: 36,
				mu: 56_000,
			},
		],
		rings: [
			{
				id: "r1",
				pos: { x: PLANET_CENTER.x + 215, y: PLANET_CENTER.y - 140 },
				radius: 26,
			},
		],
		targets: [
			{
				id: "t1",
				pos: { x: PLANET_CENTER.x + 360, y: PLANET_CENTER.y + 85 },
				radius: 22,
			},
		],
		hazards: [],
		parShots: 3,
	},
	{
		id: "debris-corridor",
		name: "Debris Corridor",
		objective: "Thread the asteroid gap, tag all 3 gates, and complete 1 orbit.",
		hint: "Keep speed around 108% near 0° to slip cleanly through the corridor.",
		defaultSpeedPct: 96,
		defaultAimDeg: 4,
		atmosphere: false,
		requireOrbits: 1,
		moons: [],
		rings: [
			{ id: "r1", pos: polarPos(PLANET_RADIUS + 56, 0), radius: 26 },
			{ id: "r2", pos: polarPos(PLANET_RADIUS + 96, 90), radius: 28 },
			{ id: "r3", pos: polarPos(PLANET_RADIUS + 56, 180), radius: 26 },
		],
		targets: [],
		hazards: [
			{ id: "h1", pos: polarPos(PLANET_RADIUS + 24, 24), radius: 13 },
			{ id: "h2", pos: polarPos(PLANET_RADIUS + 118, 24), radius: 15 },
			{ id: "h3", pos: polarPos(PLANET_RADIUS + 108, 165), radius: 15 },
		],
		parShots: 3,
	},
	{
		id: "atmospheric-burn",
		name: "Atmospheric Skim",
		objective: "Air drag is ON — clear the atmosphere through both gates for 1 orbit.",
		hint: "Low orbits bleed speed in the glowing air layer. Boost above 112% and watch your periapsis.",
		defaultSpeedPct: 102,
		defaultAimDeg: 4,
		atmosphere: true,
		requireOrbits: 1,
		moons: [],
		rings: [
			{ id: "r1", pos: polarPos(PLANET_RADIUS + 70, 8), radius: 26 },
			{ id: "r2", pos: polarPos(PLANET_RADIUS + 128, 110), radius: 28 },
		],
		targets: [],
		hazards: [],
		parShots: 3,
	},
	{
		id: "escape-relay",
		name: "Escape Velocity",
		objective: "Thread past the asteroid through the outer gate and escape the gravity well.",
		hint: "Push past 141% circular speed (escape velocity) so gravity can never pull you back.",
		defaultSpeedPct: 128,
		defaultAimDeg: 10,
		atmosphere: false,
		requireOrbits: 0,
		requireEscape: true,
		moons: [
			{
				id: "moon-2",
				pos: { x: PLANET_CENTER.x + 275, y: PLANET_CENTER.y + 115 },
				radius: 34,
				mu: 46_000,
			},
		],
		rings: [
			{
				id: "r1",
				pos: { x: PLANET_CENTER.x + 310, y: PLANET_CENTER.y - 165 },
				radius: 26,
			},
		],
		targets: [],
		hazards: [
			{
				id: "h1",
				pos: { x: PLANET_CENTER.x + 190, y: PLANET_CENTER.y - 155 },
				radius: 14,
			},
		],
		parShots: 2,
	},
];
