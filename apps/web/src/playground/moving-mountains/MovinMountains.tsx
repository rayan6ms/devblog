import { useEffect, useRef, useState } from "react";
import {
	createMountainWorld,
	type MountainWorld,
	type RenderConfig,
	renderMountainScene,
	reseedMountainWorld,
	stepMountainWorld,
} from "./renderer";
import {
	resolveTheme,
	type SpeedPreset,
	type TimeMood,
	type WeatherMode,
} from "./themes";

const MOOD_ORDER: TimeMood[] = ["cycle", "sunset", "night", "dawn", "day"];
const WEATHER_ORDER: WeatherMode[] = ["clear", "mist", "snow"];
const SPEED_ORDER: SpeedPreset[] = [0.5, 1, 2];

const MOOD_LABELS: Record<TimeMood, string> = {
	cycle: "Cycle",
	sunset: "Sunset",
	night: "Night",
	dawn: "Dawn",
	day: "Day",
};

const WEATHER_LABELS: Record<WeatherMode, string> = {
	clear: "Clear",
	mist: "Mist",
	snow: "Snow",
};

const PHASE_DOT_COLORS: Record<Exclude<TimeMood, "cycle">, string> = {
	sunset: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]",
	night: "bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.8)]",
	dawn: "bg-rose-300 shadow-[0_0_8px_rgba(253,164,175,0.8)]",
	day: "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.8)]",
};

export default function MovinMountains() {
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const worldRef = useRef<MountainWorld | null>(null);

	const [mood, setMood] = useState<TimeMood>("cycle");
	const [weather, setWeather] = useState<WeatherMode>("clear");
	const [speed, setSpeed] = useState<SpeedPreset>(1);
	const [paused, setPaused] = useState(false);
	const [activePhase, setActivePhase] = useState<{
		id: Exclude<TimeMood, "cycle">;
		label: string;
	}>({ id: "sunset", label: "Firewatch" });

	const configRef = useRef<RenderConfig>({
		mood,
		weather,
		speed,
		paused,
	});
	configRef.current = { mood, weather, speed, paused };

	const activePhaseIdRef = useRef<Exclude<TimeMood, "cycle">>("sunset");

	// Drag / parallax tracking refs
	const dragRef = useRef<{
		active: boolean;
		pointerId: number | null;
		lastX: number;
		lastTime: number;
	}>({
		active: false,
		pointerId: null,
		lastX: 0,
		lastTime: 0,
	});

	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;

		const ctx = canvas.getContext("2d", { alpha: false });
		if (!ctx) return;

		const initialSeed = Math.floor(Math.random() * 900000) + 100000;

		const syncSize = () => {
			const rect = container.getBoundingClientRect();
			const w = Math.max(1, Math.round(rect.width));
			const h = Math.max(1, Math.round(rect.height));
			const dpr = Math.min(window.devicePixelRatio || 1, 2);

			const targetW = Math.round(w * dpr);
			const targetH = Math.round(h * dpr);
			if (canvas.width !== targetW || canvas.height !== targetH) {
				canvas.width = targetW;
				canvas.height = targetH;
			}

			if (!worldRef.current) {
				worldRef.current = createMountainWorld(w, h, dpr, initialSeed);
			} else {
				worldRef.current.width = w;
				worldRef.current.height = h;
				worldRef.current.dpr = dpr;
			}
		};

		syncSize();
		const observer = new ResizeObserver(() => {
			syncSize();
			if (worldRef.current) {
				const theme = resolveTheme(
					configRef.current.mood,
					worldRef.current.cyclePhase,
				);
				renderMountainScene(
					ctx,
					worldRef.current,
					theme,
					configRef.current.weather,
				);
			}
		});
		observer.observe(container);

		let rafId = 0;
		let lastTs = performance.now();

		const frame = (now: number) => {
			const dt = Math.max(0.001, (now - lastTs) / 1000);
			lastTs = now;

			const world = worldRef.current;
			if (world && world.width > 1 && world.height > 1) {
				const theme = stepMountainWorld(world, dt, configRef.current);
				renderMountainScene(ctx, world, theme, configRef.current.weather);

				if (theme.id !== activePhaseIdRef.current) {
					activePhaseIdRef.current = theme.id;
					setActivePhase({ id: theme.id, label: theme.label });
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

	// Sync badge immediately when user manually picks a mood
	useEffect(() => {
		if (mood !== "cycle") {
			const theme = resolveTheme(mood, 0);
			activePhaseIdRef.current = theme.id;
			setActivePhase({ id: theme.id, label: theme.label });
		}
	}, [mood]);

	const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (e.button !== 0 && e.pointerType === "mouse") return;
		e.currentTarget.setPointerCapture(e.pointerId);
		dragRef.current = {
			active: true,
			pointerId: e.pointerId,
			lastX: e.clientX,
			lastTime: performance.now(),
		};
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const world = worldRef.current;
		const container = containerRef.current;
		if (!world || !container) return;

		const rect = container.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
			world.pointerTargetX = Math.max(-1, Math.min(1, nx));
			world.pointerTargetY = Math.max(-1, Math.min(1, ny));
		}

		if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
			const now = performance.now();
			const dx = e.clientX - dragRef.current.lastX;
			const dt = Math.max(0.008, (now - dragRef.current.lastTime) / 1000);
			// Dragging left pulls mountains faster forward (natural pan direction)
			const instantVel = (-dx / dt) * 0.85;
			world.dragVelocity = Math.max(
				-420,
				Math.min(520, world.dragVelocity * 0.5 + instantVel * 0.5),
			);
			dragRef.current.lastX = e.clientX;
			dragRef.current.lastTime = now;
		}
	};

	const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (dragRef.current.pointerId === e.pointerId) {
			dragRef.current.active = false;
			dragRef.current.pointerId = null;
			if (e.currentTarget.hasPointerCapture(e.pointerId)) {
				e.currentTarget.releasePointerCapture(e.pointerId);
			}
		}
	};

	const handlePointerLeave = () => {
		const world = worldRef.current;
		if (world && !dragRef.current.active) {
			world.pointerTargetX = 0;
			world.pointerTargetY = 0;
		}
	};

	const cycleMood = () => {
		setMood((prev) => {
			const next = MOOD_ORDER[(MOOD_ORDER.indexOf(prev) + 1) % MOOD_ORDER.length];
			return next;
		});
	};

	const cycleWeather = () => {
		setWeather(
			(prev) =>
				WEATHER_ORDER[(WEATHER_ORDER.indexOf(prev) + 1) % WEATHER_ORDER.length],
		);
	};

	const cycleSpeed = () => {
		setSpeed(
			(prev) => SPEED_ORDER[(SPEED_ORDER.indexOf(prev) + 1) % SPEED_ORDER.length],
		);
	};

	const handleNewRange = () => {
		const world = worldRef.current;
		if (!world) return;
		const nextSeed = Math.floor(Math.random() * 900000) + 100000;
		reseedMountainWorld(world, nextSeed);
	};

	const btnClass =
		"inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.97] @[440px]:px-3 @[440px]:text-xs";

	return (
		<div
			ref={containerRef}
			className="relative h-full w-full overflow-hidden bg-slate-950 select-none touch-none @container"
		>
			<canvas
				ref={canvasRef}
				className="block h-full w-full cursor-grab active:cursor-grabbing"
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				onPointerCancel={handlePointerUp}
				onPointerLeave={handlePointerLeave}
			/>

			{/* Minimal corner sky mood indicator */}
			<div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 rounded-full border border-white/12 bg-slate-950/35 px-2.5 py-1 text-[11px] font-medium text-white/85 backdrop-blur-md @[480px]:top-3.5 @[480px]:left-3.5">
				<span
					className={`h-2 w-2 shrink-0 rounded-full ${PHASE_DOT_COLORS[activePhase.id]}`}
				/>
				<span className="leading-none">
					{mood === "cycle"
						? `Cycle · ${activePhase.label}`
						: activePhase.label}
				</span>
			</div>

			{/* Compact single-row floating control pill docked over the lower lake */}
			<div className="pointer-events-none absolute inset-x-2 bottom-2.5 flex justify-center @[480px]:bottom-3.5">
				<div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded-full border border-white/14 bg-slate-950/55 p-1 shadow-[0_8px_28px_rgba(0,0,0,0.42)] backdrop-blur-md @[440px]:gap-1">
					<button
						type="button"
						onClick={cycleMood}
						aria-label={`Time of day: ${MOOD_LABELS[mood]}`}
						className={btnClass}
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							className="h-3.5 w-3.5 shrink-0 opacity-85"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<circle cx="8" cy="8" r="3" />
							<path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
						</svg>
						<span>{MOOD_LABELS[mood]}</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={cycleWeather}
						aria-label={`Weather: ${WEATHER_LABELS[weather]}`}
						className={btnClass}
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							className="h-3.5 w-3.5 shrink-0 opacity-85"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M4.2 11.5h7.6a2.4 2.4 0 0 0 .4-4.76A3.6 3.6 0 0 0 5.3 5.9a2.8 2.8 0 0 0-1.1 5.6Z" />
						</svg>
						<span>{WEATHER_LABELS[weather]}</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={cycleSpeed}
						aria-label={`Speed: ${speed}x`}
						className={`${btnClass} tabular-nums`}
					>
						<span>{speed}×</span>
					</button>

					<span className="h-3.5 w-px bg-white/14" aria-hidden="true" />

					<button
						type="button"
						onClick={() => setPaused((p) => !p)}
						aria-label={paused ? "Play" : "Pause"}
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.95]"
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
						onClick={handleNewRange}
						aria-label="New mountain range"
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full leading-none text-white/90 transition-colors hover:bg-white/14 active:scale-[0.95]"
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
