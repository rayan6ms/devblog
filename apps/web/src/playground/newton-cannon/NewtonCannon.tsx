"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	FaArrowRight,
	FaChevronLeft,
	FaChevronRight,
	FaCrosshairs,
	FaFire,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaStar,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playImpactSound,
	playLaunchSound,
	playRingSound,
	playVictorySound,
} from "./audio";
import { MISSIONS, type MissionDef, SANDBOX_MOON } from "./levels";
import {
	ATMOSPHERE_HEIGHT,
	aimDegFromRad,
	aimRadFromDeg,
	BARREL_LENGTH,
	CANNON_PIVOT,
	clamp,
	clampAimDeg,
	DESPAWN_RADIUS,
	dirFromAimDeg,
	dist,
	FIXED_DT,
	type GravityBody,
	isMovingAway,
	launchSpeedFromPct,
	MAX_SPEED_PCT,
	MIN_SPEED_PCT,
	muzzlePosition,
	normalizeAngle,
	orbitalEnergy,
	PLANET_CENTER,
	PLANET_RADIUS,
	planetAngle,
	planetBody,
	type PredictionResult,
	predictTrajectory,
	projectOntoBody,
	rk4Step,
	shotOrigin,
	TAU,
	type Vec2,
} from "./physics";

type GameMode = "missions" | "sandbox";
type TimeScale = 1 | 2 | 4;

type ActiveShot = {
	id: number;
	pos: Vec2;
	vel: Vec2;
	trail: Vec2[];
	lastAngle: number;
	traveled: number;
	orbits: number;
	hitRings: Set<string>;
	hitTargets: Set<string>;
	color: string;
	inAtmo: boolean;
	escaped: boolean;
};

type Particle = {
	pos: Vec2;
	vel: Vec2;
	life: number;
	maxLife: number;
	size: number;
	color: string;
};

type CraterMark = {
	pos: Vec2;
	normal: Vec2;
	size: number;
};

type Star = {
	u: number;
	v: number;
	r: number;
	a: number;
	speed: number;
	phase: number;
	tint: string;
};

type ViewportTransform = {
	x: number;
	y: number;
	scale: number;
	width: number;
	height: number;
};

type MissionResult = {
	missionId: string;
	shotsUsed: number;
	stars: 1 | 2 | 3;
};

const TIME_SCALES: readonly TimeScale[] = [1, 2, 4];
const SHOT_PALETTE = ["#fbbf24", "#38bdf8", "#a78bfa", "#34d399", "#fb7185"];
const WORLD_W = 1120;
const WORLD_H = 760;

function makeStars(): Star[] {
	let seed = 918_273;
	const rnd = () => {
		seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
		return seed / 4_294_967_296;
	};
	const tints = ["#f8fafc", "#bae6fd", "#fef3c7", "#ddd6fe"];
	return Array.from({ length: 165 }, () => ({
		u: rnd(),
		v: rnd(),
		r: 0.65 + rnd() * 1.65,
		a: 0.25 + rnd() * 0.75,
		speed: 0.6 + rnd() * 1.8,
		phase: rnd() * TAU,
		tint: tints[Math.floor(rnd() * tints.length)],
	}));
}

function makeRockPolygon(seedOffset: number, radius: number): Vec2[] {
	const pts: Vec2[] = [];
	const count = 9;
	for (let i = 0; i < count; i += 1) {
		const a = (i / count) * TAU;
		const wobble = 0.78 + 0.34 * Math.abs(Math.sin(seedOffset * 3.1 + i * 2.17));
		pts.push({ x: Math.cos(a) * radius * wobble, y: Math.sin(a) * radius * wobble });
	}
	return pts;
}

function computeViewport(width: number, height: number): ViewportTransform {
	const padX = 12;
	const padTop = 36;
	const padBottom = 12;
	const availW = Math.max(200, width - padX * 2);
	const availH = Math.max(200, height - padTop - padBottom);
	const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
	return {
		x: (width - WORLD_W * scale) * 0.5,
		y: padTop + (availH - WORLD_H * scale) * 0.5,
		scale,
		width,
		height,
	};
}

function worldToScreen(vp: ViewportTransform, p: Vec2): Vec2 {
	return { x: vp.x + p.x * vp.scale, y: vp.y + p.y * vp.scale };
}

function screenToWorld(vp: ViewportTransform, x: number, y: number): Vec2 {
	return { x: (x - vp.x) / vp.scale, y: (y - vp.y) / vp.scale };
}

function formatAimLabel(aimDeg: number): string {
	const rounded = Math.round(aimDeg);
	if (rounded > 90) {
		return `${180 - rounded}° ←`;
	}
	return `${rounded}° →`;
}

export default function NewtonCannon() {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const [mode, setMode] = useState<GameMode>("missions");
	const [missionIndex, setMissionIndex] = useState(0);
	const [speedPct, setSpeedPct] = useState(MISSIONS[0].defaultSpeedPct);
	const [aimDeg, setAimDeg] = useState(MISSIONS[0].defaultAimDeg);
	const [timeScale, setTimeScale] = useState<TimeScale>(2);
	const [paused, setPaused] = useState(false);
	const [soundOn, setSoundOn] = useState(true);
	const [sandboxMoon, setSandboxMoon] = useState(false);
	const [sandboxAtmo, setSandboxAtmo] = useState(false);
	const [shotsFired, setShotsFired] = useState(0);
	const [clearedResult, setClearedResult] = useState<MissionResult | null>(null);
	const [completedIds, setCompletedIds] = useState<Record<string, number>>({});
	const [hudStats, setHudStats] = useState({
		activeShots: 0,
		bestOrbits: 0,
		ringsHit: 0,
		targetsHit: 0,
	});

	const mission: MissionDef = MISSIONS[missionIndex] ?? MISSIONS[0];

	const activeBodies = useMemo<GravityBody[]>(() => {
		const base = [planetBody()];
		if (mode === "missions") {
			return [...base, ...mission.moons];
		}
		return sandboxMoon ? [...base, SANDBOX_MOON] : base;
	}, [mode, mission.moons, sandboxMoon]);

	const atmosphereEnabled = mode === "missions" ? mission.atmosphere : sandboxAtmo;
	const activeHazards = useMemo(
		() => (mode === "missions" ? mission.hazards : []),
		[mode, mission.hazards],
	);
	const activeRings = useMemo(
		() => (mode === "missions" ? mission.rings : []),
		[mode, mission.rings],
	);
	const activeTargets = useMemo(
		() => (mode === "missions" ? mission.targets : []),
		[mode, mission.targets],
	);

	const prediction: PredictionResult = useMemo(
		() =>
			predictTrajectory(
				speedPct,
				aimDeg,
				activeBodies,
				atmosphereEnabled,
				activeHazards,
			),
		[speedPct, aimDeg, activeBodies, atmosphereEnabled, activeHazards],
	);

	// Mutable simulation refs so RAF runs at 60-120fps without React churn
	const simRef = useRef({
		shots: [] as ActiveShot[],
		ghostTrail: [] as Vec2[],
		particles: [] as Particle[],
		craters: [] as CraterMark[],
		nextShotId: 1,
		recoil: 0,
		muzzleFlash: 0,
		shake: 0,
		time: 0,
		accumulator: 0,
		dragging: false,
		dragPointerId: -1,
		dragMoved: false,
		dragStartScreen: { x: 0, y: 0 },
		stars: makeStars(),
		viewport: computeViewport(960, 640),
	});

	const stateRef = useRef({
		mode,
		mission,
		speedPct,
		aimDeg,
		timeScale,
		paused,
		soundOn,
		activeBodies,
		atmosphereEnabled,
		activeHazards,
		activeRings,
		activeTargets,
		prediction,
		shotsFired,
		clearedResult,
	});

	stateRef.current = {
		mode,
		mission,
		speedPct,
		aimDeg,
		timeScale,
		paused,
		soundOn,
		activeBodies,
		atmosphereEnabled,
		activeHazards,
		activeRings,
		activeTargets,
		prediction,
		shotsFired,
		clearedResult,
	};

	const spawnBurst = useCallback(
		(pos: Vec2, color: string, count: number, speed = 135, life = 0.65) => {
			const sim = simRef.current;
			for (let i = 0; i < count; i += 1) {
				const a = (i / count) * TAU + (Math.random() - 0.5) * 0.4;
				const spd = speed * (0.35 + Math.random() * 0.85);
				sim.particles.push({
					pos: { ...pos },
					vel: { x: Math.cos(a) * spd, y: Math.sin(a) * spd },
					life,
					maxLife: life,
					size: 1.8 + Math.random() * 2.8,
					color,
				});
			}
			if (sim.particles.length > 260) {
				sim.particles.splice(0, sim.particles.length - 260);
			}
		},
		[],
	);

	const resetSimulation = useCallback((clearGhost = false) => {
		const sim = simRef.current;
		sim.shots = [];
		sim.particles = [];
		sim.craters = [];
		if (clearGhost) sim.ghostTrail = [];
		sim.accumulator = 0;
		sim.recoil = 0;
		sim.muzzleFlash = 0;
		sim.shake = 0;
		setPaused(false);
		setShotsFired(0);
		setClearedResult(null);
		setHudStats({ activeShots: 0, bestOrbits: 0, ringsHit: 0, targetsHit: 0 });
	}, []);

	const loadMission = useCallback(
		(index: number) => {
			const safeIdx = ((index % MISSIONS.length) + MISSIONS.length) % MISSIONS.length;
			const target = MISSIONS[safeIdx];
			setMissionIndex(safeIdx);
			setSpeedPct(target.defaultSpeedPct);
			setAimDeg(target.defaultAimDeg);
			resetSimulation(true);
		},
		[resetSimulation],
	);

	const fireCannon = useCallback(() => {
		const s = stateRef.current;
		if (s.clearedResult) return;

		const sim = simRef.current;
		const origin = shotOrigin();
		const dir = dirFromAimDeg(s.aimDeg);
		const spd = launchSpeedFromPct(s.speedPct);
		const color =
			s.mode === "sandbox"
				? SHOT_PALETTE[(sim.nextShotId - 1) % SHOT_PALETTE.length]
				: "#fbbf24";

		// In missions, keep the previous shot's trail as a subtle aiming ghost and fire a clean single shot
		if (s.mode === "missions" && sim.shots.length > 0) {
			sim.ghostTrail = [...sim.shots[sim.shots.length - 1].trail];
			sim.shots = [];
		}

		const shot: ActiveShot = {
			id: sim.nextShotId,
			pos: origin,
			vel: { x: dir.x * spd, y: dir.y * spd },
			trail: [{ ...origin }],
			lastAngle: planetAngle(origin),
			traveled: 0,
			orbits: 0,
			hitRings: new Set(),
			hitTargets: new Set(),
			color,
			inAtmo: false,
			escaped: false,
		};
		sim.nextShotId += 1;
		sim.shots.push(shot);
		const maxShots = s.mode === "sandbox" ? 10 : 1;
		if (sim.shots.length > maxShots) {
			sim.shots.shift();
		}

		sim.recoil = 1;
		sim.muzzleFlash = 1;
		sim.shake = 4.5;
		const muzzle = muzzlePosition(s.aimDeg);
		spawnBurst(muzzle, "#fde68a", 12, 95, 0.35);
		playLaunchSound(s.soundOn, (s.speedPct - MIN_SPEED_PCT) / (MAX_SPEED_PCT - MIN_SPEED_PCT));
		setPaused(false);
		setShotsFired((n) => n + 1);
	}, [spawnBurst]);

	// Keyboard shortcuts
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (
				event.target instanceof HTMLElement &&
				(event.target.tagName === "INPUT" ||
					event.target.tagName === "TEXTAREA" ||
					event.target.isContentEditable)
			) {
				return;
			}

			if (event.code === "Space") {
				event.preventDefault();
				fireCannon();
			} else if (event.code === "KeyR") {
				event.preventDefault();
				resetSimulation(false);
			} else if (event.code === "KeyP") {
				event.preventDefault();
				setPaused((p) => !p);
			} else if (event.code === "ArrowRight") {
				event.preventDefault();
				setSpeedPct((v) => clamp(v + 2, MIN_SPEED_PCT, MAX_SPEED_PCT));
			} else if (event.code === "ArrowLeft") {
				event.preventDefault();
				setSpeedPct((v) => clamp(v - 2, MIN_SPEED_PCT, MAX_SPEED_PCT));
			} else if (event.code === "ArrowUp") {
				event.preventDefault();
				setAimDeg((v) => clampAimDeg(v + 2));
			} else if (event.code === "ArrowDown") {
				event.preventDefault();
				setAimDeg((v) => clampAimDeg(v - 2));
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [fireCannon, resetSimulation]);

	// Main Canvas ResizeObserver + Animation & Physics Loop
	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const resize = () => {
			const rect = container.getBoundingClientRect();
			const w = Math.max(320, Math.floor(rect.width));
			const h = Math.max(320, Math.floor(rect.height));
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			canvas.style.width = `${w}px`;
			canvas.style.height = `${h}px`;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			simRef.current.viewport = computeViewport(w, h);
		};

		resize();
		const ro = new ResizeObserver(resize);
		ro.observe(container);

		let rafId = 0;
		let lastFrameTime = performance.now();
		let lastHudSync = 0;

		const stepPhysics = () => {
			const s = stateRef.current;
			const sim = simRef.current;

			for (let idx = sim.shots.length - 1; idx >= 0; idx -= 1) {
				const shot = sim.shots[idx];
				const next = rk4Step(
					shot.pos,
					shot.vel,
					FIXED_DT,
					s.activeBodies,
					s.atmosphereEnabled,
				);
				shot.pos = next.pos;
				shot.vel = next.vel;

				const rPlanet = dist(shot.pos, PLANET_CENTER);
				shot.inAtmo =
					s.atmosphereEnabled && rPlanet - PLANET_RADIUS < ATMOSPHERE_HEIGHT;

				if (shot.inAtmo && Math.random() < 0.35) {
					sim.particles.push({
						pos: { ...shot.pos },
						vel: {
							x: -shot.vel.x * 0.14 + (Math.random() - 0.5) * 28,
							y: -shot.vel.y * 0.14 + (Math.random() - 0.5) * 28,
						},
						life: 0.32,
						maxLife: 0.32,
						size: 2.2,
						color: "#fb923c",
					});
				}

				const lastTrail = shot.trail[shot.trail.length - 1];
				if (!lastTrail || dist(shot.pos, lastTrail) >= 5.5) {
					shot.trail.push({ ...shot.pos });
					if (shot.trail.length > 360) shot.trail.shift();
				}

				const ang = planetAngle(shot.pos);
				shot.traveled += normalizeAngle(ang - shot.lastAngle);
				shot.lastAngle = ang;
				const nextOrbits = Math.floor(Math.abs(shot.traveled) / TAU);
				if (nextOrbits > shot.orbits) {
					shot.orbits = nextOrbits;
					playRingSound(s.soundOn, 4);
				}

				// Mission objective checks
				if (s.mode === "missions" && !s.clearedResult) {
					for (const ring of s.activeRings) {
						if (!shot.hitRings.has(ring.id) && dist(shot.pos, ring.pos) <= ring.radius + 7) {
							shot.hitRings.add(ring.id);
							playRingSound(s.soundOn, shot.hitRings.size - 1);
							spawnBurst(ring.pos, "#34d399", 18, 125, 0.55);
						}
					}

					for (const target of s.activeTargets) {
						if (
							!shot.hitTargets.has(target.id) &&
							dist(shot.pos, target.pos) <= target.radius + 7
						) {
							shot.hitTargets.add(target.id);
							playRingSound(s.soundOn, 3);
							spawnBurst(target.pos, "#fbbf24", 26, 165, 0.7);
							sim.shake = 7;
						}
					}

					const allRings = shot.hitRings.size === s.activeRings.length;
					const allTargets = shot.hitTargets.size === s.activeTargets.length;
					const orbitsOk = shot.orbits >= s.mission.requireOrbits;
					const escapeOk = !s.mission.requireEscape || shot.escaped;

					if (allRings && allTargets && orbitsOk && escapeOk) {
						const used = Math.max(1, s.shotsFired);
						const stars: 1 | 2 | 3 =
							used <= s.mission.parShots
								? 3
								: used <= s.mission.parShots + 2
									? 2
									: 1;
						playVictorySound(s.soundOn);
						spawnBurst(shot.pos, "#fde68a", 34, 185, 0.9);
						const result: MissionResult = {
							missionId: s.mission.id,
							shotsUsed: used,
							stars,
						};
						stateRef.current.clearedResult = result;
						setClearedResult(result);
						setCompletedIds((prev) => ({
							...prev,
							[s.mission.id]: Math.max(prev[s.mission.id] ?? 0, stars),
						}));
						continue;
					}
				}

				// Asteroid hazard collision
				let crashedHazard = false;
				for (const rock of s.activeHazards) {
					if (dist(shot.pos, rock.pos) <= rock.radius + 4) {
						crashedHazard = true;
						break;
					}
				}
				if (crashedHazard) {
					sim.ghostTrail = [...shot.trail];
					spawnBurst(shot.pos, "#fb7185", 20, 145, 0.6);
					playImpactSound(s.soundOn);
					sim.shake = 6;
					sim.shots.splice(idx, 1);
					continue;
				}

				// Gravity body collision (planet or moon)
				let hitBody: GravityBody | null = null;
				for (const body of s.activeBodies) {
					if (dist(shot.pos, body.pos) <= body.radius) {
						hitBody = body;
						break;
					}
				}
				if (hitBody) {
					const surface = projectOntoBody(shot.pos, hitBody);
					const normal = {
						x: (surface.x - hitBody.pos.x) / hitBody.radius,
						y: (surface.y - hitBody.pos.y) / hitBody.radius,
					};
					sim.craters.push({ pos: surface, normal, size: 5 + Math.random() * 3 });
					if (sim.craters.length > 18) sim.craters.shift();
					sim.ghostTrail = [...shot.trail, surface];
					spawnBurst(surface, "#fb923c", 18, 130, 0.55);
					playImpactSound(s.soundOn);
					sim.shake = 5;
					sim.shots.splice(idx, 1);
					continue;
				}

				// Escape check
				if (rPlanet >= DESPAWN_RADIUS && isMovingAway(shot.pos, shot.vel)) {
					if (orbitalEnergy(shot.pos, shot.vel) > 0) {
						shot.escaped = true;
						if (
							s.mode === "missions" &&
							!s.clearedResult &&
							s.mission.requireEscape &&
							shot.hitRings.size === s.activeRings.length &&
							shot.hitTargets.size === s.activeTargets.length
						) {
							const used = Math.max(1, s.shotsFired);
							const stars: 1 | 2 | 3 =
								used <= s.mission.parShots
									? 3
									: used <= s.mission.parShots + 2
										? 2
										: 1;
							playVictorySound(s.soundOn);
							const result: MissionResult = {
								missionId: s.mission.id,
								shotsUsed: used,
								stars,
							};
							stateRef.current.clearedResult = result;
							setClearedResult(result);
							setCompletedIds((prev) => ({
								...prev,
								[s.mission.id]: Math.max(prev[s.mission.id] ?? 0, stars),
							}));
						}
					}
					sim.ghostTrail = [...shot.trail];
					sim.shots.splice(idx, 1);
				}
			}
		};

		const render = (now: number) => {
			const dt = Math.min((now - lastFrameTime) / 1000, 1 / 24);
			lastFrameTime = now;

			const s = stateRef.current;
			const sim = simRef.current;
			sim.time += dt;
			sim.recoil = Math.max(0, sim.recoil - dt * 5.2);
			sim.muzzleFlash = Math.max(0, sim.muzzleFlash - dt * 6.5);
			sim.shake = Math.max(0, sim.shake - dt * 22);

			// Update particles
			for (let i = sim.particles.length - 1; i >= 0; i -= 1) {
				const p = sim.particles[i];
				p.pos.x += p.vel.x * dt;
				p.pos.y += p.vel.y * dt;
				p.vel.x *= 0.96;
				p.vel.y *= 0.96;
				p.life -= dt;
				if (p.life <= 0) sim.particles.splice(i, 1);
			}

			// Step orbital simulation
			if (!s.paused && sim.shots.length > 0 && !s.clearedResult) {
				sim.accumulator += dt * s.timeScale * 2.1;
				while (sim.accumulator >= FIXED_DT) {
					stepPhysics();
					sim.accumulator -= FIXED_DT;
					if (sim.shots.length === 0 || stateRef.current.clearedResult) {
						sim.accumulator = 0;
						break;
					}
				}
			} else {
				sim.accumulator = 0;
			}

			// Throttled HUD sync
			if (now - lastHudSync > 90) {
				lastHudSync = now;
				const tracked = sim.shots[sim.shots.length - 1];
				setHudStats({
					activeShots: sim.shots.length,
					bestOrbits: tracked?.orbits ?? 0,
					ringsHit: tracked?.hitRings.size ?? 0,
					targetsHit: tracked?.hitTargets.size ?? 0,
				});
			}

			// --- DRAW FRAME ---
			const vp = sim.viewport;
			const shakeX = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake : 0;
			const shakeY = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake : 0;

			// Cosmic backdrop
			const bg = ctx.createRadialGradient(
				vp.width * 0.32,
				vp.height * 0.24,
				10,
				vp.width * 0.5,
				vp.height * 0.5,
				Math.max(vp.width, vp.height) * 0.85,
			);
			bg.addColorStop(0, "#131c31");
			bg.addColorStop(0.45, "#0b111e");
			bg.addColorStop(1, "#060910");
			ctx.fillStyle = bg;
			ctx.fillRect(0, 0, vp.width, vp.height);

			// Subtle indigo nebula glow matching DevBlog theme
			const neb = ctx.createRadialGradient(
				vp.width * 0.78,
				vp.height * 0.22,
				0,
				vp.width * 0.78,
				vp.height * 0.22,
				vp.width * 0.38,
			);
			neb.addColorStop(0, "rgba(103, 79, 248, 0.12)");
			neb.addColorStop(1, "rgba(103, 79, 248, 0)");
			ctx.fillStyle = neb;
			ctx.fillRect(0, 0, vp.width, vp.height);

			// Twinkling starfield
			for (const star of sim.stars) {
				const tw = 0.55 + 0.45 * Math.sin(sim.time * star.speed + star.phase);
				ctx.globalAlpha = star.a * tw;
				ctx.fillStyle = star.tint;
				ctx.beginPath();
				ctx.arc(star.u * vp.width, star.v * vp.height, star.r, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;

			ctx.save();
			ctx.translate(shakeX, shakeY);

			const pCenter = worldToScreen(vp, PLANET_CENTER);
			const pRad = PLANET_RADIUS * vp.scale;

			// Faint orbital reference rings
			ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
			ctx.lineWidth = 1;
			for (const mult of [1.22, 1.65, 2.2]) {
				ctx.beginPath();
				ctx.arc(pCenter.x, pCenter.y, pRad * mult, 0, TAU);
				ctx.stroke();
			}

			// Previous shot ghost trail
			if (sim.ghostTrail.length >= 2) {
				ctx.save();
				ctx.strokeStyle = "rgba(237, 231, 218, 0.16)";
				ctx.lineWidth = Math.max(1.2, 1.5 * vp.scale);
				ctx.setLineDash([4, 6]);
				ctx.beginPath();
				const g0 = worldToScreen(vp, sim.ghostTrail[0]);
				ctx.moveTo(g0.x, g0.y);
				for (let i = 1; i < sim.ghostTrail.length; i += 1) {
					const gp = worldToScreen(vp, sim.ghostTrail[i]);
					ctx.lineTo(gp.x, gp.y);
				}
				ctx.stroke();
				ctx.restore();
			}

			// Live trajectory prediction arc
			if (s.prediction.points.length >= 2) {
				const predColor =
					s.prediction.kind === "orbit"
						? "56, 189, 248"
						: s.prediction.kind === "escape"
							? "251, 191, 36"
							: "251, 113, 133";
				const dimFactor = sim.shots.length > 0 ? 0.32 : 0.85;
				const pts = s.prediction.points;

				for (let i = 1; i < pts.length; i += 1) {
					const t = 1 - i / pts.length;
					const alpha = (0.12 + 0.65 * t * t) * dimFactor;
					const a = worldToScreen(vp, pts[i - 1]);
					const b = worldToScreen(vp, pts[i]);
					ctx.strokeStyle = `rgba(${predColor}, ${alpha.toFixed(3)})`;
					ctx.lineWidth = Math.max(1.4, (2.2 - (1 - t) * 0.9) * vp.scale);
					ctx.beginPath();
					ctx.moveTo(a.x, a.y);
					ctx.lineTo(b.x, b.y);
					ctx.stroke();
				}

				// Impact crosshatch marker on predicted impact
				if (s.prediction.impactPoint && sim.shots.length === 0) {
					const imp = worldToScreen(vp, s.prediction.impactPoint);
					const sz = 6 * vp.scale;
					ctx.strokeStyle = "rgba(251, 113, 133, 0.85)";
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(imp.x - sz, imp.y - sz);
					ctx.lineTo(imp.x + sz, imp.y + sz);
					ctx.moveTo(imp.x + sz, imp.y - sz);
					ctx.lineTo(imp.x - sz, imp.y + sz);
					ctx.stroke();
				}
			}

			// Draw Moons (gravity well + shaded lunar body)
			for (const body of s.activeBodies) {
				if (body.id === "planet") continue;
				const mc = worldToScreen(vp, body.pos);
				const mr = body.radius * vp.scale;

				// Gravity sphere of influence indicator
				const wellR = mr * 3.4;
				const wellGrad = ctx.createRadialGradient(mc.x, mc.y, mr, mc.x, mc.y, wellR);
				wellGrad.addColorStop(0, "rgba(167, 139, 250, 0.14)");
				wellGrad.addColorStop(1, "rgba(167, 139, 250, 0)");
				ctx.fillStyle = wellGrad;
				ctx.beginPath();
				ctx.arc(mc.x, mc.y, wellR, 0, TAU);
				ctx.fill();

				ctx.save();
				ctx.strokeStyle = "rgba(167, 139, 250, 0.25)";
				ctx.setLineDash([5, 6]);
				ctx.lineWidth = 1.2;
				ctx.beginPath();
				ctx.arc(mc.x, mc.y, mr * 2.5, 0, TAU);
				ctx.stroke();
				ctx.restore();

				// Moon body
				const mGrad = ctx.createRadialGradient(
					mc.x - mr * 0.35,
					mc.y - mr * 0.35,
					mr * 0.12,
					mc.x,
					mc.y,
					mr,
				);
				mGrad.addColorStop(0, "#e2e8f0");
				mGrad.addColorStop(0.55, "#94a3b8");
				mGrad.addColorStop(1, "#334155");
				ctx.fillStyle = mGrad;
				ctx.beginPath();
				ctx.arc(mc.x, mc.y, mr, 0, TAU);
				ctx.fill();

				// Subtle lunar craters
				ctx.fillStyle = "rgba(30, 41, 59, 0.28)";
				ctx.beginPath();
				ctx.arc(mc.x - mr * 0.22, mc.y - mr * 0.12, mr * 0.2, 0, TAU);
				ctx.arc(mc.x + mr * 0.26, mc.y + mr * 0.18, mr * 0.16, 0, TAU);
				ctx.arc(mc.x - mr * 0.05, mc.y + mr * 0.32, mr * 0.11, 0, TAU);
				ctx.fill();
			}

			// Draw Asteroid Hazards
			for (let i = 0; i < s.activeHazards.length; i += 1) {
				const rock = s.activeHazards[i];
				const rc = worldToScreen(vp, rock.pos);
				const rr = rock.radius * vp.scale;
				const poly = makeRockPolygon(i + 1, rr);

				ctx.save();
				ctx.translate(rc.x, rc.y);
				ctx.rotate(sim.time * (i % 2 === 0 ? 0.18 : -0.14));
				ctx.fillStyle = "#3f3f46";
				ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
				ctx.lineWidth = 1.6;
				ctx.beginPath();
				ctx.moveTo(poly[0].x, poly[0].y);
				for (let k = 1; k < poly.length; k += 1) {
					ctx.lineTo(poly[k].x, poly[k].y);
				}
				ctx.closePath();
				ctx.fill();
				ctx.stroke();
				ctx.restore();
			}

			// Draw Planet Atmosphere Glow
			const atmoOuter = pRad + (s.atmosphereEnabled ? ATMOSPHERE_HEIGHT : 22) * vp.scale;
			const atmoGrad = ctx.createRadialGradient(pCenter.x, pCenter.y, pRad * 0.92, pCenter.x, pCenter.y, atmoOuter);
			atmoGrad.addColorStop(0, s.atmosphereEnabled ? "rgba(56, 189, 248, 0.36)" : "rgba(56, 189, 248, 0.2)");
			atmoGrad.addColorStop(0.55, s.atmosphereEnabled ? "rgba(56, 189, 248, 0.14)" : "rgba(56, 189, 248, 0.06)");
			atmoGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
			ctx.fillStyle = atmoGrad;
			ctx.beginPath();
			ctx.arc(pCenter.x, pCenter.y, atmoOuter, 0, TAU);
			ctx.fill();

			if (s.atmosphereEnabled) {
				ctx.save();
				ctx.strokeStyle = "rgba(125, 211, 252, 0.28)";
				ctx.setLineDash([6, 6]);
				ctx.lineWidth = 1.2;
				ctx.beginPath();
				ctx.arc(pCenter.x, pCenter.y, pRad + ATMOSPHERE_HEIGHT * vp.scale, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Draw Shaded Planet Sphere
			ctx.save();
			ctx.beginPath();
			ctx.arc(pCenter.x, pCenter.y, pRad, 0, TAU);
			ctx.clip();

			const ocean = ctx.createRadialGradient(
				pCenter.x - pRad * 0.36,
				pCenter.y - pRad * 0.38,
				pRad * 0.12,
				pCenter.x,
				pCenter.y,
				pRad * 1.05,
			);
			ocean.addColorStop(0, "#2b82b8");
			ocean.addColorStop(0.55, "#164972");
			ocean.addColorStop(1, "#0b223a");
			ctx.fillStyle = ocean;
			ctx.fillRect(pCenter.x - pRad, pCenter.y - pRad, pRad * 2, pRad * 2);

			// Stylized landmasses
			ctx.fillStyle = "rgba(67, 146, 98, 0.72)";
			ctx.beginPath();
			ctx.ellipse(pCenter.x - pRad * 0.38, pCenter.y + pRad * 0.05, pRad * 0.42, pRad * 0.22, -0.3, 0, TAU);
			ctx.ellipse(pCenter.x + pRad * 0.34, pCenter.y - pRad * 0.16, pRad * 0.34, pRad * 0.18, 0.25, 0, TAU);
			ctx.ellipse(pCenter.x + pRad * 0.12, pCenter.y + pRad * 0.56, pRad * 0.38, pRad * 0.16, 0.1, 0, TAU);
			ctx.fill();

			// Cloud wisps
			ctx.fillStyle = "rgba(224, 242, 254, 0.15)";
			ctx.beginPath();
			ctx.ellipse(pCenter.x - pRad * 0.12, pCenter.y - pRad * 0.42, pRad * 0.34, pRad * 0.06, -0.15, 0, TAU);
			ctx.ellipse(pCenter.x + pRad * 0.22, pCenter.y + pRad * 0.24, pRad * 0.32, pRad * 0.055, 0.2, 0, TAU);
			ctx.fill();

			// Day/night terminator shadow
			const shade = ctx.createRadialGradient(
				pCenter.x - pRad * 0.42,
				pCenter.y - pRad * 0.42,
				pRad * 0.4,
				pCenter.x + pRad * 0.15,
				pCenter.y + pRad * 0.2,
				pRad * 1.15,
			);
			shade.addColorStop(0, "rgba(0,0,0,0)");
			shade.addColorStop(0.65, "rgba(6, 12, 24, 0.22)");
			shade.addColorStop(1, "rgba(4, 8, 18, 0.72)");
			ctx.fillStyle = shade;
			ctx.fillRect(pCenter.x - pRad, pCenter.y - pRad, pRad * 2, pRad * 2);

			ctx.restore();

			// Crisp planetary rim
			ctx.strokeStyle = "rgba(186, 230, 253, 0.32)";
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.arc(pCenter.x, pCenter.y, pRad, 0, TAU);
			ctx.stroke();

			// Craters from previous impacts
			for (const c of sim.craters) {
				const cp = worldToScreen(vp, c.pos);
				ctx.fillStyle = "rgba(251, 146, 60, 0.42)";
				ctx.beginPath();
				ctx.arc(cp.x, cp.y, c.size * vp.scale * 0.7, 0, TAU);
				ctx.fill();
			}

			// Draw Mission Orbital Rings (Gates)
			const currentTracked = sim.shots[sim.shots.length - 1];
			for (const ring of s.activeRings) {
				const rc = worldToScreen(vp, ring.pos);
				const rr = ring.radius * vp.scale;
				const collected = Boolean(currentTracked?.hitRings.has(ring.id));
				const pulse = 1 + 0.07 * Math.sin(sim.time * 4.2);

				ctx.save();
				ctx.translate(rc.x, rc.y);
				ctx.strokeStyle = collected
					? "rgba(52, 211, 153, 0.9)"
					: "rgba(251, 191, 36, 0.9)";
				ctx.lineWidth = Math.max(2, 2.5 * vp.scale);
				ctx.beginPath();
				ctx.arc(0, 0, rr * (collected ? 1.05 : pulse), 0, TAU);
				ctx.stroke();

				ctx.strokeStyle = collected
					? "rgba(52, 211, 153, 0.32)"
					: "rgba(251, 191, 36, 0.25)";
				ctx.setLineDash([4, 4]);
				ctx.rotate(sim.time * 0.9);
				ctx.beginPath();
				ctx.arc(0, 0, rr * 0.68, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Draw Mission Targets (Beacons)
			for (const target of s.activeTargets) {
				const tc = worldToScreen(vp, target.pos);
				const tr = target.radius * vp.scale;
				const hit = Boolean(currentTracked?.hitTargets.has(target.id));
				const pulse = 0.85 + 0.25 * Math.sin(sim.time * 5);

				ctx.save();
				ctx.translate(tc.x, tc.y);
				const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, tr * 1.9);
				glow.addColorStop(0, hit ? "rgba(52, 211, 153, 0.55)" : "rgba(251, 113, 133, 0.55)");
				glow.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(0, 0, tr * 1.9, 0, TAU);
				ctx.fill();

				ctx.fillStyle = hit ? "#34d399" : "#fb7185";
				ctx.beginPath();
				ctx.arc(0, 0, tr * 0.48, 0, TAU);
				ctx.fill();

				ctx.strokeStyle = hit ? "#6ee7b7" : "#fda4af";
				ctx.lineWidth = 2;
				ctx.rotate(sim.time * 1.2);
				ctx.setLineDash([tr * 0.7, tr * 0.5]);
				ctx.beginPath();
				ctx.arc(0, 0, tr * pulse, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Draw Summit Mountain + Articulated Newton's Cannon
			const pivot = worldToScreen(vp, CANNON_PIVOT);
			const peakBaseY = pCenter.y - pRad + 12 * vp.scale;
			ctx.fillStyle = "#3b2f2f";
			ctx.beginPath();
			ctx.moveTo(pivot.x - 36 * vp.scale, peakBaseY);
			ctx.lineTo(pivot.x - 12 * vp.scale, pivot.y + 8 * vp.scale);
			ctx.lineTo(pivot.x + 12 * vp.scale, pivot.y + 8 * vp.scale);
			ctx.lineTo(pivot.x + 36 * vp.scale, peakBaseY);
			ctx.closePath();
			ctx.fill();

			ctx.fillStyle = "#524344";
			ctx.beginPath();
			ctx.moveTo(pivot.x - 36 * vp.scale, peakBaseY);
			ctx.lineTo(pivot.x - 12 * vp.scale, pivot.y + 8 * vp.scale);
			ctx.lineTo(pivot.x, pivot.y + 10 * vp.scale);
			ctx.lineTo(pivot.x - 6 * vp.scale, peakBaseY);
			ctx.closePath();
			ctx.fill();

			// Barrel (with recoil!)
			const aimRad = aimRadFromDeg(s.aimDeg);
			const recoilOffset = sim.recoil * 7 * vp.scale;
			const bLen = BARREL_LENGTH * vp.scale;
			ctx.save();
			ctx.translate(pivot.x, pivot.y);
			ctx.rotate(aimRad);
			ctx.translate(-recoilOffset, 0);

			// Tapered steel barrel
			const barrelGrad = ctx.createLinearGradient(0, -8 * vp.scale, 0, 8 * vp.scale);
			barrelGrad.addColorStop(0, "#cbd5e1");
			barrelGrad.addColorStop(0.45, "#64748b");
			barrelGrad.addColorStop(1, "#334155");
			ctx.fillStyle = barrelGrad;
			ctx.beginPath();
			ctx.moveTo(-10 * vp.scale, -7.5 * vp.scale);
			ctx.lineTo(bLen, -5 * vp.scale);
			ctx.lineTo(bLen, 5 * vp.scale);
			ctx.lineTo(-10 * vp.scale, 7.5 * vp.scale);
			ctx.closePath();
			ctx.fill();

			// Brass rings
			ctx.fillStyle = "#d97706";
			ctx.fillRect(-5 * vp.scale, -7.8 * vp.scale, 4 * vp.scale, 15.6 * vp.scale);
			ctx.fillRect(bLen - 6 * vp.scale, -5.6 * vp.scale, 3.5 * vp.scale, 11.2 * vp.scale);

			// Breech knob
			ctx.fillStyle = "#475569";
			ctx.beginPath();
			ctx.arc(-11 * vp.scale, 0, 6.5 * vp.scale, 0, TAU);
			ctx.fill();

			// Muzzle flash
			if (sim.muzzleFlash > 0) {
				const fr = (14 + sim.muzzleFlash * 18) * vp.scale;
				const fGrad = ctx.createRadialGradient(bLen + 4 * vp.scale, 0, 1, bLen + 4 * vp.scale, 0, fr);
				fGrad.addColorStop(0, `rgba(255, 251, 235, ${sim.muzzleFlash})`);
				fGrad.addColorStop(0.5, `rgba(251, 146, 60, ${sim.muzzleFlash * 0.7})`);
				fGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
				ctx.fillStyle = fGrad;
				ctx.beginPath();
				ctx.arc(bLen + 4 * vp.scale, 0, fr, 0, TAU);
				ctx.fill();
			}
			ctx.restore();

			// Cannon wheel & mount
			ctx.fillStyle = "#78350f";
			ctx.beginPath();
			ctx.arc(pivot.x, pivot.y + 8 * vp.scale, 8 * vp.scale, 0, TAU);
			ctx.fill();
			ctx.strokeStyle = "#b45309";
			ctx.lineWidth = 2 * vp.scale;
			ctx.stroke();
			ctx.fillStyle = "#e2e8f0";
			ctx.beginPath();
			ctx.arc(pivot.x, pivot.y + 8 * vp.scale, 2.5 * vp.scale, 0, TAU);
			ctx.fill();

			// Drag aim indicator vector
			if (sim.dragging) {
				const dir = dirFromAimDeg(s.aimDeg);
				const len = (44 + ((s.speedPct - MIN_SPEED_PCT) / (MAX_SPEED_PCT - MIN_SPEED_PCT)) * 88) * vp.scale;
				const tip = { x: pivot.x + dir.x * len, y: pivot.y + dir.y * len };
				ctx.strokeStyle = "rgba(237, 231, 218, 0.55)";
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(pivot.x, pivot.y);
				ctx.lineTo(tip.x, tip.y);
				ctx.stroke();

				ctx.fillStyle = "#ede7da";
				ctx.beginPath();
				ctx.arc(tip.x, tip.y, 4.5, 0, TAU);
				ctx.fill();
			}

			// Active shots & tapered plasma trails
			for (const shot of sim.shots) {
				if (shot.trail.length >= 2) {
					for (let i = 1; i < shot.trail.length; i += 1) {
						const frac = i / shot.trail.length;
						const a = worldToScreen(vp, shot.trail[i - 1]);
						const b = worldToScreen(vp, shot.trail[i]);
						ctx.strokeStyle = shot.color;
						ctx.globalAlpha = frac * 0.78;
						ctx.lineWidth = Math.max(1.2, (0.8 + frac * 2.4) * vp.scale);
						ctx.beginPath();
						ctx.moveTo(a.x, a.y);
						ctx.lineTo(b.x, b.y);
						ctx.stroke();
					}
					ctx.globalAlpha = 1;
				}

				const sp = worldToScreen(vp, shot.pos);
				const glowR = (shot.inAtmo ? 16 : 12) * vp.scale;
				const glow = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, glowR);
				glow.addColorStop(0, shot.inAtmo ? "rgba(251, 146, 60, 0.9)" : "rgba(254, 243, 199, 0.75)");
				glow.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(sp.x, sp.y, glowR, 0, TAU);
				ctx.fill();

				ctx.fillStyle = "#fffbeb";
				ctx.beginPath();
				ctx.arc(sp.x, sp.y, Math.max(3, 4.2 * vp.scale), 0, TAU);
				ctx.fill();
			}

			// Particles
			for (const p of sim.particles) {
				const pp = worldToScreen(vp, p.pos);
				ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
				ctx.fillStyle = p.color;
				ctx.beginPath();
				ctx.arc(pp.x, pp.y, p.size * vp.scale, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;

			ctx.restore();

			rafId = requestAnimationFrame(render);
		};

		rafId = requestAnimationFrame(render);
		return () => {
			cancelAnimationFrame(rafId);
			ro.disconnect();
		};
	}, [spawnBurst]);

	// Pointer drag-to-aim & wheel speed adjust on canvas
	const aimFromPointer = (clientX: number, clientY: number, updateSpeed: boolean) => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const worldPt = screenToWorld(
			simRef.current.viewport,
			clientX - rect.left,
			clientY - rect.top,
		);
		const dx = worldPt.x - CANNON_PIVOT.x;
		const dy = worldPt.y - CANNON_PIVOT.y;
		if (Math.hypot(dx, dy) < 12) return;

		const deg = clampAimDeg(aimDegFromRad(Math.atan2(dy, dx)));
		setAimDeg(Math.round(deg));

		if (updateSpeed) {
			const dragDist = Math.hypot(dx, dy);
			const pct = clamp(
				Math.round(MIN_SPEED_PCT + ((dragDist - 35) / 290) * (MAX_SPEED_PCT - MIN_SPEED_PCT)),
				MIN_SPEED_PCT,
				MAX_SPEED_PCT,
			);
			setSpeedPct(pct);
		}
	};

	const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (clearedResult) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		simRef.current.dragging = true;
		simRef.current.dragPointerId = e.pointerId;
		simRef.current.dragMoved = false;
		simRef.current.dragStartScreen = { x: e.clientX, y: e.clientY };
		aimFromPointer(e.clientX, e.clientY, true);
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (!simRef.current.dragging || simRef.current.dragPointerId !== e.pointerId) {
			return;
		}
		const moved = Math.hypot(
			e.clientX - simRef.current.dragStartScreen.x,
			e.clientY - simRef.current.dragStartScreen.y,
		);
		if (moved > 8) simRef.current.dragMoved = true;
		aimFromPointer(e.clientX, e.clientY, true);
	};

	const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (!simRef.current.dragging || simRef.current.dragPointerId !== e.pointerId) {
			return;
		}
		if (e.currentTarget.hasPointerCapture(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
		simRef.current.dragging = false;
		simRef.current.dragPointerId = -1;
	};

	const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
		const delta = Math.sign(e.deltaY);
		if (delta !== 0) {
			setSpeedPct((v) => clamp(v + (delta > 0 ? -2 : 2), MIN_SPEED_PCT, MAX_SPEED_PCT));
		}
	};

	const predPill =
		prediction.kind === "orbit"
			? { label: "Stable Orbit", cls: "border-sky-400/40 bg-sky-500/15 text-sky-200" }
			: prediction.kind === "escape"
				? { label: "Escape", cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" }
				: { label: "Impact", cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" };

	return (
		<div className="relative flex h-full min-h-[540px] w-full select-none flex-col overflow-hidden bg-[#060910] text-zinc-100">
			{/* Top HUD Bar */}
			<div className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#0a0f1c]/95 px-2.5 py-2 sm:px-3">
				<div className="flex flex-wrap items-center gap-2">
					{/* Mode switch */}
					<div className="inline-flex rounded-xl border border-zinc-800/90 bg-lessDarkBg/90 p-0.5">
						{(["missions", "sandbox"] as const).map((m) => (
							<button
								key={m}
								type="button"
								onClick={() => {
									setMode(m);
									resetSimulation(true);
									if (m === "missions") {
										setSpeedPct(mission.defaultSpeedPct);
										setAimDeg(mission.defaultAimDeg);
									} else {
										setSpeedPct(100);
										setAimDeg(0);
									}
								}}
								className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
									mode === m
										? "bg-purpleContrast/25 text-wheat ring-1 ring-inset ring-purpleContrast/50"
										: "text-zinc-400 hover:text-wheat"
								}`}
							>
								{m}
							</button>
						))}
					</div>

					{/* Mission selector & sandbox toggles */}
					{mode === "missions" ? (
						<div className="flex items-center gap-1 rounded-xl border border-zinc-800/90 bg-lessDarkBg/90 px-1.5 py-1">
							<button
								type="button"
								aria-label="Previous mission"
								onClick={() => loadMission(missionIndex - 1)}
								className="rounded-lg p-1 text-zinc-400 transition-colors hover:bg-greyBg hover:text-wheat"
							>
								<FaChevronLeft className="h-3 w-3" />
							</button>
							<span className="px-1 text-xs font-semibold text-wheat">
								{missionIndex + 1}/{MISSIONS.length} · {mission.name}
							</span>
							{completedIds[mission.id] ? (
								<span className="inline-flex items-center gap-0.5 text-[11px] text-amber-300">
									<FaStar className="h-2.5 w-2.5" />
									{completedIds[mission.id]}
								</span>
							) : null}
							<button
								type="button"
								aria-label="Next mission"
								onClick={() => loadMission(missionIndex + 1)}
								className="rounded-lg p-1 text-zinc-400 transition-colors hover:bg-greyBg hover:text-wheat"
							>
								<FaChevronRight className="h-3 w-3" />
							</button>
						</div>
					) : (
						<div className="flex items-center gap-1.5">
							<button
								type="button"
								onClick={() => setSandboxMoon((v) => !v)}
								className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${
									sandboxMoon
										? "border-purpleContrast/50 bg-purpleContrast/20 text-wheat"
										: "border-zinc-800/90 bg-lessDarkBg/90 text-zinc-400 hover:text-wheat"
								}`}
							>
								Moon {sandboxMoon ? "ON" : "OFF"}
							</button>
							<button
								type="button"
								onClick={() => setSandboxAtmo((v) => !v)}
								className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${
									sandboxAtmo
										? "border-sky-400/50 bg-sky-500/20 text-sky-100"
										: "border-zinc-800/90 bg-lessDarkBg/90 text-zinc-400 hover:text-wheat"
								}`}
							>
								Air Drag {sandboxAtmo ? "ON" : "OFF"}
							</button>
						</div>
					)}
				</div>

				{/* Right top utilities */}
				<div className="flex items-center gap-1.5">
					<div className="inline-flex rounded-xl border border-zinc-800/90 bg-lessDarkBg/90 p-0.5">
						{TIME_SCALES.map((scaleOpt) => (
							<button
								key={scaleOpt}
								type="button"
								onClick={() => setTimeScale(scaleOpt)}
								className={`rounded-lg px-2 py-1 text-xs font-semibold tabular-nums transition-colors ${
									timeScale === scaleOpt
										? "bg-wheat text-darkBg"
										: "text-zinc-400 hover:text-wheat"
								}`}
							>
								{scaleOpt}x
							</button>
						))}
					</div>

					<button
						type="button"
						onClick={() => setSoundOn((v) => !v)}
						aria-label={soundOn ? "Mute sound" : "Enable sound"}
						className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800/90 bg-lessDarkBg/90 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
					>
						{soundOn ? (
							<FaVolumeHigh className="h-3.5 w-3.5" />
						) : (
							<FaVolumeXmark className="h-3.5 w-3.5 text-zinc-500" />
						)}
					</button>

					<button
						type="button"
						onClick={() => resetSimulation(true)}
						aria-label="Reset"
						title="Reset (R)"
						className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-800/90 bg-lessDarkBg/90 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
					>
						<FaRotateRight className="h-3.5 w-3.5" />
					</button>
				</div>
			</div>

			{/* Main Orbital Playfield */}
			<div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerUp}
					onPointerCancel={handlePointerUp}
					onWheel={handleWheel}
					className="block h-full w-full cursor-crosshair touch-none"
				/>

				{/* Mission Objective Pill */}
				{mode === "missions" && !clearedResult ? (
					<div className="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center px-3">
						<div className="flex flex-wrap items-center justify-center gap-2 rounded-full border border-zinc-800/80 bg-[#0b111d]/85 px-3 py-1 text-center text-xs text-zinc-300 backdrop-blur-md">
							<FaCrosshairs className="hidden h-3 w-3 shrink-0 text-purpleContrast sm:block" />
							<span>{mission.objective}</span>
							{mission.rings.length > 0 ? (
								<span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-200">
									Gates {hudStats.ringsHit}/{mission.rings.length}
								</span>
							) : null}
							{mission.requireOrbits > 0 ? (
								<span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-200">
									Orbits {hudStats.bestOrbits}/{mission.requireOrbits}
								</span>
							) : null}
						</div>
					</div>
				) : null}

				{/* Mission Cleared Overlay */}
				{clearedResult ? (
					<div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
						<div className="w-full max-w-sm rounded-2xl border border-zinc-700/80 bg-lessDarkBg/95 p-6 text-center shadow-2xl shadow-black/60">
							<div className="flex justify-center gap-2 text-2xl">
								{[1, 2, 3].map((n) => (
									<FaStar
										key={n}
										className={
											n <= clearedResult.stars
												? "text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]"
												: "text-zinc-700"
										}
									/>
								))}
							</div>
							<h3 className="mt-3 font-somerton text-3xl uppercase text-wheat">
								Mission Complete
							</h3>
							<p className="mt-1.5 text-sm text-zinc-400">
								{mission.name} cleared in{" "}
								<span className="font-semibold text-wheat">
									{clearedResult.shotsUsed}{" "}
									{clearedResult.shotsUsed === 1 ? "shot" : "shots"}
								</span>
								.
							</p>
							<div className="mt-5 flex items-center justify-center gap-2.5">
								<button
									type="button"
									onClick={() => resetSimulation(true)}
									className="rounded-xl border border-zinc-700 bg-greyBg px-4 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat"
								>
									Replay
								</button>
								<button
									type="button"
									onClick={() => loadMission(missionIndex + 1)}
									className="inline-flex items-center gap-2 rounded-xl bg-purpleContrast px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-purpleContrast/90"
								>
									<span>
										{missionIndex + 1 < MISSIONS.length
											? "Next Mission"
											: "Play Again"}
									</span>
									<FaArrowRight className="h-3 w-3" />
								</button>
							</div>
						</div>
					</div>
				) : null}
			</div>

			{/* Bottom Control Dock */}
			<div className="z-10 shrink-0 border-t border-zinc-800/80 bg-[#0a0f1c]/95 px-3 py-2.5">
				<div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2.5 sm:gap-3">
					{/* Live trajectory badge */}
					<div className="flex items-center gap-2">
						<span
							className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${predPill.cls}`}
						>
							{predPill.label}
						</span>
						{mode === "sandbox" ? (
							<div className="hidden items-center gap-1 sm:flex">
								{[
									{ label: "Sub", pct: 72, ang: 0 },
									{ label: "Orbit", pct: 100, ang: 0 },
									{ label: "Ellipse", pct: 118, ang: 0 },
									{ label: "Escape", pct: 145, ang: 8 },
								].map((preset) => (
									<button
										key={preset.label}
										type="button"
										onClick={() => {
											setSpeedPct(preset.pct);
											setAimDeg(preset.ang);
										}}
										className="rounded-lg border border-zinc-800 bg-darkBg/80 px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
									>
										{preset.label}
									</button>
								))}
							</div>
						) : (
							<span className="hidden text-xs text-zinc-500 md:inline">
								Drag canvas to aim
							</span>
						)}
					</div>

					{/* Sliders */}
					<div className="flex min-w-[200px] flex-1 flex-wrap items-center justify-center gap-3 sm:gap-4">
						<label className="flex min-w-[110px] flex-1 flex-col gap-1">
							<div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
								<span>Speed</span>
								<span className="tabular-nums text-wheat">{speedPct}%</span>
							</div>
							<input
								type="range"
								min={MIN_SPEED_PCT}
								max={MAX_SPEED_PCT}
								step={1}
								value={speedPct}
								onChange={(e) => setSpeedPct(Number(e.target.value))}
								className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-purpleContrast"
							/>
						</label>

						<label className="flex min-w-[100px] flex-1 flex-col gap-1">
							<div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
								<span>Angle</span>
								<span className="tabular-nums text-wheat">
									{formatAimLabel(aimDeg)}
								</span>
							</div>
							<input
								type="range"
								min={-18}
								max={198}
								step={1}
								value={aimDeg}
								onChange={(e) => setAimDeg(Number(e.target.value))}
								className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-amber-400"
							/>
						</label>
					</div>

					{/* Fire & Pause */}
					<div className="flex items-center gap-2">
						{hudStats.activeShots > 0 ? (
							<button
								type="button"
								onClick={() => setPaused((p) => !p)}
								aria-label={paused ? "Resume" : "Pause"}
								className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 bg-greyBg text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat"
							>
								{paused ? (
									<FaPlay className="ml-0.5 h-3.5 w-3.5" />
								) : (
									<FaPause className="h-3.5 w-3.5" />
								)}
							</button>
						) : null}

						<button
							type="button"
							onClick={fireCannon}
							className="inline-flex h-9 items-center gap-2 rounded-xl bg-purpleContrast px-4 text-xs font-bold uppercase tracking-[0.12em] text-white shadow-lg shadow-purpleContrast/30 transition-all hover:bg-purpleContrast/90 active:scale-95"
						>
							<FaFire className="h-3.5 w-3.5" />
							<span>Fire</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
