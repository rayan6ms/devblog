import { useEffect, useRef, useState } from "react";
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

	const [themeId, setThemeId] = useState<ThemeId>("paper");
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
			const side = Math.max(
				140,
				Math.floor(Math.min(rect.width, rect.height)),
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

	const handleNewRound = () => {
		const w = worldRef.current;
		if (!w) return;
		setPaused(false);
		resetRound(w, false);
		setSnap(getSnapshot(w));
	};

	const btnClass =
		"inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium leading-none text-white/90 transition-colors hover:bg-white/12 active:scale-[0.97] @[440px]:px-3 @[440px]:text-xs";

	return (
		<div
			className="flex h-full w-full flex-col items-center justify-between gap-2 overflow-hidden p-2.5 select-none @container @[520px]:gap-3 @[520px]:p-4"
			style={{ backgroundColor: theme.bg }}
		>
			{/* Sleek scoreboard aligned cleanly to the board width */}
			<div
				className="flex w-full shrink-0 flex-col gap-1.5"
				style={{ maxWidth: `${Math.max(boardPx, 280)}px` }}
			>
				<div className="flex items-center justify-between gap-2 text-[11px] font-medium text-white/90 @[420px]:text-xs">
					{/* Team 0 */}
					<div className="flex min-w-0 items-center gap-1.5">
						<span
							className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-white/25"
							style={{ backgroundColor: theme.teams[0].tileHex }}
						/>
						<span className="truncate font-semibold tracking-tight">
							{theme.teams[0].name}
						</span>
						<span className="font-mono text-white/60 tabular-nums">
							{pct0}%
						</span>
					</div>

					{/* Center series score & phase badge */}
					<div className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[11px] leading-none text-white/85 tabular-nums">
						<span>{snap.wins[0]}</span>
						<span className="text-white/35">–</span>
						<span>{snap.wins[1]}</span>
						{snap.suddenDeath && snap.phase === "playing" && (
							<span
								className="ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tracking-wider uppercase"
								style={{
									backgroundColor: theme.accent,
									color: "#fff",
								}}
							>
								Overdrive
							</span>
						)}
					</div>

					{/* Team 1 */}
					<div className="flex min-w-0 items-center justify-end gap-1.5">
						<span className="font-mono text-white/60 tabular-nums">
							{pct1}%
						</span>
						<span className="truncate font-semibold tracking-tight">
							{theme.teams[1].name}
						</span>
						<span
							className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-white/25"
							style={{ backgroundColor: theme.teams[1].tileHex }}
						/>
					</div>
				</div>

				{/* Crisp territory tug-of-war bar with subtle 85% domination markers */}
				<div className="relative h-2 w-full overflow-hidden rounded-full border border-white/12 bg-black/40">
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
					{/* 15% and 85% domination finish line ticks */}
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

			{/* Responsive square board container */}
			<div
				ref={stageRef}
				className="relative flex min-h-0 w-full flex-1 items-center justify-center"
			>
				<div
					className="relative shrink-0 shadow-[0_18px_48px_rgba(0,0,0,0.48)]"
					style={{
						width: `${boardPx}px`,
						height: `${boardPx}px`,
					}}
				>
					<canvas
						ref={canvasRef}
						onPointerDown={handleCanvasPointerDown}
						aria-label="Binary Pong territory board"
						className="block h-full w-full cursor-pointer touch-none rounded-2xl"
					/>

					{/* Crisp winner banner overlay during domination sweep & celebration */}
					{snap.winner !== null && (
						<div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
							<div className="flex flex-col items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/82 px-5 py-3 text-center shadow-2xl backdrop-blur-md">
								<div className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white @[420px]:text-base">
									<span
										className="h-3 w-3 rounded-[4px] border border-white/30"
										style={{
											backgroundColor: theme.teams[snap.winner].tileHex,
										}}
									/>
									<span>{theme.teams[snap.winner].name} Wins</span>
								</div>
								<span className="font-mono text-[10px] tracking-widest text-white/60 uppercase">
									Round {snap.round} · Next up
								</span>
							</div>
						</div>
					)}
				</div>
			</div>

			{/* Compact single-row floating control pill */}
			<div className="flex w-full shrink-0 justify-center">
				<div
					className="inline-flex max-w-full items-center gap-0.5 rounded-full border p-1 shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-md @[440px]:gap-1"
					style={{
						backgroundColor: theme.surface,
						borderColor: theme.border,
					}}
				>
					<button
						type="button"
						onClick={cycleTheme}
						aria-label={`Theme: ${theme.label}`}
						className={btnClass}
					>
						<span className="inline-flex -space-x-1">
							<span
								className="h-2.5 w-2.5 rounded-full border border-black/30"
								style={{ backgroundColor: theme.teams[0].tileHex }}
							/>
							<span
								className="h-2.5 w-2.5 rounded-full border border-white/25"
								style={{ backgroundColor: theme.teams[1].tileHex }}
							/>
						</span>
						<span className="hidden @[380px]:inline">{theme.label}</span>
						<span className="@[380px]:hidden">{theme.shortLabel}</span>
					</button>

					<span className="h-3.5 w-px bg-white/12" aria-hidden="true" />

					<button
						type="button"
						onClick={cycleSpeed}
						aria-label={`Speed: ${speed}x`}
						className={`${btnClass} tabular-nums`}
					>
						<span>{speed}×</span>
					</button>

					<span className="h-3.5 w-px bg-white/12" aria-hidden="true" />

					<button
						type="button"
						onClick={() => setPaused((p) => !p)}
						aria-label={paused ? "Play" : "Pause"}
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/12 active:scale-[0.95]"
					>
						{paused ? (
							<svg
								aria-hidden="true"
								viewBox="0 0 16 16"
								className="h-3.5 w-3.5 translate-x-[0.5px]"
								fill="currentColor"
							>
								<path d="M4.5 3.2v9.6L12.8 8 4.5 3.2Z" />
							</svg>
						) : (
							<svg
								aria-hidden="true"
								viewBox="0 0 16 16"
								className="h-3.5 w-3.5"
								fill="currentColor"
							>
								<rect x="4" y="3.2" width="2.8" height="9.6" rx="0.8" />
								<rect x="9.2" y="3.2" width="2.8" height="9.6" rx="0.8" />
							</svg>
						)}
					</button>

					<button
						type="button"
						onClick={handleNewRound}
						aria-label="New round"
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/12 active:scale-[0.95]"
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							className="h-3.5 w-3.5"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M13 8a5 5 0 1 1-1.46-3.54L13 6" />
							<path d="M13 2.8V6H9.8" />
						</svg>
					</button>
				</div>
			</div>
		</div>
	);
}
