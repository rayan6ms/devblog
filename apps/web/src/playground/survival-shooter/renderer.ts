import {
	type EnemyState,
	type FloatingText,
	type GroundPool,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PlayerState,
	type Projectile,
	TAU,
	type WorldPickup,
	type XpGem,
	clamp,
} from "./types";

export type BladePos = {
	x: number;
	y: number;
	angle: number;
};

export type TouchStickVisual = {
	active: boolean;
	originX: number;
	originY: number;
	curX: number;
	curY: number;
	maxRadius: number;
};

export type RenderWorldInput = {
	ctx: CanvasRenderingContext2D;
	width: number;
	height: number;
	dpr: number;
	clock: number;
	camX: number;
	camY: number;
	shakeX: number;
	shakeY: number;
	player: PlayerState;
	magnetRadius: number;
	enemies: EnemyState[];
	projectiles: Projectile[];
	pools: GroundPool[];
	lightnings: LightningBolt[];
	novas: NovaWave[];
	gems: XpGem[];
	pickups: WorldPickup[];
	particles: Particle[];
	texts: FloatingText[];
	blades: BladePos[];
	stick: TouchStickVisual;
};

const FLOOR_TILE_SIZE = 160;
let cachedFloorTile: HTMLCanvasElement | null = null;

function hash2(x: number, y: number): number {
	let n = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

function getFloorTile(): HTMLCanvasElement {
	if (cachedFloorTile) return cachedFloorTile;
	const c = document.createElement("canvas");
	c.width = FLOOR_TILE_SIZE;
	c.height = FLOOR_TILE_SIZE;
	const ctx = c.getContext("2d");
	if (!ctx) return c;

	// Deep gothic sanctuary mortar base
	ctx.fillStyle = "#080e1a";
	ctx.fillRect(0, 0, FLOOR_TILE_SIZE, FLOOR_TILE_SIZE);

	// 4x4 mathematically seamless flagstone paving blocks
	const cols = 4;
	const rows = 4;
	const cell = FLOOR_TILE_SIZE / cols;
	for (let row = 0; row < rows; row += 1) {
		const offset = (row % 2) * (cell * 0.5);
		for (let col = -1; col <= cols; col += 1) {
			const wrapCol = ((col % cols) + cols) % cols;
			const bx = col * cell + offset;
			const by = row * cell;
			const h = hash2(wrapCol + 13, row + 29);
			const shade = Math.floor((h - 0.5) * 12);
			const r = clamp(15 + shade, 10, 26);
			const g = clamp(22 + shade, 15, 35);
			const b = clamp(36 + shade + 2, 26, 52);

			ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
			ctx.beginPath();
			ctx.roundRect(bx + 1.5, by + 1.5, cell - 3, cell - 3, 3);
			ctx.fill();

			// Crisp upper-left stone bevel highlight & bottom shadow
			ctx.fillStyle = "rgba(148, 163, 184, 0.055)";
			ctx.fillRect(bx + 3, by + 2, cell - 6, 1.2);
			ctx.fillStyle = "rgba(2, 6, 23, 0.25)";
			ctx.fillRect(bx + 3, by + cell - 3, cell - 6, 1.5);

			// Occasional subtle stone weathering crack
			if (h > 0.72) {
				ctx.strokeStyle = "rgba(2, 6, 23, 0.28)";
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo(bx + cell * 0.28, by + cell * 0.35);
				ctx.lineTo(bx + cell * 0.46, by + cell * 0.52);
				ctx.lineTo(bx + cell * 0.62, by + cell * 0.48);
				ctx.stroke();
			}
		}
	}

	// Faint ancient carved sanctuary rune ring in tile center
	ctx.strokeStyle = "rgba(56, 189, 248, 0.045)";
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.arc(FLOOR_TILE_SIZE * 0.5, FLOOR_TILE_SIZE * 0.5, 18, 0, TAU);
	ctx.stroke();

	cachedFloorTile = c;
	return c;
}

function drawEnemy(
	ctx: CanvasRenderingContext2D,
	enemy: EnemyState,
	clock: number,
): void {
	const { x, y, radius: r, kind } = enemy;
	const flash = enemy.hitFlash > 0;
	const chilled = enemy.chillTimer > 0;
	const wob = Math.sin(clock * 8 + enemy.animPhase);

	ctx.save();

	// Ground contact shadow
	ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
	ctx.beginPath();
	ctx.ellipse(x, y + r * 0.72, r * 0.92, r * 0.42, 0, 0, TAU);
	ctx.fill();

	// Elite / Boss ground aura ring
	if (enemy.kind === "boss" || enemy.elite) {
		ctx.strokeStyle =
			enemy.kind === "boss"
				? "rgba(244, 63, 94, 0.65)"
				: "rgba(251, 191, 36, 0.55)";
		ctx.lineWidth = enemy.kind === "boss" ? 2.6 : 1.8;
		ctx.beginPath();
		ctx.arc(x, y, r * (1.28 + 0.06 * Math.sin(clock * 6)), 0, TAU);
		ctx.stroke();
	}

	// Charger dash telegraph line!
	if (enemy.kind === "charger" && enemy.telegraphTimer > 0) {
		ctx.save();
		ctx.strokeStyle = "rgba(251, 146, 60, 0.75)";
		ctx.lineWidth = 2.5;
		ctx.setLineDash([6, 5]);
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + enemy.dashDirX * 165, y + enemy.dashDirY * 165);
		ctx.stroke();
		ctx.restore();
	}

	const angle = Math.atan2(enemy.vy, enemy.vx);

	if (kind === "swarmer") {
		// Winged crimson shadow-imp with crisp dark outline
		const wingFlap = Math.sin(clock * 18 + enemy.animPhase) * r * 0.45;
		ctx.fillStyle = flash ? "#ffffff" : chilled ? "#0284c7" : "#7f1d1d";
		ctx.strokeStyle = "#1f070a";
		ctx.lineWidth = 1.4;
		ctx.beginPath();
		ctx.moveTo(x - r * 0.2, y - r * 0.1);
		ctx.quadraticCurveTo(x - r * 0.9, y - r * 0.95 + wingFlap, x - r * 1.55, y - r * 0.2 + wingFlap);
		ctx.lineTo(x - r * 0.75, y + r * 0.55);
		ctx.closePath();
		ctx.moveTo(x + r * 0.2, y - r * 0.1);
		ctx.quadraticCurveTo(x + r * 0.9, y - r * 0.95 + wingFlap, x + r * 1.55, y - r * 0.2 + wingFlap);
		ctx.lineTo(x + r * 0.75, y + r * 0.55);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = flash ? "#ffffff" : chilled ? "#67e8f9" : "#ef4444";
		ctx.beginPath();
		ctx.arc(x, y, r * 0.82, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Little imp horns
		ctx.fillStyle = "#fca5a5";
		ctx.beginPath();
		ctx.moveTo(x - r * 0.45, y - r * 0.55);
		ctx.lineTo(x - r * 0.7, y - r * 1.05);
		ctx.lineTo(x - r * 0.15, y - r * 0.72);
		ctx.moveTo(x + r * 0.45, y - r * 0.55);
		ctx.lineTo(x + r * 0.7, y - r * 1.05);
		ctx.lineTo(x + r * 0.15, y - r * 0.72);
		ctx.fill();

		// Glowing eyes
		ctx.fillStyle = "#fef08a";
		ctx.beginPath();
		ctx.arc(x - r * 0.28, y - r * 0.08, 2.0, 0, TAU);
		ctx.arc(x + r * 0.28, y - r * 0.08, 2.0, 0, TAU);
		ctx.fill();
	} else if (kind === "ghoul") {
		// Hunched bruised-violet undead stalker with outstretched claws
		ctx.translate(x, y);
		ctx.rotate(wob * 0.07);
		const faceDir = Math.cos(angle) >= 0 ? 1 : -1;

		// Outstretched shadowy arms
		ctx.strokeStyle = flash ? "#ffffff" : chilled ? "#38bdf8" : "#6d28d9";
		ctx.lineWidth = 3.2;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(faceDir * r * 0.35, -r * 0.35);
		ctx.lineTo(faceDir * r * 1.12, -r * 0.52 + wob * 2);
		ctx.moveTo(faceDir * r * 0.35, r * 0.35);
		ctx.lineTo(faceDir * r * 1.12, r * 0.52 - wob * 2);
		ctx.stroke();

		// Tattered cloak shoulders
		ctx.fillStyle = flash ? "#ffffff" : chilled ? "#0284c7" : "#3b0764";
		ctx.strokeStyle = flash ? "#f8fafc" : "#8b5cf6";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.ellipse(0, r * 0.15, r * 0.92, r * 0.76, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Pale skull head + glowing amber eyes
		ctx.fillStyle = flash ? "#ffffff" : "#e2e8f0";
		ctx.strokeStyle = "#1e1b4b";
		ctx.lineWidth = 1.2;
		ctx.beginPath();
		ctx.arc(0, -r * 0.2, r * 0.54, 0, TAU);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "#f59e0b";
		ctx.beginPath();
		ctx.arc(faceDir * r * 0.08 - r * 0.18, -r * 0.22, 2.2, 0, TAU);
		ctx.arc(faceDir * r * 0.08 + r * 0.18, -r * 0.22, 2.2, 0, TAU);
		ctx.fill();
	} else if (kind === "charger") {
		// Blazing horned hound
		ctx.translate(x, y);
		ctx.rotate(angle);
		const bodyFill = flash
			? "#ffffff"
			: enemy.telegraphTimer > 0
				? "#fef08a"
				: chilled
					? "#38bdf8"
					: "#ea580c";
		ctx.fillStyle = bodyFill;
		ctx.beginPath();
		ctx.moveTo(r * 1.25, 0);
		ctx.lineTo(-r * 0.65, -r * 0.88);
		ctx.lineTo(-r * 0.95, 0);
		ctx.lineTo(-r * 0.65, r * 0.88);
		ctx.closePath();
		ctx.fill();

		// Sharp ivory horns
		ctx.strokeStyle = "#fde68a";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(r * 0.45, -r * 0.42);
		ctx.lineTo(r * 1.1, -r * 0.82);
		ctx.moveTo(r * 0.45, r * 0.42);
		ctx.lineTo(r * 1.1, r * 0.82);
		ctx.stroke();

		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(r * 0.45, -r * 0.22, 2.1, 0, TAU);
		ctx.arc(r * 0.45, r * 0.22, 2.1, 0, TAU);
		ctx.fill();
	} else if (kind === "spitter") {
		// Hooded emerald arcane cultist
		ctx.translate(x, y);
		ctx.fillStyle = flash ? "#ffffff" : chilled ? "#38bdf8" : "#065f46";
		ctx.strokeStyle = "#34d399";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(0, -r * 1.05);
		ctx.lineTo(r * 0.92, r * 0.82);
		ctx.lineTo(-r * 0.92, r * 0.82);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();

		// Glowing hood face
		ctx.fillStyle = "#022c22";
		ctx.beginPath();
		ctx.arc(0, -r * 0.12, r * 0.44, 0, TAU);
		ctx.fill();

		const orbGlow = enemy.telegraphTimer > 0 ? "#fef08a" : "#4ade80";
		ctx.fillStyle = orbGlow;
		ctx.shadowColor = orbGlow;
		ctx.shadowBlur = 8;
		ctx.beginPath();
		ctx.arc(0, -r * 0.12, r * 0.24, 0, TAU);
		ctx.fill();
	} else if (kind === "golem") {
		// Heavy armored slate & gold titan
		ctx.translate(x, y);
		ctx.fillStyle = flash ? "#ffffff" : chilled ? "#0284c7" : "#334155";
		ctx.strokeStyle = "#fbbf24";
		ctx.lineWidth = 2.2;
		ctx.beginPath();
		ctx.roundRect(-r * 0.92, -r * 0.86, r * 1.84, r * 1.72, r * 0.35);
		ctx.fill();
		ctx.stroke();

		// Heavy shoulder plates
		ctx.fillStyle = flash ? "#fef3c7" : "#1e293b";
		ctx.beginPath();
		ctx.arc(-r * 0.82, -r * 0.25, r * 0.42, 0, TAU);
		ctx.arc(r * 0.82, -r * 0.25, r * 0.42, 0, TAU);
		ctx.fill();

		// Glowing molten core
		ctx.fillStyle = "#fbbf24";
		ctx.shadowColor = "#f59e0b";
		ctx.shadowBlur = 9;
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.34, 0, TAU);
		ctx.fill();
	} else {
		// Dread Warden Boss: crowned void-knight
		ctx.translate(x, y);
		// Rotating outer rune ring
		ctx.save();
		ctx.rotate(clock * 1.4);
		ctx.strokeStyle = "rgba(244, 63, 94, 0.72)";
		ctx.lineWidth = 2;
		ctx.setLineDash([10, 6]);
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.18, 0, TAU);
		ctx.stroke();
		ctx.restore();

		const grad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r);
		if (flash) {
			grad.addColorStop(0, "#ffffff");
			grad.addColorStop(1, "#fecdd3");
		} else {
			grad.addColorStop(0, "#9f1239");
			grad.addColorStop(0.65, "#4c0519");
			grad.addColorStop(1, "#1e0310");
		}
		ctx.fillStyle = grad;
		ctx.strokeStyle = "#fb7185";
		ctx.lineWidth = 2.5;
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Crown spikes
		ctx.fillStyle = "#fbbf24";
		ctx.beginPath();
		ctx.moveTo(-r * 0.55, -r * 0.65);
		ctx.lineTo(-r * 0.35, -r * 1.12);
		ctx.lineTo(-r * 0.12, -r * 0.78);
		ctx.lineTo(0, -r * 1.24);
		ctx.lineTo(r * 0.12, -r * 0.78);
		ctx.lineTo(r * 0.35, -r * 1.12);
		ctx.lineTo(r * 0.55, -r * 0.65);
		ctx.closePath();
		ctx.fill();

		// Blazing eyes
		ctx.fillStyle = enemy.telegraphTimer > 0 ? "#fef08a" : "#fb7185";
		ctx.shadowColor = "#f43f5e";
		ctx.shadowBlur = 12;
		ctx.fillRect(-r * 0.44, -r * 0.16, r * 0.3, r * 0.14);
		ctx.fillRect(r * 0.14, -r * 0.16, r * 0.3, r * 0.14);
	}
	ctx.restore();

	// Mini HP bar above wounded non-boss enemies (boss has dedicated top bar)
	if (enemy.hp < enemy.maxHp && enemy.kind !== "boss") {
		const bw = Math.max(20, r * 1.8);
		const bh = 3.2;
		const bx = x - bw * 0.5;
		const by = y - r - 8;
		ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
		ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
		ctx.fillStyle = enemy.elite ? "#fbbf24" : "#f43f5e";
		ctx.fillRect(bx, by, bw * clamp(enemy.hp / enemy.maxHp, 0, 1), bh);
	}
}

function drawPlayerHero(
	ctx: CanvasRenderingContext2D,
	player: PlayerState,
	magnetRadius: number,
	clock: number,
): void {
	const { x, y, radius: r, facingAngle } = player;

	// Subtle magnet pickup aura ring
	ctx.save();
	ctx.strokeStyle = "rgba(56, 189, 248, 0.11)";
	ctx.lineWidth = 1;
	ctx.setLineDash([5, 7]);
	ctx.beginPath();
	ctx.arc(x, y, magnetRadius, 0, TAU);
	ctx.stroke();
	ctx.restore();

	// Ground contact shadow
	ctx.fillStyle = "rgba(2, 6, 23, 0.52)";
	ctx.beginPath();
	ctx.ellipse(x, y + r * 0.78, r * 1.05, r * 0.46, 0, 0, TAU);
	ctx.fill();

	// Invulnerability flicker
	const flicker =
		player.invulnTimer > 0 && Math.floor(clock * 20) % 2 === 0 ? 0.55 : 1;

	ctx.save();
	ctx.globalAlpha = flicker;
	ctx.translate(x, y);
	ctx.rotate(facingAngle);

	// Double-layered flowing arcane ranger cloak streaming behind
	const capeFlutter = Math.sin(player.walkCycle * 1.6) * 4.5;
	ctx.fillStyle = "#0f172a";
	ctx.strokeStyle = "#38bdf8";
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	ctx.moveTo(-r * 0.1, -r * 0.9);
	ctx.quadraticCurveTo(-r * 0.95, -r * 0.95, -r * 1.55, -r * 0.55 + capeFlutter);
	ctx.lineTo(-r * 1.2, capeFlutter * 0.4);
	ctx.lineTo(-r * 1.55, r * 0.55 + capeFlutter);
	ctx.quadraticCurveTo(-r * 0.95, r * 0.95, -r * 0.1, r * 0.9);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	// Armored shoulder pauldrons & dark indigo tunic
	ctx.fillStyle = player.hurtFlash > 0 ? "#be123c" : "#1e3a8a";
	ctx.strokeStyle = player.hurtFlash > 0 ? "#fecdd3" : "#7dd3fc";
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.ellipse(-r * 0.05, 0, r * 0.85, r * 1.05, 0, 0, TAU);
	ctx.fill();
	ctx.stroke();

	// Floating runic staff held on right flank
	const staffBob = Math.sin(clock * 6) * 1.6;
	ctx.strokeStyle = "#94a3b8";
	ctx.lineWidth = 2.4;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(-r * 0.3, r * 0.82);
	ctx.lineTo(r * 1.15, r * 0.62 + staffBob);
	ctx.stroke();

	ctx.fillStyle = "#67e8f9";
	ctx.shadowColor = "#38bdf8";
	ctx.shadowBlur = 10;
	ctx.beginPath();
	ctx.arc(r * 1.22, r * 0.6 + staffBob, 3.6, 0, TAU);
	ctx.fill();
	ctx.shadowBlur = 0;

	// Hooded arcane helm & glowing twin cyan visor eyes
	ctx.fillStyle = player.hurtFlash > 0 ? "#f43f5e" : "#0f172a";
	ctx.strokeStyle = "#bae6fd";
	ctx.lineWidth = 1.6;
	ctx.beginPath();
	ctx.arc(r * 0.12, 0, r * 0.66, 0, TAU);
	ctx.fill();
	ctx.stroke();

	// Hood trim highlight
	ctx.fillStyle = "#38bdf8";
	ctx.shadowColor = "#38bdf8";
	ctx.shadowBlur = 8;
	ctx.beginPath();
	ctx.ellipse(r * 0.44, -r * 0.22, 2.5, 1.5, 0.2, 0, TAU);
	ctx.ellipse(r * 0.44, r * 0.22, 2.5, 1.5, -0.2, 0, TAU);
	ctx.fill();
	ctx.restore();

	// Crisp under-hero HP bar (classic Vampire Survivors readability!)
	const bw = 38;
	const bh = 4.5;
	const bx = x - bw * 0.5;
	const by = y + r + 9;
	const ratio = clamp(player.hp / Math.max(1, player.maxHp), 0, 1);

	ctx.fillStyle = "rgba(2, 6, 23, 0.88)";
	ctx.beginPath();
	ctx.roundRect(bx - 1.5, by - 1.5, bw + 3, bh + 3, 3);
	ctx.fill();

	ctx.fillStyle =
		ratio > 0.5 ? "#34d399" : ratio > 0.25 ? "#fbbf24" : "#f43f5e";
	if (ratio > 0) {
		ctx.beginPath();
		ctx.roundRect(bx, by, bw * ratio, bh, 2);
		ctx.fill();
	}
}

export function renderSurvivalWorld(input: RenderWorldInput): void {
	const {
		ctx,
		width,
		height,
		dpr,
		clock,
		camX,
		camY,
		shakeX,
		shakeY,
		player,
		magnetRadius,
		enemies,
		projectiles,
		pools,
		lightnings,
		novas,
		gems,
		pickups,
		particles,
		texts,
		blades,
		stick,
	} = input;

	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	const viewX = camX + shakeX;
	const viewY = camY + shakeY;

	// 1. Infinite seamless stone courtyard floor
	const tile = getFloorTile();
	const pattern = ctx.createPattern(tile, "repeat");
	ctx.save();
	ctx.translate(-viewX, -viewY);
	if (pattern) {
		ctx.fillStyle = pattern;
		ctx.fillRect(viewX - 2, viewY - 2, width + 4, height + 4);
	} else {
		ctx.fillStyle = "#0b1220";
		ctx.fillRect(viewX, viewY, width, height);
	}

	// Decorative glowing sanctuary braziers scattered deterministically in world space
	const cellSpan = 520;
	const minCellX = Math.floor((viewX - 100) / cellSpan);
	const maxCellX = Math.ceil((viewX + width + 100) / cellSpan);
	const minCellY = Math.floor((viewY - 100) / cellSpan);
	const maxCellY = Math.ceil((viewY + height + 100) / cellSpan);
	for (let cy = minCellY; cy <= maxCellY; cy += 1) {
		for (let cx = minCellX; cx <= maxCellX; cx += 1) {
			if ((cx + cy) % 2 !== 0) continue;
			const lx = cx * cellSpan + hash2(cx + 31, cy + 17) * 260;
			const ly = cy * cellSpan + hash2(cx + 71, cy + 53) * 260;
			const flicker = 0.78 + 0.22 * Math.sin(clock * 4 + cx * 3 + cy);
			const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 52);
			g.addColorStop(0, `rgba(251, 191, 36, ${(0.18 * flicker).toFixed(3)})`);
			g.addColorStop(1, "rgba(251, 191, 36, 0)");
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(lx, ly, 52, 0, TAU);
			ctx.fill();

			ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(lx, ly, 16, 0, TAU);
			ctx.stroke();

			ctx.fillStyle = `rgba(253, 224, 71, ${(0.55 * flicker).toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(lx, ly, 3.2, 0, TAU);
			ctx.fill();
		}
	}

	// Soft hero lantern illumination on floor
	const lantern = ctx.createRadialGradient(
		player.x,
		player.y,
		10,
		player.x,
		player.y,
		260,
	);
	lantern.addColorStop(0, "rgba(56, 189, 248, 0.11)");
	lantern.addColorStop(0.6, "rgba(56, 189, 248, 0.03)");
	lantern.addColorStop(1, "rgba(56, 189, 248, 0)");
	ctx.fillStyle = lantern;
	ctx.beginPath();
	ctx.arc(player.x, player.y, 260, 0, TAU);
	ctx.fill();

	// 2. Blight Flask toxic ground pools
	for (const pool of pools) {
		const fade = clamp(pool.life / Math.min(0.6, pool.maxLife), 0, 1);
		const pulse = 0.94 + 0.06 * Math.sin(clock * 8 + pool.x);
		const r = pool.radius * pulse;
		const g = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, r);
		g.addColorStop(0, `rgba(74, 222, 128, ${(0.34 * fade).toFixed(3)})`);
		g.addColorStop(0.7, `rgba(22, 163, 74, ${(0.22 * fade).toFixed(3)})`);
		g.addColorStop(1, "rgba(22, 163, 74, 0)");
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(pool.x, pool.y, r, 0, TAU);
		ctx.fill();

		ctx.strokeStyle = `rgba(134, 239, 172, ${(0.42 * fade).toFixed(3)})`;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(pool.x, pool.y, r * 0.92, 0, TAU);
		ctx.stroke();
	}

	// 3. Frost Nova expanding shockwave rings
	for (const nova of novas) {
		const a = clamp(nova.life / nova.maxLife, 0, 1);
		ctx.save();
		ctx.strokeStyle = nova.color;
		ctx.globalAlpha = a * 0.85;
		ctx.lineWidth = 3.5 + (1 - a) * 2;
		ctx.beginPath();
		ctx.arc(nova.x, nova.y, nova.radius, 0, TAU);
		ctx.stroke();

		ctx.fillStyle = nova.color;
		ctx.globalAlpha = a * 0.14;
		ctx.beginPath();
		ctx.arc(nova.x, nova.y, nova.radius, 0, TAU);
		ctx.fill();
		ctx.restore();
	}

	// 4. Faceted XP Gems
	for (const gem of gems) {
		if (
			gem.x < viewX - 24 ||
			gem.x > viewX + width + 24 ||
			gem.y < viewY - 24 ||
			gem.y > viewY + height + 24
		) {
			continue;
		}
		const r = gem.tier === 3 ? 7.5 : gem.tier === 2 ? 6.2 : 4.8;
		const fill =
			gem.tier === 3 ? "#fbbf24" : gem.tier === 2 ? "#34d399" : "#38bdf8";
		const glint =
			gem.tier === 3 ? "#fef9c3" : gem.tier === 2 ? "#d1fae5" : "#e0f2fe";
		const bob = Math.sin(clock * 6 + gem.id) * 1.4;

		ctx.save();
		ctx.translate(gem.x, gem.y + bob);
		ctx.fillStyle = fill;
		ctx.beginPath();
		ctx.moveTo(0, -r);
		ctx.lineTo(r * 0.72, 0);
		ctx.lineTo(0, r);
		ctx.lineTo(-r * 0.72, 0);
		ctx.closePath();
		ctx.fill();

		ctx.fillStyle = glint;
		ctx.beginPath();
		ctx.moveTo(0, -r * 0.55);
		ctx.lineTo(r * 0.3, 0);
		ctx.lineTo(0, r * 0.15);
		ctx.lineTo(-r * 0.3, 0);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	// 5. World Pickups (Heart Roast, Magnet Shrine, Golden Treasure Chest)
	for (const pk of pickups) {
		const bob = Math.sin(clock * 5 + pk.id) * 2.5;
		ctx.save();
		ctx.translate(pk.x, pk.y + bob);
		if (pk.kind === "chest") {
			// Shimmering golden chest
			const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
			glow.addColorStop(0, "rgba(250, 204, 21, 0.55)");
			glow.addColorStop(1, "rgba(250, 204, 21, 0)");
			ctx.fillStyle = glow;
			ctx.beginPath();
			ctx.arc(0, 0, 28, 0, TAU);
			ctx.fill();

			ctx.fillStyle = "#b45309";
			ctx.strokeStyle = "#fde047";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.roundRect(-12, -9, 24, 18, 4);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "#fde047";
			ctx.fillRect(-12, -2, 24, 3);
			ctx.fillRect(-2.5, -4, 5, 7);
		} else if (pk.kind === "heart") {
			ctx.fillStyle = "#f43f5e";
			ctx.shadowColor = "#fb7185";
			ctx.shadowBlur = 10;
			ctx.beginPath();
			ctx.arc(-4.5, -2.5, 5, 0, TAU);
			ctx.arc(4.5, -2.5, 5, 0, TAU);
			ctx.moveTo(-9, -0.5);
			ctx.lineTo(0, 9.5);
			ctx.lineTo(9, -0.5);
			ctx.fill();
		} else {
			// Magnet rune
			ctx.strokeStyle = "#60a5fa";
			ctx.lineWidth = 3.2;
			ctx.shadowColor = "#38bdf8";
			ctx.shadowBlur = 10;
			ctx.beginPath();
			ctx.arc(0, 0, 8.5, Math.PI, 0, false);
			ctx.lineTo(8.5, 7);
			ctx.moveTo(-8.5, 0);
			ctx.lineTo(-8.5, 7);
			ctx.stroke();
		}
		ctx.restore();
	}

	// 6. Enemies (sorted gently by Y for crisp visual stacking)
	for (const enemy of enemies) {
		if (
			enemy.x < viewX - 60 ||
			enemy.x > viewX + width + 60 ||
			enemy.y < viewY - 60 ||
			enemy.y > viewY + height + 60
		) {
			continue;
		}
		drawEnemy(ctx, enemy, clock);
	}

	// 7. Hero
	drawPlayerHero(ctx, player, magnetRadius, clock);

	// 8. Orbiting Solar Blades
	for (const blade of blades) {
		ctx.save();
		ctx.translate(blade.x, blade.y);
		ctx.rotate(blade.angle + Math.PI * 0.5);
		ctx.shadowColor = "#f59e0b";
		ctx.shadowBlur = 12;
		ctx.fillStyle = "#fde047";
		ctx.beginPath();
		ctx.moveTo(0, -13);
		ctx.quadraticCurveTo(10, -4, 4, 10);
		ctx.lineTo(-2, 4);
		ctx.quadraticCurveTo(3, -3, 0, -13);
		ctx.closePath();
		ctx.fill();

		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(0, -5, 2.4, 0, TAU);
		ctx.fill();
		ctx.restore();
	}

	// 9. Projectiles (Arc Bolts, Phantom Daggers, Arcing Blight Flasks, Enemy Orbs)
	for (const proj of projectiles) {
		ctx.save();
		if (proj.kind === "enemyOrb") {
			// High-visibility dodgeable hostile plasma orb
			ctx.fillStyle = "#020617";
			ctx.beginPath();
			ctx.arc(proj.x, proj.y, proj.radius + 2.2, 0, TAU);
			ctx.fill();

			ctx.fillStyle = proj.color;
			ctx.shadowColor = proj.color;
			ctx.shadowBlur = 10;
			ctx.beginPath();
			ctx.arc(proj.x, proj.y, proj.radius, 0, TAU);
			ctx.fill();

			ctx.fillStyle = "#ffffff";
			ctx.beginPath();
			ctx.arc(proj.x, proj.y, proj.radius * 0.42, 0, TAU);
			ctx.fill();
		} else if (proj.kind === "flask") {
			const progress = 1 - clamp(proj.life / proj.maxLife, 0, 1);
			const arcHeight = Math.sin(progress * Math.PI) * 44;
			ctx.fillStyle = "rgba(2, 6, 23, 0.35)";
			ctx.beginPath();
			ctx.ellipse(proj.x, proj.y + 4, 6, 3, 0, 0, TAU);
			ctx.fill();

			ctx.translate(proj.x, proj.y - arcHeight);
			ctx.rotate(clock * 11);
			ctx.fillStyle = "#4ade80";
			ctx.strokeStyle = "#dcfce7";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(0, 0, 6.5, 0, TAU);
			ctx.fill();
			ctx.stroke();
		} else {
			const a = Math.atan2(proj.vy, proj.vx);
			ctx.translate(proj.x, proj.y);
			ctx.rotate(a);
			ctx.shadowColor = proj.color;
			ctx.shadowBlur = 10;
			ctx.fillStyle = proj.color;

			if (proj.kind === "dagger") {
				ctx.beginPath();
				ctx.moveTo(12, 0);
				ctx.lineTo(-6, -4);
				ctx.lineTo(-3, 0);
				ctx.lineTo(-6, 4);
				ctx.closePath();
				ctx.fill();
			} else {
				ctx.beginPath();
				ctx.ellipse(0, 0, 9.5, 3.6, 0, 0, TAU);
				ctx.fill();
				ctx.fillStyle = "#ffffff";
				ctx.beginPath();
				ctx.ellipse(2, 0, 4.5, 1.8, 0, 0, TAU);
				ctx.fill();
			}
		}
		ctx.restore();
	}

	// 10. Jagged Chain Lightning Arcs
	for (const bolt of lightnings) {
		if (bolt.points.length < 2) continue;
		const a = clamp(bolt.life / bolt.maxLife, 0, 1);
		ctx.save();
		ctx.lineCap = "round";
		ctx.lineJoin = "round";

		ctx.strokeStyle = `rgba(167, 139, 250, ${(a * 0.65).toFixed(3)})`;
		ctx.lineWidth = 6 * a;
		ctx.beginPath();
		ctx.moveTo(bolt.points[0].x, bolt.points[0].y);
		for (let i = 1; i < bolt.points.length; i += 1) {
			ctx.lineTo(bolt.points[i].x, bolt.points[i].y);
		}
		ctx.stroke();

		ctx.strokeStyle = `rgba(245, 243, 255, ${a.toFixed(3)})`;
		ctx.lineWidth = 2.2 * a;
		ctx.stroke();
		ctx.restore();
	}

	// 11. Particles
	for (const pt of particles) {
		const a = clamp(pt.life / pt.maxLife, 0, 1);
		ctx.globalAlpha = a;
		ctx.fillStyle = pt.color;
		ctx.beginPath();
		ctx.arc(pt.x, pt.y, pt.radius * (0.4 + 0.6 * a), 0, TAU);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	// 12. Floating Damage & Heal Numbers
	for (const ft of texts) {
		const a = clamp(ft.life / ft.maxLife, 0, 1);
		ctx.save();
		ctx.globalAlpha = a;
		ctx.font = ft.crit
			? "800 14px ui-monospace, SFMono-Regular, monospace"
			: "700 11px ui-monospace, SFMono-Regular, monospace";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.strokeStyle = "#020617";
		ctx.lineWidth = 3;
		ctx.strokeText(ft.text, ft.x, ft.y);
		ctx.fillStyle = ft.color;
		ctx.fillText(ft.text, ft.x, ft.y);
		ctx.restore();
	}

	ctx.restore(); // Exit world-space camera transform

	// 13. Moody screen-space vignette + red hurt flash
	const vig = ctx.createRadialGradient(
		width * 0.5,
		height * 0.5,
		Math.min(width, height) * 0.34,
		width * 0.5,
		height * 0.5,
		Math.max(width, height) * 0.72,
	);
	vig.addColorStop(0, "rgba(2, 6, 23, 0)");
	vig.addColorStop(1, "rgba(2, 6, 23, 0.52)");
	ctx.fillStyle = vig;
	ctx.fillRect(0, 0, width, height);

	if (player.hurtFlash > 0.01) {
		const hurtVig = ctx.createRadialGradient(
			width * 0.5,
			height * 0.5,
			Math.min(width, height) * 0.22,
			width * 0.5,
			height * 0.5,
			Math.max(width, height) * 0.68,
		);
		hurtVig.addColorStop(0, "rgba(244, 63, 94, 0)");
		hurtVig.addColorStop(
			1,
			`rgba(225, 29, 72, ${(player.hurtFlash * 0.44).toFixed(3)})`,
		);
		ctx.fillStyle = hurtVig;
		ctx.fillRect(0, 0, width, height);
	}

	// 14. Offscreen Boss & Golden Chest pointer arrows
	const targets: Array<{ x: number; y: number; color: string }> = [];
	for (const e of enemies) {
		if (e.kind === "boss") targets.push({ x: e.x, y: e.y, color: "#fb7185" });
	}
	for (const pk of pickups) {
		if (pk.kind === "chest") targets.push({ x: pk.x, y: pk.y, color: "#fde047" });
	}
	for (const t of targets) {
		const sx = t.x - viewX;
		const sy = t.y - viewY;
		if (sx >= 24 && sx <= width - 24 && sy >= 24 && sy <= height - 24) continue;
		const ang = Math.atan2(sy - height * 0.5, sx - width * 0.5);
		const ex = clamp(width * 0.5 + Math.cos(ang) * (width * 0.44), 24, width - 24);
		const ey = clamp(height * 0.5 + Math.sin(ang) * (height * 0.42), 52, height - 28);
		ctx.save();
		ctx.translate(ex, ey);
		ctx.rotate(ang);
		ctx.fillStyle = t.color;
		ctx.beginPath();
		ctx.moveTo(9, 0);
		ctx.lineTo(-5, -5.5);
		ctx.lineTo(-5, 5.5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	// 15. Floating virtual touch thumbstick visual
	if (stick.active) {
		const dx = stick.curX - stick.originX;
		const dy = stick.curY - stick.originY;
		const dist = Math.hypot(dx, dy);
		const clampedDist = Math.min(dist, stick.maxRadius);
		const kx =
			stick.originX + (dist > 0.01 ? (dx / dist) * clampedDist : 0);
		const ky =
			stick.originY + (dist > 0.01 ? (dy / dist) * clampedDist : 0);

		ctx.save();
		ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
		ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(stick.originX, stick.originY, stick.maxRadius, 0, TAU);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
		ctx.strokeStyle = "rgba(186, 230, 253, 0.85)";
		ctx.lineWidth = 1.8;
		ctx.beginPath();
		ctx.arc(kx, ky, 18, 0, TAU);
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}
}
