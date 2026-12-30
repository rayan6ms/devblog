import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	FaEraser,
	FaFire,
	FaMagnifyingGlassMinus,
	FaMagnifyingGlassPlus,
	FaPause,
	FaPlay,
	FaSliders,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playFlybySound,
	playImpactSound,
	playLaunchSound,
	playOrbitSound,
} from "./audio";
import {
	ATMOSPHERE_HEIGHT,
	aimRadFromDeg,
	BARREL_LENGTH,
	CANNON_PIVOT,
	type CameraPreset,
	clamp,
	dirFromAimDeg,
	EARTH_MU,
	EARTH_RADIUS,
	ESCAPE_BOUNDARY,
	FIXED_DT,
	launchSpeedFromPct,
	MAX_AIM_DEG,
	MAX_SPEED_PCT,
	MIN_AIM_DEG,
	MIN_SPEED_PCT,
	MOON_OMEGA,
	MOON_ORBIT_RADIUS,
	MOON_RADIUS,
	MOON_SOI_RADIUS,
	type MoonMode,
	moonAngleAt,
	moonPosAt,
	muzzlePosition,
	normalizeAngle,
	PRESETS,
	type PredictionResult,
	type PresetDef,
	predictTrajectory,
	rk4Step,
	TAU,
	type Vec2,
} from "./physics";

type TimeScale = 1 | 2 | 4 | 8;

type ActiveProbe = {
	id: number;
	pos: Vec2;
	vel: Vec2;
	trail: Vec2[];
	color: string;
	lastAngle: number;
	sweptAngle: number;
	orbits: number;
	visitedMoon: boolean;
	inAtmo: boolean;
	escaped: boolean;
	age: number;
};

type Spark = {
	pos: Vec2;
	vel: Vec2;
	life: number;
	maxLife: number;
	size: number;
	color: string;
};

type Star = {
	u: number;
	v: number;
	r: number;
	a: number;
	phase: number;
	speed: number;
	tint: string;
};

type CameraState = {
	x: number;
	y: number;
	zoom: number;
	targetX: number;
	targetY: number;
	targetZoom: number;
	manual: boolean;
};

const TIME_SCALES: readonly TimeScale[] = [1, 2, 4, 8];
const PROBE_COLORS = [
	"#38bdf8",
	"#fbbf24",
	"#c084fc",
	"#34d399",
	"#fb7185",
	"#f97316",
];
const MAX_PROBES = 12;
const MAX_TRAIL_POINTS = 640;
const MIN_ZOOM = 0.14;
const MAX_ZOOM = 2.4;

function makeStars(): Star[] {
	let seed = 482_711;
	const rnd = () => {
		seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
		return seed / 4_294_967_296;
	};
	const tints = ["#f8fafc", "#bae6fd", "#fef3c7", "#ddd6fe"];
	return Array.from({ length: 180 }, () => ({
		u: rnd(),
		v: rnd(),
		r: 0.6 + rnd() * 1.5,
		a: 0.22 + rnd() * 0.72,
		phase: rnd() * TAU,
		speed: 0.5 + rnd() * 1.6,
		tint: tints[Math.floor(rnd() * tints.length)],
	}));
}

function presetCameraTarget(
	preset: CameraPreset,
	width: number,
	height: number,
	moonMode: MoonMode,
	latestProbe: ActiveProbe | null,
): { x: number; y: number; zoom: number } {
	const minDim = Math.max(180, Math.min(width, height));
	if (preset === "follow" && latestProbe) {
		const distFromEarth = Math.hypot(latestProbe.pos.x, latestProbe.pos.y);
		const desiredZoom = clamp(
			minDim / Math.max(460, distFromEarth * 1.25),
			0.26,
			1.15,
		);
		return {
			x: latestProbe.pos.x,
			y: latestProbe.pos.y,
			zoom: desiredZoom,
		};
	}

	if (preset === "system" && moonMode !== "off") {
		// Frame Earth + full Moon orbit comfortably
		const diameter = (MOON_ORBIT_RADIUS + MOON_SOI_RADIUS * 0.85) * 2;
		return {
			x: 0,
			y: 0,
			zoom: clamp(minDim / diameter, MIN_ZOOM, 0.9),
		};
	}

	// Default "earth" view: crisp framing of Earth + cannon + low/medium orbit space
	return {
		x: 0,
		y: -14,
		zoom: clamp(minDim / 450, 0.52, 1.45),
	};
}

function trajectoryBadge(pred: PredictionResult): {
	label: string;
	tone: string;
	stroke: string;
} {
	switch (pred.kind) {
		case "lunar-flyby":
			return {
				label: pred.crossedBehindMoon ? "Figure-8 / Lunar Return" : "Lunar Flyby",
				tone: "border-violet-400/50 bg-violet-500/20 text-violet-200",
				stroke: "#c084fc",
			};
		case "earth-orbit":
			return {
				label: "Earth Orbit",
				tone: "border-cyan-400/45 bg-cyan-500/18 text-cyan-200",
				stroke: "#38bdf8",
			};
		case "escape":
			return {
				label:
					pred.closestMoonDist < MOON_SOI_RADIUS
						? "Lunar Slingshot Escape"
						: "Escape Trajectory",
				tone: "border-rose-400/50 bg-rose-500/20 text-rose-200",
				stroke: "#fb7185",
			};
		case "impact-moon":
			return {
				label: "Lunar Impact",
				tone: "border-amber-400/50 bg-amber-500/20 text-amber-200",
				stroke: "#f59e0b",
			};
		default:
			return {
				label: "Suborbital",
				tone: "border-amber-400/40 bg-amber-500/15 text-amber-200",
				stroke: "#fbbf24",
			};
	}
}

export default function NewtonCannon() {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const starsRef = useRef<Star[] | null>(null);
	if (!starsRef.current) {
		starsRef.current = makeStars();
	}

	const [speedPct, setSpeedPct] = useState(100);
	const [aimDeg, setAimDeg] = useState(0);
	const [moonMode, setMoonMode] = useState<MoonMode>("orbit");
	const [atmosphere, setAtmosphere] = useState(false);
	const [cameraMode, setCameraMode] = useState<CameraPreset>("earth");
	const [timeScale, setTimeScale] = useState<TimeScale>(2);
	const [paused, setPaused] = useState(false);
	const [soundOn, setSoundOn] = useState(true);
	const [activePreset, setActivePreset] = useState<string | null>("circular");
	const [simMenuOpen, setSimMenuOpen] = useState(false);
	const [toast, setToast] = useState<string | null>(null);
	const [probeCount, setProbeCount] = useState(0);
	// Quantized moon angle (updated gently so live prediction tracks the orbiting Moon smoothly!)
	const [moonPhaseTick, setMoonPhaseTick] = useState(-10 * (Math.PI / 180));

	const viewportRef = useRef({ width: 800, height: 500, dpr: 1 });
	const settingsRef = useRef({
		speedPct,
		aimDeg,
		moonMode,
		atmosphere,
		cameraMode,
		timeScale,
		paused,
		soundOn,
	});
	settingsRef.current = {
		speedPct,
		aimDeg,
		moonMode,
		atmosphere,
		cameraMode,
		timeScale,
		paused,
		soundOn,
	};

	const simRef = useRef({
		simTime: 0,
		moonTheta0: (-10 * Math.PI) / 180,
		probes: [] as ActiveProbe[],
		sparks: [] as Spark[],
		nextId: 1,
		recoil: 0,
		muzzleFlash: 0,
		accumulator: 0,
		lastTickSyncAt: 0,
		animClock: 0,
	});

	const camRef = useRef<CameraState>({
		x: 0,
		y: -14,
		zoom: 1,
		targetX: 0,
		targetY: -14,
		targetZoom: 1,
		manual: false,
	});

	const gestureRef = useRef({
		pointers: new Map<number, Vec2>(),
		mode: "none" as "none" | "pan" | "aim" | "moon" | "pinch",
		primaryId: -1,
		lastScreen: { x: 0, y: 0 },
		pinchStartDist: 0,
		pinchStartZoom: 1,
		pinchWorldMid: { x: 0, y: 0 },
	});

	const toastTimerRef = useRef<number | null>(null);
	const showToast = useCallback((message: string) => {
		setToast(message);
		if (toastTimerRef.current !== null) {
			window.clearTimeout(toastTimerRef.current);
		}
		toastTimerRef.current = window.setTimeout(() => {
			setToast(null);
		}, 2400);
	}, []);

	useEffect(() => {
		return () => {
			if (toastTimerRef.current !== null) {
				window.clearTimeout(toastTimerRef.current);
			}
		};
	}, []);

	const prediction = useMemo<PredictionResult>(
		() =>
			predictTrajectory(
				speedPct,
				aimDeg,
				moonPhaseTick,
				moonMode,
				atmosphere,
			),
		[speedPct, aimDeg, moonPhaseTick, moonMode, atmosphere],
	);
	const predictionRef = useRef(prediction);
	predictionRef.current = prediction;

	const snapCamera = useCallback(
		(nextMode: CameraPreset, overrideMoonMode?: MoonMode) => {
			setCameraMode(nextMode);
			const vp = viewportRef.current;
			const probes = simRef.current.probes;
			const latest = probes.length > 0 ? probes[probes.length - 1] : null;
			const target = presetCameraTarget(
				nextMode,
				vp.width,
				vp.height,
				overrideMoonMode ?? settingsRef.current.moonMode,
				latest,
			);
			camRef.current.targetX = target.x;
			camRef.current.targetY = target.y;
			camRef.current.targetZoom = target.zoom;
			camRef.current.manual = false;
		},
		[],
	);

	const zoomBy = useCallback((factor: number, screenAnchor?: Vec2) => {
		const cam = camRef.current;
		const vp = viewportRef.current;
		const anchor = screenAnchor ?? { x: vp.width / 2, y: vp.height / 2 };
		const worldBefore = {
			x: cam.targetX + (anchor.x - vp.width / 2) / cam.targetZoom,
			y: cam.targetY + (anchor.y - vp.height / 2) / cam.targetZoom,
		};
		const nextZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
		cam.targetZoom = nextZoom;
		cam.targetX = worldBefore.x - (anchor.x - vp.width / 2) / nextZoom;
		cam.targetY = worldBefore.y - (anchor.y - vp.height / 2) / nextZoom;
		cam.manual = true;
	}, []);

	const fireCannon = useCallback(() => {
		const sim = simRef.current;
		const cfg = settingsRef.current;
		const dir = dirFromAimDeg(cfg.aimDeg);
		const speed = launchSpeedFromPct(cfg.speedPct);
		const color = PROBE_COLORS[(sim.nextId - 1) % PROBE_COLORS.length];

		const probe: ActiveProbe = {
			id: sim.nextId,
			pos: { x: CANNON_PIVOT.x, y: CANNON_PIVOT.y },
			vel: { x: dir.x * speed, y: dir.y * speed },
			trail: [{ x: CANNON_PIVOT.x, y: CANNON_PIVOT.y }],
			color,
			lastAngle: Math.atan2(CANNON_PIVOT.y, CANNON_PIVOT.x),
			sweptAngle: 0,
			orbits: 0,
			visitedMoon: false,
			inAtmo: false,
			escaped: false,
			age: 0,
		};
		sim.nextId += 1;

		if (sim.probes.length >= MAX_PROBES) {
			sim.probes.shift();
		}
		sim.probes.push(probe);
		sim.recoil = 1;
		sim.muzzleFlash = 1;
		setProbeCount(sim.probes.length);

		// Muzzle sparks
		const muzzle = muzzlePosition(cfg.aimDeg);
		const baseRad = aimRadFromDeg(cfg.aimDeg);
		for (let i = 0; i < 14; i += 1) {
			const spread = (Math.random() - 0.5) * 0.7;
			const spd = 35 + Math.random() * 85;
			sim.sparks.push({
				pos: { x: muzzle.x, y: muzzle.y },
				vel: {
					x: Math.cos(baseRad + spread) * spd,
					y: Math.sin(baseRad + spread) * spd,
				},
				life: 0.3 + Math.random() * 0.25,
				maxLife: 0.55,
				size: 1.8 + Math.random() * 2.2,
				color: i % 2 === 0 ? "#fde68a" : "#fb923c",
			});
		}

		if (cfg.paused) {
			setPaused(false);
		}
		playLaunchSound(
			cfg.soundOn,
			(cfg.speedPct - MIN_SPEED_PCT) / (MAX_SPEED_PCT - MIN_SPEED_PCT),
		);
	}, []);

	const clearProbes = useCallback(() => {
		simRef.current.probes = [];
		simRef.current.sparks = [];
		setProbeCount(0);
	}, []);

	const applyPreset = useCallback(
		(preset: PresetDef) => {
			setActivePreset(preset.id);
			setSpeedPct(preset.speedPct);
			setAimDeg(preset.aimDeg);
			const nextMoonMode = preset.moonMode ?? settingsRef.current.moonMode;
			if (preset.moonMode !== undefined) {
				setMoonMode(preset.moonMode);
			}
			if (preset.atmosphere !== undefined) {
				setAtmosphere(preset.atmosphere);
			}
			if (preset.moonPhaseDeg !== undefined) {
				const targetRad = (preset.moonPhaseDeg * Math.PI) / 180;
				const sim = simRef.current;
				// Align current Moon angle (at simTime) to targetRad seamlessly
				sim.moonTheta0 =
					nextMoonMode === "orbit"
						? targetRad - MOON_OMEGA * sim.simTime
						: targetRad;
				setMoonPhaseTick(targetRad);
			}
			snapCamera(preset.camera, nextMoonMode);
			showToast(`${preset.label}: ${preset.shortDesc}`);
		},
		[showToast, snapCamera],
	);

	// Keep canvas backing buffer permanently synced to container size & Retina DPR
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		let initialized = false;

		const syncCanvasSize = () => {
			const rect = stage.getBoundingClientRect();
			const cssW = Math.max(1, Math.floor(stage.clientWidth || rect.width));
			const cssH = Math.max(1, Math.floor(stage.clientHeight || rect.height));
			if (cssW < 2 || cssH < 2) return;

			const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
			const bufW = Math.round(cssW * dpr);
			const bufH = Math.round(cssH * dpr);

			if (canvas.width !== bufW || canvas.height !== bufH) {
				canvas.width = bufW;
				canvas.height = bufH;
			}
			canvas.style.width = "100%";
			canvas.style.height = "100%";

			viewportRef.current = { width: cssW, height: cssH, dpr };

			if (!camRef.current.manual) {
				const probes = simRef.current.probes;
				const latest = probes.length > 0 ? probes[probes.length - 1] : null;
				const target = presetCameraTarget(
					settingsRef.current.cameraMode,
					cssW,
					cssH,
					settingsRef.current.moonMode,
					latest,
				);
				camRef.current.targetX = target.x;
				camRef.current.targetY = target.y;
				camRef.current.targetZoom = target.zoom;
				if (!initialized) {
					camRef.current.x = target.x;
					camRef.current.y = target.y;
					camRef.current.zoom = target.zoom;
					initialized = true;
				}
			}
		};

		syncCanvasSize();
		const rafId = window.requestAnimationFrame(syncCanvasSize);
		const t1 = window.setTimeout(syncCanvasSize, 90);
		const t2 = window.setTimeout(syncCanvasSize, 260);

		const observer = new ResizeObserver(syncCanvasSize);
		observer.observe(stage);
		window.addEventListener("resize", syncCanvasSize);
		window.addEventListener("orientationchange", syncCanvasSize);
		window.visualViewport?.addEventListener("resize", syncCanvasSize);

		return () => {
			window.cancelAnimationFrame(rafId);
			window.clearTimeout(t1);
			window.clearTimeout(t2);
			observer.disconnect();
			window.removeEventListener("resize", syncCanvasSize);
			window.removeEventListener("orientationchange", syncCanvasSize);
			window.visualViewport?.removeEventListener("resize", syncCanvasSize);
		};
	}, []);

	// Keyboard shortcuts
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable ||
					target.closest("input, textarea, select"))
			) {
				return;
			}
			if (event.code === "Space") {
				event.preventDefault();
				fireCannon();
			} else if (event.key.toLowerCase() === "p") {
				event.preventDefault();
				setPaused((v) => !v);
			} else if (event.key.toLowerCase() === "c") {
				event.preventDefault();
				clearProbes();
			} else if (event.key === "1") {
				snapCamera("earth");
			} else if (event.key === "2") {
				snapCamera("system");
			} else if (event.key === "3") {
				snapCamera("follow");
			} else if (event.key === "+" || event.key === "=") {
				zoomBy(1.22);
			} else if (event.key === "-") {
				zoomBy(1 / 1.22);
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [clearProbes, fireCannon, snapCamera, zoomBy]);

	// Main simulation + high-DPI canvas render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();

		const screenOf = (world: Vec2, cam: CameraState, vp: { width: number; height: number }): Vec2 => ({
			x: vp.width * 0.5 + (world.x - cam.x) * cam.zoom,
			y: vp.height * 0.5 + (world.y - cam.y) * cam.zoom,
		});

		const spawnImpactSparks = (pos: Vec2, normal: Vec2, color: string) => {
			const sim = simRef.current;
			for (let i = 0; i < 16; i += 1) {
				const spread = (Math.random() - 0.5) * 1.9;
				const baseAngle = Math.atan2(normal.y, normal.x) + spread;
				const spd = 25 + Math.random() * 80;
				sim.sparks.push({
					pos: { x: pos.x, y: pos.y },
					vel: {
						x: Math.cos(baseAngle) * spd,
						y: Math.sin(baseAngle) * spd,
					},
					life: 0.35 + Math.random() * 0.35,
					maxLife: 0.7,
					size: 1.8 + Math.random() * 2.4,
					color: i % 3 === 0 ? "#fef08a" : color,
				});
			}
		};

		const stepPhysics = (dt: number) => {
			const sim = simRef.current;
			const cfg = settingsRef.current;

			sim.simTime += dt;
			const moonPos = moonPosAt(sim.moonTheta0, cfg.moonMode, sim.simTime);

			const survivors: ActiveProbe[] = [];
			let removedAny = false;

			for (const probe of sim.probes) {
				probe.age += dt;
				const next = rk4Step(
					probe.pos,
					probe.vel,
					dt,
					sim.moonTheta0,
					cfg.moonMode,
					sim.simTime - dt,
					cfg.atmosphere,
				);
				probe.pos = next.pos;
				probe.vel = next.vel;

				const rE = Math.hypot(probe.pos.x, probe.pos.y);

				// Earth collision
				if (rE <= EARTH_RADIUS) {
					const nx = probe.pos.x / (rE || 1);
					const ny = probe.pos.y / (rE || 1);
					spawnImpactSparks(
						{ x: nx * EARTH_RADIUS, y: ny * EARTH_RADIUS },
						{ x: nx, y: ny },
						probe.color,
					);
					playImpactSound(cfg.soundOn);
					removedAny = true;
					continue;
				}

				// Moon collision & flyby detection
				if (moonPos) {
					const dx = probe.pos.x - moonPos.x;
					const dy = probe.pos.y - moonPos.y;
					const rM = Math.hypot(dx, dy);
					if (rM <= MOON_RADIUS) {
						const nx = dx / (rM || 1);
						const ny = dy / (rM || 1);
						spawnImpactSparks(
							{
								x: moonPos.x + nx * MOON_RADIUS,
								y: moonPos.y + ny * MOON_RADIUS,
							},
							{ x: nx, y: ny },
							"#e2e8f0",
						);
						playImpactSound(cfg.soundOn);
						removedAny = true;
						continue;
					}
					if (!probe.visitedMoon && rM < MOON_SOI_RADIUS * 0.72) {
						probe.visitedMoon = true;
						playFlybySound(cfg.soundOn);
						showToast("Lunar flyby!");
					}
				}

				// Atmospheric glow & reentry sparks
				probe.inAtmo =
					cfg.atmosphere && rE < EARTH_RADIUS + ATMOSPHERE_HEIGHT;
				if (probe.inAtmo && Math.random() < 0.25) {
					sim.sparks.push({
						pos: { x: probe.pos.x, y: probe.pos.y },
						vel: {
							x: -probe.vel.x * 0.12 + (Math.random() - 0.5) * 18,
							y: -probe.vel.y * 0.12 + (Math.random() - 0.5) * 18,
						},
						life: 0.22,
						maxLife: 0.22,
						size: 1.5,
						color: "#fb923c",
					});
				}

				// Orbit completion counter
				const angle = Math.atan2(probe.pos.y, probe.pos.x);
				probe.sweptAngle += normalizeAngle(angle - probe.lastAngle);
				probe.lastAngle = angle;
				const completedOrbits = Math.floor(Math.abs(probe.sweptAngle) / TAU);
				if (completedOrbits > probe.orbits) {
					probe.orbits = completedOrbits;
					if (completedOrbits === 1) {
						playOrbitSound(cfg.soundOn);
						showToast(
							probe.visitedMoon ? "Earth–Moon return orbit!" : "Orbit achieved!",
						);
					}
				}

				// Escape despawn
				if (rE > ESCAPE_BOUNDARY * 1.45) {
					const speed2 = probe.vel.x ** 2 + probe.vel.y ** 2;
					const energy = 0.5 * speed2 - EARTH_MU / rE;
					if (energy > 0 && probe.pos.x * probe.vel.x + probe.pos.y * probe.vel.y > 0) {
						if (!probe.escaped) {
							probe.escaped = true;
							showToast("Probe escaped Earth's gravity!");
						}
						removedAny = true;
						continue;
					}
				}

				// Trail sampling (distance-based so trails stay smooth at any time warp)
				const prevTrail = probe.trail[probe.trail.length - 1];
				const segDist = prevTrail
					? Math.hypot(probe.pos.x - prevTrail.x, probe.pos.y - prevTrail.y)
					: 999;
				if (segDist >= 4) {
					probe.trail.push({ x: probe.pos.x, y: probe.pos.y });
					if (probe.trail.length > MAX_TRAIL_POINTS) {
						probe.trail.shift();
					}
				}

				survivors.push(probe);
			}

			if (removedAny) {
				sim.probes = survivors;
				setProbeCount(survivors.length);
			}
		};

		const render = (now: number) => {
			const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			const sim = simRef.current;
			const cfg = settingsRef.current;
			const cam = camRef.current;
			const vp = viewportRef.current;

			sim.animClock += rawDt;
			sim.recoil = Math.max(0, sim.recoil - rawDt * 4.5);
			sim.muzzleFlash = Math.max(0, sim.muzzleFlash - rawDt * 8);

			// Update sparks
			for (let i = sim.sparks.length - 1; i >= 0; i -= 1) {
				const s = sim.sparks[i];
				s.pos.x += s.vel.x * rawDt;
				s.pos.y += s.vel.y * rawDt;
				s.life -= rawDt;
				if (s.life <= 0) {
					sim.sparks.splice(i, 1);
				}
			}

			// Fixed-step RK4 physics
			if (!cfg.paused) {
				sim.accumulator = Math.min(
					0.16,
					sim.accumulator + rawDt * cfg.timeScale,
				);
				while (sim.accumulator >= FIXED_DT) {
					stepPhysics(FIXED_DT);
					sim.accumulator -= FIXED_DT;
				}
			}

			// Sync Moon angle to prediction state ~6x/sec when Moon is orbiting
			if (
				cfg.moonMode === "orbit" &&
				!cfg.paused &&
				now - sim.lastTickSyncAt > 160
			) {
				sim.lastTickSyncAt = now;
				const currentMoonAngle = moonAngleAt(
					sim.moonTheta0,
					cfg.moonMode,
					sim.simTime,
				);
				setMoonPhaseTick(currentMoonAngle);
			}

			// Update follow camera target smoothly
			if (cfg.cameraMode === "follow" && !cam.manual && sim.probes.length > 0) {
				const latest = sim.probes[sim.probes.length - 1];
				const target = presetCameraTarget(
					"follow",
					vp.width,
					vp.height,
					cfg.moonMode,
					latest,
				);
				cam.targetX = target.x;
				cam.targetY = target.y;
				cam.targetZoom = target.zoom;
			}

			// Smooth camera interpolation
			const smooth = 1 - Math.exp(-rawDt * 9);
			cam.x += (cam.targetX - cam.x) * smooth;
			cam.y += (cam.targetY - cam.y) * smooth;
			cam.zoom += (cam.targetZoom - cam.zoom) * smooth;

			// --- DRAW ---
			ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

			// Deep cosmos gradient
			const bg = ctx.createRadialGradient(
				vp.width * 0.5,
				vp.height * 0.45,
				10,
				vp.width * 0.5,
				vp.height * 0.5,
				Math.max(vp.width, vp.height) * 0.85,
			);
			bg.addColorStop(0, "#0b1426");
			bg.addColorStop(0.55, "#060b16");
			bg.addColorStop(1, "#03050a");
			ctx.fillStyle = bg;
			ctx.fillRect(0, 0, vp.width, vp.height);

			// Twinkling starfield with subtle parallax
			const stars = starsRef.current ?? [];
			for (const star of stars) {
				const sx =
					(((star.u * vp.width - cam.x * 0.04) % vp.width) + vp.width) %
					vp.width;
				const sy =
					(((star.v * vp.height - cam.y * 0.04) % vp.height) + vp.height) %
					vp.height;
				const twinkle =
					0.55 + 0.45 * Math.sin(sim.animClock * star.speed + star.phase);
				ctx.globalAlpha = star.a * twinkle;
				ctx.fillStyle = star.tint;
				ctx.beginPath();
				ctx.arc(sx, sy, star.r, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;

			const earthCenter = screenOf({ x: 0, y: 0 }, cam, vp);
			const earthScreenR = EARTH_RADIUS * cam.zoom;
			const currentMoonPos = moonPosAt(sim.moonTheta0, cfg.moonMode, sim.simTime);

			// Moon's orbital track around Earth
			if (cfg.moonMode !== "off") {
				const orbitScreenR = MOON_ORBIT_RADIUS * cam.zoom;
				ctx.save();
				ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
				ctx.lineWidth = 1.25;
				ctx.setLineDash([5, 7]);
				ctx.beginPath();
				ctx.arc(earthCenter.x, earthCenter.y, orbitScreenR, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Predicted trajectory
			const pred = predictionRef.current;
			const badge = trajectoryBadge(pred);
			if (pred.points.length > 1) {
				ctx.save();
				ctx.strokeStyle = badge.stroke;
				ctx.globalAlpha = 0.72;
				ctx.lineWidth = 2;
				ctx.setLineDash([6, 6]);
				ctx.lineDashOffset = -sim.animClock * 24;
				ctx.beginPath();
				const first = screenOf(pred.points[0], cam, vp);
				ctx.moveTo(first.x, first.y);
				for (let i = 1; i < pred.points.length; i += 1) {
					const pt = screenOf(pred.points[i], cam, vp);
					ctx.lineTo(pt.x, pt.y);
				}
				ctx.stroke();
				ctx.restore();

				// Impact marker
				if (pred.impactPoint) {
					const imp = screenOf(pred.impactPoint, cam, vp);
					ctx.save();
					ctx.strokeStyle = "#f87171";
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(imp.x - 5, imp.y - 5);
					ctx.lineTo(imp.x + 5, imp.y + 5);
					ctx.moveTo(imp.x + 5, imp.y - 5);
					ctx.lineTo(imp.x - 5, imp.y + 5);
					ctx.stroke();
					ctx.restore();
				}

				// Ghost Moon at closest lunar approach (so player can aim Figure-8 / slingshots by eye!)
				if (
					cfg.moonMode !== "off" &&
					pred.closestMoonPos &&
					pred.closestProbePos &&
					pred.closestMoonDist < MOON_SOI_RADIUS * 1.45
				) {
					const gm = screenOf(pred.closestMoonPos, cam, vp);
					const gp = screenOf(pred.closestProbePos, cam, vp);
					const gmR = Math.max(6, MOON_RADIUS * cam.zoom);

					ctx.save();
					ctx.strokeStyle = "rgba(192, 132, 252, 0.55)";
					ctx.lineWidth = 1.5;
					ctx.setLineDash([3, 4]);
					ctx.beginPath();
					ctx.arc(gm.x, gm.y, gmR, 0, TAU);
					ctx.stroke();

					ctx.beginPath();
					ctx.moveTo(gm.x, gm.y);
					ctx.lineTo(gp.x, gp.y);
					ctx.stroke();

					ctx.setLineDash([]);
					ctx.fillStyle = "#e9d5ff";
					ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
					ctx.textAlign = "center";
					ctx.fillText(
						`Moon +${pred.closestMoonTime.toFixed(0)}s`,
						gm.x,
						gm.y - gmR - 7,
					);
					ctx.restore();
				}
			}

			// Draw Moon + SOI
			if (currentMoonPos) {
				const ms = screenOf(currentMoonPos, cam, vp);
				const mR = Math.max(5, MOON_RADIUS * cam.zoom);
				const soiR = MOON_SOI_RADIUS * cam.zoom;

				// Translucent Sphere of Influence
				ctx.save();
				const soiGrad = ctx.createRadialGradient(
					ms.x,
					ms.y,
					mR,
					ms.x,
					ms.y,
					soiR,
				);
				soiGrad.addColorStop(0, "rgba(167, 139, 250, 0.12)");
				soiGrad.addColorStop(1, "rgba(167, 139, 250, 0)");
				ctx.fillStyle = soiGrad;
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, soiR, 0, TAU);
				ctx.fill();

				ctx.strokeStyle = "rgba(167, 139, 250, 0.24)";
				ctx.lineWidth = 1;
				ctx.setLineDash([4, 6]);
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, soiR, 0, TAU);
				ctx.stroke();
				ctx.restore();

				// Moon body
				ctx.save();
				const moonGrad = ctx.createRadialGradient(
					ms.x - mR * 0.35,
					ms.y - mR * 0.35,
					mR * 0.1,
					ms.x,
					ms.y,
					mR,
				);
				moonGrad.addColorStop(0, "#f1f5f9");
				moonGrad.addColorStop(0.55, "#94a3b8");
				moonGrad.addColorStop(1, "#334155");
				ctx.fillStyle = moonGrad;
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, mR, 0, TAU);
				ctx.fill();

				// Subtle craters
				if (mR >= 8) {
					ctx.fillStyle = "rgba(30, 41, 59, 0.28)";
					const craters = [
						{ x: -0.32, y: -0.18, r: 0.22 },
						{ x: 0.24, y: 0.16, r: 0.16 },
						{ x: -0.05, y: 0.36, r: 0.13 },
						{ x: 0.34, y: -0.28, r: 0.1 },
					];
					for (const c of craters) {
						ctx.beginPath();
						ctx.arc(ms.x + c.x * mR, ms.y + c.y * mR, c.r * mR, 0, TAU);
						ctx.fill();
					}
				}

				ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
				ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
				ctx.textAlign = "center";
				ctx.fillText("MOON", ms.x, ms.y + mR + 13);
				ctx.restore();
			}

			// Atmosphere halo around Earth
			const atmoOuterR = (EARTH_RADIUS + ATMOSPHERE_HEIGHT) * cam.zoom;
			const atmoGrad = ctx.createRadialGradient(
				earthCenter.x,
				earthCenter.y,
				earthScreenR * 0.94,
				earthCenter.x,
				earthCenter.y,
				atmoOuterR * (cfg.atmosphere ? 1.12 : 1.04),
			);
			atmoGrad.addColorStop(
				0,
				cfg.atmosphere
					? "rgba(56, 189, 248, 0.42)"
					: "rgba(56, 189, 248, 0.22)",
			);
			atmoGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
			ctx.fillStyle = atmoGrad;
			ctx.beginPath();
			ctx.arc(
				earthCenter.x,
				earthCenter.y,
				atmoOuterR * (cfg.atmosphere ? 1.12 : 1.04),
				0,
				TAU,
			);
			ctx.fill();

			if (cfg.atmosphere) {
				ctx.save();
				ctx.strokeStyle = "rgba(125, 211, 252, 0.45)";
				ctx.lineWidth = 1.2;
				ctx.setLineDash([4, 5]);
				ctx.beginPath();
				ctx.arc(earthCenter.x, earthCenter.y, atmoOuterR, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Earth body + stylized continents
			ctx.save();
			ctx.beginPath();
			ctx.arc(earthCenter.x, earthCenter.y, earthScreenR, 0, TAU);
			ctx.clip();

			const ocean = ctx.createRadialGradient(
				earthCenter.x - earthScreenR * 0.35,
				earthCenter.y - earthScreenR * 0.35,
				earthScreenR * 0.1,
				earthCenter.x,
				earthCenter.y,
				earthScreenR * 1.1,
			);
			ocean.addColorStop(0, "#1d6fb8");
			ocean.addColorStop(0.55, "#0f3d75");
			ocean.addColorStop(1, "#071a38");
			ctx.fillStyle = ocean;
			ctx.fillRect(
				earthCenter.x - earthScreenR,
				earthCenter.y - earthScreenR,
				earthScreenR * 2,
				earthScreenR * 2,
			);

			// Stylized organic continents + subtle polar caps
			ctx.fillStyle = "rgba(34, 158, 108, 0.54)";
			const lobes = [
				{ x: -0.44, y: -0.26, rx: 0.24, ry: 0.16, rot: -0.4 },
				{ x: -0.28, y: -0.14, rx: 0.2, ry: 0.15, rot: 0.2 },
				{ x: -0.36, y: 0.12, rx: 0.15, ry: 0.22, rot: 0.35 },
				{ x: 0.22, y: -0.22, rx: 0.28, ry: 0.17, rot: 0.18 },
				{ x: 0.38, y: -0.02, rx: 0.22, ry: 0.19, rot: -0.25 },
				{ x: 0.24, y: 0.22, rx: 0.16, ry: 0.24, rot: 0.15 },
				{ x: 0.52, y: 0.32, rx: 0.15, ry: 0.11, rot: -0.35 },
			];
			for (const b of lobes) {
				ctx.beginPath();
				ctx.ellipse(
					earthCenter.x + b.x * earthScreenR,
					earthCenter.y + b.y * earthScreenR,
					b.rx * earthScreenR,
					b.ry * earthScreenR,
					b.rot,
					0,
					TAU,
				);
				ctx.fill();
			}

			// Polar ice caps
			ctx.fillStyle = "rgba(224, 242, 254, 0.42)";
			ctx.beginPath();
			ctx.ellipse(
				earthCenter.x,
				earthCenter.y - earthScreenR * 0.94,
				earthScreenR * 0.42,
				earthScreenR * 0.14,
				0,
				0,
				TAU,
			);
			ctx.ellipse(
				earthCenter.x,
				earthCenter.y + earthScreenR * 0.95,
				earthScreenR * 0.48,
				earthScreenR * 0.14,
				0,
				0,
				TAU,
			);
			ctx.fill();

			// Night-side terminator shading
			const shade = ctx.createRadialGradient(
				earthCenter.x - earthScreenR * 0.45,
				earthCenter.y - earthScreenR * 0.4,
				earthScreenR * 0.2,
				earthCenter.x + earthScreenR * 0.15,
				earthCenter.y + earthScreenR * 0.15,
				earthScreenR * 1.15,
			);
			shade.addColorStop(0, "rgba(255,255,255,0.08)");
			shade.addColorStop(0.6, "rgba(2,6,23,0)");
			shade.addColorStop(1, "rgba(2,6,23,0.62)");
			ctx.fillStyle = shade;
			ctx.fillRect(
				earthCenter.x - earthScreenR,
				earthCenter.y - earthScreenR,
				earthScreenR * 2,
				earthScreenR * 2,
			);
			ctx.restore();

			// Crisp Earth rim
			ctx.strokeStyle = "rgba(125, 211, 252, 0.38)";
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.arc(earthCenter.x, earthCenter.y, earthScreenR, 0, TAU);
			ctx.stroke();

			// Newton's Mountain peak at North Pole
			const peakScreen = screenOf(CANNON_PIVOT, cam, vp);
			const baseLeft = screenOf(
				{ x: -24, y: -EARTH_RADIUS + 4 },
				cam,
				vp,
			);
			const baseRight = screenOf(
				{ x: 24, y: -EARTH_RADIUS + 4 },
				cam,
				vp,
			);
			ctx.fillStyle = "#475569";
			ctx.beginPath();
			ctx.moveTo(baseLeft.x, baseLeft.y);
			ctx.lineTo(peakScreen.x, peakScreen.y + 3 * cam.zoom);
			ctx.lineTo(baseRight.x, baseRight.y);
			ctx.closePath();
			ctx.fill();

			// Cannon barrel & pivot
			const aimRad = aimRadFromDeg(cfg.aimDeg);
			const recoilOffset = sim.recoil * 6 * cam.zoom;
			const barrelLen = Math.max(12, BARREL_LENGTH * cam.zoom);
			ctx.save();
			ctx.translate(peakScreen.x, peakScreen.y);
			ctx.rotate(aimRad);
			ctx.fillStyle = "#cbd5e1";
			ctx.strokeStyle = "#0f172a";
			ctx.lineWidth = 1.5;
			const barrelH = Math.max(5, 9 * cam.zoom);
			ctx.beginPath();
			ctx.roundRect(
				-4 * cam.zoom - recoilOffset,
				-barrelH / 2,
				barrelLen,
				barrelH,
				3,
			);
			ctx.fill();
			ctx.stroke();

			// Brass tip
			ctx.fillStyle = "#f59e0b";
			ctx.fillRect(
				barrelLen - 7 * cam.zoom - recoilOffset,
				-barrelH * 0.55,
				3.5 * cam.zoom,
				barrelH * 1.1,
			);

			if (sim.muzzleFlash > 0.05) {
				ctx.fillStyle = `rgba(253, 224, 71, ${sim.muzzleFlash * 0.9})`;
				ctx.beginPath();
				ctx.arc(
					barrelLen - recoilOffset,
					0,
					(8 + sim.muzzleFlash * 10) * Math.max(0.6, cam.zoom),
					0,
					TAU,
				);
				ctx.fill();
			}
			ctx.restore();

			// Cannon mount wheel
			ctx.fillStyle = "#f59e0b";
			ctx.beginPath();
			ctx.arc(
				peakScreen.x,
				peakScreen.y,
				Math.max(4, 6.5 * cam.zoom),
				0,
				TAU,
			);
			ctx.fill();
			ctx.strokeStyle = "#0f172a";
			ctx.lineWidth = 1.5;
			ctx.stroke();

			// Aim drag handle (shows users they can drag to aim!)
			const handleLen =
				Math.max(38, (46 + ((cfg.speedPct - MIN_SPEED_PCT) / (MAX_SPEED_PCT - MIN_SPEED_PCT)) * 52) * Math.max(0.55, Math.min(1.15, cam.zoom)));
			const handlePos = {
				x: peakScreen.x + Math.cos(aimRad) * handleLen,
				y: peakScreen.y + Math.sin(aimRad) * handleLen,
			};
			ctx.save();
			ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(peakScreen.x, peakScreen.y);
			ctx.lineTo(handlePos.x, handlePos.y);
			ctx.stroke();
			ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
			ctx.strokeStyle = "#fbbf24";
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.arc(handlePos.x, handlePos.y, 7, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.restore();

			// Active probes & trails
			for (const probe of sim.probes) {
				if (probe.trail.length > 1) {
					ctx.save();
					ctx.strokeStyle = probe.color;
					ctx.lineWidth = 2.2;
					ctx.lineCap = "round";
					ctx.lineJoin = "round";
					ctx.globalAlpha = 0.78;
					ctx.beginPath();
					const p0 = screenOf(probe.trail[0], cam, vp);
					ctx.moveTo(p0.x, p0.y);
					for (let i = 1; i < probe.trail.length; i += 1) {
						const pt = screenOf(probe.trail[i], cam, vp);
						ctx.lineTo(pt.x, pt.y);
					}
					ctx.stroke();
					ctx.restore();
				}

				const ps = screenOf(probe.pos, cam, vp);
				ctx.save();
				// Outer glow
				const glow = ctx.createRadialGradient(ps.x, ps.y, 1, ps.x, ps.y, 13);
				glow.addColorStop(0, probe.inAtmo ? "#fb923c" : probe.color);
				glow.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(ps.x, ps.y, 13, 0, TAU);
				ctx.fill();

				ctx.fillStyle = "#ffffff";
				ctx.beginPath();
				ctx.arc(ps.x, ps.y, 3.6, 0, TAU);
				ctx.fill();
				ctx.restore();
			}

			// Sparks
			for (const spark of sim.sparks) {
				const ss = screenOf(spark.pos, cam, vp);
				ctx.globalAlpha = clamp(spark.life / spark.maxLife, 0, 1);
				ctx.fillStyle = spark.color;
				ctx.beginPath();
				ctx.arc(ss.x, ss.y, spark.size, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;

			// Offscreen Moon indicator arrow when Moon is enabled but out of view
			if (currentMoonPos) {
				const ms = screenOf(currentMoonPos, cam, vp);
				const outOfView =
					ms.x < 16 ||
					ms.x > vp.width - 16 ||
					ms.y < 16 ||
					ms.y > vp.height - 16;
				if (outOfView) {
					const angle = Math.atan2(
						ms.y - vp.height * 0.5,
						ms.x - vp.width * 0.5,
					);
					const edgeX = clamp(
						vp.width * 0.5 + Math.cos(angle) * (vp.width * 0.44),
						28,
						vp.width - 28,
					);
					const edgeY = clamp(
						vp.height * 0.5 + Math.sin(angle) * (vp.height * 0.42),
						44,
						vp.height - 28,
					);
					ctx.save();
					ctx.translate(edgeX, edgeY);
					ctx.rotate(angle);
					ctx.fillStyle = "rgba(192, 132, 252, 0.85)";
					ctx.beginPath();
					ctx.moveTo(8, 0);
					ctx.lineTo(-5, -5);
					ctx.lineTo(-5, 5);
					ctx.closePath();
					ctx.fill();
					ctx.restore();
				}
			}

			rafId = window.requestAnimationFrame(render);
		};

		rafId = window.requestAnimationFrame(render);
		return () => window.cancelAnimationFrame(rafId);
	}, [showToast]);

	// Interactive pointer handlers: aim handle, Moon drag, 1-finger pan, 2-finger pinch zoom
	const toScreenLocal = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
		const rect = event.currentTarget.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	const toWorldFromScreen = (screen: Vec2): Vec2 => {
		const cam = camRef.current;
		const vp = viewportRef.current;
		return {
			x: cam.x + (screen.x - vp.width * 0.5) / cam.zoom,
			y: cam.y + (screen.y - vp.height * 0.5) / cam.zoom,
		};
	};

	const toScreenFromWorld = (world: Vec2): Vec2 => {
		const cam = camRef.current;
		const vp = viewportRef.current;
		return {
			x: vp.width * 0.5 + (world.x - cam.x) * cam.zoom,
			y: vp.height * 0.5 + (world.y - cam.y) * cam.zoom,
		};
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const local = toScreenLocal(event);
		const g = gestureRef.current;
		g.pointers.set(event.pointerId, local);

		if (g.pointers.size === 2) {
			const pts = Array.from(g.pointers.values());
			const mid = {
				x: (pts[0].x + pts[1].x) * 0.5,
				y: (pts[0].y + pts[1].y) * 0.5,
			};
			g.mode = "pinch";
			g.pinchStartDist = Math.max(
				10,
				Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
			);
			g.pinchStartZoom = camRef.current.zoom;
			g.pinchWorldMid = toWorldFromScreen(mid);
			camRef.current.manual = true;
			return;
		}

		if (g.pointers.size === 1) {
			g.primaryId = event.pointerId;
			g.lastScreen = local;

			// 1. Check if grabbing the cannon / aim handle
			const cfg = settingsRef.current;
			const cam = camRef.current;
			const peakScreen = toScreenFromWorld(CANNON_PIVOT);
			const aimRad = aimRadFromDeg(cfg.aimDeg);
			const handleLen = Math.max(
				38,
				(46 +
					((cfg.speedPct - MIN_SPEED_PCT) /
						(MAX_SPEED_PCT - MIN_SPEED_PCT)) *
						52) *
					Math.max(0.55, Math.min(1.15, cam.zoom)),
			);
			const handleScreen = {
				x: peakScreen.x + Math.cos(aimRad) * handleLen,
				y: peakScreen.y + Math.sin(aimRad) * handleLen,
			};
			const distToHandle = Math.hypot(
				local.x - handleScreen.x,
				local.y - handleScreen.y,
			);
			const distToCannon = Math.hypot(
				local.x - peakScreen.x,
				local.y - peakScreen.y,
			);

			if (distToHandle <= 28 || distToCannon <= 26) {
				g.mode = "aim";
				setActivePreset(null);
				return;
			}

			// 2. Check if grabbing the Moon to reposition it along its orbit!
			const moonPos = moonPosAt(
				simRef.current.moonTheta0,
				cfg.moonMode,
				simRef.current.simTime,
			);
			if (moonPos) {
				const moonScreen = toScreenFromWorld(moonPos);
				const moonHitR = Math.max(28, MOON_RADIUS * cam.zoom + 14);
				if (
					Math.hypot(local.x - moonScreen.x, local.y - moonScreen.y) <= moonHitR
				) {
					g.mode = "moon";
					setActivePreset(null);
					return;
				}
			}

			// 3. Otherwise pan camera smoothly
			g.mode = "pan";
		}
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const g = gestureRef.current;
		if (!g.pointers.has(event.pointerId)) return;
		const local = toScreenLocal(event);
		g.pointers.set(event.pointerId, local);

		if (g.mode === "pinch" && g.pointers.size >= 2) {
			const pts = Array.from(g.pointers.values());
			const curDist = Math.max(
				10,
				Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
			);
			const mid = {
				x: (pts[0].x + pts[1].x) * 0.5,
				y: (pts[0].y + pts[1].y) * 0.5,
			};
			const nextZoom = clamp(
				g.pinchStartZoom * (curDist / g.pinchStartDist),
				MIN_ZOOM,
				MAX_ZOOM,
			);
			const vp = viewportRef.current;
			camRef.current.targetZoom = nextZoom;
			camRef.current.zoom = nextZoom;
			camRef.current.targetX =
				g.pinchWorldMid.x - (mid.x - vp.width * 0.5) / nextZoom;
			camRef.current.targetY =
				g.pinchWorldMid.y - (mid.y - vp.height * 0.5) / nextZoom;
			camRef.current.x = camRef.current.targetX;
			camRef.current.y = camRef.current.targetY;
			return;
		}

		if (event.pointerId !== g.primaryId) return;

		if (g.mode === "aim") {
			const peakScreen = toScreenFromWorld(CANNON_PIVOT);
			const dx = local.x - peakScreen.x;
			const dy = local.y - peakScreen.y;
			const distPx = Math.hypot(dx, dy);
			if (distPx > 8) {
				const deg = clamp((-Math.atan2(dy, dx) * 180) / Math.PI, MIN_AIM_DEG, MAX_AIM_DEG);
				setAimDeg(Math.round(deg));
				const zoomScale = Math.max(0.55, Math.min(1.15, camRef.current.zoom));
				const normPower = clamp(
					(distPx - 36 * zoomScale) / (76 * zoomScale),
					0,
					1,
				);
				const nextSpeed =
					Math.round(
						(MIN_SPEED_PCT + normPower * (MAX_SPEED_PCT - MIN_SPEED_PCT)) * 2,
					) / 2;
				setSpeedPct(clamp(nextSpeed, MIN_SPEED_PCT, MAX_SPEED_PCT));
			}
			return;
		}

		if (g.mode === "moon") {
			const world = toWorldFromScreen(local);
			const angle = Math.atan2(world.y, world.x);
			const sim = simRef.current;
			sim.moonTheta0 =
				settingsRef.current.moonMode === "orbit"
					? angle - MOON_OMEGA * sim.simTime
					: angle;
			setMoonPhaseTick(angle);
			return;
		}

		if (g.mode === "pan") {
			const dx = local.x - g.lastScreen.x;
			const dy = local.y - g.lastScreen.y;
			g.lastScreen = local;
			camRef.current.manual = true;
			camRef.current.targetX -= dx / camRef.current.zoom;
			camRef.current.targetY -= dy / camRef.current.zoom;
			camRef.current.x = camRef.current.targetX;
			camRef.current.y = camRef.current.targetY;
		}
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const g = gestureRef.current;
		g.pointers.delete(event.pointerId);
		if (g.pointers.size < 2 && g.mode === "pinch") {
			g.mode = "none";
		}
		if (g.pointers.size === 0) {
			g.mode = "none";
			g.primaryId = -1;
		}
	};

	const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
		event.preventDefault();
		const rect = event.currentTarget.getBoundingClientRect();
		const anchor = {
			x: event.clientX - rect.left,
			y: event.clientY - rect.top,
		};
		const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
		zoomBy(factor, anchor);
	};

	const cycleMoonMode = () => {
		setMoonMode((current) =>
			current === "orbit" ? "static" : current === "static" ? "off" : "orbit",
		);
	};

	const cycleTimeScale = () => {
		setTimeScale((current) => {
			const idx = TIME_SCALES.indexOf(current);
			return TIME_SCALES[(idx + 1) % TIME_SCALES.length];
		});
	};

	const badge = trajectoryBadge(prediction);
	const moonDistAlt =
		prediction.closestMoonDist < Infinity
			? Math.max(0, Math.round(prediction.closestMoonDist - MOON_RADIUS))
			: null;

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-[#050811] text-slate-100">
			{/* Top bar: Camera views + Simulation controls */}
			<div className="shrink-0 border-b border-slate-800/80 bg-[#080e1c]/95 px-2.5 py-2 backdrop-blur @[760px]:px-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					{/* Camera presets */}
					<div className="inline-flex overflow-hidden rounded-lg border border-slate-700/70 bg-slate-900/80">
						{(
							[
								["earth", "Earth"],
								["system", "Earth + Moon"],
								["follow", "Follow"],
							] as [CameraPreset, string][]
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								onClick={(event) => {
									event.currentTarget.blur();
									snapCamera(id);
								}}
								className={`min-h-8 px-2.5 py-1 font-mono text-[11px] font-semibold transition pointer-coarse:min-h-9 @[760px]:px-3 ${
									cameraMode === id
										? "bg-sky-400/20 text-sky-200"
										: "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
								}`}
							>
								{label}
							</button>
						))}
					</div>

					{/* Desktop inline sim toggles + playback */}
					<div className="flex items-center gap-1.5">
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								cycleMoonMode();
							}}
							className={`hidden min-h-8 items-center rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition @[760px]:inline-flex ${
								moonMode === "off"
									? "border-slate-700/60 bg-slate-900 text-slate-400"
									: "border-violet-400/45 bg-violet-500/15 text-violet-200"
							}`}
						>
							Moon: {moonMode === "orbit" ? "Orbit" : moonMode === "static" ? "Static" : "Off"}
						</button>
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								setAtmosphere((v) => !v);
							}}
							className={`hidden min-h-8 items-center rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition @[760px]:inline-flex ${
								atmosphere
									? "border-sky-400/50 bg-sky-500/20 text-sky-200"
									: "border-slate-700/60 bg-slate-900 text-slate-400"
							}`}
						>
							Atmo {atmosphere ? "On" : "Off"}
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								cycleTimeScale();
							}}
							aria-label="Cycle time warp"
							className="inline-flex min-h-8 items-center rounded-lg border border-slate-700/70 bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-amber-200 hover:bg-slate-800 pointer-coarse:min-h-9"
						>
							{timeScale}×
						</button>
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								setPaused((v) => !v);
							}}
							aria-label={paused ? "Resume simulation" : "Pause simulation"}
							className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 pointer-coarse:min-h-9 pointer-coarse:min-w-9"
						>
							{paused ? <FaPlay className="h-3 w-3" /> : <FaPause className="h-3 w-3" />}
						</button>
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								clearProbes();
							}}
							disabled={probeCount === 0}
							aria-label="Clear probes"
							title="Clear active probes"
							className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40 pointer-coarse:min-h-9 pointer-coarse:min-w-9"
						>
							<FaEraser className="h-3.5 w-3.5" />
						</button>
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								setSoundOn((v) => !v);
							}}
							aria-label={soundOn ? "Mute sound" : "Enable sound"}
							className="hidden min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 @[560px]:inline-flex"
						>
							{soundOn ? (
								<FaVolumeHigh className="h-3.5 w-3.5" />
							) : (
								<FaVolumeXmark className="h-3.5 w-3.5 text-slate-500" />
							)}
						</button>
						<button
							type="button"
							aria-expanded={simMenuOpen}
							aria-label="Simulation options"
							onClick={(event) => {
								event.currentTarget.blur();
								setSimMenuOpen((v) => !v);
							}}
							className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border px-2 py-1 text-xs pointer-coarse:min-h-9 pointer-coarse:min-w-9 @[760px]:hidden ${
								simMenuOpen
									? "border-purpleContrast/70 bg-purpleContrast/25 text-wheat"
									: "border-slate-700/70 bg-slate-900 text-slate-200"
							}`}
						>
							<FaSliders className="h-3.5 w-3.5" />
						</button>
					</div>
				</div>

				{/* Curated trajectory presets strip */}
				<div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
					{PRESETS.map((preset) => {
						const active = activePreset === preset.id;
						return (
							<button
								key={preset.id}
								type="button"
								onClick={(event) => {
									event.currentTarget.blur();
									applyPreset(preset);
								}}
								className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium transition ${
									active
										? "border-amber-300/70 bg-amber-400/20 text-amber-100"
										: "border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
								}`}
							>
								{preset.label}
							</button>
						);
					})}
				</div>
			</div>

			{/* Mobile Sim Options overlay */}
			{simMenuOpen ? (
				<div className="absolute inset-x-2.5 top-[92px] z-30 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-[#080f1f]/95 p-3 shadow-2xl backdrop-blur-md @[760px]:hidden">
					<button
						type="button"
						onClick={cycleMoonMode}
						className={`min-h-9 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium ${
							moonMode === "off"
								? "border-slate-700 bg-slate-900 text-slate-400"
								: "border-violet-400/50 bg-violet-500/20 text-violet-200"
						}`}
					>
						Moon: {moonMode === "orbit" ? "Orbit" : moonMode === "static" ? "Static" : "Off"}
					</button>
					<button
						type="button"
						onClick={() => setAtmosphere((v) => !v)}
						className={`min-h-9 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium ${
							atmosphere
								? "border-sky-400/50 bg-sky-500/20 text-sky-200"
								: "border-slate-700 bg-slate-900 text-slate-400"
						}`}
					>
						Atmo {atmosphere ? "On" : "Off"}
					</button>
					<button
						type="button"
						onClick={() => setSoundOn((v) => !v)}
						className="min-h-9 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-medium text-slate-200"
					>
						Sound {soundOn ? "On" : "Off"}
					</button>
					<p className="w-full text-[11px] text-slate-400">
						Drag the gold aim ring to aim, drag the Moon to line up transfers, or pinch/scroll to zoom.
					</p>
				</div>
			) : null}

			{/* Main interactive space canvas */}
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					onWheel={handleWheel}
					className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
				/>

				{/* Live orbital telemetry pill */}
				<div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
					<span
						className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold backdrop-blur-sm ${badge.tone}`}
					>
						{badge.label}
					</span>
					<span className="hidden rounded-full border border-slate-700/60 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-slate-300 backdrop-blur-sm @[520px]:inline-block">
						Ap {prediction.apoapsisAlt} • Pe {prediction.periapsisAlt}
					</span>
					{moonDistAlt !== null && prediction.closestMoonDist < MOON_SOI_RADIUS * 1.45 ? (
						<span className="rounded-full border border-violet-400/40 bg-violet-950/75 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-violet-200 backdrop-blur-sm">
							Moon CA {moonDistAlt}
						</span>
					) : null}
				</div>

				{/* Toast notification */}
				{toast ? (
					<div className="pointer-events-none absolute inset-x-14 bottom-3 flex justify-center">
						<div className="max-w-full rounded-xl border border-slate-700/80 bg-slate-950/88 px-3 py-1 text-center font-mono text-[11px] leading-4 text-slate-100 shadow-lg backdrop-blur">
							{toast}
						</div>
					</div>
				) : null}

				{/* 1-thumb zoom controls */}
				<div className="absolute right-2.5 bottom-2.5 flex flex-col gap-1.5">
					<button
						type="button"
						aria-label="Zoom in"
						onClick={() => zoomBy(1.3)}
						className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/80 text-slate-200 backdrop-blur hover:bg-slate-800 pointer-coarse:h-10 pointer-coarse:w-10"
					>
						<FaMagnifyingGlassPlus className="h-3.5 w-3.5" />
					</button>
					<button
						type="button"
						aria-label="Zoom out"
						onClick={() => zoomBy(1 / 1.3)}
						className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/80 text-slate-200 backdrop-blur hover:bg-slate-800 pointer-coarse:h-10 pointer-coarse:w-10"
					>
						<FaMagnifyingGlassMinus className="h-3.5 w-3.5" />
					</button>
				</div>
			</div>

			{/* Bottom launch dock */}
			<div className="shrink-0 border-t border-slate-800/80 bg-[#080e1c]/95 px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur @[760px]:px-4 @[760px]:py-2.5">
				<div className="mx-auto flex max-w-4xl flex-col gap-2 @[640px]:flex-row @[640px]:items-center @[640px]:gap-4">
					<div className="grid flex-1 grid-cols-1 gap-2 @[440px]:grid-cols-2 @[640px]:gap-4">
						{/* Power control with 0.5% fine nudge */}
						<div className="flex items-center gap-2">
							<span className="w-11 shrink-0 font-mono text-[11px] uppercase tracking-wider text-slate-400">
								Power
							</span>
							<button
								type="button"
								aria-label="Decrease power"
								onClick={() => {
									setActivePreset(null);
									setSpeedPct((v) =>
										clamp(Math.round((v - 0.5) * 2) / 2, MIN_SPEED_PCT, MAX_SPEED_PCT),
									);
								}}
								className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 font-mono text-sm text-slate-200 hover:bg-slate-800 pointer-coarse:h-9 pointer-coarse:w-9"
							>
								−
							</button>
							<input
								type="range"
								aria-label="Launch power percentage"
								min={MIN_SPEED_PCT}
								max={MAX_SPEED_PCT}
								step={0.5}
								value={speedPct}
								onChange={(event) => {
									setActivePreset(null);
									setSpeedPct(Number(event.target.value));
								}}
								className="h-2 min-w-0 flex-1 cursor-pointer accent-amber-400"
							/>
							<button
								type="button"
								aria-label="Increase power"
								onClick={() => {
									setActivePreset(null);
									setSpeedPct((v) =>
										clamp(Math.round((v + 0.5) * 2) / 2, MIN_SPEED_PCT, MAX_SPEED_PCT),
									);
								}}
								className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 font-mono text-sm text-slate-200 hover:bg-slate-800 pointer-coarse:h-9 pointer-coarse:w-9"
							>
								+
							</button>
							<span className="w-13 shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-amber-200">
								{speedPct.toFixed(1)}%
							</span>
						</div>

						{/* Angle control */}
						<div className="flex items-center gap-2">
							<span className="w-11 shrink-0 font-mono text-[11px] uppercase tracking-wider text-slate-400">
								Angle
							</span>
							<input
								type="range"
								aria-label="Launch angle degrees"
								min={MIN_AIM_DEG}
								max={MAX_AIM_DEG}
								step={1}
								value={aimDeg}
								onChange={(event) => {
									setActivePreset(null);
									setAimDeg(Number(event.target.value));
								}}
								className="h-2 min-w-0 flex-1 cursor-pointer accent-sky-400"
							/>
							<button
								type="button"
								title="Reset angle to 0°"
								onClick={() => {
									setActivePreset(null);
									setAimDeg(0);
								}}
								className="w-11 shrink-0 rounded-md border border-slate-700/60 bg-slate-900/80 py-1 text-center font-mono text-xs font-semibold tabular-nums text-sky-200 hover:bg-slate-800"
							>
								{aimDeg > 0 ? `+${aimDeg}°` : `${aimDeg}°`}
							</button>
						</div>
					</div>

					{/* Primary FIRE button */}
					<button
						type="button"
						onClick={(event) => {
							event.currentTarget.blur();
							fireCannon();
						}}
						className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2 font-mono text-xs font-bold uppercase tracking-[0.18em] text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 active:scale-[0.98] @[640px]:min-w-[126px]"
					>
						<FaFire className="h-3.5 w-3.5" aria-hidden="true" />
						<span>Fire</span>
						{probeCount > 0 ? (
							<span className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[10px] tabular-nums">
								{probeCount}
							</span>
						) : null}
					</button>
				</div>
			</div>
		</div>
	);
}
