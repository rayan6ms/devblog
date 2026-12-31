import { useCallback, useEffect, useRef, useState } from "react";
import {
	FaCloud,
	FaCloudSun,
	FaMoon,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSmog,
	FaSnowflake,
	FaSun,
} from "react-icons/fa6";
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

function MoodIcon({ phase }: { phase: Exclude<TimeMood, "cycle"> }) {
	if (phase === "night") {
		return <FaMoon className="h-3.5 w-3.5 shrink-0 text-[#c8c0ff]" aria-hidden="true" />;
	}
	if (phase === "day") {
		return <FaSun className="h-3.5 w-3.5 shrink-0 text-amber-200" aria-hidden="true" />;
	}
	return <FaCloudSun className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />;
}

function WeatherIcon({ weather }: { weather: WeatherMode }) {
	if (weather === "snow") {
		return <FaSnowflake className="h-3.5 w-3.5 shrink-0 text-sky-200" aria-hidden="true" />;
	}
	if (weather === "mist") {
		return <FaSmog className="h-3.5 w-3.5 shrink-0 text-zinc-300" aria-hidden="true" />;
	}
	return <FaCloud className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />;
}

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

	const handleNewRange = useCallback(() => {
		const world = worldRef.current;
		if (!world) return;
		const nextSeed = Math.floor(Math.random() * 900000) + 100000;
		reseedMountainWorld(world, nextSeed);
	}, []);

	// Focus container on mount so Space toggles pause instead of activating modal close button
	useEffect(() => {
		containerRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard shortcuts: Space pause/resume, R new range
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

			if (event.code === "Space" && !event.repeat) {
				event.preventDefault();
				setPaused((p) => !p);
			} else if (event.code === "KeyR" && !event.repeat) {
				event.preventDefault();
				handleNewRange();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [handleNewRange]);

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const btnClass = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-medium leading-none text-wheat/95 transition-colors hover:bg-greyBg/90 active:scale-[0.98] @[520px]:h-9 @[520px]:px-3 ${focusRing}`;
	const iconBtnClass = `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] leading-none text-wheat/95 transition-colors hover:bg-greyBg/90 active:scale-[0.96] @[520px]:h-9 @[520px]:w-9 ${focusRing}`;

	return (
		<div
			ref={containerRef}
			tabIndex={-1}
			className="@container relative h-full w-full select-none overflow-hidden bg-darkBg font-sans touch-none outline-none"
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

			{/* Compact single-row floating control dock */}
			<div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex justify-center @[520px]:bottom-4">
				<div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/85 p-1 shadow-2xl shadow-black/50 backdrop-blur-md @[520px]:gap-1">
					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							cycleMood();
						}}
						aria-label={`Time of day: ${mood === "cycle" ? `Cycle (${MOOD_LABELS[activePhase.id]})` : MOOD_LABELS[mood]}`}
						title="Cycle time of day"
						className={btnClass}
					>
						<MoodIcon phase={activePhase.id} />
						<span className="whitespace-nowrap">
							{MOOD_LABELS[mood]}
							{mood === "cycle" ? (
								<span className="hidden text-zinc-400 @[520px]:inline">
									{" "}
									· {MOOD_LABELS[activePhase.id]}
								</span>
							) : null}
						</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							cycleWeather();
						}}
						aria-label={`Weather: ${WEATHER_LABELS[weather]}`}
						title="Cycle weather"
						className={btnClass}
					>
						<WeatherIcon weather={weather} />
						<span className="whitespace-nowrap">{WEATHER_LABELS[weather]}</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							cycleSpeed();
						}}
						aria-label={`Speed: ${speed}x`}
						title="Change scroll speed"
						className={`${btnClass} min-w-11 font-mono tabular-nums @[520px]:min-w-10`}
					>
						<span>{speed}×</span>
					</button>

					<span className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					<button
						type="button"
						aria-pressed={paused}
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							setPaused((p) => !p);
						}}
						aria-label={paused ? "Resume animation" : "Pause animation"}
						title={paused ? "Resume (Space)" : "Pause (Space)"}
						className={
							paused
								? `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] bg-purpleContrast leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.96] @[520px]:h-9 @[520px]:w-9 ${focusRing}`
								: iconBtnClass
						}
					>
						{paused ? (
							<FaPlay className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
						) : (
							<FaPause className="h-3.5 w-3.5" aria-hidden="true" />
						)}
					</button>

					<button
						type="button"
						onClick={(e) => {
							if (e.detail > 0) e.currentTarget.blur();
							handleNewRange();
						}}
						aria-label="New mountain range"
						title="New mountain range (R)"
						className={iconBtnClass}
					>
						<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
					</button>
				</div>
			</div>
		</div>
	);
}
