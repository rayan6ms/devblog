import { type SpriteFrameSet, getSurvivalAtlas } from "./sprites";
import {
	type EnemyState,
	type FloatingText,
	type GroundPool,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PlayerState,
	type Projectile,
	type ScorchMark,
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
	mode: "touch" | "mouse";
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
	scorches: ScorchMark[];
	texts: FloatingText[];
	blades: BladePos[];
	stick: TouchStickVisual;
};

type SceneryProp = {
	kind: "brazier" | "pillar" | "gravestone" | "rubble";
	x: number;
	y: number;
	seed: number;
};

type DrawEntry = {
	footY: number;
	draw: () => void;
};

// Curated starting courtyard landmarks so the opening frame & intro look framed like a real gothic arena
const SANCTUARY_LANDMARKS: readonly SceneryProp[] = [
	{ kind: "brazier", x: -136, y: -60, seed: 0.17 },
	{ kind: "brazier", x: 138, y: -56, seed: 0.63 },
	{ kind: "brazier", x: -305, y: -118, seed: 0.29 },
	{ kind: "brazier", x: 308, y: -112, seed: 0.84 },
	{ kind: "pillar", x: -168, y: 108, seed: 0.31 },
	{ kind: "pillar", x: 324, y: 92, seed: 0.52 },
	{ kind: "gravestone", x: 168, y: 98, seed: 0.82 },
	{ kind: "gravestone", x: -292, y: 104, seed: 0.41 },
	{ kind: "rubble", x: 76, y: 128, seed: 0.44 },
	{ kind: "rubble", x: -84, y: -132, seed: 0.71 },
];

let cachedFloor2x: HTMLCanvasElement | null = null;

function hash2(x: number, y: number): number {
	let n = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

function getCrispFloorTile(): HTMLCanvasElement {
	if (cachedFloor2x) return cachedFloor2x;
	const atlas = getSurvivalAtlas();
	const src = atlas.floorTile;
	const scale = 2;
	const c = document.createElement("canvas");
	c.width = src.width * scale;
	c.height = src.height * scale;
	const ctx = c.getContext("2d");
	if (ctx) {
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(src, 0, 0, c.width, c.height);
	}
	cachedFloor2x = c;
	return c;
}

function drawPixelSprite(
	ctx: CanvasRenderingContext2D,
	sprite: HTMLCanvasElement,
	cx: number,
	cy: number,
	scale: number,
	flipX = false,
	rotation = 0,
): void {
	const w = Math.round(sprite.width * scale);
	const h = Math.round(sprite.height * scale);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.translate(Math.round(cx), Math.round(cy));
	if (rotation !== 0) ctx.rotate(rotation);
	if (flipX) ctx.scale(-1, 1);
	ctx.drawImage(sprite, Math.round(-w * 0.5), Math.round(-h * 0.5), w, h);
	ctx.restore();
}

function pickFrame(
	set: SpriteFrameSet,
	frameIndex: number,
	flash: boolean,
	chilled: boolean,
): HTMLCanvasElement {
	const idx = frameIndex % set.frames.length;
	if (flash) return set.flashFrames[idx];
	if (chilled) return set.chillFrames[idx];
	return set.frames[idx];
}

function collectVisibleScenery(
	viewX: number,
	viewY: number,
	width: number,
	height: number,
): SceneryProp[] {
	const props: SceneryProp[] = [];

	// Include curated starting courtyard landmarks when in view
	for (const lm of SANCTUARY_LANDMARKS) {
		if (
			lm.x >= viewX - 120 &&
			lm.x <= viewX + width + 120 &&
			lm.y >= viewY - 120 &&
			lm.y <= viewY + height + 120
		) {
			props.push(lm);
		}
	}

	const span = 350;
	const minCX = Math.floor((viewX - 120) / span);
	const maxCX = Math.ceil((viewX + width + 120) / span);
	const minCY = Math.floor((viewY - 120) / span);
	const maxCY = Math.ceil((viewY + height + 120) / span);

	for (let cy = minCY; cy <= maxCY; cy += 1) {
		for (let cx = minCX; cx <= maxCX; cx += 1) {
			const h1 = hash2(cx * 3 + 11, cy * 5 + 29);
			if (h1 < 0.18) continue;

			const px = cx * span + 58 + hash2(cx + 43, cy + 71) * (span - 116);
			const py = cy * span + 58 + hash2(cx + 97, cy + 19) * (span - 116);

			// Keep immediate hero spawn plaza clean (handled by SANCTUARY_LANDMARKS)
			if (px * px + py * py < 370 * 370) continue;

			let kind: SceneryProp["kind"];
			if (h1 > 0.76) {
				kind = "brazier";
			} else if (h1 > 0.56) {
				kind = "pillar";
			} else if (h1 > 0.34) {
				kind = "gravestone";
			} else {
				kind = "rubble";
			}

			props.push({ kind, x: px, y: py, seed: h1 });
		}
	}
	return props;
}

function drawSanctuaryFloorMosaics(
	ctx: CanvasRenderingContext2D,
	viewX: number,
	viewY: number,
	width: number,
	height: number,
): void {
	// Subtle weathered stone courtyard medallions embedded flat in the flagstones
	const drawMedallion = (mx: number, my: number, radius: number) => {
		ctx.save();
		ctx.translate(Math.round(mx), Math.round(my));
		ctx.strokeStyle = "rgba(186, 174, 152, 0.08)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(0, 0, radius, 0, TAU);
		ctx.stroke();

		ctx.strokeStyle = "rgba(10, 8, 16, 0.36)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(0, 0, radius - 3, 0, TAU);
		ctx.stroke();

		ctx.strokeStyle = "rgba(186, 174, 152, 0.06)";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(0, 0, radius * 0.62, 0, TAU);
		ctx.stroke();

		// 4 weathered compass stone seams
		for (let i = 0; i < 4; i += 1) {
			const a = (i * Math.PI) / 2;
			ctx.beginPath();
			ctx.moveTo(Math.cos(a) * radius * 0.62, Math.sin(a) * radius * 0.62);
			ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
			ctx.stroke();
		}
		ctx.restore();
	};

	// Central starting courtyard stone seal at (0, 0)
	if (viewX < 120 && viewX + width > -120 && viewY < 120 && viewY + height > -120) {
		drawMedallion(0, 0, 74);
	}

	const span = 820;
	const minCX = Math.floor((viewX - 100) / span);
	const maxCX = Math.ceil((viewX + width + 100) / span);
	const minCY = Math.floor((viewY - 100) / span);
	const maxCY = Math.ceil((viewY + height + 100) / span);
	for (let cy = minCY; cy <= maxCY; cy += 1) {
		for (let cx = minCX; cx <= maxCX; cx += 1) {
			if (cx === 0 && cy === 0) continue;
			const h = hash2(cx * 19 + 3, cy * 23 + 7);
			if (h < 0.48) continue;
			const mx = cx * span + (h - 0.5) * 260;
			const my = cy * span + (hash2(cx + 5, cy + 17) - 0.5) * 260;
			drawMedallion(mx, my, 58 + (h - 0.48) * 32);
		}
	}
}

function drawSceneryProp(
	ctx: CanvasRenderingContext2D,
	prop: SceneryProp,
	clock: number,
): void {
	const atlas = getSurvivalAtlas();
	const { x, y, kind, seed } = prop;

	if (kind === "brazier") {
		const frame = Math.floor(clock * 7.5 + seed * 12) % atlas.brazier.length;
		// Ground contact shadow
		ctx.fillStyle = "rgba(8, 6, 12, 0.56)";
		ctx.beginPath();
		ctx.ellipse(x, y + 20, 15, 6, 0, 0, TAU);
		ctx.fill();

		drawPixelSprite(ctx, atlas.brazier[frame], x, y, 2.5);

		// Tiny rising pixel embers above flame
		ctx.fillStyle = "#f7c448";
		for (let i = 0; i < 2; i += 1) {
			const phase = (clock * 0.9 + seed * 5 + i * 0.5) % 1;
			const ex = Math.round(x + Math.sin(clock * 4 + i * 3 + seed * 9) * 4);
			const ey = Math.round(y - 18 - phase * 20);
			ctx.globalAlpha = (1 - phase) * 0.85;
			ctx.fillRect(ex, ey, 2, 2);
		}
		ctx.globalAlpha = 1;
	} else if (kind === "pillar") {
		ctx.fillStyle = "rgba(8, 6, 12, 0.58)";
		ctx.beginPath();
		ctx.ellipse(x, y + 28, 22, 8, 0, 0, TAU);
		ctx.fill();

		drawPixelSprite(ctx, atlas.pillar, x, y, 2.4, seed > 0.66);
	} else if (kind === "gravestone") {
		ctx.fillStyle = "rgba(8, 6, 12, 0.52)";
		ctx.beginPath();
		ctx.ellipse(x, y + 17, 17, 6, 0, 0, TAU);
		ctx.fill();

		drawPixelSprite(ctx, atlas.gravestone, x, y, 2.4, seed > 0.45);
	} else {
		ctx.fillStyle = "rgba(8, 6, 12, 0.38)";
		ctx.beginPath();
		ctx.ellipse(x, y + 7, 15, 5, 0, 0, TAU);
		ctx.fill();

		drawPixelSprite(ctx, atlas.rubble, x, y, 2.3, seed > 0.25);
	}
}

function drawEnemyEntity(
	ctx: CanvasRenderingContext2D,
	enemy: EnemyState,
	playerX: number,
	clock: number,
): void {
	const atlas = getSurvivalAtlas();
	const { x, y, radius: r, kind } = enemy;
	const flash = enemy.hitFlash > 0;
	const chilled = enemy.chillTimer > 0;
	const eliteScale = enemy.elite ? 1.2 : 1;

	const frameRate =
		kind === "swarmer"
			? 10
			: kind === "charger"
				? 9
				: kind === "boss"
					? 4
					: 5.5;
	const frameIdx = Math.floor(clock * frameRate + enemy.animPhase) % 2;

	const faceVx = Math.abs(enemy.vx) > 6 ? enemy.vx : playerX - enemy.x;
	const flipX = faceVx < 0;

	// Ground contact shadow
	const shadowY = y + r * 0.82;
	ctx.fillStyle = "rgba(8, 6, 12, 0.54)";
	ctx.beginPath();
	ctx.ellipse(x, shadowY, r * 0.92, r * 0.4, 0, 0, TAU);
	ctx.fill();

	// Elite tarnished-gold ring / Boss crimson ritual circle
	if (kind === "boss") {
		ctx.save();
		ctx.translate(x, y + 4);
		ctx.rotate(clock * 0.9);
		ctx.strokeStyle = "rgba(217, 72, 91, 0.68)";
		ctx.lineWidth = 2;
		ctx.setLineDash([8, 6]);
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.28, 0, TAU);
		ctx.stroke();

		ctx.strokeStyle = "rgba(229, 184, 92, 0.45)";
		ctx.lineWidth = 1.2;
		ctx.setLineDash([]);
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.06, 0, TAU);
		ctx.stroke();
		ctx.restore();
	} else if (enemy.elite) {
		ctx.save();
		ctx.strokeStyle = "rgba(229, 184, 92, 0.78)";
		ctx.lineWidth = 1.8;
		ctx.beginPath();
		ctx.ellipse(
			x,
			shadowY - 1,
			r * (1.18 + 0.05 * Math.sin(clock * 6)),
			r * 0.54,
			0,
			0,
			TAU,
		);
		ctx.stroke();
		ctx.restore();
	}

	// Charger dash telegraph (crisp amber danger lane)
	if (kind === "charger" && enemy.telegraphTimer > 0) {
		ctx.save();
		ctx.strokeStyle = "rgba(235, 138, 68, 0.82)";
		ctx.lineWidth = 2.5;
		ctx.setLineDash([6, 5]);
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + enemy.dashDirX * 165, y + enemy.dashDirY * 165);
		ctx.stroke();
		ctx.restore();
	}

	// Spitter casting windup glow
	if (kind === "spitter" && enemy.telegraphTimer > 0) {
		ctx.save();
		ctx.strokeStyle = "rgba(128, 224, 114, 0.78)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(x, y, r * 1.2, 0, TAU);
		ctx.stroke();
		ctx.restore();
	}

	let set: SpriteFrameSet;
	let scale: number;
	let bobY = 0;

	if (kind === "swarmer") {
		set = atlas.swarmer;
		scale = 2.15 * eliteScale;
		bobY = Math.sin(clock * 11 + enemy.animPhase) * 3 - 4;
	} else if (kind === "ghoul") {
		set = atlas.ghoul;
		scale = 2.25 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 7 + enemy.animPhase)) * -2;
	} else if (kind === "charger") {
		set = atlas.charger;
		scale = 2.45 * eliteScale;
		bobY =
			enemy.dashTime > 0
				? -2
				: Math.abs(Math.sin(clock * 11 + enemy.animPhase)) * -2;
	} else if (kind === "spitter") {
		set = atlas.spitter;
		scale = 2.3 * eliteScale;
		bobY = Math.sin(clock * 5 + enemy.animPhase) * 2 - 2;
	} else if (kind === "golem") {
		set = atlas.golem;
		scale = 2.65 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 4.5 + enemy.animPhase)) * -1.8;
	} else {
		set = atlas.boss;
		scale = 3.25;
		bobY = Math.sin(clock * 3.8 + enemy.animPhase) * 3.5 - 4;
	}

	const sprite = pickFrame(set, frameIdx, flash, chilled);
	drawPixelSprite(ctx, sprite, x, y + bobY, scale, flipX);

	// Crisp pixel-bordered mini HP bar above wounded non-boss enemies
	if (enemy.hp < enemy.maxHp && kind !== "boss") {
		const bw = Math.max(22, Math.round(r * 1.8));
		const bh = 3;
		const bx = Math.round(x - bw * 0.5);
		const by = Math.round(y - set.height * scale * 0.5 - 7);
		ctx.fillStyle = "#0b0912";
		ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
		ctx.fillStyle = enemy.elite ? "#e5b85c" : "#d9485b";
		ctx.fillRect(
			bx,
			by,
			Math.round(bw * clamp(enemy.hp / enemy.maxHp, 0, 1)),
			bh,
		);
	}
}

function drawHeroEntity(
	ctx: CanvasRenderingContext2D,
	player: PlayerState,
	magnetRadius: number,
	clock: number,
): void {
	const atlas = getSurvivalAtlas();
	const { x, y, radius: r, facingAngle } = player;

	// Subtle tarnished-gold magnet aura ring
	ctx.save();
	ctx.strokeStyle = "rgba(229, 184, 92, 0.13)";
	ctx.lineWidth = 1;
	ctx.setLineDash([4, 8]);
	ctx.beginPath();
	ctx.arc(x, y + 6, magnetRadius, 0, TAU);
	ctx.stroke();
	ctx.restore();

	// Crisp subtle golden footing halo so Hero ALWAYS reads cleanly inside dense swarms!
	const footHalo = ctx.createRadialGradient(x, y + 12, 4, x, y + 12, 26);
	footHalo.addColorStop(0, "rgba(229, 184, 92, 0.24)");
	footHalo.addColorStop(1, "rgba(229, 184, 92, 0)");
	ctx.fillStyle = footHalo;
	ctx.beginPath();
	ctx.arc(x, y + 12, 26, 0, TAU);
	ctx.fill();

	// Crisp ground shadow (subtle pulse during stride lift)
	const speed = Math.hypot(player.vx, player.vy);
	const isMoving = speed > 14;
	const walkPhase = Math.floor(player.walkCycle * 1.15) % 4;
	const frameIdx = isMoving ? ([1, 2, 3, 2][walkPhase] ?? 0) : 0;
	const strideLift = isMoving
		? Math.abs(Math.sin(player.walkCycle * 1.85))
		: 0;
	const bobY = isMoving ? -strideLift * 3.0 : Math.sin(clock * 2.8) * 0.6;
	const flipX = player.facingX < 0;
	const shadowScale = 1 - strideLift * 0.12;

	ctx.fillStyle = "rgba(8, 6, 12, 0.58)";
	ctx.beginPath();
	ctx.ellipse(
		x,
		y + r * 0.96,
		r * 1.04 * shadowScale,
		r * 0.44 * shadowScale,
		0,
		0,
		TAU,
	);
	ctx.fill();

	// Subtle directional foot chevron when actively moving so heading reads cleanly
	if (isMoving) {
		const dirX = Math.cos(facingAngle);
		const dirY = Math.sin(facingAngle);
		ctx.save();
		ctx.translate(x + dirX * (r + 12), y + 8 + dirY * (r + 10));
		ctx.rotate(facingAngle);
		ctx.fillStyle = "rgba(229, 184, 92, 0.46)";
		ctx.beginPath();
		ctx.moveTo(5, 0);
		ctx.lineTo(-3, -3.5);
		ctx.lineTo(-1.5, 0);
		ctx.lineTo(-3, 3.5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	const flicker =
		player.invulnTimer > 0 && Math.floor(clock * 20) % 2 === 0 ? 0.52 : 1;

	ctx.save();
	ctx.globalAlpha = flicker;
	const heroSprite = pickFrame(
		atlas.hero,
		frameIdx,
		player.hurtFlash > 0.55,
		false,
	);
	drawPixelSprite(
		ctx,
		heroSprite,
		x,
		y - 4 + bobY,
		2.55,
		flipX,
		player.leanAngle,
	);
	ctx.restore();
}

function drawHeroHpBar(ctx: CanvasRenderingContext2D, player: PlayerState): void {
	// Crisp gothic-bordered under-hero HP bar (drawn post-Y-sort so swarms never hide it!)
	const bw = 40;
	const bh = 4;
	const bx = Math.round(player.x - bw * 0.5);
	const by = Math.round(player.y + player.radius + 11);
	const ratio = clamp(player.hp / Math.max(1, player.maxHp), 0, 1);

	ctx.fillStyle = "#0b0912";
	ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
	ctx.fillStyle = "#2b2536";
	ctx.fillRect(bx, by, bw, bh);

	ctx.fillStyle =
		ratio > 0.5 ? "#5ec49b" : ratio > 0.25 ? "#e5b85c" : "#d9485b";
	if (ratio > 0) {
		ctx.fillRect(bx, by, Math.max(1, Math.round(bw * ratio)), bh);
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
		scorches,
		texts,
		blades,
		stick,
	} = input;

	const atlas = getSurvivalAtlas();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	const viewX = camX + shakeX;
	const viewY = camY + shakeY;

	// 1. Crisp 2x pixel-art gothic ashlar masonry floor (512x512 world repeat)
	const floorTile = getCrispFloorTile();
	const pattern = ctx.createPattern(floorTile, "repeat");
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.translate(-Math.round(viewX), -Math.round(viewY));
	if (pattern) {
		ctx.fillStyle = pattern;
		ctx.fillRect(
			Math.floor(viewX) - 2,
			Math.floor(viewY) - 2,
			width + 4,
			height + 4,
		);
	} else {
		ctx.fillStyle = "#16141f";
		ctx.fillRect(viewX, viewY, width, height);
	}

	// 1b. Carved weathered sanctuary stone floor medallions
	drawSanctuaryFloorMosaics(ctx, viewX, viewY, width, height);

	// 2. Collect visible gothic scenery props & cast rich two-stage torchlight on flagstones
	const scenery = collectVisibleScenery(viewX, viewY, width, height);
	for (const prop of scenery) {
		if (prop.kind !== "brazier") continue;
		const flicker =
			0.86 +
			0.09 * Math.sin(clock * 7.2 + prop.seed * 40) +
			0.05 * Math.sin(clock * 15.3 + prop.seed * 17);
		const outerR = 130 * flicker;
		const g = ctx.createRadialGradient(
			prop.x,
			prop.y - 6,
			6,
			prop.x,
			prop.y - 6,
			outerR,
		);
		g.addColorStop(0, `rgba(250, 186, 82, ${(0.28 * flicker).toFixed(3)})`);
		g.addColorStop(0.42, `rgba(224, 118, 46, ${(0.13 * flicker).toFixed(3)})`);
		g.addColorStop(1, "rgba(217, 108, 44, 0)");
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(prop.x, prop.y - 6, outerR, 0, TAU);
		ctx.fill();
	}

	// Warm lantern illumination around the Hunter
	const lantern = ctx.createRadialGradient(
		player.x,
		player.y,
		10,
		player.x,
		player.y,
		235,
	);
	lantern.addColorStop(0, "rgba(245, 212, 140, 0.14)");
	lantern.addColorStop(0.55, "rgba(186, 150, 106, 0.05)");
	lantern.addColorStop(1, "rgba(186, 150, 106, 0)");
	ctx.fillStyle = lantern;
	ctx.beginPath();
	ctx.arc(player.x, player.y, 235, 0, TAU);
	ctx.fill();

	// 3. Fading ash / ember ground marks from fallen monsters
	for (const mark of scorches) {
		if (
			mark.x < viewX - 40 ||
			mark.x > viewX + width + 40 ||
			mark.y < viewY - 40 ||
			mark.y > viewY + height + 40
		) {
			continue;
		}
		const a = clamp(mark.life / mark.maxLife, 0, 1) * 0.44;
		ctx.save();
		ctx.globalAlpha = a;
		ctx.fillStyle = mark.color;
		const rx = Math.round(mark.radius);
		const ry = Math.round(mark.radius * 0.55);
		ctx.fillRect(
			Math.round(mark.x - rx),
			Math.round(mark.y - ry),
			rx * 2,
			ry * 2,
		);
		ctx.fillRect(
			Math.round(mark.x - rx * 0.6),
			Math.round(mark.y - ry * 1.35),
			Math.round(rx * 1.2),
			Math.round(ry * 2.7),
		);
		ctx.restore();
	}

	// 4. Blight Flask alchemical plague pools
	for (const pool of pools) {
		const fade = clamp(pool.life / Math.min(0.7, pool.maxLife), 0, 1);
		const pulse = 0.96 + 0.04 * Math.sin(clock * 6 + pool.x);
		const r = pool.radius * pulse;
		const g = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, r);
		g.addColorStop(0, `rgba(98, 201, 107, ${(0.34 * fade).toFixed(3)})`);
		g.addColorStop(0.72, `rgba(42, 112, 58, ${(0.24 * fade).toFixed(3)})`);
		g.addColorStop(1, "rgba(24, 66, 36, 0)");
		ctx.fillStyle = g;
		ctx.beginPath();
		ctx.arc(pool.x, pool.y, r, 0, TAU);
		ctx.fill();

		ctx.save();
		ctx.strokeStyle = `rgba(141, 240, 108, ${(0.48 * fade).toFixed(3)})`;
		ctx.lineWidth = 1.5;
		ctx.setLineDash([6, 4]);
		ctx.beginPath();
		ctx.arc(pool.x, pool.y, r * 0.9, 0, TAU);
		ctx.stroke();

		ctx.fillStyle = `rgba(211, 247, 214, ${(0.55 * fade).toFixed(3)})`;
		for (let b = 0; b < 4; b += 1) {
			const ang = b * 1.57 + clock * 0.9 + pool.x;
			const dist = r * (0.28 + 0.44 * ((b * 0.37 + clock * 0.35) % 1));
			const bx = Math.round(pool.x + Math.cos(ang) * dist);
			const by = Math.round(pool.y + Math.sin(ang) * dist);
			ctx.fillRect(bx, by, 3, 3);
		}
		ctx.restore();
	}

	// 5. Frost Nova crystalline pulse rings
	for (const nova of novas) {
		const a = clamp(nova.life / nova.maxLife, 0, 1);
		ctx.save();
		ctx.strokeStyle = "#dff6fc";
		ctx.globalAlpha = a * 0.9;
		ctx.lineWidth = 2.6;
		ctx.beginPath();
		ctx.arc(nova.x, nova.y, nova.radius, 0, TAU);
		ctx.stroke();

		ctx.strokeStyle = nova.color;
		ctx.globalAlpha = a * 0.55;
		ctx.lineWidth = 6;
		ctx.beginPath();
		ctx.arc(nova.x, nova.y, Math.max(2, nova.radius - 4), 0, TAU);
		ctx.stroke();
		ctx.restore();
	}

	// 6. Pixel-Art XP Gems (Sapphire, Emerald, Gold)
	for (const gem of gems) {
		if (
			gem.x < viewX - 24 ||
			gem.x > viewX + width + 24 ||
			gem.y < viewY - 24 ||
			gem.y > viewY + height + 24
		) {
			continue;
		}
		const sprite =
			gem.tier === 3 ? atlas.gem3 : gem.tier === 2 ? atlas.gem2 : atlas.gem1;
		const scale = gem.tier === 3 ? 2.35 : gem.tier === 2 ? 2.05 : 1.85;
		const bob = Math.sin(clock * 6 + gem.id) * 1.8;

		ctx.fillStyle = "rgba(8, 6, 12, 0.42)";
		ctx.beginPath();
		ctx.ellipse(gem.x, gem.y + 8, 5, 2.2, 0, 0, TAU);
		ctx.fill();

		drawPixelSprite(ctx, sprite, gem.x, gem.y + bob, scale);
	}

	// 7. Pixel-Art World Pickups (Heart, Magnet, Golden Chest)
	for (const pk of pickups) {
		const bob = Math.sin(clock * 5 + pk.id) * 2.2;
		ctx.fillStyle = "rgba(8, 6, 12, 0.46)";
		ctx.beginPath();
		ctx.ellipse(pk.x, pk.y + 11, pk.kind === "chest" ? 14 : 8, 4, 0, 0, TAU);
		ctx.fill();

		if (pk.kind === "chest") {
			const pulse = 0.8 + 0.2 * Math.sin(clock * 6);
			const glow = ctx.createRadialGradient(pk.x, pk.y, 2, pk.x, pk.y, 34);
			glow.addColorStop(0, `rgba(229, 184, 92, ${(0.46 * pulse).toFixed(3)})`);
			glow.addColorStop(1, "rgba(229, 184, 92, 0)");
			ctx.fillStyle = glow;
			ctx.beginPath();
			ctx.arc(pk.x, pk.y, 34, 0, TAU);
			ctx.fill();
			drawPixelSprite(ctx, atlas.chest, pk.x, pk.y + bob, 2.45);
		} else if (pk.kind === "heart") {
			drawPixelSprite(ctx, atlas.heart, pk.x, pk.y + bob, 2.35);
		} else {
			drawPixelSprite(ctx, atlas.magnet, pk.x, pk.y + bob, 2.35);
		}
	}

	// 8. Y-Sorted World Actors (Scenery Props + Enemies + Hunter)
	const drawQueue: DrawEntry[] = [];

	for (const prop of scenery) {
		const footOffset =
			prop.kind === "pillar"
				? 26
				: prop.kind === "brazier"
					? 18
					: prop.kind === "gravestone"
						? 15
						: 6;
		drawQueue.push({
			footY: prop.y + footOffset,
			draw: () => drawSceneryProp(ctx, prop, clock),
		});
	}

	for (const enemy of enemies) {
		if (
			enemy.x < viewX - 80 ||
			enemy.x > viewX + width + 80 ||
			enemy.y < viewY - 80 ||
			enemy.y > viewY + height + 80
		) {
			continue;
		}
		drawQueue.push({
			footY: enemy.y + enemy.radius * 0.82,
			draw: () => drawEnemyEntity(ctx, enemy, player.x, clock),
		});
	}

	drawQueue.push({
		footY: player.y + player.radius * 0.96,
		draw: () => drawHeroEntity(ctx, player, magnetRadius, clock),
	});

	drawQueue.sort((a, b) => a.footY - b.footY);
	for (const entry of drawQueue) {
		entry.draw();
	}

	// Always-readable under-hero HP bar above swarms
	drawHeroHpBar(ctx, player);

	// 9. Orbiting Pixel-Art Solar Scythes with crisp golden motion arcs
	for (const blade of blades) {
		const orbitR = Math.hypot(blade.x - player.x, blade.y - player.y);
		if (orbitR > 8) {
			ctx.save();
			ctx.strokeStyle = "rgba(229, 184, 92, 0.36)";
			ctx.lineWidth = 3.5;
			ctx.beginPath();
			ctx.arc(player.x, player.y, orbitR, blade.angle - 0.52, blade.angle - 0.05);
			ctx.stroke();
			ctx.restore();
		}

		drawPixelSprite(
			ctx,
			atlas.scythe,
			blade.x,
			blade.y,
			2.45,
			false,
			blade.angle + clock * 7.5,
		);
	}

	// 10. Crisp Pixel-Outlined Projectiles
	for (const proj of projectiles) {
		ctx.save();
		if (proj.kind === "enemyOrb") {
			const r = proj.radius;
			ctx.fillStyle = "#0b0812";
			ctx.beginPath();
			ctx.arc(proj.x, proj.y, r + 2, 0, TAU);
			ctx.fill();

			ctx.fillStyle = proj.color;
			ctx.beginPath();
			ctx.arc(proj.x, proj.y, r, 0, TAU);
			ctx.fill();

			ctx.fillStyle = "#fff8dc";
			ctx.fillRect(Math.round(proj.x - 2), Math.round(proj.y - 2), 4, 4);
		} else if (proj.kind === "flask") {
			const progress = 1 - clamp(proj.life / proj.maxLife, 0, 1);
			const arcHeight = Math.sin(progress * Math.PI) * 44;
			ctx.fillStyle = "rgba(8, 6, 12, 0.42)";
			ctx.beginPath();
			ctx.ellipse(proj.x, proj.y + 5, 6, 2.8, 0, 0, TAU);
			ctx.fill();

			ctx.translate(Math.round(proj.x), Math.round(proj.y - arcHeight));
			ctx.rotate(clock * 10);
			ctx.fillStyle = "#0b0912";
			ctx.fillRect(-5, -6, 10, 12);
			ctx.fillStyle = "#62c96b";
			ctx.fillRect(-4, -3, 8, 8);
			ctx.fillStyle = "#d3f7d6";
			ctx.fillRect(-2, -1, 3, 3);
			ctx.fillStyle = "#d9a441";
			ctx.fillRect(-2, -6, 4, 3);
		} else {
			const a = Math.atan2(proj.vy, proj.vx);
			ctx.translate(proj.x, proj.y);
			ctx.rotate(a);

			if (proj.kind === "dagger") {
				ctx.fillStyle = "#0c0912";
				ctx.beginPath();
				ctx.moveTo(13, 0);
				ctx.lineTo(-7, -5);
				ctx.lineTo(-4, 0);
				ctx.lineTo(-7, 5);
				ctx.closePath();
				ctx.fill();

				ctx.fillStyle = "#e05263";
				ctx.beginPath();
				ctx.moveTo(10.5, 0);
				ctx.lineTo(-5, -3.2);
				ctx.lineTo(-2.5, 0);
				ctx.lineTo(-5, 3.2);
				ctx.closePath();
				ctx.fill();

				ctx.fillStyle = "#f1ece1";
				ctx.fillRect(0, -1, 7, 2);
			} else {
				ctx.fillStyle = "#0a101c";
				ctx.fillRect(-10, -4, 20, 8);
				ctx.fillStyle = proj.color;
				ctx.fillRect(-8, -2.5, 16, 5);
				ctx.fillStyle = "#f0f9ff";
				ctx.fillRect(-2, -1.5, 8, 3);
			}
		}
		ctx.restore();
	}

	// 11. Jagged Chain Lightning Arcs
	for (const bolt of lightnings) {
		if (bolt.points.length < 2) continue;
		const a = clamp(bolt.life / bolt.maxLife, 0, 1);
		ctx.save();
		ctx.lineCap = "square";
		ctx.lineJoin = "miter";

		ctx.strokeStyle = `rgba(183, 148, 246, ${(a * 0.72).toFixed(3)})`;
		ctx.lineWidth = 5 * a;
		ctx.beginPath();
		ctx.moveTo(bolt.points[0].x, bolt.points[0].y);
		for (let i = 1; i < bolt.points.length; i += 1) {
			ctx.lineTo(bolt.points[i].x, bolt.points[i].y);
		}
		ctx.stroke();

		ctx.strokeStyle = `rgba(247, 242, 255, ${a.toFixed(3)})`;
		ctx.lineWidth = 2 * a;
		ctx.stroke();
		ctx.restore();
	}

	// 12. Crisp Pixel-Square Combat Particles
	for (const pt of particles) {
		const a = clamp(pt.life / pt.maxLife, 0, 1);
		const sz = Math.max(2, Math.round(pt.radius * 1.55 * (0.45 + 0.55 * a)));
		const px = Math.round(pt.x - sz * 0.5);
		const py = Math.round(pt.y - sz * 0.5);
		ctx.globalAlpha = a;
		ctx.fillStyle = "#0b0912";
		ctx.fillRect(px - 1, py - 1, sz + 2, sz + 2);
		ctx.fillStyle = pt.color;
		ctx.fillRect(px, py, sz, sz);
	}
	ctx.globalAlpha = 1;

	// 13. Subtle ambient drifting candlelight dust motes
	ctx.fillStyle = "rgba(245, 214, 152, 0.25)";
	const moteGrid = 220;
	const mMinX = Math.floor(viewX / moteGrid);
	const mMaxX = Math.ceil((viewX + width) / moteGrid);
	const mMinY = Math.floor(viewY / moteGrid);
	const mMaxY = Math.ceil((viewY + height) / moteGrid);
	for (let my = mMinY; my <= mMaxY; my += 1) {
		for (let mx = mMinX; mx <= mMaxX; mx += 1) {
			const h = hash2(mx * 17 + 5, my * 23 + 9);
			const baseX = mx * moteGrid + h * moteGrid;
			const baseY = my * moteGrid + hash2(mx + 3, my + 41) * moteGrid;
			const wx = Math.round(baseX + Math.sin(clock * 0.7 + h * 12) * 14);
			const wy = Math.round(baseY - ((clock * 8 + h * 60) % 40));
			ctx.fillRect(wx, wy, 2, 2);
		}
	}

	// 14. Crisp Floating Damage & Heal Numbers
	for (const ft of texts) {
		const a = clamp(ft.life / ft.maxLife, 0, 1);
		ctx.save();
		ctx.globalAlpha = a;
		ctx.font = ft.crit
			? "800 14px ui-monospace, SFMono-Regular, monospace"
			: "700 11px ui-monospace, SFMono-Regular, monospace";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.strokeStyle = "#0b0912";
		ctx.lineWidth = 3;
		ctx.strokeText(ft.text, Math.round(ft.x), Math.round(ft.y));
		ctx.fillStyle = ft.color;
		ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
		ctx.restore();
	}

	ctx.restore(); // Exit world-space camera transform

	// 15. Moody warm-obsidian edge vignette + crimson hurt vignette
	const vig = ctx.createRadialGradient(
		width * 0.5,
		height * 0.5,
		Math.min(width, height) * 0.36,
		width * 0.5,
		height * 0.5,
		Math.max(width, height) * 0.74,
	);
	vig.addColorStop(0, "rgba(10, 8, 15, 0)");
	vig.addColorStop(1, "rgba(8, 6, 12, 0.52)");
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
		hurtVig.addColorStop(0, "rgba(217, 72, 91, 0)");
		hurtVig.addColorStop(
			1,
			`rgba(185, 36, 56, ${(player.hurtFlash * 0.45).toFixed(3)})`,
		);
		ctx.fillStyle = hurtVig;
		ctx.fillRect(0, 0, width, height);
	}

	// 16. Offscreen Boss & Golden Chest pointer chevrons
	const targets: Array<{ x: number; y: number; color: string }> = [];
	for (const e of enemies) {
		if (e.kind === "boss") targets.push({ x: e.x, y: e.y, color: "#d9485b" });
	}
	for (const pk of pickups) {
		if (pk.kind === "chest") targets.push({ x: pk.x, y: pk.y, color: "#e5b85c" });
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
		ctx.fillStyle = "#0b0912";
		ctx.beginPath();
		ctx.moveTo(11, 0);
		ctx.lineTo(-6.5, -7);
		ctx.lineTo(-6.5, 7);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = t.color;
		ctx.beginPath();
		ctx.moveTo(8.5, 0);
		ctx.lineTo(-4.5, -4.8);
		ctx.lineTo(-4.5, 4.8);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	// 17. Pointer steering feedback (floating follow-stick for touch, crisp cursor ring for mouse)
	if (stick.active) {
		if (stick.mode === "touch") {
			const dx = stick.curX - stick.originX;
			const dy = stick.curY - stick.originY;
			const dist = Math.hypot(dx, dy);
			const clampedDist = Math.min(dist, stick.maxRadius);
			const kx =
				stick.originX + (dist > 0.01 ? (dx / dist) * clampedDist : 0);
			const ky =
				stick.originY + (dist > 0.01 ? (dy / dist) * clampedDist : 0);

			ctx.save();
			ctx.strokeStyle = "rgba(229, 184, 92, 0.34)";
			ctx.fillStyle = "rgba(17, 15, 25, 0.35)";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(stick.originX, stick.originY, stick.maxRadius, 0, TAU);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "rgba(229, 184, 92, 0.55)";
			ctx.strokeStyle = "rgba(247, 223, 153, 0.85)";
			ctx.lineWidth = 1.8;
			ctx.beginPath();
			ctx.arc(kx, ky, 16, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		} else {
			// Mouse steer-toward-cursor target dot
			ctx.save();
			ctx.strokeStyle = "rgba(229, 184, 92, 0.45)";
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.arc(stick.curX, stick.curY, 8, 0, TAU);
			ctx.stroke();
			ctx.fillStyle = "rgba(247, 223, 153, 0.72)";
			ctx.beginPath();
			ctx.arc(stick.curX, stick.curY, 2.5, 0, TAU);
			ctx.fill();
			ctx.restore();
		}
	}
}
