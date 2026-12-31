import { useEffect, useRef, useState } from "react";
import {
	FaArrowRotateRight,
	FaMoon,
	FaPause,
	FaPlay,
	FaSun,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import { FlappyAudio } from "./audio";
import {
	FIXED_STEP,
	MAX_CATCHUP,
	MAX_DELTA_SECONDS,
	beginRun,
	createRuntimeState,
	cycleSkyMood,
	flapBird,
	getNextMedalTarget,
	loadBestScore,
	loadSavedMuted,
	loadSavedSkin,
	resolveLayout,
	restartRound,
	saveMuted,
	saveSkin,
	stepGame,
	syncLayoutToState,
	toUiState,
} from "./engine";
import { BIRD_SKIN_LIST } from "./palettes";
import { renderFlappyWorld } from "./renderer";
import type { BirdSkinId, FlappyBirdControls, MedalTier, UiState } from "./types";

const INITIAL_UI_STATE: UiState = {
	phase: "ready",
	paused: false,
	score: 0,
	pipesCleared: 0,
	coinsCollected: 0,
	best: 0,
	isNewBest: false,
	medal: "none",
	skin: "gold",
	muted: false,
	timeOfDay: "Morning",
	isNight: false,
};

function shouldIgnoreKeyEvent(event: KeyboardEvent): boolean {
	const target = event.target;
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable || target.closest("input, textarea, select")) {
		return true;
	}
	if ((event.code === "Space" || event.code === "Enter") && target.closest("button, a")) {
		return true;
	}
	return false;
}

const MEDAL_STYLES: Record<
	Exclude<MedalTier, "none">,
	{
		label: string;
		outerA: string;
		outerB: string;
		innerA: string;
		innerB: string;
		star: string;
		stroke: string;
		ribbon: string;
	}
> = {
	bronze: {
		label: "Bronze Medal",
		outerA: "#f2b880",
		outerB: "#a85d28",
		innerA: "#df9253",
		innerB: "#8c4a1d",
		star: "#fde8cf",
		stroke: "#572d10",
		ribbon: "#b45309",
	},
	silver: {
		label: "Silver Medal",
		outerA: "#f1f5f9",
		outerB: "#94a3b8",
		innerA: "#dbe4ee",
		innerB: "#64748b",
		star: "#ffffff",
		stroke: "#334155",
		ribbon: "#475569",
	},
	gold: {
		label: "Gold Medal",
		outerA: "#fef08a",
		outerB: "#ca8a04",
		innerA: "#facc15",
		innerB: "#a16207",
		star: "#fffbeb",
		stroke: "#713f12",
		ribbon: "#b91c1c",
	},
	platinum: {
		label: "Platinum Medal",
		outerA: "#e0f2fe",
		outerB: "#6366f1",
		innerA: "#bae6fd",
		innerB: "#4f46e5",
		star: "#ffffff",
		stroke: "#1e1b4b",
		ribbon: "#674ff8",
	},
};

function MedalBadge({ tier }: { tier: MedalTier }) {
	if (tier === "none") {
		return (
			<div
				aria-hidden="true"
				className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-zinc-700 bg-darkBg/60 text-zinc-600"
			>
				<svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
					<path d="M12 2.75l2.58 5.23 5.77.84-4.18 4.07.99 5.75L12 15.92l-5.16 2.72.99-5.75L3.65 8.82l5.77-.84L12 2.75z" />
				</svg>
			</div>
		);
	}

	const style = MEDAL_STYLES[tier];
	const gradId = `flappy-medal-${tier}`;
	const innerId = `flappy-medal-inner-${tier}`;

	return (
		<div className="flex flex-col items-center gap-1">
			<svg
				viewBox="0 0 56 60"
				className="h-14 w-14 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
				role="img"
				aria-label={style.label}
			>
				<defs>
					<linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
						<stop offset="0%" stopColor={style.outerA} />
						<stop offset="100%" stopColor={style.outerB} />
					</linearGradient>
					<linearGradient id={innerId} x1="0%" y1="0%" x2="100%" y2="100%">
						<stop offset="0%" stopColor={style.innerA} />
						<stop offset="100%" stopColor={style.innerB} />
					</linearGradient>
				</defs>
				<path
					d="M17 4 L25 4 L28 19 L21 19 Z"
					fill={style.ribbon}
					stroke={style.stroke}
					strokeWidth="1.5"
					strokeLinejoin="round"
				/>
				<path
					d="M39 4 L31 4 L28 19 L35 19 Z"
					fill={style.ribbon}
					stroke={style.stroke}
					strokeWidth="1.5"
					strokeLinejoin="round"
				/>
				<circle
					cx="28"
					cy="36"
					r="19"
					fill={`url(#${gradId})`}
					stroke={style.stroke}
					strokeWidth="2.2"
				/>
				<circle
					cx="28"
					cy="36"
					r="14.2"
					fill={`url(#${innerId})`}
					stroke={style.stroke}
					strokeWidth="1.2"
					strokeOpacity="0.45"
				/>
				<path
					d="M18 28 A13 13 0 0 1 32 23"
					fill="none"
					stroke="#ffffff"
					strokeOpacity="0.55"
					strokeWidth="2"
					strokeLinecap="round"
				/>
				<path
					d="M28 26.5 L30.6 32 L36.6 32.8 L32.2 37 L33.3 43 L28 40.1 L22.7 43 L23.8 37 L19.4 32.8 L25.4 32 Z"
					fill={style.star}
					stroke={style.stroke}
					strokeWidth="1.1"
					strokeLinejoin="round"
				/>
			</svg>
			<span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
				{style.label}
			</span>
		</div>
	);
}

export default function FlappyBird(): React.JSX.Element {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const controlsRef = useRef<FlappyBirdControls | null>(null);
	const [uiState, setUiState] = useState<UiState>(INITIAL_UI_STATE);

	useRegisterPlaygroundDismiss(uiState.paused, () => {
		controlsRef.current?.togglePause();
	});

	useEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const initialMuted = loadSavedMuted();
		const initialSkin = loadSavedSkin();
		const audio = new FlappyAudio(initialMuted);

		const getDpr = () => Math.max(1, Math.min(window.devicePixelRatio || 1, 2));

		const measureLayout = () => {
			const rect = stage.getBoundingClientRect();
			const cssW = Math.max(1, Math.floor(stage.clientWidth || rect.width));
			const cssH = Math.max(1, Math.floor(stage.clientHeight || rect.height));
			return resolveLayout(cssW, cssH, getDpr());
		};

		let layout = measureLayout();
		let state = createRuntimeState(
			loadBestScore(),
			initialSkin,
			initialMuted,
			layout.viewWidth,
			layout.birdX,
		);

		const applyCanvasSize = (nextLayout: typeof layout) => {
			layout = nextLayout;
			if (canvas.width !== layout.widthPx || canvas.height !== layout.heightPx) {
				canvas.width = layout.widthPx;
				canvas.height = layout.heightPx;
			}
			syncLayoutToState(state, layout);
		};

		applyCanvasSize(layout);

		const sync = () => {
			setUiState(toUiState(state));
		};

		const handlePrimaryAction = () => {
			if (state.paused) return;

			if (state.phase === "ready") {
				beginRun(state);
				flapBird(state, audio);
				sync();
				return;
			}

			if (state.phase === "running") {
				flapBird(state, audio);
				return;
			}

			if (state.gameOverCooldown > 0) return;
			state = restartRound(state, true, audio);
			sync();
		};

		const handleRestart = () => {
			state = restartRound(state, false, audio);
			accumulator = 0;
			sync();
		};

		const handleTogglePause = () => {
			if (state.phase !== "running") return;
			state.paused = !state.paused;
			sync();
		};

		const handleSetSkin = (skin: BirdSkinId) => {
			if (state.skin === skin) return;
			state.skin = skin;
			saveSkin(skin);
			sync();
		};

		const handleToggleMute = () => {
			state.muted = !state.muted;
			audio.setMuted(state.muted);
			saveMuted(state.muted);
			sync();
		};

		const handleCycleSkyMood = () => {
			cycleSkyMood(state);
			sync();
		};

		controlsRef.current = {
			primaryAction: handlePrimaryAction,
			restart: handleRestart,
			togglePause: handleTogglePause,
			setSkin: handleSetSkin,
			toggleMute: handleToggleMute,
			cycleSkyMood: handleCycleSkyMood,
		};

		const handleKeyDown = (event: KeyboardEvent) => {
			if (shouldIgnoreKeyEvent(event)) return;

			if (event.code === "Space" || event.code === "ArrowUp" || event.code === "KeyW") {
				event.preventDefault();
				if (!event.repeat) {
					handlePrimaryAction();
				}
				return;
			}

			if (event.code === "KeyP" && !event.repeat) {
				event.preventDefault();
				handleTogglePause();
				return;
			}

			if (event.code === "KeyM" && !event.repeat) {
				event.preventDefault();
				handleToggleMute();
				return;
			}

			if ((event.code === "KeyR" || event.code === "Enter") && !event.repeat) {
				event.preventDefault();
				if (state.phase === "gameOver" && event.code === "Enter") {
					handlePrimaryAction();
				} else {
					handleRestart();
				}
			}
		};

		const handleVisibilityChange = () => {
			if (document.hidden && state.phase === "running" && !state.paused) {
				state.paused = true;
				sync();
			}
		};

		const handleResize = () => {
			applyCanvasSize(measureLayout());
			renderFlappyWorld(ctx, layout, state);
		};

		const observer = new ResizeObserver(handleResize);
		observer.observe(stage);
		window.addEventListener("resize", handleResize);
		window.addEventListener("keydown", handleKeyDown, { passive: false });
		document.addEventListener("visibilitychange", handleVisibilityChange);

		sync();
		stage.focus({ preventScroll: true });

		let rafId = 0;
		let lastTime = performance.now();
		let accumulator = 0;
		let lastTimeOfDay = toUiState(state).timeOfDay;

		const frame = (now: number) => {
			const rawDelta = Math.max(0, (now - lastTime) / 1000);
			lastTime = now;
			accumulator = Math.min(MAX_CATCHUP, accumulator + Math.min(MAX_DELTA_SECONDS, rawDelta));

			let uiChanged = false;
			while (accumulator >= FIXED_STEP) {
				const scoreBefore = state.score;
				const coinsBefore = state.coinsCollected;
				const phaseBefore = state.phase;
				stepGame(state, FIXED_STEP, audio);
				accumulator -= FIXED_STEP;

				if (
					state.score !== scoreBefore ||
					state.coinsCollected !== coinsBefore ||
					state.phase !== phaseBefore
				) {
					uiChanged = true;
				}
			}

			const currentTod = toUiState(state).timeOfDay;
			if (currentTod !== lastTimeOfDay) {
				lastTimeOfDay = currentTod;
				uiChanged = true;
			}

			if (uiChanged) {
				sync();
			}

			renderFlappyWorld(ctx, layout, state);
			rafId = window.requestAnimationFrame(frame);
		};

		renderFlappyWorld(ctx, layout, state);
		rafId = window.requestAnimationFrame(frame);

		return () => {
			window.cancelAnimationFrame(rafId);
			observer.disconnect();
			window.removeEventListener("resize", handleResize);
			window.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			controlsRef.current = null;
			audio.destroy();
		};
	}, []);

	const topBtnClass =
		"inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs font-medium text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] pointer-coarse:h-11 @[640px]:h-9 @[640px]:px-3.5";

	const nextMedal = getNextMedalTarget(uiState.score);

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[640px]:px-5 @[640px]:py-2.5">
				<div className="flex items-center justify-between gap-2">
					<div className="flex min-w-0 items-center gap-3 text-xs tabular-nums @[640px]:gap-4">
						<span className="text-zinc-400">
							Score <strong className="font-mono font-semibold text-wheat">{uiState.score}</strong>
						</span>
						<span className="text-zinc-400">
							Best <strong className="font-mono font-semibold text-wheat">{uiState.best}</strong>
						</span>
						{uiState.coinsCollected > 0 ? (
							<span className="hidden items-center gap-1.5 text-amber-300/90 @[460px]:inline-flex">
								<span
									aria-hidden="true"
									className="inline-block h-2.5 w-2.5 rounded-full border border-amber-700 bg-amber-300"
								/>
								<strong className="font-mono font-semibold">{uiState.coinsCollected}</strong>
							</span>
						) : null}

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.cycleSkyMood();
							}}
							title="Switch sky time of day (advances automatically as you score)"
							aria-label={`Sky mood: ${uiState.timeOfDay}. Click to switch`}
							className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-darkBg/75 px-2.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
						>
							{uiState.isNight ? (
								<FaMoon className="h-3 w-3 shrink-0 text-sky-300" aria-hidden="true" />
							) : (
								<FaSun className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
							)}
							<span className="hidden @[360px]:inline">{uiState.timeOfDay}</span>
						</button>
					</div>

					<div className="flex shrink-0 items-center gap-1.5 @[640px]:gap-2">
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.toggleMute();
							}}
							aria-label={uiState.muted ? "Unmute sound" : "Mute sound"}
							title={uiState.muted ? "Unmute sound (M)" : "Mute sound (M)"}
							className={`${topBtnClass} w-10 px-0 pointer-coarse:w-11 @[640px]:w-9 @[640px]:px-0`}
						>
							{uiState.muted ? (
								<FaVolumeXmark className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
							) : (
								<FaVolumeHigh className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							)}
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.togglePause();
							}}
							disabled={uiState.phase !== "running"}
							className={
								uiState.paused
									? "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold text-white transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] pointer-coarse:h-11 @[640px]:h-9 @[640px]:px-3.5"
									: topBtnClass
							}
						>
							{uiState.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span className="hidden @[400px]:inline">{uiState.paused ? "Resume" : "Pause"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.restart();
							}}
							className={topBtnClass}
						>
							<FaArrowRotateRight className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span className="hidden @[400px]:inline">Restart</span>
						</button>
					</div>
				</div>
			</div>

			{/* Canvas Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				onPointerDown={(event) => {
					if (event.button !== 0) return;
					if (event.target instanceof HTMLElement && event.target.closest("button")) {
						return;
					}
					controlsRef.current?.primaryAction();
				}}
				className="relative min-h-0 flex-1 cursor-pointer overflow-hidden bg-darkBg touch-none outline-none"
			>
				<canvas ref={canvasRef} className="block h-full w-full touch-none select-none" />

				{/* Ready Prompt + Compact Bird Plumage Picker */}
				{uiState.phase === "ready" && !uiState.paused ? (
					<div className="pointer-events-none absolute inset-x-0 top-[11%] flex flex-col items-center gap-2 px-4">
						<div className="rounded-xl border border-zinc-800/80 bg-darkBg/80 px-4 py-2 text-center shadow-lg shadow-black/25 backdrop-blur-md">
							<p className="text-xs font-medium text-wheat pointer-coarse:hidden">
								Press{" "}
								<kbd className="rounded border border-zinc-700 bg-lessDarkBg px-1.5 py-0.5 font-mono text-[11px] text-wheat">
									Space
								</kbd>{" "}
								or click to fly
							</p>
							<p className="hidden text-xs font-medium text-wheat pointer-coarse:block">
								Tap anywhere to fly
							</p>
						</div>

						<div
							role="radiogroup"
							aria-label="Bird plumage"
							className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-800/80 bg-darkBg/75 px-3 py-1.5 shadow-md shadow-black/20 backdrop-blur-md"
						>
							<span className="text-[11px] font-medium text-zinc-400">Bird</span>
							{BIRD_SKIN_LIST.map((skin) => {
								const active = uiState.skin === skin.id;
								return (
									<button
										key={skin.id}
										type="button"
										role="radio"
										aria-checked={active}
										aria-label={skin.label}
										title={skin.label}
										onClick={(event) => {
											event.stopPropagation();
											event.currentTarget.blur();
											controlsRef.current?.setSkin(skin.id);
										}}
										className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-all hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] ${
											active ? "bg-wheat/15 ring-2 ring-wheat" : "opacity-75 hover:opacity-100"
										}`}
									>
										<span
											className="h-3.5 w-3.5 rounded-full border border-black/35 shadow-inner"
											style={{ backgroundColor: skin.swatch }}
										/>
									</button>
								);
							})}
						</div>
					</div>
				) : null}

				{/* Paused Overlay */}
				{uiState.paused ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/60 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[268px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Paused
							</h3>
							<p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
								Score {uiState.score} · Best {uiState.best}
							</p>
							<div className="mt-4 flex flex-col gap-2">
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										controlsRef.current?.togglePause();
									}}
									className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Resume</span>
								</button>
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										controlsRef.current?.restart();
									}}
									className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-700 bg-darkBg/80 px-4 text-sm font-medium text-wheat transition-colors hover:border-zinc-500 hover:bg-greyBg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaArrowRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Restart</span>
								</button>
							</div>
						</div>
					</div>
				) : null}

				{/* Game Over Overlay */}
				{uiState.phase === "gameOver" ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/60 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[288px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Game Over
							</h3>
							{uiState.isNewBest && uiState.score > 0 ? (
								<p className="mt-0.5 text-xs font-medium text-[#c8c0ff]">New personal best</p>
							) : null}

							<div className="mt-3">
								<MedalBadge tier={uiState.medal} />
								{nextMedal ? (
									<p className="mt-1 text-[11px] text-zinc-400">
										{nextMedal.remaining} more for{" "}
										<span className="capitalize text-zinc-300">{nextMedal.tier}</span>
									</p>
								) : null}
							</div>

							<div className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-zinc-800/80 bg-darkBg/70 p-3">
								<div>
									<div className="text-[11px] text-zinc-400">Score</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.score}
									</div>
								</div>
								<div>
									<div className="text-[11px] text-zinc-400">Best</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.best}
									</div>
								</div>
							</div>

							{uiState.pipesCleared > 0 || uiState.coinsCollected > 0 ? (
								<p className="mt-2 font-mono text-[11px] tabular-nums text-zinc-400">
									{uiState.pipesCleared} pipes · {uiState.coinsCollected} coins
								</p>
							) : null}

							<button
								type="button"
								onClick={(event) => {
									event.stopPropagation();
									controlsRef.current?.primaryAction();
								}}
								className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
							>
								<FaArrowRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
								<span>Play Again</span>
							</button>
						</div>
					</div>
				) : null}
			</div>

			{/* Quiet Desktop Shortcut Hint */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[640px]:flex">
				<span className="font-mono text-zinc-300">Space / W / ↑ / Click</span>
				<span>flap</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">P</span>
				<span>pause</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">R</span>
				<span>restart</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">M</span>
				<span>mute</span>
			</div>
		</div>
	);
}
