import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaCrown,
	FaHeart,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSkull,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playBoltSound,
	playBossHornSound,
	playChestSound,
	playGemSound,
	playHurtSound,
	playLevelUpSound,
	playLightningSound,
	playNovaSound,
} from "./audio";
import {
	type BladePos,
	type TouchStickVisual,
	renderSurvivalWorld,
} from "./renderer";
import {
	BASE_MAX_HP,
	PASSIVE_IDS,
	SKILL_DEFS,
	WEAPON_IDS,
	buildDraftChoices,
	getArcBoltStats,
	getAstralMagnetStats,
	getBlightFlaskStats,
	getFocusLensStats,
	getFrostNovaStats,
	getPhantomDaggersStats,
	getSolarBladesStats,
	getStormCoilStats,
	getSwiftBootsStats,
	getVitalHeartStats,
	xpRequiredForLevel,
} from "./skills";
import { getSkillIconCanvas } from "./skillIcons";
import { getSurvivalAtlas } from "./sprites";
import {
	BEST_SCORE_KEY,
	type DraftChoice,
	type EnemyKind,
	type EnemyState,
	type FloatingText,
	type GamePhase,
	type GroundPool,
	type HudSnapshot,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PlayerState,
	type Projectile,
	type ScorchMark,
	type SkillId,
	TAU,
	type Vec2,
	type WorldPickup,
	type XpGem,
	clamp,
} from "./types";

const MAX_DT = 0.05;
const SPATIAL_CELL = 64;
const MAX_ENEMIES = 115;
const MAX_PARTICLES = 220;
const MAX_SCORCHES = 48;
const MAX_TEXTS = 60;
const MAX_GEMS = 150;
const BOSS_INTERVALS = [75, 155, 230, 300] as const;

type SimState = {
	phase: GamePhase;
	elapsed: number;
	clock: number;
	endless: boolean;
	victoryTriggered: boolean;
	player: PlayerState;
	skills: Partial<Record<SkillId, number>>;
	draftChoices: DraftChoice[];
	pendingLevelUps: number;
	enemies: EnemyState[];
	projectiles: Projectile[];
	pools: GroundPool[];
	lightnings: LightningBolt[];
	novas: NovaWave[];
	gems: XpGem[];
	pickups: WorldPickup[];
	particles: Particle[];
	scorches: ScorchMark[];
	texts: FloatingText[];
	// Weapon timers
	boltTimer: number;
	stormTimer: number;
	novaTimer: number;
	flaskTimer: number;
	daggerTimer: number;
	bladeAngle: number;
	// Wave director
	spawnAcc: number;
	ringTimer: number;
	nextBossIdx: number;
	nextEndlessBossAt: number;
	// Camera & screen shake
	camX: number;
	camY: number;
	shakeTime: number;
	shakeMag: number;
	// IDs & banner
	nextId: number;
	bestScore: number;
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
		// Ignore storage errors
	}
}

function formatTimer(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${s.toString().padStart(2, "0")}`;
}

function waveTitleForTime(elapsed: number): string {
	if (elapsed < 45) return "Wave 1 · First Swarm";
	if (elapsed < 105) return "Wave 2 · Pack Hunt";
	if (elapsed < 180) return "Wave 3 · Cult & Iron";
	if (elapsed < 300) return "Wave 4 · Abyssal Tide";
	return "Endless Onslaught";
}

function createInitialSim(bestScore: number, phase: GamePhase): SimState {
	return {
		phase,
		elapsed: 0,
		clock: 0,
		endless: false,
		victoryTriggered: false,
		player: {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			facingAngle: 0,
			facingX: 1,
			leanAngle: 0,
			stepDustAcc: 0,
			radius: 15,
			hp: BASE_MAX_HP,
			maxHp: BASE_MAX_HP,
			invulnTimer: 0,
			hurtFlash: 0,
			walkCycle: 0,
			xp: 0,
			xpToNext: xpRequiredForLevel(1),
			level: 1,
			kills: 0,
			score: 0,
			regenAcc: 0,
		},
		skills: { arcBolt: 1 },
		draftChoices: [],
		pendingLevelUps: 0,
		enemies: [],
		projectiles: [],
		pools: [],
		lightnings: [],
		novas: [],
		gems: [],
		pickups: [],
		particles: [],
		scorches: [],
		texts: [],
		boltTimer: 0.25,
		stormTimer: 0.8,
		novaTimer: 1.2,
		flaskTimer: 1.0,
		daggerTimer: 0.6,
		bladeAngle: 0,
		spawnAcc: 0,
		ringTimer: 48,
		nextBossIdx: 0,
		nextEndlessBossAt: 360,
		camX: -320,
		camY: -220,
		shakeTime: 0,
		shakeMag: 0,
		nextId: 1,
		bestScore,
		banner: null,
		bannerTimer: 0,
	};
}

function snapshotHud(s: SimState): HudSnapshot {
	const activeBoss = s.enemies.find((e) => e.kind === "boss");
	return {
		phase: s.phase,
		elapsed: s.elapsed,
		level: s.player.level,
		xp: s.player.xp,
		xpToNext: s.player.xpToNext,
		hp: Math.ceil(s.player.hp),
		maxHp: s.player.maxHp,
		kills: s.player.kills,
		score: s.player.score,
		bestScore: s.bestScore,
		waveLabel: waveTitleForTime(s.elapsed),
		bossHp: activeBoss ? Math.ceil(activeBoss.hp) : 0,
		bossMaxHp: activeBoss ? activeBoss.maxHp : 0,
		bossName: activeBoss ? "Dread Warden" : null,
		skills: { ...s.skills },
		draftChoices: s.draftChoices,
		banner: s.banner,
		endless: s.endless,
	};
}

function HeroEmblem() {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const atlas = getSurvivalAtlas();
		const sprite = atlas.hero.frames[0];
		ctx.clearRect(0, 0, c.width, c.height);
		ctx.imageSmoothingEnabled = false;
		const scale = 2;
		const dw = sprite.width * scale;
		const dh = sprite.height * scale;
		ctx.drawImage(
			sprite,
			Math.round((c.width - dw) * 0.5),
			Math.round((c.height - dh) * 0.5),
			dw,
			dh,
		);
	}, []);
	return (
		<div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-800 bg-darkBg [@media(max-height:460px)]:hidden">
			<canvas
				ref={ref}
				width={44}
				height={44}
				className="h-11 w-11 [image-rendering:pixelated]"
				aria-hidden="true"
			/>
		</div>
	);
}

function SkillPixelIcon({
	id,
	className = "h-8 w-8",
}: {
	id: SkillId;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useLayoutEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const src = getSkillIconCanvas(id);
		ctx.clearRect(0, 0, c.width, c.height);
		if (!src) return;
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(src, 0, 0, c.width, c.height);
	}, [id]);
	return (
		<canvas
			ref={ref}
			width={16}
			height={16}
			aria-hidden="true"
			className={`shrink-0 [image-rendering:pixelated] ${className}`}
		/>
	);
}

export default function SurvivalShooter({
	className = "",
}: {
	className?: string;
}) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const initialBest = useRef(loadBestScore());
	const simRef = useRef<SimState>(createInitialSim(initialBest.current, "intro"));
	const viewportRef = useRef({ width: 640, height: 420, dpr: 1 });
	const soundRef = useRef(true);
	const keysRef = useRef<Set<string>>(new Set());
	const stickRef = useRef<TouchStickVisual & { pointerId: number }>({
		active: false,
		mode: "touch",
		pointerId: -1,
		originX: 0,
		originY: 0,
		curX: 0,
		curY: 0,
		maxRadius: 42,
	});

	const [soundOn, setSoundOn] = useState(true);
	const [hoveredChoiceId, setHoveredChoiceId] = useState<SkillId | null>(null);
	const [hud, setHud] = useState<HudSnapshot>(() => snapshotHud(simRef.current));

	const syncHud = useCallback(() => {
		setHud(snapshotHud(simRef.current));
	}, []);

	const showBanner = useCallback((text: string, duration = 2.2) => {
		simRef.current.banner = text;
		simRef.current.bannerTimer = duration;
	}, []);

	const openNextDraftOrResume = useCallback(() => {
		const s = simRef.current;
		if (s.pendingLevelUps > 0) {
			const choices = buildDraftChoices(s.skills, s.player.level);
			if (choices.length > 0) {
				s.pendingLevelUps -= 1;
				s.draftChoices = choices;
				s.phase = "levelUp";
				playLevelUpSound(soundRef.current);
				syncHud();
				return;
			}
			// All skills maxed: grant bonus heal + score!
			s.pendingLevelUps = 0;
			s.player.hp = Math.min(s.player.maxHp, s.player.hp + 25);
			s.player.score += 250;
			showBanner("Max Mastery · +25 HP & +250 Score!", 2.0);
		}
		s.draftChoices = [];
		s.phase = "playing";
		syncHud();
	}, [showBanner, syncHud]);

	const selectDraftChoice = useCallback(
		(choice: DraftChoice) => {
			const s = simRef.current;
			if (s.phase !== "levelUp") return;

			const prev = s.skills[choice.id] ?? 0;
			const next = Math.min(SKILL_DEFS[choice.id].maxLevel, prev + 1);
			s.skills[choice.id] = next;

			if (choice.id === "vitalHeart") {
				const stats = getVitalHeartStats(next);
				s.player.maxHp = stats.maxHp;
				s.player.hp = Math.min(s.player.maxHp, s.player.hp + stats.instantHeal);
			}

			setHoveredChoiceId(null);
			showBanner(
				`${SKILL_DEFS[choice.id].name} Lv ${next}${next === 5 ? " · MAX!" : ""}`,
				1.8,
			);
			openNextDraftOrResume();
		},
		[openNextDraftOrResume, showBanner],
	);

	const startNewRun = useCallback(() => {
		const next = createInitialSim(simRef.current.bestScore, "playing");
		const vp = viewportRef.current;
		next.camX = -vp.width * 0.5;
		next.camY = -vp.height * 0.5;

		// Opening welcoming ring so action starts cleanly without boxing the player in
		const openCount = 6;
		const openRadius = clamp(Math.min(vp.width, vp.height) * 0.48, 210, 290);
		for (let i = 0; i < openCount; i += 1) {
			const a = (i / openCount) * TAU + (Math.random() - 0.5) * 0.25;
			const kind: EnemyKind = i % 3 === 0 ? "ghoul" : "swarmer";
			next.enemies.push({
				id: next.nextId++,
				kind,
				x: Math.cos(a) * openRadius,
				y: Math.sin(a) * openRadius,
				vx: 0,
				vy: 0,
				kbX: 0,
				kbY: 0,
				radius: kind === "ghoul" ? 14 : 11,
				hp: kind === "ghoul" ? 24 : 12,
				maxHp: kind === "ghoul" ? 24 : 12,
				speed: kind === "ghoul" ? 66 : 88,
				damage: kind === "ghoul" ? 11 : 7,
				xpValue: kind === "ghoul" ? 2 : 1,
				elite: false,
				hitFlash: 0,
				chillTimer: 0,
				animPhase: Math.random() * TAU,
				actionTimer: 2,
				telegraphTimer: 0,
				dashDirX: 0,
				dashDirY: 0,
				dashTime: 0,
				bladeCooldown: 0,
				poolCooldown: 0,
			});
		}

		simRef.current = next;
		stickRef.current.active = false;
		stickRef.current.pointerId = -1;
		showBanner("Wave 1 · First Swarm", 2.0);
		syncHud();
	}, [showBanner, syncHud]);

	const resumeOrStart = useCallback(() => {
		const s = simRef.current;
		if (s.phase === "intro") {
			startNewRun();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			syncHud();
		} else if (s.phase === "victory") {
			s.endless = true;
			s.phase = "playing";
			showBanner("Endless Mode Engaged!", 2.2);
			syncHud();
		} else if (s.phase === "gameover") {
			startNewRun();
		}
	}, [showBanner, startNewRun, syncHud]);

	const togglePause = useCallback(() => {
		const s = simRef.current;
		if (s.phase === "playing") {
			s.phase = "paused";
			syncHud();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			syncHud();
		}
	}, [syncHud]);

	const toggleSound = () => {
		soundRef.current = !soundRef.current;
		setSoundOn(soundRef.current);
	};

	// Sync high-DPI canvas buffer to stage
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

			// Keep camera centered cleanly on player across resizes
			const s = simRef.current;
			s.camX = s.player.x - cssW * 0.5;
			s.camY = s.player.y - cssH * 0.5;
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

	// Keyboard listeners (WASD / Arrows, 1/2/3 for Level-Up Draft, P/Esc Pause)
	useEffect(() => {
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
				["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
					code,
				)
			) {
				event.preventDefault();
			}

			const s = simRef.current;
			if (s.phase === "levelUp") {
				if (key === "1" && s.draftChoices[0]) {
					selectDraftChoice(s.draftChoices[0]);
				} else if (key === "2" && s.draftChoices[1]) {
					selectDraftChoice(s.draftChoices[1]);
				} else if (key === "3" && s.draftChoices[2]) {
					selectDraftChoice(s.draftChoices[2]);
				}
				return;
			}

			if (code === "Space" || code === "Enter") {
				if (s.phase === "intro" || s.phase === "gameover" || s.phase === "paused") {
					resumeOrStart();
				}
				return;
			}

			if (key === "p") {
				togglePause();
			}
		};

		const onKeyUp = (event: KeyboardEvent) => {
			keysRef.current.delete(event.code);
		};

		const onBlur = () => {
			keysRef.current.clear();
			stickRef.current.active = false;
			stickRef.current.pointerId = -1;
		};

		window.addEventListener("keydown", onKeyDown, { passive: false });
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, [resumeOrStart, selectDraftChoice, togglePause]);

	// Main 60fps Vampire-Survivors simulation & render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let lastHudPush = 0;

		const spawnParticles = (
			x: number,
			y: number,
			color: string,
			count: number,
			speed = 110,
		) => {
			const s = simRef.current;
			for (let i = 0; i < count; i += 1) {
				if (s.particles.length >= MAX_PARTICLES) s.particles.shift();
				const a = Math.random() * TAU;
				const spd = (0.35 + Math.random() * 0.9) * speed;
				s.particles.push({
					x,
					y,
					vx: Math.cos(a) * spd,
					vy: Math.sin(a) * spd,
					radius: 2 + Math.random() * 2.6,
					color,
					life: 0.22 + Math.random() * 0.26,
					maxLife: 0.48,
				});
			}
		};

		const addText = (
			x: number,
			y: number,
			text: string,
			color: string,
			crit = false,
		) => {
			const s = simRef.current;
			if (s.texts.length >= MAX_TEXTS) s.texts.shift();
			s.texts.push({
				x: x + (Math.random() - 0.5) * 14,
				y: y - 10,
				vy: crit ? -46 : -34,
				text,
				color,
				crit,
				life: crit ? 0.65 : 0.48,
				maxLife: crit ? 0.65 : 0.48,
			});
		};

		const addShake = (mag: number, duration = 0.14) => {
			const s = simRef.current;
			s.shakeMag = Math.max(s.shakeMag, mag);
			s.shakeTime = Math.max(s.shakeTime, duration);
		};

		const dropXpGem = (x: number, y: number, value: number) => {
			const s = simRef.current;
			const tier: 1 | 2 | 3 = value >= 12 ? 3 : value >= 4 ? 2 : 1;
			s.gems.push({
				id: s.nextId++,
				x,
				y,
				value,
				tier,
				magnetized: false,
				age: 0,
			});

			// Smart gem merging if too many gems accumulate on the floor
			if (s.gems.length > MAX_GEMS) {
				let mergeIdx = -1;
				let farthestD2 = -1;
				for (let i = 0; i < s.gems.length - 1; i += 1) {
					const g = s.gems[i];
					if (g.magnetized) continue;
					const d2 = (g.x - s.player.x) ** 2 + (g.y - s.player.y) ** 2;
					if (d2 > farthestD2) {
						farthestD2 = d2;
						mergeIdx = i;
					}
				}
				if (mergeIdx >= 0) {
					const removed = s.gems.splice(mergeIdx, 1)[0];
					// Absorb value into nearest remaining gem
					let best = s.gems[0];
					let bestD2 = Infinity;
					for (const g of s.gems) {
						const d2 = (g.x - removed.x) ** 2 + (g.y - removed.y) ** 2;
						if (d2 < bestD2) {
							bestD2 = d2;
							best = g;
						}
					}
					if (best) {
						best.value += removed.value;
						best.tier = best.value >= 12 ? 3 : best.value >= 4 ? 2 : 1;
					}
				}
			}
		};

		const spawnEnemyAt = (
			kind: EnemyKind,
			x: number,
			y: number,
			elite = false,
		) => {
			const s = simRef.current;
			if (kind !== "boss" && s.enemies.length >= MAX_ENEMIES) return;

			const timeScale = 1 + s.elapsed / 88;
			const eliteMult = elite ? 2.1 : 1;

			let baseHp = 24;
			let speed = 66;
			let radius = 14;
			let damage = 11;
			let xpValue = 2;

			if (kind === "swarmer") {
				baseHp = 12;
				speed = 88;
				radius = 11;
				damage = 7;
				xpValue = 1;
			} else if (kind === "ghoul") {
				baseHp = 24;
				speed = 66;
				radius = 14;
				damage = 11;
				xpValue = 2;
			} else if (kind === "charger") {
				baseHp = 36;
				speed = 82;
				radius = 15;
				damage = 15;
				xpValue = 4;
			} else if (kind === "spitter") {
				baseHp = 26;
				speed = 62;
				radius = 14;
				damage = 11;
				xpValue = 4;
			} else if (kind === "golem") {
				baseHp = 88;
				speed = 52;
				radius = 20;
				damage = 18;
				xpValue = 7;
			} else if (kind === "boss") {
				baseHp = 340 * (1 + s.elapsed / 78);
				speed = 74;
				radius = 30;
				damage = 22;
				xpValue = 26;
			}

			const maxHp = Math.round(
				kind === "boss" ? baseHp : baseHp * timeScale * eliteMult,
			);
			s.enemies.push({
				id: s.nextId++,
				kind,
				x,
				y,
				vx: 0,
				vy: 0,
				kbX: 0,
				kbY: 0,
				radius: elite ? radius * 1.22 : radius,
				hp: maxHp,
				maxHp,
				speed: speed * (1 + Math.min(0.22, s.elapsed / 520)),
				damage: Math.round(damage * (1 + s.elapsed / 250)),
				xpValue: elite ? xpValue * 3 : xpValue,
				elite,
				hitFlash: 0,
				chillTimer: 0,
				animPhase: Math.random() * TAU,
				actionTimer: kind === "boss" ? 2.4 : 1.5 + Math.random() * 1.5,
				telegraphTimer: 0,
				dashDirX: 0,
				dashDirY: 0,
				dashTime: 0,
				bladeCooldown: 0,
				poolCooldown: 0,
			});
		};

		const spawnOutsideViewport = (kind: EnemyKind, elite = false) => {
			const s = simRef.current;
			const vp = viewportRef.current;
			const halfW = Math.min(vp.width * 0.5 + 36, 490);
			const halfH = Math.min(vp.height * 0.5 + 36, 390);
			const edge = Math.floor(Math.random() * 4);
			let ex = s.player.x;
			let ey = s.player.y;
			if (edge === 0) {
				ex += (Math.random() * 2 - 1) * halfW;
				ey -= halfH;
			} else if (edge === 1) {
				ex += halfW;
				ey += (Math.random() * 2 - 1) * halfH;
			} else if (edge === 2) {
				ex += (Math.random() * 2 - 1) * halfW;
				ey += halfH;
			} else {
				ex -= halfW;
				ey += (Math.random() * 2 - 1) * halfH;
			}
			spawnEnemyAt(kind, ex, ey, elite);
		};

		const damageEnemy = (
			enemy: EnemyState,
			rawDamage: number,
			kbX = 0,
			kbY = 0,
			allowCrit = true,
		) => {
			const s = simRef.current;
			if (enemy.hp <= 0) return;

			const focusStats = getFocusLensStats(s.skills.focusLens ?? 0);
			const isCrit = allowCrit && Math.random() < focusStats.critChance;
			const finalDmg = Math.max(
				1,
				Math.round(rawDamage * focusStats.dmgMult * (isCrit ? 1.8 : 1)),
			);

			enemy.hp -= finalDmg;
			enemy.hitFlash = 0.1;

			const kbResist =
				enemy.kind === "boss" ? 0.06 : enemy.kind === "golem" ? 0.22 : 1;
			enemy.kbX += kbX * kbResist;
			enemy.kbY += kbY * kbResist;

			addText(
				enemy.x,
				enemy.y - enemy.radius * 0.6,
				`${finalDmg}`,
				isCrit ? "#fde047" : "#f8fafc",
				isCrit,
			);

			if (enemy.hp <= 0) {
				s.player.kills += 1;
				const pts =
					enemy.kind === "boss"
						? 800
						: enemy.elite
							? 140
							: enemy.kind === "golem"
								? 60
								: 20;
				s.player.score += pts;
				if (s.player.score > s.bestScore) {
					s.bestScore = s.player.score;
					saveBestScore(s.bestScore);
				}

				const deathColor =
					enemy.kind === "boss"
						? "#d9485b"
						: enemy.kind === "spitter"
							? "#62c96b"
							: enemy.kind === "charger"
								? "#d97a38"
								: enemy.kind === "golem"
									? "#e5b85c"
									: enemy.kind === "ghoul"
										? "#d8d1c2"
										: "#b83649";
				spawnParticles(
					enemy.x,
					enemy.y,
					deathColor,
					enemy.kind === "boss" ? 32 : enemy.elite ? 14 : 7,
					enemy.kind === "boss" ? 210 : 120,
				);

				// Subtle charred/crimson ground mark on the flagstones
				if (s.scorches.length >= MAX_SCORCHES) s.scorches.shift();
				s.scorches.push({
					x: enemy.x,
					y: enemy.y + enemy.radius * 0.55,
					radius: enemy.kind === "boss" ? 24 : enemy.kind === "golem" ? 15 : 9,
					color: enemy.kind === "spitter" ? "#1d3826" : "#24111a",
					life: 9.5,
					maxLife: 9.5,
				});

				dropXpGem(enemy.x, enemy.y, enemy.xpValue);

				// Guaranteed Golden Chest from Bosses & Elites!
				if (enemy.kind === "boss" || enemy.elite) {
					s.pickups.push({
						id: s.nextId++,
						x: enemy.x + 12,
						y: enemy.y,
						kind: "chest",
						age: 0,
					});
					addShake(enemy.kind === "boss" ? 9 : 4, 0.22);

					// Defeating the 5:00 Overlord triggers Victory (with Endless option!)
					if (enemy.kind === "boss" && s.elapsed >= 295 && !s.victoryTriggered) {
						s.victoryTriggered = true;
						s.phase = "victory";
						playChestSound(soundRef.current);
						syncHud();
					}
				} else if (Math.random() < 0.016) {
					s.pickups.push({
						id: s.nextId++,
						x: enemy.x,
						y: enemy.y,
						kind: Math.random() < 0.75 ? "heart" : "magnet",
						age: 0,
					});
				}
			}
		};

		const computeBlades = (s: SimState): BladePos[] => {
			const lv = s.skills.solarBlades ?? 0;
			if (lv <= 0) return [];
			const stats = getSolarBladesStats(lv);
			const out: BladePos[] = [];
			for (let i = 0; i < stats.count; i += 1) {
				const a = s.bladeAngle + (i / stats.count) * TAU;
				out.push({
					x: s.player.x + Math.cos(a) * stats.radius,
					y: s.player.y + Math.sin(a) * stats.radius,
					angle: a,
				});
			}
			return out;
		};

		const stepSim = (dt: number) => {
			const s = simRef.current;
			s.clock += dt;

			if (s.bannerTimer > 0) {
				s.bannerTimer = Math.max(0, s.bannerTimer - dt);
				if (s.bannerTimer === 0) s.banner = null;
			}

			if (s.shakeTime > 0) {
				s.shakeTime = Math.max(0, s.shakeTime - dt);
				if (s.shakeTime === 0) s.shakeMag = 0;
			}

			if (s.phase !== "playing") return;

			s.elapsed += dt;
			const p = s.player;
			p.invulnTimer = Math.max(0, p.invulnTimer - dt);
			p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3.5);

			// Passive HP regen from Vital Heart
			const heartStats = getVitalHeartStats(s.skills.vitalHeart ?? 0);
			if (heartStats.regenPerSec > 0 && p.hp < p.maxHp) {
				p.hp = Math.min(p.maxHp, p.hp + heartStats.regenPerSec * dt);
			}

			// 1. Player Movement (Keyboard WASD/Arrows + Mouse steer-toward-cursor / Touch follow-stick)
			const keys = keysRef.current;
			let moveX =
				(keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
				(keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
			let moveY =
				(keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
				(keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);

			const st = stickRef.current;
			if (st.active && moveX === 0 && moveY === 0) {
				if (st.mode === "mouse") {
					// Steer smoothly toward the held mouse cursor relative to hero screen position
					const heroScreenX = p.x - s.camX;
					const heroScreenY = p.y - s.camY;
					const dx = st.curX - heroScreenX;
					const dy = st.curY - heroScreenY;
					const d = Math.hypot(dx, dy);
					if (d > 12) {
						const scale = clamp((d - 12) / 30, 0.25, 1);
						moveX = (dx / d) * scale;
						moveY = (dy / d) * scale;
					}
				} else {
					// Touch floating follow-stick
					const dx = st.curX - st.originX;
					const dy = st.curY - st.originY;
					const d = Math.hypot(dx, dy);
					if (d > 3) {
						const scale = Math.min(1, d / st.maxRadius);
						moveX = (dx / d) * scale;
						moveY = (dy / d) * scale;
					}
				}
			}

			const mag = Math.hypot(moveX, moveY);
			if (mag > 1) {
				moveX /= mag;
				moveY /= mag;
			}

			const moveSpeed = getSwiftBootsStats(s.skills.swiftBoots ?? 0).moveSpeed;
			const targetVx = moveX * moveSpeed;
			const targetVy = moveY * moveSpeed;
			const accelRate = mag > 0.05 ? 21 : 25;
			const velBlend = 1 - Math.exp(-dt * accelRate);
			p.vx += (targetVx - p.vx) * velBlend;
			p.vy += (targetVy - p.vy) * velBlend;
			if (mag <= 0.05 && Math.hypot(p.vx, p.vy) < 3) {
				p.vx = 0;
				p.vy = 0;
			}

			p.x += p.vx * dt;
			p.y += p.vy * dt;

			const curSpeed = Math.hypot(p.vx, p.vy);
			if (mag > 0.08) {
				p.facingAngle = Math.atan2(moveY, moveX);
				if (Math.abs(moveX) > 0.12) {
					p.facingX = moveX < 0 ? -1 : 1;
				}
			} else if (curSpeed > 18) {
				p.facingAngle = Math.atan2(p.vy, p.vx);
			}

			const targetLean = clamp(p.vx / Math.max(1, moveSpeed), -1, 1) * 0.075;
			p.leanAngle += (targetLean - p.leanAngle) * (1 - Math.exp(-dt * 14));

			if (curSpeed > 16) {
				const speedRatio = clamp(curSpeed / Math.max(1, moveSpeed), 0.25, 1.35);
				p.walkCycle += dt * 11.5 * speedRatio;
				p.stepDustAcc += dt * speedRatio;
				if (p.stepDustAcc >= 0.24) {
					p.stepDustAcc = 0;
					if (s.particles.length >= MAX_PARTICLES) s.particles.shift();
					s.particles.push({
						x: p.x - (p.vx / curSpeed) * 6 + (Math.random() - 0.5) * 6,
						y: p.y + p.radius * 0.85,
						vx: -p.vx * 0.12 + (Math.random() - 0.5) * 18,
						vy: -p.vy * 0.12 - 8 - Math.random() * 10,
						radius: 1.8,
						color: "#5b556b",
						life: 0.24,
						maxLife: 0.24,
					});
				}
			} else {
				p.stepDustAcc = 0;
			}

			// Smooth spring-damped camera follow with subtle directional lead
			const vp = viewportRef.current;
			const leadX = (p.vx / Math.max(1, moveSpeed)) * 16;
			const leadY = (p.vy / Math.max(1, moveSpeed)) * 11;
			const targetCamX = p.x + leadX - vp.width * 0.5;
			const targetCamY = p.y + leadY - vp.height * 0.5;
			const camBlend = 1 - Math.exp(-dt * 10.5);
			s.camX += (targetCamX - s.camX) * camBlend;
			s.camY += (targetCamY - s.camY) * camBlend;

			// 2. Wave Director: fair opening ramp -> escalating mixed packs, Swarm Rings & Bosses
			const spawnRate = clamp(0.95 + s.elapsed * 0.0155, 0.95, 6.2);
			s.spawnAcc += dt * spawnRate;
			while (s.spawnAcc >= 1) {
				s.spawnAcc -= 1;
				const roll = Math.random();
				let kind: EnemyKind = "ghoul";
				if (s.elapsed < 40) {
					kind = roll < 0.55 ? "swarmer" : "ghoul";
				} else if (s.elapsed < 100) {
					if (s.elapsed >= 65 && roll >= 0.88) {
						kind = "spitter";
					} else {
						kind = roll < 0.42 ? "swarmer" : roll < 0.78 ? "ghoul" : "charger";
					}
				} else if (s.elapsed < 190) {
					kind =
						roll < 0.28
							? "swarmer"
							: roll < 0.54
								? "ghoul"
								: roll < 0.74
									? "charger"
									: roll < 0.9
										? "spitter"
										: "golem";
				} else {
					kind =
						roll < 0.22
							? "swarmer"
							: roll < 0.42
								? "ghoul"
								: roll < 0.64
									? "charger"
									: roll < 0.83
										? "spitter"
										: "golem";
				}
				const isElite = s.elapsed > 45 && Math.random() < 0.038;
				spawnOutsideViewport(kind, isElite);
			}

			// Periodic encircling Swarm Ring
			s.ringTimer -= dt;
			if (s.ringTimer <= 0) {
				s.ringTimer = clamp(38 - s.elapsed * 0.04, 22, 38);
				const count = clamp(10 + Math.floor(s.elapsed / 42), 10, 16);
				const ringR = Math.max(vp.width, vp.height) * 0.62 + 45;
				for (let i = 0; i < count; i += 1) {
					const a = (i / count) * TAU;
					spawnEnemyAt(
						"swarmer",
						p.x + Math.cos(a) * ringR,
						p.y + Math.sin(a) * ringR,
					);
				}
				showBanner("Swarm Closing In!", 1.8);
			}

			// Timed Boss Spawns
			const nextBossTime =
				s.nextBossIdx < BOSS_INTERVALS.length
					? BOSS_INTERVALS[s.nextBossIdx]
					: s.nextEndlessBossAt;
			if (s.elapsed >= nextBossTime) {
				if (s.nextBossIdx < BOSS_INTERVALS.length) {
					s.nextBossIdx += 1;
				} else {
					s.nextEndlessBossAt += 65;
				}
				spawnOutsideViewport("boss");
				playBossHornSound(soundRef.current);
				showBanner("Dread Warden Approaches!", 2.6);
				addShake(5, 0.3);
			}

			// 3. Auto-Firing Weapons (using single-source-of-truth stats from skills.ts)
			// 3a. Arc Bolt (nearest enemy auto-aim)
			const boltLv = s.skills.arcBolt ?? 0;
			if (boltLv > 0) {
				s.boltTimer -= dt;
				if (s.boltTimer <= 0 && s.enemies.length > 0) {
					const stats = getArcBoltStats(boltLv);
					let nearest: EnemyState | null = null;
					let bestD2 = 440 * 440;
					for (const e of s.enemies) {
						const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
						if (d2 < bestD2) {
							bestD2 = d2;
							nearest = e;
						}
					}
					if (nearest) {
						s.boltTimer = stats.cooldown;
						const baseAng = Math.atan2(nearest.y - p.y, nearest.x - p.x);
						for (let i = 0; i < stats.count; i += 1) {
							const spread = (i - (stats.count - 1) * 0.5) * 0.14;
							const a = baseAng + spread;
							s.projectiles.push({
								id: s.nextId++,
								fromPlayer: true,
								kind: "bolt",
								x: p.x,
								y: p.y,
								vx: Math.cos(a) * 470,
								vy: Math.sin(a) * 470,
								radius: 6,
								damage: stats.damage,
								pierce: stats.pierce,
								knockback: stats.knockback,
								color: boltLv === 5 ? "#8cd9f0" : "#67c6e3",
								life: 1.15,
								maxLife: 1.15,
								hitIds: new Set(),
							});
						}
						playBoltSound(soundRef.current);
					}
				}
			}

			// 3b. Solar Blades (Orbitals)
			const bladeLv = s.skills.solarBlades ?? 0;
			if (bladeLv > 0) {
				const stats = getSolarBladesStats(bladeLv);
				s.bladeAngle = (s.bladeAngle + stats.rotSpeed * dt) % TAU;
				const blades = computeBlades(s);
				for (const b of blades) {
					for (const e of s.enemies) {
						if (e.hp <= 0 || e.bladeCooldown > 0) continue;
						const dx = e.x - b.x;
						const dy = e.y - b.y;
						const hitR = e.radius + 14;
						if (dx * dx + dy * dy <= hitR * hitR) {
							e.bladeCooldown = stats.hitCooldown;
							const outDist = Math.hypot(e.x - p.x, e.y - p.y) || 1;
							damageEnemy(
								e,
								stats.damage,
								((e.x - p.x) / outDist) * stats.knockback,
								((e.y - p.y) / outDist) * stats.knockback,
							);
							spawnParticles(b.x, b.y, "#e5b85c", 4, 80);
						}
					}
				}
			}

			// 3c. Storm Coil (Chain Lightning)
			const stormLv = s.skills.stormCoil ?? 0;
			if (stormLv > 0) {
				s.stormTimer -= dt;
				if (s.stormTimer <= 0 && s.enemies.length > 0) {
					const stats = getStormCoilStats(stormLv);
					const inRange = s.enemies.filter(
						(e) =>
							e.hp > 0 &&
							(e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= stats.range * stats.range,
					);
					if (inRange.length > 0) {
						s.stormTimer = stats.cooldown;
						for (let arc = 0; arc < stats.arcs; arc += 1) {
							const hitSet = new Set<number>();
							let cur = inRange[Math.floor(Math.random() * inRange.length)];
							const pts: Vec2[] = [{ x: p.x, y: p.y }];

							for (let j = 0; j < stats.jumps && cur; j += 1) {
								hitSet.add(cur.id);
								const prevPt = pts[pts.length - 1];
								const midX = (prevPt.x + cur.x) * 0.5 + (Math.random() - 0.5) * 26;
								const midY = (prevPt.y + cur.y) * 0.5 + (Math.random() - 0.5) * 26;
								pts.push({ x: midX, y: midY }, { x: cur.x, y: cur.y });
								damageEnemy(cur, stats.damage, 0, 0);
								spawnParticles(cur.x, cur.y, "#b794f6", 5, 95);

								let nextTarget: EnemyState | null = null;
								let bestD2 = 175 * 175;
								for (const cand of s.enemies) {
									if (cand.hp <= 0 || hitSet.has(cand.id)) continue;
									const d2 = (cand.x - cur.x) ** 2 + (cand.y - cur.y) ** 2;
									if (d2 < bestD2) {
										bestD2 = d2;
										nextTarget = cand;
									}
								}
								cur = nextTarget as EnemyState;
							}
							s.lightnings.push({ points: pts, life: 0.2, maxLife: 0.2 });
						}
						playLightningSound(soundRef.current);
					}
				}
			}

			// 3d. Frost Nova (Chilling AoE Ring)
			const novaLv = s.skills.frostNova ?? 0;
			if (novaLv > 0) {
				s.novaTimer -= dt;
				if (s.novaTimer <= 0) {
					const stats = getFrostNovaStats(novaLv);
					s.novaTimer = stats.cooldown;

					s.novas.push({
						x: p.x,
						y: p.y,
						radius: 16,
						maxRadius: stats.radius,
						color: "#8cd9f0",
						life: 0.34,
						maxLife: 0.34,
					});
					playNovaSound(soundRef.current);

					for (const e of s.enemies) {
						if (e.hp <= 0) continue;
						const dx = e.x - p.x;
						const dy = e.y - p.y;
						const d = Math.hypot(dx, dy);
						if (d <= stats.radius + e.radius) {
							e.chillTimer = Math.max(e.chillTimer, stats.chillDuration);
							const inv = d > 1 ? 1 / d : 1;
							damageEnemy(
								e,
								stats.damage,
								dx * inv * stats.knockback,
								dy * inv * stats.knockback,
							);
						}
					}
				}
			}

			// 3e. Blight Flask (Arcing AoE DoT Zone)
			const flaskLv = s.skills.blightFlask ?? 0;
			if (flaskLv > 0) {
				s.flaskTimer -= dt;
				if (s.flaskTimer <= 0 && s.enemies.length > 0) {
					const stats = getBlightFlaskStats(flaskLv);
					const near = s.enemies.filter(
						(e) => e.hp > 0 && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 360 * 360,
					);
					if (near.length > 0) {
						s.flaskTimer = stats.cooldown;
						for (let i = 0; i < stats.count; i += 1) {
							const target = near[Math.floor(Math.random() * near.length)];
							const flightTime = 0.48;
							s.projectiles.push({
								id: s.nextId++,
								fromPlayer: true,
								kind: "flask",
								x: p.x,
								y: p.y,
								vx: (target.x - p.x) / flightTime,
								vy: (target.y - p.y) / flightTime,
								radius: 8,
								damage: 0,
								pierce: 0,
								knockback: 0,
								color: "#62c96b",
								life: flightTime,
								maxLife: flightTime,
								hitIds: new Set(),
								poolRadius: stats.poolRadius,
								poolDuration: stats.poolDuration,
								poolDps: stats.poolDps,
							});
						}
					}
				}
			}

			// 3f. Phantom Daggers (Facing Directional Fan)
			const dagLv = s.skills.phantomDaggers ?? 0;
			if (dagLv > 0) {
				s.daggerTimer -= dt;
				if (s.daggerTimer <= 0) {
					const stats = getPhantomDaggersStats(dagLv);
					s.daggerTimer = stats.cooldown;

					for (let i = 0; i < stats.count; i += 1) {
						const spread = (i - (stats.count - 1) * 0.5) * 0.15;
						const a = p.facingAngle + spread;
						s.projectiles.push({
							id: s.nextId++,
							fromPlayer: true,
							kind: "dagger",
							x: p.x + Math.cos(a) * 14,
							y: p.y + Math.sin(a) * 14,
							vx: Math.cos(a) * 560,
							vy: Math.sin(a) * 560,
							radius: 6,
							damage: stats.damage,
							pierce: stats.pierce,
							knockback: stats.knockback,
							color: "#e05263",
							life: 0.72,
							maxLife: 0.72,
							hitIds: new Set(),
						});
					}
					playBoltSound(soundRef.current);
				}
			}

			// 4. Update Ground Pools
			for (let i = s.pools.length - 1; i >= 0; i -= 1) {
				const pool = s.pools[i];
				pool.life -= dt;
				if (pool.life <= 0) {
					s.pools.splice(i, 1);
					continue;
				}
				for (const e of s.enemies) {
					if (e.hp <= 0 || e.poolCooldown > 0) continue;
					const dx = e.x - pool.x;
					const dy = e.y - pool.y;
					if (dx * dx + dy * dy <= (pool.radius + e.radius) ** 2) {
						e.poolCooldown = 0.35;
						damageEnemy(e, pool.dps * 0.35, 0, 0, false);
					}
				}
			}

			// 5. Update Projectiles
			for (let i = s.projectiles.length - 1; i >= 0; i -= 1) {
				const proj = s.projectiles[i];
				proj.x += proj.vx * dt;
				proj.y += proj.vy * dt;
				proj.life -= dt;

				if (proj.kind === "flask") {
					if (proj.life <= 0) {
						s.pools.push({
							x: proj.x,
							y: proj.y,
							radius: proj.poolRadius ?? 64,
							dps: proj.poolDps ?? 22,
							life: proj.poolDuration ?? 3.5,
							maxLife: proj.poolDuration ?? 3.5,
						});
						spawnParticles(proj.x, proj.y, "#62c96b", 10, 90);
						s.projectiles.splice(i, 1);
					}
					continue;
				}

				if (proj.life <= 0) {
					s.projectiles.splice(i, 1);
					continue;
				}

				if (!proj.fromPlayer) {
					// Enemy plasma orb vs Player
					const d2 = (proj.x - p.x) ** 2 + (proj.y - p.y) ** 2;
					const hitR = proj.radius + p.radius - 3;
					if (d2 <= hitR * hitR) {
						s.projectiles.splice(i, 1);
						if (p.invulnTimer <= 0) {
							p.hp = Math.max(0, p.hp - proj.damage);
							p.invulnTimer = 0.48;
							p.hurtFlash = 1;
							playHurtSound(soundRef.current);
							addShake(6, 0.16);
							addText(p.x, p.y - 16, `-${proj.damage}`, "#fb7185", false);
						}
					}
					continue;
				}

				// Player projectile vs Enemies
				let consumed = false;
				for (const e of s.enemies) {
					if (e.hp <= 0 || proj.hitIds.has(e.id)) continue;
					const dx = e.x - proj.x;
					const dy = e.y - proj.y;
					const hitR = e.radius + proj.radius;
					if (dx * dx + dy * dy <= hitR * hitR) {
						proj.hitIds.add(e.id);
						const spd = Math.hypot(proj.vx, proj.vy) || 1;
						damageEnemy(
							e,
							proj.damage,
							(proj.vx / spd) * proj.knockback,
							(proj.vy / spd) * proj.knockback,
						);
						spawnParticles(proj.x, proj.y, proj.color, 4, 80);
						proj.pierce -= 1;
						if (proj.pierce <= 0) {
							consumed = true;
							break;
						}
					}
				}
				if (consumed) {
					s.projectiles.splice(i, 1);
				}
			}

			// 6. Enemy AI + Spatial-Hashed Soft Separation (organic Vampire Survivors swarming!)
			const grid = new Map<number, EnemyState[]>();
			const cellHash = (cx: number, cy: number) =>
				((cx + 4096) << 14) | ((cy + 4096) & 0x3fff);

			for (const e of s.enemies) {
				if (e.hp <= 0) continue;
				const cx = Math.floor(e.x / SPATIAL_CELL);
				const cy = Math.floor(e.y / SPATIAL_CELL);
				const h = cellHash(cx, cy);
				const bucket = grid.get(h);
				if (bucket) bucket.push(e);
				else grid.set(h, [e]);
			}

			for (let i = s.enemies.length - 1; i >= 0; i -= 1) {
				const e = s.enemies[i];
				if (e.hp <= 0) {
					s.enemies.splice(i, 1);
					continue;
				}

				e.hitFlash = Math.max(0, e.hitFlash - dt);
				e.chillTimer = Math.max(0, e.chillTimer - dt);
				e.bladeCooldown = Math.max(0, e.bladeCooldown - dt);
				e.poolCooldown = Math.max(0, e.poolCooldown - dt);
				e.actionTimer = Math.max(0, e.actionTimer - dt);

				const toPX = p.x - e.x;
				const toPY = p.y - e.y;
				const dToP = Math.hypot(toPX, toPY) || 1;
				const dirX = toPX / dToP;
				const dirY = toPY / dToP;

				// Cull super-distant offscreen non-boss enemies and recycle them closer
				if (e.kind !== "boss" && dToP > 1150) {
					s.enemies.splice(i, 1);
					continue;
				}

				const chillMult = e.chillTimer > 0 ? 0.58 : 1;

				// Archetype movement & special abilities
				if (e.kind === "charger" && e.telegraphTimer > 0) {
					e.telegraphTimer -= dt;
					e.vx = 0;
					e.vy = 0;
					if (e.telegraphTimer <= 0) {
						e.dashTime = 0.38;
					}
				} else if (e.kind === "charger" && e.dashTime > 0) {
					e.dashTime -= dt;
					e.vx = e.dashDirX * e.speed * 2.65 * chillMult;
					e.vy = e.dashDirY * e.speed * 2.65 * chillMult;
				} else {
					if (
						e.kind === "charger" &&
						e.actionTimer <= 0 &&
						dToP < 245 &&
						dToP > 55
					) {
						e.telegraphTimer = 0.62;
						e.dashDirX = dirX;
						e.dashDirY = dirY;
						e.actionTimer = 4.0;
					} else if (e.kind === "spitter" && e.telegraphTimer > 0) {
						e.telegraphTimer -= dt;
						e.vx = 0;
						e.vy = 0;
						if (e.telegraphTimer <= 0) {
							s.projectiles.push({
								id: s.nextId++,
								fromPlayer: false,
								kind: "enemyOrb",
								x: e.x,
								y: e.y,
								vx: dirX * 195,
								vy: dirY * 195,
								radius: 6.5,
								damage: e.damage,
								pierce: 1,
								knockback: 0,
								color: "#62c96b",
								life: 2.6,
								maxLife: 2.6,
								hitIds: new Set(),
							});
							e.actionTimer = 2.6;
						}
					} else if (
						e.kind === "spitter" &&
						e.actionTimer <= 0 &&
						dToP < 330
					) {
						e.telegraphTimer = 0.45;
					} else if (e.kind === "boss" && e.actionTimer <= 0 && dToP < 440) {
						// Boss radial orb burst (8 dodgeable crimson orbs aimed so standing still gets punished)
						const orbCount = 8;
						const baseA = Math.atan2(toPY, toPX);
						for (let k = 0; k < orbCount; k += 1) {
							const a = baseA + (k / orbCount) * TAU;
							s.projectiles.push({
								id: s.nextId++,
								fromPlayer: false,
								kind: "enemyOrb",
								x: e.x,
								y: e.y,
								vx: Math.cos(a) * 192,
								vy: Math.sin(a) * 192,
								radius: 7.5,
								damage: 14,
								pierce: 1,
								knockback: 0,
								color: "#f43f5e",
								life: 2.9,
								maxLife: 2.9,
								hitIds: new Set(),
							});
						}
						e.actionTimer = 3.6;
					}

					// Desired pursuit velocity (Spitters hold mid-range)
					const holdRange = e.kind === "spitter" && dToP < 185;
					const moveFactor = holdRange ? -0.25 : 1;
					e.vx = dirX * e.speed * chillMult * moveFactor;
					e.vy = dirY * e.speed * chillMult * moveFactor;
				}

				// Spatial-hash soft separation from neighboring enemies
				let sepX = 0;
				let sepY = 0;
				const cx = Math.floor(e.x / SPATIAL_CELL);
				const cy = Math.floor(e.y / SPATIAL_CELL);
				for (let oy = -1; oy <= 1; oy += 1) {
					for (let ox = -1; ox <= 1; ox += 1) {
						const bucket = grid.get(cellHash(cx + ox, cy + oy));
						if (!bucket) continue;
						for (const other of bucket) {
							if (other.id === e.id || other.hp <= 0) continue;
							const dx = e.x - other.x;
							const dy = e.y - other.y;
							const minD = e.radius + other.radius + 1;
							const d2 = dx * dx + dy * dy;
							if (d2 > 0.001 && d2 < minD * minD) {
								const d = Math.sqrt(d2);
								const push = ((minD - d) / minD) * 135;
								sepX += (dx / d) * push;
								sepY += (dy / d) * push;
							}
						}
					}
				}

				// Integrate velocity + separation + decaying knockback
				e.x += (e.vx + sepX + e.kbX) * dt;
				e.y += (e.vy + sepY + e.kbY) * dt;
				const kbDecay = Math.exp(-dt * 9);
				e.kbX *= kbDecay;
				e.kbY *= kbDecay;

				// Contact damage with Player
				const contactR = e.radius + p.radius - 4;
				const cd2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
				if (cd2 <= contactR * contactR && p.invulnTimer <= 0) {
					p.hp = Math.max(0, p.hp - e.damage);
					p.invulnTimer = 0.55;
					p.hurtFlash = 1;
					playHurtSound(soundRef.current);
					addShake(6, 0.16);
					addText(p.x, p.y - 18, `-${e.damage}`, "#fb7185", false);
					// Gentle push away so player isn't glued to enemy center
					e.kbX -= dirX * 130;
					e.kbY -= dirY * 130;
				}
			}

			// 7. XP Gem Magnet Pull & Level-Up Check
			const magnetStats = getAstralMagnetStats(s.skills.astralMagnet ?? 0);
			const magnetR = magnetStats.pickupRadius;
			const xpMult = magnetStats.xpMult;

			for (let i = s.gems.length - 1; i >= 0; i -= 1) {
				const gem = s.gems[i];
				gem.age += dt;
				const dx = p.x - gem.x;
				const dy = p.y - gem.y;
				const d = Math.hypot(dx, dy);

				if (d <= magnetR) {
					gem.magnetized = true;
				}

				if (gem.magnetized) {
					const pullSpeed = 420 + Math.min(260, gem.age * 160);
					if (d > 1) {
						gem.x += (dx / d) * pullSpeed * dt;
						gem.y += (dy / d) * pullSpeed * dt;
					}
				}

				if (d <= p.radius + 10) {
					s.gems.splice(i, 1);
					p.xp += gem.value * xpMult;
					p.score += gem.value * 2;
					playGemSound(soundRef.current);

					while (p.xp >= p.xpToNext) {
						p.xp -= p.xpToNext;
						p.level += 1;
						p.xpToNext = xpRequiredForLevel(p.level);
						s.pendingLevelUps += 1;
					}
				}
			}

			// 8. World Pickups (Hearts, Magnet Shrines, Golden Chests)
			for (let i = s.pickups.length - 1; i >= 0; i -= 1) {
				const pk = s.pickups[i];
				pk.age += dt;
				const d = Math.hypot(pk.x - p.x, pk.y - p.y);
				if (d > p.radius + 18) continue;

				s.pickups.splice(i, 1);
				if (pk.kind === "heart") {
					const heal = Math.round(p.maxHp * 0.3);
					p.hp = Math.min(p.maxHp, p.hp + heal);
					addText(p.x, p.y - 20, `+${heal} HP`, "#4ade80", true);
					playGemSound(soundRef.current);
				} else if (pk.kind === "magnet") {
					for (const g of s.gems) g.magnetized = true;
					showBanner("Astral Vacuum · Pulling All XP!", 1.8);
					playChestSound(soundRef.current);
				} else if (pk.kind === "chest") {
					p.hp = Math.min(p.maxHp, p.hp + 30);
					p.score += 350;
					if (p.score > s.bestScore) {
						s.bestScore = p.score;
						saveBestScore(s.bestScore);
					}
					s.pendingLevelUps += 1;
					playChestSound(soundRef.current);
					showBanner("Treasure Chest! +30 HP & Bonus Upgrade!", 2.2);
				}
			}

			// 9. Update VFX (Novas, Lightnings, Particles, Floating Texts)
			for (let i = s.novas.length - 1; i >= 0; i -= 1) {
				const n = s.novas[i];
				n.life -= dt;
				const prog = 1 - clamp(n.life / n.maxLife, 0, 1);
				n.radius = 16 + (n.maxRadius - 16) * (1 - Math.pow(1 - prog, 2));
				if (n.life <= 0) s.novas.splice(i, 1);
			}
			for (let i = s.lightnings.length - 1; i >= 0; i -= 1) {
				s.lightnings[i].life -= dt;
				if (s.lightnings[i].life <= 0) s.lightnings.splice(i, 1);
			}
			for (let i = s.particles.length - 1; i >= 0; i -= 1) {
				const pt = s.particles[i];
				pt.x += pt.vx * dt;
				pt.y += pt.vy * dt;
				pt.vx *= Math.exp(-dt * 4);
				pt.vy *= Math.exp(-dt * 4);
				pt.life -= dt;
				if (pt.life <= 0) s.particles.splice(i, 1);
			}
			for (let i = s.scorches.length - 1; i >= 0; i -= 1) {
				s.scorches[i].life -= dt;
				if (s.scorches[i].life <= 0) s.scorches.splice(i, 1);
			}
			for (let i = s.texts.length - 1; i >= 0; i -= 1) {
				const ft = s.texts[i];
				ft.y += ft.vy * dt;
				ft.life -= dt;
				if (ft.life <= 0) s.texts.splice(i, 1);
			}

			// 10. Death or Level-Up Draft transition
			if (p.hp <= 0) {
				if (p.score > s.bestScore) {
					s.bestScore = p.score;
					saveBestScore(s.bestScore);
				}
				s.phase = "gameover";
				stickRef.current.active = false;
				syncHud();
				return;
			}

			if (s.pendingLevelUps > 0) {
				openNextDraftOrResume();
			}
		};

		const renderLoop = (now: number) => {
			const dt = Math.min(MAX_DT, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			stepSim(dt);

			const s = simRef.current;
			const vp = viewportRef.current;
			const magnetR = getAstralMagnetStats(
				s.skills.astralMagnet ?? 0,
			).pickupRadius;

			const shakeX =
				s.shakeTime > 0 ? (Math.random() - 0.5) * 2 * s.shakeMag : 0;
			const shakeY =
				s.shakeTime > 0 ? (Math.random() - 0.5) * 2 * s.shakeMag : 0;

			renderSurvivalWorld({
				ctx,
				width: vp.width,
				height: vp.height,
				dpr: vp.dpr,
				clock: s.clock,
				camX: s.camX,
				camY: s.camY,
				shakeX,
				shakeY,
				player: s.player,
				magnetRadius: magnetR,
				enemies: s.enemies,
				projectiles: s.projectiles,
				pools: s.pools,
				lightnings: s.lightnings,
				novas: s.novas,
				gems: s.gems,
				pickups: s.pickups,
				particles: s.particles,
				scorches: s.scorches,
				texts: s.texts,
				blades: computeBlades(s),
				stick: stickRef.current,
			});

			if (now - lastHudPush > 90) {
				lastHudPush = now;
				syncHud();
			}

			rafId = window.requestAnimationFrame(renderLoop);
		};

		rafId = window.requestAnimationFrame(renderLoop);
		return () => window.cancelAnimationFrame(rafId);
	}, [openNextDraftOrResume, showBanner, syncHud]);

	// Responsive pointer movement:
	// - Mouse: hold left-click anywhere to steer smoothly toward the cursor
	// - Touch/Pen: floating virtual thumbstick that re-centers when pulled far so turning is instant
	const toLocal = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
		const rect = event.currentTarget.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (simRef.current.phase !== "playing") return;
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const pos = toLocal(event);
		stickRef.current = {
			active: true,
			mode: event.pointerType === "mouse" ? "mouse" : "touch",
			pointerId: event.pointerId,
			originX: pos.x,
			originY: pos.y,
			curX: pos.x,
			curY: pos.y,
			maxRadius: 42,
		};
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const st = stickRef.current;
		if (!st.active || st.pointerId !== event.pointerId) return;
		const pos = toLocal(event);
		st.curX = pos.x;
		st.curY = pos.y;

		// Floating follow-stick for touch so reversing direction never lags behind an old origin
		if (st.mode === "touch") {
			const dx = st.curX - st.originX;
			const dy = st.curY - st.originY;
			const d = Math.hypot(dx, dy);
			if (d > st.maxRadius) {
				st.originX = st.curX - (dx / d) * st.maxRadius;
				st.originY = st.curY - (dy / d) * st.maxRadius;
			}
		}
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (stickRef.current.pointerId === event.pointerId) {
			stickRef.current.active = false;
			stickRef.current.pointerId = -1;
		}
	};

	const xpPct = clamp((hud.xp / Math.max(1, hud.xpToNext)) * 100, 0, 100);
	const hpLow = hud.maxHp > 0 && hud.hp / hud.maxHp <= 0.35;
	const ownedWeapons = WEAPON_IDS.filter((id) => (hud.skills[id] ?? 0) > 0);
	const ownedPassives = PASSIVE_IDS.filter((id) => (hud.skills[id] ?? 0) > 0);
	const ownedSkillEntries: Array<[SkillId, number]> = [
		...ownedWeapons.map((id): [SkillId, number] => [id, hud.skills[id] ?? 0]),
		...ownedPassives.map((id): [SkillId, number] => [id, hud.skills[id] ?? 0]),
	];
	const hoveredChoice = hoveredChoiceId
		? hud.draftChoices.find((c) => c.id === hoveredChoiceId) ?? null
		: null;
	const hoveredCategory = hoveredChoice
		? SKILL_DEFS[hoveredChoice.id].category
		: null;
	const isRunActive = hud.phase !== "intro";
	const showModal =
		hud.phase === "intro" ||
		hud.phase === "paused" ||
		hud.phase === "victory" ||
		hud.phase === "gameover";

	const hudBtnClass =
		"inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:w-9";

	return (
		<div
			className={`@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat ${className}`}
		>
			{/* Full-width XP Progress Bar */}
			<div className="relative h-1.5 w-full shrink-0 overflow-hidden bg-darkBg">
				<div
					className="h-full bg-[#a99bff] transition-[width] duration-150"
					style={{ width: `${xpPct}%` }}
				/>
			</div>

			{/* Compact DevBlog Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg px-3 py-1.5 @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-2">
					{/* Left stats + inline owned skills on wide screens */}
					<div className="flex min-w-0 items-center gap-2.5 text-xs @[640px]:gap-3.5">
						<span className="inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-purpleContrast/20 px-2 font-mono text-[11px] font-semibold leading-none tabular-nums text-[#c8c0ff]">
							Lv {hud.level}
						</span>

						<span
							className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums ${
								hpLow ? "text-rose-400" : "text-wheat"
							}`}
							title="Health"
						>
							<FaHeart
								className={`h-3 w-3 ${hpLow ? "text-rose-400" : "text-emerald-400"}`}
								aria-hidden="true"
							/>
							<span>
								{hud.hp}
								<span className="hidden text-zinc-500 @[420px]:inline">
									/{hud.maxHp}
								</span>
							</span>
						</span>

						<span className="shrink-0 font-mono text-xs font-medium tabular-nums text-wheat">
							{formatTimer(hud.elapsed)}
						</span>

						<span
							className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums text-zinc-300"
							title="Enemies defeated"
						>
							<FaSkull className="h-3 w-3 text-zinc-400" aria-hidden="true" />
							<span>{hud.kills}</span>
						</span>

						<span className="hidden shrink-0 items-baseline gap-1 text-xs text-zinc-400 @[520px]:inline-flex">
							<span>Score</span>
							<strong className="font-mono font-semibold tabular-nums text-wheat">
								{hud.score}
							</strong>
						</span>

						{ownedSkillEntries.length > 0 ? (
							<>
								<span
									aria-hidden="true"
									className="hidden h-4 w-px shrink-0 bg-zinc-800 @[780px]:inline-block"
								/>
								<div className="hidden min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] @[780px]:flex">
									{ownedSkillEntries.map(([id, lv]) => {
										const def = SKILL_DEFS[id];
										const isWeapon = def.category === "weapon";
										return (
											<span
												key={id}
												title={`${def.name} (${isWeapon ? "Weapon" : "Passive"}) Lv ${lv}`}
												className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat ${
													isWeapon
														? "border-amber-500/35 bg-[#1b1712]"
														: "border-sky-400/30 bg-[#121822]"
												}`}
											>
												<SkillPixelIcon id={id} className="h-4 w-4" />
												<span className={lv >= def.maxLevel ? "text-amber-300" : "text-wheat"}>
													{lv}
												</span>
											</span>
										);
									})}
								</div>
							</>
						) : null}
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
									disabled={
										hud.phase === "gameover" || hud.phase === "levelUp"
									}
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

			{/* Main Infinite Arena Stage */}
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					aria-label="Survival Shooter arena"
					className="block h-full w-full cursor-default touch-none"
				/>

				{/* Dedicated Boss HP Bar */}
				{hud.bossName && hud.bossMaxHp > 0 && hud.phase === "playing" ? (
					<div className="pointer-events-none absolute inset-x-4 top-3 flex justify-center">
						<div className="w-full max-w-sm rounded-xl border border-rose-500/45 bg-lessDarkBg/95 px-3.5 py-2 shadow-xl backdrop-blur">
							<div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-wheat">
								<span className="inline-flex items-center gap-1.5">
									<FaCrown className="h-3 w-3 text-rose-400" aria-hidden="true" />
									<span>{hud.bossName}</span>
								</span>
								<span className="font-mono text-[11px] tabular-nums text-zinc-300">
									{hud.bossHp}/{hud.bossMaxHp}
								</span>
							</div>
							<div className="h-2 w-full overflow-hidden rounded-full bg-darkBg">
								<div
									className="h-full bg-rose-500 transition-[width] duration-100"
									style={{
										width: `${clamp((hud.bossHp / hud.bossMaxHp) * 100, 0, 100)}%`,
									}}
								/>
							</div>
						</div>
					</div>
				) : null}

				{/* Event Banner */}
				{hud.banner && hud.phase === "playing" ? (
					<div
						className={`pointer-events-none absolute inset-x-4 flex justify-center ${
							hud.bossName ? "top-16" : "top-3"
						}`}
					>
						<span className="inline-flex min-h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/92 px-3 py-1 text-center text-xs font-medium leading-none text-wheat shadow-lg backdrop-blur">
							{hud.banner}
						</span>
					</div>
				) : null}

				{/* Compact mobile build strip at bottom-left during play */}
				{hud.phase === "playing" && ownedSkillEntries.length > 0 ? (
					<div className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 flex flex-wrap items-center gap-1.5 @[780px]:hidden">
						{ownedSkillEntries.map(([id, lv]) => {
							const def = SKILL_DEFS[id];
							const isWeapon = def.category === "weapon";
							return (
								<span
									key={id}
									className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat backdrop-blur ${
										isWeapon
											? "border-amber-500/40 bg-[#1b1712]/90"
											: "border-sky-400/35 bg-[#121822]/90"
									}`}
								>
									<SkillPixelIcon id={id} className="h-4 w-4" />
									<span className={lv >= def.maxLevel ? "text-amber-300" : "text-wheat"}>
										{lv}
									</span>
								</span>
							);
						})}
					</div>
				) : null}

				{/* Vampire Survivors–style Level-Up Draft Screen */}
				{hud.phase === "levelUp" && hud.draftChoices.length > 0 ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 p-2.5 backdrop-blur-[3px] @[560px]:p-4">
						<div className="flex max-h-full w-full max-w-[36rem] flex-col overflow-y-auto rounded-2xl border border-[#3a3752] bg-[#13141e]/98 p-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-white/[0.05] @[560px]:p-5 [@media(max-height:460px)]:p-2.5">
							{/* Header */}
							<div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5 [@media(max-height:460px)]:pb-1.5">
								<div className="flex items-center gap-2.5">
									<h3 className="font-somerton text-xl uppercase tracking-[0.07em] text-[#f5e7c4] @[560px]:text-2xl [@media(max-height:460px)]:text-base">
										Level Up
									</h3>
									<span className="inline-flex h-6 items-center justify-center rounded-md border border-amber-400/45 bg-amber-500/15 px-2 font-mono text-xs font-bold leading-none tabular-nums text-amber-200">
										Lv {hud.level}
									</span>
								</div>
								<span className="hidden text-xs text-zinc-300 @[480px]:inline">
									Pick 1 upgrade · Keys 1–3
								</span>
								<span className="text-[11px] text-zinc-300 @[480px]:hidden">
									Tap to choose
								</span>
							</div>

							{/* Active Loadout Tray (Weapons & Passives) */}
							<div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-white/[0.07] bg-[#0c0d14]/90 px-2.5 py-2 [@media(max-height:460px)]:hidden">
								{/* Weapons 6-slot strip */}
								<div className="flex items-center gap-2">
									<span className="w-14 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300/90 @[560px]:w-auto">
										Weapons
									</span>
									<div className="flex items-center gap-1">
										{Array.from({ length: WEAPON_IDS.length }, (_, slotIdx) => {
											const skillId = ownedWeapons[slotIdx];
											const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
											const isMatchedOwned =
												skillId != null && hoveredChoice?.id === skillId;
											const isNextOpenSlot =
												skillId == null &&
												hoveredChoice?.isNew &&
												hoveredCategory === "weapon" &&
												slotIdx === ownedWeapons.length;
											return (
												<div
													key={`w-slot-${slotIdx}`}
													title={
														skillId
															? `${SKILL_DEFS[skillId].name} Lv ${lv}`
															: "Empty weapon slot"
													}
													className={`relative flex h-7 w-7 items-center justify-center rounded-md border transition-all @[560px]:h-8 @[560px]:w-8 ${
														skillId
															? isMatchedOwned
																? "border-amber-300 bg-[#2a2216] ring-2 ring-amber-400/50"
																: "border-amber-500/40 bg-[#1c1813]"
															: isNextOpenSlot
																? "border-dashed border-amber-400/80 bg-amber-500/15"
																: "border-white/[0.08] bg-[#12131d]"
													}`}
												>
													{skillId ? (
														<>
															<SkillPixelIcon
																id={skillId}
																className="h-5 w-5 @[560px]:h-5.5 @[560px]:w-5.5"
															/>
															<span
																className={`absolute -right-1 -bottom-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded px-0.5 font-mono text-[9px] font-bold leading-none ${
																	lv >= 5
																		? "bg-amber-400 text-[#14100a]"
																		: "border border-amber-500/40 bg-[#14131c] text-amber-200"
																}`}
															>
																{lv}
															</span>
														</>
													) : null}
												</div>
											);
										})}
									</div>
								</div>

								{/* Passives 4-slot strip */}
								<div className="flex items-center gap-2">
									<span className="w-14 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-300/90 @[560px]:w-auto">
										Passives
									</span>
									<div className="flex items-center gap-1">
										{Array.from({ length: PASSIVE_IDS.length }, (_, slotIdx) => {
											const skillId = ownedPassives[slotIdx];
											const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
											const isMatchedOwned =
												skillId != null && hoveredChoice?.id === skillId;
											const isNextOpenSlot =
												skillId == null &&
												hoveredChoice?.isNew &&
												hoveredCategory === "passive" &&
												slotIdx === ownedPassives.length;
											return (
												<div
													key={`p-slot-${slotIdx}`}
													title={
														skillId
															? `${SKILL_DEFS[skillId].name} Lv ${lv}`
															: "Empty passive slot"
													}
													className={`relative flex h-7 w-7 items-center justify-center rounded-md border transition-all @[560px]:h-8 @[560px]:w-8 ${
														skillId
															? isMatchedOwned
																? "border-sky-300 bg-[#162333] ring-2 ring-sky-400/50"
																: "border-sky-400/35 bg-[#121a24]"
															: isNextOpenSlot
																? "border-dashed border-sky-400/80 bg-sky-500/15"
																: "border-white/[0.08] bg-[#12131d]"
													}`}
												>
													{skillId ? (
														<>
															<SkillPixelIcon
																id={skillId}
																className="h-5 w-5 @[560px]:h-5.5 @[560px]:w-5.5"
															/>
															<span
																className={`absolute -right-1 -bottom-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded px-0.5 font-mono text-[9px] font-bold leading-none ${
																	lv >= 5
																		? "bg-amber-400 text-[#14100a]"
																		: "border border-sky-400/40 bg-[#14131c] text-sky-200"
																}`}
															>
																{lv}
															</span>
														</>
													) : null}
												</div>
											);
										})}
									</div>
								</div>
							</div>

							{/* 3 Vampire-Survivors-style Horizontal RPG Upgrade Banners */}
							<div className="mt-2.5 flex flex-col gap-2.5 @[560px]:mt-3 @[560px]:gap-3 [@media(max-height:460px)]:mt-2 [@media(max-height:460px)]:gap-1.5">
								{hud.draftChoices.map((choice, idx) => {
									const def = SKILL_DEFS[choice.id];
									const isWeapon = def.category === "weapon";
									const levelBadge = choice.isNew
										? "NEW!"
										: choice.isMax
											? `LV ${choice.currentLevel} → MAX`
											: `LV ${choice.currentLevel} → ${choice.nextLevel}`;

									return (
										<button
											key={choice.id}
											type="button"
											data-draft-card="true"
											onClick={() => selectDraftChoice(choice)}
											onPointerEnter={(e) => {
												if (e.pointerType !== "touch") {
													setHoveredChoiceId(choice.id);
												}
											}}
											onPointerLeave={(e) => {
												if (e.pointerType !== "touch") {
													setHoveredChoiceId((cur) =>
														cur === choice.id ? null : cur,
													);
												}
											}}
											onFocus={() => setHoveredChoiceId(choice.id)}
											onBlur={() =>
												setHoveredChoiceId((cur) =>
													cur === choice.id ? null : cur,
												)
											}
											className={`group relative flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[560px]:gap-3.5 @[560px]:p-3.5 [@media(max-height:460px)]:gap-2.5 [@media(max-height:460px)]:p-2 ${
												isWeapon
													? "border-amber-500/25 bg-[#191824] hover:border-amber-400/75 hover:bg-[#222030]"
													: "border-sky-400/25 bg-[#161926] hover:border-sky-300/75 hover:bg-[#1e2336]"
											}`}
										>
											{/* Framed Pixel-Art Item Icon Slot */}
											<div className="relative shrink-0">
												<div
													className={`flex h-13 w-13 items-center justify-center rounded-xl border-2 shadow-inner @[560px]:h-15 @[560px]:w-15 [@media(max-height:460px)]:h-10 [@media(max-height:460px)]:w-10 ${
														isWeapon
															? "border-[#c99b49]/70 bg-[#201a14]"
															: "border-[#5e9ed6]/65 bg-[#131d29]"
													}`}
													style={{
														backgroundImage: `radial-gradient(circle at 50% 42%, ${def.color}2e 0%, transparent 72%)`,
													}}
												>
													<SkillPixelIcon
														id={choice.id}
														className="h-9 w-9 @[560px]:h-11 @[560px]:w-11 [@media(max-height:460px)]:h-7 [@media(max-height:460px)]:w-7"
													/>
												</div>
												<span className="absolute -top-1.5 -left-1.5 hidden h-5 w-5 items-center justify-center rounded-md border border-white/15 bg-[#0e0f17] font-mono text-[10px] font-bold text-zinc-200 shadow @[560px]:inline-flex">
													{idx + 1}
												</span>
											</div>

											{/* Card Body */}
											<div className="min-w-0 flex-1">
												{/* Top Row: Name + Category + Level Badge & Pips */}
												<div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
													<div className="min-w-0">
														<div className="flex flex-wrap items-center gap-1.5">
															<span className="text-[15px] font-bold leading-tight text-[#f7efe0] @[560px]:text-base">
																{def.name}
															</span>
															<span
																className={`inline-flex h-4.5 items-center justify-center rounded px-1.5 font-mono text-[10px] font-bold uppercase leading-none tracking-[0.04em] ${
																	isWeapon
																		? "border border-amber-400/35 bg-amber-500/15 text-amber-200"
																		: "border border-sky-400/35 bg-sky-500/15 text-sky-200"
																}`}
															>
																{isWeapon ? "Weapon" : "Passive"}
															</span>
														</div>
														<div className="mt-0.5 text-[11px] font-medium text-zinc-300/85">
															{def.shortTag}
														</div>
													</div>

													{/* Right: NEW / Level badge + 5-pip mastery bar */}
													<div className="flex shrink-0 flex-col items-end gap-1">
														<span
															className={`inline-flex h-5 items-center justify-center whitespace-nowrap rounded-md px-2 font-mono text-[10px] font-bold leading-none tracking-[0.03em] ${
																choice.isNew
																	? "border border-amber-300/60 bg-amber-400/20 text-amber-200"
																	: choice.isMax
																		? "border border-amber-300/60 bg-amber-400/25 text-amber-100"
																		: "border border-[#a99bff]/45 bg-[#a99bff]/15 text-[#ddd6ff]"
															}`}
														>
															{levelBadge}
														</span>
														<div
															aria-label={`Level ${choice.nextLevel} of ${def.maxLevel}`}
															className="flex items-center gap-1"
														>
															{Array.from({ length: def.maxLevel }, (_, pIdx) => {
																const step = pIdx + 1;
																const isOwned = step <= choice.currentLevel;
																const isNext = step === choice.nextLevel;
																return (
																	<span
																		key={step}
																		className={`h-1.5 w-3 rounded-[2px] transition-colors ${
																			isOwned
																				? isWeapon
																					? "bg-amber-400"
																					: "bg-sky-400"
																				: isNext
																					? "bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.85)]"
																					: "bg-white/12"
																		}`}
																	/>
																);
															})}
														</div>
													</div>
												</div>

												{/* Plain-English Summary */}
												<p className="mt-1.5 text-xs leading-snug text-zinc-200/90 [@media(max-height:460px)]:hidden">
													{choice.summary}
												</p>

												{/* Scannable Stat Delta Chips */}
												<div className="mt-2 flex flex-wrap items-center gap-1.5 [@media(max-height:460px)]:mt-1">
													{choice.stats.map((st) => (
														<span
															key={`${st.label}-${st.value}`}
															className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#0e0f17]/90 px-2 py-0.5 text-[11px] leading-tight"
														>
															<span className="text-zinc-300">{st.label}</span>
															{st.before ? (
																<>
																	<span className="font-mono text-zinc-400">
																		{st.before}
																	</span>
																	<span
																		aria-hidden="true"
																		className="text-zinc-500"
																	>
																		→
																	</span>
																</>
															) : null}
															<span className="font-mono font-semibold text-emerald-300">
																{st.value}
															</span>
														</span>
													))}
												</div>
											</div>
										</button>
									);
								})}
							</div>
						</div>
					</div>
				) : null}

				{/* Start / Pause / Victory / Game Over Modal */}
				{showModal ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-darkBg/65 p-3 backdrop-blur-[2px]">
						<div className="flex max-h-full w-full max-w-sm flex-col overflow-y-auto rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/70 [@media(max-height:460px)]:max-w-md [@media(max-height:460px)]:p-3.5">
							{hud.phase === "intro" ? <HeroEmblem /> : null}

							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat [@media(max-height:460px)]:text-lg">
								{hud.phase === "intro"
									? "Survival Shooter"
									: hud.phase === "paused"
										? "Paused"
										: hud.phase === "victory"
											? "Sanctuary Cleared"
											: "Game Over"}
							</h3>

							{hud.phase === "intro" ? (
								<>
									<p className="mt-2 text-xs leading-relaxed text-zinc-400 [@media(max-height:460px)]:hidden">
										Weapons fire automatically. Dodge incoming waves, collect XP
										gems to draft upgrades, and defeat the Dread Warden.
									</p>
									{hud.bestScore > 0 ? (
										<p className="mt-2.5 font-mono text-xs tabular-nums text-[#a99bff]">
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
										<div className="text-[11px] text-zinc-400">Time</div>
										<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
											{formatTimer(hud.elapsed)}
										</div>
									</div>
									<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-2 py-2">
										<div className="text-[11px] text-zinc-400">Kills</div>
										<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
											{hud.kills}
										</div>
									</div>
								</div>
							)}

							<div className="mt-4 flex items-center justify-center gap-2 [@media(max-height:460px)]:mt-3">
								<button
									type="button"
									onClick={resumeOrStart}
									className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-5 text-sm font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>
										{hud.phase === "intro"
											? "Start Run"
											: hud.phase === "paused"
												? "Resume"
												: hud.phase === "victory"
													? "Continue Endless"
													: "Play Again"}
									</span>
								</button>

								{hud.phase === "paused" || hud.phase === "victory" ? (
									<button
										type="button"
										onClick={startNewRun}
										className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg px-4 text-sm font-medium leading-none text-wheat transition-colors hover:border-zinc-700 hover:bg-greyBg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
									>
										<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
										<span>New Run</span>
									</button>
								) : null}
							</div>

							<p className="mt-3 text-[11px] leading-snug text-zinc-500 [@media(max-height:460px)]:hidden">
								<span className="hidden @[760px]:inline">
									<span className="font-mono text-zinc-400">WASD / Arrows</span>{" "}
									or hold click to steer ·{" "}
									<span className="font-mono text-zinc-400">1–3</span> choose
									upgrade
								</span>
								<span className="@[760px]:hidden">
									Touch &amp; slide anywhere to move
								</span>
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
