import { TANK_CLASSES } from "./classes";
import { type TankEngine } from "./engine";
import {
	BASE_SIZE,
	type BarrelSpec,
	NEST_HALF,
	type ProjectileEntity,
	type ShapeEntity,
	TAU,
	TEAMS,
	type TankClassId,
	type TankEntity,
	type TeamId,
	type TouchStickState,
	WORLD_SIZE,
	clamp,
} from "./types";

const GRID_STEP = 32;
let cachedGridTile: HTMLCanvasElement | null = null;

function getGridTile(): HTMLCanvasElement {
	if (cachedGridTile) return cachedGridTile;
	const c = document.createElement("canvas");
	c.width = GRID_STEP;
	c.height = GRID_STEP;
	const ctx = c.getContext("2d");
	if (ctx) {
		ctx.fillStyle = "#cdcdcd";
		ctx.fillRect(0, 0, GRID_STEP, GRID_STEP);
		ctx.strokeStyle = "#c0c0c0";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(0.5, 0);
		ctx.lineTo(0.5, GRID_STEP);
		ctx.moveTo(0, 0.5);
		ctx.lineTo(GRID_STEP, 0.5);
		ctx.stroke();
	}
	cachedGridTile = c;
	return c;
}

function drawPolygonPath(
	ctx: CanvasRenderingContext2D,
	sides: number,
	radius: number,
): void {
	ctx.beginPath();
	for (let i = 0; i < sides; i += 1) {
		const a = (i / sides) * TAU;
		const px = Math.cos(a) * radius;
		const py = Math.sin(a) * radius;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
}

function drawStarPath(
	ctx: CanvasRenderingContext2D,
	points: number,
	outerR: number,
	innerR: number,
): void {
	ctx.beginPath();
	const total = points * 2;
	for (let i = 0; i < total; i += 1) {
		const a = (i / total) * TAU;
		const r = i % 2 === 0 ? outerR : innerR;
		const px = Math.cos(a) * r;
		const py = Math.sin(a) * r;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
}

function drawBarrel(
	ctx: CanvasRenderingContext2D,
	spec: BarrelSpec,
	tankRadius: number,
	kick: number,
	strokeW: number,
	flashAlpha: number,
): void {
	const len = tankRadius * spec.length;
	const w = tankRadius * spec.width;
	const halfW = w * 0.5;
	const kickPx = kick * tankRadius * 0.24;
	const startX = (spec.offsetX ?? 0) * tankRadius - kickPx;
	const offsetY = (spec.offsetY ?? 0) * tankRadius;
	const shape = spec.shape ?? "rect";

	ctx.save();
	ctx.rotate(spec.angle);
	ctx.translate(0, offsetY);
	ctx.fillStyle = flashAlpha > 0.25 ? "#d9d9d9" : "#999999";
	ctx.strokeStyle = "#727272";
	ctx.lineWidth = strokeW;
	ctx.lineJoin = "round";

	ctx.beginPath();
	if (shape === "trapezoid") {
		// Machine Gun flared barrel (wider at muzzle)
		const innerHalf = halfW * 0.68;
		const outerHalf = halfW * 1.12;
		ctx.moveTo(startX, -innerHalf);
		ctx.lineTo(startX + len, -outerHalf);
		ctx.lineTo(startX + len, outerHalf);
		ctx.lineTo(startX, innerHalf);
		ctx.closePath();
	} else if (shape === "spawner") {
		// Diep.io Overseer / Overlord / Necromancer / Hybrid flared drone spawner
		const innerHalf = halfW * 0.58;
		const outerHalf = halfW * 0.96;
		ctx.moveTo(startX, -innerHalf);
		ctx.lineTo(startX + len, -outerHalf);
		ctx.lineTo(startX + len, outerHalf);
		ctx.lineTo(startX, innerHalf);
		ctx.closePath();
	} else if (shape === "reverseTrapezoid") {
		// Diep.io Ranger tapered barrel base collar
		const innerHalf = halfW * 1.05;
		const outerHalf = halfW * 0.66;
		ctx.moveTo(startX, -innerHalf);
		ctx.lineTo(startX + len, -outerHalf);
		ctx.lineTo(startX + len, outerHalf);
		ctx.lineTo(startX, innerHalf);
		ctx.closePath();
	} else {
		ctx.rect(startX, -halfW, len, w);
	}
	ctx.fill();
	ctx.stroke();
	ctx.restore();
}

export function drawTankModel(
	ctx: CanvasRenderingContext2D,
	classId: TankClassId,
	team: TeamId,
	radius: number,
	angle: number,
	decoAngle: number,
	kicks: readonly number[],
	hitFlash = 0,
	strokeW = 3,
): void {
	const def = TANK_CLASSES[classId];
	const teamMeta = TEAMS[team];

	ctx.save();
	// 1. Smasher / Spike spinning dark armor hull underneath tank body
	if (def.decoration) {
		ctx.save();
		ctx.rotate(decoAngle);
		ctx.fillStyle = "#555555";
		ctx.strokeStyle = "#404040";
		ctx.lineWidth = strokeW;
		ctx.lineJoin = "round";
		if (def.decoration.kind === "hex") {
			drawPolygonPath(ctx, 6, radius * def.decoration.radiusMul);
		} else {
			drawStarPath(
				ctx,
				def.decoration.count,
				radius * def.decoration.outerMul,
				radius * def.decoration.innerMul,
			);
		}
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}

	// 2. Barrels (rotated to tank aim angle)
	if (def.barrels.length > 0) {
		ctx.save();
		ctx.rotate(angle);
		for (let i = 0; i < def.barrels.length; i += 1) {
			drawBarrel(ctx, def.barrels[i], radius, kicks[i] ?? 0, strokeW, hitFlash);
		}
		ctx.restore();
	}

	// 3. Tank Body (Circle or Necromancer rounded Square)
	ctx.fillStyle = teamMeta.fill;
	ctx.strokeStyle = teamMeta.stroke;
	ctx.lineWidth = strokeW;
	ctx.lineJoin = "round";

	if (def.bodyShape === "square") {
		ctx.save();
		ctx.rotate(angle);
		const side = radius * 1.88;
		ctx.beginPath();
		ctx.roundRect(-side * 0.5, -side * 0.5, side, side, 4);
		ctx.fill();
		ctx.stroke();
		if (hitFlash > 0.05) {
			ctx.fillStyle = `rgba(255, 255, 255, ${(hitFlash * 0.55).toFixed(3)})`;
			ctx.fill();
		}
		ctx.restore();
	} else {
		ctx.beginPath();
		ctx.arc(0, 0, radius, 0, TAU);
		ctx.fill();
		ctx.stroke();
		if (hitFlash > 0.05) {
			ctx.fillStyle = `rgba(255, 255, 255, ${(hitFlash * 0.55).toFixed(3)})`;
			ctx.fill();
		}
	}
	ctx.restore();
}

export function drawTankPreview(
	ctx: CanvasRenderingContext2D,
	classId: TankClassId,
	team: TeamId,
	size: number,
	angle = -Math.PI * 0.25,
): void {
	ctx.clearRect(0, 0, size, size);
	const def = TANK_CLASSES[classId];
	let maxReach = 1.45;
	for (const b of def.barrels) {
		const reach = (b.offsetX ?? 0) + b.length;
		if (reach > maxReach) maxReach = reach;
	}
	if (def.decoration) {
		const decoR =
			def.decoration.kind === "hex"
				? def.decoration.radiusMul
				: def.decoration.outerMul;
		maxReach = Math.max(maxReach, decoR + 0.12);
	}
	const radius = clamp((size * 0.44) / Math.max(1.5, maxReach * 0.85), 8, size * 0.28);

	ctx.save();
	ctx.translate(size * 0.5, size * 0.5);
	drawTankModel(
		ctx,
		classId,
		team,
		radius,
		angle,
		angle * 0.6,
		[],
		0,
		Math.max(1.8, radius * 0.16),
	);
	ctx.restore();
}

function drawShape(ctx: CanvasRenderingContext2D, sh: ShapeEntity): void {
	const alpha = sh.dying ? clamp(sh.dieTimer / 0.16, 0, 1) : 1;
	const scale = sh.dying ? 1 + (1 - alpha) * 0.35 : 1;
	const r = sh.radius * scale;

	let fill = "#ffe869";
	let stroke = "#bfae4f";
	let sides = 4;

	if (sh.kind === "triangle") {
		fill = "#fc7677";
		stroke = "#bd5859";
		sides = 3;
	} else if (sh.kind === "pentagon" || sh.kind === "alphaPentagon") {
		fill = "#768dfc";
		stroke = "#5869bd";
		sides = 5;
	} else if (sh.kind === "crasher") {
		fill = sh.crasherSize === "large" ? "#ec68d4" : "#f177dd";
		stroke = sh.crasherSize === "large" ? "#9c3e8e" : "#b559a6";
		sides = 3;
	}

	if (sh.shiny) {
		fill = "#69f5c8";
		stroke = "#44b38f";
	}

	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.translate(sh.x, sh.y);
	ctx.rotate(sh.rot);
	ctx.fillStyle = fill;
	ctx.strokeStyle = stroke;
	ctx.lineWidth =
		sh.kind === "alphaPentagon"
			? 4.5
			: sh.kind === "crasher" && sh.crasherSize === "small"
				? 2.4
				: 3;
	ctx.lineJoin = "round";

	if (sides === 4) {
		const side = r * 1.48;
		ctx.beginPath();
		ctx.rect(-side * 0.5, -side * 0.5, side, side);
	} else {
		drawPolygonPath(ctx, sides, r);
	}
	ctx.fill();
	ctx.stroke();

	if (sh.hitFlash > 0.05) {
		ctx.fillStyle = `rgba(255, 255, 255, ${(sh.hitFlash * 0.55).toFixed(3)})`;
		ctx.fill();
	}
	ctx.restore();

	// Diep.io crisp rounded HP bar underneath damaged polygons
	if (!sh.dying && sh.hp < sh.maxHp) {
		const bw = clamp(sh.radius * 1.85, 28, 120);
		const bh = sh.kind === "alphaPentagon" ? 7 : 5;
		const bx = sh.x - bw * 0.5;
		const by = sh.y + sh.radius + 9;
		const ratio = clamp(sh.hp / Math.max(1, sh.maxHp), 0, 1);

		ctx.fillStyle = "#555555";
		ctx.beginPath();
		ctx.roundRect(bx - 1.5, by - 1.5, bw + 3, bh + 3, 4);
		ctx.fill();

		ctx.fillStyle = "#85e37d";
		if (ratio > 0) {
			ctx.beginPath();
			ctx.roundRect(bx, by, bw * ratio, bh, 3);
			ctx.fill();
		}
	}
}

function drawProjectile(ctx: CanvasRenderingContext2D, pr: ProjectileEntity): void {
	const alpha = pr.dying ? clamp(pr.dieTimer / 0.12, 0, 1) : 1;
	const scale = pr.dying ? 1 + (1 - alpha) * 0.4 : 1;
	const r = pr.radius * scale;
	const meta = TEAMS[pr.team];

	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.translate(pr.x, pr.y);
	ctx.fillStyle = meta.fill;
	ctx.strokeStyle = meta.stroke;
	ctx.lineWidth = pr.kind === "bullet" ? Math.max(2.2, Math.min(3.5, r * 0.25)) : 2.8;
	ctx.lineJoin = "round";

	if (pr.shape === "triangle") {
		ctx.rotate(pr.rot);
		drawPolygonPath(ctx, 3, r * 1.15);
	} else if (pr.shape === "square") {
		ctx.rotate(pr.rot);
		const s = r * 1.52;
		ctx.beginPath();
		ctx.rect(-s * 0.5, -s * 0.5, s, s);
	} else {
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, TAU);
	}
	ctx.fill();
	ctx.stroke();

	if (pr.hitFlash > 0.08) {
		ctx.fillStyle = `rgba(255, 255, 255, ${(pr.hitFlash * 0.5).toFixed(3)})`;
		ctx.fill();
	}
	ctx.restore();
}

function drawOutlinedText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	font: string,
	fill = "#ffffff",
	strokeW = 3.5,
): void {
	ctx.font = font;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.strokeStyle = "#3a3a3a";
	ctx.lineWidth = strokeW;
	ctx.strokeText(text, x, y);
	ctx.fillStyle = fill;
	ctx.fillText(text, x, y);
}

function drawTankOverhead(ctx: CanvasRenderingContext2D, tank: TankEntity): void {
	// Spawn invulnerability soft ring
	if (tank.spawnProtection > 0) {
		ctx.save();
		ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
		ctx.lineWidth = 2.5;
		ctx.setLineDash([6, 6]);
		ctx.beginPath();
		ctx.arc(tank.x, tank.y, tank.radius + 9, 0, TAU);
		ctx.stroke();
		ctx.restore();
	}

	// Health bar underneath wounded tanks
	if (tank.hpDisplay < tank.maxHp - 0.5) {
		const bw = Math.max(40, tank.radius * 2.1);
		const bh = 6;
		const bx = tank.x - bw * 0.5;
		const by = tank.y + tank.radius + 11;
		const ratio = clamp(tank.hpDisplay / Math.max(1, tank.maxHp), 0, 1);

		ctx.fillStyle = "#555555";
		ctx.beginPath();
		ctx.roundRect(bx - 1.5, by - 1.5, bw + 3, bh + 3, 4);
		ctx.fill();

		ctx.fillStyle = ratio > 0.45 ? "#85e37d" : ratio > 0.22 ? "#f2c94c" : "#f14e54";
		if (ratio > 0) {
			ctx.beginPath();
			ctx.roundRect(bx, by, bw * ratio, bh, 3);
			ctx.fill();
		}
	}

	// Name & compact score above non-player tanks
	if (!tank.isPlayer) {
		drawOutlinedText(
			ctx,
			tank.name,
			tank.x,
			tank.y - tank.radius - 18,
			"700 13px 'Ubuntu', system-ui, sans-serif",
			"#ffffff",
			3.2,
		);
		if (tank.score >= 100) {
			const label =
				tank.score >= 1000
					? `${(tank.score / 1000).toFixed(1)}k`
					: `${tank.score}`;
			drawOutlinedText(
				ctx,
				label,
				tank.x,
				tank.y - tank.radius - 6,
				"700 10px 'Ubuntu', system-ui, sans-serif",
				"#e6e6e6",
				2.6,
			);
		}
	}
}

function drawMinimap(
	ctx: CanvasRenderingContext2D,
	engine: TankEngine,
	width: number,
	height: number,
	leaderId: number,
): void {
	const tiny = width < 420;
	const compact = width < 560 || height < 440;
	const size = tiny ? 74 : compact ? 92 : 138;
	const margin = tiny ? 8 : compact ? 10 : 14;
	const mx = width - size - margin;
	const my = height - size - margin;

	ctx.save();
	ctx.fillStyle = "rgba(205, 205, 205, 0.78)";
	ctx.strokeStyle = "rgba(65, 65, 65, 0.72)";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.roundRect(mx, my, size, size, 5);
	ctx.fill();
	ctx.stroke();

	const s = size / WORLD_SIZE;

	// 4 Corner Team Bases on minimap
	const bs = BASE_SIZE * s;
	ctx.fillStyle = TEAMS[0].minimapFill;
	ctx.fillRect(mx, my, bs, bs);
	ctx.fillStyle = TEAMS[1].minimapFill;
	ctx.fillRect(mx + size - bs, my + size - bs, bs, bs);
	ctx.fillStyle = TEAMS[2].minimapFill;
	ctx.fillRect(mx + size - bs, my, bs, bs);
	ctx.fillStyle = TEAMS[3].minimapFill;
	ctx.fillRect(mx, my + size - bs, bs, bs);

	// Central Pentagon Nest square
	const nestS = NEST_HALF * 2 * s;
	ctx.fillStyle = "rgba(118, 141, 252, 0.18)";
	ctx.fillRect(mx + (size - nestS) * 0.5, my + (size - nestS) * 0.5, nestS, nestS);

	const player = engine.getPlayer();

	// Friendly teammates (subtle small dots) + Leader diamond
	for (const t of engine.tanks) {
		if (t.dead || t.isPlayer) continue;
		const px = mx + t.x * s;
		const py = my + t.y * s;
		if (t.id === leaderId) {
			ctx.fillStyle = "#ffe869";
			ctx.strokeStyle = "#3a3a3a";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(px, py, 3.6, 0, TAU);
			ctx.fill();
			ctx.stroke();
		} else if (t.team === player.team) {
			ctx.fillStyle = TEAMS[t.team].fill;
			ctx.beginPath();
			ctx.arc(px, py, 2.2, 0, TAU);
			ctx.fill();
		}
	}

	// Player arrow / dot
	if (!player.dead) {
		const px = mx + player.x * s;
		const py = my + player.y * s;
		ctx.save();
		ctx.translate(px, py);
		ctx.rotate(player.angle);
		ctx.fillStyle = "#1f1f1f";
		ctx.beginPath();
		ctx.moveTo(5.2, 0);
		ctx.lineTo(-3.5, -3.5);
		ctx.lineTo(-2, 0);
		ctx.lineTo(-3.5, 3.5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	ctx.restore();
}

function drawTouchStick(
	ctx: CanvasRenderingContext2D,
	stick: TouchStickState,
	accentColor: string,
	label: string,
): void {
	if (!stick.active) return;
	const dx = stick.curX - stick.originX;
	const dy = stick.curY - stick.originY;
	const dist = Math.hypot(dx, dy);
	const clamped = Math.min(dist, stick.maxRadius);
	const kx = stick.originX + (dist > 0.01 ? (dx / dist) * clamped : 0);
	const ky = stick.originY + (dist > 0.01 ? (dy / dist) * clamped : 0);

	ctx.save();
	ctx.fillStyle = "rgba(35, 35, 42, 0.24)";
	ctx.strokeStyle = "rgba(65, 65, 75, 0.52)";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(stick.originX, stick.originY, stick.maxRadius, 0, TAU);
	ctx.fill();
	ctx.stroke();

	ctx.fillStyle = accentColor;
	ctx.globalAlpha = 0.72;
	ctx.beginPath();
	ctx.arc(kx, ky, 19, 0, TAU);
	ctx.fill();
	ctx.globalAlpha = 1;
	ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
	ctx.lineWidth = 2;
	ctx.stroke();

	ctx.font = "700 9px system-ui, sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillStyle = "rgba(255,255,255,0.85)";
	ctx.fillText(label, stick.originX, stick.originY - stick.maxRadius - 10);
	ctx.restore();
}

export function renderTankArena(
	ctx: CanvasRenderingContext2D,
	engine: TankEngine,
	width: number,
	height: number,
	dpr: number,
	leftStick: TouchStickState,
	rightStick: TouchStickState,
): void {
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	// Responsive baseline zoom so mobile phones see a fair field of view instead of a claustrophobic crop!
	const baseScale = clamp(Math.min(width, height) / 760, 0.56, 1.15);
	const zoom = baseScale * engine.camZoom;

	const shakeX =
		engine.shakeTime > 0 ? (Math.random() - 0.5) * 2 * engine.shakeMag : 0;
	const shakeY =
		engine.shakeTime > 0 ? (Math.random() - 0.5) * 2 * engine.shakeMag : 0;

	// Out-of-bounds apron background
	ctx.fillStyle = "#b8b8b8";
	ctx.fillRect(0, 0, width, height);

	ctx.save();
	ctx.translate(width * 0.5 + shakeX, height * 0.5 + shakeY);
	ctx.scale(zoom, zoom);
	ctx.translate(-engine.camX, -engine.camY);

	const halfVisW = width / (2 * zoom) + 120;
	const halfVisH = height / (2 * zoom) + 120;
	const minX = engine.camX - halfVisW;
	const maxX = engine.camX + halfVisW;
	const minY = engine.camY - halfVisH;
	const maxY = engine.camY + halfVisH;

	// 1. Diep.io Crisp Grid Arena Floor (clipped cleanly to 0..WORLD_SIZE)
	const tile = getGridTile();
	const pattern = ctx.createPattern(tile, "repeat");
	const floorX = Math.max(0, Math.floor(minX));
	const floorY = Math.max(0, Math.floor(minY));
	const floorW = Math.min(WORLD_SIZE, Math.ceil(maxX)) - floorX;
	const floorH = Math.min(WORLD_SIZE, Math.ceil(maxY)) - floorY;
	if (floorW > 0 && floorH > 0) {
		ctx.fillStyle = pattern ?? "#cdcdcd";
		ctx.fillRect(floorX, floorY, floorW, floorH);
	}

	// 2. Subtle Central Pentagon Nest Floor Tint
	const mid = WORLD_SIZE * 0.5;
	ctx.fillStyle = "rgba(118, 141, 252, 0.065)";
	ctx.fillRect(mid - NEST_HALF, mid - NEST_HALF, NEST_HALF * 2, NEST_HALF * 2);

	// 3. 4 Corner Team Bases
	const bases: Array<{ x: number; y: number; team: TeamId }> = [
		{ x: 0, y: 0, team: 0 },
		{ x: WORLD_SIZE - BASE_SIZE, y: WORLD_SIZE - BASE_SIZE, team: 1 },
		{ x: WORLD_SIZE - BASE_SIZE, y: 0, team: 2 },
		{ x: 0, y: WORLD_SIZE - BASE_SIZE, team: 3 },
	];
	for (const b of bases) {
		if (
			b.x + BASE_SIZE < minX ||
			b.x > maxX ||
			b.y + BASE_SIZE < minY ||
			b.y > maxY
		) {
			continue;
		}
		ctx.fillStyle = TEAMS[b.team].baseFill;
		ctx.fillRect(b.x, b.y, BASE_SIZE, BASE_SIZE);
		ctx.strokeStyle = TEAMS[b.team].stroke;
		ctx.globalAlpha = 0.35;
		ctx.lineWidth = 4;
		ctx.strokeRect(b.x, b.y, BASE_SIZE, BASE_SIZE);
		ctx.globalAlpha = 1;
	}

	// 4. Arena Outer Border Line
	ctx.strokeStyle = "#8f8f8f";
	ctx.lineWidth = 6;
	ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);

	// 5. Visible Shapes (viewport culled)
	for (const sh of engine.shapes) {
		if (
			sh.dead ||
			sh.x + sh.radius < minX ||
			sh.x - sh.radius > maxX ||
			sh.y + sh.radius < minY ||
			sh.y - sh.radius > maxY
		) {
			continue;
		}
		drawShape(ctx, sh);
	}

	// 6. Visible Projectiles (Bullets, Drones, Base Protectors)
	for (const pr of engine.projectiles) {
		if (
			pr.dead ||
			pr.x + pr.radius < minX ||
			pr.x - pr.radius > maxX ||
			pr.y + pr.radius < minY ||
			pr.y - pr.radius > maxY
		) {
			continue;
		}
		drawProjectile(ctx, pr);
	}

	// 7. Visible Tanks
	for (const tank of engine.tanks) {
		if (
			tank.dead ||
			tank.x + 110 < minX ||
			tank.x - 110 > maxX ||
			tank.y + 110 < minY ||
			tank.y - 110 > maxY
		) {
			continue;
		}
		ctx.save();
		ctx.translate(tank.x, tank.y);
		drawTankModel(
			ctx,
			tank.classId,
			tank.team,
			tank.radius,
			tank.angle,
			tank.decoAngle,
			tank.barrelKicks,
			tank.hitFlash,
			3.2,
		);
		ctx.restore();
	}

	// 8. Tank Overhead Names & Health Bars
	for (const tank of engine.tanks) {
		if (
			tank.dead ||
			tank.x + 110 < minX ||
			tank.x - 110 > maxX ||
			tank.y + 110 < minY ||
			tank.y - 110 > maxY
		) {
			continue;
		}
		drawTankOverhead(ctx, tank);
	}

	// 9. Crisp Pop Particles
	for (const pt of engine.particles) {
		const a = clamp(pt.life / pt.maxLife, 0, 1);
		ctx.globalAlpha = a * 0.85;
		ctx.fillStyle = pt.color;
		ctx.beginPath();
		ctx.arc(pt.x, pt.y, pt.radius * a, 0, TAU);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	ctx.restore(); // Exit camera transform

	// 10. Leader Indicator Arrow (classic diep.io translucent pointer to #1 tank)
	let leader: TankEntity | null = null;
	for (const t of engine.tanks) {
		if (t.dead) continue;
		if (!leader || t.score > leader.score) leader = t;
	}
	if (leader && !leader.isPlayer && leader.score >= 150) {
		const sx = (leader.x - engine.camX) * zoom + width * 0.5;
		const sy = (leader.y - engine.camY) * zoom + height * 0.5;
		if (sx < 24 || sx > width - 24 || sy < 24 || sy > height - 24) {
			const ang = Math.atan2(sy - height * 0.5, sx - width * 0.5);
			const rx = width * 0.43;
			const ry = height * 0.4;
			const ax = clamp(width * 0.5 + Math.cos(ang) * rx, 32, width - 32);
			const ay = clamp(height * 0.5 + Math.sin(ang) * ry, 42, height - 42);
			ctx.save();
			ctx.translate(ax, ay);
			ctx.rotate(ang);
			ctx.fillStyle = "rgba(85, 85, 85, 0.55)";
			ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.moveTo(12, 0);
			ctx.lineTo(-8, -7);
			ctx.lineTo(-5, 0);
			ctx.lineTo(-8, 7);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}
	}

	// 11. Diep.io Minimap (bottom-right)
	if (engine.phase === "playing") {
		drawMinimap(ctx, engine, width, height, leader?.id ?? 0);
	}

	// 12. Dual Mobile Touch Joysticks
	drawTouchStick(ctx, leftStick, "rgba(0, 178, 225, 0.78)", "MOVE");
	drawTouchStick(ctx, rightStick, "rgba(241, 78, 84, 0.82)", "AIM & FIRE");
}
