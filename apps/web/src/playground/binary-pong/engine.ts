export type TeamId = 0 | 1;
export type PowerKind = "split" | "blast" | "pierce";
export type MatchPhase = "playing" | "sweeping" | "victory";

export const GRID_SIZE = 24;
export const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
/** Territory fraction required to trigger the sweeping domination finale */
export const WIN_THRESHOLD = 0.78;
export const WIN_CELLS = Math.ceil(TOTAL_CELLS * WIN_THRESHOLD);
const MAX_BALLS_PER_TEAM = 4;
const BASE_SPEED = 15.2;
const MAX_SPEED = 26;
const BALL_RADIUS = 0.44;
const SUDDEN_DEATH_TIME = 16;
const VICTORY_HOLD_SECONDS = 2.4;

export interface Ball {
	id: number;
	team: TeamId;
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	/** Kinetic run-up charge [0, 1] built by crossing friendly territory */
	charge: number;
	/** Remaining enemy tiles this ball can slice straight through without bouncing */
	pierceLeft: number;
	/** Brief spawn/impact scale pop */
	pop: number;
	/** Recent trail positions (newest first) */
	trail: { x: number; y: number }[];
}

export interface PowerOrb {
	id: number;
	kind: PowerKind;
	x: number;
	y: number;
	age: number;
	maxAge: number;
}

export interface Shockwave {
	x: number;
	y: number;
	team: TeamId;
	radius: number;
	maxRadius: number;
	life: number;
	maxLife: number;
	isAccent: boolean;
}

export interface BinaryPongSnapshot {
	round: number;
	counts: [number, number];
	wins: [number, number];
	ballCounts: [number, number];
	phase: MatchPhase;
	winner: TeamId | null;
	suddenDeath: boolean;
	elapsed: number;
}

export interface BinaryPongWorld {
	round: number;
	cells: Uint8Array;
	/** Per-cell flip transition progress: 1 = settled, 0 -> 1 animates smoothly */
	flipProgress: Float32Array;
	/** Previous team for smooth color crossfade during flip */
	prevTeam: Uint8Array;
	counts: [number, number];
	wins: [number, number];
	balls: Ball[];
	orbs: PowerOrb[];
	waves: Shockwave[];
	phase: MatchPhase;
	winner: TeamId | null;
	elapsed: number;
	phaseTimer: number;
	orbCooldown: number;
	islandTimer: number;
	sweepOriginX: number;
	sweepOriginY: number;
	sweepRadius: number;
	nextEntityId: number;
	suddenDeath: boolean;
}

function clamp(v: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, v));
}

function normalizeVelocity(ball: Ball, targetSpeed: number): void {
	let angle = Math.atan2(ball.vy, ball.vx);
	// Avoid near-horizontal or near-vertical dead-bounce loops
	const minComponent = 0.24;
	let cx = Math.cos(angle);
	let sy = Math.sin(angle);
	if (Math.abs(cx) < minComponent) {
		cx = (cx >= 0 ? 1 : -1) * minComponent;
		angle = Math.atan2(sy, cx);
	}
	if (Math.abs(sy) < minComponent) {
		sy = (sy >= 0 ? 1 : -1) * minComponent;
		angle = Math.atan2(sy, cx);
	}
	const clampedSpeed = clamp(targetSpeed, BASE_SPEED * 0.9, MAX_SPEED);
	ball.vx = Math.cos(angle) * clampedSpeed;
	ball.vy = Math.sin(angle) * clampedSpeed;
}

function spawnBall(
	world: BinaryPongWorld,
	team: TeamId,
	x: number,
	y: number,
	speed: number,
	angle?: number,
): Ball {
	const a =
		angle ??
		(team === 0
			? (Math.random() - 0.5) * 1.15
			: Math.PI + (Math.random() - 0.5) * 1.15);
	const ball: Ball = {
		id: world.nextEntityId++,
		team,
		x: clamp(x, 1, GRID_SIZE - 1),
		y: clamp(y, 1, GRID_SIZE - 1),
		vx: Math.cos(a) * speed,
		vy: Math.sin(a) * speed,
		radius: BALL_RADIUS,
		charge: 0,
		pierceLeft: 0,
		pop: 1,
		trail: [],
	};
	normalizeVelocity(ball, speed);
	world.balls.push(ball);
	return ball;
}

export function createWorld(): BinaryPongWorld {
	const world: BinaryPongWorld = {
		round: 1,
		cells: new Uint8Array(TOTAL_CELLS),
		flipProgress: new Float32Array(TOTAL_CELLS),
		prevTeam: new Uint8Array(TOTAL_CELLS),
		counts: [0, 0],
		wins: [0, 0],
		balls: [],
		orbs: [],
		waves: [],
		phase: "playing",
		winner: null,
		elapsed: 0,
		phaseTimer: 0,
		orbCooldown: 3.4,
		islandTimer: 0,
		sweepOriginX: GRID_SIZE * 0.5,
		sweepOriginY: GRID_SIZE * 0.5,
		sweepRadius: 0,
		nextEntityId: 1,
		suddenDeath: false,
	};
	resetRound(world, false);
	return world;
}

export function resetRound(
	world: BinaryPongWorld,
	resetSeries: boolean,
): void {
	if (resetSeries) {
		world.round = 1;
		world.wins = [0, 0];
	}

	world.counts = [0, 0];
	for (let r = 0; r < GRID_SIZE; r++) {
		for (let c = 0; c < GRID_SIZE; c++) {
			const idx = r * GRID_SIZE + c;
			const team: TeamId = c < GRID_SIZE / 2 ? 0 : 1;
			world.cells[idx] = team;
			world.prevTeam[idx] = team;
			world.flipProgress[idx] = 1;
			world.counts[team] += 1;
		}
	}

	world.balls = [];
	world.orbs = [];
	world.waves = [];
	world.phase = "playing";
	world.winner = null;
	world.elapsed = 0;
	world.phaseTimer = 0;
	world.orbCooldown = 3.2;
	world.islandTimer = 0;
	world.sweepRadius = 0;
	world.suddenDeath = false;

	const startY0 = GRID_SIZE * (0.28 + Math.random() * 0.44);
	const startY1 = GRID_SIZE * (0.28 + Math.random() * 0.44);
	spawnBall(world, 0, GRID_SIZE * 0.24, startY0, BASE_SPEED);
	spawnBall(world, 1, GRID_SIZE * 0.76, startY1, BASE_SPEED);

	emitWave(world, GRID_SIZE * 0.24, startY0, 0, 2.2, 0.35, false);
	emitWave(world, GRID_SIZE * 0.76, startY1, 1, 2.2, 0.35, false);
}

function setCell(world: BinaryPongWorld, idx: number, team: TeamId): boolean {
	const old = world.cells[idx] as TeamId;
	if (old === team) return false;
	world.prevTeam[idx] = old;
	world.cells[idx] = team;
	world.flipProgress[idx] = 0;
	world.counts[old] -= 1;
	world.counts[team] += 1;
	return true;
}

function emitWave(
	world: BinaryPongWorld,
	x: number,
	y: number,
	team: TeamId,
	maxRadius: number,
	maxLife: number,
	isAccent: boolean,
): void {
	world.waves.push({
		x,
		y,
		team,
		radius: 0.35,
		maxRadius,
		life: maxLife,
		maxLife,
		isAccent,
	});
	if (world.waves.length > 22) {
		world.waves.shift();
	}
}

function teamBallCount(world: BinaryPongWorld, team: TeamId): number {
	let n = 0;
	for (const b of world.balls) {
		if (b.team === team) n++;
	}
	return n;
}

/**
 * Find contested frontline cells (cells adjacent to opposing territory)
 * so power orbs appear right in the dramatic action zone!
 */
function findBorderCell(world: BinaryPongWorld): { x: number; y: number } {
	const candidates: number[] = [];
	for (let r = 2; r < GRID_SIZE - 2; r++) {
		for (let c = 2; c < GRID_SIZE - 2; c++) {
			const idx = r * GRID_SIZE + c;
			const t = world.cells[idx];
			if (
				world.cells[idx - 1] !== t ||
				world.cells[idx + 1] !== t ||
				world.cells[idx - GRID_SIZE] !== t ||
				world.cells[idx + GRID_SIZE] !== t
			) {
				candidates.push(idx);
			}
		}
	}
	if (candidates.length === 0) {
		return {
			x: 3 + Math.random() * (GRID_SIZE - 6),
			y: 3 + Math.random() * (GRID_SIZE - 6),
		};
	}
	const chosen = candidates[Math.floor(Math.random() * candidates.length)];
	return {
		x: (chosen % GRID_SIZE) + 0.5,
		y: Math.floor(chosen / GRID_SIZE) + 0.5,
	};
}

function pickPowerKind(world: BinaryPongWorld): PowerKind {
	const c0 = teamBallCount(world, 0);
	const c1 = teamBallCount(world, 1);
	const canSplit = c0 < MAX_BALLS_PER_TEAM || c1 < MAX_BALLS_PER_TEAM;
	const r = Math.random();
	if (canSplit && r < 0.38) return "split";
	if (r < 0.72) return "blast";
	return "pierce";
}

function spawnBorderOrb(world: BinaryPongWorld): void {
	if (world.orbs.length >= 2) return;
	const pos = findBorderCell(world);
	world.orbs.push({
		id: world.nextEntityId++,
		kind: pickPowerKind(world),
		x: pos.x,
		y: pos.y,
		age: 0,
		maxAge: 11,
	});
}

/** Optional playful interaction: tapping/clicking the board drops a power orb at that spot */
export function dropOrbAt(
	world: BinaryPongWorld,
	gridX: number,
	gridY: number,
): void {
	if (world.phase !== "playing") return;
	const x = clamp(gridX, 1.5, GRID_SIZE - 1.5);
	const y = clamp(gridY, 1.5, GRID_SIZE - 1.5);
	if (world.orbs.length >= 3) {
		world.orbs.shift();
	}
	const kind = pickPowerKind(world);
	world.orbs.push({
		id: world.nextEntityId++,
		kind,
		x,
		y,
		age: 0,
		maxAge: 11,
	});
	emitWave(world, x, y, 0, 1.7, 0.28, true);
}

function applyBlast(
	world: BinaryPongWorld,
	cx: number,
	cy: number,
	team: TeamId,
	radius: number,
): void {
	const centerCol = Math.floor(cx);
	const centerRow = Math.floor(cy);
	const span = Math.ceil(radius);
	for (
		let r = Math.max(0, centerRow - span);
		r <= Math.min(GRID_SIZE - 1, centerRow + span);
		r++
	) {
		for (
			let c = Math.max(0, centerCol - span);
			c <= Math.min(GRID_SIZE - 1, centerCol + span);
			c++
		) {
			const dist = Math.hypot(c + 0.5 - cx, r + 0.5 - cy);
			if (dist <= radius) {
				setCell(world, r * GRID_SIZE + c, team);
			}
		}
	}
	// If an enemy extra ball is caught right inside a big blast during Overdrive, shatter it!
	const enemy: TeamId = team === 0 ? 1 : 0;
	if (world.suddenDeath && radius >= 2.2 && teamBallCount(world, enemy) > 1) {
		for (let i = world.balls.length - 1; i >= 0; i--) {
			const b = world.balls[i];
			if (b.team !== enemy) continue;
			if (Math.hypot(b.x - cx, b.y - cy) <= radius * 0.95) {
				world.balls.splice(i, 1);
				emitWave(world, b.x, b.y, team, 2.2, 0.35, true);
				if (teamBallCount(world, enemy) <= 1) break;
			}
		}
	}
	emitWave(world, cx, cy, team, radius + 1.4, 0.45, true);
}

function activatePower(
	world: BinaryPongWorld,
	ball: Ball,
	orb: PowerOrb,
): void {
	ball.pop = 1;
	if (orb.kind === "split") {
		if (teamBallCount(world, ball.team) < MAX_BALLS_PER_TEAM) {
			const speed = Math.hypot(ball.vx, ball.vy);
			const baseAngle = Math.atan2(ball.vy, ball.vx);
			spawnBall(
				world,
				ball.team,
				orb.x,
				orb.y,
				speed,
				baseAngle + (Math.random() < 0.5 ? 0.65 : -0.65),
			);
			emitWave(world, orb.x, orb.y, ball.team, 2.8, 0.4, true);
		} else {
			// Already at ball cap -> convert into a satisfying blast instead
			applyBlast(world, orb.x, orb.y, ball.team, 2.35);
		}
		return;
	}

	if (orb.kind === "blast") {
		applyBlast(world, orb.x, orb.y, ball.team, world.suddenDeath ? 3.4 : 2.75);
		return;
	}

	// Pierce: slice cleanly through multiple enemy tiles!
	ball.pierceLeft = Math.min(10, ball.pierceLeft + (world.suddenDeath ? 7 : 5));
	const speed = Math.hypot(ball.vx, ball.vy);
	normalizeVelocity(ball, speed + 2.5);
	emitWave(world, orb.x, orb.y, ball.team, 2.5, 0.36, true);
}

/**
 * Clean up 1-cell isolated specks completely surrounded by the opponent on all 4 cardinal sides.
 * Prevents matches from stalling over tiny orphaned pixels.
 */
function absorbIsolatedSpecks(world: BinaryPongWorld): void {
	const toFlip: { idx: number; team: TeamId }[] = [];
	for (let r = 0; r < GRID_SIZE; r++) {
		for (let c = 0; c < GRID_SIZE; c++) {
			const idx = r * GRID_SIZE + c;
			const t = world.cells[idx] as TeamId;
			const opp: TeamId = t === 0 ? 1 : 0;
			const left = c === 0 ? opp : world.cells[idx - 1];
			const right = c === GRID_SIZE - 1 ? opp : world.cells[idx + 1];
			const up = r === 0 ? opp : world.cells[idx - GRID_SIZE];
			const down = r === GRID_SIZE - 1 ? opp : world.cells[idx + GRID_SIZE];
			if (left === opp && right === opp && up === opp && down === opp) {
				toFlip.push({ idx, team: opp });
			}
		}
	}
	for (const item of toFlip) {
		setCell(world, item.idx, item.team);
	}
}

function advanceBall(world: BinaryPongWorld, ball: Ball, dt: number): void {
	ball.pop = Math.max(0, ball.pop - dt * 4.5);

	// Escalating pace: balls build run-up kinetic energy over friendly territory,
	// while a cornered side slows slightly instead of hyper-bouncing
	const share = world.counts[ball.team] / TOTAL_CELLS;
	const odLevel = world.suddenDeath
		? Math.min(2.2, (world.elapsed - SUDDEN_DEATH_TIME) / 10)
		: 0;
	const territoryTempo = (share - 0.5) * (18 + odLevel * 8);
	const timeRamp = Math.min(5.2, world.elapsed * 0.17);
	const sdBoost = world.suddenDeath ? 3.2 + odLevel * 0.9 : 0;
	const desiredSpeed = clamp(
		BASE_SPEED + timeRamp + territoryTempo + sdBoost,
		BASE_SPEED * 0.68,
		MAX_SPEED,
	);
	const currentSpeed = Math.hypot(ball.vx, ball.vy);
	const nextSpeed = currentSpeed + (desiredSpeed - currentSpeed) * Math.min(1, dt * 3);
	normalizeVelocity(ball, nextSpeed);

	const totalDx = ball.vx * dt;
	const totalDy = ball.vy * dt;
	const dist = Math.hypot(totalDx, totalDy);
	// Build kinetic run-up charge proportional to distance traveled before hitting enemy tiles;
	// during Overdrive, whoever holds a territory edge charges noticeably faster to close out the round!
	const leadChargeBonus =
		world.suddenDeath && share > 0.53
			? (share - 0.53) * (0.35 + odLevel * 0.25)
			: 0;
	const chargeRate =
		(world.suddenDeath ? 0.09 + odLevel * 0.03 : 0.06) + leadChargeBonus;
	ball.charge = Math.min(1, ball.charge + dist * chargeRate);

	const subSteps = Math.max(1, Math.ceil(dist / 0.22));
	const sx = totalDx / subSteps;
	const sy = totalDy / subSteps;

	for (let step = 0; step < subSteps; step++) {
		let nx = ball.x + sx;
		let ny = ball.y + sy;

		// Outer arena walls
		let bouncedWall = false;
		if (nx - ball.radius < 0) {
			nx = ball.radius;
			ball.vx = Math.abs(ball.vx);
			bouncedWall = true;
		} else if (nx + ball.radius > GRID_SIZE) {
			nx = GRID_SIZE - ball.radius;
			ball.vx = -Math.abs(ball.vx);
			bouncedWall = true;
		}
		if (ny - ball.radius < 0) {
			ny = ball.radius;
			ball.vy = Math.abs(ball.vy);
			bouncedWall = true;
		} else if (ny + ball.radius > GRID_SIZE) {
			ny = GRID_SIZE - ball.radius;
			ball.vy = -Math.abs(ball.vy);
			bouncedWall = true;
		}

		if (bouncedWall) {
			// Subtle angle variance so trajectories never lock into periodic cycles
			const angle = Math.atan2(ball.vy, ball.vx) + (Math.random() - 0.5) * 0.1;
			const sp = Math.hypot(ball.vx, ball.vy);
			ball.vx = Math.cos(angle) * sp;
			ball.vy = Math.sin(angle) * sp;
			normalizeVelocity(ball, sp);
		}

		// Check power orb pickups
		for (let oi = world.orbs.length - 1; oi >= 0; oi--) {
			const orb = world.orbs[oi];
			if (Math.hypot(nx - orb.x, ny - orb.y) <= ball.radius + 0.72) {
				world.orbs.splice(oi, 1);
				activatePower(world, ball, orb);
			}
		}

		// Check enemy territory tile collision
		const minC = Math.max(0, Math.floor(nx - ball.radius));
		const maxC = Math.min(GRID_SIZE - 1, Math.floor(nx + ball.radius));
		const minR = Math.max(0, Math.floor(ny - ball.radius));
		const maxR = Math.min(GRID_SIZE - 1, Math.floor(ny + ball.radius));
		const rSq = ball.radius * ball.radius;

		let bestIdx = -1;
		let bestDistSq = Number.POSITIVE_INFINITY;
		let bestDx = 0;
		let bestDy = 0;

		for (let r = minR; r <= maxR; r++) {
			for (let c = minC; c <= maxC; c++) {
				const idx = r * GRID_SIZE + c;
				if (world.cells[idx] === ball.team) continue;

				const nearX = clamp(nx, c, c + 1);
				const nearY = clamp(ny, r, r + 1);
				const dx = nx - nearX;
				const dy = ny - nearY;
				const dSq = dx * dx + dy * dy;
				if (dSq <= rSq && dSq < bestDistSq) {
					bestDistSq = dSq;
					bestIdx = idx;
					bestDx = dx;
					bestDy = dy;
				}
			}
		}

		if (bestIdx !== -1) {
			const hitCol = bestIdx % GRID_SIZE;
			const hitRow = Math.floor(bestIdx / GRID_SIZE);
			setCell(world, bestIdx, ball.team);

			// Kinetic run-up impact: long cross-board runs cleave a crisp crater!
			// This naturally balances small-room rapid bouncing so matches reach decisive endings.
			const impactCharge = ball.charge;
			ball.charge = 0;

			if (impactCharge >= 0.58) {
				const cleaveR = world.suddenDeath
					? 2.25 + odLevel * 0.72
					: 1.75;
				applyBlast(world, hitCol + 0.5, hitRow + 0.5, ball.team, cleaveR);
				if (world.suddenDeath && impactCharge >= 0.82 && ball.pierceLeft === 0) {
					ball.pierceLeft = 1;
				}
			} else if (impactCharge >= 0.3 || world.suddenDeath) {
				const adjDirs = [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				];
				let flipped = 0;
				const maxExtra = world.suddenDeath ? 2 : 1;
				for (const [dc, dr] of adjDirs) {
					const nc = hitCol + dc;
					const nr = hitRow + dr;
					if (nc >= 0 && nc < GRID_SIZE && nr >= 0 && nr < GRID_SIZE) {
						if (setCell(world, nr * GRID_SIZE + nc, ball.team)) {
							flipped++;
							if (flipped >= maxExtra) break;
						}
					}
				}
			}

			ball.pop = impactCharge >= 0.65 ? 1 : 0.65;

			if (ball.pierceLeft > 0) {
				ball.pierceLeft -= 1;
				emitWave(world, hitCol + 0.5, hitRow + 0.5, ball.team, 1.4, 0.24, true);
				ball.x = nx;
				ball.y = ny;
			} else {
				// Reflect cleanly off the hit cell face
				if (Math.abs(bestDx) > Math.abs(bestDy)) {
					ball.vx = bestDx >= 0 ? Math.abs(ball.vx) : -Math.abs(ball.vx);
				} else if (Math.abs(bestDy) > Math.abs(bestDx)) {
					ball.vy = bestDy >= 0 ? Math.abs(ball.vy) : -Math.abs(ball.vy);
				} else {
					if (Math.abs(sx) >= Math.abs(sy)) ball.vx = -ball.vx;
					else ball.vy = -ball.vy;
				}

				const angle = Math.atan2(ball.vy, ball.vx) + (Math.random() - 0.5) * 0.14;
				const sp = Math.hypot(ball.vx, ball.vy);
				ball.vx = Math.cos(angle) * sp;
				ball.vy = Math.sin(angle) * sp;
				normalizeVelocity(ball, sp);

				emitWave(world, hitCol + 0.5, hitRow + 0.5, ball.team, 1.15, 0.2, false);
				// Stop substepping this frame after rebound for crisp collision clarity
				break;
			}
		} else {
			ball.x = nx;
			ball.y = ny;
		}
	}

	// Record crisp ribbon trail
	ball.trail.unshift({ x: ball.x, y: ball.y });
	const maxTrail = ball.pierceLeft > 0 ? 18 : 11;
	if (ball.trail.length > maxTrail) {
		ball.trail.length = maxTrail;
	}
}

function triggerDominationSweep(world: BinaryPongWorld, winner: TeamId): void {
	world.phase = "sweeping";
	world.winner = winner;
	world.orbs = [];
	// Originate the victory domino ripple from the winning team's lead ball
	const lead = world.balls.find((b) => b.team === winner);
	world.sweepOriginX = lead ? lead.x : GRID_SIZE * 0.5;
	world.sweepOriginY = lead ? lead.y : GRID_SIZE * 0.5;
	world.sweepRadius = 0;
	world.wins[winner] += 1;
	emitWave(world, world.sweepOriginX, world.sweepOriginY, winner, 10, 0.75, true);
}

export function stepWorld(
	world: BinaryPongWorld,
	dt: number,
	speedMultiplier: number,
	paused: boolean,
): void {
	const clampedDt = Math.min(dt, 0.05);

	// Always smoothly settle tile flips & shockwaves
	const animDt = paused ? clampedDt * 0.2 : clampedDt;
	for (let i = 0; i < TOTAL_CELLS; i++) {
		if (world.flipProgress[i] < 1) {
			world.flipProgress[i] = Math.min(1, world.flipProgress[i] + animDt * 7.2);
		}
	}
	for (let i = world.waves.length - 1; i >= 0; i--) {
		const w = world.waves[i];
		w.life -= animDt;
		const p = 1 - Math.max(0, w.life / w.maxLife);
		w.radius = 0.35 + (w.maxRadius - 0.35) * (1 - (1 - p) * (1 - p));
		if (w.life <= 0) {
			world.waves.splice(i, 1);
		}
	}

	if (paused) return;

	const simDt = clampedDt * speedMultiplier;

	if (world.phase === "sweeping" && world.winner !== null) {
		world.sweepRadius += clampedDt * 42;
		const rSq = world.sweepRadius * world.sweepRadius;
		for (let r = 0; r < GRID_SIZE; r++) {
			for (let c = 0; c < GRID_SIZE; c++) {
				const idx = r * GRID_SIZE + c;
				if (world.cells[idx] === world.winner) continue;
				const dx = c + 0.5 - world.sweepOriginX;
				const dy = r + 0.5 - world.sweepOriginY;
				if (dx * dx + dy * dy <= rSq) {
					setCell(world, idx, world.winner);
				}
			}
		}
		if (world.counts[world.winner] === TOTAL_CELLS) {
			world.phase = "victory";
			world.phaseTimer = VICTORY_HOLD_SECONDS;
		}
		return;
	}

	if (world.phase === "victory") {
		world.phaseTimer -= clampedDt;
		if (world.phaseTimer <= 0) {
			world.round += 1;
			resetRound(world, false);
		}
		return;
	}

	// Active gameplay — sub-step by fixed chunks when speedMultiplier > 1 for exact physics
	const fixedChunk = 1 / 120;
	let remaining = simDt;
	let steps = 0;
	while (remaining > 1e-6 && steps < 18) {
		const step = Math.min(remaining, fixedChunk);
		remaining -= step;
		steps++;

		world.elapsed += step;

		if (!world.suddenDeath && world.elapsed >= SUDDEN_DEATH_TIME) {
			world.suddenDeath = true;
			// Grant both sides a sudden-death surge orb right away
			spawnBorderOrb(world);
		}

		for (const ball of world.balls) {
			advanceBall(world, ball, step);
		}

		// Age and spawn power orbs along the frontline
		for (let i = world.orbs.length - 1; i >= 0; i--) {
			world.orbs[i].age += step;
			if (world.orbs[i].age >= world.orbs[i].maxAge) {
				world.orbs.splice(i, 1);
			}
		}

		world.orbCooldown -= step;
		if (world.orbCooldown <= 0) {
			spawnBorderOrb(world);
			world.orbCooldown = world.suddenDeath
				? 1.9 + Math.random() * 1.1
				: 3.1 + Math.random() * 1.8;
		}

		// Clean up isolated 1-tile specks periodically
		world.islandTimer += step;
		if (world.islandTimer >= 1.2) {
			world.islandTimer = 0;
			absorbIsolatedSpecks(world);
		}

		// Check decisive victory threshold (85% domination -> sweeping 100% ripple!)
		if (world.counts[0] >= WIN_CELLS) {
			triggerDominationSweep(world, 0);
			break;
		}
		if (world.counts[1] >= WIN_CELLS) {
			triggerDominationSweep(world, 1);
			break;
		}
	}
}

export function getSnapshot(world: BinaryPongWorld): BinaryPongSnapshot {
	return {
		round: world.round,
		counts: [world.counts[0], world.counts[1]],
		wins: [world.wins[0], world.wins[1]],
		ballCounts: [teamBallCount(world, 0), teamBallCount(world, 1)],
		phase: world.phase,
		winner: world.winner,
		suddenDeath: world.suddenDeath,
		elapsed: world.elapsed,
	};
}
