import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	FaBackward,
	FaCheck,
	FaEraser,
	FaFire,
	FaForward,
	FaMagnifyingGlassMinus,
	FaMagnifyingGlassPlus,
	FaMinus,
	FaPause,
	FaPlay,
	FaPlus,
	FaSliders,
	FaStar,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import {
	playDiscoverySound,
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
	CIRCULAR_SPEED,
	type CameraPreset,
	clamp,
	DISCOVERIES,
	type DiscoveryId,
	dirFromAimDeg,
	EARTH_MU,
	EARTH_RADIUS,
	ESCAPE_BOUNDARY,
	FIXED_DT,
	L1_DISTANCE,
	LAUNCH_RADIUS,
	launchSpeedFromPct,
	lunarSpecificEnergy,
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
	moonVelAt,
	muzzlePosition,
	normalizeAngle,
	PRESETS,
	type PredictionResult,
	type PresetDef,
	predictFromState,
	predictTrajectory,
	rk4Step,
	TAU,
	type Vec2,
} from "./physics";
import { type CelestialSprites, getCelestialSprites } from "./planetArt";

type TimeScale = 1 | 2 | 4 | 8;

type TrailPoint = {
	x: number;
	y: number;
	speed: number;
};

type ActiveProbe = {
	id: number;
	pos: Vec2;
	vel: Vec2;
	trail: TrailPoint[];
	color: string;
	launchSpeedPct: number;
	lastAngle: number;
	sweptAngle: number;
	orbits: number;
	maxAlt: number;
	visitedMoon: boolean;
	inMoonSoi: boolean;
	lastMoonAngle: number | null;
	moonSwept: number;
	lunarOrbitAwarded: boolean;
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

type SmokeRing = {
	pos: Vec2;
	vel: Vec2;
	radius: number;
	life: number;
	maxLife: number;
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
	return Array.from({ length: 190 }, () => ({
		u: rnd(),
		v: rnd(),
		r: 0.55 + rnd() * 1.45,
		a: 0.22 + rnd() * 0.72,
		phase: rnd() * TAU,
		speed: 0.5 + rnd() * 1.6,
		tint: tints[Math.floor(rnd() * tints.length)],
	}));
}

function speedToColor(speed: number): string {
	const ratio = speed / CIRCULAR_SPEED;
	if (ratio < 0.65) return "#38bdf8";
	if (ratio < 1.04) return "#34d399";
	if (ratio < 1.32) return "#fbbf24";
	return "#fb7185";
}

function chargeColorForPower(speedPct: number): string {
	if (speedPct < 94) return "#38bdf8";
	if (speedPct < 124) return "#34d399";
	if (speedPct < 141) return "#fbbf24";
	return "#fb7185";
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
			minDim / Math.max(440, distFromEarth * 1.25),
			0.26,
			1.2,
		);
		return {
			x: latestProbe.pos.x,
			y: latestProbe.pos.y,
			zoom: desiredZoom,
		};
	}

	if (preset === "system" && moonMode !== "off") {
		const diameter = (MOON_ORBIT_RADIUS + MOON_SOI_RADIUS * 0.85) * 2;
		return {
			x: 0,
			y: 0,
			zoom: clamp(minDim / diameter, MIN_ZOOM, 0.9),
		};
	}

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
		case "lunar-orbit":
			return {
				label: "Moon Orbit",
				tone: "border-emerald-400/55 bg-emerald-500/20 text-emerald-200",
				stroke: "#34d399",
			};
		case "lunar-flyby":
			return {
				label: pred.crossedBehindMoon ? "Figure-8 Return" : "Lunar Flyby",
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
						? "Slingshot Escape"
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
	const spritesRef = useRef<CelestialSprites | null>(null);
	const starsRef = useRef<Star[] | null>(null);
	if (!starsRef.current) {
		starsRef.current = makeStars();
	}

	const [speedPct, setSpeedPct] = useState(100);
	const [aimDeg, setAimDeg] = useState(0);
	const [moonMode, setMoonMode] = useState<MoonMode>("orbit");
	const [atmosphere, setAtmosphere] = useState(false);
	const [showGravity, setShowGravity] = useState(true);
	const [cameraMode, setCameraMode] = useState<CameraPreset>("earth");
	const [timeScale, setTimeScale] = useState<TimeScale>(2);
	const [paused, setPaused] = useState(false);
	const [soundOn, setSoundOn] = useState(true);
	const [activePreset, setActivePreset] = useState<string | null>("circular");
	const [simMenuOpen, setSimMenuOpen] = useState(false);
	const [discoveriesOpen, setDiscoveriesOpen] = useState(false);

	useRegisterPlaygroundDismiss(simMenuOpen || discoveriesOpen, () => {
		setSimMenuOpen(false);
		setDiscoveriesOpen(false);
	});
	const [toast, setToast] = useState<string | null>(null);
	const [probeCount, setProbeCount] = useState(0);
	const [activeInMoonSoi, setActiveInMoonSoi] = useState(false);
	const [activePredKind, setActivePredKind] = useState<PredictionResult | null>(
		null,
	);
	const [thrustUi, setThrustUi] = useState<-1 | 0 | 1>(0);
	const [unlockedIds, setUnlockedIds] = useState<DiscoveryId[]>([]);
	const [moonPhaseTick, setMoonPhaseTick] = useState(-10 * (Math.PI / 180));

	const viewportRef = useRef({ width: 800, height: 500, dpr: 1 });
	const thrustRef = useRef<-1 | 0 | 1>(0);
	const unlockedRef = useRef<Set<DiscoveryId>>(new Set());

	const settingsRef = useRef({
		speedPct,
		aimDeg,
		moonMode,
		atmosphere,
		showGravity,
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
		showGravity,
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
		smoke: [] as SmokeRing[],
		nextId: 1,
		recoil: 0,
		muzzleFlash: 0,
		accumulator: 0,
		lastTickSyncAt: 0,
		lastProbePredAt: 0,
		activeProbePred: null as PredictionResult | null,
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
		}, 2600);
	}, []);

	const unlockDiscovery = useCallback(
		(id: DiscoveryId) => {
			if (unlockedRef.current.has(id)) return;
			unlockedRef.current.add(id);
			setUnlockedIds(Array.from(unlockedRef.current));
			const meta = DISCOVERIES.find((d) => d.id === id);
			if (meta) {
				playDiscoverySound(settingsRef.current.soundOn);
				showToast(`Discovery unlocked: ${meta.label}!`);
			}
		},
		[showToast],
	);

	useEffect(() => {
		spritesRef.current = getCelestialSprites();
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

	const setThrustDir = useCallback((dir: -1 | 0 | 1) => {
		thrustRef.current = dir;
		setThrustUi(dir);
	}, []);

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
			trail: [{ x: CANNON_PIVOT.x, y: CANNON_PIVOT.y, speed }],
			color,
			launchSpeedPct: cfg.speedPct,
			lastAngle: Math.atan2(CANNON_PIVOT.y, CANNON_PIVOT.x),
			sweptAngle: 0,
			orbits: 0,
			maxAlt: Math.round(Math.hypot(CANNON_PIVOT.x, CANNON_PIVOT.y) - EARTH_RADIUS),
			visitedMoon: false,
			inMoonSoi: false,
			lastMoonAngle: null,
			moonSwept: 0,
			lunarOrbitAwarded: false,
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
		sim.lastProbePredAt = 0;
		setProbeCount(sim.probes.length);

		// Muzzle sparks + cannon smoke puffs
		const muzzle = muzzlePosition(cfg.aimDeg);
		const baseRad = aimRadFromDeg(cfg.aimDeg);
		for (let i = 0; i < 16; i += 1) {
			const spread = (Math.random() - 0.5) * 0.65;
			const spd = 40 + Math.random() * 95;
			sim.sparks.push({
				pos: { x: muzzle.x, y: muzzle.y },
				vel: {
					x: Math.cos(baseRad + spread) * spd,
					y: Math.sin(baseRad + spread) * spd,
				},
				life: 0.28 + Math.random() * 0.28,
				maxLife: 0.56,
				size: 1.6 + Math.random() * 2.2,
				color: i % 2 === 0 ? "#fef08a" : "#fb923c",
			});
		}
		for (let i = 0; i < 3; i += 1) {
			const spread = (Math.random() - 0.5) * 0.3;
			const spd = 16 + i * 11;
			sim.smoke.push({
				pos: { x: muzzle.x, y: muzzle.y },
				vel: {
					x: Math.cos(baseRad + spread) * spd,
					y: Math.sin(baseRad + spread) * spd,
				},
				radius: 3.5 + i * 1.4,
				life: 0.45 + i * 0.14,
				maxLife: 0.65,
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
		simRef.current.smoke = [];
		simRef.current.activeProbePred = null;
		setThrustDir(0);
		setProbeCount(0);
		setActiveInMoonSoi(false);
		setActivePredKind(null);
	}, [setThrustDir]);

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

	// Focus stage on mount so Space fires the cannon instead of triggering the modal close button
	useEffect(() => {
		stageRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard shortcuts (including A/D & Left/Right thrusters)
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement) {
				if (
					target.isContentEditable ||
					target.closest("input, textarea, select")
				) {
					return;
				}
				if (
					(event.code === "Space" || event.code === "Enter") &&
					target.closest("button, a")
				) {
					return;
				}
			}
			const key = event.key.toLowerCase();
			if (event.code === "Space" && !event.repeat) {
				event.preventDefault();
				fireCannon();
			} else if (key === "a" || event.key === "ArrowLeft") {
				if (simRef.current.probes.length > 0) {
					event.preventDefault();
					setThrustDir(-1);
				}
			} else if (key === "d" || event.key === "ArrowRight") {
				if (simRef.current.probes.length > 0) {
					event.preventDefault();
					setThrustDir(1);
				}
			} else if (key === "p") {
				event.preventDefault();
				setPaused((v) => !v);
			} else if (key === "c") {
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

		const onKeyUp = (event: KeyboardEvent) => {
			const key = event.key.toLowerCase();
			if (
				(key === "a" || event.key === "ArrowLeft") &&
				thrustRef.current === -1
			) {
				setThrustDir(0);
			} else if (
				(key === "d" || event.key === "ArrowRight") &&
				thrustRef.current === 1
			) {
				setThrustDir(0);
			}
		};

		const onBlur = () => setThrustDir(0);

		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, [clearProbes, fireCannon, setThrustDir, snapCamera, zoomBy]);

	// Main simulation + high-DPI canvas render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();

		const screenOf = (
			world: Vec2,
			cam: CameraState,
			vp: { width: number; height: number },
		): Vec2 => ({
			x: vp.width * 0.5 + (world.x - cam.x) * cam.zoom,
			y: vp.height * 0.5 + (world.y - cam.y) * cam.zoom,
		});

		const spawnImpactSparks = (pos: Vec2, normal: Vec2, color: string) => {
			const sim = simRef.current;
			for (let i = 0; i < 18; i += 1) {
				const spread = (Math.random() - 0.5) * 1.9;
				const baseAngle = Math.atan2(normal.y, normal.x) + spread;
				const spd = 25 + Math.random() * 85;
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
			const moonVel = moonVelAt(sim.moonTheta0, cfg.moonMode, sim.simTime);

			const survivors: ActiveProbe[] = [];
			let removedAny = false;
			const latestIdx = sim.probes.length - 1;

			for (let idx = 0; idx < sim.probes.length; idx += 1) {
				const probe = sim.probes[idx];
				const isLatest = idx === latestIdx;
				const probeThrust = isLatest ? thrustRef.current : 0;

				probe.age += dt;
				const next = rk4Step(
					probe.pos,
					probe.vel,
					dt,
					sim.moonTheta0,
					cfg.moonMode,
					sim.simTime - dt,
					cfg.atmosphere,
					probeThrust,
				);
				probe.pos = next.pos;
				probe.vel = next.vel;

				const rE = Math.hypot(probe.pos.x, probe.pos.y);
				const curAlt = rE - EARTH_RADIUS;
				if (curAlt > probe.maxAlt) {
					probe.maxAlt = curAlt;
				}

				// Thruster exhaust particles for active burn
				if (probeThrust !== 0 && Math.random() < 0.65) {
					const rvx = probe.inMoonSoi ? probe.vel.x - moonVel.x : probe.vel.x;
					const rvy = probe.inMoonSoi ? probe.vel.y - moonVel.y : probe.vel.y;
					const spd = Math.hypot(rvx, rvy) || 1;
					// Exhaust shoots opposite to thrust direction
					const exDirX = (-rvx / spd) * probeThrust;
					const exDirY = (-rvy / spd) * probeThrust;
					const spread = (Math.random() - 0.5) * 0.45;
					const cosS = Math.cos(spread);
					const sinS = Math.sin(spread);
					const ex = exDirX * cosS - exDirY * sinS;
					const ey = exDirX * sinS + exDirY * cosS;
					const pSpd = 55 + Math.random() * 55;
					sim.sparks.push({
						pos: { x: probe.pos.x, y: probe.pos.y },
						vel: {
							x: probe.vel.x * 0.25 + ex * pSpd,
							y: probe.vel.y * 0.25 + ey * pSpd,
						},
						life: 0.16 + Math.random() * 0.14,
						maxLife: 0.3,
						size: 1.5 + Math.random() * 1.5,
						color: probeThrust > 0 ? "#38bdf8" : "#fb923c",
					});
				}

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

				// Moon collision, SOI, flyby & lunar orbit capture detection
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

					probe.inMoonSoi = rM < MOON_SOI_RADIUS;
					if (probe.inMoonSoi) {
						if (!probe.visitedMoon && rM < MOON_SOI_RADIUS * 0.85) {
							probe.visitedMoon = true;
							playFlybySound(cfg.soundOn);
							unlockDiscovery("lunar-flyby");
							showToast("Lunar flyby — hold Brake to capture into Moon orbit!");
						}

						const mAngle = Math.atan2(dy, dx);
						if (probe.lastMoonAngle !== null) {
							probe.moonSwept += normalizeAngle(mAngle - probe.lastMoonAngle);
						}
						probe.lastMoonAngle = mAngle;

						if (
							!probe.lunarOrbitAwarded &&
							Math.abs(probe.moonSwept) >= TAU * 0.92 &&
							lunarSpecificEnergy(probe.pos, probe.vel, moonPos, moonVel) < -15
						) {
							probe.lunarOrbitAwarded = true;
							unlockDiscovery("moon-orbit");
						}
					} else {
						probe.lastMoonAngle = null;
					}
				} else {
					probe.inMoonSoi = false;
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

				// Earth orbit completion counter
				const angle = Math.atan2(probe.pos.y, probe.pos.x);
				probe.sweptAngle += normalizeAngle(angle - probe.lastAngle);
				probe.lastAngle = angle;
				const completedOrbits = Math.floor(Math.abs(probe.sweptAngle) / TAU);
				if (completedOrbits > probe.orbits) {
					probe.orbits = completedOrbits;
					if (completedOrbits === 1) {
						playOrbitSound(cfg.soundOn);
						unlockDiscovery("earth-orbit");
						if (probe.maxAlt >= 300) {
							unlockDiscovery("high-ellipse");
						}
						if (probe.visitedMoon) {
							unlockDiscovery("figure-8");
						} else if (unlockedRef.current.has("earth-orbit")) {
							showToast("Orbit achieved!");
						}
					}
				}

				// Escape despawn + Slingshot discovery
				if (rE > ESCAPE_BOUNDARY * 1.35) {
					const speed2 = probe.vel.x ** 2 + probe.vel.y ** 2;
					const energy = 0.5 * speed2 - EARTH_MU / rE;
					if (
						energy > 0 &&
						probe.pos.x * probe.vel.x + probe.pos.y * probe.vel.y > 0
					) {
						if (!probe.escaped) {
							probe.escaped = true;
							if (probe.visitedMoon && probe.launchSpeedPct < 140) {
								unlockDiscovery("slingshot");
							} else {
								showToast("Probe escaped Earth's gravity!");
							}
						}
						removedAny = true;
						continue;
					}
				}

				// Trail sampling (distance-based + speed-tagged)
				const prevTrail = probe.trail[probe.trail.length - 1];
				const segDist = prevTrail
					? Math.hypot(probe.pos.x - prevTrail.x, probe.pos.y - prevTrail.y)
					: 999;
				if (segDist >= 4) {
					probe.trail.push({
						x: probe.pos.x,
						y: probe.pos.y,
						speed: Math.hypot(probe.vel.x, probe.vel.y),
					});
					if (probe.trail.length > MAX_TRAIL_POINTS) {
						probe.trail.shift();
					}
				}

				survivors.push(probe);
			}

			if (removedAny) {
				sim.probes = survivors;
				setProbeCount(survivors.length);
				if (survivors.length === 0) {
					sim.activeProbePred = null;
					setThrustDir(0);
					setActiveInMoonSoi(false);
					setActivePredKind(null);
				}
			}
		};

		const render = (now: number) => {
			const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			const sim = simRef.current;
			const cfg = settingsRef.current;
			const cam = camRef.current;
			const vp = viewportRef.current;
			const sprites = spritesRef.current;

			sim.animClock += rawDt;
			sim.recoil = Math.max(0, sim.recoil - rawDt * 4.8);
			sim.muzzleFlash = Math.max(0, sim.muzzleFlash - rawDt * 9);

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

			// Update cannon smoke rings
			for (let i = sim.smoke.length - 1; i >= 0; i -= 1) {
				const sm = sim.smoke[i];
				sm.pos.x += sm.vel.x * rawDt;
				sm.pos.y += sm.vel.y * rawDt;
				sm.radius += rawDt * 18;
				sm.life -= rawDt;
				if (sm.life <= 0) {
					sim.smoke.splice(i, 1);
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

			// Recompute live future trajectory for latest active probe (faster while thrusting!)
			const latestProbe =
				sim.probes.length > 0 ? sim.probes[sim.probes.length - 1] : null;
			if (latestProbe) {
				const predInterval = thrustRef.current !== 0 ? 40 : 120;
				if (now - sim.lastProbePredAt > predInterval) {
					sim.lastProbePredAt = now;
					sim.activeProbePred = predictFromState(
						latestProbe.pos,
						latestProbe.vel,
						sim.moonTheta0,
						cfg.moonMode,
						sim.simTime,
						cfg.atmosphere,
						1_400,
					);
					setActiveInMoonSoi(latestProbe.inMoonSoi);
					setActivePredKind(sim.activeProbePred);
				}
			} else if (sim.activeProbePred) {
				sim.activeProbePred = null;
				setActiveInMoonSoi(false);
				setActivePredKind(null);
			}

			// Update follow camera target smoothly
			if (cfg.cameraMode === "follow" && !cam.manual && latestProbe) {
				const target = presetCameraTarget(
					"follow",
					vp.width,
					vp.height,
					cfg.moonMode,
					latestProbe,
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

			// Deep cosmos backdrop
			const bg = ctx.createRadialGradient(
				vp.width * 0.45,
				vp.height * 0.42,
				10,
				vp.width * 0.5,
				vp.height * 0.5,
				Math.max(vp.width, vp.height) * 0.88,
			);
			bg.addColorStop(0, "#0b1428");
			bg.addColorStop(0.55, "#060b16");
			bg.addColorStop(1, "#02040a");
			ctx.fillStyle = bg;
			ctx.fillRect(0, 0, vp.width, vp.height);

			// Twinkling starfield with gentle parallax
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
			const currentMoonVel = moonVelAt(sim.moonTheta0, cfg.moonMode, sim.simTime);

			// Subtle gravitational well contours + L1 Lagrange point
			if (cfg.showGravity) {
				ctx.save();
				const earthWellMultipliers = [1.65, 2.55, 3.85];
				earthWellMultipliers.forEach((mult, idx) => {
					const r = EARTH_RADIUS * mult * cam.zoom;
					if (r > 18 && r < Math.max(vp.width, vp.height) * 1.9) {
						ctx.strokeStyle = `rgba(56, 189, 248, ${0.1 - idx * 0.024})`;
						ctx.lineWidth = 1;
						ctx.beginPath();
						ctx.arc(earthCenter.x, earthCenter.y, r, 0, TAU);
						ctx.stroke();
					}
				});

				// L1 Lagrange gravitational saddle marker between Earth & Moon
				if (currentMoonPos) {
					const mAngle = Math.atan2(currentMoonPos.y, currentMoonPos.x);
					const l1World = {
						x: Math.cos(mAngle) * L1_DISTANCE,
						y: Math.sin(mAngle) * L1_DISTANCE,
					};
					const l1Screen = screenOf(l1World, cam, vp);
					if (
						l1Screen.x > -20 &&
						l1Screen.x < vp.width + 20 &&
						l1Screen.y > -20 &&
						l1Screen.y < vp.height + 20
					) {
						ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
						ctx.lineWidth = 1;
						ctx.setLineDash([2, 5]);
						ctx.beginPath();
						ctx.moveTo(earthCenter.x, earthCenter.y);
						const msLine = screenOf(currentMoonPos, cam, vp);
						ctx.lineTo(msLine.x, msLine.y);
						ctx.stroke();
						ctx.setLineDash([]);

						ctx.fillStyle = "rgba(192, 132, 252, 0.75)";
						ctx.beginPath();
						ctx.moveTo(l1Screen.x, l1Screen.y - 4);
						ctx.lineTo(l1Screen.x + 4, l1Screen.y);
						ctx.lineTo(l1Screen.x, l1Screen.y + 4);
						ctx.lineTo(l1Screen.x - 4, l1Screen.y);
						ctx.closePath();
						ctx.fill();

						ctx.fillStyle = "rgba(216, 180, 254, 0.72)";
						ctx.font = "600 9px ui-monospace, SFMono-Regular, monospace";
						ctx.textAlign = "center";
						ctx.fillText("L1", l1Screen.x, l1Screen.y - 8);
					}
				}
				ctx.restore();
			}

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

			// Cannon aim predicted trajectory
			const pred = predictionRef.current;
			const badge = trajectoryBadge(pred);
			if (pred.points.length > 1) {
				ctx.save();
				ctx.strokeStyle = badge.stroke;
				ctx.globalAlpha = latestProbe ? 0.34 : 0.74;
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
				if (pred.impactPoint && !latestProbe) {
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
					!latestProbe &&
					cfg.moonMode !== "off" &&
					pred.closestMoonPos &&
					pred.closestProbePos &&
					pred.closestMoonDist < MOON_SOI_RADIUS * 1.45
				) {
					const gm = screenOf(pred.closestMoonPos, cam, vp);
					const gp = screenOf(pred.closestProbePos, cam, vp);
					const gmR = Math.max(6, MOON_RADIUS * cam.zoom);

					ctx.save();
					ctx.strokeStyle = "rgba(192, 132, 252, 0.58)";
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

			// Live future predicted arc for the latest active probe (reacts live during Brake/Boost burns!)
			const activePred = sim.activeProbePred;
			if (latestProbe && activePred && activePred.points.length > 1) {
				const activeBadge = trajectoryBadge(activePred);
				ctx.save();
				ctx.strokeStyle = activeBadge.stroke;
				ctx.globalAlpha = thrustRef.current !== 0 ? 0.92 : 0.62;
				ctx.lineWidth = thrustRef.current !== 0 ? 2.4 : 1.7;
				ctx.setLineDash([3, 5]);
				ctx.lineDashOffset = -sim.animClock * 32;
				ctx.beginPath();
				const p0 = screenOf(activePred.points[0], cam, vp);
				ctx.moveTo(p0.x, p0.y);
				for (let i = 1; i < activePred.points.length; i += 1) {
					const pt = screenOf(activePred.points[i], cam, vp);
					ctx.lineTo(pt.x, pt.y);
				}
				ctx.stroke();
				ctx.restore();
			}

			// Draw Moon + SOI using procedural cratered sprite
			if (currentMoonPos) {
				const ms = screenOf(currentMoonPos, cam, vp);
				const mR = Math.max(6, MOON_RADIUS * cam.zoom);
				const soiR = MOON_SOI_RADIUS * cam.zoom;

				// Translucent Sphere of Influence + inner gravity contour
				ctx.save();
				const soiGrad = ctx.createRadialGradient(
					ms.x,
					ms.y,
					mR,
					ms.x,
					ms.y,
					soiR,
				);
				soiGrad.addColorStop(0, "rgba(167, 139, 250, 0.14)");
				soiGrad.addColorStop(1, "rgba(167, 139, 250, 0)");
				ctx.fillStyle = soiGrad;
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, soiR, 0, TAU);
				ctx.fill();

				if (cfg.showGravity) {
					ctx.strokeStyle = "rgba(167, 139, 250, 0.16)";
					ctx.lineWidth = 1;
					ctx.beginPath();
					ctx.arc(ms.x, ms.y, soiR * 0.52, 0, TAU);
					ctx.stroke();
				}

				ctx.strokeStyle = "rgba(167, 139, 250, 0.28)";
				ctx.lineWidth = 1;
				ctx.setLineDash([4, 6]);
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, soiR, 0, TAU);
				ctx.stroke();
				ctx.restore();

				// Moon textured body
				ctx.save();
				if (sprites) {
					ctx.drawImage(sprites.moon, ms.x - mR, ms.y - mR, mR * 2, mR * 2);
				} else {
					ctx.fillStyle = "#94a3b8";
					ctx.beginPath();
					ctx.arc(ms.x, ms.y, mR, 0, TAU);
					ctx.fill();
				}
				ctx.strokeStyle = "rgba(226, 232, 240, 0.22)";
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(ms.x, ms.y, mR, 0, TAU);
				ctx.stroke();

				ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
				ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
				ctx.textAlign = "center";
				ctx.fillText("MOON", ms.x, ms.y + mR + 13);
				ctx.restore();
			}

			// Atmosphere halo around Earth
			const atmoOuterR = (EARTH_RADIUS + ATMOSPHERE_HEIGHT) * cam.zoom;
			const haloR = atmoOuterR * (cfg.atmosphere ? 1.18 : 1.08);
			const atmoGrad = ctx.createRadialGradient(
				earthCenter.x,
				earthCenter.y,
				earthScreenR * 0.92,
				earthCenter.x,
				earthCenter.y,
				haloR,
			);
			atmoGrad.addColorStop(
				0,
				cfg.atmosphere
					? "rgba(56, 189, 248, 0.48)"
					: "rgba(56, 189, 248, 0.28)",
			);
			atmoGrad.addColorStop(0.55, "rgba(56, 189, 248, 0.11)");
			atmoGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
			ctx.fillStyle = atmoGrad;
			ctx.beginPath();
			ctx.arc(earthCenter.x, earthCenter.y, haloR, 0, TAU);
			ctx.fill();

			if (cfg.atmosphere) {
				ctx.save();
				ctx.strokeStyle = "rgba(125, 211, 252, 0.5)";
				ctx.lineWidth = 1.25;
				ctx.setLineDash([4, 5]);
				ctx.beginPath();
				ctx.arc(earthCenter.x, earthCenter.y, atmoOuterR, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Earth textured globe + drifting clouds + directional cloud terminator
			ctx.save();
			ctx.beginPath();
			ctx.arc(earthCenter.x, earthCenter.y, earthScreenR, 0, TAU);
			ctx.clip();

			if (sprites) {
				ctx.drawImage(
					sprites.earth,
					earthCenter.x - earthScreenR,
					earthCenter.y - earthScreenR,
					earthScreenR * 2,
					earthScreenR * 2,
				);

				// Gently rotating translucent cloud deck
				ctx.save();
				ctx.translate(earthCenter.x, earthCenter.y);
				ctx.rotate(sim.animClock * 0.014);
				ctx.globalAlpha = 0.82;
				ctx.drawImage(
					sprites.clouds,
					-earthScreenR,
					-earthScreenR,
					earthScreenR * 2,
					earthScreenR * 2,
				);
				ctx.restore();

				// Soft directional shadow over clouds on night limb (keeps sun locked upper-left)
				const cloudShade = ctx.createRadialGradient(
					earthCenter.x - earthScreenR * 0.48,
					earthCenter.y - earthScreenR * 0.38,
					earthScreenR * 0.15,
					earthCenter.x + earthScreenR * 0.12,
					earthCenter.y + earthScreenR * 0.12,
					earthScreenR * 1.15,
				);
				cloudShade.addColorStop(0, "rgba(255, 255, 255, 0)");
				cloudShade.addColorStop(0.58, "rgba(2, 6, 23, 0.04)");
				cloudShade.addColorStop(1, "rgba(2, 6, 23, 0.56)");
				ctx.fillStyle = cloudShade;
				ctx.fillRect(
					earthCenter.x - earthScreenR,
					earthCenter.y - earthScreenR,
					earthScreenR * 2,
					earthScreenR * 2,
				);
			} else {
				ctx.fillStyle = "#1d4ed8";
				ctx.fillRect(
					earthCenter.x - earthScreenR,
					earthCenter.y - earthScreenR,
					earthScreenR * 2,
					earthScreenR * 2,
				);
			}
			ctx.restore();

			// Subtle atmospheric limb rim
			ctx.strokeStyle = "rgba(125, 211, 252, 0.45)";
			ctx.lineWidth = 1.3;
			ctx.beginPath();
			ctx.arc(earthCenter.x, earthCenter.y, earthScreenR, 0, TAU);
			ctx.stroke();

			// --- NEWTON'S ALPINE MOUNTAIN & OBSERVATORY BASTION ---
			const peakScreen = screenOf(CANNON_PIVOT, cam, vp);
			const z = cam.zoom;
			const baseArcR = EARTH_RADIUS - 2;
			const arcLeftAngle = -Math.PI * 0.5 - 0.3;
			const arcMidAngle = -Math.PI * 0.5 - 0.02;
			const arcRightAngle = -Math.PI * 0.5 + 0.3;
			const mSpurL = screenOf({ x: -20, y: -EARTH_RADIUS - 8 }, cam, vp);
			const mSpurR = screenOf({ x: 18, y: -EARTH_RADIUS - 6 }, cam, vp);
			const mSummitL = screenOf({ x: -7, y: -LAUNCH_RADIUS + 4 }, cam, vp);
			const mSummitR = screenOf({ x: 7, y: -LAUNCH_RADIUS + 4 }, cam, vp);
			const mBaseMid = screenOf(
				{
					x: Math.cos(arcMidAngle) * baseArcR,
					y: Math.sin(arcMidAngle) * baseArcR,
				},
				cam,
				vp,
			);
			const mBaseL = screenOf(
				{
					x: Math.cos(arcLeftAngle) * baseArcR,
					y: Math.sin(arcLeftAngle) * baseArcR,
				},
				cam,
				vp,
			);
			const mBaseR = screenOf(
				{
					x: Math.cos(arcRightAngle) * baseArcR,
					y: Math.sin(arcRightAngle) * baseArcR,
				},
				cam,
				vp,
			);

			ctx.save();
			// Sunlit west alpine slope following Earth's curvature at the base
			const leftSlopeGrad = ctx.createLinearGradient(
				mBaseL.x,
				mSummitL.y,
				mBaseMid.x,
				mBaseL.y,
			);
			leftSlopeGrad.addColorStop(0, "#cbd5e1");
			leftSlopeGrad.addColorStop(0.5, "#64748b");
			leftSlopeGrad.addColorStop(1, "#334155");
			ctx.fillStyle = leftSlopeGrad;
			ctx.beginPath();
			ctx.arc(
				earthCenter.x,
				earthCenter.y,
				baseArcR * z,
				arcLeftAngle,
				arcMidAngle,
			);
			ctx.lineTo(mSummitR.x, mSummitR.y);
			ctx.lineTo(mSummitL.x, mSummitL.y);
			ctx.lineTo(mSpurL.x, mSpurL.y);
			ctx.closePath();
			ctx.fill();

			// Shadowed east crag face following Earth's curvature at the base
			const rightSlopeGrad = ctx.createLinearGradient(
				mSummitR.x,
				mSummitR.y,
				mBaseR.x,
				mBaseR.y,
			);
			rightSlopeGrad.addColorStop(0, "#334155");
			rightSlopeGrad.addColorStop(1, "#0f172a");
			ctx.fillStyle = rightSlopeGrad;
			ctx.beginPath();
			ctx.arc(
				earthCenter.x,
				earthCenter.y,
				baseArcR * z,
				arcMidAngle,
				arcRightAngle,
			);
			ctx.lineTo(mSpurR.x, mSpurR.y);
			ctx.lineTo(mSummitR.x, mSummitR.y);
			ctx.lineTo(mSummitL.x, mSummitL.y);
			ctx.closePath();
			ctx.fill();

			// Crisp alpine snowdrifts along upper ridges
			if (z >= 0.25) {
				const snowL1 = screenOf({ x: -16, y: -EARTH_RADIUS - 11 }, cam, vp);
				const snowL2 = screenOf({ x: -9, y: -EARTH_RADIUS - 8 }, cam, vp);
				const snowMid = screenOf({ x: -1.5, y: -EARTH_RADIUS - 12 }, cam, vp);
				const snowR1 = screenOf({ x: 11, y: -EARTH_RADIUS - 11 }, cam, vp);

				ctx.fillStyle = "rgba(248, 250, 252, 0.92)";
				ctx.beginPath();
				ctx.moveTo(mSummitL.x, mSummitL.y);
				ctx.lineTo(snowL1.x, snowL1.y);
				ctx.lineTo(snowL2.x, snowL2.y);
				ctx.lineTo(snowMid.x, snowMid.y);
				ctx.lineTo(peakScreen.x, mSummitL.y);
				ctx.closePath();
				ctx.fill();

				ctx.fillStyle = "rgba(148, 163, 184, 0.52)";
				ctx.beginPath();
				ctx.moveTo(peakScreen.x, mSummitL.y);
				ctx.lineTo(snowMid.x, snowMid.y);
				ctx.lineTo(snowR1.x, snowR1.y);
				ctx.lineTo(mSummitR.x, mSummitR.y);
				ctx.closePath();
				ctx.fill();
			}

			// Steel summit observatory platform + gun-carriage pedestal
			const padW = Math.max(11, 18 * z);
			const padH = Math.max(3, 4.5 * z);
			ctx.fillStyle = "#1e293b";
			ctx.strokeStyle = "#64748b";
			ctx.lineWidth = Math.max(0.8, 1.1 * z);
			ctx.beginPath();
			ctx.roundRect(
				peakScreen.x - padW * 0.5,
				peakScreen.y + 2.5 * z,
				padW,
				padH,
				Math.max(1, 2 * z),
			);
			ctx.fill();
			ctx.stroke();

			// Armored trunnion cradle anchoring cannon to platform
			ctx.fillStyle = "#334155";
			ctx.beginPath();
			ctx.moveTo(peakScreen.x - 6.5 * z, peakScreen.y + 2.8 * z);
			ctx.lineTo(peakScreen.x - 3.6 * z, peakScreen.y - 1.5 * z);
			ctx.lineTo(peakScreen.x + 3.6 * z, peakScreen.y - 1.5 * z);
			ctx.lineTo(peakScreen.x + 6.5 * z, peakScreen.y + 2.8 * z);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

			// Tiny warm pad beacons
			if (z >= 0.45) {
				ctx.fillStyle = "#fbbf24";
				ctx.beginPath();
				ctx.arc(peakScreen.x - padW * 0.36, peakScreen.y + 4.8 * z, 1.25 * z, 0, TAU);
				ctx.arc(peakScreen.x + padW * 0.36, peakScreen.y + 4.8 * z, 1.25 * z, 0, TAU);
				ctx.fill();
			}
			ctx.restore();

			// --- HANDCRAFTED STEEL & BRASS ORBITAL CANNON ---
			const aimRad = aimRadFromDeg(cfg.aimDeg);
			const cannonScale = Math.max(0.45, z);
			const recoilOffset = sim.recoil * 6.5 * cannonScale;
			const barrelLen = Math.max(15, BARREL_LENGTH * cannonScale);
			const breechHalfH = Math.max(3.4, 5.4 * cannonScale);
			const muzzleHalfH = Math.max(2.2, 3.4 * cannonScale);
			const chargeColor = chargeColorForPower(cfg.speedPct);

			ctx.save();
			ctx.translate(peakScreen.x, peakScreen.y);
			ctx.rotate(aimRad);

			// Tapered turned-steel barrel silhouette
			const bx0 = -7 * cannonScale - recoilOffset;
			const bx1 = barrelLen - recoilOffset;
			const steelGrad = ctx.createLinearGradient(0, -breechHalfH, 0, breechHalfH);
			steelGrad.addColorStop(0, "#f1f5f9");
			steelGrad.addColorStop(0.28, "#94a3b8");
			steelGrad.addColorStop(0.68, "#475569");
			steelGrad.addColorStop(1, "#0f172a");

			ctx.fillStyle = steelGrad;
			ctx.strokeStyle = "#0f172a";
			ctx.lineWidth = 1.25;
			ctx.beginPath();
			ctx.moveTo(bx0, -breechHalfH * 0.85);
			ctx.lineTo(bx0 + 3 * cannonScale, -breechHalfH);
			ctx.lineTo(bx1 - 3 * cannonScale, -muzzleHalfH);
			ctx.lineTo(bx1, -muzzleHalfH * 1.18);
			ctx.lineTo(bx1, muzzleHalfH * 1.18);
			ctx.lineTo(bx1 - 3 * cannonScale, muzzleHalfH);
			ctx.lineTo(bx0 + 3 * cannonScale, breechHalfH);
			ctx.lineTo(bx0, breechHalfH * 0.85);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

			// Rounded breech cascabel knob
			ctx.fillStyle = "#475569";
			ctx.beginPath();
			ctx.arc(bx0 - 1.4 * cannonScale, 0, breechHalfH * 0.52, 0, TAU);
			ctx.fill();
			ctx.stroke();

			// Twin polished brass reinforcement bands
			const band1X = barrelLen * 0.28 - recoilOffset;
			const band2X = barrelLen * 0.72 - recoilOffset;
			const bandW = Math.max(1.8, 2.8 * cannonScale);
			const brassGrad = ctx.createLinearGradient(0, -breechHalfH, 0, breechHalfH);
			brassGrad.addColorStop(0, "#fef3c7");
			brassGrad.addColorStop(0.45, "#f59e0b");
			brassGrad.addColorStop(1, "#92400e");
			ctx.fillStyle = brassGrad;
			ctx.fillRect(band1X, -breechHalfH * 0.92, bandW, breechHalfH * 1.84);
			ctx.fillRect(band2X, -muzzleHalfH * 1.16, bandW, muzzleHalfH * 2.32);

			// Power-reactive glowing energy charge coil between bands
			const chargeX = barrelLen * 0.45 - recoilOffset;
			const chargeW = Math.max(3, 6.5 * cannonScale);
			const pulse = 0.72 + 0.28 * Math.sin(sim.animClock * 4.5);
			ctx.save();
			ctx.fillStyle = chargeColor;
			ctx.globalAlpha = pulse;
			ctx.shadowColor = chargeColor;
			ctx.shadowBlur = 7;
			ctx.beginPath();
			ctx.roundRect(
				chargeX,
				-muzzleHalfH * 0.62,
				chargeW,
				muzzleHalfH * 1.24,
				2,
			);
			ctx.fill();
			ctx.restore();

			// Muzzle flash plume on fire
			if (sim.muzzleFlash > 0.04) {
				const fLen = (14 + sim.muzzleFlash * 18) * cannonScale;
				const fRad = (5 + sim.muzzleFlash * 7) * cannonScale;
				const fGrad = ctx.createRadialGradient(
					bx1 + fLen * 0.25,
					0,
					1,
					bx1 + fLen * 0.35,
					0,
					fLen,
				);
				fGrad.addColorStop(0, `rgba(255, 255, 255, ${sim.muzzleFlash})`);
				fGrad.addColorStop(0.35, `rgba(253, 224, 71, ${sim.muzzleFlash * 0.9})`);
				fGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
				ctx.fillStyle = fGrad;
				ctx.beginPath();
				ctx.ellipse(bx1 + fLen * 0.35, 0, fLen * 0.75, fRad, 0, 0, TAU);
				ctx.fill();
			}
			ctx.restore();

			// Trunnion yoke & brass pivot hub
			const hubR = Math.max(3.6, 5.4 * cannonScale);
			ctx.save();
			ctx.fillStyle = "#1e293b";
			ctx.strokeStyle = "#64748b";
			ctx.lineWidth = 1.2;
			ctx.beginPath();
			ctx.arc(peakScreen.x, peakScreen.y, hubR, 0, TAU);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "#f59e0b";
			ctx.beginPath();
			ctx.arc(peakScreen.x, peakScreen.y, hubR * 0.52, 0, TAU);
			ctx.fill();
			ctx.restore();

			// Expanding translucent cannon smoke rings
			for (const sm of sim.smoke) {
				const ss = screenOf(sm.pos, cam, vp);
				const alpha = clamp(sm.life / sm.maxLife, 0, 1) * 0.35;
				ctx.save();
				ctx.strokeStyle = `rgba(226, 232, 240, ${alpha})`;
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.arc(ss.x, ss.y, sm.radius * cam.zoom, 0, TAU);
				ctx.stroke();
				ctx.restore();
			}

			// Sleek concentric aim vector reticle (touch/mouse drag handle)
			const handleLen = Math.max(
				40,
				(48 +
					((cfg.speedPct - MIN_SPEED_PCT) / (MAX_SPEED_PCT - MIN_SPEED_PCT)) *
						54) *
					Math.max(0.55, Math.min(1.15, cam.zoom)),
			);
			const muzzleScreen = {
				x: peakScreen.x + Math.cos(aimRad) * barrelLen,
				y: peakScreen.y + Math.sin(aimRad) * barrelLen,
			};
			const handlePos = {
				x: peakScreen.x + Math.cos(aimRad) * handleLen,
				y: peakScreen.y + Math.sin(aimRad) * handleLen,
			};
			ctx.save();
			ctx.strokeStyle = badge.stroke;
			ctx.globalAlpha = 0.42;
			ctx.lineWidth = 1.25;
			ctx.setLineDash([3, 4]);
			ctx.beginPath();
			ctx.moveTo(muzzleScreen.x, muzzleScreen.y);
			ctx.lineTo(handlePos.x, handlePos.y);
			ctx.stroke();
			ctx.setLineDash([]);

			// Outer reticle ring + glowing center dot
			ctx.globalAlpha = 0.88;
			ctx.strokeStyle = badge.stroke;
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.arc(handlePos.x, handlePos.y, 7.5, 0, TAU);
			ctx.stroke();

			ctx.fillStyle = badge.stroke;
			ctx.beginPath();
			ctx.arc(handlePos.x, handlePos.y, 2.5, 0, TAU);
			ctx.fill();
			ctx.restore();

			// Active probes & speed-colored trails
			for (let pIdx = 0; pIdx < sim.probes.length; pIdx += 1) {
				const probe = sim.probes[pIdx];
				const isLatest = pIdx === sim.probes.length - 1;

				// Speed-colored segmented trail (Kepler's 2nd Law: hot fast periapsis, cool slow apoapsis)
				if (probe.trail.length > 1) {
					ctx.save();
					ctx.lineWidth = isLatest ? 2.4 : 1.8;
					ctx.lineCap = "round";
					const n = probe.trail.length;
					const step = n > 240 ? 2 : 1;
					for (let i = step; i < n; i += step) {
						const prev = probe.trail[i - step];
						const cur = probe.trail[i];
						const p1 = screenOf(prev, cam, vp);
						const p2 = screenOf(cur, cam, vp);
						const fade = 0.14 + 0.8 * (i / n);
						ctx.globalAlpha = isLatest ? fade : fade * 0.65;
						ctx.strokeStyle = speedToColor(cur.speed);
						ctx.beginPath();
						ctx.moveTo(p1.x, p1.y);
						ctx.lineTo(p2.x, p2.y);
						ctx.stroke();
					}
					ctx.restore();
				}

				const ps = screenOf(probe.pos, cam, vp);
				const heading = Math.atan2(probe.vel.y, probe.vel.x);

				ctx.save();
				// Outer glow
				const glowR = isLatest ? 15 : 11;
				const glow = ctx.createRadialGradient(ps.x, ps.y, 1, ps.x, ps.y, glowR);
				glow.addColorStop(
					0,
					probe.inAtmo
						? "#fb923c"
						: speedToColor(Math.hypot(probe.vel.x, probe.vel.y)),
				);
				glow.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(ps.x, ps.y, glowR, 0, TAU);
				ctx.fill();

				// Active thruster burn plume on latest probe
				if (isLatest && thrustRef.current !== 0) {
					const rvx = probe.inMoonSoi
						? probe.vel.x - currentMoonVel.x
						: probe.vel.x;
					const rvy = probe.inMoonSoi
						? probe.vel.y - currentMoonVel.y
						: probe.vel.y;
					const burnAngle =
						Math.atan2(rvy, rvx) + (thrustRef.current > 0 ? Math.PI : 0);
					ctx.save();
					ctx.translate(ps.x, ps.y);
					ctx.rotate(burnAngle);
					const flameLen = 11 + Math.sin(sim.animClock * 45) * 3.5;
					const flameGrad = ctx.createLinearGradient(0, 0, flameLen, 0);
					flameGrad.addColorStop(0, "#ffffff");
					flameGrad.addColorStop(
						0.45,
						thrustRef.current > 0 ? "#38bdf8" : "#fb923c",
					);
					flameGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
					ctx.fillStyle = flameGrad;
					ctx.beginPath();
					ctx.moveTo(2, -3.2);
					ctx.lineTo(flameLen, 0);
					ctx.lineTo(2, 3.2);
					ctx.closePath();
					ctx.fill();
					ctx.restore();
				}

				// Oriented spacecraft dart
				ctx.translate(ps.x, ps.y);
				ctx.rotate(heading);
				ctx.fillStyle = "#ffffff";
				ctx.beginPath();
				ctx.moveTo(5.2, 0);
				ctx.lineTo(-3.4, -3);
				ctx.lineTo(-1.8, 0);
				ctx.lineTo(-3.4, 3);
				ctx.closePath();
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

			// Offscreen Moon indicator arrow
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
	}, [setThrustDir, showToast, unlockDiscovery]);

	// Interactive pointer handlers: aim reticle, Moon drag, 1-finger pan, 2-finger pinch zoom
	const toScreenLocal = (
		event: React.PointerEvent<HTMLCanvasElement>,
	): Vec2 => {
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
		if (simMenuOpen) setSimMenuOpen(false);
		if (discoveriesOpen) setDiscoveriesOpen(false);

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

			const cfg = settingsRef.current;
			const cam = camRef.current;
			const peakScreen = toScreenFromWorld(CANNON_PIVOT);
			const aimRad = aimRadFromDeg(cfg.aimDeg);
			const handleLen = Math.max(
				40,
				(48 +
					((cfg.speedPct - MIN_SPEED_PCT) /
						(MAX_SPEED_PCT - MIN_SPEED_PCT)) *
						54) *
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

			if (distToHandle <= 30 || distToCannon <= 28) {
				g.mode = "aim";
				setActivePreset(null);
				return;
			}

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
				const deg = clamp(
					(-Math.atan2(dy, dx) * 180) / Math.PI,
					MIN_AIM_DEG,
					MAX_AIM_DEG,
				);
				setAimDeg(Math.round(deg));
				const zoomScale = Math.max(0.55, Math.min(1.15, camRef.current.zoom));
				const normPower = clamp(
					(distPx - 38 * zoomScale) / (76 * zoomScale),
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

	const shownPred = activePredKind ?? prediction;
	const badge = trajectoryBadge(shownPred);
	const moonDistAlt =
		shownPred.closestMoonDist < Infinity
			? Math.max(0, Math.round(shownPred.closestMoonDist - MOON_RADIUS))
			: null;

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const topBtnSurfaceBase = `h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg disabled:cursor-not-allowed disabled:opacity-40 @[820px]:h-9 ${focusRing}`;
	const topBtnSurfaceActive = `h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/20 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/28 @[820px]:h-9 ${focusRing}`;
	const topBtnBase = `inline-flex ${topBtnSurfaceBase}`;
	const topBtnActive = `inline-flex ${topBtnSurfaceActive}`;

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top bar: Camera views + Simulation controls + Presets */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[760px]:px-5 @[760px]:py-2.5">
				<div className="flex flex-col gap-2 @[820px]:flex-row @[820px]:items-center @[820px]:justify-between @[820px]:gap-3">
					{/* Camera presets */}
					<div className="grid grid-cols-3 overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80 @[820px]:inline-flex">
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
								aria-pressed={cameraMode === id}
								onClick={(event) => {
									event.currentTarget.blur();
									snapCamera(id);
								}}
								className={`inline-flex h-11 cursor-pointer items-center justify-center whitespace-nowrap px-2.5 text-xs leading-none transition-colors @[820px]:h-9 @[820px]:px-3 ${focusRing} ${
									cameraMode === id
										? "bg-purpleContrast/25 font-semibold text-wheat"
										: "font-medium text-zinc-400 hover:bg-greyBg hover:text-wheat"
								}`}
							>
								{label}
							</button>
						))}
					</div>

					{/* Sim toggles + playback + Discoveries */}
					<div className="grid grid-cols-5 gap-1.5 @[820px]:flex @[820px]:items-center @[820px]:gap-1.5">
						<button
							type="button"
							aria-pressed={moonMode !== "off"}
							onClick={(event) => {
								event.currentTarget.blur();
								cycleMoonMode();
							}}
							className={`hidden @[820px]:inline-flex ${
								moonMode === "off" ? topBtnSurfaceBase : topBtnSurfaceActive
							}`}
						>
							Moon:{" "}
							{moonMode === "orbit"
								? "Orbit"
								: moonMode === "static"
									? "Static"
									: "Off"}
						</button>
						<button
							type="button"
							aria-pressed={atmosphere}
							onClick={(event) => {
								event.currentTarget.blur();
								setAtmosphere((v) => !v);
							}}
							className={`hidden @[820px]:inline-flex ${
								atmosphere ? topBtnSurfaceActive : topBtnSurfaceBase
							}`}
						>
							Atmo {atmosphere ? "On" : "Off"}
						</button>
						<button
							type="button"
							aria-pressed={showGravity}
							onClick={(event) => {
								event.currentTarget.blur();
								setShowGravity((v) => !v);
							}}
							className={`hidden @[960px]:inline-flex ${
								showGravity ? topBtnSurfaceActive : topBtnSurfaceBase
							}`}
						>
							Wells
						</button>

						{/* Discovery progress button */}
						<button
							type="button"
							aria-expanded={discoveriesOpen}
							aria-label="Orbital discoveries"
							title="Orbital discoveries"
							onClick={(event) => {
								event.currentTarget.blur();
								setSimMenuOpen(false);
								setDiscoveriesOpen((v) => !v);
							}}
							className={
								discoveriesOpen
									? `${topBtnActive} font-mono tabular-nums`
									: `${topBtnBase} font-mono tabular-nums`
							}
						>
							<FaStar
								className={`h-3 w-3 shrink-0 ${
									unlockedIds.length > 0 ? "text-amber-300" : "text-zinc-400"
								}`}
								aria-hidden="true"
							/>
							<span>
								{unlockedIds.length}/{DISCOVERIES.length}
							</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								cycleTimeScale();
							}}
							aria-label={`Time warp: ${timeScale}x`}
							title="Cycle time warp"
							className={`${topBtnBase} font-mono tabular-nums`}
						>
							{timeScale}×
						</button>

						<button
							type="button"
							aria-pressed={paused}
							onClick={(event) => {
								event.currentTarget.blur();
								setPaused((v) => !v);
							}}
							aria-label={paused ? "Resume simulation" : "Pause simulation"}
							title={paused ? "Resume (P)" : "Pause (P)"}
							className={
								paused
									? `inline-flex h-11 cursor-pointer items-center justify-center rounded-[10px] border border-purpleContrast bg-purpleContrast text-white transition-colors hover:bg-purpleContrast/90 @[820px]:h-9 @[820px]:w-9 ${focusRing}`
									: `${topBtnBase} @[820px]:w-9 @[820px]:px-0`
							}
						>
							{paused ? (
								<FaPlay className="h-3 w-3" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3" aria-hidden="true" />
							)}
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								clearProbes();
							}}
							disabled={probeCount === 0}
							aria-label="Clear probes"
							title="Clear active probes (C)"
							className={`${topBtnBase} @[820px]:w-9 @[820px]:px-0`}
						>
							<FaEraser className="h-3.5 w-3.5" aria-hidden="true" />
						</button>

						<button
							type="button"
							aria-pressed={soundOn}
							onClick={(event) => {
								event.currentTarget.blur();
								setSoundOn((v) => !v);
							}}
							aria-label={soundOn ? "Mute sound" : "Enable sound"}
							title={soundOn ? "Mute sound" : "Enable sound"}
							className={`hidden @[820px]:inline-flex @[820px]:w-9 @[820px]:px-0 ${topBtnSurfaceBase}`}
						>
							{soundOn ? (
								<FaVolumeHigh className="h-3.5 w-3.5" aria-hidden="true" />
							) : (
								<FaVolumeXmark
									className="h-3.5 w-3.5 text-zinc-500"
									aria-hidden="true"
								/>
							)}
						</button>

						<button
							type="button"
							aria-expanded={simMenuOpen}
							aria-label="Simulation options"
							title="Simulation options"
							onClick={(event) => {
								event.currentTarget.blur();
								setDiscoveriesOpen(false);
								setSimMenuOpen((v) => !v);
							}}
							className={`inline-flex @[820px]:hidden ${
								simMenuOpen ? topBtnSurfaceActive : topBtnSurfaceBase
							}`}
						>
							<FaSliders className="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</div>
				</div>

				{/* Curated trajectory presets strip */}
				<div className="mt-2 flex items-center gap-1.5 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_90%,transparent)] [scrollbar-width:none] @[820px]:pr-0 @[820px]:[mask-image:none]">
					{PRESETS.map((preset) => {
						const active = activePreset === preset.id;
						return (
							<button
								key={preset.id}
								type="button"
								aria-pressed={active}
								onClick={(event) => {
									event.currentTarget.blur();
									applyPreset(preset);
								}}
								className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-xs leading-none transition-colors @[820px]:h-8 @[820px]:px-2.5 ${focusRing} ${
									active
										? "border-purpleContrast/60 bg-purpleContrast/20 font-semibold text-wheat"
										: "border-zinc-800 bg-darkBg/80 font-medium text-zinc-300 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
								}`}
							>
								{preset.label}
							</button>
						);
					})}
				</div>
			</div>

			{/* Main interactive space canvas */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-[#050811] outline-none"
			>
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					onWheel={handleWheel}
					className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
				/>

				{/* Mobile Sim Options popover (anchored cleanly inside stage) */}
				{simMenuOpen ? (
					<>
						<div
							aria-hidden="true"
							onClick={() => setSimMenuOpen(false)}
							className="absolute inset-0 z-20 bg-black/40 @[820px]:hidden"
						/>
						<div className="absolute inset-x-3 top-3 z-30 flex flex-col gap-2.5 rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-md @[820px]:hidden">
							<div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
								<span className="text-xs font-semibold text-wheat">
									Simulation Options
								</span>
								<button
									type="button"
									onClick={() => setSimMenuOpen(false)}
									className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									Done
								</button>
							</div>
							<div className="grid grid-cols-2 gap-2">
							<button
								type="button"
								aria-pressed={moonMode !== "off"}
								onClick={cycleMoonMode}
								className={moonMode === "off" ? topBtnBase : topBtnActive}
							>
								Moon:{" "}
								{moonMode === "orbit"
									? "Orbit"
									: moonMode === "static"
										? "Static"
										: "Off"}
							</button>
							<button
								type="button"
								aria-pressed={atmosphere}
								onClick={() => setAtmosphere((v) => !v)}
								className={atmosphere ? topBtnActive : topBtnBase}
							>
								Atmo {atmosphere ? "On" : "Off"}
							</button>
							<button
								type="button"
								aria-pressed={showGravity}
								onClick={() => setShowGravity((v) => !v)}
								className={showGravity ? topBtnActive : topBtnBase}
							>
								Wells {showGravity ? "On" : "Off"}
							</button>
							<button
								type="button"
								aria-pressed={soundOn}
								onClick={() => setSoundOn((v) => !v)}
								className={soundOn ? topBtnActive : topBtnBase}
							>
								Sound {soundOn ? "On" : "Off"}
							</button>
						</div>
						<p className="text-xs leading-relaxed text-zinc-400">
							Drag the reticle to aim, drag the Moon to align transfers, or hold
							Brake/Boost in flight to capture into lunar orbit.
						</p>
						</div>
					</>
				) : null}

				{/* Discoveries popover (anchored cleanly inside stage) */}
				{discoveriesOpen ? (
					<>
						<div
							aria-hidden="true"
							onClick={() => setDiscoveriesOpen(false)}
							className="absolute inset-0 z-20 bg-black/35"
						/>
						<div className="absolute right-3 top-3 z-30 w-[min(19.5rem,calc(100%-1.5rem))] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-md">
							<div className="mb-2.5 flex items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span className="text-xs font-semibold text-wheat">
										Orbital Discoveries
									</span>
									<span className="font-mono text-xs tabular-nums text-zinc-400">
										{unlockedIds.length}/{DISCOVERIES.length}
									</span>
								</div>
								<button
									type="button"
									onClick={() => setDiscoveriesOpen(false)}
									className="inline-flex h-7 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-darkBg px-2 text-[11px] font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									Done
								</button>
							</div>
						<ul className="space-y-1.5">
							{DISCOVERIES.map((item) => {
								const done = unlockedIds.includes(item.id);
								return (
									<li
										key={item.id}
										className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2 ${
											done
												? "border-emerald-500/35 bg-emerald-500/10 text-emerald-100"
												: "border-zinc-800 bg-darkBg/70 text-zinc-300"
										}`}
									>
										<span
											className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
												done
													? "bg-emerald-400 text-zinc-950"
													: "border border-zinc-600 text-transparent"
											}`}
										>
											<FaCheck className="h-2.5 w-2.5" aria-hidden="true" />
										</span>
										<div className="min-w-0">
											<div className="text-xs font-semibold leading-tight text-wheat">
												{item.label}
											</div>
											<div className="mt-0.5 text-[11px] leading-snug text-zinc-400">
												{item.hint}
											</div>
										</div>
									</li>
								);
							})}
						</ul>
						</div>
					</>
				) : null}

				{/* Live orbital telemetry pill */}
				<div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
					<span
						className={`inline-flex h-7 items-center justify-center rounded-lg border px-2.5 text-xs font-medium leading-none backdrop-blur-sm ${badge.tone}`}
					>
						{activePredKind ? `Probe: ${badge.label}` : badge.label}
					</span>
					<span className="hidden h-7 items-center justify-center rounded-lg border border-zinc-800/90 bg-lessDarkBg/85 px-2.5 font-mono text-[11px] leading-none tabular-nums text-zinc-300 backdrop-blur-sm @[520px]:inline-flex">
						Ap {shownPred.apoapsisAlt} · Pe {shownPred.periapsisAlt}
					</span>
					{moonDistAlt !== null &&
					shownPred.closestMoonDist < MOON_SOI_RADIUS * 1.45 ? (
						<span className="inline-flex h-7 items-center justify-center rounded-lg border border-purpleContrast/50 bg-lessDarkBg/85 px-2.5 font-mono text-[11px] leading-none tabular-nums text-[#c8c0ff] backdrop-blur-sm">
							Moon CA {moonDistAlt}
						</span>
					) : null}
				</div>

				{/* Mid-flight orbital thrusters (holdable Brake / Boost for active probe) */}
				{probeCount > 0 ? (
					<div className="absolute bottom-3 left-3 flex flex-col items-start gap-1.5">
						{activeInMoonSoi ? (
							<span className="pointer-events-none inline-flex h-6 items-center justify-center rounded-lg border border-purpleContrast/50 bg-lessDarkBg/90 px-2.5 text-[11px] font-medium leading-none text-[#c8c0ff] backdrop-blur">
								Moon SOI · Hold Brake to orbit
							</span>
						) : null}
						<div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 p-1 shadow-xl backdrop-blur">
							<button
								type="button"
								onPointerDown={(event) => {
									event.preventDefault();
									setThrustDir(-1);
								}}
								onPointerUp={() => setThrustDir(0)}
								onPointerLeave={() => {
									if (thrustRef.current === -1) setThrustDir(0);
								}}
								onPointerCancel={() => setThrustDir(0)}
								className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors @[760px]:h-9 ${focusRing} ${
									thrustUi === -1
										? "border-amber-400/70 bg-amber-500/20 text-amber-100"
										: "border-zinc-800 bg-darkBg/80 text-wheat hover:border-zinc-600 hover:bg-greyBg"
								}`}
							>
								<FaBackward className="h-3 w-3 text-amber-300" aria-hidden="true" />
								<span>Brake</span>
							</button>
							<button
								type="button"
								onPointerDown={(event) => {
									event.preventDefault();
									setThrustDir(1);
								}}
								onPointerUp={() => setThrustDir(0)}
								onPointerLeave={() => {
									if (thrustRef.current === 1) setThrustDir(0);
								}}
								onPointerCancel={() => setThrustDir(0)}
								className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors @[760px]:h-9 ${focusRing} ${
									thrustUi === 1
										? "border-purpleContrast bg-purpleContrast text-white"
										: "border-zinc-800 bg-darkBg/80 text-wheat hover:border-zinc-600 hover:bg-greyBg"
								}`}
							>
								<span>Boost</span>
								<FaForward className="h-3 w-3 text-[#c8c0ff]" aria-hidden="true" />
							</button>
						</div>
					</div>
				) : null}

				{/* Toast notification */}
				{toast ? (
					<div className="pointer-events-none absolute inset-x-14 top-12 flex justify-center @[560px]:top-3">
						<div className="max-w-full rounded-xl border border-zinc-800 bg-lessDarkBg/95 px-3.5 py-2 text-center text-xs leading-4 text-wheat shadow-xl backdrop-blur">
							{toast}
						</div>
					</div>
				) : null}

				{/* 1-thumb zoom controls */}
				<div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
					<button
						type="button"
						aria-label="Zoom in"
						title="Zoom in (+)"
						onClick={(event) => {
							if (event.detail > 0) event.currentTarget.blur();
							zoomBy(1.3);
						}}
						className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-lessDarkBg/90 text-wheat backdrop-blur transition-colors hover:border-zinc-600 hover:bg-greyBg @[760px]:h-9 @[760px]:w-9 ${focusRing}`}
					>
						<FaMagnifyingGlassPlus className="h-3.5 w-3.5" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Zoom out"
						title="Zoom out (-)"
						onClick={(event) => {
							if (event.detail > 0) event.currentTarget.blur();
							zoomBy(1 / 1.3);
						}}
						className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-lessDarkBg/90 text-wheat backdrop-blur transition-colors hover:border-zinc-600 hover:bg-greyBg @[760px]:h-9 @[760px]:w-9 ${focusRing}`}
					>
						<FaMagnifyingGlassMinus className="h-3.5 w-3.5" aria-hidden="true" />
					</button>
				</div>
			</div>

			{/* Bottom launch dock */}
			<div className="shrink-0 border-t border-zinc-800 bg-lessDarkBg/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] @[760px]:px-5 @[760px]:py-2.5">
				<div className="flex flex-col gap-2.5 @[680px]:flex-row @[680px]:items-center @[680px]:gap-5">
					<div className="grid flex-1 grid-cols-1 gap-2 @[480px]:grid-cols-2 @[680px]:gap-6">
						{/* Power control with 0.5% fine nudge */}
						<div className="flex items-center gap-2">
							<span className="w-11 shrink-0 text-xs text-zinc-400">
								Power
							</span>
							<button
								type="button"
								aria-label="Decrease power"
								onClick={() => {
									setActivePreset(null);
									setSpeedPct((v) =>
										clamp(
											Math.round((v - 0.5) * 2) / 2,
											MIN_SPEED_PCT,
											MAX_SPEED_PCT,
										),
									);
								}}
								className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[680px]:h-9 @[680px]:w-9 ${focusRing}`}
							>
								<FaMinus className="h-3 w-3" aria-hidden="true" />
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
								className="h-2 min-w-0 flex-1 cursor-pointer accent-[#7c66ff]"
							/>
							<button
								type="button"
								aria-label="Increase power"
								onClick={() => {
									setActivePreset(null);
									setSpeedPct((v) =>
										clamp(
											Math.round((v + 0.5) * 2) / 2,
											MIN_SPEED_PCT,
											MAX_SPEED_PCT,
										),
									);
								}}
								className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[680px]:h-9 @[680px]:w-9 ${focusRing}`}
							>
								<FaPlus className="h-3 w-3" aria-hidden="true" />
							</button>
							<span className="w-13 shrink-0 text-right font-mono text-xs font-semibold leading-none tabular-nums text-wheat">
								{speedPct.toFixed(1)}%
							</span>
						</div>

						{/* Angle control */}
						<div className="flex items-center gap-2">
							<span className="w-11 shrink-0 text-xs text-zinc-400">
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
								className="h-2 min-w-0 flex-1 cursor-pointer accent-[#7c66ff]"
							/>
							<button
								type="button"
								title="Reset angle to 0°"
								onClick={() => {
									setActivePreset(null);
									setAimDeg(0);
								}}
								className={`inline-flex h-11 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 font-mono text-xs font-semibold leading-none tabular-nums text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[680px]:h-9 ${focusRing}`}
							>
								{aimDeg > 0 ? `+${aimDeg}°` : `${aimDeg}°`}
							</button>
						</div>
					</div>

					{/* Primary Fire button */}
					<button
						type="button"
						onClick={(event) => {
							event.currentTarget.blur();
							fireCannon();
						}}
						className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-5 text-sm font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] @[680px]:h-10 @[680px]:min-w-[120px] ${focusRing}`}
					>
						<FaFire className="h-3.5 w-3.5" aria-hidden="true" />
						<span>Fire</span>
						{probeCount > 0 ? (
							<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-white/20 px-1 font-mono text-[11px] leading-none tabular-nums">
								{probeCount}
							</span>
						) : null}
					</button>
				</div>
			</div>
		</div>
	);
}
