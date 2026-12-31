import { type MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import {
	FaArrowRotateRight,
	FaCube,
	FaEraser,
	FaLayerGroup,
	FaSliders,
	FaXmark,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import { hexToHsv } from "./color";
import { FallingSandEngine } from "./engine";
import { FallingSandRenderer } from "./renderer";
import {
	type Brush,
	type Cohesion,
	DEFAULT_BRUSH_DIAM,
	DEFAULT_CELL,
	type HueMode,
	type NoiseMode,
	type Palette,
	type SettingsSnapshot,
	type ToolMode,
} from "./types";

type MountOptions = {
	settingsRef: MutableRefObject<SettingsSnapshot>;
	resetWorldRef: MutableRefObject<(() => void) | undefined>;
	onSpawnChange: (spawned: boolean) => void;
};

const STEP_MS = 1000 / 60;
const MAX_QUEUED_POINTS = 128;

function mountFallingSand(
	host: HTMLDivElement,
	{ settingsRef, resetWorldRef, onSpawnChange }: MountOptions,
): () => void {
	host.innerHTML = "";
	const canvas = document.createElement("canvas");
	canvas.style.display = "block";
	canvas.style.width = "100%";
	canvas.style.height = "100%";
	canvas.style.cursor = "crosshair";
	canvas.style.touchAction = "none";
	canvas.style.imageRendering = "pixelated";
	host.appendChild(canvas);

	const engine = new FallingSandEngine(1, 1);
	const renderer = new FallingSandRenderer(canvas);

	let lastDrawWidth = 0;
	let lastDrawHeight = 0;
	let lastCell = settingsRef.current.cell;

	// Cached bounding rect updated on resize/scroll/pointerdown to avoid per-frame reflows.
	let cachedRectLeft = 0;
	let cachedRectTop = 0;
	let cachedRectWidth = 1;
	let cachedRectHeight = 1;

	const refreshCanvasRect = () => {
		const rect = canvas.getBoundingClientRect();
		cachedRectLeft = rect.left;
		cachedRectTop = rect.top;
		cachedRectWidth = rect.width > 0 ? rect.width : 1;
		cachedRectHeight = rect.height > 0 ? rect.height : 1;
	};

	const resizeCanvas = (forceReset = false) => {
		const rect = host.getBoundingClientRect();
		const cssW = Math.max(1, Math.floor(host.clientWidth || rect.width || 1));
		const cssH = Math.max(1, Math.floor(host.clientHeight || rect.height || 1));
		if (cssW < 2 || cssH < 2) return;

		const cell = settingsRef.current.cell;
		const cols = Math.max(1, Math.floor(cssW / cell));
		const rows = Math.max(1, Math.floor(cssH / cell));
		const drawWidth = cols * cell;
		const drawHeight = rows * cell;

		if (
			!forceReset &&
			drawWidth === lastDrawWidth &&
			drawHeight === lastDrawHeight &&
			cell === lastCell &&
			engine.cols === cols &&
			engine.rows === rows
		) {
			refreshCanvasRect();
			return;
		}

		lastDrawWidth = drawWidth;
		lastDrawHeight = drawHeight;
		lastCell = cell;

		engine.resize(cols, rows);
		renderer.syncSize(cols, rows, cell);
		refreshCanvasRect();
		renderer.present(engine, engine.consumeDirtyRect());
	};

	let hasSpawned = false;
	const resetWorld = () => {
		if (hasSpawned) {
			hasSpawned = false;
			onSpawnChange(false);
		}
		resizeCanvas(true);
	};
	resetWorldRef.current = resetWorld;

	// Pointer & high-frequency stroke queue (pre-allocated flat Float32Array, zero GC).
	const strokePoints = new Float32Array(MAX_QUEUED_POINTS * 2);
	let strokeCount = 0;
	let pointerClientX = 0;
	let pointerClientY = 0;
	let pointerInside = false;
	let pointerDown = false;
	let hasLastGridPos = false;
	let lastGridCol = 0;
	let lastGridRow = 0;

	const clientToGrid = (clientX: number, clientY: number): [number, number] | null => {
		const nx = (clientX - cachedRectLeft) / cachedRectWidth;
		const ny = (clientY - cachedRectTop) / cachedRectHeight;
		if (nx < 0 || nx >= 1 || ny < 0 || ny >= 1) return null;
		return [Math.floor(nx * engine.cols), Math.floor(ny * engine.rows)];
	};

	const enqueueStrokePoint = (clientX: number, clientY: number) => {
		if (strokeCount < MAX_QUEUED_POINTS) {
			const off = strokeCount << 1;
			strokePoints[off] = clientX;
			strokePoints[off + 1] = clientY;
			strokeCount += 1;
		} else {
			// Overwrite tail when queue is full so latest cursor position is never lost.
			const off = (MAX_QUEUED_POINTS - 1) << 1;
			strokePoints[off] = clientX;
			strokePoints[off + 1] = clientY;
		}
	};

	const handlePointerMove = (event: PointerEvent) => {
		pointerClientX = event.clientX;
		pointerClientY = event.clientY;
		pointerInside = true;

		if (!pointerDown) return;

		const coalesced =
			typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : null;
		if (coalesced && coalesced.length > 0) {
			for (let i = 0; i < coalesced.length; i++) {
				const pt = coalesced[i];
				enqueueStrokePoint(pt.clientX, pt.clientY);
			}
		} else {
			enqueueStrokePoint(event.clientX, event.clientY);
		}
	};

	const handlePointerDown = (event: PointerEvent) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		refreshCanvasRect();
		pointerClientX = event.clientX;
		pointerClientY = event.clientY;
		pointerInside = true;
		pointerDown = true;
		hasLastGridPos = false;
		strokeCount = 0;
		enqueueStrokePoint(event.clientX, event.clientY);

		if (!hasSpawned) {
			hasSpawned = true;
			onSpawnChange(true);
		}
	};

	const handlePointerLeave = () => {
		pointerInside = false;
		hasLastGridPos = false;
	};

	const handlePointerUp = () => {
		pointerDown = false;
		hasLastGridPos = false;
		strokeCount = 0;
	};

	const handleVisibilityChange = () => {
		if (!document.hidden) {
			engine.markFullDirty();
			refreshCanvasRect();
		}
	};

	canvas.addEventListener("pointermove", handlePointerMove);
	canvas.addEventListener("pointerdown", handlePointerDown);
	canvas.addEventListener("pointerleave", handlePointerLeave);
	window.addEventListener("pointerup", handlePointerUp);
	window.addEventListener("pointercancel", handlePointerUp);
	window.addEventListener("resize", refreshCanvasRect, { passive: true });
	window.addEventListener("scroll", refreshCanvasRect, { passive: true, capture: true });
	document.addEventListener("visibilitychange", handleVisibilityChange);

	const observer = new ResizeObserver(() => {
		resizeCanvas(false);
	});
	observer.observe(host);

	// Initial size sync + settling checks for modal transitions.
	resizeCanvas(true);
	const settleTimers = [80, 220, 480].map((delay) =>
		window.setTimeout(() => resizeCanvas(false), delay),
	);

	let rafId = 0;
	let destroyed = false;
	let lastTime = performance.now();
	let accumulator = 0;

	const flushPointerStrokes = (cfg: SettingsSnapshot): boolean => {
		if (strokeCount === 0) return false;
		let stamped = false;
		for (let i = 0; i < strokeCount; i++) {
			const off = i << 1;
			const pos = clientToGrid(strokePoints[off], strokePoints[off + 1]);
			if (!pos) {
				hasLastGridPos = false;
				continue;
			}
			const [col, row] = pos;
			if (hasLastGridPos) {
				engine.strokeBrush(lastGridCol, lastGridRow, col, row, cfg);
			} else {
				engine.stampBrush(col, row, cfg, 1);
				hasLastGridPos = true;
			}
			lastGridCol = col;
			lastGridRow = row;
			stamped = true;
		}
		strokeCount = 0;
		return stamped;
	};

	const tick = (now: number) => {
		if (destroyed) return;
		rafId = window.requestAnimationFrame(tick);

		let dt = now - lastTime;
		lastTime = now;
		if (dt < 0) dt = STEP_MS;
		else if (dt > 40) dt = 40;

		const cfg = settingsRef.current;

		// Apply moving pointer strokes immediately for zero-latency native refresh response.
		const movedStroke = flushPointerStrokes(cfg);

		// Snap standard 60Hz frame intervals cleanly to 1 step/frame; cap high-refresh monitors
		// to consistent 60Hz physics speed while still presenting strokes at native refresh rate.
		if (dt >= 13 && dt <= 22 && accumulator < STEP_MS * 0.5) {
			accumulator = STEP_MS;
		} else {
			accumulator += dt;
		}

		let stepsRun = 0;
		while (accumulator >= STEP_MS && stepsRun < 2) {
			// Continuous pour while holding pointer stationary on the canvas.
			if (pointerDown && pointerInside && !movedStroke && stepsRun === 0) {
				const pos = clientToGrid(pointerClientX, pointerClientY);
				if (pos) {
					engine.stampBrush(pos[0], pos[1], cfg, 1);
					lastGridCol = pos[0];
					lastGridRow = pos[1];
					hasLastGridPos = true;
				}
			}
			engine.step(cfg);
			accumulator -= STEP_MS;
			stepsRun += 1;
		}
		if (accumulator > STEP_MS * 2) {
			accumulator = 0;
		}

		const dirty = engine.consumeDirtyRect();
		renderer.present(engine, dirty);
	};

	rafId = window.requestAnimationFrame(tick);

	return () => {
		destroyed = true;
		window.cancelAnimationFrame(rafId);
		for (const id of settleTimers) {
			window.clearTimeout(id);
		}
		observer.disconnect();
		resetWorldRef.current = undefined;

		canvas.removeEventListener("pointermove", handlePointerMove);
		canvas.removeEventListener("pointerdown", handlePointerDown);
		canvas.removeEventListener("pointerleave", handlePointerLeave);
		window.removeEventListener("pointerup", handlePointerUp);
		window.removeEventListener("pointercancel", handlePointerUp);
		window.removeEventListener("resize", refreshCanvasRect);
		window.removeEventListener("scroll", refreshCanvasRect, true);
		document.removeEventListener("visibilitychange", handleVisibilityChange);

		renderer.destroy();
		canvas.remove();
	};
}

export default function FallingSand() {
	const rootRef = useRef<HTMLDivElement | null>(null);
	const hostRef = useRef<HTMLDivElement | null>(null);
	const resetWorldRef = useRef<(() => void) | undefined>(undefined);

	const [toolMode, setToolMode] = useState<ToolMode>("sand");
	const [cell, setCell] = useState<number>(DEFAULT_CELL);
	const [brushDiam, setBrushDiam] = useState<number>(DEFAULT_BRUSH_DIAM);
	const [brush, setBrush] = useState<Brush>("circle");
	const [hueMode, setHueMode] = useState<HueMode>("cycle");
	const [cohesion, setCohesion] = useState<Cohesion>("none");
	const [palette, setPalette] = useState<Palette>("off");
	const [noiseMode, setNoiseMode] = useState<NoiseMode>("off");
	const [noiseScale, setNoiseScale] = useState<number>(0.045);
	const [shadow, setShadow] = useState<boolean>(false);
	const [shadowLayers, setShadowLayers] = useState<number>(3);
	const [shadowDist, setShadowDist] = useState<number>(2);

	const [singleHex, setSingleHex] = useState<string>("#674FF8");
	const singleHSV = hexToHsv(singleHex);
	const singleHue = singleHSV.h;

	const [colorName, setColorName] = useState<string>("#674FF8");
	const [hasSpawned, setHasSpawned] = useState<boolean>(false);
	const [effectsOpen, setEffectsOpen] = useState<boolean>(false);
	const [mobileToolsOpen, setMobileToolsOpen] = useState<boolean>(false);

	useRegisterPlaygroundDismiss(effectsOpen || mobileToolsOpen, () => {
		setEffectsOpen(false);
		setMobileToolsOpen(false);
	});

	const settingsRef = useRef<SettingsSnapshot>({
		brush: "circle",
		hueMode: "cycle",
		cohesion: "none",
		singleHue: 249,
		singleHex: "#674FF8",
		singleS: 0.68,
		singleV: 0.97,
		randTargetHue: Math.random() * 360,
		randCurrentHue: Math.random() * 360,
		randT: 0,
		solid: false,
		cell: DEFAULT_CELL,
		brushDiam: DEFAULT_BRUSH_DIAM,
		eraser: false,
		palette: "off",
		noiseMode: "off",
		noiseScale: 0.045,
		shadow: false,
		shadowLayers: 3,
		shadowDist: 2,
	});

	const handleSpawnChange = useCallback((spawned: boolean) => {
		setHasSpawned(spawned);
	}, []);

	const resetEffects = useCallback(() => {
		setCell(DEFAULT_CELL);
		setPalette("off");
		setCohesion("none");
		setNoiseMode("off");
		setNoiseScale(0.045);
		setShadow(false);
		setShadowLayers(3);
		setShadowDist(2);
	}, []);

	useEffect(() => {
		rootRef.current?.focus();
	}, []);

	useEffect(() => {
		settingsRef.current.brush = brush;
	}, [brush]);

	useEffect(() => {
		settingsRef.current.hueMode = hueMode;
	}, [hueMode]);

	useEffect(() => {
		settingsRef.current.cohesion = cohesion;
	}, [cohesion]);

	useEffect(() => {
		settingsRef.current.solid = toolMode === "wall";
		settingsRef.current.eraser = toolMode === "eraser";
	}, [toolMode]);

	useEffect(() => {
		settingsRef.current.cell = cell;
	}, [cell]);

	useEffect(() => {
		settingsRef.current.brushDiam = brushDiam;
	}, [brushDiam]);

	useEffect(() => {
		settingsRef.current.palette = palette;
	}, [palette]);

	useEffect(() => {
		settingsRef.current.noiseMode = noiseMode;
	}, [noiseMode]);

	useEffect(() => {
		settingsRef.current.noiseScale = noiseScale;
	}, [noiseScale]);

	useEffect(() => {
		settingsRef.current.shadow = shadow;
	}, [shadow]);

	useEffect(() => {
		settingsRef.current.shadowLayers = shadowLayers;
	}, [shadowLayers]);

	useEffect(() => {
		settingsRef.current.shadowDist = shadowDist;
	}, [shadowDist]);

	useEffect(() => {
		settingsRef.current.singleHue = singleHue;
		settingsRef.current.singleHex = singleHex;
		settingsRef.current.singleS = singleHSV.s;
		settingsRef.current.singleV = singleHSV.v;
	}, [singleHex, singleHue, singleHSV.s, singleHSV.v]);

	useEffect(() => {
		resetWorldRef.current?.();
	}, [cell]);

	useEffect(() => {
		if (hueMode !== "single") return;
		const abortController = new AbortController();
		const hex = singleHex.replace("#", "");
		setColorName(singleHex.toUpperCase());
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(`https://www.thecolorapi.com/id?hex=${hex}`, {
					signal: abortController.signal,
				});
				const data = await response.json();
				if (data?.name?.value) {
					setColorName(data.name.value);
				}
			} catch {
				// Keep uppercase hex fallback on lookup failures.
			}
		}, 150);

		return () => {
			abortController.abort();
			clearTimeout(timer);
		};
	}, [hueMode, singleHex]);

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}
			if ((event.code === "Space" || event.code === "Enter") && target?.closest("button, a")) {
				return;
			}

			if (event.key === "Escape" && (effectsOpen || mobileToolsOpen)) {
				event.preventDefault();
				event.stopPropagation();
				setEffectsOpen(false);
				setMobileToolsOpen(false);
				return;
			}

			const lower = event.key.toLowerCase();
			if (lower === "1") {
				setToolMode("sand");
			} else if (lower === "2") {
				setToolMode("wall");
			} else if (lower === "3" || lower === "e") {
				setToolMode((current) => (current === "eraser" ? "sand" : "eraser"));
			} else if (event.key === "[") {
				setBrushDiam((current) => Math.max(3, current - 2));
			} else if (event.key === "]") {
				setBrushDiam((current) => Math.min(25, current + 2));
			} else if (lower === "r") {
				resetWorldRef.current?.();
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [effectsOpen, mobileToolsOpen]);

	useEffect(() => {
		if (!hostRef.current) return;
		return mountFallingSand(hostRef.current, {
			settingsRef,
			resetWorldRef,
			onSpawnChange: handleSpawnChange,
		});
	}, [handleSpawnChange]);

	const activeEffectsCount =
		(cell !== DEFAULT_CELL ? 1 : 0) +
		(palette !== "off" ? 1 : 0) +
		(cohesion !== "none" ? 1 : 0) +
		(noiseMode !== "off" ? 1 : 0) +
		(shadow ? 1 : 0);

	const noiseScaleActive = noiseMode !== "off" || palette === "mono";

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";

	const desktopBtn = `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs font-medium leading-none text-wheat transition-colors hover:bg-greyBg ${focusRing}`;

	const desktopSelect = `h-9 cursor-pointer rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs text-wheat transition-colors hover:border-zinc-700 ${focusRing}`;

	const mobileSelect = `h-11 w-full cursor-pointer rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs text-wheat ${focusRing}`;

	const modeOptions: {
		id: ToolMode;
		label: string;
		mobileLabel: string;
		icon: typeof FaLayerGroup;
	}[] = [
		{ id: "sand", label: "Sand", mobileLabel: "Sand", icon: FaLayerGroup },
		{ id: "wall", label: "Wall", mobileLabel: "Wall", icon: FaCube },
		{ id: "eraser", label: "Eraser", mobileLabel: "Erase", icon: FaEraser },
	];

	const brushOptions: { id: Brush; label: string }[] = [
		{ id: "circle", label: "Circle" },
		{ id: "square", label: "Square" },
		{ id: "spray", label: "Spray" },
	];

	const colorOptions: { id: HueMode; label: string }[] = [
		{ id: "cycle", label: "Cycle" },
		{ id: "random", label: "Random" },
		{ id: "randomLerp", label: "Lerp" },
		{ id: "single", label: "Single" },
	];

	return (
		<div
			ref={rootRef}
			tabIndex={-1}
			className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat outline-none"
		>
			{/* Header bar wrapper (relative so Effects/Tools drawers anchor cleanly below it) */}
			<div className="relative z-20 shrink-0 border-b border-zinc-800 bg-lessDarkBg/95">
				{/* Mobile top bar */}
				<div className="flex items-center gap-2 px-3 py-2 @[960px]:hidden">
					<div
						role="group"
						aria-label="Drawing mode"
						className="grid flex-1 grid-cols-3 overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80"
					>
						{modeOptions.map((item) => {
							const Icon = item.icon;
							const isActive = toolMode === item.id;
							return (
								<button
									key={item.id}
									type="button"
									aria-pressed={isActive}
									onClick={() => setToolMode(item.id)}
									className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 px-2 text-xs leading-none transition-colors ${focusRing} ${
										isActive
											? item.id === "eraser"
												? "bg-rose-500/20 font-semibold text-rose-200"
												: "bg-purpleContrast/25 font-semibold text-wheat"
											: "font-medium text-zinc-400 active:bg-greyBg/70"
									}`}
								>
									<Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
									<span>{item.mobileLabel}</span>
								</button>
							);
						})}
					</div>

					<button
						type="button"
						aria-expanded={mobileToolsOpen}
						aria-label={mobileToolsOpen ? "Close tools" : "Open tools"}
						onClick={() => setMobileToolsOpen((open) => !open)}
						className={`relative inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
							mobileToolsOpen
								? "border-purpleContrast bg-purpleContrast text-white"
								: activeEffectsCount > 0
									? "border-purpleContrast/50 bg-purpleContrast/15 text-[#d4ceff]"
									: "border-zinc-800 bg-darkBg/80 text-wheat active:bg-greyBg"
						}`}
					>
						{mobileToolsOpen ? (
							<FaXmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						) : (
							<FaSliders className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						)}
						{!mobileToolsOpen && activeEffectsCount > 0 ? (
							<span className="font-mono text-[11px] tabular-nums">{activeEffectsCount}</span>
						) : null}
					</button>

					<button
						type="button"
						aria-label="Reset canvas"
						onClick={() => resetWorldRef.current?.()}
						className={`inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs font-medium leading-none text-wheat transition-colors active:bg-greyBg ${focusRing}`}
					>
						<FaArrowRotateRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
					</button>
				</div>

				{/* Desktop single-row toolbar */}
				<div className="hidden items-center gap-3 px-4 py-2.5 @[960px]:flex">
					{/* Mode */}
					<div
						role="group"
						aria-label="Drawing mode"
						className="inline-flex h-9 items-center overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80"
					>
						{modeOptions.map((item) => {
							const Icon = item.icon;
							const isActive = toolMode === item.id;
							return (
								<button
									key={item.id}
									type="button"
									aria-pressed={isActive}
									onClick={() => setToolMode(item.id)}
									className={`inline-flex h-full cursor-pointer items-center gap-1.5 px-3 text-xs leading-none transition-colors ${focusRing} ${
										isActive
											? item.id === "eraser"
												? "bg-rose-500/20 font-semibold text-rose-200"
												: "bg-purpleContrast/25 font-semibold text-wheat"
											: "font-medium text-zinc-400 hover:bg-greyBg/60 hover:text-wheat"
									}`}
								>
									<Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
									<span>{item.label}</span>
								</button>
							);
						})}
					</div>

					{/* Brush shape */}
					<div
						role="group"
						aria-label="Brush shape"
						className="inline-flex h-9 items-center overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80"
					>
						{brushOptions.map((item) => {
							const isActive = brush === item.id;
							return (
								<button
									key={item.id}
									type="button"
									aria-pressed={isActive}
									onClick={() => setBrush(item.id)}
									className={`inline-flex h-full cursor-pointer items-center px-2.5 text-xs leading-none transition-colors ${focusRing} ${
										isActive
											? "bg-purpleContrast/25 font-semibold text-wheat"
											: "font-medium text-zinc-400 hover:bg-greyBg/60 hover:text-wheat"
									}`}
								>
									{item.label}
								</button>
							);
						})}
					</div>

					{/* Brush size */}
					<div className="flex items-center gap-2">
						<label htmlFor="sand-size-desktop" className="text-xs font-medium text-zinc-400">
							Size
						</label>
						<input
							id="sand-size-desktop"
							type="range"
							min={3}
							max={25}
							step={2}
							value={brushDiam}
							onChange={(event) => setBrushDiam(parseInt(event.target.value, 10))}
							className={`w-20 cursor-pointer accent-[#674FF8] ${focusRing}`}
						/>
						<span className="w-5 text-right font-mono text-xs tabular-nums text-wheat">
							{brushDiam}
						</span>
					</div>

					<div className="h-4 w-px bg-zinc-800" aria-hidden="true" />

					{/* Color mode */}
					<div className="flex items-center gap-2">
						<div
							role="group"
							aria-label="Color mode"
							className="inline-flex h-9 items-center overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80"
						>
							{colorOptions.map((item) => {
								const isActive = hueMode === item.id;
								return (
									<button
										key={item.id}
										type="button"
										aria-pressed={isActive}
										onClick={() => setHueMode(item.id)}
										className={`inline-flex h-full cursor-pointer items-center px-2.5 text-xs leading-none transition-colors ${focusRing} ${
											isActive
												? "bg-purpleContrast/25 font-semibold text-wheat"
												: "font-medium text-zinc-400 hover:bg-greyBg/60 hover:text-wheat"
										}`}
									>
										{item.label}
									</button>
								);
							})}
						</div>

						{hueMode === "single" ? (
							<label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs text-wheat hover:border-zinc-700">
								<input
									type="color"
									aria-label="Pick sand color"
									value={singleHex}
									onChange={(event) => setSingleHex(event.target.value)}
									className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
									style={{ colorScheme: "dark" }}
								/>
								<span className="max-w-[96px] truncate text-xs text-zinc-300">{colorName}</span>
							</label>
						) : null}
					</div>

					{/* Right actions */}
					<div className="ml-auto flex items-center gap-2">
						<button
							type="button"
							aria-expanded={effectsOpen}
							onClick={() => setEffectsOpen((open) => !open)}
							className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
								effectsOpen
									? "border-purpleContrast bg-purpleContrast text-white"
									: activeEffectsCount > 0
										? "border-purpleContrast/50 bg-purpleContrast/15 text-[#d4ceff] hover:bg-purpleContrast/25"
										: "border-zinc-800 bg-darkBg/80 text-wheat hover:bg-greyBg"
							}`}
						>
							<FaSliders className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>Effects</span>
							{activeEffectsCount > 0 ? (
								<span className="rounded-md bg-black/25 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
									{activeEffectsCount}
								</span>
							) : null}
						</button>

						<button type="button" onClick={() => resetWorldRef.current?.()} className={desktopBtn}>
							<FaArrowRotateRight className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>Reset</span>
						</button>
					</div>
				</div>

				{/* Desktop Effects Drawer */}
				{effectsOpen ? (
					<div className="absolute inset-x-0 top-full z-30 hidden border-b border-zinc-800 bg-lessDarkBg/96 px-4 py-3 shadow-2xl backdrop-blur-md @[960px]:block">
						<div className="flex flex-wrap items-center gap-x-5 gap-y-3">
							<div className="flex items-center gap-2">
								<label htmlFor="sand-pixel-desktop" className="text-xs font-medium text-zinc-400">
									Pixel
								</label>
								<select
									id="sand-pixel-desktop"
									value={cell}
									onChange={(event) => setCell(parseInt(event.target.value, 10))}
									className={desktopSelect}
								>
									<option value={3}>3 px</option>
									<option value={4}>4 px</option>
									<option value={6}>6 px</option>
									<option value={8}>8 px</option>
								</select>
							</div>

							<div className="flex items-center gap-2">
								<label htmlFor="sand-palette-desktop" className="text-xs font-medium text-zinc-400">
									Palette
								</label>
								<select
									id="sand-palette-desktop"
									value={palette}
									onChange={(event) => setPalette(event.target.value as Palette)}
									className={desktopSelect}
								>
									<option value="off">Off</option>
									<option value="analogous">Analogous</option>
									<option value="complementary">Complementary</option>
									<option value="triad">Triad</option>
									<option value="mono">Mono</option>
								</select>
							</div>

							<div className="flex items-center gap-2">
								<label
									htmlFor="sand-cohesion-desktop"
									className="text-xs font-medium text-zinc-400"
								>
									Cohesion
								</label>
								<select
									id="sand-cohesion-desktop"
									value={cohesion}
									onChange={(event) => setCohesion(event.target.value as Cohesion)}
									className={desktopSelect}
								>
									<option value="none">None</option>
									<option value="checker">Checker</option>
									<option value="rings">Rings</option>
									<option value="cross">Cross</option>
								</select>
							</div>

							<div className="h-4 w-px bg-zinc-800" aria-hidden="true" />

							<div className="flex items-center gap-2.5">
								<label htmlFor="sand-noise-desktop" className="text-xs font-medium text-zinc-400">
									Noise
								</label>
								<select
									id="sand-noise-desktop"
									value={noiseMode}
									onChange={(event) => setNoiseMode(event.target.value as NoiseMode)}
									className={desktopSelect}
								>
									<option value="off">Off</option>
									<option value="hue">Hue</option>
									<option value="liquid">Liquid</option>
									<option value="granular">Granular</option>
								</select>
								<div
									className={`flex items-center gap-2 transition-opacity ${
										noiseScaleActive ? "opacity-100" : "opacity-45"
									}`}
								>
									<label htmlFor="sand-noise-scale-desktop" className="text-xs text-zinc-400">
										Scale
									</label>
									<input
										id="sand-noise-scale-desktop"
										type="range"
										min={0.01}
										max={0.12}
										step={0.005}
										disabled={!noiseScaleActive}
										value={noiseScale}
										onChange={(event) => setNoiseScale(parseFloat(event.target.value))}
										className={`w-20 cursor-pointer accent-[#674FF8] disabled:cursor-not-allowed ${focusRing}`}
									/>
									<span className="w-10 text-right font-mono text-xs tabular-nums text-zinc-300">
										{noiseScale.toFixed(3)}
									</span>
								</div>
							</div>

							<div className="h-4 w-px bg-zinc-800" aria-hidden="true" />

							<div className="flex items-center gap-2.5">
								<button
									type="button"
									aria-pressed={shadow}
									onClick={() => setShadow((value) => !value)}
									className={`inline-flex h-9 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
										shadow
											? "border-purpleContrast/50 bg-purpleContrast/25 text-wheat"
											: "border-zinc-800 bg-darkBg/80 text-zinc-400 hover:bg-greyBg hover:text-wheat"
									}`}
								>
									Shadow: {shadow ? "On" : "Off"}
								</button>

								<div
									className={`flex items-center gap-2 transition-opacity ${
										shadow ? "opacity-100" : "opacity-45"
									}`}
								>
									<label htmlFor="sand-shadow-layers-desktop" className="text-xs text-zinc-400">
										Layers
									</label>
									<input
										id="sand-shadow-layers-desktop"
										type="range"
										min={1}
										max={6}
										step={1}
										disabled={!shadow}
										value={shadowLayers}
										onChange={(event) => setShadowLayers(parseInt(event.target.value, 10))}
										className={`w-14 cursor-pointer accent-[#674FF8] disabled:cursor-not-allowed ${focusRing}`}
									/>
									<span className="w-3 text-right font-mono text-xs tabular-nums text-zinc-300">
										{shadowLayers}
									</span>
								</div>

								<div
									className={`flex items-center gap-2 transition-opacity ${
										shadow ? "opacity-100" : "opacity-45"
									}`}
								>
									<label htmlFor="sand-shadow-dist-desktop" className="text-xs text-zinc-400">
										Offset
									</label>
									<input
										id="sand-shadow-dist-desktop"
										type="range"
										min={0}
										max={6}
										step={1}
										disabled={!shadow}
										value={shadowDist}
										onChange={(event) => setShadowDist(parseInt(event.target.value, 10))}
										className={`w-14 cursor-pointer accent-[#674FF8] disabled:cursor-not-allowed ${focusRing}`}
									/>
									<span className="w-3 text-right font-mono text-xs tabular-nums text-zinc-300">
										{shadowDist}
									</span>
								</div>
							</div>

							{activeEffectsCount > 0 ? (
								<button
									type="button"
									onClick={resetEffects}
									className={`ml-auto inline-flex h-9 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-greyBg hover:text-wheat ${focusRing}`}
								>
									Reset FX
								</button>
							) : null}
						</div>
					</div>
				) : null}

				{/* Mobile Tools Sheet */}
				{mobileToolsOpen ? (
					<div className="absolute inset-x-0 top-full z-30 max-h-[calc(100vh-140px)] overflow-y-auto overscroll-contain border-b border-zinc-800 bg-lessDarkBg/98 px-3.5 py-3.5 shadow-2xl backdrop-blur-md @[960px]:hidden">
						<div className="mb-3 flex items-center justify-between border-b border-zinc-800/80 pb-2">
							<span className="text-xs font-semibold text-wheat">Tools &amp; Effects</span>
							<button
								type="button"
								onClick={() => setMobileToolsOpen(false)}
								className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat ${focusRing}`}
							>
								Done
							</button>
						</div>
						<div className="flex flex-col gap-3.5">
							{/* Brush */}
							<div className="flex flex-col gap-2">
								<span className="text-xs font-medium text-zinc-400">Brush</span>
								<div className="grid grid-cols-3 overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80">
									{brushOptions.map((item) => {
										const isActive = brush === item.id;
										return (
											<button
												key={item.id}
												type="button"
												aria-pressed={isActive}
												onClick={() => setBrush(item.id)}
												className={`inline-flex h-11 cursor-pointer items-center justify-center text-xs leading-none transition-colors ${focusRing} ${
													isActive
														? "bg-purpleContrast/25 font-semibold text-wheat"
														: "font-medium text-zinc-400"
												}`}
											>
												{item.label}
											</button>
										);
									})}
								</div>

								<div className="flex items-center gap-3 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3">
									<label htmlFor="sand-size-mobile" className="text-xs font-medium text-zinc-400">
										Size
									</label>
									<input
										id="sand-size-mobile"
										type="range"
										min={3}
										max={25}
										step={2}
										value={brushDiam}
										onChange={(event) => setBrushDiam(parseInt(event.target.value, 10))}
										className={`h-11 flex-1 cursor-pointer accent-[#674FF8] ${focusRing}`}
									/>
									<span className="w-6 text-right font-mono text-xs tabular-nums text-wheat">
										{brushDiam}
									</span>
								</div>
							</div>

							{/* Color */}
							<div className="flex flex-col gap-2">
								<span className="text-xs font-medium text-zinc-400">Color</span>
								<div className="grid grid-cols-4 overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80">
									{colorOptions.map((item) => {
										const isActive = hueMode === item.id;
										return (
											<button
												key={item.id}
												type="button"
												aria-pressed={isActive}
												onClick={() => setHueMode(item.id)}
												className={`inline-flex h-11 cursor-pointer items-center justify-center px-1 text-xs leading-none transition-colors ${focusRing} ${
													isActive
														? "bg-purpleContrast/25 font-semibold text-wheat"
														: "font-medium text-zinc-400"
												}`}
											>
												{item.label}
											</button>
										);
									})}
								</div>

								{hueMode === "single" ? (
									<label className="flex h-11 cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs text-wheat">
										<span className="text-zinc-400">Color swatch</span>
										<span className="flex items-center gap-2">
											<span className="truncate font-mono text-xs text-wheat">{colorName}</span>
											<input
												type="color"
												aria-label="Pick sand color"
												value={singleHex}
												onChange={(event) => setSingleHex(event.target.value)}
												className="h-11 w-11 cursor-pointer rounded border-0 bg-transparent p-1.5"
												style={{ colorScheme: "dark" }}
											/>
										</span>
									</label>
								) : null}
							</div>

							{/* Grid & Palette & Cohesion */}
							<div className="grid grid-cols-2 gap-2.5">
								<div className="flex flex-col gap-1.5">
									<label htmlFor="sand-pixel-mobile" className="text-xs font-medium text-zinc-400">
										Pixel size
									</label>
									<select
										id="sand-pixel-mobile"
										value={cell}
										onChange={(event) => setCell(parseInt(event.target.value, 10))}
										className={mobileSelect}
									>
										<option value={3}>3 px</option>
										<option value={4}>4 px</option>
										<option value={6}>6 px</option>
										<option value={8}>8 px</option>
									</select>
								</div>

								<div className="flex flex-col gap-1.5">
									<label
										htmlFor="sand-palette-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Palette
									</label>
									<select
										id="sand-palette-mobile"
										value={palette}
										onChange={(event) => setPalette(event.target.value as Palette)}
										className={mobileSelect}
									>
										<option value="off">Off</option>
										<option value="analogous">Analogous</option>
										<option value="complementary">Complementary</option>
										<option value="triad">Triad</option>
										<option value="mono">Mono</option>
									</select>
								</div>

								<div className="flex flex-col gap-1.5">
									<label
										htmlFor="sand-cohesion-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Cohesion
									</label>
									<select
										id="sand-cohesion-mobile"
										value={cohesion}
										onChange={(event) => setCohesion(event.target.value as Cohesion)}
										className={mobileSelect}
									>
										<option value="none">None</option>
										<option value="checker">Checker</option>
										<option value="rings">Rings</option>
										<option value="cross">Cross</option>
									</select>
								</div>

								<div className="flex flex-col gap-1.5">
									<label htmlFor="sand-noise-mobile" className="text-xs font-medium text-zinc-400">
										Noise
									</label>
									<select
										id="sand-noise-mobile"
										value={noiseMode}
										onChange={(event) => setNoiseMode(event.target.value as NoiseMode)}
										className={mobileSelect}
									>
										<option value="off">Off</option>
										<option value="hue">Hue</option>
										<option value="liquid">Liquid</option>
										<option value="granular">Granular</option>
									</select>
								</div>
							</div>

							{noiseScaleActive ? (
								<div className="flex items-center gap-3 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3">
									<label
										htmlFor="sand-noise-scale-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Noise scale
									</label>
									<input
										id="sand-noise-scale-mobile"
										type="range"
										min={0.01}
										max={0.12}
										step={0.005}
										value={noiseScale}
										onChange={(event) => setNoiseScale(parseFloat(event.target.value))}
										className={`h-11 flex-1 cursor-pointer accent-[#674FF8] ${focusRing}`}
									/>
									<span className="w-11 text-right font-mono text-xs tabular-nums text-wheat">
										{noiseScale.toFixed(3)}
									</span>
								</div>
							) : null}

							{/* Shadow */}
							<div className="flex flex-col gap-2">
								<div className="flex items-center gap-2">
									<button
										type="button"
										aria-pressed={shadow}
										onClick={() => setShadow((value) => !value)}
										className={`inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
											shadow
												? "border-purpleContrast/50 bg-purpleContrast/25 text-wheat"
												: "border-zinc-800 bg-darkBg/80 text-zinc-300"
										}`}
									>
										Shadow: {shadow ? "On" : "Off"}
									</button>
									{activeEffectsCount > 0 ? (
										<button
											type="button"
											onClick={resetEffects}
											className={`inline-flex h-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3.5 text-xs font-medium text-zinc-300 ${focusRing}`}
										>
											Reset FX
										</button>
									) : null}
								</div>

								{shadow ? (
									<div className="grid grid-cols-2 gap-2">
										<div className="flex items-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5">
											<label htmlFor="sand-shadow-layers-mobile" className="text-xs text-zinc-400">
												Layers
											</label>
											<input
												id="sand-shadow-layers-mobile"
												type="range"
												min={1}
												max={6}
												step={1}
												value={shadowLayers}
												onChange={(event) => setShadowLayers(parseInt(event.target.value, 10))}
												className={`h-11 min-w-0 flex-1 cursor-pointer accent-[#674FF8] ${focusRing}`}
											/>
											<span className="w-3 text-right font-mono text-xs tabular-nums text-wheat">
												{shadowLayers}
											</span>
										</div>

										<div className="flex items-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5">
											<label htmlFor="sand-shadow-dist-mobile" className="text-xs text-zinc-400">
												Offset
											</label>
											<input
												id="sand-shadow-dist-mobile"
												type="range"
												min={0}
												max={6}
												step={1}
												value={shadowDist}
												onChange={(event) => setShadowDist(parseInt(event.target.value, 10))}
												className={`h-11 min-w-0 flex-1 cursor-pointer accent-[#674FF8] ${focusRing}`}
											/>
											<span className="w-3 text-right font-mono text-xs tabular-nums text-wheat">
												{shadowDist}
											</span>
										</div>
									</div>
								) : null}
							</div>
						</div>
					</div>
				) : null}
			</div>

			{/* Canvas Stage */}
			<div
				className="relative min-h-0 flex-1 overflow-hidden bg-[#0E1116] pb-[env(safe-area-inset-bottom)]"
				onPointerDown={() => {
					if (effectsOpen) setEffectsOpen(false);
					if (mobileToolsOpen) setMobileToolsOpen(false);
				}}
			>
				<div ref={hostRef} className="h-full w-full touch-none overflow-hidden" />

				{!hasSpawned ? (
					<div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
						<p className="text-center text-sm text-zinc-500">
							<span className="hidden @[960px]:inline">Click and drag to pour sand</span>
							<span className="@[960px]:hidden">Touch and drag to pour sand</span>
						</p>
					</div>
				) : null}
			</div>

			{/* Quiet Desktop Footer */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[960px]:flex">
				<span>Drag to pour</span>
				<span aria-hidden="true">·</span>
				<span>1–3 Mode</span>
				<span aria-hidden="true">·</span>
				<span>[ ] Size</span>
				<span aria-hidden="true">·</span>
				<span>R Reset</span>
			</div>
		</div>
	);
}
