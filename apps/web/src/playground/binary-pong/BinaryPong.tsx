import { useCallback, useEffect, useRef, useState } from "react";
import { FaArrowRotateRight, FaPause, FaPlay } from "react-icons/fa6";
import {
	type BinaryPongSnapshot,
	type BinaryPongWorld,
	createWorld,
	dropOrbAt,
	getSnapshot,
	GRID_SIZE,
	resetRound,
	stepWorld,
	TOTAL_CELLS,
	WIN_THRESHOLD,
} from "./engine";
import { renderBinaryPong } from "./renderer";
import { BINARY_THEMES, getThemeById, type ThemeId } from "./themes";

const SPEED_PRESETS = [1, 2, 3] as const;
type SpeedPreset = (typeof SPEED_PRESETS)[number];

export default function BinaryPong() {
	const stageRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const worldRef = useRef<BinaryPongWorld | null>(null);

	const [themeId, setThemeId] = useState<ThemeId>("devblog");
	const [speed, setSpeed] = useState<SpeedPreset>(1);
	const [paused, setPaused] = useState(false);
	const [boardPx, setBoardPx] = useState(320);
	const [snap, setSnap] = useState<BinaryPongSnapshot>(() => ({
		round: 1,
		counts: [TOTAL_CELLS / 2, TOTAL_CELLS / 2],
		wins: [0, 0],
		ballCounts: [1, 1],
		phase: "playing",
		winner: null,
		suddenDeath: false,
		elapsed: 0,
	}));

	const settingsRef = useRef({ themeId, speed, paused });
	settingsRef.current = { themeId, speed, paused };
	const boardPxRef = useRef(boardPx);

	const handleNewRound = useCallback(() => {
		const w = worldRef.current;
		if (!w) return;
		setPaused(false);
		resetRound(w, false);
		setSnap(getSnapshot(w));
	}, []);

	useEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		if (!worldRef.current) {
			worldRef.current = createWorld();
		}

		const syncBoardSize = () => {
			const rect = stage.getBoundingClientRect();
			// Reserve 48px inside the stage column for the scoreboard directly above the board.
			const availableHeight = Math.max(140, rect.height - 48);
			const side = Math.max(
				140,
				Math.floor(Math.min(rect.width, availableHeight)),
			);
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const targetBuf = Math.round(side * dpr);

			if (canvas.width !== targetBuf || canvas.height !== targetBuf) {
				canvas.width = targetBuf;
				canvas.height = targetBuf;
			}
			if (boardPxRef.current !== side) {
				boardPxRef.current = side;
				setBoardPx(side);
			}
		};

		syncBoardSize();
		const observer = new ResizeObserver(() => {
			syncBoardSize();
			const w = worldRef.current;
			if (w) {
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				renderBinaryPong(
					ctx,
					w,
					getThemeById(settingsRef.current.themeId),
					boardPxRef.current,
					dpr,
					performance.now() / 1000,
				);
			}
		});
		observer.observe(stage);

		let rafId = 0;
		let lastTs = performance.now();
		let uiAcc = 0;

		const frame = (now: number) => {
			const dt = Math.max(0.001, (now - lastTs) / 1000);
			lastTs = now;

			const w = worldRef.current;
			if (w) {
				stepWorld(
					w,
					dt,
					settingsRef.current.speed,
					settingsRef.current.paused,
				);
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				renderBinaryPong(
					ctx,
					w,
					getThemeById(settingsRef.current.themeId),
					boardPxRef.current,
					dpr,
					now / 1000,
				);

				uiAcc += dt;
				if (uiAcc >= 0.08) {
					uiAcc = 0;
					setSnap(getSnapshot(w));
				}
			}

			rafId = window.requestAnimationFrame(frame);
		};

		rafId = window.requestAnimationFrame(frame);

		return () => {
			window.cancelAnimationFrame(rafId);
			observer.disconnect();
		};
	}, []);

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
			if (event.key === " ") {
				event.preventDefault();
				setPaused((p) => !p);
			} else if (event.key.toLowerCase() === "r") {
				event.preventDefault();
				handleNewRound();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [handleNewRound]);

	const theme = getThemeById(themeId);
	const pct0 = Math.round((snap.counts[0] / TOTAL_CELLS) * 100);
	const pct1 = 100 - pct0;
	const exactShare0 = (snap.counts[0] / TOTAL_CELLS) * 100;
	const winPct = Math.round(WIN_THRESHOLD * 100);

	const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const world = worldRef.current;
		const canvas = canvasRef.current;
		if (!world || !canvas) return;
		const rect = canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return;
		const gx = ((e.clientX - rect.left) / rect.width) * GRID_SIZE;
		const gy = ((e.clientY - rect.top) / rect.height) * GRID_SIZE;
		dropOrbAt(world, gx, gy);
	};

	const cycleTheme = () => {
		setThemeId((prev) => {
			const idx = BINARY_THEMES.findIndex((t) => t.id === prev);
			return BINARY_THEMES[(idx + 1) % BINARY_THEMES.length].id;
		});
	};

	const cycleSpeed = () => {
		setSpeed(
			(prev) =>
				SPEED_PRESETS[(SPEED_PRESETS.indexOf(prev) + 1) % SPEED_PRESETS.length],
		);
	};

	const controlBtnClass =
		"inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg px-3 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-700 hover:bg-greyBg active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[560px]:h-9 @[560px]:min-w-9";

	return (
		<div className="@container flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat">
			{/* Centered stage grouping scoreboard + square board together */}
			<div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center p-3 @[560px]:p-5">
				<div
					ref={stageRef}
					className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-2.5"
				>
					{/* Scoreboard locked to exact board width & mathematically centered */}
					<div
						className="flex w-full shrink-0 flex-col gap-1.5"
						style={{ maxWidth: `${boardPx}px` }}
					>
						<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
							{/* Team 0 */}
							<div className="flex min-w-0 items-center gap-1.5">
								<span
									aria-hidden="true"
									className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-white/25"
									style={{ backgroundColor: theme.teams[0].tileHex }}
								/>
								<span className="truncate font-semibold text-wheat">
									{theme.teams[0].name}
								</span>
								<span className="font-mono text-zinc-400 tabular-nums">
									{pct0}%
								</span>
							</div>

							{/* Center series score & overdrive badge */}
							<div className="flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-800 bg-lessDarkBg px-2.5 py-1 font-mono text-xs leading-none text-wheat tabular-nums">
								<span>{snap.wins[0]}</span>
								<span className="text-zinc-500">–</span>
								<span>{snap.wins[1]}</span>
								{snap.suddenDeath && snap.phase === "playing" && (
									<span className="ml-1 rounded bg-purpleContrast/25 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#c8c0ff] uppercase">
										Overdrive
									</span>
								)}
							</div>

							{/* Team 1 */}
							<div className="flex min-w-0 items-center justify-end gap-1.5">
								<span className="font-mono text-zinc-400 tabular-nums">
									{pct1}%
								</span>
								<span className="truncate font-semibold text-wheat">
									{theme.teams[1].name}
								</span>
								<span
									aria-hidden="true"
									className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-white/25"
									style={{ backgroundColor: theme.teams[1].tileHex }}
								/>
							</div>
						</div>

						{/* Territory tug-of-war bar with domination markers */}
						<div className="relative h-2 w-full overflow-hidden rounded-full border border-zinc-800 bg-lessDarkBg">
							<div
								className="h-full transition-[width] duration-100 ease-out"
								style={{
									width: `${exactShare0}%`,
									backgroundColor: theme.teams[0].tileHex,
								}}
							/>
							<div
								className="pointer-events-none absolute inset-y-0 right-0 transition-[width] duration-100 ease-out"
								style={{
									width: `${100 - exactShare0}%`,
									backgroundColor: theme.teams[1].tileHex,
								}}
							/>
							<span
								aria-hidden="true"
								className="pointer-events-none absolute inset-y-0 w-px bg-white/45"
								style={{ left: `${100 - winPct}%` }}
							/>
							<span
								aria-hidden="true"
								className="pointer-events-none absolute inset-y-0 w-px bg-white/45"
								style={{ left: `${winPct}%` }}
							/>
						</div>
					</div>

					{/* Square board canvas */}
					<div
						className="relative shrink-0 overflow-hidden rounded-xl border border-zinc-800 shadow-xl shadow-black/45"
						style={{
							width: `${boardPx}px`,
							height: `${boardPx}px`,
						}}
					>
						<canvas
							ref={canvasRef}
							onPointerDown={handleCanvasPointerDown}
							aria-label="Binary Pong territory board — tap to drop a power orb"
							className="block h-full w-full cursor-pointer touch-none"
						/>

						{snap.winner !== null && (
							<div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-darkBg/45 p-4 backdrop-blur-[2px]">
								<div className="flex flex-col items-center gap-1 rounded-2xl border border-zinc-800 bg-lessDarkBg/95 px-5 py-3.5 text-center shadow-2xl shadow-black/60">
									<div className="flex items-center gap-2 font-somerton text-xl uppercase tracking-[0.06em] text-wheat">
										<span
											aria-hidden="true"
											className="h-3 w-3 rounded-[4px] border border-white/25"
											style={{
												backgroundColor: theme.teams[snap.winner].tileHex,
											}}
										/>
										<span>{theme.teams[snap.winner].name} Wins</span>
									</div>
									<span className="font-mono text-xs text-zinc-400">
										Round {snap.round} · Next up
									</span>
								</div>
							</div>
						)}
					</div>
				</div>
			</div>

			{/* Grounded DevBlog bottom control bar */}
			<div className="shrink-0 border-t border-zinc-800 bg-lessDarkBg px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] @[560px]:px-5 @[560px]:py-2.5">
				<div className="mx-auto flex w-full max-w-[680px] items-center justify-between gap-2">
					<p className="hidden text-xs text-zinc-500 @[720px]:block">
						Click board to drop an orb ·{" "}
						<span className="font-mono text-zinc-400">Space</span> pause ·{" "}
						<span className="font-mono text-zinc-400">R</span> reset
					</p>

					<div className="flex flex-1 items-center justify-between gap-1.5 @[720px]:flex-none @[720px]:justify-end">
						<button
							type="button"
							onClick={cycleTheme}
							aria-label={`Theme: ${theme.label}`}
							className={`${controlBtnClass} flex-1 @[560px]:flex-none`}
						>
							<span aria-hidden="true" className="inline-flex -space-x-1">
								<span
									className="h-2.5 w-2.5 rounded-full border border-black/30"
									style={{ backgroundColor: theme.teams[0].tileHex }}
								/>
								<span
									className="h-2.5 w-2.5 rounded-full border border-white/25"
									style={{ backgroundColor: theme.teams[1].tileHex }}
								/>
							</span>
							<span className="truncate">{theme.label}</span>
						</button>

						<button
							type="button"
							onClick={cycleSpeed}
							aria-label={`Speed: ${speed}x`}
							className={`${controlBtnClass} font-mono tabular-nums`}
						>
							<span>{speed}×</span>
						</button>

						<button
							type="button"
							onClick={() => setPaused((p) => !p)}
							aria-label={paused ? "Resume simulation" : "Pause simulation"}
							className={
								paused
									? "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[560px]:h-9 @[560px]:min-w-9"
									: controlBtnClass
							}
						>
							{paused ? (
								<FaPlay className="h-3 w-3" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3" aria-hidden="true" />
							)}
							<span className="hidden @[440px]:inline">
								{paused ? "Resume" : "Pause"}
							</span>
						</button>

						<button
							type="button"
							onClick={handleNewRound}
							aria-label="New round"
							className={controlBtnClass}
						>
							<FaArrowRotateRight className="h-3 w-3" aria-hidden="true" />
							<span className="hidden @[440px]:inline">Reset</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
