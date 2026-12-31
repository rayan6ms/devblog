import {
	type MutableRefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	FaArrowRotateRight,
	FaCube,
	FaEraser,
	FaLayerGroup,
	FaSliders,
	FaXmark,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import { loadPhaserModule } from "../gameLoader";
import {
	bindPhaserResize,
	measureHostMetrics,
	type PhaserResizeHandle,
} from "../phaserResize";

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserCanvasRenderer = import("phaser").Renderer.Canvas.CanvasRenderer;

const CANVAS_BG = "#0E1116";
const DEFAULT_CELL = 4;
const DEFAULT_BRUSH_DIAM = 7;
const BRUSH_DENSITY = 0.75;
const GRAVITY = 0.12;
const VEL_MAX = 14;
const SLEEP_CHECK = 8;
const NOISE_Z1 = 83492791;
const NOISE_Z2 = 196613;

type Particle = {
	col: number;
	row: number;
	v: number;
	hue: number;
	stuck: number;
	vMul: number;
};

type ToolMode = "sand" | "wall" | "eraser";
type Brush = "circle" | "square" | "spray";
type HueMode = "cycle" | "random" | "randomLerp" | "single";
type Cohesion = "none" | "checker" | "rings" | "cross";
type Palette = "off" | "analogous" | "complementary" | "triad" | "mono";
type NoiseMode = "off" | "hue" | "liquid" | "granular";

type SettingsSnapshot = {
	brush: Brush;
	hueMode: HueMode;
	cohesion: Cohesion;
	singleHue: number;
	singleHex: string;
	singleS: number;
	singleV: number;
	randTargetHue: number;
	randCurrentHue: number;
	randT: number;
	solid: boolean;
	cell: number;
	brushDiam: number;
	eraser: boolean;
	palette: Palette;
	noiseMode: NoiseMode;
	noiseScale: number;
	shadow: boolean;
	shadowLayers: number;
	shadowDist: number;
};

type MountOptions = {
	settingsRef: MutableRefObject<SettingsSnapshot>;
	resetWorldRef: MutableRefObject<(() => void) | undefined>;
	onSpawnChange: (spawned: boolean) => void;
};

type Surface = {
	canvas: HTMLCanvasElement;
	context: CanvasRenderingContext2D;
};

const COLOR_CACHE = new Map<number, string>();

function fastNoise(c: number, r: number, z: number) {
	let n = (c * 73856093) ^ (r * 19349663) ^ (z * NOISE_Z1);
	n = (n ^ (n >>> 13)) * 1274126177;
	n ^= n >>> 16;
	return ((n >>> 8) & 0xffff) / 65535 - 0.5;
}

function lerpHue(a: number, b: number, t: number) {
	const d = ((b - a + 540) % 360) - 180;
	return (a + d * t + 360) % 360;
}

function hexToHsv(hex: string) {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
	if (!m) return { h: 0, s: 0, v: 0 };
	const r = parseInt(m[1], 16) / 255;
	const g = parseInt(m[2], 16) / 255;
	const b = parseInt(m[3], 16) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	let h = 0;

	if (d !== 0) {
		switch (max) {
			case r:
				h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
				break;
			case g:
				h = ((b - r) / d + 2) * 60;
				break;
			case b:
				h = ((r - g) / d + 4) * 60;
				break;
		}
	}

	const s = max === 0 ? 0 : d / max;
	const v = max;
	return { h, s, v };
}

function clamp01(value: number) {
	if (value <= 0) return 0;
	if (value >= 1) return 1;
	return value;
}

function smoothstep(t: number) {
	return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number) {
	return a + (b - a) * t;
}

function noiseValue(x: number, y: number, z: number) {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const z0 = Math.floor(z);
	const tx = smoothstep(x - x0);
	const ty = smoothstep(y - y0);
	const tz = smoothstep(z - z0);

	const sample = (sx: number, sy: number, sz: number) =>
		fastNoise(sx, sy, sz) + 0.5;

	const c000 = sample(x0, y0, z0);
	const c100 = sample(x0 + 1, y0, z0);
	const c010 = sample(x0, y0 + 1, z0);
	const c110 = sample(x0 + 1, y0 + 1, z0);
	const c001 = sample(x0, y0, z0 + 1);
	const c101 = sample(x0 + 1, y0, z0 + 1);
	const c011 = sample(x0, y0 + 1, z0 + 1);
	const c111 = sample(x0 + 1, y0 + 1, z0 + 1);

	const x00 = lerp(c000, c100, tx);
	const x10 = lerp(c010, c110, tx);
	const x01 = lerp(c001, c101, tx);
	const x11 = lerp(c011, c111, tx);
	const y0i = lerp(x00, x10, ty);
	const y1i = lerp(x01, x11, ty);

	return clamp01(lerp(y0i, y1i, tz));
}

function wrap360(hue: number) {
	return ((hue % 360) + 360) % 360;
}

function hsvToRgb(h: number, s255: number, v255: number) {
	const hue = wrap360(h);
	const s = clamp01(s255 / 255);
	const v = clamp01(v255 / 255);
	const c = v * s;
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = v - c;

	let r1 = 0;
	let g1 = 0;
	let b1 = 0;

	if (hue < 60) {
		r1 = c;
		g1 = x;
	} else if (hue < 120) {
		r1 = x;
		g1 = c;
	} else if (hue < 180) {
		g1 = c;
		b1 = x;
	} else if (hue < 240) {
		g1 = x;
		b1 = c;
	} else if (hue < 300) {
		r1 = x;
		b1 = c;
	} else {
		r1 = c;
		b1 = x;
	}

	return {
		r: Math.round((r1 + m) * 255),
		g: Math.round((g1 + m) * 255),
		b: Math.round((b1 + m) * 255),
	};
}

function colorFor(h: number, s255: number, v255: number) {
	const hueKey = Math.round(wrap360(h));
	const satKey = Math.max(0, Math.min(255, Math.round(s255)));
	const valKey = Math.max(0, Math.min(255, Math.round(v255)));
	const key = hueKey * 65536 + satKey * 256 + valKey;
	const cached = COLOR_CACHE.get(key);

	if (cached) return cached;

	const { r, g, b } = hsvToRgb(hueKey, satKey, valKey);
	const color = `rgb(${r} ${g} ${b})`;
	COLOR_CACHE.set(key, color);
	return color;
}

function createSurface(width: number, height: number): Surface {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, width);
	canvas.height = Math.max(1, height);
	const context = canvas.getContext("2d");

	if (!context) {
		throw new Error("Unable to create drawing surface.");
	}

	context.imageSmoothingEnabled = false;
	return { canvas, context };
}

function mountFallingSand(
	host: HTMLDivElement,
	PhaserLib: PhaserModule,
	{ settingsRef, resetWorldRef, onSpawnChange }: MountOptions,
): () => void {
	let game: PhaserGame | null = null;
	let renderer: PhaserCanvasRenderer | null = null;
	let canvas: HTMLCanvasElement | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let cols = 0;
	let rows = 0;
	let lastDrawWidth = 0;
	let lastDrawHeight = 0;
	let grid = new Int32Array(0);
	let particles: Particle[] = [];
	let active: number[] = [];
	let nextActive: number[] = [];
	let hueValue = 200;
	let frameId = 0;
	let pointerClientX = 0;
	let pointerClientY = 0;
	let pointerInside = false;
	let pointerDown = false;
	let hasSpawned = false;
	let staticSurface = createSurface(1, 1);

	const idx = (c: number, r: number) => r * cols + c;
	const inBounds = (c: number, r: number) =>
		c >= 0 && c < cols && r >= 0 && r < rows;

	const makeWorld = (width: number, height: number) => {
		const { cell } = settingsRef.current;
		cols = Math.max(1, Math.floor(width / cell));
		rows = Math.max(1, Math.floor(height / cell));
		grid = new Int32Array(cols * rows);
		grid.fill(-1);
		particles = [];
		active = [];
		nextActive = [];
	};

	const clearStatic = () => {
		staticSurface.context.setTransform(1, 0, 0, 1, 0, 0);
		staticSurface.context.clearRect(
			0,
			0,
			staticSurface.canvas.width,
			staticSurface.canvas.height,
		);
	};

	const resizeCanvas = (width: number, height: number, forceReset = false) => {
		if (!game) return;

		const { cell } = settingsRef.current;
		const drawWidth = Math.max(cell, Math.floor(width / cell) * cell);
		const drawHeight = Math.max(cell, Math.floor(height / cell) * cell);

		if (
			!forceReset &&
			drawWidth === lastDrawWidth &&
			drawHeight === lastDrawHeight &&
			cols > 0
		) {
			if (canvas) {
				canvas.style.width = "100%";
				canvas.style.height = "100%";
			}
			return;
		}

		lastDrawWidth = drawWidth;
		lastDrawHeight = drawHeight;
		staticSurface = createSurface(drawWidth, drawHeight);
		makeWorld(drawWidth, drawHeight);
		frameId = 0;
		game.scale.resize(drawWidth, drawHeight);

		if (canvas) {
			canvas.style.width = "100%";
			canvas.style.height = "100%";
			canvas.style.display = "block";
			canvas.style.cursor = "crosshair";
			canvas.style.touchAction = "none";
			canvas.style.imageRendering = "pixelated";
		}

		if (renderer) {
			renderer.gameContext.imageSmoothingEnabled = false;
			renderer.gameContext.setTransform(1, 0, 0, 1, 0, 0);
		}
	};

	const resetWorld = () => {
		if (!host) return;
		const size = measureHostMetrics(host, { maxDpr: 1 });
		clearStatic();
		if (hasSpawned) {
			hasSpawned = false;
			onSpawnChange(false);
		}
		resizeCanvas(size.cssWidth, size.cssHeight, true);
	};

	const applyPalette = (base: number) => {
		const cfg = settingsRef.current;
		const origin = wrap360(base);

		if (cfg.palette === "mono" || cfg.palette === "off") return origin;

		const jitter = () => Math.random() * 12 - 6;

		if (cfg.palette === "analogous") {
			const offsets = [-30, -15, 0, 15, 30];
			return wrap360(
				origin + offsets[Math.floor(Math.random() * offsets.length)] + jitter(),
			);
		}

		if (cfg.palette === "complementary") {
			const offset = Math.random() < 0.55 ? 180 : Math.random() < 0.5 ? -20 : 20;
			return wrap360(origin + offset + jitter());
		}

		if (cfg.palette === "triad") {
			const offsets = [0, 120, 240];
			const pick = offsets[Math.floor(Math.random() * offsets.length)];
			return wrap360(origin + pick + (Math.random() < 0.5 ? jitter() : 0));
		}

		return origin;
	};

	const svFor = (c: number, r: number) => {
		const cfg = settingsRef.current;

		if (cfg.palette !== "mono") {
			return {
				s255: cfg.hueMode === "single" ? Math.round(cfg.singleS * 255) : 255,
				v255: cfg.hueMode === "single" ? Math.round(cfg.singleV * 255) : 255,
			};
		}

		const freq = 1 / Math.max(0.0001, cfg.noiseScale);
		const n = noiseValue(c / freq, r / freq, frameId * 0.01);
		return {
			s255: Math.round(160 + n * 95),
			v255: Math.round(160 + (1 - n) * 95),
		};
	};

	const noiseHueDelta = (c: number, r: number) => {
		const cfg = settingsRef.current;
		const freq = 1 / Math.max(0.0001, cfg.noiseScale);
		const n = fastNoise(
			Math.floor(c / freq),
			Math.floor(r / freq),
			Math.floor(frameId * 0.6),
		);
		return n * 90;
	};

	const drawStaticCell = (c: number, r: number, hue: number, vMul = 1) => {
		const cfg = settingsRef.current;
		const { s255, v255 } = svFor(c, r);
		staticSurface.context.fillStyle = colorFor(
			hue,
			s255,
			Math.max(0, Math.min(255, Math.round(v255 * vMul))),
		);
		staticSurface.context.fillRect(c * cfg.cell, r * cfg.cell, cfg.cell, cfg.cell);
	};

	const addParticle = (c: number, r: number, hue: number, vMul = 1) => {
		if (!inBounds(c, r)) return;
		const id = idx(c, r);
		if (grid[id] !== -1) return;

		const particle: Particle = {
			col: c,
			row: r,
			v: 1,
			hue,
			stuck: 0,
			vMul,
		};

		const particleId = particles.push(particle) - 1;
		grid[id] = particleId;
		active.push(particleId);
	};

	const drawShadowCell = (c: number, r: number, hue: number) => {
		const cfg = settingsRef.current;
		if (!cfg.shadow) return;

		const layers = Math.max(1, cfg.shadowLayers);
		for (let i = 1; i <= layers; i += 1) {
			const offset = i * Math.max(0, cfg.shadowDist);
			const shadowRow = r + offset;
			if (!inBounds(c, shadowRow)) continue;
			if (((c + shadowRow) & 1) !== 0) continue;

			const t = i / (layers + 1);
			const vMul = Math.max(0.18, 0.38 - 0.06 * (i - 1)) * (0.9 + 0.05 * t);
			const id = idx(c, shadowRow);
			if (grid[id] !== -1) continue;

			if (cfg.solid) {
				grid[id] = -2;
				drawStaticCell(c, shadowRow, hue, vMul);
			} else {
				addParticle(c, shadowRow, hue, vMul);
			}
		}
	};

	const hasSolidBelow = (particle: Particle) => {
		const nextRow = particle.row + 1;
		if (nextRow >= rows) return true;
		return grid[idx(particle.col, nextRow)] !== -1;
	};

	const tryMoveTo = (particleId: number, nextCol: number, nextRow: number) => {
		const particle = particles[particleId];
		if (!Number.isInteger(nextCol) || !Number.isInteger(nextRow)) return false;
		if (!inBounds(nextCol, nextRow)) return false;

		const nextId = idx(nextCol, nextRow);
		if (grid[nextId] !== -1) return false;

		grid[idx(particle.col, particle.row)] = -1;
		grid[nextId] = particleId;
		particle.col = nextCol;
		particle.row = nextRow;
		return true;
	};

	const compactParticles = () => {
		const map = new Int32Array(particles.length);
		map.fill(-1);

		let newCount = 0;
		for (let i = 0; i < grid.length; i += 1) {
			const old = grid[i];
			if (old >= 0 && map[old] === -1) {
				map[old] = newCount;
				newCount += 1;
			}
		}

		if (newCount === particles.length) return;

		const nextParticles = Array.from<Particle>({ length: newCount });
		for (let i = 0; i < grid.length; i += 1) {
			const old = grid[i];
			if (old >= 0) {
				grid[i] = map[old];
			}
		}

		for (let i = 0; i < particles.length; i += 1) {
			const mapped = map[i];
			if (mapped !== -1) nextParticles[mapped] = particles[i];
		}

		const nextActiveIds: number[] = [];
		for (let i = 0; i < active.length; i += 1) {
			const mapped = active[i] < map.length ? map[active[i]] : -1;
			if (mapped !== -1) nextActiveIds.push(mapped);
		}

		particles = nextParticles;
		active = nextActiveIds;
		nextActive.length = 0;
	};

	const eraseCell = (c: number, r: number) => {
		if (!inBounds(c, r)) return;
		const id = idx(c, r);
		if (grid[id] >= 0) particles[grid[id]].col = -1;
		grid[id] = -1;

		const { cell } = settingsRef.current;
		staticSurface.context.clearRect(c * cell, r * cell, cell, cell);
	};

	const pointerPosition = () => {
		if (!canvas) return null;
		const rect = canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return null;

		const localX = (pointerClientX - rect.left) * (canvas.width / rect.width);
		const localY = (pointerClientY - rect.top) * (canvas.height / rect.height);

		if (localX < 0 || localX >= canvas.width || localY < 0 || localY >= canvas.height) {
			return null;
		}

		return { x: localX, y: localY };
	};

	const spawnAtPointer = () => {
		if (!pointerDown || !pointerInside) return;

		const pointer = pointerPosition();
		if (!pointer) return;

		const cfg = settingsRef.current;
		const midCol = Math.floor(pointer.x / cfg.cell);
		const midRow = Math.floor(pointer.y / cfg.cell);
		const brushExtent = Math.floor(cfg.brushDiam / 2);
		const r2 = brushExtent * brushExtent;

		const mask = (dx: number, dy: number) => {
			switch (cfg.cohesion) {
				case "checker":
					return ((dx & 1) ^ (dy & 1)) === 0;
				case "rings":
					return Math.floor(Math.hypot(dx, dy)) % 2 === 0;
				case "cross":
					return dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy);
				default:
					return true;
			}
		};

		if (cfg.hueMode === "cycle") {
			hueValue = (hueValue + 0.9) % 360;
		} else if (cfg.hueMode === "randomLerp") {
			cfg.randT += 0.08;
			if (cfg.randT >= 1) {
				cfg.randCurrentHue = cfg.randTargetHue;
				cfg.randTargetHue = Math.random() * 360;
				cfg.randT = 0;
			}
		}

		const hueFor = (c: number, r: number) => {
			let baseHue: number;

			switch (cfg.hueMode) {
				case "single":
					baseHue = cfg.singleHue;
					break;
				case "random":
					baseHue = Math.random() * 360;
					break;
				case "randomLerp": {
					const t = cfg.randT < 0 ? 0 : cfg.randT > 1 ? 1 : cfg.randT;
					const lerped = lerpHue(cfg.randCurrentHue, cfg.randTargetHue, t);
					baseHue = wrap360(lerped + (Math.random() * 70 - 35));
					break;
				}
				case "cycle":
				default:
					baseHue = hueValue;
					break;
			}

			let nextHue = applyPalette(baseHue);
			if (cfg.noiseMode === "hue") {
				nextHue = wrap360(nextHue + noiseHueDelta(c, r));
			}
			return nextHue;
		};

		const applyBrushCell = (c: number, r: number) => {
			if (!inBounds(c, r)) return;
			if (!(Math.random() < BRUSH_DENSITY)) return;

			if (cfg.eraser) {
				eraseCell(c, r);
				return;
			}

			if (grid[idx(c, r)] !== -1) return;

			const hue = hueFor(c, r);
			drawShadowCell(c, r, hue);

			if (cfg.solid) {
				grid[idx(c, r)] = -2;
				drawStaticCell(c, r, hue, 1);
			} else {
				addParticle(c, r, hue, 1);
			}
		};

		if (cfg.brush === "spray") {
			for (let i = 0; i < 96; i += 1) {
				const dx = Math.floor(Math.random() * (brushExtent * 2 + 1)) - brushExtent;
				const dy = Math.floor(Math.random() * (brushExtent * 2 + 1)) - brushExtent;
				if (!mask(dx, dy)) continue;
				if (dx * dx + dy * dy > r2) continue;
				applyBrushCell(midCol + dx, midRow + dy);
			}
			return;
		}

		for (let dy = -brushExtent; dy <= brushExtent; dy += 1) {
			for (let dx = -brushExtent; dx <= brushExtent; dx += 1) {
				if (!mask(dx, dy)) continue;
				if (cfg.brush === "circle" && dx * dx + dy * dy > r2) continue;
				applyBrushCell(midCol + dx, midRow + dy);
			}
		}
	};

	const update = () => {
		const z1 = frameId * 3 + NOISE_Z2;
		const z2 = frameId * 2 + NOISE_Z2;
		const nm = settingsRef.current.noiseMode;
		const gravityMul = nm === "liquid" ? 0.7 : nm === "granular" ? 1.1 : 1;
		const sleepThresh =
			nm === "liquid"
				? Math.round(SLEEP_CHECK * 1.8)
				: nm === "granular"
					? Math.max(3, Math.round(SLEEP_CHECK * 0.75))
					: SLEEP_CHECK;

		nextActive.length = 0;
		const leftFirst = (frameId & 1) === 0;
		const len = active.length;
		if (len === 0) return;

		const start = (frameId * 9973) % len;
		for (let t = 0; t < len; t += 1) {
			const k = (start + t) % len;
			const particleId = active[k];
			const particle = particles[particleId];
			if (!particle) continue;

			const cellId = idx(particle.col, particle.row);
			if (cellId < 0 || cellId >= grid.length || grid[cellId] !== particleId) continue;

			particle.v = Math.min(VEL_MAX, particle.v + GRAVITY * gravityMul);
			let moved = false;

			const driftNoise =
				nm === "hue" || nm === "liquid" ? fastNoise(particle.col, particle.row, z1) : 0;
			const driftDir = Math.abs(driftNoise) > 0.02 ? (driftNoise >= 0 ? 1 : -1) : 0;
			const granularJitter =
				nm === "granular" && Math.random() < 0.25
					? Math.random() < 0.5
						? -1
						: 1
					: 0;

			const steps = Math.max(1, Math.floor(particle.v));
			for (let s = 0; s < steps; s += 1) {
				if (tryMoveTo(particleId, particle.col, particle.row + 1)) {
					moved = true;
					continue;
				}

				const tryDiag = (dc: number) =>
					tryMoveTo(particleId, particle.col + dc, particle.row + 1);

				if (leftFirst) {
					if (tryDiag(-1) || tryDiag(1)) {
						moved = true;
						continue;
					}
				} else if (tryDiag(1) || tryDiag(-1)) {
					moved = true;
					continue;
				}

				if (driftDir !== 0 && tryMoveTo(particleId, particle.col + driftDir, particle.row)) {
					moved = true;
					continue;
				}

				if (
					granularJitter !== 0 &&
					tryMoveTo(particleId, particle.col + granularJitter, particle.row)
				) {
					moved = true;
					continue;
				}

				break;
			}

			if (!moved && nm === "liquid") {
				const flow = fastNoise(particle.col, particle.row, z2);
				const dir = flow >= 0 ? 1 : -1;
				if (tryMoveTo(particleId, particle.col + dir, particle.row)) {
					moved = true;
				}
			}

			if (moved) {
				particle.stuck = 0;
				nextActive.push(particleId);
				continue;
			}

			if (hasSolidBelow(particle)) {
				particle.stuck += 1;
				if (particle.v > VEL_MAX * 0.9 && particle.stuck >= sleepThresh) {
					const staticId = idx(particle.col, particle.row);
					grid[staticId] = -2;
					drawStaticCell(particle.col, particle.row, particle.hue, particle.vMul);
					continue;
				}
			} else {
				particle.stuck = Math.max(0, particle.stuck - 1);
			}

			nextActive.push(particleId);
		}

		const current = active;
		active = nextActive;
		nextActive = current;
	};

	const drawActive = (context: CanvasRenderingContext2D) => {
		const { cell } = settingsRef.current;
		for (let i = 0; i < active.length; i += 1) {
			const particle = particles[active[i]];
			if (!particle) continue;

			const { s255, v255 } = svFor(particle.col, particle.row);
			context.fillStyle = colorFor(
				particle.hue,
				s255,
				Math.max(0, Math.min(255, Math.round(v255 * particle.vMul))),
			);
			context.fillRect(particle.col * cell, particle.row * cell, cell, cell);
		}
	};

	const drawFrame = () => {
		if (!renderer || !canvas) return;

		frameId += 1;
		spawnAtPointer();
		update();
		if ((frameId & 511) === 0) compactParticles();

		const context = renderer.gameContext;
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.imageSmoothingEnabled = false;
		context.globalCompositeOperation = "source-over";
		context.clearRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = CANVAS_BG;
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(staticSurface.canvas, 0, 0, canvas.width, canvas.height);
		drawActive(context);
	};

	const handlePointerMove = (event: PointerEvent) => {
		pointerClientX = event.clientX;
		pointerClientY = event.clientY;
		pointerInside = true;
	};

	const handlePointerDown = (event: PointerEvent) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		pointerClientX = event.clientX;
		pointerClientY = event.clientY;
		pointerInside = true;
		pointerDown = true;
		if (!hasSpawned) {
			hasSpawned = true;
			onSpawnChange(true);
		}
	};

	const handlePointerLeave = () => {
		pointerInside = false;
	};

	const handlePointerUp = () => {
		pointerDown = false;
	};

	class FallingSandScene extends PhaserLib.Scene {
		constructor() {
			super("falling-sand-phaser");
		}

		create() {
			renderer = this.sys.game.renderer as PhaserCanvasRenderer;
			canvas = this.game.canvas;
			canvas.style.display = "block";
			canvas.style.width = "100%";
			canvas.style.height = "100%";
			canvas.style.cursor = "crosshair";
			canvas.style.touchAction = "none";
			canvas.style.imageRendering = "pixelated";
			renderer.gameContext.imageSmoothingEnabled = false;
			canvas.addEventListener("pointermove", handlePointerMove);
			canvas.addEventListener("pointerdown", handlePointerDown);
			canvas.addEventListener("pointerleave", handlePointerLeave);
			window.addEventListener("pointerup", handlePointerUp);
			window.addEventListener("pointercancel", handlePointerUp);
			this.game.events.on(PhaserLib.Core.Events.POST_RENDER, drawFrame);
			resetWorldRef.current = resetWorld;
			resizeHandle?.sync(true);
		}
	}

	host.innerHTML = "";
	const initialSize = measureHostMetrics(host, { maxDpr: 1 });

	game = new PhaserLib.Game({
		type: PhaserLib.CANVAS,
		parent: host,
		width: initialSize.cssWidth,
		height: initialSize.cssHeight,
		scene: new FallingSandScene() as PhaserScene,
		banner: false,
		disableContextMenu: true,
		audio: { noAudio: true },
		clearBeforeRender: false,
		transparent: false,
		antialias: false,
		pixelArt: true,
		backgroundColor: CANVAS_BG,
	});

	resizeHandle = bindPhaserResize(host, game, PhaserLib, {
		maxDpr: 1,
		onResize: (metrics) => {
			resizeCanvas(metrics.cssWidth, metrics.cssHeight);
		},
	});

	return () => {
		resizeHandle?.destroy();
		resizeHandle = null;
		resetWorldRef.current = undefined;

		if (canvas) {
			canvas.removeEventListener("pointermove", handlePointerMove);
			canvas.removeEventListener("pointerdown", handlePointerDown);
			canvas.removeEventListener("pointerleave", handlePointerLeave);
		}

		window.removeEventListener("pointerup", handlePointerUp);
		window.removeEventListener("pointercancel", handlePointerUp);

		if (game) {
			game.events.off(PhaserLib.Core.Events.POST_RENDER, drawFrame);
			game.destroy(true);
			game = null;
		}

		renderer = null;
		canvas = null;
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
			if (
				(event.code === "Space" || event.code === "Enter") &&
				target?.closest("button, a")
			) {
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
		let cleanup: (() => void) | null = null;
		const controller = new AbortController();

		void (async () => {
			if (!hostRef.current) return;

			try {
				const PhaserLib = await loadPhaserModule({
					gameId: "fallingSand",
					signal: controller.signal,
				});
				if (controller.signal.aborted || !hostRef.current) return;

				cleanup = mountFallingSand(hostRef.current, PhaserLib, {
					settingsRef,
					resetWorldRef,
					onSpawnChange: handleSpawnChange,
				});
			} catch (error) {
				if (!controller.signal.aborted) {
					console.error("Falling Sand failed to initialize", error);
				}
			}
		})();

		return () => {
			controller.abort();
			cleanup?.();
		};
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
							<span className="font-mono text-[11px] tabular-nums">
								{activeEffectsCount}
							</span>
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
						<label
							htmlFor="sand-size-desktop"
							className="text-xs font-medium text-zinc-400"
						>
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
								<span className="max-w-[96px] truncate text-xs text-zinc-300">
									{colorName}
								</span>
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

						<button
							type="button"
							onClick={() => resetWorldRef.current?.()}
							className={desktopBtn}
						>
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
								<label
									htmlFor="sand-pixel-desktop"
									className="text-xs font-medium text-zinc-400"
								>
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
								<label
									htmlFor="sand-palette-desktop"
									className="text-xs font-medium text-zinc-400"
								>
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
									onChange={(event) =>
										setCohesion(event.target.value as Cohesion)
									}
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
								<label
									htmlFor="sand-noise-desktop"
									className="text-xs font-medium text-zinc-400"
								>
									Noise
								</label>
								<select
									id="sand-noise-desktop"
									value={noiseMode}
									onChange={(event) =>
										setNoiseMode(event.target.value as NoiseMode)
									}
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
									<label
										htmlFor="sand-noise-scale-desktop"
										className="text-xs text-zinc-400"
									>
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
										onChange={(event) =>
											setNoiseScale(parseFloat(event.target.value))
										}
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
									<label
										htmlFor="sand-shadow-layers-desktop"
										className="text-xs text-zinc-400"
									>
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
										onChange={(event) =>
											setShadowLayers(parseInt(event.target.value, 10))
										}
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
									<label
										htmlFor="sand-shadow-dist-desktop"
										className="text-xs text-zinc-400"
									>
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
										onChange={(event) =>
											setShadowDist(parseInt(event.target.value, 10))
										}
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
							<span className="text-xs font-semibold text-wheat">
								Tools &amp; Effects
							</span>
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
									<label
										htmlFor="sand-size-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Size
									</label>
									<input
										id="sand-size-mobile"
										type="range"
										min={3}
										max={25}
										step={2}
										value={brushDiam}
										onChange={(event) =>
											setBrushDiam(parseInt(event.target.value, 10))
										}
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
											<span className="truncate font-mono text-xs text-wheat">
												{colorName}
											</span>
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
									<label
										htmlFor="sand-pixel-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Pixel size
									</label>
									<select
										id="sand-pixel-mobile"
										value={cell}
										onChange={(event) =>
											setCell(parseInt(event.target.value, 10))
										}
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
										onChange={(event) =>
											setPalette(event.target.value as Palette)
										}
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
										onChange={(event) =>
											setCohesion(event.target.value as Cohesion)
										}
										className={mobileSelect}
									>
										<option value="none">None</option>
										<option value="checker">Checker</option>
										<option value="rings">Rings</option>
										<option value="cross">Cross</option>
									</select>
								</div>

								<div className="flex flex-col gap-1.5">
									<label
										htmlFor="sand-noise-mobile"
										className="text-xs font-medium text-zinc-400"
									>
										Noise
									</label>
									<select
										id="sand-noise-mobile"
										value={noiseMode}
										onChange={(event) =>
											setNoiseMode(event.target.value as NoiseMode)
										}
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
										onChange={(event) =>
											setNoiseScale(parseFloat(event.target.value))
										}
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
											<label
												htmlFor="sand-shadow-layers-mobile"
												className="text-xs text-zinc-400"
											>
												Layers
											</label>
											<input
												id="sand-shadow-layers-mobile"
												type="range"
												min={1}
												max={6}
												step={1}
												value={shadowLayers}
												onChange={(event) =>
													setShadowLayers(parseInt(event.target.value, 10))
												}
												className={`h-11 min-w-0 flex-1 cursor-pointer accent-[#674FF8] ${focusRing}`}
											/>
											<span className="w-3 text-right font-mono text-xs tabular-nums text-wheat">
												{shadowLayers}
											</span>
										</div>

										<div className="flex items-center gap-2 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5">
											<label
												htmlFor="sand-shadow-dist-mobile"
												className="text-xs text-zinc-400"
											>
												Offset
											</label>
											<input
												id="sand-shadow-dist-mobile"
												type="range"
												min={0}
												max={6}
												step={1}
												value={shadowDist}
												onChange={(event) =>
													setShadowDist(parseInt(event.target.value, 10))
												}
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
							<span className="hidden @[960px]:inline">
								Click and drag to pour sand
							</span>
							<span className="@[960px]:hidden">
								Touch and drag to pour sand
							</span>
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
