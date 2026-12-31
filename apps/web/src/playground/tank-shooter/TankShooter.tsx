import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaChevronDown,
	FaChevronUp,
	FaCrosshairs,
	FaPlay,
	FaPlus,
	FaRotate,
	FaRotateRight,
	FaTrophy,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import { TANK_CLASSES } from "./classes";
import { type PlayerInputState, TankEngine } from "./engine";
import { drawTankPreview, renderTankArena } from "./renderer";
import {
	type HudSnapshot,
	LEVEL_CAP,
	MELEE_STAT_KEYS,
	STAT_META,
	type StatKey,
	TEAMS,
	type TankClassId,
	type TeamId,
	type TouchStickState,
	clamp,
} from "./types";

function TankPreviewBadge({
	classId,
	team,
	size = 46,
}: {
	classId: TankClassId;
	team: TeamId;
	size?: number;
}) {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		c.width = Math.round(size * dpr);
		c.height = Math.round(size * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		drawTankPreview(ctx, classId, team, size, -Math.PI * 0.25);
	}, [classId, team, size]);

	return (
		<canvas
			ref={ref}
			style={{ width: size, height: size }}
			className="block shrink-0"
			aria-hidden="true"
		/>
	);
}

function formatScore(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}m`;
	if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
	return String(Math.floor(n));
}

function formatDuration(sec: number): string {
	const total = Math.max(0, Math.floor(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function TankShooter({ className = "" }: { className?: string }) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const engineRef = useRef<TankEngine | null>(null);
	if (!engineRef.current) {
		engineRef.current = new TankEngine();
	}

	const viewportRef = useRef({ width: 800, height: 500, dpr: 1 });
	const keysRef = useRef<Set<string>>(new Set());
	const mouseRef = useRef({
		x: 400,
		y: 250,
		leftDown: false,
		rightDown: false,
		hasMoved: false,
	});
	const leftStickRef = useRef<TouchStickState>({
		active: false,
		pointerId: -1,
		originX: 0,
		originY: 0,
		curX: 0,
		curY: 0,
		maxRadius: 48,
	});
	const rightStickRef = useRef<TouchStickState>({
		active: false,
		pointerId: -1,
		originX: 0,
		originY: 0,
		curX: 0,
		curY: 0,
		maxRadius: 48,
	});
	const lastAimAngleRef = useRef(0);

	const [hud, setHud] = useState<HudSnapshot>(() =>
		engineRef.current!.getHudSnapshot(),
	);
	const [nameDraft, setNameDraft] = useState("Hunter");
	const [selectedTeam, setSelectedTeam] = useState<TeamId>(0);
	const [statsExpanded, setStatsExpanded] = useState(false);
	const [upgradesHidden, setUpgradesHidden] = useState(false);
	const [boardExpanded, setBoardExpanded] = useState(false);

	useRegisterPlaygroundDismiss(boardExpanded || statsExpanded, () => {
		setBoardExpanded(false);
		setStatsExpanded(false);
	});

	const syncHud = useCallback(() => {
		const eng = engineRef.current;
		if (eng) setHud(eng.getHudSnapshot());
	}, []);

	// Automatically reopen upgrade shelf when a new tier unlocks
	const prevUpgradeSigRef = useRef("");
	useEffect(() => {
		const sig = hud.upgrades.join(",");
		if (sig && sig !== prevUpgradeSigRef.current) {
			setUpgradesHidden(false);
		}
		prevUpgradeSigRef.current = sig;
	}, [hud.upgrades]);

	const handleStartOrRespawn = useCallback(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.startPlayerMatch(nameDraft, selectedTeam);
		syncHud();
	}, [nameDraft, selectedTeam, syncHud]);

	const handleSpendStat = useCallback(
		(key: StatKey) => {
			const eng = engineRef.current;
			if (!eng) return;
			if (eng.spendStat(eng.getPlayer(), key)) {
				syncHud();
			}
		},
		[syncHud],
	);

	const handleUpgrade = useCallback(
		(classId: TankClassId) => {
			const eng = engineRef.current;
			if (!eng) return;
			if (eng.applyUpgrade(eng.getPlayer(), classId)) {
				syncHud();
			}
		},
		[syncHud],
	);

	const toggleAutoFire = useCallback(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.autoFire = !eng.autoFire;
		eng.showBanner(eng.autoFire ? "Auto-Fire: ON" : "Auto-Fire: OFF", 1.5);
		syncHud();
	}, [syncHud]);

	const toggleAutoSpin = useCallback(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.autoSpin = !eng.autoSpin;
		eng.showBanner(eng.autoSpin ? "Auto-Spin: ON" : "Auto-Spin: OFF", 1.5);
		syncHud();
	}, [syncHud]);

	// High-DPI canvas sizing (never broken square on open or rotation!)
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
			if (!mouseRef.current.hasMoved) {
				mouseRef.current.x = cssW * 0.65;
				mouseRef.current.y = cssH * 0.5;
			}
		};

		syncSize();
		const rafId = window.requestAnimationFrame(syncSize);
		const t1 = window.setTimeout(syncSize, 80);
		const t2 = window.setTimeout(syncSize, 240);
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

	// Keyboard controls: WASD / Arrows, 1-8 stats, E Auto-Fire, C Auto-Spin, Space Fire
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
			const eng = engineRef.current;
			if (!eng) return;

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

			if (eng.phase !== "playing") {
				if (code === "Enter") {
					handleStartOrRespawn();
				}
				return;
			}

			if (key === "e") {
				toggleAutoFire();
				return;
			}
			if (key === "c") {
				toggleAutoSpin();
				return;
			}

			// Classic diep.io 1..8 stat hotkeys
			if (key >= "1" && key <= "8") {
				const idx = Number.parseInt(key, 10) - 1;
				const meta = STAT_META[idx];
				if (meta) handleSpendStat(meta.key);
			}
		};

		const onKeyUp = (event: KeyboardEvent) => {
			keysRef.current.delete(event.code);
		};

		const onBlur = () => {
			keysRef.current.clear();
			mouseRef.current.leftDown = false;
			mouseRef.current.rightDown = false;
			leftStickRef.current.active = false;
			rightStickRef.current.active = false;
		};

		window.addEventListener("keydown", onKeyDown, { passive: false });
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, [handleSpendStat, handleStartOrRespawn, toggleAutoFire, toggleAutoSpin]);

	// Main 60 FPS Simulation & Canvas 2D Render Loop
	useEffect(() => {
		const canvas = canvasRef.current;
		const eng = engineRef.current;
		if (!canvas || !eng) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let lastHudPush = 0;

		const tick = (now: number) => {
			const rawDt = (now - lastNow) / 1000;
			lastNow = now;

			const vp = viewportRef.current;
			const keys = keysRef.current;
			const mouse = mouseRef.current;
			const lStick = leftStickRef.current;
			const rStick = rightStickRef.current;

			// 1. Movement vector (WASD / Arrows + Left Virtual Stick)
			let moveX =
				(keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
				(keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
			let moveY =
				(keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
				(keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);

			if (lStick.active) {
				const dx = lStick.curX - lStick.originX;
				const dy = lStick.curY - lStick.originY;
				const d = Math.hypot(dx, dy);
				if (d > 4) {
					const s = Math.min(1, d / lStick.maxRadius);
					moveX += (dx / d) * s;
					moveY += (dy / d) * s;
				}
			}

			const mMag = Math.hypot(moveX, moveY);
			if (mMag > 1) {
				moveX /= mMag;
				moveY /= mMag;
			}

			// 2. Aim & Fire (Right Virtual Stick on touch OR Mouse cursor on desktop)
			const baseScale = clamp(Math.min(vp.width, vp.height) / 760, 0.56, 1.15);
			const zoom = baseScale * eng.camZoom;
			const player = eng.getPlayer();

			let aimAngle = lastAimAngleRef.current;
			let aimWorldX = player.x + Math.cos(aimAngle) * 280;
			let aimWorldY = player.y + Math.sin(aimAngle) * 280;
			let firing = mouse.leftDown || keys.has("Space");
			const repelling = mouse.rightDown || keys.has("ShiftLeft") || keys.has("ShiftRight");

			if (rStick.active) {
				const dx = rStick.curX - rStick.originX;
				const dy = rStick.curY - rStick.originY;
				const d = Math.hypot(dx, dy);
				if (d > 6) {
					aimAngle = Math.atan2(dy, dx);
					lastAimAngleRef.current = aimAngle;
					const reach = 180 + Math.min(1, d / rStick.maxRadius) * 260;
					aimWorldX = player.x + Math.cos(aimAngle) * reach;
					aimWorldY = player.y + Math.sin(aimAngle) * reach;
					if (d > 14) firing = true;
				}
			} else if (mouse.hasMoved) {
				aimWorldX = eng.camX + (mouse.x - vp.width * 0.5) / zoom;
				aimWorldY = eng.camY + (mouse.y - vp.height * 0.5) / zoom;
				aimAngle = Math.atan2(aimWorldY - player.y, aimWorldX - player.x);
				lastAimAngleRef.current = aimAngle;
			} else if (mMag > 0.15) {
				// On touch when only left stick is used (no right stick), gently face movement direction
				aimAngle = Math.atan2(moveY, moveX);
				lastAimAngleRef.current = aimAngle;
				aimWorldX = player.x + Math.cos(aimAngle) * 280;
				aimWorldY = player.y + Math.sin(aimAngle) * 280;
			}

			const input: PlayerInputState = {
				moveX,
				moveY,
				aimAngle,
				aimWorldX,
				aimWorldY,
				firing,
				repelling,
			};

			eng.step(rawDt, input);
			renderTankArena(
				ctx,
				eng,
				vp.width,
				vp.height,
				vp.dpr,
				lStick,
				rStick,
			);

			if (now - lastHudPush > 110) {
				lastHudPush = now;
				setHud(eng.getHudSnapshot());
			}

			rafId = window.requestAnimationFrame(tick);
		};

		rafId = window.requestAnimationFrame(tick);
		return () => window.cancelAnimationFrame(rafId);
	}, []);

	// Unified Mouse + Multi-Touch Dual-Joystick Pointer Handlers
	const toLocal = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		return {
			x: event.clientX - rect.left,
			y: event.clientY - rect.top,
			w: rect.width,
		};
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const eng = engineRef.current;
		if (!eng || eng.phase !== "playing") return;

		const pos = toLocal(event);
		if (event.pointerType === "touch") {
			event.currentTarget.setPointerCapture(event.pointerId);
			const isLeftHalf = pos.x < pos.w * 0.5;
			if (isLeftHalf && !leftStickRef.current.active) {
				leftStickRef.current = {
					active: true,
					pointerId: event.pointerId,
					originX: pos.x,
					originY: pos.y,
					curX: pos.x,
					curY: pos.y,
					maxRadius: 48,
				};
			} else if (!rightStickRef.current.active) {
				rightStickRef.current = {
					active: true,
					pointerId: event.pointerId,
					originX: pos.x,
					originY: pos.y,
					curX: pos.x,
					curY: pos.y,
					maxRadius: 48,
				};
			}
			return;
		}

		// Desktop Mouse
		mouseRef.current.x = pos.x;
		mouseRef.current.y = pos.y;
		mouseRef.current.hasMoved = true;
		if (event.button === 0) mouseRef.current.leftDown = true;
		if (event.button === 2) mouseRef.current.rightDown = true;
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const pos = toLocal(event);
		if (event.pointerType === "touch") {
			if (
				leftStickRef.current.active &&
				leftStickRef.current.pointerId === event.pointerId
			) {
				leftStickRef.current.curX = pos.x;
				leftStickRef.current.curY = pos.y;
			}
			if (
				rightStickRef.current.active &&
				rightStickRef.current.pointerId === event.pointerId
			) {
				rightStickRef.current.curX = pos.x;
				rightStickRef.current.curY = pos.y;
			}
			return;
		}
		mouseRef.current.x = pos.x;
		mouseRef.current.y = pos.y;
		mouseRef.current.hasMoved = true;
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (event.pointerType === "touch") {
			if (leftStickRef.current.pointerId === event.pointerId) {
				leftStickRef.current.active = false;
				leftStickRef.current.pointerId = -1;
			}
			if (rightStickRef.current.pointerId === event.pointerId) {
				rightStickRef.current.active = false;
				rightStickRef.current.pointerId = -1;
			}
			return;
		}
		if (event.button === 0) mouseRef.current.leftDown = false;
		if (event.button === 2) mouseRef.current.rightDown = false;
	};

	const xpPct = clamp((hud.xpInLevel / Math.max(1, hud.xpForNext)) * 100, 0, 100);
	const visibleStats = hud.meleeOnly
		? STAT_META.filter((m) => MELEE_STAT_KEYS.includes(m.key))
		: STAT_META;
	const maxStatCap = hud.meleeOnly ? 10 : 7;
	const topLeaderScore = hud.leaderboard[0]?.score ?? 1;

	const hudPillClass =
		"inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800/95 bg-lessDarkBg/92 px-3 text-xs font-medium leading-none text-wheat shadow-lg shadow-black/25 backdrop-blur-sm transition-colors hover:border-zinc-700 hover:bg-greyBg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[680px]:h-9 @[680px]:min-w-9";

	return (
		<div
			className={`@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat ${className}`}
		>
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					onContextMenu={(e) => e.preventDefault()}
					aria-label="Tank Shooter arena"
					className="block h-full w-full cursor-crosshair touch-none"
				/>

				{/* ================= TOP-LEFT: QUICK TOGGLES & CLASS UPGRADES ================= */}
				{hud.phase === "playing" ? (
					<div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex max-w-[min(280px,64%)] flex-col gap-2">
						<div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
							<button
								type="button"
								aria-pressed={hud.autoFire}
								aria-label="Toggle auto-fire"
								onClick={(e) => {
									e.currentTarget.blur();
									toggleAutoFire();
								}}
								className={
									hud.autoFire
										? "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white shadow-lg shadow-black/25 transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[680px]:h-9 @[680px]:min-w-9"
										: hudPillClass
								}
								title="Toggle Auto-Fire (E)"
							>
								<FaCrosshairs className="h-3.5 w-3.5" aria-hidden="true" />
								<span>Auto</span>
							</button>

							<button
								type="button"
								aria-pressed={hud.autoSpin}
								aria-label="Toggle auto-spin"
								onClick={(e) => {
									e.currentTarget.blur();
									toggleAutoSpin();
								}}
								className={
									hud.autoSpin
										? "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white shadow-lg shadow-black/25 transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[680px]:h-9 @[680px]:min-w-9"
										: hudPillClass
								}
								title="Toggle Auto-Spin (C)"
							>
								<FaRotate className="h-3.5 w-3.5" aria-hidden="true" />
								<span className="hidden @[460px]:inline">Spin</span>
							</button>
						</div>

						{/* Tank Class Upgrade Cards (Lv 15 / 30 / 45) */}
						{hud.upgrades.length > 0 ? (
							<div className="pointer-events-auto">
								{upgradesHidden ? (
									<button
										type="button"
										onClick={() => setUpgradesHidden(false)}
										className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/70 bg-lessDarkBg/95 px-3 text-xs font-semibold leading-none text-[#c8c0ff] shadow-lg backdrop-blur-sm @[680px]:h-9"
									>
										<span>Upgrades ({hud.upgrades.length})</span>
										<FaChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
									</button>
								) : (
									<div className="rounded-xl border border-zinc-800 bg-lessDarkBg/94 p-2.5 shadow-xl backdrop-blur-sm">
										<div className="mb-2 flex items-center justify-between gap-2">
											<span className="text-xs font-semibold text-wheat">
												Class Upgrades
											</span>
											<button
												type="button"
												onClick={() => setUpgradesHidden(true)}
												className="inline-flex h-7 items-center justify-center rounded-md px-2 text-[11px] font-medium leading-none text-zinc-400 hover:bg-greyBg hover:text-wheat"
											>
												Hide
											</button>
										</div>
										<div className="grid grid-cols-2 gap-1.5">
											{hud.upgrades.map((clsId) => {
												const def = TANK_CLASSES[clsId];
												return (
													<button
														key={clsId}
														type="button"
														data-upgrade-card="true"
														onClick={() => handleUpgrade(clsId)}
														className="group flex cursor-pointer flex-col items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg p-2 transition-colors hover:border-[#a99bff]/70 hover:bg-greyBg active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
													>
														<TankPreviewBadge
															classId={clsId}
															team={hud.playerTeam}
															size={44}
														/>
														<span className="mt-1 truncate text-[11px] font-semibold leading-tight text-wheat">
															{def.name}
														</span>
													</button>
												);
											})}
										</div>
									</div>
								)}
							</div>
						) : null}
					</div>
				) : null}

				{/* ================= EVENT BANNER (below top controls on mobile to prevent overlap) ================= */}
				{hud.banner && hud.phase === "playing" ? (
					<div className="pointer-events-none absolute inset-x-4 top-15 z-20 flex justify-center @[680px]:top-2.5">
						<span className="inline-flex min-h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/94 px-3 py-1 text-center text-xs font-medium leading-none text-wheat shadow-lg backdrop-blur-sm">
							{hud.banner}
						</span>
					</div>
				) : null}

				{/* ================= TOP-RIGHT: LEADERBOARD ================= */}
				{hud.phase === "playing" ? (
					<div className="pointer-events-none absolute top-2.5 right-2.5 z-20 flex flex-col items-end">
						<button
							type="button"
							aria-expanded={boardExpanded}
							onClick={() => setBoardExpanded((v) => !v)}
							className={`pointer-events-auto ${hudPillClass} @[680px]:hidden [@media(max-height:440px)]:inline-flex`}
						>
							<FaTrophy className="h-3.5 w-3.5 text-[#a99bff]" aria-hidden="true" />
							<span>Top</span>
							{boardExpanded ? (
								<FaChevronUp className="h-2.5 w-2.5" aria-hidden="true" />
							) : (
								<FaChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
							)}
						</button>

						<div
							className={`${
								boardExpanded
									? "mt-1.5 flex"
									: "hidden @[680px]:flex [@media(max-height:440px)]:hidden"
							} w-48 flex-col gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/92 p-2.5 shadow-xl backdrop-blur-sm`}
						>
							<div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
								<span>Scoreboard</span>
								<FaTrophy className="h-3 w-3 text-[#a99bff]" aria-hidden="true" />
							</div>
							{hud.leaderboard.slice(0, 6).map((row) => {
								const pct = clamp(
									(row.score / Math.max(1, topLeaderScore)) * 100,
									10,
									100,
								);
								return (
									<div
										key={row.id}
										className="relative h-5 w-full overflow-hidden rounded-md bg-darkBg"
									>
										<div
											className="h-full rounded-md opacity-85 transition-[width] duration-200"
											style={{
												width: `${pct}%`,
												backgroundColor: TEAMS[row.team].fill,
											}}
										/>
										<div className="absolute inset-0 flex items-center justify-between px-2 text-[11px] font-semibold leading-none text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
											<span className="truncate">
												{row.isPlayer ? `${row.name} ★` : row.name}
											</span>
											<span className="ml-1 shrink-0 font-mono text-[10px] tabular-nums">
												{formatScore(row.score)}
											</span>
										</div>
									</div>
								);
							})}
						</div>
					</div>
				) : null}

				{/* ================= BOTTOM-LEFT: STAT UPGRADES ================= */}
				{hud.phase === "playing" ? (
					<div className="pointer-events-none absolute bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-2.5 z-30 flex flex-col items-start gap-1.5">
						<div
							className={`${
								statsExpanded ? "flex" : "hidden"
							} pointer-events-auto w-56 flex-col gap-1 rounded-xl border border-zinc-800 bg-lessDarkBg/95 p-2.5 shadow-xl backdrop-blur-sm @[680px]:flex`}
						>
							<div className="mb-0.5 flex items-center justify-between text-[11px] font-semibold text-zinc-300">
								<span>Stats</span>
								<span
									className={`font-mono tabular-nums ${
										hud.statPoints > 0 ? "text-[#a99bff]" : "text-zinc-500"
									}`}
								>
									{hud.statPoints} pts
								</span>
							</div>

							{visibleStats.map((meta) => {
								const val = hud.stats[meta.key];
								const canSpend = hud.statPoints > 0 && val < maxStatCap;
								return (
									<button
										key={meta.key}
										type="button"
										disabled={!canSpend}
										onClick={(e) => {
											e.currentTarget.blur();
											handleSpendStat(meta.key);
										}}
										className={`group relative flex h-9 w-full items-center overflow-hidden rounded-lg border border-zinc-800 bg-darkBg text-left transition-colors @[680px]:h-6 ${
											canSpend
												? "cursor-pointer hover:border-zinc-600 active:scale-[0.99]"
												: "cursor-default opacity-80"
										}`}
									>
										{/* Segmented stat bars */}
										<div className="flex h-full flex-1 gap-[2px] p-[2px]">
											{Array.from({ length: maxStatCap }).map((_, seg) => (
												<div
													key={seg}
													className="h-full flex-1 rounded-[3px]"
													style={{
														backgroundColor:
															seg < val
																? meta.color
																: "rgba(255,255,255,0.06)",
													}}
												/>
											))}
										</div>
										<span className="pointer-events-none absolute inset-x-0 flex items-center justify-between px-2 text-[11px] font-semibold leading-none text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] @[680px]:text-[10px]">
											<span>{meta.label}</span>
											<span className="hidden font-mono text-[9px] text-white/80 @[680px]:inline">
												{meta.hotkey}
											</span>
										</span>
										{canSpend ? (
											<span
												className="inline-flex h-full w-7 shrink-0 items-center justify-center font-bold text-[#14171a] @[680px]:w-5"
												style={{ backgroundColor: meta.color }}
											>
												+
											</span>
										) : null}
									</button>
								);
							})}
						</div>

						{/* Mobile toggle button anchored at bottom-left */}
						<button
							type="button"
							aria-expanded={statsExpanded}
							onClick={() => setStatsExpanded((v) => !v)}
							className={`pointer-events-auto @[680px]:hidden ${
								hud.statPoints > 0
									? "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white shadow-lg"
									: hudPillClass
							}`}
						>
							<FaPlus className="h-3 w-3" aria-hidden="true" />
							<span>
								Stats{hud.statPoints > 0 ? ` (${hud.statPoints})` : ""}
							</span>
						</button>
					</div>
				) : null}

				{/* ================= BOTTOM-CENTER: LEVEL, CLASS, SCORE & XP BAR ================= */}
				{hud.phase === "playing" ? (
					<div className="pointer-events-none absolute inset-x-0 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-10 flex justify-center pl-[104px] pr-[92px] @[420px]:pl-[112px] @[420px]:pr-[104px] @[680px]:px-64">
						<div className="flex w-full max-w-[200px] flex-col gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/92 px-3 py-2 shadow-lg backdrop-blur-sm @[460px]:max-w-xs @[680px]:max-w-sm">
							<div className="flex items-baseline justify-between gap-2 text-xs">
								<span className="truncate font-semibold text-wheat">
									{hud.playerName}
								</span>
								<span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-300">
									Score {formatScore(hud.score)}
								</span>
							</div>

							{/* Real Level & Class XP Bar */}
							<div className="relative h-4.5 w-full overflow-hidden rounded-md border border-zinc-800 bg-darkBg">
								<div
									className="h-full bg-[#a99bff] transition-[width] duration-150"
									style={{ width: `${hud.level >= LEVEL_CAP ? 100 : xpPct}%` }}
								/>
								<span className="absolute inset-0 flex items-center justify-center truncate px-2 font-mono text-[10px] font-semibold leading-none text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]">
									Lv {hud.level} · {hud.className}
								</span>
							</div>
						</div>
					</div>
				) : null}

				{/* ================= TITLE / RESPAWN OVERLAY ================= */}
				{hud.phase === "title" || hud.phase === "dead" ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-darkBg/65 p-3 backdrop-blur-[2px]">
						<div className="flex max-h-full w-full max-w-sm flex-col overflow-y-auto rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/70 [@media(max-height:460px)]:max-w-md [@media(max-height:460px)]:p-3.5">
							<div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-xl border border-zinc-800 bg-darkBg [@media(max-height:460px)]:hidden">
								<TankPreviewBadge
									classId={
										hud.phase === "dead" && hud.death
											? hud.death.classId
											: "twin"
									}
									team={selectedTeam}
									size={48}
								/>
							</div>

							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat [@media(max-height:460px)]:text-lg">
								{hud.phase === "dead" ? "Eliminated" : "Tank Shooter"}
							</h3>

							{hud.phase === "dead" && hud.death ? (
								<>
									<p className="mt-1 text-xs text-zinc-400">
										Destroyed by{" "}
										<span className="font-semibold text-wheat">
											{hud.death.killerName}
										</span>
										{hud.death.killerClass
											? ` (${TANK_CLASSES[hud.death.killerClass].name})`
											: ""}
									</p>

									<div className="mt-3 grid grid-cols-4 gap-1.5 text-center [@media(max-height:460px)]:mt-2">
										<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-1.5 py-2">
											<div className="text-[10px] text-zinc-400">Score</div>
											<div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-wheat">
												{formatScore(hud.death.score)}
											</div>
										</div>
										<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-1.5 py-2">
											<div className="text-[10px] text-zinc-400">Level</div>
											<div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-wheat">
												{hud.death.level}
											</div>
										</div>
										<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-1.5 py-2">
											<div className="text-[10px] text-zinc-400">Kills</div>
											<div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-wheat">
												{hud.death.kills}
											</div>
										</div>
										<div className="rounded-[10px] border border-zinc-800 bg-darkBg px-1.5 py-2">
											<div className="text-[10px] text-zinc-400">Time</div>
											<div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-wheat">
												{formatDuration(hud.death.aliveSec)}
											</div>
										</div>
									</div>
								</>
							) : (
								<p className="mt-1.5 text-xs leading-relaxed text-zinc-400 [@media(max-height:460px)]:hidden">
									Blast shapes and rival tanks to level up, upgrade stats, and
									evolve your class.
								</p>
							)}

							{/* Player Name + 4-Team Picker */}
							<div className="mt-3.5 flex flex-col gap-2 [@media(max-height:460px)]:mt-2">
								<input
									type="text"
									maxLength={14}
									value={nameDraft}
									onChange={(e) => setNameDraft(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") handleStartOrRespawn();
									}}
									placeholder="Tank name"
									aria-label="Tank name"
									className="h-11 w-full rounded-[10px] border border-zinc-800 bg-darkBg px-3 text-center text-base font-semibold text-wheat outline-none transition-colors placeholder:text-zinc-500 focus:border-[#a99bff] focus:ring-2 focus:ring-[#a99bff]/20 @[640px]:text-sm"
								/>

								<div className="grid grid-cols-4 gap-1.5">
									{TEAMS.map((t) => {
										const active = selectedTeam === t.id;
										return (
											<button
												key={t.id}
												type="button"
												aria-pressed={active}
												onClick={() => setSelectedTeam(t.id)}
												className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border text-xs font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 ${
													active
														? "border-[#a99bff] bg-greyBg text-wheat"
														: "border-zinc-800 bg-darkBg text-zinc-400 hover:border-zinc-700 hover:text-wheat"
												}`}
											>
												<span
													aria-hidden="true"
													className="h-2.5 w-2.5 shrink-0 rounded-full"
													style={{ backgroundColor: t.fill }}
												/>
												<span>{t.name}</span>
											</button>
										);
									})}
								</div>
							</div>

							<button
								type="button"
								onClick={handleStartOrRespawn}
								className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-5 text-sm font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] [@media(max-height:460px)]:mt-2.5"
							>
								{hud.phase === "dead" ? (
									<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
								) : (
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
								)}
								<span>
									{hud.phase === "dead" ? "Respawn" : "Enter Arena"}
								</span>
							</button>

							<p className="mt-3 text-[11px] leading-snug text-zinc-500 [@media(max-height:460px)]:hidden">
								<span className="hidden @[760px]:inline">
									<span className="font-mono text-zinc-400">WASD</span> move ·
									Mouse aim &amp; fire ·{" "}
									<span className="font-mono text-zinc-400">E</span> auto ·{" "}
									<span className="font-mono text-zinc-400">1–8</span> stats
								</span>
								<span className="@[760px]:hidden">
									Left thumb moves · Right thumb aims &amp; fires
								</span>
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
