export type Vec2 = {
	x: number;
	y: number;
};

export type MoonMode = "orbit" | "static" | "off";

export type TrajectoryKind =
	| "impact-earth"
	| "impact-moon"
	| "earth-orbit"
	| "lunar-flyby"
	| "lunar-orbit"
	| "escape";

export type PredictionResult = {
	kind: TrajectoryKind;
	points: Vec2[];
	apoapsisAlt: number;
	periapsisAlt: number;
	impactPoint: Vec2 | null;
	closestMoonDist: number;
	closestMoonTime: number;
	closestMoonPos: Vec2 | null;
	closestProbePos: Vec2 | null;
	crossedBehindMoon: boolean;
	lunarCaptured: boolean;
};

export type PresetId =
	| "suborbital"
	| "circular"
	| "elliptical"
	| "figure8"
	| "slingshot"
	| "escape";

export type CameraPreset = "earth" | "system" | "follow";

export type PresetDef = {
	id: PresetId;
	label: string;
	shortDesc: string;
	speedPct: number;
	aimDeg: number;
	moonMode?: MoonMode;
	moonPhaseDeg?: number;
	atmosphere?: boolean;
	camera: CameraPreset;
};

export type DiscoveryId =
	| "earth-orbit"
	| "high-ellipse"
	| "lunar-flyby"
	| "figure-8"
	| "moon-orbit"
	| "slingshot";

export const DISCOVERIES: ReadonlyArray<{
	id: DiscoveryId;
	label: string;
	hint: string;
}> = [
	{ id: "earth-orbit", label: "Earth Orbit", hint: "Complete 1 orbit around Earth" },
	{ id: "high-ellipse", label: "High Ellipse", hint: "Orbit with Apoapsis > 300" },
	{ id: "lunar-flyby", label: "Lunar Flyby", hint: "Enter the Moon's gravity well" },
	{ id: "figure-8", label: "Figure-8 Return", hint: "Loop around the Moon and return around Earth" },
	{ id: "moon-orbit", label: "Moon Orbit", hint: "Use Brake near the Moon to capture into lunar orbit" },
	{ id: "slingshot", label: "Gravity Assist", hint: "Launch < 140% and escape via the Moon" },
];

export const TAU = Math.PI * 2;

// Earth sits at world origin (0, 0). Screen +Y is downward, so North Pole is (0, -EARTH_RADIUS).
export const EARTH_RADIUS = 105;
export const MOUNTAIN_HEIGHT = 25;
export const LAUNCH_RADIUS = EARTH_RADIUS + MOUNTAIN_HEIGHT;
export const CANNON_PIVOT: Vec2 = { x: 0, y: -LAUNCH_RADIUS };
export const BARREL_LENGTH = 34;

export const EARTH_MU = 480_000;
export const ATMOSPHERE_HEIGHT = 28;
export const ATMOSPHERE_DRAG = 0.0002;

export const MOON_ORBIT_RADIUS = 660;
export const MOON_RADIUS = 30;
export const MOON_MU = 68_000;
export const MOON_SOI_RADIUS = 190;
// Prograde (clockwise on screen, matching horizontal-right launch from North Pole)
export const MOON_OMEGA = Math.sqrt(
	(EARTH_MU + MOON_MU) / MOON_ORBIT_RADIUS ** 3,
);
// L1 Lagrange point approximate distance from Earth along Earth-Moon line
export const L1_DISTANCE =
	MOON_ORBIT_RADIUS * (1 - Math.cbrt(MOON_MU / (3 * EARTH_MU)));

export const CIRCULAR_SPEED = Math.sqrt(EARTH_MU / LAUNCH_RADIUS);
export const ESCAPE_SPEED = Math.sqrt((2 * EARTH_MU) / LAUNCH_RADIUS);

export const MIN_SPEED_PCT = 35;
export const MAX_SPEED_PCT = 165;
export const MIN_AIM_DEG = -25;
export const MAX_AIM_DEG = 85;

// Probe thruster acceleration (world units / s^2) for prograde/retrograde orbital burns
export const THRUST_ACCEL = 18;

export const FIXED_DT = 1 / 120;
export const ESCAPE_BOUNDARY = 2_400;

export const PRESETS: readonly PresetDef[] = [
	{
		id: "suborbital",
		label: "Suborbital",
		shortDesc: "Classic arc falling back to Earth",
		speedPct: 72,
		aimDeg: 4,
		camera: "earth",
	},
	{
		id: "circular",
		label: "Orbit",
		shortDesc: "Newton's circular low-Earth orbit",
		speedPct: 100,
		aimDeg: 0,
		camera: "earth",
	},
	{
		id: "elliptical",
		label: "Elliptical",
		shortDesc: "High-eccentricity oval swing",
		speedPct: 118,
		aimDeg: 0,
		camera: "system",
	},
	{
		id: "figure8",
		label: "Figure-8",
		shortDesc: "Apollo free-return — hold Brake at Moon to orbit it!",
		speedPct: 132,
		aimDeg: 0,
		moonMode: "orbit",
		moonPhaseDeg: -10,
		atmosphere: false,
		camera: "system",
	},
	{
		id: "slingshot",
		label: "Slingshot",
		shortDesc: "Lunar gravity assist to escape velocity",
		speedPct: 131,
		aimDeg: 0,
		moonMode: "orbit",
		moonPhaseDeg: 20,
		atmosphere: false,
		camera: "system",
	},
	{
		id: "escape",
		label: "Escape",
		shortDesc: "Hyperbolic exit past escape velocity",
		speedPct: 146,
		aimDeg: 0,
		camera: "system",
	},
];

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

export function normalizeAngle(angle: number): number {
	let a = angle;
	while (a <= -Math.PI) a += TAU;
	while (a > Math.PI) a -= TAU;
	return a;
}

export function aimRadFromDeg(aimDeg: number): number {
	return (-aimDeg * Math.PI) / 180;
}

export function dirFromAimDeg(aimDeg: number): Vec2 {
	const rad = aimRadFromDeg(aimDeg);
	return { x: Math.cos(rad), y: Math.sin(rad) };
}

export function launchSpeedFromPct(speedPct: number): number {
	return (
		CIRCULAR_SPEED * (clamp(speedPct, MIN_SPEED_PCT, MAX_SPEED_PCT) / 100)
	);
}

export function muzzlePosition(aimDeg: number): Vec2 {
	const dir = dirFromAimDeg(aimDeg);
	return {
		x: CANNON_PIVOT.x + dir.x * BARREL_LENGTH,
		y: CANNON_PIVOT.y + dir.y * BARREL_LENGTH,
	};
}

export function moonAngleAt(
	moonTheta0: number,
	moonMode: MoonMode,
	elapsedSec: number,
): number {
	if (moonMode === "orbit") {
		return moonTheta0 + MOON_OMEGA * elapsedSec;
	}
	return moonTheta0;
}

export function moonPosFromAngle(angle: number): Vec2 {
	return {
		x: Math.cos(angle) * MOON_ORBIT_RADIUS,
		y: Math.sin(angle) * MOON_ORBIT_RADIUS,
	};
}

export function moonVelAt(
	moonTheta0: number,
	moonMode: MoonMode,
	elapsedSec: number,
): Vec2 {
	if (moonMode !== "orbit") return { x: 0, y: 0 };
	const a = moonAngleAt(moonTheta0, moonMode, elapsedSec);
	const speed = MOON_ORBIT_RADIUS * MOON_OMEGA;
	return {
		x: -Math.sin(a) * speed,
		y: Math.cos(a) * speed,
	};
}

export function moonPosAt(
	moonTheta0: number,
	moonMode: MoonMode,
	elapsedSec: number,
): Vec2 | null {
	if (moonMode === "off") return null;
	return moonPosFromAngle(moonAngleAt(moonTheta0, moonMode, elapsedSec));
}

export function lunarSpecificEnergy(
	pos: Vec2,
	vel: Vec2,
	moonPos: Vec2,
	moonVel: Vec2,
): number {
	const rM = Math.max(1, Math.hypot(pos.x - moonPos.x, pos.y - moonPos.y));
	const dvx = vel.x - moonVel.x;
	const dvy = vel.y - moonVel.y;
	return 0.5 * (dvx * dvx + dvy * dvy) - MOON_MU / rM;
}

export function accelerationAt(
	pos: Vec2,
	vel: Vec2,
	moonPos: Vec2 | null,
	enableAtmosphere: boolean,
	thrustDir: -1 | 0 | 1 = 0,
	moonVel: Vec2 | null = null,
): Vec2 {
	const re2 = Math.max(400, pos.x * pos.x + pos.y * pos.y);
	const re = Math.sqrt(re2);
	const accelE = EARTH_MU / re2;
	let ax = (-pos.x / re) * accelE;
	let ay = (-pos.y / re) * accelE;

	if (enableAtmosphere) {
		const alt = re - EARTH_RADIUS;
		if (alt < ATMOSPHERE_HEIGHT) {
			const depth = 1 - Math.max(0, alt) / ATMOSPHERE_HEIGHT;
			const density = depth * depth;
			const speed = Math.hypot(vel.x, vel.y);
			if (speed > 1e-4) {
				const drag = -ATMOSPHERE_DRAG * density * speed;
				ax += vel.x * drag;
				ay += vel.y * drag;
			}
		}
	}

	let insideMoonSoi = false;
	if (moonPos) {
		const dx = moonPos.x - pos.x;
		const dy = moonPos.y - pos.y;
		const rm2 = Math.max(250, dx * dx + dy * dy);
		const rm = Math.sqrt(rm2);
		if (rm < MOON_SOI_RADIUS) {
			insideMoonSoi = true;
		}
		const accelM = MOON_MU / rm2;
		ax += (dx / rm) * accelM;
		ay += (dy / rm) * accelM;
	}

	if (thrustDir !== 0) {
		// Inside the Moon's SOI, thrust aligns with Moon-relative velocity so Brake always captures into lunar orbit!
		const rvx = insideMoonSoi && moonVel ? vel.x - moonVel.x : vel.x;
		const rvy = insideMoonSoi && moonVel ? vel.y - moonVel.y : vel.y;
		const spd = Math.hypot(rvx, rvy);
		if (spd > 1e-3) {
			ax += (rvx / spd) * THRUST_ACCEL * thrustDir;
			ay += (rvy / spd) * THRUST_ACCEL * thrustDir;
		}
	}

	return { x: ax, y: ay };
}

/**
 * 4th-order Runge-Kutta step with time-accurate moving Moon position and optional thruster burn.
 */
export function rk4Step(
	pos: Vec2,
	vel: Vec2,
	dt: number,
	moonTheta0: number,
	moonMode: MoonMode,
	simTime: number,
	enableAtmosphere: boolean,
	thrustDir: -1 | 0 | 1 = 0,
): { pos: Vec2; vel: Vec2 } {
	const mp0 = moonPosAt(moonTheta0, moonMode, simTime);
	const mv0 = thrustDir !== 0 ? moonVelAt(moonTheta0, moonMode, simTime) : null;
	const a1 = accelerationAt(pos, vel, mp0, enableAtmosphere, thrustDir, mv0);

	const mpMid = moonPosAt(moonTheta0, moonMode, simTime + dt * 0.5);
	const mvMid =
		thrustDir !== 0 ? moonVelAt(moonTheta0, moonMode, simTime + dt * 0.5) : null;
	const p2 = { x: pos.x + vel.x * (dt * 0.5), y: pos.y + vel.y * (dt * 0.5) };
	const v2 = { x: vel.x + a1.x * (dt * 0.5), y: vel.y + a1.y * (dt * 0.5) };
	const a2 = accelerationAt(p2, v2, mpMid, enableAtmosphere, thrustDir, mvMid);

	const p3 = { x: pos.x + v2.x * (dt * 0.5), y: pos.y + v2.y * (dt * 0.5) };
	const v3 = { x: vel.x + a2.x * (dt * 0.5), y: vel.y + a2.y * (dt * 0.5) };
	const a3 = accelerationAt(p3, v3, mpMid, enableAtmosphere, thrustDir, mvMid);

	const mpEnd = moonPosAt(moonTheta0, moonMode, simTime + dt);
	const mvEnd =
		thrustDir !== 0 ? moonVelAt(moonTheta0, moonMode, simTime + dt) : null;
	const p4 = { x: pos.x + v3.x * dt, y: pos.y + v3.y * dt };
	const v4 = { x: vel.x + a3.x * dt, y: vel.y + a3.y * dt };
	const a4 = accelerationAt(p4, v4, mpEnd, enableAtmosphere, thrustDir, mvEnd);

	return {
		pos: {
			x: pos.x + ((vel.x + 2 * v2.x + 2 * v3.x + v4.x) * dt) / 6,
			y: pos.y + ((vel.y + 2 * v2.y + 2 * v3.y + v4.y) * dt) / 6,
		},
		vel: {
			x: vel.x + ((a1.x + 2 * a2.x + 2 * a3.x + a4.x) * dt) / 6,
			y: vel.y + ((a1.y + 2 * a2.y + 2 * a3.y + a4.y) * dt) / 6,
		},
	};
}

export function predictFromState(
	startPos: Vec2,
	startVel: Vec2,
	moonTheta0: number,
	moonMode: MoonMode,
	startSimTime: number,
	enableAtmosphere: boolean,
	maxSteps = 2_400,
): PredictionResult {
	let pos: Vec2 = { x: startPos.x, y: startPos.y };
	let vel: Vec2 = { x: startVel.x, y: startVel.y };

	const points: Vec2[] = [pos];
	const baseDt = 0.035;

	let elapsed = 0;
	let maxR = Math.hypot(pos.x, pos.y);
	let minR = maxR;
	let lastAngle = Math.atan2(pos.y, pos.x);
	let sweptAngle = 0;
	let impactPoint: Vec2 | null = null;
	let kind: TrajectoryKind = "earth-orbit";

	let closestMoonDist = Infinity;
	let closestMoonTime = 0;
	let closestMoonPos: Vec2 | null = null;
	let closestProbePos: Vec2 | null = null;
	let enteredMoonSoi = false;
	let crossedBehindMoon = false;
	let lunarCaptured = false;
	let lastMoonAngle: number | null = null;
	let moonSwept = 0;

	for (let step = 0; step < maxSteps; step += 1) {
		const t = startSimTime + elapsed;
		const curMoon = moonPosAt(moonTheta0, moonMode, t);
		const distToMoon = curMoon
			? Math.hypot(pos.x - curMoon.x, pos.y - curMoon.y)
			: Infinity;
		const distToEarth = Math.hypot(pos.x, pos.y);
		const dt =
			distToMoon < MOON_SOI_RADIUS * 0.75 || distToEarth < EARTH_RADIUS + 60
				? 0.018
				: baseDt;

		const next = rk4Step(
			pos,
			vel,
			dt,
			moonTheta0,
			moonMode,
			t,
			enableAtmosphere,
			0,
		);
		pos = next.pos;
		vel = next.vel;
		elapsed += dt;

		const rE = Math.hypot(pos.x, pos.y);
		if (rE > maxR) maxR = rE;
		if (rE < minR) minR = rE;

		const mp = moonPosAt(moonTheta0, moonMode, startSimTime + elapsed);
		if (mp) {
			const rM = Math.hypot(pos.x - mp.x, pos.y - mp.y);
			if (rM < closestMoonDist) {
				closestMoonDist = rM;
				closestMoonTime = elapsed;
				closestMoonPos = mp;
				closestProbePos = pos;
			}
			if (rM < MOON_SOI_RADIUS) {
				enteredMoonSoi = true;
				const mAngle = Math.atan2(pos.y - mp.y, pos.x - mp.x);
				if (lastMoonAngle !== null) {
					moonSwept += normalizeAngle(mAngle - lastMoonAngle);
				}
				lastMoonAngle = mAngle;

				const mv = moonVelAt(moonTheta0, moonMode, startSimTime + elapsed);
				if (lunarSpecificEnergy(pos, vel, mp, mv) < -20 && Math.abs(moonSwept) > TAU * 0.85) {
					lunarCaptured = true;
					kind = "lunar-orbit";
					if (Math.abs(moonSwept) > TAU * 1.25) {
						points.push(pos);
						break;
					}
				}
			} else {
				lastMoonAngle = null;
			}

			if (enteredMoonSoi && rE > MOON_ORBIT_RADIUS + 10) {
				crossedBehindMoon = true;
			}
			if (rM <= MOON_RADIUS) {
				const dx = pos.x - mp.x;
				const dy = pos.y - mp.y;
				const l = Math.hypot(dx, dy) || 1;
				impactPoint = {
					x: mp.x + (dx / l) * MOON_RADIUS,
					y: mp.y + (dy / l) * MOON_RADIUS,
				};
				points.push(impactPoint);
				kind = "impact-moon";
				break;
			}
		}

		if (rE <= EARTH_RADIUS) {
			const l = rE || 1;
			impactPoint = {
				x: (pos.x / l) * EARTH_RADIUS,
				y: (pos.y / l) * EARTH_RADIUS,
			};
			points.push(impactPoint);
			kind = "impact-earth";
			break;
		}

		if (step % 2 === 0 || distToMoon < MOON_SOI_RADIUS) {
			points.push(pos);
		}

		const angle = Math.atan2(pos.y, pos.x);
		sweptAngle += normalizeAngle(angle - lastAngle);
		lastAngle = angle;

		if (rE > ESCAPE_BOUNDARY) {
			const speed2 = vel.x * vel.x + vel.y * vel.y;
			const energy = 0.5 * speed2 - EARTH_MU / rE;
			const radialOut = pos.x * vel.x + pos.y * vel.y > 0;
			if (energy >= 0 && radialOut) {
				kind = "escape";
				break;
			}
		}

		if (!enteredMoonSoi && Math.abs(sweptAngle) > TAU * 1.12 && !enableAtmosphere) {
			kind = "earth-orbit";
			break;
		}

		if (
			enteredMoonSoi &&
			!lunarCaptured &&
			elapsed > closestMoonTime + 10 &&
			Math.abs(sweptAngle) > TAU * 1.25
		) {
			kind = "lunar-flyby";
			break;
		}
	}

	if (kind === "earth-orbit" && enteredMoonSoi) {
		kind = lunarCaptured ? "lunar-orbit" : "lunar-flyby";
	}

	return {
		kind,
		points,
		apoapsisAlt: Math.max(0, Math.round(maxR - EARTH_RADIUS)),
		periapsisAlt: Math.max(0, Math.round(minR - EARTH_RADIUS)),
		impactPoint,
		closestMoonDist,
		closestMoonTime,
		closestMoonPos,
		closestProbePos,
		crossedBehindMoon,
		lunarCaptured,
	};
}

export function predictTrajectory(
	speedPct: number,
	aimDeg: number,
	moonTheta0: number,
	moonMode: MoonMode,
	enableAtmosphere: boolean,
): PredictionResult {
	const dir = dirFromAimDeg(aimDeg);
	const speed = launchSpeedFromPct(speedPct);
	return predictFromState(
		{ x: CANNON_PIVOT.x, y: CANNON_PIVOT.y },
		{ x: dir.x * speed, y: dir.y * speed },
		moonTheta0,
		moonMode,
		0,
		enableAtmosphere,
	);
}
