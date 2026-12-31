export type PlanetDef = {
	name: string;
	textureUrl: string;
	accent: string;
	atmosphereColor?: string;
	summary: string;
	axialTiltDeg: number;
	rotationPeriodHours: number;
	orbitalPeriodDays: number;
	radiusEarths: number;
	distanceAU: number;
	radiusUnits: number;
	distanceUnits: number;
	startAngle: number;
	ring?: {
		textureUrl?: string;
		innerUnits: number;
		outerUnits: number;
		color: string;
		opacity: number;
	};
};

export type MoonDef = {
	name: string;
	textureUrl: string;
	orbitalPeriodDays: number;
	radiusUnits: number;
	distanceUnits: number;
};

// Curated museum-orrery proportions: every inner & outer world reads clearly in 3D
// while preserving real astronomical stats (AU, Earth radii, orbital periods, axial tilts).
export const planets: PlanetDef[] = [
	{
		name: "Sun",
		textureUrl: "/textures/sun.jpg",
		accent: "#f7b955",
		summary:
			"G-type main-sequence star holding 99.86% of the Solar System's mass and illuminating every world.",
		axialTiltDeg: 7.25,
		rotationPeriodHours: 648.0,
		orbitalPeriodDays: 0,
		radiusEarths: 109,
		distanceAU: 0.0,
		radiusUnits: 12.5,
		distanceUnits: 0,
		startAngle: 0,
	},
	{
		name: "Mercury",
		textureUrl: "/textures/mercury.jpg",
		accent: "#c9b7a8",
		summary:
			"Cratered iron-rich innermost planet whipping around the Sun every 88 Earth days.",
		axialTiltDeg: 0.03,
		rotationPeriodHours: 1407.6,
		orbitalPeriodDays: 87.97,
		radiusEarths: 0.383,
		distanceAU: 0.39,
		radiusUnits: 1.2,
		distanceUnits: 24,
		startAngle: 0.5,
	},
	{
		name: "Venus",
		textureUrl: "/textures/venus.jpg",
		accent: "#e9c07a",
		atmosphereColor: "#f0c984",
		summary:
			"Shrouded in dense sulfuric clouds and spinning slowly backwards in retrograde.",
		axialTiltDeg: 177.36,
		rotationPeriodHours: -5832.5,
		orbitalPeriodDays: 224.7,
		radiusEarths: 0.949,
		distanceAU: 0.72,
		radiusUnits: 1.85,
		distanceUnits: 34,
		startAngle: 2.35,
	},
	{
		name: "Earth",
		textureUrl: "/textures/earth.jpg",
		accent: "#59b8ff",
		atmosphereColor: "#60b8ff",
		summary:
			"Liquid oceans, nitrogen-oxygen skies, and a large Moon stabilizing its 23.4° axial tilt.",
		axialTiltDeg: 23.44,
		rotationPeriodHours: 23.93,
		orbitalPeriodDays: 365.25,
		radiusEarths: 1.0,
		distanceAU: 1.0,
		radiusUnits: 2.05,
		distanceUnits: 46,
		startAngle: 4.1,
	},
	{
		name: "Mars",
		textureUrl: "/textures/mars.jpg",
		accent: "#ff8b6e",
		atmosphereColor: "#e88b6b",
		summary:
			"Iron-oxide desert world home to Olympus Mons and deep canyon systems.",
		axialTiltDeg: 25.19,
		rotationPeriodHours: 24.62,
		orbitalPeriodDays: 686.98,
		radiusEarths: 0.532,
		distanceAU: 1.52,
		radiusUnits: 1.5,
		distanceUnits: 58,
		startAngle: 5.5,
	},
	{
		name: "Jupiter",
		textureUrl: "/textures/jupiter.jpg",
		accent: "#d8a46b",
		summary:
			"Colossal banded gas giant with supersonic storms and the Great Red Spot.",
		axialTiltDeg: 3.13,
		rotationPeriodHours: 9.93,
		orbitalPeriodDays: 4332.59,
		radiusEarths: 11.21,
		distanceAU: 5.2,
		radiusUnits: 5.5,
		distanceUnits: 84,
		startAngle: 1.15,
	},
	{
		name: "Saturn",
		textureUrl: "/textures/saturn.jpg",
		accent: "#efd7a6",
		summary:
			"Golden gas giant crowned by expansive icy rings divided by the Cassini Division.",
		axialTiltDeg: 26.73,
		rotationPeriodHours: 10.7,
		orbitalPeriodDays: 10759,
		radiusEarths: 9.45,
		distanceAU: 9.58,
		radiusUnits: 4.7,
		distanceUnits: 112,
		startAngle: 3.45,
		ring: {
			textureUrl: "/textures/saturn_ring_alpha.png",
			innerUnits: 6.1,
			outerUnits: 11.6,
			color: "#e8d6b3",
			opacity: 0.92,
		},
	},
	{
		name: "Uranus",
		textureUrl: "/textures/uranus.jpg",
		accent: "#8dd8dd",
		atmosphereColor: "#9ee6eb",
		summary:
			"Pale cyan ice giant rolling sideways on an extreme 97.8° axial tilt.",
		axialTiltDeg: 97.77,
		rotationPeriodHours: -17.24,
		orbitalPeriodDays: 30688.5,
		radiusEarths: 4.01,
		distanceAU: 19.2,
		radiusUnits: 3.1,
		distanceUnits: 138,
		startAngle: 5.05,
		ring: {
			innerUnits: 4.3,
			outerUnits: 5.4,
			color: "#9fdde2",
			opacity: 0.24,
		},
	},
	{
		name: "Neptune",
		textureUrl: "/textures/neptune.jpg",
		accent: "#6a8fff",
		atmosphereColor: "#638dff",
		summary:
			"Deep azure ice giant swept by the fastest winds in the Solar System.",
		axialTiltDeg: 28.32,
		rotationPeriodHours: 16.11,
		orbitalPeriodDays: 60182,
		radiusEarths: 3.88,
		distanceAU: 30.1,
		radiusUnits: 3.0,
		distanceUnits: 160,
		startAngle: 2.05,
	},
];

export const moon: MoonDef = {
	name: "Moon",
	textureUrl: "/textures/moon.jpg",
	orbitalPeriodDays: 27.32,
	radiusUnits: 0.56,
	distanceUnits: 4.8,
};
