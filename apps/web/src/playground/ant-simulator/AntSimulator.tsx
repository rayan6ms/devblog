import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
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
import {
	type SandboxTool,
	type SimHudSnapshot,
	clamp,
} from "./types";

function computeLogicalWorld(cssW: number, cssH: number): { w: number; h: number } {
	const aspect = cssW / Math.max(1, cssH);
	if (aspect < 0.9) {
		// Portrait phone: comfortable ~600px wide vertical terrarium
		const w = 600;
		const h = clamp(Math.round(w / Math.max(0.45, aspect)), 660, 1080);
		return { w, h };
	}
	// Landscape / Desktop: comfortable ~1120px wide horizontal terrarium
	const w = 1120;
	const h = clamp(Math.round(w / clamp(aspect, 1.0, 2.35)), 480, 920);
	return { w, h };
}

export default function AntSimulator({
	className = "",
}: {
	className?: string;
}) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const engineRef = useRef<AntColonyEngine | null>(null);
	if (!engineRef.current) {
		engineRef.current = new AntColonyEngine(1120, 680, 0);
	}
	const rendererRef = useRef<AntTerrariumRenderer | null>(null);
	if (!rendererRef.current) {
		rendererRef.current = new AntTerrariumRenderer();
	}

	const viewportRef = useRef({ width: 800, height: 500, dpr: 1 });
	const initializedAspectRef = useRef<"none" | "portrait" | "landscape">("none");
	const paintingRef = useRef({ active: false, pointerId: -1, lastX: -999, lastY: -999 });

	const [tool, setTool] = useState<SandboxTool>("watch");
	const [showPheromones, setShowPheromones] = useState(true);
	const [paused, setPaused] = useState(false);
	const [fastSpeed, setFastSpeed] = useState(false);
	const [hud, setHud] = useState<SimHudSnapshot>(() =>
		engineRef.current!.getHudSnapshot(),
	);

	const toolRef = useRef<SandboxTool>(tool);
	toolRef.current = tool;
	const pheroRef = useRef(showPheromones);
	pheroRef.current = showPheromones;
	const pausedRef = useRef(paused);
	pausedRef.current = paused;
	const fastRef = useRef(fastSpeed);
	fastRef.current = fastSpeed;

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
				const speed = fastRef.current ? 2 : 1;
				if (speed === 2) {
					// Sub-step 2x speed cleanly so pheromone sensing & leg gaits stay silky!
					eng.step(rawDt, 1);
					eng.step(rawDt, 1);
				} else {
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
				const kinds = ["berry", "honeydew", "seeds"] as const;
				changed = eng.dropFoodAt(wx, wy, kinds[Math.floor(Math.random() * kinds.length)]);
			} else if (activeTool === "rock") {
				changed = eng.placeRockAt(wx, wy);
			} else if (activeTool === "spider" && !isDrag) {
				changed = eng.spawnSpiderAt(wx, wy);
			}
			if (changed) syncHud();
		},
		[syncHud],
	);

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
		activeCls: string;
	}> = [
		{
			id: "watch",
			label: "Watch",
			icon: <FaEye className="h-3 w-3" aria-hidden="true" />,
			activeCls: "border-[#c9a36b]/70 bg-[#c9a36b]/22 text-[#f7e7c8]",
		},
		{
			id: "food",
			label: "Food",
			icon: <FaSeedling className="h-3 w-3" aria-hidden="true" />,
			activeCls: "border-[#e6a832]/75 bg-[#e6a832]/24 text-[#fae08c]",
		},
		{
			id: "rock",
			label: "Rock",
			icon: <FaMountain className="h-3 w-3" aria-hidden="true" />,
			activeCls: "border-[#8ca679]/75 bg-[#6a8756]/28 text-[#dcebd0]",
		},
		{
			id: "spider",
			label: "Spider",
			icon: <FaSpider className="h-3 w-3" aria-hidden="true" />,
			activeCls: "border-[#d96255]/75 bg-[#d96255]/24 text-[#f7c5be]",
		},
	];

	return (
		<div
			className={`@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-[#18130f] text-[#f0e6d8] ${className}`}
		>
			{/* Compact Natural Bark Telemetry Header */}
			<div className="shrink-0 border-b border-[#3a2f26] bg-[#1a1510]/96 px-2.5 py-1.5 @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-2">
					{/* Left Colony Counters */}
					<div className="flex min-w-0 items-center gap-1.5 @[520px]:gap-2">
						<span className="inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#594433] bg-[#261e17] px-2 font-mono text-[11px] font-bold leading-none tabular-nums text-[#f2d6a2]">
							<FaBug className="h-2.5 w-2.5 text-[#d47942]" aria-hidden="true" />
							<span>
								{hud.totalAnts}
								<span className="hidden text-[#9c8c7a] @[480px]:inline">
									/{hud.antCap}
								</span>
							</span>
						</span>

						<span
							title="Major Soldiers defending trails"
							className="hidden h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[#6e2d24]/70 bg-[#2b1815] px-2 font-mono text-[11px] font-bold leading-none tabular-nums text-[#f0aba2] @[420px]:inline-flex"
						>
							<FaShieldHalved className="h-2.5 w-2.5 text-[#c24c3a]" aria-hidden="true" />
							<span>{hud.soldiers}</span>
						</span>

						<span
							title="Food harvested into anthill"
							className="inline-flex h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[#876224]/70 bg-[#292012] px-2 font-mono text-[11px] font-bold leading-none tabular-nums text-[#fae08c]"
						>
							<FaSeedling className="h-2.5 w-2.5 text-[#e6a832]" aria-hidden="true" />
							<span>{hud.foodDelivered}</span>
						</span>

						<span
							title="Active Wolf Spiders"
							className="hidden h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[#593330] bg-[#261817] px-2 font-mono text-[11px] font-bold leading-none tabular-nums text-[#e6b3ab] @[370px]:inline-flex"
						>
							<FaSpider className="h-2.5 w-2.5 text-[#d96255]" aria-hidden="true" />
							<span>{hud.spiders}</span>
						</span>

						<span className="hidden truncate font-mono text-[11px] font-medium text-[#b5a491] @[840px]:inline">
							· {hud.biomeName}
						</span>
					</div>

					{/* Right Simulation Controls */}
					<div className="flex shrink-0 items-center gap-1 @[380px]:gap-1.5">
						<button
							type="button"
							onClick={() => setShowPheromones((v) => !v)}
							aria-label={showPheromones ? "Hide pheromone trails" : "Show pheromone trails"}
							title="Toggle Pheromone Trails"
							className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2 font-mono text-[11px] font-bold leading-none transition pointer-coarse:h-8.5 @[380px]:pointer-coarse:h-9 ${
								showPheromones
									? "border-[#c9963e]/65 bg-[#362916] text-[#fae08c]"
									: "border-[#3d3228] bg-[#241d17] text-[#a39483] hover:bg-[#2e251e]"
							}`}
						>
							<FaWaveSquare className="h-3 w-3" aria-hidden="true" />
							<span className="hidden @[560px]:inline">Trails</span>
						</button>

						<button
							type="button"
							onClick={() => setFastSpeed((v) => !v)}
							aria-label={fastSpeed ? "Normal speed" : "Double speed"}
							title="Toggle 2x Speed"
							className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border px-1.5 font-mono text-[11px] font-bold leading-none transition pointer-coarse:h-8.5 @[380px]:px-2 @[380px]:pointer-coarse:h-9 ${
								fastSpeed
									? "border-[#739c58]/70 bg-[#23301c] text-[#cde8b7]"
									: "border-[#3d3228] bg-[#241d17] text-[#d6c8b8] hover:bg-[#2e251e]"
							}`}
						>
							<FaForward className="h-3 w-3" aria-hidden="true" />
							<span>{fastSpeed ? "2x" : "1x"}</span>
						</button>

						<button
							type="button"
							onClick={() => setPaused((v) => !v)}
							aria-label={paused ? "Resume simulation" : "Pause simulation"}
							className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3d3228] bg-[#241d17] text-[#e6dacb] transition hover:bg-[#2e251e] pointer-coarse:h-8.5 pointer-coarse:w-8.5 @[380px]:pointer-coarse:h-9 @[380px]:pointer-coarse:w-9"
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
							aria-label="Switch biome"
							title="Switch Biome"
							className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3d3228] bg-[#241d17] text-[#a6c987] transition hover:bg-[#2e251e] pointer-coarse:h-8.5 pointer-coarse:w-8.5 @[380px]:pointer-coarse:h-9 @[380px]:pointer-coarse:w-9"
						>
							<FaLeaf className="h-3.5 w-3.5" aria-hidden="true" />
						</button>

						<button
							type="button"
							onClick={handleReset}
							aria-label="Reset colony"
							title="Reset Colony"
							className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#3d3228] bg-[#241d17] text-[#e6dacb] transition hover:bg-[#2e251e] pointer-coarse:h-8.5 pointer-coarse:w-8.5 @[380px]:pointer-coarse:h-9 @[380px]:pointer-coarse:w-9"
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
					className={`block h-full w-full touch-none ${
						tool === "watch" ? "cursor-default" : "cursor-crosshair"
					}`}
				/>

				{/* Subtle Top-Center Event Toast */}
				{hud.eventText ? (
					<div className="pointer-events-none absolute inset-x-3 top-2.5 z-10 flex justify-center">
						<span className="inline-flex min-h-7 items-center justify-center rounded-xl border border-[#594433]/80 bg-[#1a1510]/86 px-3 py-1 text-center font-mono text-[11px] font-semibold leading-snug text-[#f2dfbe] shadow-md backdrop-blur-xs">
							{hud.eventText}
						</span>
					</div>
				) : null}

				{/* Compact Unobtrusive Bottom Sandbox Dock */}
				<div className="pointer-events-none absolute inset-x-2 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-10 flex justify-center">
					<div className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-[#47392e]/90 bg-[#1a1510]/88 p-1 shadow-xl backdrop-blur-xs">
						{toolButtons.map((btn) => {
							const active = tool === btn.id;
							return (
								<button
									key={btn.id}
									type="button"
									onClick={() => setTool(btn.id)}
									className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] font-bold leading-none transition pointer-coarse:h-9 ${
										active
											? btn.activeCls
											: "border-transparent bg-transparent text-[#b8a997] hover:bg-white/6 hover:text-[#f0e6d8]"
									}`}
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
