import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
	playEvolutionSound,
	playGemSound,
	playHurtSound,
	playLevelUpSound,
	playLightningSound,
	playNovaSound,
} from "./audio";
import { MAX_DT, type SimCallbacks, SurvivalSimEngine } from "./engine";
import { type TouchStickVisual, renderSurvivalWorld } from "./renderer";
import {
	HP_PER_LEVEL,
	MAX_PASSIVE_SLOTS,
	MAX_WEAPON_SLOTS,
	MIGHT_PCT_PER_LEVEL,
	PASSIVE_IDS,
	SKILL_DEFS,
	WEAPON_IDS,
	getAstralMagnetStats,
	getPlayerLevelBonuses,
} from "./skills";
import { getSkillIconCanvas } from "./skillIcons";
import { getSurvivalAtlas } from "./sprites";
import {
	BEST_SCORE_KEY,
	type DraftChoice,
	type HudSnapshot,
	type SkillId,
	type Vec2,
	type WeaponId,
	clamp,
} from "./types";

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
	evolved = false,
	className = "h-8 w-8",
}: {
	id: SkillId;
	evolved?: boolean;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useLayoutEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const src = getSkillIconCanvas(id, evolved);
		ctx.clearRect(0, 0, c.width, c.height);
		if (!src) return;
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(src, 0, 0, c.width, c.height);
	}, [id, evolved]);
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

export default function SurvivalShooter({ className = "" }: { className?: string }) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const initialBest = useRef(loadBestScore());
	const engineRef = useRef<SurvivalSimEngine>(new SurvivalSimEngine(initialBest.current, "intro"));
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
	const [hud, setHud] = useState<HudSnapshot>(() => engineRef.current.snapshotHud());

	const syncHud = useCallback(() => {
		setHud(engineRef.current.snapshotHud());
	}, []);

	const callbacksRef = useRef<SimCallbacks>({});
	callbacksRef.current = {
		onBestScore: saveBestScore,
		onBoltSound: () => playBoltSound(soundRef.current),
		onBossHornSound: () => playBossHornSound(soundRef.current),
		onChestSound: () => playChestSound(soundRef.current),
		onEvolutionSound: () => playEvolutionSound(soundRef.current),
		onGemSound: () => playGemSound(soundRef.current),
		onHurtSound: () => playHurtSound(soundRef.current),
		onLevelUpSound: () => playLevelUpSound(soundRef.current),
		onLightningSound: () => playLightningSound(soundRef.current),
		onNovaSound: () => playNovaSound(soundRef.current),
		onPhaseChange: () => {
			if (engineRef.current.state.phase === "gameover") {
				stickRef.current.active = false;
			}
			syncHud();
		},
	};

	const selectDraftChoice = useCallback((choice: DraftChoice) => {
		setHoveredChoiceId(null);
		engineRef.current.selectDraftChoice(choice, callbacksRef.current);
	}, []);

	const startNewRun = useCallback(() => {
		engineRef.current.startNewRun(viewportRef.current);
		stickRef.current.active = false;
		stickRef.current.pointerId = -1;
		syncHud();
	}, [syncHud]);

	const resumeOrStart = useCallback(() => {
		const eng = engineRef.current;
		const s = eng.state;
		if (s.phase === "intro") {
			startNewRun();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			syncHud();
		} else if (s.phase === "victory") {
			s.endless = true;
			s.phase = "playing";
			eng.showBanner("Endless Mode Engaged!", 2.2);
			syncHud();
		} else if (s.phase === "gameover") {
			startNewRun();
		}
	}, [startNewRun, syncHud]);

	const togglePause = useCallback(() => {
		const s = engineRef.current.state;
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
			const s = engineRef.current.state;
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
				(target.isContentEditable || target.closest("input, textarea, select, button, a"))
			) {
				return;
			}
			const code = event.code;
			const key = event.key.toLowerCase();
			keysRef.current.add(code);

			if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
				event.preventDefault();
			}

			const s = engineRef.current.state;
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
		const inputVec = { moveX: 0, moveY: 0 };

		const renderLoop = (now: number) => {
			const dt = Math.min(MAX_DT, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			const eng = engineRef.current;
			const s = eng.state;
			const vp = viewportRef.current;

			// Read keyboard + mouse/touch steering into reusable input vector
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
					const heroScreenX = s.player.x - s.camX;
					const heroScreenY = s.player.y - s.camY;
					const dx = st.curX - heroScreenX;
					const dy = st.curY - heroScreenY;
					const d = Math.hypot(dx, dy);
					if (d > 12) {
						const scale = clamp((d - 12) / 30, 0.25, 1);
						moveX = (dx / d) * scale;
						moveY = (dy / d) * scale;
					}
				} else {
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

			inputVec.moveX = moveX;
			inputVec.moveY = moveY;

			eng.step(dt, inputVec, vp, callbacksRef.current);

			const magnetR = getAstralMagnetStats(s.skills.astralMagnet ?? 0).pickupRadius;
			const shakeX = s.shakeTime > 0 ? (Math.random() - 0.5) * 2 * s.shakeMag : 0;
			const shakeY = s.shakeTime > 0 ? (Math.random() - 0.5) * 2 * s.shakeMag : 0;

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
				aura: eng.getAuraVisualInfo(),
				enemies: s.enemies,
				projectiles: s.projectiles,
				pools: s.pools,
				hazards: s.hazards,
				lightnings: s.lightnings,
				novas: s.novas,
				gems: s.gems,
				pickups: s.pickups,
				particles: s.particles,
				scorches: s.scorches,
				texts: s.texts,
				blades: eng.blades,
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
	}, [syncHud]);

	// Responsive pointer movement:
	// - Mouse: hold left-click anywhere to steer smoothly toward the cursor
	// - Touch/Pen: floating virtual thumbstick that re-centers when pulled far so turning is instant
	const toLocal = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
		const rect = event.currentTarget.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (engineRef.current.state.phase !== "playing") return;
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
		? (hud.draftChoices.find((c) => c.id === hoveredChoiceId) ?? null)
		: null;
	const hoveredCategory = hoveredChoice ? SKILL_DEFS[hoveredChoice.id].category : null;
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
								<span className="hidden text-zinc-500 @[420px]:inline">/{hud.maxHp}</span>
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
										const isEvolved = isWeapon && Boolean(hud.evolved[id as WeaponId]);
										const label = isEvolved && def.evolution ? def.evolution.name : def.name;
										return (
											<span
												key={id}
												title={
													isEvolved
														? `${label} (Evolved)`
														: `${label} (${isWeapon ? "Weapon" : "Passive"}) Lv ${lv}`
												}
												className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat ${
													isEvolved
														? "border-rose-400/65 bg-[#261118] shadow-[0_0_10px_rgba(244,63,94,0.2)]"
														: isWeapon
															? "border-amber-500/35 bg-[#1b1712]"
															: "border-sky-400/30 bg-[#121822]"
												}`}
											>
												<SkillPixelIcon id={id} evolved={isEvolved} className="h-4 w-4" />
												<span
													className={
														isEvolved
															? "text-rose-200"
															: lv >= def.maxLevel
																? "text-amber-300"
																: "text-wheat"
													}
												>
													{isEvolved ? "★" : lv}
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
								<FaVolumeXmark className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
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
									disabled={hud.phase === "gameover" || hud.phase === "levelUp"}
									aria-label={hud.phase === "paused" ? "Resume game" : "Pause game"}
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
							const isEvolved = isWeapon && Boolean(hud.evolved[id as WeaponId]);
							return (
								<span
									key={id}
									className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat backdrop-blur ${
										isEvolved
											? "border-rose-400/65 bg-[#261118]/92"
											: isWeapon
												? "border-amber-500/40 bg-[#1b1712]/90"
												: "border-sky-400/35 bg-[#121822]/90"
									}`}
								>
									<SkillPixelIcon id={id} evolved={isEvolved} className="h-4 w-4" />
									<span
										className={
											isEvolved
												? "text-rose-200"
												: lv >= def.maxLevel
													? "text-amber-300"
													: "text-wheat"
										}
									>
										{isEvolved ? "★" : lv}
									</span>
								</span>
							);
						})}
					</div>
				) : null}

				{/* Vampire Survivors–style Level-Up Draft Screen */}
				{hud.phase === "levelUp" && hud.draftChoices.length > 0 ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 p-2.5 backdrop-blur-[3px] @[560px]:p-4">
						<div className="flex max-h-full w-full max-w-[37rem] flex-col overflow-y-auto rounded-2xl border border-[#3a3752] bg-[#13141e]/98 p-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-white/[0.05] @[560px]:p-5 [@media(max-height:460px)]:p-2.5">
							{/* Header */}
							<div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5 [@media(max-height:460px)]:pb-1.5">
								<div className="flex items-center gap-2.5">
									<h3 className="font-somerton text-xl uppercase tracking-[0.07em] text-[#f5e7c4] @[560px]:text-2xl [@media(max-height:460px)]:text-base">
										Level Up
									</h3>
									<span className="inline-flex h-6 items-center justify-center rounded-md border border-amber-400/45 bg-amber-500/15 px-2 font-mono text-xs font-bold leading-none tabular-nums text-amber-200">
										Lv {hud.level}
									</span>
									{hud.level > 1 ? (
										<span
											title={`Innate Level Bonus: +${getPlayerLevelBonuses(hud.level).bonusMaxHp} Max HP, +${getPlayerLevelBonuses(hud.level).mightBonusPct}% Might`}
											className="hidden items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200/90 @[520px]:inline-flex"
										>
											+{HP_PER_LEVEL} HP · +{hud.level <= 30 ? MIGHT_PCT_PER_LEVEL : 1}% Might
										</span>
									) : null}
								</div>
								<span className="hidden text-xs text-zinc-300 @[480px]:inline">
									Pick 1 upgrade · Keys 1–3
								</span>
								<span className="text-[11px] text-zinc-300 @[480px]:hidden">Tap to choose</span>
							</div>

							{/* Active Loadout Tray (4 Weapon Slots + 4 Passive Slots) */}
							<div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-white/[0.07] bg-[#0c0d14]/90 px-2.5 py-2 [@media(max-height:460px)]:hidden">
								{/* Weapons 4-slot strip */}
								<div className="flex items-center gap-2">
									<span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300/90">
										Weapons{" "}
										<span className="text-zinc-400">
											{ownedWeapons.length}/{MAX_WEAPON_SLOTS}
										</span>
									</span>
									<div className="flex items-center gap-1.5">
										{Array.from({ length: MAX_WEAPON_SLOTS }, (_, slotIdx) => {
											const skillId = ownedWeapons[slotIdx];
											const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
											const isEvolved = skillId ? Boolean(hud.evolved[skillId]) : false;
											const isMatchedOwned = skillId != null && hoveredChoice?.id === skillId;
											const isSynergyMatch =
												skillId != null && hoveredChoice?.synergyId === skillId;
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
															? isEvolved && SKILL_DEFS[skillId].evolution
																? `${SKILL_DEFS[skillId].evolution.name} (Evolved)`
																: `${SKILL_DEFS[skillId].name} Lv ${lv}`
															: "Empty weapon slot"
													}
													className={`relative flex h-7 w-7 items-center justify-center rounded-md border transition-all @[560px]:h-8 @[560px]:w-8 ${
														skillId
															? isMatchedOwned
																? "border-amber-300 bg-[#2a2216] ring-2 ring-amber-400/50"
																: isSynergyMatch
																	? "border-emerald-300/80 bg-[#15241e] ring-2 ring-emerald-400/40"
																	: isEvolved
																		? "border-rose-400/75 bg-[#28121a]"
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
																evolved={isEvolved}
																className="h-5 w-5 @[560px]:h-5.5 @[560px]:w-5.5"
															/>
															<span
																className={`absolute -right-1 -bottom-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded px-0.5 font-mono text-[9px] font-bold leading-none ${
																	isEvolved
																		? "bg-rose-400 text-[#18070c]"
																		: lv >= 5
																			? "bg-amber-400 text-[#14100a]"
																			: "border border-amber-500/40 bg-[#14131c] text-amber-200"
																}`}
															>
																{isEvolved ? "★" : lv}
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
									<span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-300/90">
										Passives{" "}
										<span className="text-zinc-400">
											{ownedPassives.length}/{MAX_PASSIVE_SLOTS}
										</span>
									</span>
									<div className="flex items-center gap-1.5">
										{Array.from({ length: MAX_PASSIVE_SLOTS }, (_, slotIdx) => {
											const skillId = ownedPassives[slotIdx];
											const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
											const isMatchedOwned = skillId != null && hoveredChoice?.id === skillId;
											const isSynergyMatch =
												skillId != null && hoveredChoice?.synergyId === skillId;
											const isNextOpenSlot =
												skillId == null &&
												hoveredChoice?.isNew &&
												hoveredCategory === "passive" &&
												slotIdx === ownedPassives.length;
											return (
												<div
													key={`p-slot-${slotIdx}`}
													title={
														skillId ? `${SKILL_DEFS[skillId].name} Lv ${lv}` : "Empty passive slot"
													}
													className={`relative flex h-7 w-7 items-center justify-center rounded-md border transition-all @[560px]:h-8 @[560px]:w-8 ${
														skillId
															? isMatchedOwned
																? "border-sky-300 bg-[#162333] ring-2 ring-sky-400/50"
																: isSynergyMatch
																	? "border-emerald-300/80 bg-[#15241e] ring-2 ring-emerald-400/40"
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
									const synergyDef = SKILL_DEFS[choice.synergyId];
									const isWeapon = def.category === "weapon";
									const isEvo = choice.isEvolution;
									const levelBadge = isEvo
										? "EVOLVE!"
										: choice.isNew
											? "NEW!"
											: choice.isMax
												? `LV ${choice.currentLevel} → MAX`
												: `LV ${choice.currentLevel} → ${choice.nextLevel}`;
									const glowColor = isEvo && def.evolution ? def.evolution.color : def.color;

									return (
										<button
											key={`${choice.id}-${isEvo ? "evo" : choice.nextLevel}`}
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
													setHoveredChoiceId((cur) => (cur === choice.id ? null : cur));
												}
											}}
											onFocus={() => setHoveredChoiceId(choice.id)}
											onBlur={() => setHoveredChoiceId((cur) => (cur === choice.id ? null : cur))}
											className={`group relative flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-all active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[560px]:gap-3.5 @[560px]:p-3.5 [@media(max-height:460px)]:gap-2.5 [@media(max-height:460px)]:p-2 ${
												isEvo
													? "border-rose-400/70 bg-[#23131d] shadow-[0_0_24px_rgba(244,63,94,0.18)] hover:border-amber-300 hover:bg-[#2d1724]"
													: isWeapon
														? "border-amber-500/25 bg-[#191824] hover:border-amber-400/75 hover:bg-[#222030]"
														: "border-sky-400/25 bg-[#161926] hover:border-sky-300/75 hover:bg-[#1e2336]"
											}`}
										>
											{/* Framed Pixel-Art Item Icon Slot */}
											<div className="relative shrink-0">
												<div
													className={`flex h-13 w-13 items-center justify-center rounded-xl border-2 shadow-inner @[560px]:h-15 @[560px]:w-15 [@media(max-height:460px)]:h-10 [@media(max-height:460px)]:w-10 ${
														isEvo
															? "border-rose-400/85 bg-[#2a111a]"
															: isWeapon
																? "border-[#c99b49]/70 bg-[#201a14]"
																: "border-[#5e9ed6]/65 bg-[#131d29]"
													}`}
													style={{
														backgroundImage: `radial-gradient(circle at 50% 42%, ${glowColor}36 0%, transparent 72%)`,
													}}
												>
													<SkillPixelIcon
														id={choice.id}
														evolved={isEvo}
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
															<span
																className={`text-[15px] font-bold leading-tight @[560px]:text-base ${
																	isEvo ? "text-amber-200" : "text-[#f7efe0]"
																}`}
															>
																{choice.title}
															</span>
															<span
																className={`inline-flex h-4.5 items-center justify-center rounded px-1.5 font-mono text-[10px] font-bold uppercase leading-none tracking-[0.04em] ${
																	isEvo
																		? "border border-rose-400/60 bg-rose-500/20 text-rose-200"
																		: isWeapon
																			? "border border-amber-400/35 bg-amber-500/15 text-amber-200"
																			: "border border-sky-400/35 bg-sky-500/15 text-sky-200"
																}`}
															>
																{isEvo ? "Evolution" : isWeapon ? "Weapon" : "Passive"}
															</span>
														</div>
														<div className="mt-0.5 text-[11px] font-medium text-zinc-300/85">
															{choice.shortTag}
														</div>
													</div>

													{/* Right: NEW / Level / EVOLVE badge + mastery bar */}
													<div className="flex shrink-0 flex-col items-end gap-1">
														<span
															className={`inline-flex h-5 items-center justify-center whitespace-nowrap rounded-md px-2 font-mono text-[10px] font-bold leading-none tracking-[0.03em] ${
																isEvo
																	? "border border-amber-300/80 bg-gradient-to-r from-rose-500/35 to-amber-500/35 text-amber-100"
																	: choice.isNew
																		? "border border-amber-300/60 bg-amber-400/20 text-amber-200"
																		: choice.isMax
																			? "border border-amber-300/60 bg-amber-400/25 text-amber-100"
																			: "border border-[#a99bff]/45 bg-[#a99bff]/15 text-[#ddd6ff]"
															}`}
														>
															{levelBadge}
														</span>
														{isEvo ? (
															<span className="font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-rose-300">
																From {def.name}
															</span>
														) : (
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
														)}
													</div>
												</div>

												{/* Plain-English Summary */}
												<p className="mt-1.5 text-xs leading-snug text-zinc-200/90 [@media(max-height:460px)]:hidden">
													{choice.summary}
												</p>

												{/* Scannable Stat Delta Chips + Evolution Synergy Pill */}
												<div className="mt-2 flex flex-wrap items-center gap-1.5 [@media(max-height:460px)]:mt-1">
													{choice.stats.map((st) => (
														<span
															key={`${st.label}-${st.value}`}
															className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#0e0f17]/90 px-2 py-0.5 text-[11px] leading-tight"
														>
															<span className="text-zinc-300">{st.label}</span>
															{st.before ? (
																<>
																	<span className="font-mono text-zinc-400">{st.before}</span>
																	<span aria-hidden="true" className="text-zinc-500">
																		→
																	</span>
																</>
															) : null}
															<span
																className={`font-mono font-semibold ${
																	isEvo ? "text-amber-200" : "text-emerald-300"
																}`}
															>
																{st.value}
															</span>
														</span>
													))}
													{!isEvo ? (
														<span
															className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] leading-tight ${
																choice.synergyOwned
																	? "border-emerald-400/40 bg-emerald-500/12 text-emerald-200"
																	: "border-white/[0.07] bg-white/[0.03] text-zinc-400"
															}`}
														>
															<SkillPixelIcon id={choice.synergyId} className="h-3.5 w-3.5" />
															<span>
																{isWeapon ? "Evo:" : "Evolves"} {synergyDef.name}
															</span>
														</span>
													) : null}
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
										Weapons fire automatically. Dodge incoming waves, collect XP gems to draft
										upgrades, and defeat the Dread Warden.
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
									<span className="font-mono text-zinc-400">WASD / Arrows</span> or hold click to
									steer · <span className="font-mono text-zinc-400">1–3</span> choose upgrade
								</span>
								<span className="@[760px]:hidden">Touch &amp; slide anywhere to move</span>
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
