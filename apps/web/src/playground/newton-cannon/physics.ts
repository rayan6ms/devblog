export type Vec2 = {
	x: number;
	y: number;
};

export type GravityBody = {
	id: string;
	pos: Vec2;
	radius: number;
	mu: number;
	atmosphereHeight?: number;
};

export type RingObjective = {
	id: string;
	pos: Vec2;
	radius: number;
};

export type TargetObjective = {
	id: string;
	pos: Vec2;
	radius: number;
	/** Optional angular velocity around planet center (rad/s) for orbiting targets */
	orbitSpeed?: number;
};

export type HazardRock = {
	id: string;
	pos: Vec2;
	radius: number;
};

export type TrajectoryKind = "impact" | "orbit" | "escape";

export type PredictionResult = {
	kind: TrajectoryKind;
	points: Vec2[];
	apoapsis: number;
	periapsis: number;
	impactPoint: Vec2 | null;
	hitMoon: boolean;
};

export const WORLD_WIDTH = 1120;
export const WORLD_HEIGHT = 760;
export const PLANET_CENTER: Vec2 = { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5 };
export const PLANET_RADIUS = 132;
export const MOUNTAIN_HEIGHT = 28;
export const CANNON_PIVOT: Vec2 = {
	x: PLANET_CENTER.x,
	y: PLANET_CENTER.y - PLANET_RADIUS - MOUNTAIN_HEIGHT,
};
export const BARREL_LENGTH = 38;
export const PLANET_MU = 440_000;
export const ATMOSPHERE_HEIGHT = 34;
export const ATMOSPHERE_DRAG = 0.00018;

export const LAUNCH_RADIUS = PLANET_RADIUS + MOUNTAIN_HEIGHT;
export const CIRCULAR_SPEED = Math.sqrt(PLANET_MU / LAUNCH_RADIUS);
export const ESCAPE_SPEED = Math.sqrt((2 * PLANET_MU) / LAUNCH_RADIUS);

export const MIN_SPEED_PCT = 35;
export const MAX_SPEED_PCT = 165;
export const MIN_ANGLE_DEG = -65;
export const MAX_ANGLE_DEG = 65;

export const FIXED_DT = 1 / 120;
export const DESPAWN_RADIUS = 920;
export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

export function dist(a: Vec2, b: Vec2): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalizeAngle(angle: number): number {
	let a = angle;
	while (a <= -Math.PI) a += TAU;
	while (a > Math.PI) a -= TAU;
	return a;
}

/**
 * Aim angle convention:
 * 0 deg = horizontal right (classic Newton's Cannon horizontal firing from north pole)
 * +deg = tilted upward (away from planet), -deg = tilted downward slightly,
 * or full horizontal-right + mirror? Actually:
 * 0 deg = horizontal right (east). Positive = pitched up (+1°..+65°). Negative = pitched down (-1°..-35°) or left?
 * Keeping -65° (pitched down/left? Wait: if 0° is east, +65° is pitched up-right, -25° is pitched down-right;
 * OR 0° = horizontal right, +deg = up-right, and allow firing left OR right with a clean flip?
 * Actually: classic Newton's Cannon fires clockwise (0° = right, +angle = pitched up, -angle = pitched down)
 * AND letting angle go -25° to +65° OR allowing left/right via dragging makes aiming super natural!
 * Let's support full -180°..+180° restricted to the upper hemisphere above the mountain horizon:
 * angleDeg = 0° means horizontal RIGHT (0 rad), +90° means straight UP (-PI/2 rad), +180° means horizontal LEFT (PI rad)!
 * Let's use elevationDeg where 0° = East (right), +45° = Up-East, 90° = Straight Up, 180° = West (left)!
 * Wait: even simpler for humans:
 *   aimDeg in [-15, 195]:
 *     0° = horizontal right (clockwise orbit!)
 *     90° = straight up
 *     180° = horizontal left (counter-clockwise orbit!)
 *   Displayed cleanly as e.g. `0° →` (right) or `180° ←` (left) or elevation `-15°..+75°`!
 */
export function aimRadFromDeg(aimDeg: number): number {
	// Screen Y grows downward, so positive elevation tilts UP (negative screen radians)
	return (-aimDeg * Math.PI) / 180;
}

export function aimDegFromRad(rad: number): number {
	return (-rad * 180) / Math.PI;
}

export function clampAimDeg(deg: number): number {
	return clamp(deg, -18, 198);
}

export function dirFromAimDeg(aimDeg: number): Vec2 {
	const rad = aimRadFromDeg(aimDeg);
	return { x: Math.cos(rad), y: Math.sin(rad) };
}

export function shotOrigin(): Vec2 {
	return { x: CANNON_PIVOT.x, y: CANNON_PIVOT.y };
}

export function muzzlePosition(aimDeg: number): Vec2 {
	const dir = dirFromAimDeg(aimDeg);
	return {
		x: CANNON_PIVOT.x + dir.x * BARREL_LENGTH,
		y: CANNON_PIVOT.y + dir.y * BARREL_LENGTH,
	};
}

export function launchSpeedFromPct(speedPct: number): number {
	return CIRCULAR_SPEED * (clamp(speedPct, MIN_SPEED_PCT, MAX_SPEED_PCT) / 100);
}

export function polarPos(radiusFromCenter: number, angleDegFromEast: number): Vec2 {
	const rad = (angleDegFromEast * Math.PI) / 180;
	return {
		x: PLANET_CENTER.x + Math.cos(rad) * radiusFromCenter,
		y: PLANET_CENTER.y + Math.sin(rad) * radiusFromCenter,
	};
}

export function surfacePoint(angleDegFromEast: number, offset = 0): Vec2 {
	return polarPos(PLANET_RADIUS + offset, angleDegFromEast);
}

export function accelerationAt(
	pos: Vec2,
	vel: Vec2,
	bodies: readonly GravityBody[],
	enableAtmosphere: boolean,
): Vec2 {
	let ax = 0;
	let ay = 0;

	for (const body of bodies) {
		const dx = body.pos.x - pos.x;
		const dy = body.pos.y - pos.y;
		const r2 = Math.max(400, dx * dx + dy * dy);
		const r = Math.sqrt(r2);
		const accel = body.mu / r2;
		ax += (dx / r) * accel;
		ay += (dy / r) * accel;

		if (enableAtmosphere && body.atmosphereHeight && body.atmosphereHeight > 0) {
			const alt = r - body.radius;
			if (alt < body.atmosphereHeight) {
				const depth = 1 - Math.max(0, alt) / body.atmosphereHeight;
				const density = depth * depth;
				const speed = Math.hypot(vel.x, vel.y);
				if (speed > 1e-5) {
					const drag = -ATMOSPHERE_DRAG * density * speed;
					ax += vel.x * drag;
					ay += vel.y * drag;
				}
			}
		}
	}

	return { x: ax, y: ay };
}

export function rk4Step(
	pos: Vec2,
	vel: Vec2,
	dt: number,
	bodies: readonly GravityBody[],
	enableAtmosphere: boolean,
): { pos: Vec2; vel: Vec2 } {
	const a1 = accelerationAt(pos, vel, bodies, enableAtmosphere);

	const p2 = { x: pos.x + vel.x * (dt * 0.5), y: pos.y + vel.y * (dt * 0.5) };
	const v2 = { x: vel.x + a1.x * (dt * 0.5), y: vel.y + a1.y * (dt * 0.5) };
	const a2 = accelerationAt(p2, v2, bodies, enableAtmosphere);

	const p3 = { x: pos.x + v2.x * (dt * 0.5), y: pos.y + v2.y * (dt * 0.5) };
	const v3 = { x: vel.x + a2.x * (dt * 0.5), y: vel.y + a2.y * (dt * 0.5) };
	const a3 = accelerationAt(p3, v3, bodies, enableAtmosphere);

	const p4 = { x: pos.x + v3.x * dt, y: pos.y + v3.y * dt };
	const v4 = { x: vel.x + a3.x * dt, y: vel.y + a3.y * dt };
	const a4 = accelerationAt(p4, v4, bodies, enableAtmosphere);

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

export function planetAngle(pos: Vec2): number {
	return Math.atan2(pos.y - PLANET_CENTER.y, pos.x - PLANET_CENTER.x);
}

export function projectOntoBody(pos: Vec2, body: GravityBody): Vec2 {
	const dx = pos.x - body.pos.x;
	const dy = pos.y - body.pos.y;
	const r = Math.hypot(dx, dy) || 1;
	return {
		x: body.pos.x + (dx / r) * body.radius,
		y: body.pos.y + (dy / r) * body.radius,
	};
}

export function orbitalEnergy(pos: Vec2, vel: Vec2): number {
	const speed2 = vel.x * vel.x + vel.y * vel.y;
	return 0.5 * speed2 - PLANET_MU / Math.max(1, dist(pos, PLANET_CENTER));
}

export function isMovingAway(pos: Vec2, vel: Vec2): boolean {
	return (
		(pos.x - PLANET_CENTER.x) * vel.x + (pos.y - PLANET_CENTER.y) * vel.y > 0
	);
}

export function predictTrajectory(
	speedPct: number,
	aimDeg: number,
	bodies: readonly GravityBody[],
	enableAtmosphere: boolean,
	hazards: readonly HazardRock[] = [],
	maxSteps = 1800,
): PredictionResult {
	let pos = shotOrigin();
	const dir = dirFromAimDeg(aimDeg);
	const speed = launchSpeedFromPct(speedPct);
	let vel = { x: dir.x * speed, y: dir.y * speed };

	const points: Vec2[] = [{ ...pos }];
	let lastStored = pos;
	let lastAng = planetAngle(pos);
	let traveled = 0;
	let apoapsis = dist(pos, PLANET_CENTER);
	let periapsis = apoapsis;
	let kind: TrajectoryKind = "orbit";
	let impactPoint: Vec2 | null = null;
	let hitMoon = false;

	for (let step = 0; step < maxSteps; step += 1) {
		const next = rk4Step(pos, vel, FIXED_DT * 2, bodies, enableAtmosphere);
		pos = next.pos;
		vel = next.vel;

		const rPlanet = dist(pos, PLANET_CENTER);
		apoapsis = Math.max(apoapsis, rPlanet);
		periapsis = Math.min(periapsis, rPlanet);

		const ang = planetAngle(pos);
		traveled += normalizeAngle(ang - lastAng);
		lastAng = ang;

		if (dist(pos, lastStored) >= 9) {
			points.push({ ...pos });
			lastStored = pos;
		}

		// Collision with planet or moon
		let collidedBody: GravityBody | null = null;
		for (const body of bodies) {
			if (dist(pos, body.pos) <= body.radius) {
				collidedBody = body;
				break;
			}
		}
		if (collidedBody) {
			kind = "impact";
			hitMoon = collidedBody.id !== "planet";
			impactPoint = projectOntoBody(pos, collidedBody);
			points.push(impactPoint);
			break;
		}

		// Collision with asteroid hazard
		let hitHazard = false;
		for (const rock of hazards) {
			if (dist(pos, rock.pos) <= rock.radius + 4) {
				hitHazard = true;
				break;
			}
		}
		if (hitHazard) {
			kind = "impact";
			impactPoint = { ...pos };
			points.push(impactPoint);
			break;
		}

		if (rPlanet > DESPAWN_RADIUS && isMovingAway(pos, vel)) {
			kind = orbitalEnergy(pos, vel) > 0 ? "escape" : "orbit";
			points.push({ ...pos });
			break;
		}

		if (Math.abs(traveled) >= TAU * 0.96) {
			kind = "orbit";
			break;
		}
	}

	if (kind !== "impact" && orbitalEnergy(pos, vel) > 0 && isMovingAway(pos, vel)) {
		kind = "escape";
	}

	return {
		kind,
		points,
		apoapsis: Math.max(0, apoapsis - PLANET_RADIUS),
		periapsis: Math.max(0, periapsis - PLANET_RADIUS),
		impactPoint,
		hitMoon,
	};
}

export function planetBody(): GravityBody {
	return {
		id: "planet",
		pos: PLANET_CENTER,
		radius: PLANET_RADIUS,
		mu: PLANET_MU,
		atmosphereHeight: ATMOSPHERE_HEIGHT,
	};
}
