import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaCrosshairs,
	FaGem,
	FaHeart,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSatelliteDish,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playEnemyHitSound,
	playHurtSound,
	playPickupSound,
	playPortalSound,
	playRadarSound,
	playReloadSound,
	playShootSound,
	playWallRicochetSound,
} from "./audio";
import {
	castRay,
	cellCenter,
	cellIdx,
	computeBfsDistances,
	generateLabyrinth,
	hasLineOfSight,
	isPositionBlocked,
	readGrid,
	revealAround,
	spawnPickupsAndEnemies,
	worldToCell,
} from "./maze";
import {
	computeHorizonY,
	computeProjScale,
	renderLabyrinthFrame,
} from "./renderer";
import {
	BEST_SCORE_KEY,
	ENEMY_RADIUS,
	type Enemy,
	type EndReason,
	GOAL_RADIUS,
	type GamePhase,
	type HitMarkerState,
	type HudSnapshot,
	LOOK_PITCH_LIMIT,
	type MazeData,
	type MazeTheme,
	PICKUP_RADIUS,
	PLAYER_RADIUS,
	type Pickup,
	type Projectile,
	SENSITIVITY_KEY,
	type Spark3D,
	THEMES,
	type TracerBeam,
	type WallDecal,
	clamp,
	dist2D,
	wrapAngle,
} from "./types";

const MAX_DT = 0.05;
const DEFAULT_SENS = 0.85;
const MIN_SENS = 0.35;
const MAX_SENS = 1.6;
const FIRE_COOLDOWN = 0.22;
const RADAR_COOLDOWN_BASE = 6.5;
const RADAR_RANGE = 15;

type SimState = {
	phase: GamePhase;
	endReason: EndReason;
	floor: number;
	score: number;
	bestScore: number;
	timeLeft: number;
	seed: number;
	theme: MazeTheme;
	maze: MazeData;
	playerX: number;
	playerY: number;
	playerAngle: number;
	playerPitch: number;
	walkBob: number;
	hp: number;
	maxHp: number;
	ammo: number;
	magSize: number;
	reloading: boolean;
	reloadTimer: number;
	reloadDuration: number;
	fireCooldown: number;
	totalShardsRun: number;
	fullClearAwarded: boolean;
	pickups: Pickup[];
	enemies: Enemy[];
	projectiles: Projectile[];
	decals: WallDecal[];
	sparks: Spark3D[];
	tracers: TracerBeam[];
	nextProjId: number;
	recoil: number;
	muzzleFlash: number;
	hurtFlash: number;
	hitMarker: HitMarkerState;
	radarCooldown: number;
	radarPulse: number;
	floorClearTimer: number;
	clock: number;
	banner: string | null;
	bannerTimer: number;
};

function loadBestScore(): number {
	if (typeof window === "undefined") return 0;
	try {
		const raw = window.localStorage.getItem(BEST_SCORE_KEY);
		const n = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(n) && n > 0 ? n : 0;
	} catch {
		return 0;
	}
}

function saveBestScore(score: number): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
	} catch {
		// Ignore storage restrictions
	}
}

function loadSensitivity(): number {
	if (typeof window === "undefined") return DEFAULT_SENS;
	try {
		const raw = window.localStorage.getItem(SENSITIVITY_KEY);
		const n = raw ? Number.parseFloat(raw) : DEFAULT_SENS;
		return Number.isFinite(n) ? clamp(n, MIN_SENS, MAX_SENS) : DEFAULT_SENS;
	} catch {
		return DEFAULT_SENS;
	}
}

function saveSensitivity(value: number): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(SENSITIVITY_KEY, value.toFixed(2));
	} catch {
		// Ignore storage restrictions
	}
}

function formatClock(sec: number): string {
	const s = Math.max(0, Math.ceil(sec));
	const m = Math.floor(s / 60);
	const rem = s % 60;
	return `${m}:${rem.toString().padStart(2, "0")}`;
}

function spawnFacingAngle(maze: MazeData): number {
	const checks: ReadonlyArray<{ dx: number; dy: number; a: number }> = [
		{ dx: 1, dy: 0, a: 0 },
		{ dx: 0, dy: 1, a: Math.PI * 0.5 },
		{ dx: -1, dy: 0, a: Math.PI },
		{ dx: 0, dy: -1, a: -Math.PI * 0.5 },
	];
	for (const c of checks) {
		if (
			readGrid(
				maze,
				Math.floor(maze.start.x + c.dx * 1.4),
				Math.floor(maze.start.y + c.dy * 1.4),
			) === 0
		) {
			return c.a;
		}
	}
	return 0;
}

function createFloorState(
	floor: number,
	seed: number,
	score: number,
	bestScore: number,
	totalShardsRun: number,
	carryHp: number | null,
	phase: GamePhase,
): SimState {
	const theme = THEMES[(floor - 1) % THEMES.length];
	const maze = generateLabyrinth(floor, seed);
	const { pickups, enemies } = spawnPickupsAndEnemies(maze, floor, seed);

	const magSize = clamp(6 + Math.floor(totalShardsRun / 2), 6, 12);
	const maxHp = clamp(6 + Math.floor(totalShardsRun / 4), 6, 9);
	const hp = carryHp === null ? maxHp : clamp(carryHp + 1, 1, maxHp);
	const reloadDuration = clamp(1.15 - totalShardsRun * 0.04, 0.62, 1.15);
	const timeLeft = clamp(65 + floor * 12, 65, 130);

	return {
		phase,
		endReason: "none",
		floor,
		score,
		bestScore,
		timeLeft,
		seed,
		theme,
		maze,
		playerX: maze.start.x,
		playerY: maze.start.y,
		playerAngle: spawnFacingAngle(maze),
		playerPitch: 0,
		walkBob: 0,
		hp,
		maxHp,
		ammo: magSize,
		magSize,
		reloading: false,
		reloadTimer: 0,
		reloadDuration,
		fireCooldown: 0,
		totalShardsRun,
		fullClearAwarded: false,
		pickups,
		enemies,
		projectiles: [],
		decals: [],
		sparks: [],
		tracers: [],
		nextProjId: 1,
		recoil: 0,
		muzzleFlash: 0,
		hurtFlash: 0,
		hitMarker: { timer: 0, kind: "hit" },
		radarCooldown: 0,
		radarPulse: 0,
		floorClearTimer: 0,
		clock: 0,
		banner: null,
		bannerTimer: 0,
	};
}

function snapshotHud(s: SimState, pointerLocked: boolean): HudSnapshot {
	const shards = s.pickups.filter((p) => p.kind === "shard");
	const shardsCollected = shards.filter((p) => p.collected).length;
	return {
		phase: s.phase,
		endReason: s.endReason,
		floor: s.floor,
		score: s.score,
		bestScore: s.bestScore,
		timeLeft: s.timeLeft,
		hp: s.hp,
		maxHp: s.maxHp,
		ammo: s.ammo,
		magSize: s.magSize,
		reloading: s.reloading,
		reloadProgress:
			s.reloading && s.reloadDuration > 0
				? clamp(1 - s.reloadTimer / s.reloadDuration, 0, 1)
				: 0,
		shardsCollected,
		shardsTotal: shards.length,
		totalShardsRun: s.totalShardsRun,
		enemiesAlive: s.enemies.filter((e) => e.hp > 0).length,
		goalDistance: dist2D(s.playerX, s.playerY, s.maze.goal.x, s.maze.goal.y),
		themeName: s.theme.name,
		radarReady: s.radarCooldown <= 0,
		radarCooldown: Math.max(0, s.radarCooldown),
		pointerLocked,
		banner: s.banner,
	};
}

export default function LabyrinthExplorer() {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const initialBest = useRef(loadBestScore());
	const simRef = useRef<SimState>(
		createFloorState(
			1,
			(Date.now() ^ 0x9e3779b9) >>> 0,
			0,
			initialBest.current,
			0,
			null,
			"intro",
		),
	);
	const viewportRef = useRef({ width: 640, height: 420, dpr: 1 });
	const soundRef = useRef(true);
	const sensRef = useRef(loadSensitivity());
	const pointerLockedRef = useRef(false);

	// Input refs (keyboard + mouse + virtual touch controls)
	const keysRef = useRef<Set<string>>(new Set());
	const touchMoveRef = useRef({ x: 0, y: 0 }); // x: strafe [-1..1], y: forward [-1..1]
	const fireHeldRef = useRef(false);
	const lookDragRef = useRef({
		active: false,
		pointerId: -1,
		lastX: 0,
		lastY: 0,
		movedPx: 0,
	});
	const joyRef = useRef({
		active: false,
		pointerId: -1,
		centerX: 0,
		centerY: 0,
	});

	const [soundOn, setSoundOn] = useState(true);
	const [sensitivity, setSensitivity] = useState(sensRef.current);
	const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
	const [hud, setHud] = useState<HudSnapshot>(() =>
		snapshotHud(simRef.current, false),
	);

	const syncHud = useCallback(() => {
		setHud(snapshotHud(simRef.current, pointerLockedRef.current));
	}, []);

	const showBanner = useCallback((text: string, duration = 2.2) => {
		simRef.current.banner = text;
		simRef.current.bannerTimer = duration;
	}, []);

	const startNewRun = useCallback(() => {
		const nextSeed = ((simRef.current.seed * 1_664_525 + 1_013_904_223) ^ Date.now()) >>> 0;
		simRef.current = createFloorState(
			1,
			nextSeed,
			0,
			simRef.current.bestScore,
			0,
			null,
			"playing",
		);
		fireHeldRef.current = false;
		touchMoveRef.current = { x: 0, y: 0 };
		showBanner(`Floor 1 · ${simRef.current.theme.name}`, 2.0);
		syncHud();
	}, [showBanner, syncHud]);

	const enterLabyrinth = useCallback(() => {
		const s = simRef.current;
		if (s.phase === "intro") {
			s.phase = "playing";
			showBanner(`Floor 1 · ${s.theme.name}`, 2.0);
			syncHud();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			syncHud();
		} else if (s.phase === "gameover") {
			startNewRun();
		}
	}, [showBanner, startNewRun, syncHud]);

	const togglePause = useCallback(() => {
		const s = simRef.current;
		if (s.phase === "playing") {
			s.phase = "paused";
			fireHeldRef.current = false;
			if (document.pointerLockElement === canvasRef.current) {
				document.exitPointerLock?.();
			}
			syncHud();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			syncHud();
		}
	}, [syncHud]);

	const triggerReload = useCallback(() => {
		const s = simRef.current;
		if (s.phase !== "playing" || s.reloading || s.ammo >= s.magSize) return;
		s.reloading = true;
		s.reloadTimer = s.reloadDuration;
		playReloadSound(soundRef.current);
		syncHud();
	}, [syncHud]);

	const triggerRadar = useCallback(() => {
		const s = simRef.current;
		if (s.phase !== "playing" || s.radarCooldown > 0) return;
		s.radarCooldown = clamp(
			RADAR_COOLDOWN_BASE - s.totalShardsRun * 0.25,
			3.2,
			RADAR_COOLDOWN_BASE,
		);
		s.radarPulse = 0.01;
		playRadarSound(soundRef.current);

		let pinged = 0;
		for (const e of s.enemies) {
			if (e.hp <= 0) continue;
			if (dist2D(s.playerX, s.playerY, e.x, e.y) <= RADAR_RANGE) {
				e.revealedUntil = s.clock + 5.0;
				pinged += 1;
			}
		}
		showBanner(
			pinged > 0
				? `Sonar Ping · ${pinged} hostile${pinged === 1 ? "" : "s"} nearby`
				: "Sonar Ping · Area clear",
			1.8,
		);
		syncHud();
	}, [showBanner, syncHud]);

	const fireShot = useCallback(() => {
		const s = simRef.current;
		if (s.phase !== "playing" || s.reloading || s.fireCooldown > 0) return;
		if (s.ammo <= 0) {
			triggerReload();
			return;
		}

		s.ammo -= 1;
		s.fireCooldown = FIRE_COOLDOWN;
		s.recoil = 1;
		s.muzzleFlash = 1;
		playShootSound(soundRef.current);

		const wallHit = castRay(
			s.maze,
			s.playerX,
			s.playerY,
			s.playerAngle,
			s.playerAngle,
		);

		// Check enemy hit along center aim ray
		let hitEnemy: Enemy | null = null;
		let hitDist = wallHit.distance;
		const cosA = Math.cos(s.playerAngle);
		const sinA = Math.sin(s.playerAngle);

		for (const enemy of s.enemies) {
			if (enemy.hp <= 0) continue;
			const dx = enemy.x - s.playerX;
			const dy = enemy.y - s.playerY;
			const along = dx * cosA + dy * sinA;
			if (along <= 0.1 || along >= hitDist) continue;
			const perp = Math.abs(dx * sinA - dy * cosA);
			const hitRadius = enemy.kind === "brute" ? 0.44 : 0.36;
			if (perp <= hitRadius) {
				hitDist = along;
				hitEnemy = enemy;
			}
		}

		if (hitEnemy) {
			const critChance = clamp(0.18 + s.totalShardsRun * 0.05, 0.18, 0.6);
			const isCrit = Math.random() < critChance;
			const dmg = isCrit ? 2 : 1;
			hitEnemy.hp = Math.max(0, hitEnemy.hp - dmg);
			hitEnemy.hitFlash = 0.14;
			hitEnemy.alert = true;
			hitEnemy.lostTimer = 6.0;
			hitEnemy.revealedUntil = s.clock + 4.0;

			// Satisfying knockback impulse
			const kbX = hitEnemy.x + cosA * 0.24;
			const kbY = hitEnemy.y + sinA * 0.24;
			if (!isPositionBlocked(s.maze, kbX, hitEnemy.y, ENEMY_RADIUS)) {
				hitEnemy.x = kbX;
			}
			if (!isPositionBlocked(s.maze, hitEnemy.x, kbY, ENEMY_RADIUS)) {
				hitEnemy.y = kbY;
			}

			// Tracer to enemy center
			s.tracers.push({
				x1: s.playerX,
				y1: s.playerY,
				x2: hitEnemy.x,
				y2: hitEnemy.y,
				z2: 0.48,
				life: 0.08,
				maxLife: 0.08,
			});

			const killed = hitEnemy.hp <= 0;
			const sparkCount = killed ? 18 : 9;
			for (let i = 0; i < sparkCount; i += 1) {
				const a = Math.random() * Math.PI * 2;
				const spd = 1.2 + Math.random() * 2.8;
				s.sparks.push({
					x: hitEnemy.x,
					y: hitEnemy.y,
					z: 0.38 + (Math.random() - 0.5) * 0.24,
					vx: Math.cos(a) * spd,
					vy: Math.sin(a) * spd,
					vz: (Math.random() - 0.6) * 2.4,
					color: killed
						? i % 2 === 0
							? "#fb7185"
							: "#fde047"
						: isCrit
							? "#fde047"
							: "#f8fafc",
					life: 0.28 + Math.random() * 0.26,
					maxLife: 0.54,
					size: killed ? 3.5 : 2.5,
				});
			}

			if (killed) {
				const pts =
					(hitEnemy.kind === "brute" ? 220 : hitEnemy.kind === "wraith" ? 150 : 110) +
					s.floor * 15;
				s.score += pts;
				if (s.score > s.bestScore) {
					s.bestScore = s.score;
					saveBestScore(s.bestScore);
				}
				s.hitMarker = { timer: 0.22, kind: "kill" };
				playEnemyHitSound(soundRef.current, "kill");

				// Brutes drop a medkit on death!
				if (hitEnemy.kind === "brute") {
					s.pickups.push({
						id: 9000 + hitEnemy.id,
						x: hitEnemy.x,
						y: hitEnemy.y,
						kind: "medkit",
						collected: false,
					});
				}
			} else {
				s.hitMarker = { timer: 0.16, kind: isCrit ? "crit" : "hit" };
				playEnemyHitSound(soundRef.current, isCrit ? "crit" : "hit");
			}
		} else {
			// Exact vertical wall coordinate matching the player's center crosshair!
			const vpW = viewportRef.current.width;
			const vpH = viewportRef.current.height;
			const horizon = computeHorizonY(vpH, s.playerPitch);
			const wallH = computeProjScale(vpW, vpH) / wallHit.perpDist;
			const heightRatio = clamp(
				(vpH * 0.5 - (horizon - wallH * 0.5)) / Math.max(1, wallH),
				0.08,
				0.92,
			);

			// Slight pull-back from wall surface so decal & sparks never z-fight
			const nx = wallHit.side === 0 ? (cosA > 0 ? -1 : 1) : 0;
			const ny = wallHit.side === 1 ? (sinA > 0 ? -1 : 1) : 0;
			const px = wallHit.hitX + nx * 0.025;
			const py = wallHit.hitY + ny * 0.025;

			s.decals.push({
				x: px,
				y: py,
				side: wallHit.side,
				heightRatio,
				age: 0,
				maxAge: 7.5,
			});
			if (s.decals.length > 24) {
				s.decals.shift();
			}

			s.tracers.push({
				x1: s.playerX,
				y1: s.playerY,
				x2: px,
				y2: py,
				z2: heightRatio,
				life: 0.07,
				maxLife: 0.07,
			});

			// Ricochet sparks bursting off the wall normal!
			for (let i = 0; i < 10; i += 1) {
				const spread = (Math.random() - 0.5) * 1.8;
				const spd = 1.2 + Math.random() * 2.4;
				const baseAngle = Math.atan2(ny, nx) + spread;
				s.sparks.push({
					x: px,
					y: py,
					z: heightRatio,
					vx: Math.cos(baseAngle) * spd,
					vy: Math.sin(baseAngle) * spd,
					vz: (Math.random() - 0.7) * 2.0,
					color: i % 2 === 0 ? "#7dd3fc" : "#fde047",
					life: 0.22 + Math.random() * 0.22,
					maxLife: 0.44,
					size: 2.2,
				});
			}

			playWallRicochetSound(soundRef.current);
		}

		if (s.ammo <= 0) {
			triggerReload();
		}
		syncHud();
	}, [syncHud, triggerReload]);

	// Keep canvas buffer synced to stage size & DPR
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		const syncSize = () => {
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
		};

		syncSize();
		const rafId = window.requestAnimationFrame(syncSize);
		const t1 = window.setTimeout(syncSize, 90);
		const t2 = window.setTimeout(syncSize, 260);
		const observer = new ResizeObserver(syncSize);
		observer.observe(stage);
		window.addEventListener("resize", syncSize);
		window.addEventListener("orientationchange", syncSize);
		window.visualViewport?.addEventListener("resize", syncSize);

		return () => {
			window.cancelAnimationFrame(rafId);
			window.clearTimeout(t1);
			window.clearTimeout(t2);
			observer.disconnect();
			window.removeEventListener("resize", syncSize);
			window.removeEventListener("orientationchange", syncSize);
			window.visualViewport?.removeEventListener("resize", syncSize);
		};
	}, []);

	// Pointer lock + keyboard listeners
	useEffect(() => {
		const onLockChange = () => {
			pointerLockedRef.current =
				document.pointerLockElement === canvasRef.current;
			syncHud();
		};

		const onMouseMove = (event: MouseEvent) => {
			if (!pointerLockedRef.current) return;
			const s = simRef.current;
			if (s.phase !== "playing") return;
			const sens = sensRef.current;
			const dx = clamp(event.movementX, -140, 140);
			const dy = clamp(event.movementY, -140, 140);
			s.playerAngle = wrapAngle(s.playerAngle + dx * 0.0032 * sens);
			s.playerPitch = clamp(
				s.playerPitch - dy * 0.0022 * sens,
				-LOOK_PITCH_LIMIT,
				LOOK_PITCH_LIMIT,
			);
		};

		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable ||
					target.closest("input, textarea, select, button, a"))
			) {
				return;
			}
			const code = event.code;
			const key = event.key.toLowerCase();
			keysRef.current.add(code);

			if (
				[
					"ArrowUp",
					"ArrowDown",
					"ArrowLeft",
					"ArrowRight",
					"Space",
				].includes(code)
			) {
				event.preventDefault();
			}

			const s = simRef.current;
			if (code === "Enter" || code === "Space") {
				if (s.phase === "intro" || s.phase === "paused" || s.phase === "gameover") {
					enterLabyrinth();
					return;
				}
				if (code === "Space" && s.phase === "playing") {
					fireShot();
					return;
				}
			}

			if (s.phase !== "playing") return;
			if (key === "r") {
				triggerReload();
			} else if (key === "q") {
				triggerRadar();
			} else if (key === "p") {
				togglePause();
			}
		};

		const onKeyUp = (event: KeyboardEvent) => {
			keysRef.current.delete(event.code);
		};

		const onBlur = () => {
			keysRef.current.clear();
			fireHeldRef.current = false;
			touchMoveRef.current = { x: 0, y: 0 };
		};

		document.addEventListener("pointerlockchange", onLockChange);
		window.addEventListener("mousemove", onMouseMove);
		window.addEventListener("keydown", onKeyDown, { passive: false });
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);

		return () => {
			document.removeEventListener("pointerlockchange", onLockChange);
			window.removeEventListener("mousemove", onMouseMove);
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
			if (document.pointerLockElement === canvasRef.current) {
				document.exitPointerLock?.();
			}
		};
	}, [enterLabyrinth, fireShot, syncHud, togglePause, triggerRadar, triggerReload]);

	// Main 60fps simulation + 3D raycast render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let lastHudPush = 0;

		const moveWithSlide = (
			maze: MazeData,
			x: number,
			y: number,
			dx: number,
			dy: number,
			radius: number,
		): { x: number; y: number } => {
			let nx = x;
			let ny = y;
			if (!isPositionBlocked(maze, x + dx, y, radius)) {
				nx = x + dx;
			}
			if (!isPositionBlocked(maze, nx, y + dy, radius)) {
				ny = y + dy;
			}
			return { x: nx, y: ny };
		};

		const stepSim = (dt: number) => {
			const s = simRef.current;
			s.clock += dt;
			s.recoil = Math.max(0, s.recoil - dt * 8.5);
			s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 15);
			s.hurtFlash = Math.max(0, s.hurtFlash - dt * 2.6);
			s.fireCooldown = Math.max(0, s.fireCooldown - dt);
			s.hitMarker.timer = Math.max(0, s.hitMarker.timer - dt);

			if (s.bannerTimer > 0) {
				s.bannerTimer = Math.max(0, s.bannerTimer - dt);
				if (s.bannerTimer === 0) {
					s.banner = null;
				}
			}

			// Age wall decals, tracers, and 3D sparks
			for (let i = s.decals.length - 1; i >= 0; i -= 1) {
				s.decals[i].age += dt;
				if (s.decals[i].age >= s.decals[i].maxAge) {
					s.decals.splice(i, 1);
				}
			}
			for (let i = s.tracers.length - 1; i >= 0; i -= 1) {
				s.tracers[i].life -= dt;
				if (s.tracers[i].life <= 0) s.tracers.splice(i, 1);
			}
			for (let i = s.sparks.length - 1; i >= 0; i -= 1) {
				const sp = s.sparks[i];
				sp.x += sp.vx * dt;
				sp.y += sp.vy * dt;
				sp.z = clamp(sp.z + sp.vz * dt, 0.05, 0.98);
				sp.vz += 5.5 * dt; // gravity downward (+z is down in wall ratio)
				sp.life -= dt;
				if (sp.life <= 0) s.sparks.splice(i, 1);
			}

			if (s.phase === "floorClear") {
				s.floorClearTimer -= dt;
				if (s.floorClearTimer <= 0) {
					const nextFloor = s.floor + 1;
					const nextSeed = (s.seed * 1_664_525 + nextFloor * 997) >>> 0;
					simRef.current = createFloorState(
						nextFloor,
						nextSeed,
						s.score,
						s.bestScore,
						s.totalShardsRun,
						s.hp,
						"playing",
					);
					showBanner(`Floor ${nextFloor} · ${simRef.current.theme.name}`, 2.2);
					syncHud();
				}
				return;
			}

			if (s.phase !== "playing") return;

			// Reload timer
			if (s.reloading) {
				s.reloadTimer = Math.max(0, s.reloadTimer - dt);
				if (s.reloadTimer === 0) {
					s.reloading = false;
					s.ammo = s.magSize;
				}
			}

			// Radar timers
			if (s.radarCooldown > 0) {
				s.radarCooldown = Math.max(0, s.radarCooldown - dt);
			}
			if (s.radarPulse > 0) {
				s.radarPulse += dt * 11;
				if (s.radarPulse > RADAR_RANGE) {
					s.radarPulse = 0;
				}
			}

			// Hold-to-fire support (mouse button or mobile fire button)
			if (fireHeldRef.current && s.fireCooldown <= 0 && !s.reloading) {
				fireShot();
			}

			// Player movement (WASD + Arrow keys + Mobile thumbstick)
			const keys = keysRef.current;
			let fwd =
				(keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
				(keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) +
				touchMoveRef.current.y;
			let strafe =
				(keys.has("KeyD") ? 1 : 0) -
				(keys.has("KeyA") ? 1 : 0) +
				touchMoveRef.current.x;

			// Keyboard turn with ArrowLeft / ArrowRight
			const keyTurn =
				(keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
			if (keyTurn !== 0) {
				s.playerAngle = wrapAngle(s.playerAngle + keyTurn * 2.2 * dt);
			}

			const mag = Math.hypot(fwd, strafe);
			if (mag > 1) {
				fwd /= mag;
				strafe /= mag;
			}

			const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1.24 : 1;
			const moveSpeed =
				(3.25 + Math.min(0.75, s.totalShardsRun * 0.08)) * sprint;

			if (mag > 0.04) {
				const cosA = Math.cos(s.playerAngle);
				const sinA = Math.sin(s.playerAngle);
				const dx = (cosA * fwd - sinA * strafe) * moveSpeed * dt;
				const dy = (sinA * fwd + cosA * strafe) * moveSpeed * dt;
				const next = moveWithSlide(
					s.maze,
					s.playerX,
					s.playerY,
					dx,
					dy,
					PLAYER_RADIUS,
				);
				s.playerX = next.x;
				s.playerY = next.y;
				s.walkBob += dt * (sprint > 1 ? 12 : 9) * Math.min(1, mag);
				revealAround(s.maze, s.playerX, s.playerY, 3.8);
			}

			// Collect pickups
			for (const p of s.pickups) {
				if (p.collected) continue;
				if (dist2D(s.playerX, s.playerY, p.x, p.y) > PICKUP_RADIUS) continue;

				p.collected = true;
				if (p.kind === "medkit") {
					s.hp = Math.min(s.maxHp, s.hp + 2);
					s.score += 75;
					playPickupSound(soundRef.current, true);
					showBanner("Medkit · +2 HP", 1.5);
				} else {
					s.totalShardsRun += 1;
					s.score += 150;
					s.timeLeft = Math.min(150, s.timeLeft + 12);
					s.maxHp = clamp(6 + Math.floor(s.totalShardsRun / 4), 6, 9);
					s.hp = Math.min(s.maxHp, s.hp + 1);
					const nextMag = clamp(6 + Math.floor(s.totalShardsRun / 2), 6, 12);
					const magUp = nextMag > s.magSize;
					s.magSize = nextMag;
					s.ammo = Math.min(s.magSize, s.ammo + 2);
					s.reloadDuration = clamp(1.15 - s.totalShardsRun * 0.04, 0.62, 1.15);
					playPickupSound(soundRef.current, false);

					const remainingShards = s.pickups.filter(
						(item) => item.kind === "shard" && !item.collected,
					).length;
					if (remainingShards === 0 && !s.fullClearAwarded) {
						s.fullClearAwarded = true;
						s.score += 400;
						showBanner("All Shards Collected! +400 Bonus", 2.4);
					} else {
						showBanner(
							magUp
								? "Energy Shard · +12s · Mag Upgraded!"
								: "Energy Shard · +12s · +1 HP",
							1.8,
						);
					}
				}
				if (s.score > s.bestScore) {
					s.bestScore = s.score;
					saveBestScore(s.bestScore);
				}
				syncHud();
			}

			// Update enemies (patrol + BFS chase + telegraphed melee & Wraith plasma bolts!)
			const playerCell = worldToCell(s.maze, s.playerX, s.playerY);
			const bfs = computeBfsDistances(
				s.maze.cells,
				s.maze.cols,
				s.maze.rows,
				playerCell,
			);

			for (const enemy of s.enemies) {
				if (enemy.hp <= 0) continue;
				enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
				enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);

				const dToPlayer = dist2D(enemy.x, enemy.y, s.playerX, s.playerY);
				const seesPlayer =
					dToPlayer <= 11.5 &&
					hasLineOfSight(s.maze, enemy.x, enemy.y, s.playerX, s.playerY);

				if (seesPlayer) {
					enemy.alert = true;
					enemy.lostTimer = 5.5;
					enemy.revealedUntil = Math.max(enemy.revealedUntil, s.clock + 1.2);
				} else if (enemy.alert) {
					enemy.lostTimer = Math.max(0, enemy.lostTimer - dt);
					if (enemy.lostTimer === 0) {
						enemy.alert = false;
						enemy.windupTimer = 0;
					}
				}

				// Active telegraphed attack wind-up
				if (enemy.windupTimer > 0) {
					enemy.windupTimer -= dt;
					if (enemy.windupTimer <= 0) {
						if (enemy.kind === "wraith" && seesPlayer) {
							const a = Math.atan2(s.playerY - enemy.y, s.playerX - enemy.x);
							const pSpd = 5.4 + s.floor * 0.2;
							s.projectiles.push({
								id: s.nextProjId++,
								fromPlayer: false,
								x: enemy.x + Math.cos(a) * 0.35,
								y: enemy.y + Math.sin(a) * 0.35,
								vx: Math.cos(a) * pSpd,
								vy: Math.sin(a) * pSpd,
								color: "#e879f9",
								life: 2.8,
							});
							enemy.attackCooldown = 1.65;
						} else if (dToPlayer <= 1.2) {
							const dmg = enemy.kind === "brute" ? 2 : 1;
							s.hp = Math.max(0, s.hp - dmg);
							s.hurtFlash = 1;
							playHurtSound(soundRef.current);
							enemy.attackCooldown = 1.15;
							syncHud();
						}
					}
					continue;
				}

				if (enemy.alert) {
					// Wraith prefers ranged plasma fire at medium distance
					if (
						enemy.kind === "wraith" &&
						seesPlayer &&
						dToPlayer >= 2.2 &&
						dToPlayer <= 8.5 &&
						enemy.attackCooldown <= 0
					) {
						enemy.windupTimer = 0.42;
						continue;
					}

					// Melee strike windup when close
					if (dToPlayer <= 0.95 && enemy.attackCooldown <= 0) {
						enemy.windupTimer = 0.32;
						continue;
					}

					// Move toward player (direct if LOS, else next BFS cell)
					let targetX = s.playerX;
					let targetY = s.playerY;
					if (!seesPlayer) {
						const curCell = worldToCell(s.maze, enemy.x, enemy.y);
						const cx = curCell % s.maze.cols;
						const cy = Math.floor(curCell / s.maze.cols);
						const cell = s.maze.cells[curCell];
						let bestCell = curCell;
						let bestD = bfs[curCell];
						const nbrs: ReadonlyArray<{ idx: number; open: boolean }> = [
							{ idx: cellIdx(cx, cy - 1, s.maze.cols, s.maze.rows), open: !cell.walls[0] },
							{ idx: cellIdx(cx + 1, cy, s.maze.cols, s.maze.rows), open: !cell.walls[1] },
							{ idx: cellIdx(cx, cy + 1, s.maze.cols, s.maze.rows), open: !cell.walls[2] },
							{ idx: cellIdx(cx - 1, cy, s.maze.cols, s.maze.rows), open: !cell.walls[3] },
						];
						for (const n of nbrs) {
							if (n.open && n.idx >= 0 && bfs[n.idx] >= 0 && bfs[n.idx] < bestD) {
								bestD = bfs[n.idx];
								bestCell = n.idx;
							}
						}
						targetX = cellCenter(bestCell % s.maze.cols);
						targetY = cellCenter(Math.floor(bestCell / s.maze.cols));
					}

					// Wraith stops advancing once in comfortable shooting range
					if (enemy.kind === "wraith" && seesPlayer && dToPlayer < 4.0) {
						continue;
					}

					const dx = targetX - enemy.x;
					const dy = targetY - enemy.y;
					const d = Math.hypot(dx, dy) || 1;
					const step = enemy.speed * dt;
					const next = moveWithSlide(
						s.maze,
						enemy.x,
						enemy.y,
						(dx / d) * step,
						(dy / d) * step,
						ENEMY_RADIUS,
					);
					enemy.x = next.x;
					enemy.y = next.y;
				} else {
					// Gentle corridor patrol when not alerted
					if (
						!enemy.patrolTarget ||
						dist2D(enemy.x, enemy.y, enemy.patrolTarget.x, enemy.patrolTarget.y) <
							0.35
					) {
						const curCell = worldToCell(s.maze, enemy.x, enemy.y);
						const cx = curCell % s.maze.cols;
						const cy = Math.floor(curCell / s.maze.cols);
						const cell = s.maze.cells[curCell];
						const openNeighbors = [
							{ idx: cellIdx(cx, cy - 1, s.maze.cols, s.maze.rows), open: !cell.walls[0] },
							{ idx: cellIdx(cx + 1, cy, s.maze.cols, s.maze.rows), open: !cell.walls[1] },
							{ idx: cellIdx(cx, cy + 1, s.maze.cols, s.maze.rows), open: !cell.walls[2] },
							{ idx: cellIdx(cx - 1, cy, s.maze.cols, s.maze.rows), open: !cell.walls[3] },
						].filter((n) => n.open && n.idx >= 0);

						if (openNeighbors.length > 0) {
							const pick =
								openNeighbors[Math.floor(Math.random() * openNeighbors.length)];
							enemy.patrolTarget = {
								x: cellCenter(pick.idx % s.maze.cols),
								y: cellCenter(Math.floor(pick.idx / s.maze.cols)),
							};
						}
					}

					if (enemy.patrolTarget) {
						const dx = enemy.patrolTarget.x - enemy.x;
						const dy = enemy.patrolTarget.y - enemy.y;
						const d = Math.hypot(dx, dy) || 1;
						const step = enemy.speed * 0.45 * dt;
						const next = moveWithSlide(
							s.maze,
							enemy.x,
							enemy.y,
							(dx / d) * step,
							(dy / d) * step,
							ENEMY_RADIUS,
						);
						enemy.x = next.x;
						enemy.y = next.y;
					}
				}
			}

			// Update enemy plasma projectiles
			for (let i = s.projectiles.length - 1; i >= 0; i -= 1) {
				const proj = s.projectiles[i];
				proj.x += proj.vx * dt;
				proj.y += proj.vy * dt;
				proj.life -= dt;

				// Emit crisp trailing eldritch ember sparks along projectile flight
				if (Math.random() < 0.45 && s.sparks.length < 90) {
					s.sparks.push({
						x: proj.x + (Math.random() - 0.5) * 0.08,
						y: proj.y + (Math.random() - 0.5) * 0.08,
						z: 0.48 + (Math.random() - 0.5) * 0.06,
						vx: (Math.random() - 0.5) * 0.45,
						vy: (Math.random() - 0.5) * 0.45,
						vz: -0.35 + (Math.random() - 0.5) * 0.5,
						color: Math.random() < 0.4 ? "#fde047" : "#f0abfc",
						life: 0.16,
						maxLife: 0.16,
						size: 1.9,
					});
				}

				if (
					proj.life <= 0 ||
					readGrid(s.maze, Math.floor(proj.x), Math.floor(proj.y)) !== 0
				) {
					s.projectiles.splice(i, 1);
					continue;
				}

				if (dist2D(proj.x, proj.y, s.playerX, s.playerY) <= 0.42) {
					s.projectiles.splice(i, 1);
					s.hp = Math.max(0, s.hp - 1);
					s.hurtFlash = 1;
					playHurtSound(soundRef.current);
					syncHud();
				}
			}

			// Countdown timer & win/loss checks
			s.timeLeft = Math.max(0, s.timeLeft - dt);

			if (s.hp <= 0) {
				s.phase = "gameover";
				s.endReason = "death";
				fireHeldRef.current = false;
				if (document.pointerLockElement === canvasRef.current) {
					document.exitPointerLock?.();
				}
				syncHud();
			} else if (dist2D(s.playerX, s.playerY, s.maze.goal.x, s.maze.goal.y) <= GOAL_RADIUS) {
				const timeBonus = Math.round(s.timeLeft * 8);
				const floorBonus = 300 + s.floor * 100 + timeBonus;
				s.score += floorBonus;
				if (s.score > s.bestScore) {
					s.bestScore = s.score;
					saveBestScore(s.bestScore);
				}
				s.phase = "floorClear";
				s.floorClearTimer = 1.4;
				playPortalSound(soundRef.current);
				showBanner(`Floor ${s.floor} Cleared! +${floorBonus}`, 1.4);
				syncHud();
			} else if (s.timeLeft <= 0) {
				s.phase = "gameover";
				s.endReason = "time";
				fireHeldRef.current = false;
				if (document.pointerLockElement === canvasRef.current) {
					document.exitPointerLock?.();
				}
				syncHud();
			}
		};

		const renderLoop = (now: number) => {
			const dt = Math.min(MAX_DT, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			stepSim(dt);

			const s = simRef.current;
			const vp = viewportRef.current;

			// Determine if crosshair is currently over a visible enemy (for reactive crosshair tint)
			let aimingAtEnemy = false;
			if (s.phase === "playing") {
				const cosA = Math.cos(s.playerAngle);
				const sinA = Math.sin(s.playerAngle);
				const wallDist = castRay(
					s.maze,
					s.playerX,
					s.playerY,
					s.playerAngle,
					s.playerAngle,
				).distance;
				for (const e of s.enemies) {
					if (e.hp <= 0) continue;
					const dx = e.x - s.playerX;
					const dy = e.y - s.playerY;
					const along = dx * cosA + dy * sinA;
					if (along <= 0.1 || along >= wallDist) continue;
					const perp = Math.abs(dx * sinA - dy * cosA);
					if (perp <= (e.kind === "brute" ? 0.44 : 0.36)) {
						aimingAtEnemy = true;
						break;
					}
				}
			}

			renderLabyrinthFrame({
				ctx,
				width: vp.width,
				height: vp.height,
				dpr: vp.dpr,
				clock: s.clock,
				maze: s.maze,
				theme: s.theme,
				playerX: s.playerX,
				playerY: s.playerY,
				playerAngle: s.playerAngle,
				playerPitch: s.playerPitch,
				walkBob: s.walkBob,
				enemies: s.enemies,
				pickups: s.pickups,
				projectiles: s.projectiles,
				decals: s.decals,
				sparks: s.sparks,
				tracers: s.tracers,
				ammo: s.ammo,
				magSize: s.magSize,
				reloading: s.reloading,
				reloadProgress:
					s.reloading && s.reloadDuration > 0
						? clamp(1 - s.reloadTimer / s.reloadDuration, 0, 1)
						: 0,
				recoil: s.recoil,
				muzzleFlash: s.muzzleFlash,
				hurtFlash: s.hurtFlash,
				hitMarker: s.hitMarker,
				aimingAtEnemy,
				radarPulse: s.radarPulse,
				radarMaxRange: RADAR_RANGE,
				playing: s.phase === "playing",
				showMinimap: s.phase === "playing" || s.phase === "floorClear",
			});

			if (now - lastHudPush > 90) {
				lastHudPush = now;
				syncHud();
			}

			rafId = window.requestAnimationFrame(renderLoop);
		};

		rafId = window.requestAnimationFrame(renderLoop);
		return () => window.cancelAnimationFrame(rafId);
	}, [fireShot, showBanner, syncHud]);

	// Canvas pointer handlers (Desktop Pointer Lock OR drag-to-look + click-to-shoot, Mobile touch-look!)
	const handleCanvasPointerDown = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		const s = simRef.current;
		if (s.phase !== "playing") return;

		if (event.pointerType === "mouse") {
			if (event.button !== 0) return;
			if (pointerLockedRef.current) {
				fireHeldRef.current = true;
				fireShot();
				return;
			}
			// Try requesting pointer lock on desktop mouse; also allow drag-to-look seamlessly if declined
			try {
				const lockPromise = event.currentTarget.requestPointerLock?.() as
					| Promise<void>
					| undefined;
				if (lockPromise && typeof lockPromise.catch === "function") {
					void lockPromise.catch(() => {});
				}
			} catch {
				// Pointer lock unavailable; drag fallback works smoothly below
			}
			event.currentTarget.setPointerCapture(event.pointerId);
			lookDragRef.current = {
				active: true,
				pointerId: event.pointerId,
				lastX: event.clientX,
				lastY: event.clientY,
				movedPx: 0,
			};
			return;
		}

		// Touch look-around anywhere on canvas
		event.currentTarget.setPointerCapture(event.pointerId);
		lookDragRef.current = {
			active: true,
			pointerId: event.pointerId,
			lastX: event.clientX,
			lastY: event.clientY,
			movedPx: 0,
		};
	};

	const handleCanvasPointerMove = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		const drag = lookDragRef.current;
		if (!drag.active || drag.pointerId !== event.pointerId) return;
		if (pointerLockedRef.current) return;

		const dx = event.clientX - drag.lastX;
		const dy = event.clientY - drag.lastY;
		drag.lastX = event.clientX;
		drag.lastY = event.clientY;
		drag.movedPx += Math.hypot(dx, dy);

		const s = simRef.current;
		if (s.phase !== "playing") return;
		const sens = sensRef.current * (event.pointerType === "touch" ? 1.45 : 1.15);
		s.playerAngle = wrapAngle(s.playerAngle + dx * 0.0046 * sens);
		s.playerPitch = clamp(
			s.playerPitch - dy * 0.0028 * sens,
			-LOOK_PITCH_LIMIT,
			LOOK_PITCH_LIMIT,
		);
	};

	const handleCanvasPointerUp = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		if (event.pointerType === "mouse") {
			fireHeldRef.current = false;
		}
		const drag = lookDragRef.current;
		if (drag.active && drag.pointerId === event.pointerId) {
			// A quick tap without dragging fires a shot immediately!
			if (drag.movedPx < 8 && simRef.current.phase === "playing") {
				fireShot();
			}
			drag.active = false;
			drag.pointerId = -1;
		}
	};

	// Mobile virtual left analog thumbstick handlers
	const JOY_RADIUS = 38;
	const handleJoyDown = (event: React.PointerEvent<HTMLDivElement>) => {
		event.stopPropagation();
		event.currentTarget.setPointerCapture(event.pointerId);
		const rect = event.currentTarget.getBoundingClientRect();
		const cx = rect.left + rect.width * 0.5;
		const cy = rect.top + rect.height * 0.5;
		joyRef.current = {
			active: true,
			pointerId: event.pointerId,
			centerX: cx,
			centerY: cy,
		};
		const dx = clamp(event.clientX - cx, -JOY_RADIUS, JOY_RADIUS);
		const dy = clamp(event.clientY - cy, -JOY_RADIUS, JOY_RADIUS);
		touchMoveRef.current = { x: dx / JOY_RADIUS, y: -dy / JOY_RADIUS };
		setJoyKnob({ x: dx, y: dy, active: true });
	};

	const handleJoyMove = (event: React.PointerEvent<HTMLDivElement>) => {
		const joy = joyRef.current;
		if (!joy.active || joy.pointerId !== event.pointerId) return;
		event.stopPropagation();
		let dx = event.clientX - joy.centerX;
		let dy = event.clientY - joy.centerY;
		const d = Math.hypot(dx, dy);
		if (d > JOY_RADIUS) {
			dx = (dx / d) * JOY_RADIUS;
			dy = (dy / d) * JOY_RADIUS;
		}
		touchMoveRef.current = { x: dx / JOY_RADIUS, y: -dy / JOY_RADIUS };
		setJoyKnob({ x: dx, y: dy, active: true });
	};

	const handleJoyEnd = (event: React.PointerEvent<HTMLDivElement>) => {
		if (joyRef.current.pointerId !== event.pointerId) return;
		event.stopPropagation();
		joyRef.current.active = false;
		joyRef.current.pointerId = -1;
		touchMoveRef.current = { x: 0, y: 0 };
		setJoyKnob({ x: 0, y: 0, active: false });
	};

	const handleSensitivityChange = (next: number) => {
		const clamped = clamp(next, MIN_SENS, MAX_SENS);
		sensRef.current = clamped;
		setSensitivity(clamped);
		saveSensitivity(clamped);
	};

	const toggleSound = () => {
		soundRef.current = !soundRef.current;
		setSoundOn(soundRef.current);
	};

	const lowTime = hud.timeLeft <= 15;
	const lowHp = hud.hp <= 2;
	const isRunActive = hud.phase !== "intro";
	const showOverlay =
		hud.phase === "intro" ||
		hud.phase === "paused" ||
		hud.phase === "gameover";

	const hudBtnClass =
		"inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:w-9";

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat">
			{/* Compact DevBlog Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg px-3 py-1.5 @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-2">
					{/* Left stats strip */}
					<div className="flex min-w-0 items-center gap-2.5 overflow-x-auto text-xs [scrollbar-width:none] @[640px]:gap-3.5">
						<span className="inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-purpleContrast/20 px-2 font-mono text-[11px] font-semibold leading-none tabular-nums text-[#c8c0ff]">
							Fl {hud.floor}
						</span>

						<span
							className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums ${
								lowHp ? "text-rose-400" : "text-wheat"
							}`}
							title="Health"
						>
							<FaHeart
								className={`h-3 w-3 ${lowHp ? "text-rose-400" : "text-emerald-400"}`}
								aria-hidden="true"
							/>
							<span>
								{hud.hp}/{hud.maxHp}
							</span>
						</span>

						<span
							className={`shrink-0 font-mono text-xs font-medium tabular-nums ${
								lowTime ? "text-rose-400" : "text-wheat"
							}`}
							title="Time remaining"
						>
							{formatClock(hud.timeLeft)}
						</span>

						<span
							className="hidden shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums text-zinc-300 @[420px]:inline-flex"
							title="Energy shards"
						>
							<FaGem className="h-3 w-3 text-[#a99bff]" aria-hidden="true" />
							<span>
								{hud.shardsCollected}/{hud.shardsTotal}
							</span>
						</span>

						<span className="hidden shrink-0 items-baseline gap-1 text-xs text-zinc-400 @[560px]:inline-flex">
							<span>{hud.reloading ? "Reload" : "Ammo"}</span>
							<strong className="font-mono font-semibold tabular-nums text-wheat">
								{hud.reloading
									? `${Math.round(hud.reloadProgress * 100)}%`
									: `${hud.ammo}/${hud.magSize}`}
							</strong>
						</span>

						<span className="hidden shrink-0 items-baseline gap-1 text-xs text-zinc-400 @[700px]:inline-flex">
							<span>Score</span>
							<strong className="font-mono font-semibold tabular-nums text-wheat">
								{hud.score}
							</strong>
						</span>
					</div>

					{/* Right action controls */}
					<div className="flex shrink-0 items-center gap-1.5">
						<button
							type="button"
							onClick={(e) => {
								e.currentTarget.blur();
								toggleSound();
							}}
							aria-label={soundOn ? "Mute sound" : "Enable sound"}
							className={hudBtnClass}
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

						{isRunActive ? (
							<>
								<button
									type="button"
									onClick={(e) => {
										e.currentTarget.blur();
										togglePause();
									}}
									disabled={hud.phase === "gameover"}
									aria-label={
										hud.phase === "paused" ? "Resume game" : "Pause game"
									}
									className={`${hudBtnClass} disabled:opacity-40`}
								>
									{hud.phase === "paused" ? (
										<FaPlay className="h-3 w-3" aria-hidden="true" />
									) : (
										<FaPause className="h-3 w-3" aria-hidden="true" />
									)}
								</button>

								<button
									type="button"
									onClick={(e) => {
										e.currentTarget.blur();
										startNewRun();
									}}
									aria-label="Restart run"
									className={hudBtnClass}
								>
									<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
								</button>
							</>
						) : null}
					</div>
				</div>
			</div>

			{/* 3D First-Person Raycast Viewport */}
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handleCanvasPointerDown}
					onPointerMove={handleCanvasPointerMove}
					onPointerUp={handleCanvasPointerUp}
					onPointerCancel={handleCanvasPointerUp}
					aria-label="Labyrinth Explorer 3D viewport"
					className="block h-full w-full cursor-crosshair touch-none"
				/>

				{/* Top-left compact exit distance & narrow-screen ammo indicator */}
				{hud.phase === "playing" ? (
					<div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5">
						<span className="inline-flex h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/88 px-2.5 font-mono text-[11px] font-medium leading-none tabular-nums text-emerald-300 backdrop-blur-sm">
							Exit {hud.goalDistance.toFixed(1)}m
						</span>
						<span className="inline-flex h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/88 px-2.5 font-mono text-[11px] font-medium leading-none tabular-nums text-zinc-300 backdrop-blur-sm @[560px]:hidden">
							{hud.reloading
								? `Reload ${Math.round(hud.reloadProgress * 100)}%`
								: `Ammo ${hud.ammo}/${hud.magSize}`}
						</span>
					</div>
				) : null}

				{/* Event toast banner (below minimap on narrow phones, top-center on wider viewports) */}
				{hud.banner && hud.phase === "playing" ? (
					<div className="pointer-events-none absolute inset-x-4 top-28 flex justify-center @[560px]:inset-x-36 @[560px]:top-3">
						<span className="inline-flex min-h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/92 px-3 py-1 text-center text-xs font-medium leading-4 text-wheat shadow-lg backdrop-blur-sm">
							{hud.banner}
						</span>
					</div>
				) : null}

				{/* Mobile / Touch Dual-Thumb Controls (visible < 1024px during active play) */}
				{hud.phase === "playing" ? (
					<>
						{/* Left Virtual Analog Movement Thumbstick */}
						<div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-3.5 z-20 @[1024px]:hidden">
							<div
								onPointerDown={handleJoyDown}
								onPointerMove={handleJoyMove}
								onPointerUp={handleJoyEnd}
								onPointerCancel={handleJoyEnd}
								aria-label="Movement joystick"
								className="relative flex h-26 w-26 touch-none items-center justify-center rounded-full border border-zinc-700/80 bg-lessDarkBg/65 backdrop-blur-xs"
							>
								<div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-zinc-600/45" />
								<div
									className={`pointer-events-none h-11 w-11 rounded-full border shadow-lg transition-colors ${
										joyKnob.active
											? "border-[#a99bff] bg-purpleContrast/70"
											: "border-zinc-500/70 bg-greyBg/85"
									}`}
									style={{
										transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
									}}
								/>
							</div>
						</div>

						{/* Right Touch Action Cluster: FIRE + Reload + Radar (all >= 44x44px) */}
						<div className="absolute right-3.5 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex items-end gap-2 @[1024px]:hidden">
							<div className="flex flex-col gap-2">
								<button
									type="button"
									aria-label="Sonar radar"
									disabled={!hud.radarReady}
									onPointerDown={(e) => {
										e.stopPropagation();
										e.preventDefault();
										triggerRadar();
									}}
									className={`inline-flex h-11 w-11 items-center justify-center rounded-full border font-mono text-[11px] font-semibold leading-none backdrop-blur-sm transition active:scale-95 ${
										hud.radarReady
											? "border-[#a99bff]/60 bg-lessDarkBg/90 text-[#c8c0ff]"
											: "border-zinc-800 bg-darkBg/80 text-zinc-500"
									}`}
								>
									{hud.radarReady ? (
										<FaSatelliteDish className="h-4 w-4" aria-hidden="true" />
									) : (
										<span>{Math.ceil(hud.radarCooldown)}s</span>
									)}
								</button>

								<button
									type="button"
									aria-label="Reload weapon"
									onPointerDown={(e) => {
										e.stopPropagation();
										e.preventDefault();
										triggerReload();
									}}
									className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-lessDarkBg/90 font-mono text-xs font-semibold leading-none text-wheat backdrop-blur-sm transition active:scale-95"
								>
									R
								</button>
							</div>

							<button
								type="button"
								aria-label="Fire weapon"
								onPointerDown={(e) => {
									e.stopPropagation();
									e.preventDefault();
									fireHeldRef.current = true;
									fireShot();
								}}
								onPointerUp={(e) => {
									e.stopPropagation();
									fireHeldRef.current = false;
								}}
								onPointerLeave={() => {
									fireHeldRef.current = false;
								}}
								onPointerCancel={() => {
									fireHeldRef.current = false;
								}}
								className="inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#a99bff] bg-purpleContrast/90 text-white shadow-xl shadow-black/50 backdrop-blur-sm transition active:scale-95"
							>
								<FaCrosshairs className="h-6 w-6" aria-hidden="true" />
							</button>
						</div>

						{/* Desktop quiet bottom-left control hints (clear of bottom-right viewmodel) */}
						<div className="pointer-events-none absolute bottom-3 left-3 hidden @[1024px]:flex">
							<div className="inline-flex h-7 items-center gap-2.5 rounded-lg border border-zinc-800 bg-lessDarkBg/85 px-3 text-[11px] leading-none text-zinc-400 backdrop-blur-sm">
								<span>
									<span className="font-mono text-zinc-200">WASD</span> move
								</span>
								<span className="text-zinc-600">·</span>
								<span>
									{hud.pointerLocked
										? "Mouse aim · Click fire"
										: "Click to lock aim"}
								</span>
								<span className="text-zinc-600">·</span>
								<span>
									<span className="font-mono text-zinc-200">R</span> reload
								</span>
								<span className="text-zinc-600">·</span>
								<span className={hud.radarReady ? "text-[#c8c0ff]" : "text-zinc-500"}>
									<span className="font-mono">Q</span> radar{" "}
									{hud.radarReady ? "ready" : `${Math.ceil(hud.radarCooldown)}s`}
								</span>
							</div>
						</div>
					</>
				) : null}

				{/* Start / Pause / Game Over Overlay */}
				{showOverlay ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-darkBg/65 p-3 backdrop-blur-[2px]">
						<div className="flex max-h-full w-full max-w-sm flex-col overflow-y-auto rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/70 [@media(max-height:460px)]:max-w-md [@media(max-height:460px)]:p-3.5">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat [@media(max-height:460px)]:text-lg">
								{hud.phase === "intro"
									? "Labyrinth Explorer"
									: hud.phase === "paused"
										? "Paused"
										: hud.endReason === "time"
											? "Time Expired"
											: "Overwhelmed"}
							</h3>

							{hud.phase === "intro" ? (
								<>
									<p className="mt-2 text-xs leading-relaxed text-zinc-400 [@media(max-height:460px)]:hidden">
										Collect Energy Shards for permanent upgrades, clear
										patrolling sentinels, and reach the exit portal before time
										runs out.
									</p>
									{hud.bestScore > 0 ? (
										<p className="mt-2 font-mono text-xs tabular-nums text-[#a99bff]">
											Best score {hud.bestScore}
										</p>
									) : null}
								</>
							) : (
								<div className="mt-3.5 grid grid-cols-3 gap-2">
									<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-2 py-2">
										<div className="text-[11px] text-zinc-400">Score</div>
										<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
											{hud.score}
										</div>
									</div>
									<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-2 py-2">
										<div className="text-[11px] text-zinc-400">Floor</div>
										<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
											{hud.floor}
										</div>
									</div>
									<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-2 py-2">
										<div className="text-[11px] text-zinc-400">Shards</div>
										<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
											{hud.totalShardsRun}
										</div>
									</div>
								</div>
							)}

							{/* Look sensitivity slider */}
							<div className="mt-3.5 flex items-center gap-3 rounded-[10px] border border-zinc-800 bg-darkBg px-3 py-1 [@media(max-height:460px)]:mt-2">
								<span className="shrink-0 text-xs font-medium text-zinc-400">
									Sensitivity
								</span>
								<input
									type="range"
									aria-label="Look sensitivity"
									min={MIN_SENS}
									max={MAX_SENS}
									step={0.05}
									value={sensitivity}
									onChange={(e) =>
										handleSensitivityChange(Number.parseFloat(e.target.value))
									}
									className="h-11 min-w-0 flex-1 cursor-pointer accent-[#a99bff] @[640px]:h-8"
								/>
								<span className="w-10 text-right font-mono text-xs font-semibold tabular-nums text-wheat">
									{Math.round(sensitivity * 100)}%
								</span>
							</div>

							<div className="mt-4 flex items-center justify-center gap-2 [@media(max-height:460px)]:mt-2.5">
								<button
									type="button"
									onClick={enterLabyrinth}
									className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-5 text-sm font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>
										{hud.phase === "intro"
											? "Enter Labyrinth"
											: hud.phase === "paused"
												? "Resume"
												: "New Run"}
									</span>
								</button>

								{hud.phase === "paused" ? (
									<button
										type="button"
										onClick={startNewRun}
										className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg px-4 text-sm font-medium leading-none text-wheat transition-colors hover:border-zinc-700 hover:bg-greyBg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
									>
										<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
										<span>Restart</span>
									</button>
								) : null}
							</div>

							<p className="mt-3 text-[11px] leading-snug text-zinc-500 [@media(max-height:460px)]:hidden">
								<span className="hidden @[1024px]:inline">
									<span className="font-mono text-zinc-400">WASD</span> move ·
									Click aim &amp; fire ·{" "}
									<span className="font-mono text-zinc-400">R</span> reload ·{" "}
									<span className="font-mono text-zinc-400">Q</span> radar
								</span>
								<span className="@[1024px]:hidden">
									Left stick moves · Drag screen to look · Tap Fire
								</span>
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
