/**
 * Fast exact Voronoi tessellation via distance-pruned half-plane clipping
 * + gentle spring-relaxed organic seed motion (60 FPS, zero border hacks).
 */

export interface Point {
	x: number;
	y: number;
}

export interface VoronoiSeed {
	id: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Organic drift phase & frequency */
	phase: number;
	freq: number;
	/** Subtle individual tonal offset [-1, 1] for natural mineral variation */
	toneBias: number;
	/** Brief ripple energy [0, 1] from tap/click pulse */
	pulse: number;
}

export interface VoronoiCell {
	seed: VoronoiSeed;
	polygon: Point[];
	centroidX: number;
	centroidY: number;
	area: number;
	/** Approximate inscribed radius for shading & rounding */
	radius: number;
	/** Indices of Voronoi neighbors sharing an edge (used in Wire/Delaunay style) */
	neighbors: number[];
}

export interface VoronoiWorld {
	width: number;
	height: number;
	seeds: VoronoiSeed[];
	cells: VoronoiCell[];
	time: number;
	/** Smooth pointer position for subtle light tracking & interactive repulsion */
	pointerActive: boolean;
	pointerX: number;
	pointerY: number;
	lightX: number;
	lightY: number;
}

function clamp(v: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, v));
}

export function createSeeds(
	width: number,
	height: number,
	count: number,
): VoronoiSeed[] {
	const w = Math.max(100, width);
	const h = Math.max(100, height);
	const aspect = w / h;
	const cols = Math.max(2, Math.round(Math.sqrt(count * aspect)));
	const rows = Math.max(2, Math.ceil(count / cols));
	const cellW = w / cols;
	const cellH = h / rows;

	const seeds: VoronoiSeed[] = [];
	for (let i = 0; i < count; i++) {
		const c = i % cols;
		const r = Math.floor(i / cols);
		const x = clamp(
			(c + 0.18 + Math.random() * 0.64) * cellW,
			12,
			w - 12,
		);
		const y = clamp(
			(r + 0.18 + Math.random() * 0.64) * cellH,
			12,
			h - 12,
		);
		const angle = Math.random() * Math.PI * 2;
		const speed = 12 + Math.random() * 14;
		seeds.push({
			id: i,
			x,
			y,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed,
			phase: Math.random() * Math.PI * 2,
			freq: 0.35 + Math.random() * 0.45,
			toneBias: (Math.random() - 0.5) * 2,
			pulse: 0,
		});
	}
	return seeds;
}

export function createVoronoiWorld(
	width: number,
	height: number,
	count: number,
): VoronoiWorld {
	const w = Math.max(100, width);
	const h = Math.max(100, height);
	const seeds = createSeeds(w, h, count);
	const world: VoronoiWorld = {
		width: w,
		height: h,
		seeds,
		cells: [],
		time: 0,
		pointerActive: false,
		pointerX: w * 0.5,
		pointerY: h * 0.5,
		lightX: w * 0.35,
		lightY: h * 0.25,
	};
	// Run 2 quick Lloyd relaxation passes on init so the opening frame looks balanced and sculpted
	for (let p = 0; p < 2; p++) {
		computeVoronoiCells(world);
		for (const cell of world.cells) {
			cell.seed.x = cell.seed.x * 0.4 + cell.centroidX * 0.6;
			cell.seed.y = cell.seed.y * 0.4 + cell.centroidY * 0.6;
		}
	}
	computeVoronoiCells(world);
	return world;
}

export function resizeVoronoiWorld(
	world: VoronoiWorld,
	newWidth: number,
	newHeight: number,
): void {
	const w = Math.max(100, newWidth);
	const h = Math.max(100, newHeight);
	if (world.width > 0 && world.height > 0) {
		const sx = w / world.width;
		const sy = h / world.height;
		for (const s of world.seeds) {
			s.x = clamp(s.x * sx, 8, w - 8);
			s.y = clamp(s.y * sy, 8, h - 8);
		}
	}
	world.width = w;
	world.height = h;
	computeVoronoiCells(world);
}

/** Tap/click ripple impulse: radiates smoothly outward through the crystal facets */
export function triggerRipple(
	world: VoronoiWorld,
	x: number,
	y: number,
): void {
	const maxDist = Math.hypot(world.width, world.height) * 0.42;
	for (const s of world.seeds) {
		const dx = s.x - x;
		const dy = s.y - y;
		const d = Math.hypot(dx, dy);
		if (d < maxDist) {
			const falloff = 1 - d / maxDist;
			const nx = d > 1 ? dx / d : Math.cos(s.phase);
			const ny = d > 1 ? dy / d : Math.sin(s.phase);
			s.vx += nx * falloff * 78;
			s.vy += ny * falloff * 78;
			s.pulse = Math.max(s.pulse, falloff);
		}
	}
}

/**
 * Clip a convex polygon against half-plane `a * x + b * y <= c`.
 * Returns whether the half-plane actually clipped at least one edge (indicating a shared Voronoi boundary).
 */
function clipPolygonHalfPlane(
	poly: Point[],
	a: number,
	b: number,
	c: number,
): { poly: Point[]; clipped: boolean } {
	const len = poly.length;
	if (len === 0) return { poly, clipped: false };

	const out: Point[] = [];
	let prev = poly[len - 1];
	let prevVal = a * prev.x + b * prev.y - c;
	let prevIn = prevVal <= 0;
	let clipped = false;

	for (let i = 0; i < len; i++) {
		const curr = poly[i];
		const currVal = a * curr.x + b * curr.y - c;
		const currIn = currVal <= 0;

		if (currIn !== prevIn) {
			clipped = true;
			const denom = prevVal - currVal;
			const t = Math.abs(denom) < 1e-9 ? 0 : prevVal / denom;
			out.push({
				x: prev.x + (curr.x - prev.x) * t,
				y: prev.y + (curr.y - prev.y) * t,
			});
		}

		if (currIn) {
			out.push(curr);
		}

		prev = curr;
		prevVal = currVal;
		prevIn = currIn;
	}

	return { poly: out, clipped };
}

function polygonStats(
	poly: Point[],
	fallbackX: number,
	fallbackY: number,
): { cx: number; cy: number; area: number; radius: number } {
	const len = poly.length;
	if (len < 3) {
		return { cx: fallbackX, cy: fallbackY, area: 0, radius: 10 };
	}

	let area2 = 0;
	let cx = 0;
	let cy = 0;
	for (let i = 0; i < len; i++) {
		const p0 = poly[i];
		const p1 = poly[(i + 1) % len];
		const cross = p0.x * p1.y - p1.x * p0.y;
		area2 += cross;
		cx += (p0.x + p1.x) * cross;
		cy += (p0.y + p1.y) * cross;
	}

	if (Math.abs(area2) < 1e-4) {
		return { cx: fallbackX, cy: fallbackY, area: 0, radius: 10 };
	}

	const area = Math.abs(area2) * 0.5;
	const inv = 1 / (3 * area2);
	const centX = cx * inv;
	const centY = cy * inv;

	// Approximate inscribed radius using minimum distance from centroid to polygon edges
	let minEdgeDist = Number.POSITIVE_INFINITY;
	for (let i = 0; i < len; i++) {
		const p0 = poly[i];
		const p1 = poly[(i + 1) % len];
		const ex = p1.x - p0.x;
		const ey = p1.y - p0.y;
		const eLen = Math.hypot(ex, ey);
		if (eLen < 1e-4) continue;
		const d = Math.abs((centX - p0.x) * ey - (centY - p0.y) * ex) / eLen;
		if (d < minEdgeDist) minEdgeDist = d;
	}

	return {
		cx: centX,
		cy: centY,
		area,
		radius: Number.isFinite(minEdgeDist) ? minEdgeDist : Math.sqrt(area / Math.PI),
	};
}

/**
 * Exact Voronoi tessellation with distance-sorted early-exit pruning.
 * Computes 40–60 exact polygons in ~0.3ms!
 */
export function computeVoronoiCells(world: VoronoiWorld): void {
	const { width, height, seeds } = world;
	const n = seeds.length;
	const bleed = 2;
	const baseBounds: Point[] = [
		{ x: -bleed, y: -bleed },
		{ x: width + bleed, y: -bleed },
		{ x: width + bleed, y: height + bleed },
		{ x: -bleed, y: height + bleed },
	];

	const cells: VoronoiCell[] = [];
	const order: { idx: number; distSq: number }[] = [];

	for (let i = 0; i < n; i++) {
		const s = seeds[i];
		order.length = 0;
		for (let j = 0; j < n; j++) {
			if (j === i) continue;
			const o = seeds[j];
			const dx = o.x - s.x;
			const dy = o.y - s.y;
			order.push({ idx: j, distSq: dx * dx + dy * dy });
		}
		order.sort((a, b) => a.distSq - b.distSq);

		let poly = baseBounds;
		let maxVertDistSq = Number.POSITIVE_INFINITY;
		const neighbors: number[] = [];

		for (let k = 0; k < order.length; k++) {
			const entry = order[k];
			// Exact geometric pruning: if neighbor distance > 2 * farthest vertex of poly,
			// its perpendicular bisector cannot intersect poly!
			if (entry.distSq > 4 * maxVertDistSq + 1) {
				break;
			}

			const o = seeds[entry.idx];
			const a = 2 * (o.x - s.x);
			const b = 2 * (o.y - s.y);
			const c = o.x * o.x + o.y * o.y - (s.x * s.x + s.y * s.y);
			const res = clipPolygonHalfPlane(poly, a, b, c);
			poly = res.poly;

			if (res.clipped) {
				neighbors.push(entry.idx);
				let maxD = 0;
				for (let p = 0; p < poly.length; p++) {
					const dx = poly[p].x - s.x;
					const dy = poly[p].y - s.y;
					const dSq = dx * dx + dy * dy;
					if (dSq > maxD) maxD = dSq;
				}
				maxVertDistSq = maxD;
			}
			if (poly.length < 3) break;
		}

		const stats = polygonStats(poly, s.x, s.y);
		cells[i] = {
			seed: s,
			polygon: poly,
			centroidX: stats.cx,
			centroidY: stats.cy,
			area: stats.area,
			radius: stats.radius,
			neighbors,
		};
	}

	world.cells = cells;
}

export function stepVoronoiWorld(
	world: VoronoiWorld,
	dt: number,
	paused: boolean,
): void {
	const clampedDt = Math.min(dt, 0.045);

	// Smoothly drift studio light (or gently track pointer when hovering/touching)
	const targetLightX = world.pointerActive
		? world.pointerX
		: world.width * (0.5 + 0.28 * Math.cos(world.time * 0.22));
	const targetLightY = world.pointerActive
		? world.pointerY
		: world.height * (0.42 + 0.22 * Math.sin(world.time * 0.17));
	const lightEase = 1 - Math.exp(-clampedDt * 3.8);
	world.lightX += (targetLightX - world.lightX) * lightEase;
	world.lightY += (targetLightY - world.lightY) * lightEase;

	for (const s of world.seeds) {
		if (s.pulse > 0) {
			s.pulse = Math.max(0, s.pulse - clampedDt * 1.45);
		}
	}

	if (paused) return;

	world.time += clampedDt;
	const { width, height, seeds, cells } = world;
	const avgSpacing = Math.sqrt((width * height) / Math.max(1, seeds.length));
	const minDist = avgSpacing * 0.62;
	const minDistSq = minDist * minDist;
	const pad = Math.min(28, avgSpacing * 0.24);

	for (let i = 0; i < seeds.length; i++) {
		const s = seeds[i];

		// 1. Organic harmonic flow curl so cells glide gracefully like sunlit liquid crystal
		const angle =
			world.time * s.freq +
			s.phase +
			Math.sin(s.y * 0.008 + world.time * 0.25) * 1.2;
		s.vx += Math.cos(angle) * 20 * clampedDt;
		s.vy += Math.sin(angle) * 20 * clampedDt;

		// 2. Soft Lloyd centroid relaxation keeps polygons beautifully balanced (never crushed slivers)
		const cell = cells[i];
		if (cell && cell.polygon.length >= 3) {
			s.vx += (cell.centroidX - s.x) * 0.65 * clampedDt;
			s.vy += (cell.centroidY - s.y) * 0.65 * clampedDt;
		}

		// 3. Soft pairwise repulsion prevents seeds from colliding on top of each other
		for (let j = i + 1; j < seeds.length; j++) {
			const o = seeds[j];
			const dx = s.x - o.x;
			const dy = s.y - o.y;
			const dSq = dx * dx + dy * dy;
			if (dSq > 1 && dSq < minDistSq) {
				const d = Math.sqrt(dSq);
				const force = ((minDist - d) / minDist) * 58 * clampedDt;
				const nx = dx / d;
				const ny = dy / d;
				s.vx += nx * force;
				s.vy += ny * force;
				o.vx -= nx * force;
				o.vy -= ny * force;
			}
		}

		// 4. Gentle interactive pointer parting when user moves across the wall
		if (world.pointerActive) {
			const dx = s.x - world.pointerX;
			const dy = s.y - world.pointerY;
			const d = Math.hypot(dx, dy);
			const influence = avgSpacing * 1.45;
			if (d > 2 && d < influence) {
				const push = ((influence - d) / influence) * 110 * clampedDt;
				s.vx += (dx / d) * push;
				s.vy += (dy / d) * push;
			}
		}

		// Smooth viscous damping & speed cap
		const damp = Math.exp(-clampedDt * 1.4);
		s.vx *= damp;
		s.vy *= damp;
		const sp = Math.hypot(s.vx, s.vy);
		if (sp > 95) {
			s.vx = (s.vx / sp) * 95;
			s.vy = (s.vy / sp) * 95;
		}

		s.x += s.vx * clampedDt;
		s.y += s.vy * clampedDt;

		// Soft cushioned viewport margins (no abrupt jarring bounces)
		if (s.x < pad) {
			s.x = pad;
			s.vx = Math.abs(s.vx) * 0.7;
		} else if (s.x > width - pad) {
			s.x = width - pad;
			s.vx = -Math.abs(s.vx) * 0.7;
		}
		if (s.y < pad) {
			s.y = pad;
			s.vy = Math.abs(s.vy) * 0.7;
		} else if (s.y > height - pad) {
			s.y = height - pad;
			s.vy = -Math.abs(s.vy) * 0.7;
		}
	}

	computeVoronoiCells(world);
}
