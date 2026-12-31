import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaEye,
	FaEyeSlash,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSliders,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";

type AxisSetting = "auto" | "horizontal" | "vertical";
type WaveMode = "harmonic" | "square" | "sawtooth" | "triangle" | "detuned";
type PresetId = "classic" | "square" | "sawtooth" | "triangle" | "bloom";

type WaveSettings = {
	numCircles: number;
	decay: number;
	speed: number;
	trailRatio: number;
	strokeWeightPx: number;
	showGuides: boolean;
	axis: AxisSetting;
	mode: WaveMode;
	paused: boolean;
};

type PresetDef = {
	id: PresetId;
	label: string;
	settings: Omit<WaveSettings, "paused">;
};

type Rect = {
	x: number;
	y: number;
	w: number;
	h: number;
};

type HarmonicTerm = {
	freq: number;
	amp: number;
	sign: 1 | -1;
	color: string;
};

const TAU = Math.PI * 2;
const MAX_DELTA = 0.05;
const BASE_SYNTH_HZ = 146.83; // Warm D3 fundamental

const PRESETS: readonly PresetDef[] = [
	{
		id: "classic",
		label: "Classic",
		settings: {
			numCircles: 5,
			decay: 0.65,
			speed: 1.0,
			trailRatio: 0.85,
			strokeWeightPx: 2,
			showGuides: true,
			axis: "auto",
			mode: "harmonic",
		},
	},
	{
		id: "square",
		label: "Square",
		settings: {
			numCircles: 7,
			decay: 0.72,
			speed: 0.9,
			trailRatio: 0.9,
			strokeWeightPx: 2,
			showGuides: true,
			axis: "auto",
			mode: "square",
		},
	},
	{
		id: "sawtooth",
		label: "Sawtooth",
		settings: {
			numCircles: 8,
			decay: 0.78,
			speed: 0.85,
			trailRatio: 0.9,
			strokeWeightPx: 2,
			showGuides: true,
			axis: "auto",
			mode: "sawtooth",
		},
	},
	{
		id: "triangle",
		label: "Triangle",
		settings: {
			numCircles: 6,
			decay: 0.62,
			speed: 0.95,
			trailRatio: 0.88,
			strokeWeightPx: 2,
			showGuides: true,
			axis: "auto",
			mode: "triangle",
		},
	},
	{
		id: "bloom",
		label: "Bloom",
		settings: {
			numCircles: 9,
			decay: 0.82,
			speed: 0.65,
			trailRatio: 0.95,
			strokeWeightPx: 2,
			showGuides: true,
			axis: "auto",
			mode: "detuned",
		},
	},
];

const DEFAULT_SETTINGS: WaveSettings = {
	...PRESETS[0].settings,
	paused: false,
};

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function harmonicColor(index: number, total: number): string {
	const hue = Math.round(252 - (index / Math.max(total - 1, 1)) * 68);
	return `hsl(${hue} 86% 68%)`;
}

function computeHarmonics(settings: WaveSettings): HarmonicTerm[] {
	const count = clamp(settings.numCircles, 1, 24);
	const raw: Array<{ freq: number; amp: number; sign: 1 | -1 }> = [];

	for (let i = 0; i < count; i += 1) {
		if (settings.mode === "square") {
			const n = i * 2 + 1;
			raw.push({ freq: n, amp: (1 / n) * (0.45 + settings.decay * 0.75) ** i, sign: 1 });
		} else if (settings.mode === "sawtooth") {
			const n = i + 1;
			raw.push({
				freq: n,
				amp: (1 / n) * (0.55 + settings.decay * 0.55) ** i,
				sign: i % 2 === 0 ? 1 : -1,
			});
		} else if (settings.mode === "triangle") {
			const n = i * 2 + 1;
			raw.push({
				freq: n,
				amp: (1 / (n * n)) * (0.65 + settings.decay * 0.6) ** i,
				sign: i % 2 === 0 ? 1 : -1,
			});
		} else if (settings.mode === "detuned") {
			const freq = 1 + i * 1.35 + (i % 2 === 0 ? 0.15 : -0.1);
			raw.push({ freq, amp: settings.decay ** i, sign: 1 });
		} else {
			// harmonic geometric decay
			raw.push({ freq: i + 1, amp: settings.decay ** i, sign: 1 });
		}
	}

	const totalAmp = raw.reduce((sum, item) => sum + item.amp, 0) || 1;
	return raw.map((item, i) => ({
		freq: item.freq,
		amp: item.amp / totalAmp,
		sign: item.sign,
		color: harmonicColor(i, count),
	}));
}

type SynthEngine = {
	ctx: AudioContext;
	master: GainNode;
	nodes: Array<{ osc: OscillatorNode; gain: GainNode }>;
};

export default function SineWaves() {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const synthRef = useRef<SynthEngine | null>(null);

	const [settings, setSettings] = useState<WaveSettings>(DEFAULT_SETTINGS);
	const [activePreset, setActivePreset] = useState<PresetId | null>("classic");
	const [controlsOpen, setControlsOpen] = useState(false);
	useRegisterPlaygroundDismiss(controlsOpen, () => setControlsOpen(false));
	const [soundOn, setSoundOn] = useState(false);

	const settingsRef = useRef(settings);
	settingsRef.current = settings;

	const viewportRef = useRef({ width: 640, height: 420, dpr: 1 });
	const simRef = useRef({
		phase: 0,
		// Normalized wave samples in [-1, 1] so resize/rotation never corrupts the waveform!
		trail: [] as number[],
		needsSeed: true,
		scrubbing: false,
		scrubPointerId: -1,
		scrubLastX: 0,
	});

	const stopSynth = useCallback(() => {
		const engine = synthRef.current;
		if (!engine) return;
		const now = engine.ctx.currentTime;
		engine.master.gain.cancelScheduledValues(now);
		engine.master.gain.setTargetAtTime(0.0001, now, 0.04);
		const oldEngine = engine;
		synthRef.current = null;
		window.setTimeout(() => {
			for (const n of oldEngine.nodes) {
				try {
					n.osc.stop();
					n.osc.disconnect();
					n.gain.disconnect();
				} catch {
					// Ignore already stopped oscillators
				}
			}
			void oldEngine.ctx.close().catch(() => {});
		}, 160);
	}, []);

	const syncSynth = useCallback(
		(nextSettings: WaveSettings, enabled: boolean) => {
			if (!enabled || nextSettings.paused) {
				if (synthRef.current) {
					const now = synthRef.current.ctx.currentTime;
					synthRef.current.master.gain.setTargetAtTime(0.0001, now, 0.04);
				}
				return;
			}

			if (typeof window === "undefined") return;
			if (!synthRef.current) {
				const Ctor =
					window.AudioContext ||
					(window as unknown as { webkitAudioContext?: typeof AudioContext })
						.webkitAudioContext;
				if (!Ctor) return;
				const ctx = new Ctor();
				const master = ctx.createGain();
				master.gain.setValueAtTime(0.0001, ctx.currentTime);
				master.connect(ctx.destination);
				synthRef.current = { ctx, master, nodes: [] };
			}

			const engine = synthRef.current;
			if (engine.ctx.state === "suspended") {
				void engine.ctx.resume().catch(() => {});
			}

			const terms = computeHarmonics(nextSettings).slice(0, 14);
			const now = engine.ctx.currentTime;

			// Grow oscillator bank as needed
			while (engine.nodes.length < terms.length) {
				const osc = engine.ctx.createOscillator();
				const gain = engine.ctx.createGain();
				osc.type = "sine";
				gain.gain.setValueAtTime(0.0001, now);
				osc.connect(gain);
				gain.connect(engine.master);
				osc.start(now);
				engine.nodes.push({ osc, gain });
			}

			const pitchScale = 0.65 + clamp(nextSettings.speed, 0.15, 2.5) * 0.35;
			for (let i = 0; i < engine.nodes.length; i += 1) {
				const node = engine.nodes[i];
				const term = terms[i];
				if (term) {
					const freq = clamp(BASE_SYNTH_HZ * term.freq * pitchScale, 55, 4200);
					node.osc.frequency.setTargetAtTime(freq, now, 0.03);
					node.gain.gain.setTargetAtTime(term.amp * 0.75, now, 0.03);
				} else {
					node.gain.gain.setTargetAtTime(0.0001, now, 0.03);
				}
			}

			engine.master.gain.setTargetAtTime(0.14, now, 0.05);
		},
		[],
	);

	useEffect(() => {
		syncSynth(settings, soundOn);
	}, [settings, soundOn, syncSynth]);

	useEffect(() => {
		return () => {
			stopSynth();
		};
	}, [stopSynth]);

	const toggleSound = () => {
		if (soundOn) {
			setSoundOn(false);
			stopSynth();
		} else {
			setSoundOn(true);
		}
	};

	const updateSettings = useCallback((patch: Partial<WaveSettings>) => {
		setActivePreset(null);
		setSettings((cur) => ({ ...cur, ...patch }));
	}, []);

	const applyPreset = useCallback((preset: PresetDef) => {
		setActivePreset(preset.id);
		setSettings((cur) => ({
			...preset.settings,
			paused: cur.paused,
		}));
		simRef.current.trail = [];
		simRef.current.needsSeed = true;
	}, []);

	const resetWave = useCallback(() => {
		simRef.current.phase = 0;
		simRef.current.trail = [];
		simRef.current.needsSeed = true;
	}, []);

	// Sync high-DPI canvas buffer with ResizeObserver & orientation changes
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

	// Focus stage on mount so Space toggles pause instead of activating modal close button
	useEffect(() => {
		stageRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard shortcuts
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
				setSettings((cur) => ({ ...cur, paused: !cur.paused }));
			} else if (event.key.toLowerCase() === "r" && !event.repeat) {
				event.preventDefault();
				resetWave();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [resetWave]);

	// Main 60fps high-DPI render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();

		const render = (now: number) => {
			const dt = Math.min(MAX_DELTA, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			const cfg = settingsRef.current;
			const sim = simRef.current;
			const vp = viewportRef.current;
			const width = vp.width;
			const height = vp.height;

			ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

			// Neutral DevBlog charcoal backdrop
			ctx.fillStyle = "#14171a";
			ctx.fillRect(0, 0, width, height);

			const pad = width < 420 || height < 260 ? 12 : 20;
			const gap = width < 420 || height < 260 ? 14 : 24;
			const isHorizontal =
				cfg.axis === "horizontal" || (cfg.axis === "auto" && width >= height * 1.05);

			const orbitArea: Rect = isHorizontal
				? {
						x: pad,
						y: pad,
						w: clamp(width * 0.37, 110, width * 0.45),
						h: Math.max(80, height - pad * 2),
					}
				: {
						x: pad,
						y: pad,
						w: Math.max(80, width - pad * 2),
						h: clamp(height * 0.43, 120, height * 0.5),
					};

			const plotArea: Rect = isHorizontal
				? {
						x: orbitArea.x + orbitArea.w + gap,
						y: pad,
						w: Math.max(80, width - (orbitArea.x + orbitArea.w + gap) - pad),
						h: Math.max(80, height - pad * 2),
					}
				: {
						x: pad,
						y: orbitArea.y + orbitArea.h + gap,
						w: Math.max(80, width - pad * 2),
						h: Math.max(80, height - (orbitArea.y + orbitArea.h + gap) - pad),
					};

			// Subtle oscilloscope grid
			ctx.save();
			ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
			ctx.lineWidth = 1;
			const gridStep = clamp(Math.round(Math.min(width, height) / 11), 24, 56);
			ctx.beginPath();
			for (let gx = gridStep; gx < width; gx += gridStep) {
				ctx.moveTo(gx, 0);
				ctx.lineTo(gx, height);
			}
			for (let gy = gridStep; gy < height; gy += gridStep) {
				ctx.moveTo(0, gy);
				ctx.lineTo(width, gy);
			}
			ctx.stroke();

			// Waveform oscilloscope panel
			ctx.fillStyle = "#1b1e23";
			ctx.strokeStyle = "#2e323a";
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.roundRect(plotArea.x, plotArea.y, plotArea.w, plotArea.h, 12);
			ctx.fill();
			ctx.stroke();
			ctx.restore();

			// Center of epicycle stack & max safe reach
			const centerX = orbitArea.x + orbitArea.w * 0.5;
			const centerY = orbitArea.y + orbitArea.h * 0.5;
			const fitRadius = Math.max(
				28,
				Math.min(orbitArea.w, orbitArea.h) * 0.44,
			);

			// Zero-axis guide line inside oscilloscope plot
			if (cfg.showGuides) {
				ctx.save();
				ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
				ctx.lineWidth = 1;
				ctx.setLineDash([4, 5]);
				ctx.beginPath();
				if (isHorizontal) {
					ctx.moveTo(plotArea.x + 4, centerY);
					ctx.lineTo(plotArea.x + plotArea.w - 4, centerY);
				} else {
					ctx.moveTo(centerX, plotArea.y + 4);
					ctx.lineTo(centerX, plotArea.y + plotArea.h - 4);
				}
				ctx.stroke();
				ctx.restore();
			}

			// Advance phase when playing (and not actively scrubbed by pointer)
			if (!cfg.paused && !sim.scrubbing) {
				sim.phase += cfg.speed * 1.45 * dt;
			}

			const terms = computeHarmonics(cfg);
			const plotLength = isHorizontal ? plotArea.w - 12 : plotArea.h - 12;
			const maxSamples = Math.max(
				48,
				Math.floor(plotLength * 0.85 * cfg.trailRatio),
			);

			// Align phase offset so both horizontal (sin) and vertical (cos) projections synthesize true sin(n*t) Fourier waves!
			const phaseOffset = isHorizontal ? 0 : -Math.PI * 0.5;

			// Pre-seed waveform history on mount / preset switch so the full Fourier wave appears immediately
			if (sim.needsSeed) {
				sim.needsSeed = false;
				const stepPhase = cfg.speed * 1.45 * (1 / 60);
				const seeded: number[] = [];
				for (let s = 0; s < maxSamples; s += 1) {
					const pastPhase = sim.phase - s * stepPhase;
					let acc = 0;
					for (let i = 0; i < terms.length; i += 1) {
						const term = terms[i];
						const a =
							pastPhase * term.freq + phaseOffset + (term.sign < 0 ? Math.PI : 0);
						acc += (isHorizontal ? Math.sin(a) : Math.cos(a)) * term.amp;
					}
					seeded.push(clamp(acc, -1.15, 1.15));
				}
				sim.trail = seeded;
			}

			let tipX = centerX;
			let tipY = centerY;

			// Draw epicycles
			for (let i = 0; i < terms.length; i += 1) {
				const term = terms[i];
				const r = term.amp * fitRadius;
				const angle =
					sim.phase * term.freq + phaseOffset + (term.sign < 0 ? Math.PI : 0);
				const nextX = tipX + Math.cos(angle) * r;
				const nextY = tipY + Math.sin(angle) * r;

				if (cfg.showGuides && r >= 1.5) {
					ctx.save();
					ctx.strokeStyle = term.color;
					ctx.globalAlpha = 0.24;
					ctx.lineWidth = 1;
					ctx.beginPath();
					ctx.arc(tipX, tipY, r, 0, TAU);
					ctx.stroke();
					ctx.restore();
				}

				ctx.save();
				ctx.strokeStyle = term.color;
				ctx.lineWidth = Math.max(1.2, cfg.strokeWeightPx * 0.9);
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(tipX, tipY);
				ctx.lineTo(nextX, nextY);
				ctx.stroke();

				ctx.fillStyle = term.color;
				ctx.beginPath();
				ctx.arc(nextX, nextY, Math.max(2, cfg.strokeWeightPx * 1.15), 0, TAU);
				ctx.fill();
				ctx.restore();

				tipX = nextX;
				tipY = nextY;
			}

			// Normalized projection sample in [-1, 1]
			const normSample = isHorizontal
				? (tipY - centerY) / fitRadius
				: (tipX - centerX) / fitRadius;

			if (!cfg.paused || sim.scrubbing) {
				sim.trail.unshift(clamp(normSample, -1.15, 1.15));
			}

			if (sim.trail.length > maxSamples) {
				sim.trail.length = maxSamples;
			}

			const projX = isHorizontal ? plotArea.x + 6 : centerX + normSample * fitRadius;
			const projY = isHorizontal ? centerY + normSample * fitRadius : plotArea.y + 6;

			// Projection beam connecting epicycle tip to live waveform pen
			if (cfg.showGuides) {
				ctx.save();
				ctx.strokeStyle = "rgba(237, 231, 218, 0.48)";
				ctx.lineWidth = 1.4;
				ctx.setLineDash([4, 4]);
				ctx.beginPath();
				ctx.moveTo(tipX, tipY);
				ctx.lineTo(projX, projY);
				ctx.stroke();
				ctx.restore();
			}

			// Glowing waveform curve clipped cleanly to oscilloscope panel
			if (sim.trail.length > 1) {
				const spacing = plotLength / Math.max(maxSamples - 1, 1);
				ctx.save();
				ctx.beginPath();
				ctx.roundRect(plotArea.x + 1, plotArea.y + 1, plotArea.w - 2, plotArea.h - 2, 11);
				ctx.clip();

				// Outer soft bloom pass
				ctx.strokeStyle = "rgba(139, 120, 255, 0.26)";
				ctx.lineWidth = cfg.strokeWeightPx * 3.4;
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				ctx.beginPath();
				for (let i = 0; i < sim.trail.length; i += 1) {
					const val = sim.trail[i];
					const wx = isHorizontal
						? plotArea.x + 6 + i * spacing
						: centerX + val * fitRadius;
					const wy = isHorizontal
						? centerY + val * fitRadius
						: plotArea.y + 6 + i * spacing;
					if (i === 0) ctx.moveTo(wx, wy);
					else ctx.lineTo(wx, wy);
				}
				ctx.stroke();

				// Crisp inner core pass
				const waveGrad = isHorizontal
					? ctx.createLinearGradient(plotArea.x, 0, plotArea.x + plotArea.w, 0)
					: ctx.createLinearGradient(0, plotArea.y, 0, plotArea.y + plotArea.h);
				waveGrad.addColorStop(0, "#ede7da");
				waveGrad.addColorStop(0.28, "#a99bff");
				waveGrad.addColorStop(1, "rgba(103, 79, 248, 0.35)");
				ctx.strokeStyle = waveGrad;
				ctx.lineWidth = Math.max(1.5, cfg.strokeWeightPx);
				ctx.stroke();
				ctx.restore();
			}

			// Glowing pen tip dots
			ctx.save();
			ctx.fillStyle = "#ede7da";
			ctx.shadowColor = "#a99bff";
			ctx.shadowBlur = 10;
			ctx.beginPath();
			ctx.arc(tipX, tipY, Math.max(3.5, cfg.strokeWeightPx * 1.8), 0, TAU);
			ctx.fill();

			ctx.fillStyle = "#a99bff";
			ctx.beginPath();
			ctx.arc(projX, projY, Math.max(3.8, cfg.strokeWeightPx * 1.9), 0, TAU);
			ctx.fill();
			ctx.restore();

			// Tiny harmonic spectrum bars in top-left corner of orbit area (shows live Fourier weights!)
			if (cfg.showGuides && orbitArea.w >= 130 && orbitArea.h >= 120) {
				const barCount = Math.min(terms.length, 12);
				const barW = 4;
				const barGap = 3;
				const maxBarH = 22;
				const sx = orbitArea.x + 6;
				const sy = orbitArea.y + orbitArea.h - 6;
				ctx.save();
				for (let i = 0; i < barCount; i += 1) {
					const h = Math.max(2, (terms[i].amp / (terms[0]?.amp || 1)) * maxBarH);
					ctx.fillStyle = terms[i].color;
					ctx.globalAlpha = 0.72;
					ctx.beginPath();
					ctx.roundRect(sx + i * (barW + barGap), sy - h, barW, h, 2);
					ctx.fill();
				}
				ctx.restore();
			}

			rafId = window.requestAnimationFrame(render);
		};

		rafId = window.requestAnimationFrame(render);
		return () => window.cancelAnimationFrame(rafId);
	}, []);

	// Drag horizontally on canvas to scrub phase manually!
	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		if (controlsOpen) setControlsOpen(false);
		event.currentTarget.setPointerCapture(event.pointerId);
		simRef.current.scrubbing = true;
		simRef.current.scrubPointerId = event.pointerId;
		simRef.current.scrubLastX = event.clientX;
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const sim = simRef.current;
		if (!sim.scrubbing || sim.scrubPointerId !== event.pointerId) return;
		const dx = event.clientX - sim.scrubLastX;
		sim.scrubLastX = event.clientX;
		sim.phase += dx * 0.018;
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (simRef.current.scrubPointerId === event.pointerId) {
			simRef.current.scrubbing = false;
			simRef.current.scrubPointerId = -1;
		}
	};

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const actionBtnClass = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[760px]:h-9 ${focusRing}`;

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top Bar: Presets + Playback & Synth */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[760px]:px-5 @[760px]:py-2.5">
				<div className="flex flex-col gap-2 @[760px]:flex-row @[760px]:items-center @[760px]:justify-between @[760px]:gap-3">
					{/* Preset Selector — clean equal strip on mobile, compact row on desktop */}
					<div className="grid grid-cols-5 gap-1 @[760px]:flex @[760px]:items-center @[760px]:gap-1.5">
						{PRESETS.map((preset) => {
							const active = activePreset === preset.id;
							return (
								<button
									key={preset.id}
									type="button"
									aria-pressed={active}
									onClick={(e) => {
										e.currentTarget.blur();
										applyPreset(preset);
									}}
									className={`inline-flex h-11 cursor-pointer items-center justify-center truncate rounded-[10px] border px-1.5 text-xs font-medium leading-none transition-colors @[760px]:h-9 @[760px]:px-3 ${focusRing} ${
										active
											? "border-purpleContrast/60 bg-purpleContrast/20 font-semibold text-wheat"
											: "border-zinc-800 bg-darkBg/80 text-zinc-300 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
									}`}
								>
									{preset.label}
								</button>
							);
						})}
					</div>

					{/* Action buttons */}
					<div className="grid grid-cols-4 gap-1.5 @[760px]:flex @[760px]:shrink-0 @[760px]:items-center @[760px]:gap-2">
						<button
							type="button"
							aria-pressed={soundOn}
							onClick={(e) => {
								e.currentTarget.blur();
								toggleSound();
							}}
							aria-label={soundOn ? "Mute Fourier synth" : "Play Fourier synth"}
							title={soundOn ? "Mute live Fourier synth" : "Hear live Fourier synth"}
							className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-medium leading-none transition-colors @[760px]:h-9 @[760px]:px-3 ${focusRing} ${
								soundOn
									? "border-purpleContrast/60 bg-purpleContrast/20 font-semibold text-wheat"
									: "border-zinc-800 bg-darkBg/80 text-zinc-300 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
							}`}
						>
							{soundOn ? (
								<FaVolumeHigh className="h-3.5 w-3.5 shrink-0 text-[#c8c0ff]" aria-hidden="true" />
							) : (
								<FaVolumeXmark className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
							)}
							<span>Synth</span>
						</button>

						<button
							type="button"
							aria-pressed={settings.paused}
							onClick={(e) => {
								e.currentTarget.blur();
								setSettings((cur) => ({ ...cur, paused: !cur.paused }));
							}}
							aria-label={settings.paused ? "Resume wave" : "Pause wave"}
							className={
								settings.paused
									? `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 @[760px]:h-9 ${focusRing}`
									: actionBtnClass
							}
						>
							{settings.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span>{settings.paused ? "Play" : "Pause"}</span>
						</button>

						<button
							type="button"
							onClick={(e) => {
								e.currentTarget.blur();
								resetWave();
							}}
							aria-label="Reset wave"
							className={actionBtnClass}
						>
							<FaRotateRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>Reset</span>
						</button>

						<button
							type="button"
							aria-expanded={controlsOpen}
							aria-label="Wave settings"
							onClick={(e) => {
								e.currentTarget.blur();
								setControlsOpen((v) => !v);
							}}
							className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-medium leading-none transition-colors @[900px]:hidden ${focusRing} ${
								controlsOpen
									? "border-purpleContrast/60 bg-purpleContrast/20 font-semibold text-wheat"
									: "border-zinc-800 bg-darkBg/80 text-zinc-300 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
							}`}
						>
							<FaSliders className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>{controlsOpen ? "Done" : "Tune"}</span>
						</button>
					</div>
				</div>
			</div>

			{/* Main Interactive Epicycle & Oscilloscope Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-darkBg outline-none"
			>
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					className="block h-full w-full cursor-ew-resize touch-none"
				/>

				{/* Mobile / Compact Settings Popover (anchored cleanly below top bar) */}
				{controlsOpen ? (
					<div className="absolute inset-x-3 top-3 z-30 rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-4 shadow-2xl shadow-black/60 backdrop-blur-md @[900px]:hidden">
						<div className="mb-3 flex items-center justify-between border-b border-zinc-800/80 pb-2">
							<span className="text-xs font-semibold text-wheat">
								Wave Settings
							</span>
							<button
								type="button"
								onClick={() => setControlsOpen(false)}
								className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat ${focusRing}`}
							>
								Done
							</button>
						</div>
						<div className="grid grid-cols-1 gap-3.5 @[460px]:grid-cols-2">
							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-zinc-400">Decay</span>
									<span className="font-mono tabular-nums text-wheat">
										{settings.decay.toFixed(2)}
									</span>
								</div>
								<input
									type="range"
									aria-label="Harmonic decay"
									min={0.35}
									max={0.95}
									step={0.01}
									value={settings.decay}
									onChange={(e) =>
										updateSettings({ decay: Number.parseFloat(e.target.value) })
									}
									className="h-2 w-full cursor-pointer accent-[#7c66ff]"
								/>
							</div>

							<div className="flex flex-col gap-1.5">
								<div className="flex items-center justify-between text-xs">
									<span className="text-zinc-400">Trail</span>
									<span className="font-mono tabular-nums text-wheat">
										{Math.round(settings.trailRatio * 100)}%
									</span>
								</div>
								<input
									type="range"
									aria-label="Waveform trail length"
									min={0.25}
									max={1}
									step={0.01}
									value={settings.trailRatio}
									onChange={(e) =>
										updateSettings({
											trailRatio: Number.parseFloat(e.target.value),
										})
									}
									className="h-2 w-full cursor-pointer accent-[#7c66ff]"
								/>
							</div>

							<div className="flex items-center gap-2">
								<select
									aria-label="Harmonic mode"
									value={settings.mode}
									onChange={(e) =>
										updateSettings({ mode: e.target.value as WaveMode })
									}
									className={`h-11 min-w-0 flex-1 rounded-[10px] border border-zinc-800 bg-darkBg px-3 text-xs text-wheat ${focusRing}`}
								>
									<option value="harmonic">Harmonic</option>
									<option value="square">Square (Odd)</option>
									<option value="sawtooth">Sawtooth</option>
									<option value="triangle">Triangle</option>
									<option value="detuned">Detuned</option>
								</select>

								<select
									aria-label="Wave layout axis"
									value={settings.axis}
									onChange={(e) =>
										updateSettings({ axis: e.target.value as AxisSetting })
									}
									className={`h-11 min-w-0 flex-1 rounded-[10px] border border-zinc-800 bg-darkBg px-3 text-xs text-wheat ${focusRing}`}
								>
									<option value="auto">Auto Axis</option>
									<option value="horizontal">Horizontal</option>
									<option value="vertical">Vertical</option>
								</select>

								<button
									type="button"
									aria-pressed={settings.showGuides}
									onClick={() =>
										updateSettings({ showGuides: !settings.showGuides })
									}
									className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
										settings.showGuides
											? "border-purpleContrast/60 bg-purpleContrast/20 text-wheat"
											: "border-zinc-800 bg-darkBg text-zinc-400"
									}`}
								>
									{settings.showGuides ? (
										<FaEye className="h-3.5 w-3.5" aria-hidden="true" />
									) : (
										<FaEyeSlash className="h-3.5 w-3.5" aria-hidden="true" />
									)}
									<span>Guides</span>
								</button>
							</div>
						</div>
					</div>
				) : null}
			</div>

			{/* Bottom Controls Dock */}
			<div className="shrink-0 border-t border-zinc-800 bg-lessDarkBg/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] @[900px]:px-5 @[900px]:py-2.5">
				<div className="grid grid-cols-2 gap-x-4 gap-y-2 @[900px]:flex @[900px]:items-center @[900px]:gap-6">
					{/* Circles slider */}
					<div className="flex flex-col gap-1 @[900px]:min-w-[150px] @[900px]:flex-1 @[900px]:flex-row @[900px]:items-center @[900px]:gap-2.5">
						<div className="flex items-center justify-between text-xs @[900px]:contents">
							<span className="shrink-0 text-zinc-400">Circles</span>
							<span className="font-mono font-semibold tabular-nums text-wheat @[900px]:order-3 @[900px]:w-6 @[900px]:text-right">
								{settings.numCircles}
							</span>
						</div>
						<input
							type="range"
							aria-label="Number of epicycles"
							min={1}
							max={24}
							value={settings.numCircles}
							onChange={(e) =>
								updateSettings({
									numCircles: Number.parseInt(e.target.value, 10),
								})
							}
							className="h-2 w-full min-w-0 cursor-pointer accent-[#7c66ff] @[900px]:order-2 @[900px]:flex-1"
						/>
					</div>

					{/* Speed slider */}
					<div className="flex flex-col gap-1 @[900px]:min-w-[150px] @[900px]:flex-1 @[900px]:flex-row @[900px]:items-center @[900px]:gap-2.5">
						<div className="flex items-center justify-between text-xs @[900px]:contents">
							<span className="shrink-0 text-zinc-400">Speed</span>
							<span className="font-mono font-semibold tabular-nums text-wheat @[900px]:order-3 @[900px]:w-9 @[900px]:text-right">
								{settings.speed.toFixed(1)}×
							</span>
						</div>
						<input
							type="range"
							aria-label="Rotation speed"
							min={0.15}
							max={2.5}
							step={0.05}
							value={settings.speed}
							onChange={(e) =>
								updateSettings({ speed: Number.parseFloat(e.target.value) })
							}
							className="h-2 w-full min-w-0 cursor-pointer accent-[#7c66ff] @[900px]:order-2 @[900px]:flex-1"
						/>
					</div>

					{/* Desktop inline Decay + Mode + Axis + Guides */}
					<div className="hidden min-w-[150px] flex-1 items-center gap-2.5 @[900px]:flex">
						<span className="shrink-0 text-xs text-zinc-400">Decay</span>
						<input
							type="range"
							aria-label="Harmonic decay"
							min={0.35}
							max={0.95}
							step={0.01}
							value={settings.decay}
							onChange={(e) =>
								updateSettings({ decay: Number.parseFloat(e.target.value) })
							}
							className="h-2 min-w-0 flex-1 cursor-pointer accent-[#7c66ff]"
						/>
						<span className="w-9 shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-wheat">
							{settings.decay.toFixed(2)}
						</span>
					</div>

					<div className="hidden items-center gap-2 @[900px]:flex">
						<select
							aria-label="Harmonic mode"
							value={settings.mode}
							onChange={(e) =>
								updateSettings({ mode: e.target.value as WaveMode })
							}
							className={`h-9 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs text-wheat transition-colors hover:border-zinc-600 ${focusRing}`}
						>
							<option value="harmonic">Harmonic</option>
							<option value="square">Square</option>
							<option value="sawtooth">Sawtooth</option>
							<option value="triangle">Triangle</option>
							<option value="detuned">Detuned</option>
						</select>

						<select
							aria-label="Wave layout axis"
							value={settings.axis}
							onChange={(e) =>
								updateSettings({ axis: e.target.value as AxisSetting })
							}
							className={`h-9 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs text-wheat transition-colors hover:border-zinc-600 ${focusRing}`}
						>
							<option value="auto">Auto Axis</option>
							<option value="horizontal">Horizontal</option>
							<option value="vertical">Vertical</option>
						</select>

						<button
							type="button"
							aria-pressed={settings.showGuides}
							onClick={() =>
								updateSettings({ showGuides: !settings.showGuides })
							}
							className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-medium leading-none transition-colors ${focusRing} ${
								settings.showGuides
									? "border-purpleContrast/60 bg-purpleContrast/20 text-wheat"
									: "border-zinc-800 bg-darkBg/80 text-zinc-400 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
							}`}
						>
							{settings.showGuides ? (
								<FaEye className="h-3.5 w-3.5" aria-hidden="true" />
							) : (
								<FaEyeSlash className="h-3.5 w-3.5" aria-hidden="true" />
							)}
							<span>Guides</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
