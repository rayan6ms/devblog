import {
	lerpRGB,
	type RGB,
	rgb,
	rgba,
	samplePaletteGradient,
	type VoronoiPalette,
	type VoronoiStyle,
} from "./palettes";
import type { Point, VoronoiCell, VoronoiWorld } from "./voronoi";

function tracePolygon(ctx: CanvasRenderingContext2D, poly: Point[]): void {
	if (poly.length < 3) return;
	ctx.beginPath();
	ctx.moveTo(poly[0].x, poly[0].y);
	for (let i = 1; i < poly.length; i++) {
		ctx.lineTo(poly[i].x, poly[i].y);
	}
	ctx.closePath();
}

/**
 * Trace a pillowy organic rounded shape inscribed inside a convex Voronoi polygon
 * using midpoint quadratic Beziers scaled slightly inward toward the centroid.
 */
function traceRoundedCell(
	ctx: CanvasRenderingContext2D,
	poly: Point[],
	cx: number,
	cy: number,
	scale: number,
): void {
	const len = poly.length;
	if (len < 3) return;

	// Scale inward and apply one Chaikin subdivision pass so even sharp corners stay organic
	const scaled: Point[] = [];
	for (let i = 0; i < len; i++) {
		scaled.push({
			x: cx + (poly[i].x - cx) * scale,
			y: cy + (poly[i].y - cy) * scale,
		});
	}

	const pts: Point[] = [];
	for (let i = 0; i < len; i++) {
		const a = scaled[i];
		const b = scaled[(i + 1) % len];
		pts.push({ x: a.x * 0.78 + b.x * 0.22, y: a.y * 0.78 + b.y * 0.22 });
		pts.push({ x: a.x * 0.22 + b.x * 0.78, y: a.y * 0.22 + b.y * 0.78 });
	}

	const n = pts.length;
	const last = pts[n - 1];
	const first = pts[0];
	ctx.beginPath();
	ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
	for (let i = 0; i < n; i++) {
		const curr = pts[i];
		const next = pts[(i + 1) % n];
		ctx.quadraticCurveTo(
			curr.x,
			curr.y,
			(curr.x + next.x) * 0.5,
			(curr.y + next.y) * 0.5,
		);
	}
	ctx.closePath();
}

/**
 * Compute harmonious spatial base color for a Voronoi cell.
 * Uses a continuous diagonal field + subtle mineral variance + studio light proximity.
 */
function getCellBaseColor(
	cell: VoronoiCell,
	world: VoronoiWorld,
	palette: VoronoiPalette,
): { base: RGB; lightProximity: number } {
	const nx = cell.centroidX / Math.max(1, world.width);
	const ny = cell.centroidY / Math.max(1, world.height);

	// Smooth spatial sweep from dark corner to sunlit corner with subtle breathing drift
	const drift = 0.04 * Math.sin(world.time * 0.25 + nx * 2.2 - ny * 1.8);
	const fieldT =
		0.56 * nx + 0.44 * (1 - ny) + cell.seed.toneBias * 0.065 + drift;

	const distToLight = Math.hypot(
		cell.centroidX - world.lightX,
		cell.centroidY - world.lightY,
	);
	const maxDiag = Math.hypot(world.width, world.height) * 0.58;
	const lightProximity = Math.max(0, 1 - distToLight / Math.max(1, maxDiag));

	const spatial = samplePaletteGradient(palette, fieldT);
	// Lift gently near studio light or during a tap ripple
	const boost = lightProximity * lightProximity * 0.24 + cell.seed.pulse * 0.28;
	const base = lerpRGB(spatial, palette.highlight, Math.min(0.45, boost));
	return { base, lightProximity };
}

function renderGlassStyle(
	ctx: CanvasRenderingContext2D,
	world: VoronoiWorld,
	palette: VoronoiPalette,
): void {
	const { cells, lightX, lightY } = world;

	for (const cell of cells) {
		const poly = cell.polygon;
		if (poly.length < 3) continue;

		const { base, lightProximity } = getCellBaseColor(cell, world, palette);
		const lx = lightX - cell.centroidX;
		const ly = lightY - cell.centroidY;
		const lDist = Math.max(1, Math.hypot(lx, ly));
		const lnx = lx / lDist;
		const lny = ly / lDist;
		const span = Math.max(18, cell.radius * 1.45);

		// Directional faceted studio lighting across each glass pane
		const litTone = lerpRGB(base, palette.highlight, 0.16 + lightProximity * 0.18);
		const darkTone = lerpRGB(base, palette.grout, 0.28);
		const grad = ctx.createLinearGradient(
			cell.centroidX + lnx * span,
			cell.centroidY + lny * span,
			cell.centroidX - lnx * span,
			cell.centroidY - lny * span,
		);
		grad.addColorStop(0, rgb(litTone));
		grad.addColorStop(0.55, rgb(base));
		grad.addColorStop(1, rgb(darkTone));

		ctx.save();
		tracePolygon(ctx, poly);
		ctx.fillStyle = grad;
		ctx.fill();
		ctx.clip();

		// Crisp inner bevel highlights & shadows on individual polygon facets
		const len = poly.length;
		ctx.lineCap = "round";
		for (let i = 0; i < len; i++) {
			const p0 = poly[i];
			const p1 = poly[(i + 1) % len];
			const ex = p1.x - p0.x;
			const ey = p1.y - p0.y;
			const eLen = Math.hypot(ex, ey);
			if (eLen < 2) continue;

			// Edge normal pointing inward toward centroid
			let nx = -ey / eLen;
			let ny = ex / eLen;
			const midX = (p0.x + p1.x) * 0.5;
			const midY = (p0.y + p1.y) * 0.5;
			if (nx * (cell.centroidX - midX) + ny * (cell.centroidY - midY) < 0) {
				nx = -nx;
				ny = -ny;
			}
			// Outward normal dotted with light direction
			const facing = -(nx * lnx + ny * lny);
			if (facing > 0.15) {
				ctx.strokeStyle = rgba(
					palette.highlight,
					(0.14 + facing * 0.26 + lightProximity * 0.12),
				);
				ctx.lineWidth = 3.2;
				ctx.beginPath();
				ctx.moveTo(p0.x + nx * 1.4, p0.y + ny * 1.4);
				ctx.lineTo(p1.x + nx * 1.4, p1.y + ny * 1.4);
				ctx.stroke();
			} else if (facing < -0.15) {
				ctx.strokeStyle = rgba(palette.grout, 0.22 + -facing * 0.24);
				ctx.lineWidth = 3.6;
				ctx.beginPath();
				ctx.moveTo(p0.x + nx * 1.5, p0.y + ny * 1.5);
				ctx.lineTo(p1.x + nx * 1.5, p1.y + ny * 1.5);
				ctx.stroke();
			}
		}

		ctx.restore();
	}

	// Clean matte architectural leadwork / grout seams
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	ctx.strokeStyle = rgba(palette.grout, 0.88);
	ctx.lineWidth = 2.0;
	for (const cell of cells) {
		if (cell.polygon.length < 3) continue;
		tracePolygon(ctx, cell.polygon);
		ctx.stroke();
	}
}

function renderOrganicCellsStyle(
	ctx: CanvasRenderingContext2D,
	world: VoronoiWorld,
	palette: VoronoiPalette,
): void {
	const { cells, lightX, lightY } = world;

	for (const cell of cells) {
		const poly = cell.polygon;
		if (poly.length < 3) continue;

		const { base, lightProximity } = getCellBaseColor(cell, world, palette);
		const r = Math.max(12, cell.radius);

		const lx = lightX - cell.centroidX;
		const ly = lightY - cell.centroidY;
		const lDist = Math.max(1, Math.hypot(lx, ly));
		const sheenX = cell.centroidX + (lx / lDist) * r * 0.34;
		const sheenY = cell.centroidY + (ly / lDist) * r * 0.34;

		const lit = lerpRGB(base, palette.highlight, 0.26 + lightProximity * 0.22);
		const deep = lerpRGB(base, palette.grout, 0.34);

		const grad = ctx.createRadialGradient(
			sheenX,
			sheenY,
			r * 0.08,
			cell.centroidX,
			cell.centroidY,
			r * 1.35,
		);
		grad.addColorStop(0, rgb(lit));
		grad.addColorStop(0.58, rgb(base));
		grad.addColorStop(1, rgb(deep));

		// Smooth inscribed organic pillow cell
		const scale = 0.92 + cell.seed.pulse * 0.04;
		traceRoundedCell(ctx, poly, cell.centroidX, cell.centroidY, scale);
		ctx.fillStyle = grad;
		ctx.fill();

		// Delicate inner ceramic glaze rim
		ctx.strokeStyle = rgba(palette.highlight, 0.16 + lightProximity * 0.16);
		ctx.lineWidth = 1.1;
		ctx.stroke();

		// Subtle translucent nucleus dot at the site
		ctx.fillStyle = rgba(palette.highlight, 0.24 + cell.seed.pulse * 0.35);
		ctx.beginPath();
		ctx.arc(cell.seed.x, cell.seed.y, Math.max(1.6, r * 0.075), 0, Math.PI * 2);
		ctx.fill();
	}
}

function renderRidgesStyle(
	ctx: CanvasRenderingContext2D,
	world: VoronoiWorld,
	palette: VoronoiPalette,
): void {
	const { cells } = world;
	const terraces = [1.0, 0.78, 0.56, 0.34];

	for (const cell of cells) {
		const poly = cell.polygon;
		if (poly.length < 3) continue;

		const { base, lightProximity } = getCellBaseColor(cell, world, palette);

		for (let tIdx = 0; tIdx < terraces.length; tIdx++) {
			const sc = terraces[tIdx];
			const stepT = tIdx / (terraces.length - 1);
			// Outer valley dark -> elevated summit plateau sunlit
			const terraceColor =
				stepT < 0.4
					? lerpRGB(palette.grout, base, 0.35 + stepT * 1.3)
					: lerpRGB(
							base,
							palette.highlight,
							(stepT - 0.4) * (0.45 + lightProximity * 0.3),
						);

			ctx.beginPath();
			for (let i = 0; i < poly.length; i++) {
				const px = cell.seed.x + (poly[i].x - cell.seed.x) * sc;
				const py = cell.seed.y + (poly[i].y - cell.seed.y) * sc;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();

			ctx.fillStyle = rgb(terraceColor);
			ctx.fill();

			ctx.strokeStyle =
				tIdx === 0
					? rgba(palette.grout, 0.9)
					: rgba(palette.highlight, 0.1 + stepT * 0.12);
			ctx.lineWidth = tIdx === 0 ? 1.8 : 0.9;
			ctx.stroke();
		}
	}
}

function renderWireStyle(
	ctx: CanvasRenderingContext2D,
	world: VoronoiWorld,
	palette: VoronoiPalette,
): void {
	const { cells, width, height, lightX, lightY } = world;

	// Subtle ambient light wash over dark architectural blueprint ground
	const ambient = ctx.createRadialGradient(
		lightX,
		lightY,
		10,
		lightX,
		lightY,
		Math.hypot(width, height) * 0.65,
	);
	ambient.addColorStop(0, rgba(palette.stops[1], 0.42));
	ambient.addColorStop(0.55, rgba(palette.stops[0], 0.18));
	ambient.addColorStop(1, rgba(palette.grout, 0));
	ctx.fillStyle = ambient;
	ctx.fillRect(0, 0, width, height);

	// 1. Subtle Delaunay triangulation dual mesh linking neighboring seeds
	ctx.save();
	ctx.strokeStyle = rgba(palette.wireAccent, 0.16);
	ctx.lineWidth = 0.85;
	ctx.beginPath();
	for (let i = 0; i < cells.length; i++) {
		const cell = cells[i];
		for (const nIdx of cell.neighbors) {
			if (nIdx <= i) continue;
			const other = cells[nIdx];
			if (!other) continue;
			ctx.moveTo(cell.seed.x, cell.seed.y);
			ctx.lineTo(other.seed.x, other.seed.y);
		}
	}
	ctx.stroke();
	ctx.restore();

	// 2. Crisp luminous Voronoi cell boundaries + gentle filled glow near light
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	for (const cell of cells) {
		if (cell.polygon.length < 3) continue;
		const { base, lightProximity } = getCellBaseColor(cell, world, palette);
		tracePolygon(ctx, cell.polygon);

		// Subtle translucent fill tint near studio light or tap ripple
		const fillAlpha = 0.06 + lightProximity * 0.16 + cell.seed.pulse * 0.24;
		ctx.fillStyle = rgba(base, fillAlpha);
		ctx.fill();

		ctx.strokeStyle = rgba(
			palette.wireAccent,
			0.34 + lightProximity * 0.48 + cell.seed.pulse * 0.2,
		);
		ctx.lineWidth = 1.25 + lightProximity * 0.6;
		ctx.stroke();
	}

	// 3. Crisp architectural seed nodes
	for (const cell of cells) {
		const { lightProximity } = getCellBaseColor(cell, world, palette);
		const r = 2.1 + lightProximity * 1.6 + cell.seed.pulse * 1.8;
		ctx.fillStyle = rgba(palette.highlight, 0.55 + lightProximity * 0.42);
		ctx.beginPath();
		ctx.arc(cell.seed.x, cell.seed.y, r, 0, Math.PI * 2);
		ctx.fill();
	}
}

export function renderVoronoiWall(
	ctx: CanvasRenderingContext2D,
	world: VoronoiWorld,
	palette: VoronoiPalette,
	style: VoronoiStyle,
	dpr: number,
): void {
	const { width, height } = world;
	if (width <= 0 || height <= 0) return;

	ctx.save();
	ctx.scale(dpr, dpr);

	ctx.fillStyle = palette.groutHex;
	ctx.fillRect(0, 0, width, height);

	if (style === "glass") {
		renderGlassStyle(ctx, world, palette);
	} else if (style === "cells") {
		renderOrganicCellsStyle(ctx, world, palette);
	} else if (style === "ridges") {
		renderRidgesStyle(ctx, world, palette);
	} else {
		renderWireStyle(ctx, world, palette);
	}

	// Subtle gallery frame vignette
	const vig = ctx.createRadialGradient(
		width * 0.5,
		height * 0.5,
		Math.min(width, height) * 0.35,
		width * 0.5,
		height * 0.5,
		Math.hypot(width, height) * 0.65,
	);
	vig.addColorStop(0, "rgba(0, 0, 0, 0)");
	vig.addColorStop(1, "rgba(0, 0, 0, 0.28)");
	ctx.fillStyle = vig;
	ctx.fillRect(0, 0, width, height);

	ctx.restore();
}
