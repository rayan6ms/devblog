import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	FaBug,
	FaEye,
	FaForward,
	FaLeaf,
	FaMountain,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSeedling,
	FaShieldHalved,
	FaSpider,
	FaWaveSquare,
} from "react-icons/fa6";
import { AntColonyEngine } from "./engine";
import { AntTerrariumRenderer } from "./renderer";
import { type SandboxTool, type SimHudSnapshot, clamp } from "./types";

function computeLogicalWorld(cssW: number, cssH: number): { w: number; h: number } {
	const aspect = cssW / Math.max(1, cssH);
	if (aspect < 0.9) {
		const w = 720;
		const h = clamp(Math.round(w / Math.max(0.45, aspect)), 820, 1220);
		return { w, h };
	}
	const w = 1360;
	const h = clamp(Math.round(w / clamp(aspect, 1.0, 2.35)), 580, 1020);
	return { w, h };
}

export default function AntSimulator({ className = "" }: { className?: string }) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const engineRef = useRef<AntColonyEngine | null>(null);
	if (!engineRef.current) {
		engineRef.current = new AntColonyEngine(1360, 820, 0);
	}
	const rendererRef = useRef<AntTerrariumRenderer | null>(null);
	if (!rendererRef.current) {
		rendererRef.current = new AntTerrariumRenderer();
	}

	const viewportRef = useRef({ width: 800, height: 500, dpr: 1 });
	const initializedAspectRef = useRef<"none" | "portrait" | "landscape">("none");
	const paintingRef = useRef({
		active: false,
		pointerId: -1,
		lastX: -999,
		lastY: -999,
	});

	const [tool, setTool] = useState<SandboxTool>("watch");
	const [showPheromones, setShowPheromones] = useState(true);
	const [paused, setPaused] = useState(false);
	const [speedPreset, setSpeedPreset] = useState<1 | 2 | 3>(1);
	const [hud, setHud] = useState<SimHudSnapshot>(() => engineRef.current!.getHudSnapshot());

	const toolRef = useRef<SandboxTool>(tool);
	toolRef.current = tool;
	const pheroRef = useRef(showPheromones);
	pheroRef.current = showPheromones;
	const pausedRef = useRef(paused);
	pausedRef.current = paused;
	const speedRef = useRef<1 | 2 | 3>(speedPreset);
	speedRef.current = speedPreset;

	const syncHud = useCallback(() => {
		const eng = engineRef.current;
		if (eng) setHud(eng.getHudSnapshot());
	}, []);

	const handleCycleBiome = useCallback(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.cycleBiome();
		syncHud();
	}, [syncHud]);

	const handleReset = useCallback(() => {
		const eng = engineRef.current;
		if (!eng) return;
		eng.reset(eng.worldW, eng.worldH, eng.biomeIdx);
		syncHud();
	}, [syncHud]);

	// Crisp DPR canvas sync + aspect-matched terrarium initialization
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		const eng = engineRef.current;
		if (!stage || !canvas || !eng) return;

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

			const orientation = cssH > cssW * 1.05 ? "portrait" : "landscape";
			if (initializedAspectRef.current !== orientation) {
				initializedAspectRef.current = orientation;
				const { w, h } = computeLogicalWorld(cssW, cssH);
				eng.reset(w, h, eng.biomeIdx);
				syncHud();
			}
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
	}, [syncHud]);

	// Keyboard shortcuts: Space pause, 1-4 sandbox tools
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable || target.closest("input, textarea, select, button, a"))
			) {
				return;
			}
			if (event.key === " ") {
				event.preventDefault();
				setPaused((v) => !v);
			} else if (event.key === "1") {
				setTool("watch");
			} else if (event.key === "2") {
				setTool("food");
			} else if (event.key === "3") {
				setTool("rock");
			} else if (event.key === "4") {
				setTool("spider");
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	// Main 60 FPS Simulation & Render Loop
	useEffect(() => {
		const canvas = canvasRef.current;
		const eng = engineRef.current;
		const renderer = rendererRef.current;
		if (!canvas || !eng || !renderer) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let lastHudPush = 0;

		const tick = (now: number) => {
			const rawDt = (now - lastNow) / 1000;
			lastNow = now;

			if (!pausedRef.current) {
				const steps = speedRef.current;
				for (let s = 0; s < steps; s += 1) {
					eng.step(rawDt, 1);
				}
			}

			const vp = viewportRef.current;
			renderer.render(ctx, eng, vp.width, vp.height, vp.dpr, pheroRef.current);

			if (now - lastHudPush > 150) {
				lastHudPush = now;
				setHud(eng.getHudSnapshot());
			}

			rafId = window.requestAnimationFrame(tick);
		};

		rafId = window.requestAnimationFrame(tick);
		return () => window.cancelAnimationFrame(rafId);
	}, []);

	// Interactive Sandbox Pointer Handlers (Drop Food, Place Rock, Spawn Spider)
	const applyToolAt = useCallback(
		(clientX: number, clientY: number, isDrag: boolean) => {
			const canvas = canvasRef.current;
			const eng = engineRef.current;
			const activeTool = toolRef.current;
			if (!canvas || !eng || activeTool === "watch") return;

			const rect = canvas.getBoundingClientRect();
			const wx = ((clientX - rect.left) / Math.max(1, rect.width)) * eng.worldW;
			const wy = ((clientY - rect.top) / Math.max(1, rect.height)) * eng.worldH;

			const p = paintingRef.current;
			const minSpacing = activeTool === "rock" ? 42 : activeTool === "food" ? 38 : 9999;
			if (isDrag && Math.hypot(wx - p.lastX, wy - p.lastY) < minSpacing) {
				return;
			}
			p.lastX = wx;
			p.lastY = wy;

			let changed = false;
			if (activeTool === "food") {
				const kinds = ["apple", "berry", "seeds"] as const;
				changed = eng.dropFoodAt(wx, wy, kinds[Math.floor(Math.random() * kinds.length)]);
			} else if (activeTool === "rock") {
				changed = !isDrag && eng.removeRockAt(wx, wy) ? true : eng.placeRockAt(wx, wy);
			} else if (activeTool === "spider" && !isDrag) {
				changed = eng.spawnSpiderAt(wx, wy);
			}
			if (changed) syncHud();
		},
		[syncHud],
	);

	const handleContextMenu = (event: React.MouseEvent<HTMLCanvasElement>) => {
		if (toolRef.current !== "rock") return;
		const canvas = canvasRef.current;
		const eng = engineRef.current;
		if (!canvas || !eng) return;
		event.preventDefault();
		const rect = canvas.getBoundingClientRect();
		const wx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * eng.worldW;
		const wy = ((event.clientY - rect.top) / Math.max(1, rect.height)) * eng.worldH;
		if (eng.removeRockAt(wx, wy)) {
			syncHud();
		}
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (toolRef.current === "watch") return;
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		paintingRef.current = {
			active: true,
			pointerId: event.pointerId,
			lastX: -999,
			lastY: -999,
		};
		applyToolAt(event.clientX, event.clientY, false);
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const p = paintingRef.current;
		if (!p.active || p.pointerId !== event.pointerId) return;
		applyToolAt(event.clientX, event.clientY, true);
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (paintingRef.current.pointerId === event.pointerId) {
			paintingRef.current.active = false;
			paintingRef.current.pointerId = -1;
		}
	};

	const toolButtons: ReadonlyArray<{
		id: SandboxTool;
		label: string;
		icon: React.ReactNode;
	}> = [
		{
			id: "watch",
			label: "Watch",
			icon: <FaEye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
		},
		{
			id: "food",
			label: "Food",
			icon: <FaSeedling className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
		},
		{
			id: "rock",
			label: "Rock",
			icon: <FaMountain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
		},
		{
			id: "spider",
			label: "Spider",
			icon: <FaSpider className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
		},
	];

	const ctrlBtnClass =
		"inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium leading-none text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:min-w-9";

	const activeCtrlBtnClass =
		"inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/18 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:min-w-9";

	return (
		<div
			className={`@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat ${className}`}
		>
			{/* DevBlog Top Telemetry & Simulation Controls */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg px-3 py-2 @[640px]:px-4">
				<div className="flex flex-col gap-2 @[640px]:flex-row @[640px]:items-center @[640px]:justify-between">
					{/* Telemetry row */}
					<div className="flex min-w-0 items-center justify-between gap-3 text-xs @[640px]:justify-start @[640px]:gap-3.5">
						<div className="flex min-w-0 items-center gap-3 font-mono tabular-nums @[640px]:gap-3.5">
							<span
								className="inline-flex shrink-0 items-center gap-1.5 text-wheat"
								title="Total ants"
							>
								<FaBug className="h-3 w-3 text-amber-400" aria-hidden="true" />
								<span>
									{hud.totalAnts}
									<span className="text-zinc-500">/{hud.antCap}</span>
								</span>
							</span>

							<span
								className="hidden shrink-0 items-center gap-1 text-zinc-300 @[420px]:inline-flex"
								title="Soldiers"
							>
								<FaShieldHalved className="h-3 w-3 text-rose-400" aria-hidden="true" />
								<span>{hud.soldiers}</span>
							</span>

							<span
								className="inline-flex shrink-0 items-center gap-1 text-wheat"
								title="Food harvested"
							>
								<FaSeedling className="h-3 w-3 text-emerald-400" aria-hidden="true" />
								<span>{hud.foodDelivered}</span>
							</span>

							<span
								className="inline-flex shrink-0 items-center gap-1 text-zinc-300"
								title="Spiders"
							>
								<FaSpider className="h-3 w-3 text-zinc-400" aria-hidden="true" />
								<span>{hud.spiders}</span>
							</span>
						</div>

						<span
							aria-hidden="true"
							className="hidden h-4 w-px shrink-0 bg-zinc-800 @[800px]:inline-block"
						/>
						<span className="truncate text-xs text-zinc-400 @[640px]:hidden @[800px]:inline">
							{hud.biomeName}
						</span>
					</div>

					{/* Simulation action controls: even 5-column grid on mobile (44px), compact row on desktop */}
					<div className="grid grid-cols-5 gap-1.5 @[640px]:flex @[640px]:shrink-0 @[640px]:items-center">
						<button
							type="button"
							aria-pressed={showPheromones}
							onClick={() => setShowPheromones((v) => !v)}
							aria-label={showPheromones ? "Hide pheromone trails" : "Show pheromone trails"}
							title="Toggle pheromone trails"
							className={showPheromones ? activeCtrlBtnClass : ctrlBtnClass}
						>
							<FaWaveSquare className="h-3.5 w-3.5" aria-hidden="true" />
							<span className="hidden @[700px]:inline">Trails</span>
						</button>

						<button
							type="button"
							aria-pressed={speedPreset > 1}
							onClick={() => setSpeedPreset((v) => (v === 1 ? 2 : v === 2 ? 3 : 1))}
							aria-label={`Simulation speed: ${speedPreset}x`}
							title="Cycle 1× / 2× / 3× speed"
							className={`${speedPreset > 1 ? activeCtrlBtnClass : ctrlBtnClass} font-mono tabular-nums`}
						>
							<FaForward className="h-3 w-3" aria-hidden="true" />
							<span>{speedPreset}×</span>
						</button>

						<button
							type="button"
							onClick={() => setPaused((v) => !v)}
							aria-label={paused ? "Resume simulation" : "Pause simulation"}
							className={
								paused
									? "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-2.5 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:min-w-9"
									: ctrlBtnClass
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
							onClick={handleCycleBiome}
							aria-label={`Switch biome (current: ${hud.biomeName})`}
							title="Switch biome"
							className={ctrlBtnClass}
						>
							<FaLeaf className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
							<span className="hidden @[960px]:inline">Biome</span>
						</button>

						<button
							type="button"
							onClick={handleReset}
							aria-label="Reset colony"
							title="Reset colony"
							className={ctrlBtnClass}
						>
							<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</div>
				</div>
			</div>

			{/* Living Terrarium Stage */}
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					onContextMenu={handleContextMenu}
					aria-label="Ant colony terrarium"
					className={`block h-full w-full touch-none ${
						tool === "watch" ? "cursor-default" : "cursor-crosshair"
					}`}
				/>

				{/* Subtle Top-Center Event Toast */}
				{hud.eventText ? (
					<div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
						<span className="inline-flex min-h-7 items-center justify-center rounded-lg border border-zinc-800 bg-lessDarkBg/90 px-3 py-1 text-center text-xs font-medium leading-snug text-wheat shadow-lg backdrop-blur-sm">
							{hud.eventText}
						</span>
					</div>
				) : null}
			</div>

			{/* Grounded Bottom Sandbox Tool Bar (never overlaps ants or anthill) */}
			<div className="shrink-0 border-t border-zinc-800 bg-lessDarkBg px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-3">
					<p className="hidden text-xs text-zinc-500 @[760px]:block">
						{tool === "watch"
							? "Pick a tool to drop food, rocks, or spiders"
							: tool === "spider"
								? "Click terrarium to spawn a spider"
								: tool === "rock"
									? "Click or drag to place rocks · Click a rock to remove it"
									: `Click or drag terrarium to place ${tool}`}
					</p>

					<div
						role="group"
						aria-label="Sandbox tools"
						className="grid w-full grid-cols-4 gap-1.5 @[640px]:mx-auto @[640px]:w-auto @[640px]:flex @[760px]:mx-0"
					>
						{toolButtons.map((btn) => {
							const active = tool === btn.id;
							return (
								<button
									key={btn.id}
									type="button"
									aria-pressed={active}
									onClick={() => setTool(btn.id)}
									className={
										active
											? "inline-flex h-11 cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-purpleContrast bg-purpleContrast px-1.5 text-[11px] font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[380px]:gap-1.5 @[380px]:px-3 @[380px]:text-xs @[640px]:h-9"
											: "inline-flex h-11 cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-zinc-800 bg-darkBg px-1.5 text-[11px] font-medium leading-none text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[380px]:gap-1.5 @[380px]:px-3 @[380px]:text-xs @[640px]:h-9"
									}
								>
									{btn.icon}
									<span>{btn.label}</span>
								</button>
							);
						})}
					</div>
				</div>
			</div>
		</div>
	);
}
