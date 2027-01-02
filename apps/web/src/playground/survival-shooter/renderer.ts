import { getSkillIconCanvas } from "./skillIcons";
import { SKILL_DEFS } from "./skills";
import { type SpriteFrameSet, type SurvivalAtlas, getSurvivalAtlas } from "./sprites";
import {
	type EnemyState,
	type FloatingText,
	type GroundPool,
	type HazardZone,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PassiveId,
	type PlayerState,
	type Projectile,
	type ScorchMark,
	TAU,
	type WhipSlash,
	type WorldPickup,
	type XpGem,
	clamp,
} from "./types";

export type BladePos = {
	x: number;
	y: number;
	angle: number;
	evolved: boolean;
};

export type RavenPos = {
	x: number;
	y: number;
	facingX: 1 | -1;
	solar: boolean;
};

export type AuraVisual = {
	radius: number;
	evolved: boolean;
	pulseFlash: number;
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
	aura: AuraVisual;
	enemies: EnemyState[];
	projectiles: Projectile[];
	whipSlashes: WhipSlash[];
	pools: GroundPool[];
	hazards: HazardZone[];
	lightnings: LightningBolt[];
	novas: NovaWave[];
	gems: XpGem[];
	pickups: WorldPickup[];
	particles: Particle[];
	scorches: ScorchMark[];
	texts: FloatingText[];
	blades: BladePos[];
	ravens: RavenPos[];
	stick: TouchStickVisual;
	activeBoss?: EnemyState | null;
};

type SceneryProp = {
	kind: "brazier" | "pillar" | "gravestone" | "rubble";
	x: number;
	y: number;
	seed: number;
};

type DrawEntry = {
	footY: number;
	kind: 0 | 1 | 2; // 0 = prop, 1 = enemy, 2 = hero
	prop: SceneryProp | null;
	enemy: EnemyState | null;
};

type OffscreenTarget = {
	kind: "boss" | "chest" | "passive";
	x: number;
	y: number;
	passiveId?: PassiveId;
};

function compareDrawEntry(a: DrawEntry, b: DrawEntry): number {
	return a.footY - b.footY;
}

// Reusable frame-scoped scratch buffers (zero per-frame array or closure allocations)
const sceneryPool: SceneryProp[] = [];
const sceneryActive: SceneryProp[] = [];
const drawQueuePool: DrawEntry[] = [];
const drawQueueActive: DrawEntry[] = [];
const offscreenTargetPool: OffscreenTarget[] = [];
const offscreenTargets: OffscreenTarget[] = [];

function pushOffscreenTarget(
	kind: OffscreenTarget["kind"],
	x: number,
	y: number,
	passiveId?: PassiveId,
): void {
	const idx = offscreenTargets.length;
	let slot = offscreenTargetPool[idx];
	if (!slot) {
		slot = { kind, x, y, passiveId };
		offscreenTargetPool[idx] = slot;
	} else {
		slot.kind = kind;
		slot.x = x;
		slot.y = y;
		slot.passiveId = passiveId;
	}
	offscreenTargets.push(slot);
}

// Cached floor pattern & static vignettes per canvas context
const floorPatternCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();
let cachedVigCtx: CanvasRenderingContext2D | null = null;
let cachedVigW = -1;
let cachedVigH = -1;
let cachedVigGrad: CanvasGradient | null = null;
let cachedHurtVigCtx: CanvasRenderingContext2D | null = null;
let cachedHurtVigW = -1;
let cachedHurtVigH = -1;
let cachedHurtVigGrad: CanvasGradient | null = null;

// Pre-baked radial glow sprites, contact shadow oval, flipped sprite cache & numeric glyph strips
let cachedLanternGlow: HTMLCanvasElement | null = null;
let cachedFootHaloGlow: HTMLCanvasElement | null = null;
let cachedBrazierGlow: HTMLCanvasElement | null = null;
let cachedChestGlow: HTMLCanvasElement | null = null;
let cachedRelicGlow: HTMLCanvasElement | null = null;
let cachedShadowOval: HTMLCanvasElement | null = null;
const flippedSpriteCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

// Active world-space transform state for zero-save/restore rotated sprite blits
let curWorldDpr = 1;
let curViewXInt = 0;
let curViewYInt = 0;
let curWorldOffX = 0;
let curWorldOffY = 0;
let inWorldTransform = false;

type NumericGlyphStrip = {
	canvas: HTMLCanvasElement;
	cellW: number;
	cellH: number;
	scale: number;
	advance: number;
};

const GLYPH_CHARS = "0123456789+-!.,";
const GLYPH_INDEX: Record<string, number> = {};
for (let i = 0; i < GLYPH_CHARS.length; i += 1) {
	GLYPH_INDEX[GLYPH_CHARS[i]] = i;
}
const numericGlyphCache = new Map<string, NumericGlyphStrip>();

function getNumericGlyphStrip(color: string, crit: boolean, dpr: number): NumericGlyphStrip {
	const scale = dpr >= 1.5 ? 2 : 1;
	const key = `${scale}|${crit ? "1" : "0"}|${color}`;
	const cached = numericGlyphCache.get(key);
	if (cached) return cached;

	const cellW = crit ? 14 : 11;
	const cellH = crit ? 20 : 16;
	const advance = crit ? 8.5 : 6.8;
	const c = document.createElement("canvas");
	c.width = cellW * scale * GLYPH_CHARS.length;
	c.height = cellH * scale;
	const gctx = c.getContext("2d");
	if (gctx) {
		gctx.scale(scale, scale);
		gctx.font = crit
			? "800 14px ui-monospace, SFMono-Regular, monospace"
			: "700 11px ui-monospace, SFMono-Regular, monospace";
		gctx.textAlign = "center";
		gctx.textBaseline = "middle";
		gctx.strokeStyle = "#0b0912";
		gctx.lineWidth = 3;
		gctx.fillStyle = color;
		const midY = cellH * 0.5;
		for (let i = 0; i < GLYPH_CHARS.length; i += 1) {
			const ch = GLYPH_CHARS[i];
			const cx = i * cellW + cellW * 0.5;
			gctx.strokeText(ch, cx, midY);
			gctx.fillText(ch, cx, midY);
		}
	}
	const strip: NumericGlyphStrip = { canvas: c, cellW, cellH, scale, advance };
	if (numericGlyphCache.size < 64) {
		numericGlyphCache.set(key, strip);
	}
	return strip;
}

function getFlippedSprite(sprite: HTMLCanvasElement): HTMLCanvasElement {
	let flipped = flippedSpriteCache.get(sprite);
	if (flipped) return flipped;
	flipped = document.createElement("canvas");
	flipped.width = sprite.width;
	flipped.height = sprite.height;
	const fctx = flipped.getContext("2d");
	if (fctx) {
		fctx.imageSmoothingEnabled = false;
		fctx.translate(sprite.width, 0);
		fctx.scale(-1, 1);
		fctx.drawImage(sprite, 0, 0);
	}
	flippedSpriteCache.set(sprite, flipped);
	return flipped;
}

function getShadowOval(): HTMLCanvasElement {
	if (cachedShadowOval) return cachedShadowOval;
	const c = document.createElement("canvas");
	c.width = 32;
	c.height = 16;
	const gctx = c.getContext("2d");
	if (gctx) {
		gctx.fillStyle = "rgba(8, 6, 12, 0.54)";
		gctx.beginPath();
		gctx.ellipse(16, 8, 15, 7, 0, 0, TAU);
		gctx.fill();
	}
	cachedShadowOval = c;
	return c;
}

function drawContactShadow(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	rx: number,
	ry: number,
): void {
	const w = Math.round(rx * 2);
	const h = Math.round(ry * 2);
	ctx.drawImage(getShadowOval(), Math.round(cx - rx), Math.round(cy - ry), w, h);
}

function makeRadialGlowCanvas(
	radius: number,
	innerRadius: number,
	stops: ReadonlyArray<readonly [number, string]>,
): HTMLCanvasElement {
	const size = Math.ceil(radius * 2);
	const c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	const gctx = c.getContext("2d");
	if (gctx) {
		const g = gctx.createRadialGradient(radius, radius, innerRadius, radius, radius, radius);
		for (let i = 0; i < stops.length; i += 1) {
			g.addColorStop(stops[i][0], stops[i][1]);
		}
		gctx.fillStyle = g;
		gctx.fillRect(0, 0, size, size);
	}
	return c;
}

function getLanternGlow(): HTMLCanvasElement {
	if (!cachedLanternGlow) {
		cachedLanternGlow = makeRadialGlowCanvas(235, 10, [
			[0, "rgba(245, 212, 140, 0.14)"],
			[0.55, "rgba(186, 150, 106, 0.05)"],
			[1, "rgba(186, 150, 106, 0)"],
		]);
	}
	return cachedLanternGlow;
}

function getFootHaloGlow(): HTMLCanvasElement {
	if (!cachedFootHaloGlow) {
		cachedFootHaloGlow = makeRadialGlowCanvas(26, 4, [
			[0, "rgba(229, 184, 92, 0.24)"],
			[1, "rgba(229, 184, 92, 0)"],
		]);
	}
	return cachedFootHaloGlow;
}

function getBrazierGlow(): HTMLCanvasElement {
	if (!cachedBrazierGlow) {
		cachedBrazierGlow = makeRadialGlowCanvas(130, 6, [
			[0, "rgba(250, 186, 82, 0.28)"],
			[0.42, "rgba(224, 118, 46, 0.13)"],
			[1, "rgba(217, 108, 44, 0)"],
		]);
	}
	return cachedBrazierGlow;
}

function getChestGlow(): HTMLCanvasElement {
	if (!cachedChestGlow) {
		cachedChestGlow = makeRadialGlowCanvas(34, 2, [
			[0, "rgba(229, 184, 92, 0.46)"],
			[1, "rgba(229, 184, 92, 0)"],
		]);
	}
	return cachedChestGlow;
}

function getRelicGlow(): HTMLCanvasElement {
	if (!cachedRelicGlow) {
		cachedRelicGlow = makeRadialGlowCanvas(32, 2, [
			[0, "rgba(125, 211, 252, 0.42)"],
			[0.52, "rgba(168, 85, 247, 0.18)"],
			[1, "rgba(125, 211, 252, 0)"],
		]);
	}
	return cachedRelicGlow;
}

function getFloorPattern(
	ctx: CanvasRenderingContext2D,
	floorTile: HTMLCanvasElement,
): CanvasPattern | null {
	let pat = floorPatternCache.get(ctx);
	if (pat === undefined) {
		pat = ctx.createPattern(floorTile, "repeat");
		floorPatternCache.set(ctx, pat);
	}
	return pat;
}

function getStaticVignette(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
): CanvasGradient {
	if (cachedVigCtx === ctx && cachedVigW === width && cachedVigH === height && cachedVigGrad) {
		return cachedVigGrad;
	}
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
	cachedVigCtx = ctx;
	cachedVigW = width;
	cachedVigH = height;
	cachedVigGrad = vig;
	return vig;
}

function getHurtVignette(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
): CanvasGradient {
	if (
		cachedHurtVigCtx === ctx &&
		cachedHurtVigW === width &&
		cachedHurtVigH === height &&
		cachedHurtVigGrad
	) {
		return cachedHurtVigGrad;
	}
	const hurtVig = ctx.createRadialGradient(
		width * 0.5,
		height * 0.5,
		Math.min(width, height) * 0.22,
		width * 0.5,
		height * 0.5,
		Math.max(width, height) * 0.68,
	);
	hurtVig.addColorStop(0, "rgba(217, 72, 91, 0)");
	hurtVig.addColorStop(1, "rgba(185, 36, 56, 0.45)");
	cachedHurtVigCtx = ctx;
	cachedHurtVigW = width;
	cachedHurtVigH = height;
	cachedHurtVigGrad = hurtVig;
	return hurtVig;
}

function pushDrawEntry(
	footY: number,
	kind: 0 | 1 | 2,
	prop: SceneryProp | null,
	enemy: EnemyState | null,
): void {
	const idx = drawQueueActive.length;
	let entry = drawQueuePool[idx];
	if (!entry) {
		entry = { footY, kind, prop, enemy };
		drawQueuePool[idx] = entry;
	} else {
		entry.footY = footY;
		entry.kind = kind;
		entry.prop = prop;
		entry.enemy = enemy;
	}
	drawQueueActive.push(entry);
}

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
	const src = flipX ? getFlippedSprite(sprite) : sprite;
	if (rotation === 0) {
		ctx.drawImage(
			src,
			Math.round(cx) + Math.round(-w * 0.5),
			Math.round(cy) + Math.round(-h * 0.5),
			w,
			h,
		);
		return;
	}
	if (inWorldTransform) {
		const cos = Math.cos(rotation) * curWorldDpr;
		const sin = Math.sin(rotation) * curWorldDpr;
		ctx.setTransform(
			cos,
			sin,
			-sin,
			cos,
			(Math.round(cx) - curViewXInt) * curWorldDpr,
			(Math.round(cy) - curViewYInt) * curWorldDpr,
		);
		ctx.drawImage(src, Math.round(-w * 0.5), Math.round(-h * 0.5), w, h);
		ctx.setTransform(curWorldDpr, 0, 0, curWorldDpr, curWorldOffX, curWorldOffY);
		return;
	}
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.translate(Math.round(cx), Math.round(cy));
	ctx.rotate(rotation);
	ctx.drawImage(src, Math.round(-w * 0.5), Math.round(-h * 0.5), w, h);
	ctx.restore();
}

/** Draws a crisp pixel-stepped ring of square pixels using incremental rotation (2 trig calls total!). */
function drawPixelRing(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	radius: number,
	pixelSize: number,
	color: string,
	stepCount: number,
	angleOffset = 0,
	dashEvery = 1,
	dashOn = 1,
): void {
	ctx.fillStyle = color;
	const half = pixelSize * 0.5;
	const invPx = 1 / pixelSize;
	const stepAng = TAU / stepCount;
	const dCos = Math.cos(stepAng);
	const dSin = Math.sin(stepAng);
	let rx = Math.cos(angleOffset) * radius;
	let ry = Math.sin(angleOffset) * radius;
	for (let i = 0; i < stepCount; i += 1) {
		if (dashEvery <= 1 || i % dashEvery < dashOn) {
			const px = Math.round((cx + rx) * invPx) * pixelSize - half;
			const py = Math.round((cy + ry) * invPx) * pixelSize - half;
			ctx.fillRect(px, py, pixelSize, pixelSize);
		}
		const nx = rx * dCos - ry * dSin;
		ry = rx * dSin + ry * dCos;
		rx = nx;
	}
}

/** Draws a small pixel-art diamond/cross rune glyph at (x, y). */
function drawPixelRuneGlyph(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	color: string,
	coreColor: string,
): void {
	const rx = Math.round(x);
	const ry = Math.round(y);
	ctx.fillStyle = "#0b0812";
	ctx.fillRect(rx - 3, ry - 1, 6, 2);
	ctx.fillRect(rx - 1, ry - 3, 2, 6);
	ctx.fillStyle = color;
	ctx.fillRect(rx - 2, ry - 1, 4, 2);
	ctx.fillRect(rx - 1, ry - 2, 2, 4);
	ctx.fillStyle = coreColor;
	ctx.fillRect(rx - 1, ry - 1, 2, 2);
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
	sceneryActive.length = 0;
	let poolUsed = 0;

	const minX = viewX - 120;
	const maxX = viewX + width + 120;
	const minY = viewY - 120;
	const maxY = viewY + height + 120;

	for (let i = 0; i < SANCTUARY_LANDMARKS.length; i += 1) {
		const lm = SANCTUARY_LANDMARKS[i];
		if (lm.x >= minX && lm.x <= maxX && lm.y >= minY && lm.y <= maxY) {
			sceneryActive.push(lm);
		}
	}

	const span = 350;
	const minCX = Math.floor(minX / span);
	const maxCX = Math.ceil(maxX / span);
	const minCY = Math.floor(minY / span);
	const maxCY = Math.ceil(maxY / span);

	for (let cy = minCY; cy <= maxCY; cy += 1) {
		for (let cx = minCX; cx <= maxCX; cx += 1) {
			const h1 = hash2(cx * 3 + 11, cy * 5 + 29);
			if (h1 < 0.18) continue;

			const px = cx * span + 58 + hash2(cx + 43, cy + 71) * (span - 116);
			const py = cy * span + 58 + hash2(cx + 97, cy + 19) * (span - 116);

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

			let prop = sceneryPool[poolUsed];
			if (!prop) {
				prop = { kind, x: px, y: py, seed: h1 };
				sceneryPool[poolUsed] = prop;
			} else {
				prop.kind = kind;
				prop.x = px;
				prop.y = py;
				prop.seed = h1;
			}
			poolUsed += 1;
			sceneryActive.push(prop);
		}
	}
	return sceneryActive;
}

function drawSanctuaryFloorMosaics(
	ctx: CanvasRenderingContext2D,
	viewX: number,
	viewY: number,
	width: number,
	height: number,
): void {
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

		for (let i = 0; i < 4; i += 1) {
			const a = (i * Math.PI) / 2;
			ctx.beginPath();
			ctx.moveTo(Math.cos(a) * radius * 0.62, Math.sin(a) * radius * 0.62);
			ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
			ctx.stroke();
		}
		ctx.restore();
	};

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

function drawSanctumAura(
	ctx: CanvasRenderingContext2D,
	player: PlayerState,
	aura: AuraVisual,
	clock: number,
): void {
	if (aura.radius <= 0) return;

	const cx = player.x;
	const cy = player.y + 4;
	const r = aura.radius;
	const evolved = aura.evolved;
	const pulse = aura.pulseFlash;

	ctx.save();

	// Distinct floor wash: base Sanctum Aura = crimson-red; Evolved Soul Requiem = haunted spectral violet-indigo!
	ctx.fillStyle = evolved
		? `rgba(126, 34, 206, ${(0.14 + pulse * 0.1).toFixed(3)})`
		: `rgba(150, 26, 48, ${(0.08 + pulse * 0.06).toFixed(3)})`;
	ctx.beginPath();
	const sides = evolved ? 12 : 16;
	for (let i = 0; i < sides; i += 1) {
		const a = (i / sides) * TAU + clock * (evolved ? -0.22 : 0.2);
		const px = Math.round(cx + Math.cos(a) * r);
		const py = Math.round(cy + Math.sin(a) * r);
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
	ctx.fill();

	const steps = clamp(Math.round(r * 0.54), 32, 92);

	if (evolved) {
		// EVOLVED SOUL REQUIEM: Haunted Spectral Violet & Blazing Gold Cathedral Hexagram!
		// Counter-rotating inscribed 6-pointed arcane hexagram star inside the ward
		ctx.strokeStyle = `rgba(254, 240, 138, ${(0.22 + pulse * 0.22).toFixed(3)})`;
		ctx.lineWidth = 1.5;
		const starRot = clock * 0.35;
		for (let tri = 0; tri < 2; tri += 1) {
			ctx.beginPath();
			const baseA = starRot + tri * (Math.PI / 3);
			for (let v = 0; v < 3; v += 1) {
				const a = baseA + v * (TAU / 3);
				const vx = Math.round(cx + Math.cos(a) * (r * 0.88));
				const vy = Math.round(cy + Math.sin(a) * (r * 0.88));
				if (v === 0) ctx.moveTo(vx, vy);
				else ctx.lineTo(vx, vy);
			}
			ctx.closePath();
			ctx.stroke();
		}

		// Bold outer dark-violet border + electric fuchsia-violet & blazing solar-gold rings
		drawPixelRing(ctx, cx, cy, r + 3, 2, "rgba(16, 6, 28, 0.82)", steps, clock * 0.35);
		drawPixelRing(
			ctx,
			cx,
			cy,
			r,
			3,
			`rgba(232, 121, 249, ${(0.76 + pulse * 0.24).toFixed(3)})`,
			steps,
			clock * 0.35,
		);
		drawPixelRing(
			ctx,
			cx,
			cy,
			r * 0.86,
			2,
			`rgba(254, 240, 138, ${(0.74 + pulse * 0.26).toFixed(3)})`,
			Math.max(24, Math.round(steps * 0.8)),
			-clock * 0.45,
			3,
			2,
		);
		drawPixelRing(
			ctx,
			cx,
			cy,
			r * 0.52,
			2,
			`rgba(168, 85, 247, ${(0.42 + pulse * 0.32).toFixed(3)})`,
			Math.max(20, Math.round(steps * 0.5)),
			clock * 0.7,
			3,
			1,
		);

		// 6 ornate spectral violet-gold sigil anchors on the hexagram vertices
		for (let c = 0; c < 6; c += 1) {
			const ca = starRot + c * (TAU / 6);
			const gx = Math.round(cx + Math.cos(ca) * r);
			const gy = Math.round(cy + Math.sin(ca) * r);
			ctx.fillStyle = "#10061c";
			ctx.fillRect(gx - 5, gy - 2, 10, 4);
			ctx.fillRect(gx - 2, gy - 5, 4, 10);
			ctx.fillStyle = c % 2 === 0 ? "#c084fc" : "#fde047";
			ctx.fillRect(gx - 4, gy - 1, 8, 2);
			ctx.fillRect(gx - 1, gy - 4, 2, 8);
			ctx.fillStyle = "#e0f2fe";
			ctx.fillRect(gx - 1, gy - 1, 2, 2);
		}

		// 6 ghostly pale cyan-white & radiant violet orbiting soul-spirits with trailing tails!
		for (let w = 0; w < 6; w += 1) {
			const wa = clock * 1.65 + w * (TAU / 6);
			const wr = r * (0.44 + 0.32 * Math.sin(clock * 2.3 + w * 1.7));
			for (let tail = 2; tail >= 0; tail -= 1) {
				const ta = wa - tail * 0.14;
				const wx = Math.round(cx + Math.cos(ta) * wr);
				const wy = Math.round(cy + Math.sin(ta) * wr);
				const sz = tail === 0 ? 4 : tail === 1 ? 3 : 2;
				ctx.globalAlpha = tail === 0 ? 1 : tail === 1 ? 0.65 : 0.35;
				if (tail === 0) {
					ctx.fillStyle = "#10061c";
					ctx.fillRect(wx - 3, wy - 3, 6, 6);
				}
				ctx.fillStyle = tail === 0 ? "#e0f2fe" : w % 2 === 0 ? "#e879f9" : "#fef08a";
				ctx.fillRect(wx - Math.floor(sz * 0.5), wy - Math.floor(sz * 0.5), sz, sz);
			}
		}
		ctx.globalAlpha = 1;
	} else {
		// BASE SANCTUM AURA: Classic dark gothic crimson ward ring
		drawPixelRing(ctx, cx, cy, r + 2, 2, "rgba(14, 6, 12, 0.72)", steps, clock * 0.25);
		drawPixelRing(
			ctx,
			cx,
			cy,
			r,
			2,
			`rgba(217, 72, 91, ${(0.46 + pulse * 0.32).toFixed(3)})`,
			steps,
			clock * 0.25,
		);
		drawPixelRing(
			ctx,
			cx,
			cy,
			r * 0.84,
			2,
			`rgba(229, 184, 92, ${(0.24 + pulse * 0.22).toFixed(3)})`,
			Math.max(24, Math.round(steps * 0.75)),
			-clock * 0.35,
			4,
			2,
		);

		for (let i = 0; i < 8; i += 1) {
			const a = clock * 0.35 + (i / 8) * TAU;
			const gx = cx + Math.cos(a) * r;
			const gy = cy + Math.sin(a) * r;
			drawPixelRuneGlyph(ctx, gx, gy, "#a82436", pulse > 0.25 ? "#fae08c" : "#ff8fa3");
		}
	}

	ctx.restore();
}

function drawBossHazardTelegraphs(
	ctx: CanvasRenderingContext2D,
	hazards: HazardZone[],
	viewX: number,
	viewY: number,
	viewRight: number,
	viewBottom: number,
	clock: number,
): void {
	for (let i = 0; i < hazards.length; i += 1) {
		const h = hazards[i];
		if (h.detonated) continue;
		if (
			h.x + h.radius < viewX - 24 ||
			h.x - h.radius > viewRight + 24 ||
			h.y + h.radius < viewY - 24 ||
			h.y - h.radius > viewBottom + 24
		) {
			continue;
		}

		const prog = 1 - clamp(h.timer / h.maxTimer, 0, 1);
		const urgent = prog > 0.68;
		const flicker = urgent && Math.floor(clock * 22) % 2 === 0;

		if (h.kind === "cinderBlast") {
			// Cinder Husk volatile molten core telegraph (distinct fiery orange-amber look, no boss tether)
			ctx.fillStyle = flicker ? "#f97316" : "#b43e10";
			ctx.globalAlpha = flicker ? 0.24 : 0.09 + prog * 0.14;
			ctx.beginPath();
			for (let k = 0; k < 8; k += 1) {
				const a = (k / 8) * TAU + Math.PI / 8;
				const vx = Math.round(h.x + Math.cos(a) * h.radius);
				const vy = Math.round(h.y + Math.sin(a) * h.radius);
				if (k === 0) ctx.moveTo(vx, vy);
				else ctx.lineTo(vx, vy);
			}
			ctx.closePath();
			ctx.fill();
			ctx.globalAlpha = 1;

			drawPixelRing(ctx, h.x, h.y, h.radius + 2, 2, "#140806", 28, 0);
			drawPixelRing(
				ctx,
				h.x,
				h.y,
				h.radius,
				2,
				flicker ? "#fef08a" : "#f97316",
				28,
				clock * 1.1,
				2,
				1,
			);

			const chargeR = Math.max(4, h.radius * prog);
			drawPixelRing(
				ctx,
				h.x,
				h.y,
				chargeR,
				2,
				urgent ? "#fffbeb" : "#fde047",
				Math.max(10, Math.round(chargeR * 0.55)),
				-clock * 1.3,
			);

			// Swelling molten cinder core right in the center
			const coreSz = Math.round(6 + prog * 6);
			const halfCore = Math.floor(coreSz * 0.5);
			const cx = Math.round(h.x);
			const cy = Math.round(h.y);
			ctx.fillStyle = "#160708";
			ctx.fillRect(cx - halfCore - 1, cy - halfCore - 1, coreSz + 2, coreSz + 2);
			ctx.fillStyle = flicker ? "#ffffff" : "#f97316";
			ctx.fillRect(cx - halfCore, cy - halfCore, coreSz, coreSz);
			ctx.fillStyle = "#fef08a";
			ctx.fillRect(
				cx - Math.max(1, halfCore - 2),
				cy - Math.max(1, halfCore - 2),
				Math.max(2, coreSz - 4),
				Math.max(2, coreSz - 4),
			);

			continue;
		}

		// Brief crimson ritual tether from the Dread Warden -> ground seal (first 0.38s) so origin is unmistakable!
		if (prog < 0.42) {
			const linkAlpha = (1 - prog / 0.42) * 0.7;
			const steps = 10;
			for (let s = 1; s < steps; s += 1) {
				const t = s / steps;
				const lx = Math.round(h.casterX + (h.x - h.casterX) * t);
				const ly = Math.round(h.casterY + (h.y - h.casterY) * t - Math.sin(t * Math.PI) * 16);
				ctx.globalAlpha = linkAlpha * (0.4 + 0.6 * t);
				ctx.fillStyle = "#0f050a";
				ctx.fillRect(lx - 2, ly - 2, 5, 5);
				ctx.fillStyle = s % 2 === 0 ? "#f7c454" : "#e63956";
				ctx.fillRect(lx - 1, ly - 1, 3, 3);
			}
			ctx.globalAlpha = 1;
		}

		// Dark blood-ritual stone stain + building inner hellfire glow
		ctx.fillStyle = flicker
			? "rgba(230, 57, 86, 0.24)"
			: `rgba(128, 18, 42, ${(0.1 + prog * 0.14).toFixed(3)})`;
		ctx.beginPath();
		for (let k = 0; k < 8; k += 1) {
			const a = (k / 8) * TAU + Math.PI / 8;
			const vx = Math.round(h.x + Math.cos(a) * h.radius);
			const vy = Math.round(h.y + Math.sin(a) * h.radius);
			if (k === 0) ctx.moveTo(vx, vy);
			else ctx.lineTo(vx, vy);
		}
		ctx.closePath();
		ctx.fill();

		// Inscribed gothic rotating diamond lines inside the seal
		ctx.strokeStyle = flicker
			? "rgba(255, 224, 150, 0.65)"
			: `rgba(217, 56, 82, ${(0.28 + prog * 0.42).toFixed(3)})`;
		ctx.lineWidth = 1.5;
		const rot = clock * 0.75;
		for (let d = 0; d < 2; d += 1) {
			const off = rot + d * (Math.PI * 0.25);
			ctx.beginPath();
			for (let v = 0; v < 4; v += 1) {
				const a = off + v * (Math.PI * 0.5);
				const vx = Math.round(h.x + Math.cos(a) * (h.radius * 0.88));
				const vy = Math.round(h.y + Math.sin(a) * (h.radius * 0.88));
				if (v === 0) ctx.moveTo(vx, vy);
				else ctx.lineTo(vx, vy);
			}
			ctx.closePath();
			ctx.stroke();
		}

		// Crisp pixel-stepped outer gothic seal + expanding charge ring (reads cleanly without looking like a mine!)
		drawPixelRing(ctx, h.x, h.y, h.radius + 2, 2, "#0d060c", 48, 0);
		drawPixelRing(ctx, h.x, h.y, h.radius, 2, flicker ? "#ffe4a8" : "#d9324b", 48, rot);

		const chargeR = Math.max(4, h.radius * prog);
		drawPixelRing(
			ctx,
			h.x,
			h.y,
			chargeR,
			2,
			urgent ? "#fff0b8" : "#f5b85b",
			Math.max(14, Math.round(chargeR * 0.85)),
			-rot,
		);

		// Rising ash/ember flecks lifting off the stone right before hellfire erupts
		ctx.fillStyle = urgent ? "#fff0b8" : "#f24461";
		for (let em = 0; em < 3; em += 1) {
			const ph = (clock * 2.2 + i * 0.4 + em * 0.33) % 1;
			const ea = em * 2.1 + rot;
			const ex = Math.round(h.x + Math.cos(ea) * h.radius * 0.45);
			const ey = Math.round(h.y + Math.sin(ea) * h.radius * 0.3 - ph * (12 + prog * 22));
			ctx.globalAlpha = (1 - ph) * (0.4 + prog * 0.6);
			ctx.fillRect(ex, ey, 2, 2);
		}
		ctx.globalAlpha = 1;

		// 4 cardinal gothic rune stakes
		for (let c = 0; c < 4; c += 1) {
			const a = c * (Math.PI * 0.5) + rot;
			drawPixelRuneGlyph(
				ctx,
				h.x + Math.cos(a) * h.radius,
				h.y + Math.sin(a) * h.radius,
				"#a81d39",
				urgent ? "#fff6d6" : "#f5b85b",
			);
		}
	}
}

function drawBossHellfirePillars(
	ctx: CanvasRenderingContext2D,
	atlas: SurvivalAtlas,
	hazards: HazardZone[],
	viewX: number,
	viewY: number,
	viewRight: number,
	viewBottom: number,
	clock: number,
): void {
	for (let i = 0; i < hazards.length; i += 1) {
		const h = hazards[i];
		if (!h.detonated || h.kind !== "bossSigil") continue;
		if (
			h.x + h.radius < viewX - 32 ||
			h.x - h.radius > viewRight + 32 ||
			h.y + h.radius < viewY - 120 ||
			h.y - h.radius > viewBottom + 32
		) {
			continue;
		}
		const a = clamp(h.linger / 0.28, 0, 1);
		const frameIdx = Math.floor(clock * 20 + i) % atlas.hellfirePillar.length;
		const sprite = atlas.hellfirePillar[frameIdx];
		// Scale vertically for a dramatic gothic crimson flame spire shooting up from the rune seal!
		const scaleX = 2.6 + (1 - a) * 0.4;
		const scaleY = 3.1 * (0.65 + 0.35 * a);
		const dw = Math.round(sprite.width * scaleX);
		const dh = Math.round(sprite.height * scaleY);

		ctx.globalAlpha = Math.min(1, a * 1.25);
		ctx.drawImage(sprite, Math.round(h.x - dw * 0.5), Math.round(h.y - dh + 12), dw, dh);
		ctx.globalAlpha = 1;
	}
}

function drawSceneryProp(
	ctx: CanvasRenderingContext2D,
	atlas: SurvivalAtlas,
	prop: SceneryProp,
	clock: number,
): void {
	const { x, y, kind, seed } = prop;

	if (kind === "brazier") {
		const frame = Math.floor(clock * 7.5 + seed * 12) % atlas.brazier.length;
		drawContactShadow(ctx, x, y + 20, 15, 6);

		drawPixelSprite(ctx, atlas.brazier[frame], x, y, 2.5);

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
		drawContactShadow(ctx, x, y + 28, 22, 8);
		drawPixelSprite(ctx, atlas.pillar, x, y, 2.4, seed > 0.66);
	} else if (kind === "gravestone") {
		drawContactShadow(ctx, x, y + 17, 17, 6);
		drawPixelSprite(ctx, atlas.gravestone, x, y, 2.4, seed > 0.45);
	} else {
		drawContactShadow(ctx, x, y + 7, 15, 5);
		drawPixelSprite(ctx, atlas.rubble, x, y, 2.3, seed > 0.25);
	}
}

function drawEnemyEntity(
	ctx: CanvasRenderingContext2D,
	atlas: SurvivalAtlas,
	enemy: EnemyState,
	playerX: number,
	clock: number,
): void {
	const { x, y, radius: r, kind } = enemy;
	const flash = enemy.hitFlash > 0;
	const chilled = enemy.chillTimer > 0;
	const eliteScale = enemy.elite ? 1.2 : 1;

	const frameRate = kind === "swarmer" ? 10 : kind === "charger" ? 9 : kind === "boss" ? 4 : 5.5;
	const frameIdx = Math.floor(clock * frameRate + enemy.animPhase) % 2;

	const faceVx = Math.abs(enemy.vx) > 6 ? enemy.vx : playerX - enemy.x;
	const flipX = faceVx < 0;

	// Ground contact shadow (GPU quad blit instead of CPU path tessellation)
	const shadowY = y + r * 0.82;
	drawContactShadow(ctx, x, shadowY, r * 0.92, r * 0.4);

	// Boss pixel-notched crimson ritual circle / Elite tarnished-gold pixel ring
	if (kind === "boss") {
		drawPixelRing(ctx, x, y + 6, r * 1.28, 2, "rgba(217, 72, 91, 0.78)", 32, clock * 0.85, 4, 2);
		drawPixelRing(ctx, x, y + 6, r * 1.04, 2, "rgba(229, 184, 92, 0.52)", 24, -clock * 0.5, 3, 1);
	} else if (enemy.elite) {
		ctx.strokeStyle = "rgba(229, 184, 92, 0.78)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.ellipse(x, shadowY - 1, r * (1.18 + 0.05 * Math.sin(clock * 6)), r * 0.54, 0, 0, TAU);
		ctx.stroke();
	}

	// Charger / Gargoyle / Executioner lunge telegraph
	if (
		(kind === "charger" || kind === "gargoyle" || kind === "executioner") &&
		enemy.telegraphTimer > 0
	) {
		const len = kind === "charger" ? 168 : kind === "gargoyle" ? 120 : 78;
		const step = 14;
		for (let dist = 16; dist <= len; dist += step) {
			const tx = Math.round(x + enemy.dashDirX * dist);
			const ty = Math.round(y + enemy.dashDirY * dist);
			ctx.fillStyle = "#0e080c";
			ctx.fillRect(tx - 3, ty - 3, 6, 6);
			ctx.fillStyle =
				kind === "executioner"
					? "#e63956"
					: dist % 28 === 2
						? "#ffe08a"
						: kind === "gargoyle"
							? "#ff5c72"
							: "#eb7a34";
			ctx.fillRect(tx - 2, ty - 2, 4, 4);
		}
	}

	// Crimson Count shadow-blink mist telegraph
	if (kind === "vampire" && enemy.telegraphTimer > 0) {
		drawPixelRing(ctx, x, y, r * 1.4, 2, "rgba(230, 57, 86, 0.9)", 20, clock * 5, 2, 1);
	}

	// Spitter casting windup (pixel-notched emerald ring)
	if (kind === "spitter" && enemy.telegraphTimer > 0) {
		drawPixelRing(ctx, x, y, r * 1.22, 2, "rgba(141, 240, 108, 0.85)", 16, clock * 4, 2, 1);
	}

	// Crypt Necromancer summoning ritual telegraph (rotating amethyst rune ring!)
	if (kind === "necromancer" && enemy.telegraphTimer > 0) {
		drawPixelRing(ctx, x, y + 4, r * 1.55, 2, "rgba(192, 132, 252, 0.9)", 22, clock * 3.5, 2, 1);
		drawPixelRing(ctx, x, y + 4, r * 1.15, 2, "rgba(250, 224, 140, 0.75)", 16, -clock * 4, 3, 1);
	}

	let set: SpriteFrameSet;
	let scale: number;
	let bobY = 0;

	if (kind === "swarmer") {
		set = atlas.swarmer;
		scale = 1.9 * eliteScale;
		bobY = Math.sin(clock * 11 + enemy.animPhase) * 3 - 4;
	} else if (kind === "ghoul") {
		set = atlas.ghoul;
		scale = 2.15 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 7 + enemy.animPhase)) * -2;
	} else if (kind === "wraith") {
		set = atlas.wraith;
		scale = 2.3 * eliteScale;
		bobY = Math.sin(clock * 4.5 + enemy.animPhase) * 3.5 - 5;
	} else if (kind === "charger") {
		set = atlas.charger;
		scale = 2.2 * eliteScale;
		bobY = enemy.dashTime > 0 ? -2 : Math.abs(Math.sin(clock * 11 + enemy.animPhase)) * -2;
	} else if (kind === "spitter") {
		set = atlas.spitter;
		scale = 2.15 * eliteScale;
		bobY = Math.sin(clock * 5 + enemy.animPhase) * 2 - 2;
	} else if (kind === "gargoyle") {
		set = atlas.gargoyle;
		scale = 2.25 * eliteScale;
		bobY = Math.sin(clock * 8.5 + enemy.animPhase) * 3.5 - 5;
	} else if (kind === "bloater") {
		set = atlas.bloater;
		scale = 2.45 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 5.2 + enemy.animPhase)) * -1.8;
	} else if (kind === "knight") {
		set = atlas.knight;
		scale = 2.45 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 6 + enemy.animPhase)) * -1.6;
	} else if (kind === "vampire") {
		set = atlas.vampire;
		scale = 2.3 * eliteScale;
		bobY = Math.sin(clock * 5.2 + enemy.animPhase) * 2.5 - 3;
	} else if (kind === "necromancer") {
		set = atlas.necromancer;
		scale = 2.35 * eliteScale;
		bobY = Math.sin(clock * 4.6 + enemy.animPhase) * 2 - 2;
	} else if (kind === "executioner") {
		set = atlas.executioner;
		scale = 2.5 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 5.2 + enemy.animPhase)) * -1.8;
	} else if (kind === "golem") {
		set = atlas.golem;
		scale = 2.55 * eliteScale;
		bobY = Math.abs(Math.sin(clock * 4.5 + enemy.animPhase)) * -1.8;
	} else {
		set = atlas.boss;
		scale = 3.15;
		bobY = Math.sin(clock * 3.8 + enemy.animPhase) * 3.5 - 4;
	}

	const sprite = pickFrame(set, frameIdx, flash, chilled);
	if (kind === "wraith" && !flash) {
		ctx.globalAlpha = 0.86;
		drawPixelSprite(ctx, sprite, x, y + bobY, scale, flipX);
		ctx.globalAlpha = 1;
	} else {
		drawPixelSprite(ctx, sprite, x, y + bobY, scale, flipX);
	}

	// Rising molten ember flecks off Cinder Husks so their explosiveness is obvious on sight
	if (kind === "bloater") {
		const ph = (clock * 1.4 + enemy.id * 0.27) % 1;
		const ex = Math.round(x + Math.sin(clock * 6 + enemy.id) * 6);
		const ey = Math.round(y - 2 - ph * 16);
		ctx.fillStyle = ph < 0.5 ? "#fde047" : "#f97316";
		ctx.fillRect(ex, ey, 2, 2);
	}

	// Subtle purple nightshade venom spores rising from poisoned enemies
	if (enemy.poisonTimer > 0) {
		const spY = Math.round(y - r * 0.5 - ((clock * 22 + enemy.id * 7) % 12));
		const spX = Math.round(x + Math.sin(clock * 7 + enemy.id) * (r * 0.45));
		ctx.fillStyle = "#160824";
		ctx.fillRect(spX - 1, spY - 1, 4, 4);
		ctx.fillStyle = "#c084fc";
		ctx.fillRect(spX, spY, 2, 2);
	}

	// Subtle Soul Requiem spectral violet-gold curse glyph floating above cursed enemies
	if (enemy.curseTimer > 0) {
		drawPixelRuneGlyph(ctx, x, y - set.height * scale * 0.5 - 12, "#c084fc", "#fef08a");
	}

	// Crisp pixel-bordered mini HP bar above wounded non-boss enemies
	if (enemy.hp < enemy.maxHp && kind !== "boss") {
		const bw = Math.max(22, Math.round(r * 1.8));
		const bh = 3;
		const bx = Math.round(x - bw * 0.5);
		const by = Math.round(y - set.height * scale * 0.5 - 7);
		ctx.fillStyle = "#0b0912";
		ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
		ctx.fillStyle = enemy.elite ? "#e5b85c" : "#d9485b";
		ctx.fillRect(bx, by, Math.round(bw * clamp(enemy.hp / enemy.maxHp, 0, 1)), bh);
	}
}

function drawHeroEntity(
	ctx: CanvasRenderingContext2D,
	atlas: SurvivalAtlas,
	player: PlayerState,
	magnetRadius: number,
	clock: number,
): void {
	const { x, y, radius: r, facingAngle } = player;

	// Subtle tarnished-gold pixel-dotted magnet aura ring
	drawPixelRing(ctx, x, y + 6, magnetRadius, 2, "rgba(229, 184, 92, 0.14)", 44, clock * 0.08, 3, 1);

	// Crisp subtle golden footing halo so Hero ALWAYS reads cleanly inside dense swarms!
	ctx.drawImage(getFootHaloGlow(), Math.round(x - 26), Math.round(y + 12 - 26));

	const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
	const isMoving = speed > 14;
	const walkPhase = Math.floor(player.walkCycle * 1.15) % 4;
	const frameIdx = isMoving ? ([1, 2, 3, 2][walkPhase] ?? 0) : 0;
	const strideLift = isMoving ? Math.abs(Math.sin(player.walkCycle * 1.85)) : 0;
	const bobY = isMoving ? -strideLift * 3.0 : Math.sin(clock * 2.8) * 0.6;
	const flipX = player.facingX < 0;
	const shadowScale = 1 - strideLift * 0.12;

	drawContactShadow(ctx, x, y + r * 0.96, r * 1.04 * shadowScale, r * 0.44 * shadowScale);

	// Subtle directional foot chevron when actively moving so heading reads cleanly
	if (isMoving) {
		const dirX = Math.cos(facingAngle);
		const dirY = Math.sin(facingAngle);
		ctx.save();
		ctx.translate(Math.round(x + dirX * (r + 12)), Math.round(y + 8 + dirY * (r + 10)));
		ctx.rotate(facingAngle);
		ctx.fillStyle = "rgba(229, 184, 92, 0.5)";
		ctx.beginPath();
		ctx.moveTo(5, 0);
		ctx.lineTo(-3, -3.5);
		ctx.lineTo(-1.5, 0);
		ctx.lineTo(-3, 3.5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	const flicker = player.invulnTimer > 0 && Math.floor(clock * 20) % 2 === 0 ? 0.52 : 1;

	ctx.globalAlpha = flicker;
	const heroSprite = pickFrame(atlas.hero, frameIdx, player.hurtFlash > 0.55, false);
	drawPixelSprite(ctx, heroSprite, x, y - 6 + bobY, 2.35, flipX, player.leanAngle);
	ctx.globalAlpha = 1;
}

function drawHeroHpBar(ctx: CanvasRenderingContext2D, player: PlayerState): void {
	const bw = 40;
	const bh = 4;
	const bx = Math.round(player.x - bw * 0.5);
	const by = Math.round(player.y + player.radius + 11);
	const ratio = clamp(player.hp / Math.max(1, player.maxHp), 0, 1);

	ctx.fillStyle = "#0b0912";
	ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
	ctx.fillStyle = "#2b2536";
	ctx.fillRect(bx, by, bw, bh);

	ctx.fillStyle = ratio > 0.5 ? "#5ec49b" : ratio > 0.25 ? "#e5b85c" : "#d9485b";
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
		aura,
		enemies,
		projectiles,
		whipSlashes,
		pools,
		hazards,
		lightnings,
		novas,
		gems,
		pickups,
		particles,
		scorches,
		texts,
		blades,
		ravens,
		stick,
		activeBoss,
	} = input;

	const atlas = getSurvivalAtlas();
	const viewX = camX + shakeX;
	const viewY = camY + shakeY;
	curWorldDpr = dpr;
	curViewXInt = Math.round(viewX);
	curViewYInt = Math.round(viewY);
	curWorldOffX = -curViewXInt * dpr;
	curWorldOffY = -curViewYInt * dpr;

	// 1. Crisp 2x pixel-art gothic ashlar masonry floor
	const floorTile = getCrispFloorTile();
	const pattern = getFloorPattern(ctx, floorTile);
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, curWorldOffX, curWorldOffY);
	inWorldTransform = true;
	ctx.imageSmoothingEnabled = false;
	if (pattern) {
		ctx.fillStyle = pattern;
		ctx.fillRect(Math.floor(viewX) - 2, Math.floor(viewY) - 2, width + 4, height + 4);
	} else {
		ctx.fillStyle = "#16141f";
		ctx.fillRect(viewX, viewY, width, height);
	}

	// 1b. Carved weathered sanctuary stone floor medallions
	drawSanctuaryFloorMosaics(ctx, viewX, viewY, width, height);

	// 2. Collect visible gothic scenery props & cast warm torchlight on flagstones
	const scenery = collectVisibleScenery(viewX, viewY, width, height);
	const brazierGlow = getBrazierGlow();
	ctx.imageSmoothingEnabled = true;
	for (let i = 0; i < scenery.length; i += 1) {
		const prop = scenery[i];
		if (prop.kind !== "brazier") continue;
		const flicker =
			0.86 +
			0.09 * Math.sin(clock * 7.2 + prop.seed * 40) +
			0.05 * Math.sin(clock * 15.3 + prop.seed * 17);
		const outerR = 130 * flicker;
		ctx.globalAlpha = flicker;
		ctx.drawImage(brazierGlow, prop.x - outerR, prop.y - 6 - outerR, outerR * 2, outerR * 2);
	}
	ctx.globalAlpha = 1;

	// Warm lantern illumination around the Hunter
	ctx.drawImage(getLanternGlow(), Math.round(player.x - 235), Math.round(player.y - 235));
	ctx.imageSmoothingEnabled = false;

	// 3. Fading ash / ember ground marks from fallen monsters
	const viewRight = viewX + width;
	const viewBottom = viewY + height;
	for (let i = 0; i < scorches.length; i += 1) {
		const mark = scorches[i];
		if (
			mark.x < viewX - 40 ||
			mark.x > viewRight + 40 ||
			mark.y < viewY - 40 ||
			mark.y > viewBottom + 40
		) {
			continue;
		}
		ctx.globalAlpha = clamp(mark.life / mark.maxLife, 0, 1) * 0.44;
		ctx.fillStyle = mark.color;
		const rx = Math.round(mark.radius);
		const ry = Math.round(mark.radius * 0.55);
		ctx.fillRect(Math.round(mark.x - rx), Math.round(mark.y - ry), rx * 2, ry * 2);
		ctx.fillRect(
			Math.round(mark.x - rx * 0.6),
			Math.round(mark.y - ry * 1.35),
			Math.round(rx * 1.2),
			Math.round(ry * 2.7),
		);
	}
	ctx.globalAlpha = 1;

	// 4. Liquid Plague Pools (Blight Flask & Evolved Plague Crucible)
	let hasSmokeTrail = false;
	for (let i = 0; i < pools.length; i += 1) {
		const pool = pools[i];
		if (pool.kind === "venom" || pool.kind === "abyssalMire") {
			hasSmokeTrail = true;
			continue;
		}
		if (
			pool.x + pool.radius < viewX - 16 ||
			pool.x - pool.radius > viewRight + 16 ||
			pool.y + pool.radius < viewY - 16 ||
			pool.y - pool.radius > viewBottom + 16
		) {
			continue;
		}
		const fade = clamp(pool.life / Math.min(0.65, pool.maxLife), 0, 1);
		const isCrucible = pool.kind === "crucible";
		const frames = isCrucible ? atlas.cruciblePool : atlas.blightPool;
		const frameIdx = Math.floor(clock * 3.8 + pool.seed) % frames.length;
		const sprite = frames[frameIdx];
		const drawScale = (pool.radius * 2.2) / sprite.width;
		const flipX = (Math.floor(pool.seed) & 1) === 1;
		const rot = (Math.floor(pool.seed * 4) % 4) * (Math.PI * 0.5);

		ctx.globalAlpha = fade;
		drawPixelSprite(ctx, sprite, pool.x, pool.y, drawScale, flipX, rot);

		// Evolved Plague Crucible: glowing golden-chartreuse boiling rune ring around the pool!
		if (isCrucible) {
			ctx.globalAlpha = 0.55 * fade;
			drawPixelRing(
				ctx,
				pool.x,
				pool.y,
				pool.radius * 0.94,
				2,
				"#f7e888",
				Math.max(20, Math.round(pool.radius * 0.45)),
				clock * 0.8 + pool.seed,
				3,
				1,
			);
		}

		// Crisp rising alchemical fume specks
		ctx.fillStyle = isCrucible ? "#fef08a" : "#c7f9cc";
		const speckCount = isCrucible ? 4 : 3;
		for (let b = 0; b < speckCount; b += 1) {
			const phase = (clock * 0.85 + pool.seed + b * 0.37) % 1;
			const ang = b * 2.1 + pool.seed;
			const dist = pool.radius * (0.25 + 0.42 * ((b * 0.41 + pool.seed) % 1));
			const bx = Math.round(pool.x + Math.cos(ang) * dist);
			const by = Math.round(pool.y + Math.sin(ang) * dist - phase * 12);
			ctx.globalAlpha = fade * (1 - phase) * 0.85;
			ctx.fillRect(bx, by, 2, 2);
		}
		ctx.globalAlpha = 1;
	}

	// 4a. Seamless Billowing Purple Poison Smoke Trail (Nightshade Trail / Evolved Abyssal Mire)
	// Multi-pass soft Bayer-dithered smoke compositing (ZERO hard puddle borders!) so segments fuse into one continuous drifting vapor cloud.
	if (hasSmokeTrail) {
		ctx.save();
		ctx.imageSmoothingEnabled = false;

		// Pass 1: Outer dark-violet smoke haze (all nodes fuse seamlessly into one continuous cloud)
		for (let i = 0; i < pools.length; i += 1) {
			const pool = pools[i];
			if (pool.kind !== "venom" && pool.kind !== "abyssalMire") continue;
			const pad = pool.radius * 1.45;
			if (
				pool.x + pad < viewX ||
				pool.x - pad > viewRight ||
				pool.y + pad < viewY ||
				pool.y - pad > viewBottom
			) {
				continue;
			}
			const ageFrac = clamp(1 - pool.life / pool.maxLife, 0, 1);
			const fadeIn = clamp(ageFrac * 7, 0.25, 1);
			const fadeOut = clamp(pool.life / Math.min(1.1, pool.maxLife), 0, 1);
			const alpha = fadeIn * fadeOut;
			// Smoke gently billows outward and drifts slightly as it dissipates
			const expand = 1.05 + ageFrac * 0.48;
			const driftX = Math.sin(clock * 1.2 + pool.seed) * 4;
			const driftY = -ageFrac * 7 + Math.cos(clock * 1.1 + pool.seed * 1.3) * 3;

			const outerFrames =
				pool.kind === "abyssalMire" ? atlas.abyssalSmokeOuter : atlas.venomSmokeOuter;
			const sprite = outerFrames[Math.floor(pool.seed * 3) % outerFrames.length];
			const scale = (pool.radius * 2.55 * expand) / sprite.width;
			ctx.globalAlpha = alpha;
			drawPixelSprite(
				ctx,
				sprite,
				pool.x + driftX,
				pool.y + driftY,
				scale,
				(Math.floor(pool.seed) & 1) === 1,
			);
		}

		// Pass 2: Swirling royal-violet / glowing magenta inner smoke wisps
		for (let i = 0; i < pools.length; i += 1) {
			const pool = pools[i];
			if (pool.kind !== "venom" && pool.kind !== "abyssalMire") continue;
			const pad = pool.radius * 1.35;
			if (
				pool.x + pad < viewX ||
				pool.x - pad > viewRight ||
				pool.y + pad < viewY ||
				pool.y - pad > viewBottom
			) {
				continue;
			}
			const ageFrac = clamp(1 - pool.life / pool.maxLife, 0, 1);
			const fadeIn = clamp(ageFrac * 7, 0.25, 1);
			const fadeOut = clamp(pool.life / Math.min(0.95, pool.maxLife), 0, 1);
			const alpha = fadeIn * fadeOut;
			const isEvolved = pool.kind === "abyssalMire";
			const driftX = Math.cos(clock * 1.65 + pool.seed * 1.7) * 5;
			const driftY = -ageFrac * 9 + Math.sin(clock * 1.4 + pool.seed) * 3.5;

			const coreFrames = isEvolved ? atlas.abyssalSmokeCore : atlas.venomSmokeCore;
			const sprite = coreFrames[Math.floor(pool.seed * 5 + clock * 0.9) % coreFrames.length];
			const scale = (pool.radius * 2.1 * (0.95 + ageFrac * 0.35)) / sprite.width;
			ctx.globalAlpha = alpha;
			drawPixelSprite(
				ctx,
				sprite,
				pool.x + driftX,
				pool.y + driftY,
				scale,
				(Math.floor(pool.seed * 2) & 1) === 1,
			);

			// Delicate rising toxic vapor motes (plus hot-magenta & solar-gold rift sparks on evolved Abyssal Mire!)
			if (i % 2 === 0) {
				const ph = (clock * 0.75 + pool.seed) % 1;
				const mx = Math.round(pool.x + Math.sin(clock * 2.2 + pool.seed) * (pool.radius * 0.4));
				const my = Math.round(pool.y - 4 - ph * 18);
				ctx.globalAlpha = alpha * (1 - ph) * (isEvolved ? 0.96 : 0.7);
				if (isEvolved) {
					ctx.fillStyle = "#160512";
					ctx.fillRect(mx - 1, my - 1, 5, 5);
					ctx.fillStyle = i % 4 === 0 ? "#fde047" : "#ff77b7";
					ctx.fillRect(mx, my, 3, 3);
				} else {
					ctx.fillStyle = "#d8b4fe";
					ctx.fillRect(mx, my, 2, 2);
				}
			}
		}
		ctx.restore();
	}

	// 4b. Sanctum Aura / Soul Requiem gothic runic ground ward around the Hunter
	drawSanctumAura(ctx, player, aura, clock);

	// 4c. Dread Warden Boss Telegraphed Hellfire Rune Seals
	drawBossHazardTelegraphs(ctx, hazards, viewX, viewY, viewRight, viewBottom, clock);

	// 5. Pixel-Stepped Jagged Shockwaves
	for (let i = 0; i < novas.length; i += 1) {
		const nova = novas[i];
		if (
			nova.x + nova.radius < viewX - 18 ||
			nova.x - nova.radius > viewRight + 18 ||
			nova.y + nova.radius < viewY - 18 ||
			nova.y - nova.radius > viewBottom + 18
		) {
			continue;
		}
		const a = clamp(nova.life / nova.maxLife, 0, 1);
		ctx.globalAlpha = a;

		const isFrost = nova.kind === "frost" || nova.kind === "cataclysm";
		const isAura = nova.kind === "aura" || nova.kind === "requiem";
		const steps = clamp(Math.round(nova.radius * 0.44), 18, 60);
		const pxSize = isAura ? 2 : 3;

		if (isFrost) {
			const isCataclysm = nova.kind === "cataclysm";
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				nova.radius + 2,
				2,
				isCataclysm ? "#1e1b4b" : "#0b1a2b",
				steps,
				clock * 0.4,
			);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				nova.radius,
				isCataclysm ? 4 : pxSize,
				isCataclysm ? "#ffffff" : "#e0f7ff",
				steps,
				clock * 0.4,
			);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - (isCataclysm ? 10 : 6)),
				isCataclysm ? 3 : 2,
				isCataclysm ? "#818cf8" : nova.color,
				Math.max(20, Math.round(steps * 0.85)),
				-clock * 0.45,
				2,
				1,
			);
			if (isCataclysm) {
				drawPixelRing(
					ctx,
					nova.x,
					nova.y,
					Math.max(6, nova.radius * 0.65),
					2,
					"#38bdf8",
					Math.max(18, Math.round(steps * 0.6)),
					clock * 0.8,
					3,
					1,
				);
			}
			// Protruding crystalline frost spikes on perimeter
			const spikes = isCataclysm ? 16 : 8;
			for (let sp = 0; sp < spikes; sp += 1) {
				const ang = (sp / spikes) * TAU + 0.25;
				const sx = Math.round(nova.x + Math.cos(ang) * (nova.radius + 5));
				const sy = Math.round(nova.y + Math.sin(ang) * (nova.radius + 5));
				const sz = isCataclysm ? 6 : 4;
				ctx.fillStyle = "#081726";
				ctx.fillRect(sx - sz * 0.5 - 1, sy - sz * 0.5 - 1, sz + 2, sz + 2);
				ctx.fillStyle = isCataclysm && sp % 2 === 0 ? "#c4b5fd" : "#ffffff";
				ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
			}
		} else if (nova.kind === "venomBurst") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, "#fde047", steps, clock * 1.1);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 7),
				3,
				"#f43f8e",
				steps,
				-clock,
				2,
				1,
			);
		} else if (nova.kind === "thunderBlast") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius + 2, 2, "#120921", steps, 0);
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, "#fef08a", steps, clock * 2);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 7),
				2,
				"#c084fc",
				steps,
				-clock * 2,
				2,
				1,
			);
		} else if (nova.kind === "crucibleBurst") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, "#d9ff70", steps, clock);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 6),
				2,
				"#fae08c",
				steps,
				-clock,
				2,
				1,
			);
		} else if (nova.kind === "sigilBlast") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, "#f24461", steps, 0);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 6),
				2,
				"#f7c454",
				steps,
				0,
				2,
				1,
			);
		} else if (nova.kind === "fireBurst") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius + 2, 2, "#160708", steps, 0);
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, nova.color, steps, clock * 1.4);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 7),
				2,
				"#fde047",
				Math.max(16, Math.round(steps * 0.75)),
				-clock * 1.6,
				2,
				1,
			);
			for (let sp = 0; sp < 8; sp += 1) {
				const ang = (sp / 8) * TAU + clock * 0.9;
				const sx = Math.round(nova.x + Math.cos(ang) * (nova.radius + 3));
				const sy = Math.round(nova.y + Math.sin(ang) * (nova.radius + 3));
				ctx.fillStyle = sp % 2 === 0 ? "#fef08a" : "#fb923c";
				ctx.fillRect(sx - 2, sy - 2, 4, 4);
			}
		} else if (nova.kind === "prismBurst") {
			drawPixelRing(ctx, nova.x, nova.y, nova.radius + 2, 2, "#0b0818", steps, 0);
			drawPixelRing(ctx, nova.x, nova.y, nova.radius, 3, nova.color, steps, clock * 1.9);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y,
				Math.max(4, nova.radius - 7),
				2,
				"#38bdf8",
				Math.max(16, Math.round(steps * 0.75)),
				-clock * 2.1,
				2,
				1,
			);
		} else {
			// Sanctum Aura (crimson) vs Soul Requiem (spectral violet-gold!) pulse notch ring
			ctx.globalAlpha = a * (nova.kind === "requiem" ? 0.94 : 0.72);
			drawPixelRing(
				ctx,
				nova.x,
				nova.y + 4,
				nova.radius,
				nova.kind === "requiem" ? 3 : 2,
				nova.kind === "requiem" ? "#e879f9" : "#ff6b7f",
				steps,
				clock * 0.5,
				2,
				1,
			);
			if (nova.kind === "requiem") {
				drawPixelRing(
					ctx,
					nova.x,
					nova.y + 4,
					Math.max(8, nova.radius - 7),
					2,
					"#fef08a",
					Math.max(20, Math.round(steps * 0.8)),
					-clock * 0.7,
					3,
					1,
				);
			}
		}
	}
	ctx.globalAlpha = 1;

	// 6. 4-Tier Pixel-Art XP Gems (Sapphire, Emerald, Crimson Ruby, Solar-Gold Star-Crystal)
	const gemGlow = getChestGlow();
	for (let i = 0; i < gems.length; i += 1) {
		const gem = gems[i];
		if (
			gem.x < viewX - 28 ||
			gem.x > viewRight + 28 ||
			gem.y < viewY - 28 ||
			gem.y > viewBottom + 28
		) {
			continue;
		}
		const sprite =
			gem.tier === 4
				? atlas.gem4
				: gem.tier === 3
					? atlas.gem3
					: gem.tier === 2
						? atlas.gem2
						: atlas.gem1;
		const scale = gem.tier === 4 ? 2.45 : gem.tier === 3 ? 2.2 : gem.tier === 2 ? 2.05 : 1.85;
		const bob = Math.sin(clock * 6 + gem.id) * (gem.tier >= 3 ? 2.2 : 1.8);

		drawContactShadow(ctx, gem.x, gem.y + (gem.tier === 4 ? 10 : 8), gem.tier >= 3 ? 6.5 : 5, 2.4);

		// Subtle radiant aura behind Tier 4 Sovereign Star-Crystals (40+ XP Boss / Merged mega-gems!)
		if (gem.tier === 4) {
			const pulse = 0.65 + 0.35 * Math.sin(clock * 8 + gem.id);
			ctx.globalAlpha = pulse * 0.65;
			ctx.drawImage(gemGlow, Math.round(gem.x - 18), Math.round(gem.y + bob - 18), 36, 36);
			ctx.globalAlpha = 1;
		}

		drawPixelSprite(ctx, sprite, gem.x, gem.y + bob, scale);

		// Crisp blinking pixel glint star on Tier 4 gems so big XP piles pop through swarms
		if (gem.tier === 4 && Math.floor(clock * 6 + gem.id) % 2 === 0) {
			const gx = Math.round(gem.x + 6);
			const gy = Math.round(gem.y + bob - 8);
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(gx - 2, gy, 5, 1);
			ctx.fillRect(gx, gy - 2, 1, 5);
		}
	}

	// 7. Pixel-Art World Pickups (Heart, Magnet, Golden Chest, Floating Map Passives)
	const chestGlow = getChestGlow();
	const relicGlow = getRelicGlow();
	for (let i = 0; i < pickups.length; i += 1) {
		const pk = pickups[i];
		if (pk.x < viewX - 48 || pk.x > viewRight + 48 || pk.y < viewY - 48 || pk.y > viewBottom + 48) {
			continue;
		}
		const isPassive = pk.kind === "passive" && Boolean(pk.passiveId);
		const bob = Math.sin(clock * (isPassive ? 4.2 : 5) + pk.id) * (isPassive ? 3.2 : 2.2);
		drawContactShadow(
			ctx,
			pk.x,
			pk.y + 11,
			pk.kind === "chest" ? 14 : isPassive ? 11 : 8,
			isPassive ? 4.5 : 4,
		);

		if (pk.kind === "chest") {
			const pulse = 0.8 + 0.2 * Math.sin(clock * 6);
			ctx.globalAlpha = pulse;
			ctx.drawImage(chestGlow, Math.round(pk.x - 34), Math.round(pk.y - 34));
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.chest, pk.x, pk.y + bob, 2.45);
		} else if (isPassive && pk.passiveId) {
			const def = SKILL_DEFS[pk.passiveId];
			const pulse = 0.78 + 0.22 * Math.sin(clock * 4.5 + pk.id);
			ctx.globalAlpha = pulse;
			ctx.drawImage(relicGlow, Math.round(pk.x - 32), Math.round(pk.y - 34 + bob * 0.4));
			ctx.globalAlpha = 1;

			// Subtle rotating pixel rune ring around the floating passive relic
			drawPixelRing(ctx, pk.x, pk.y + 6, 16, 2, def.color, 18, clock * 0.9 + pk.id, 2, 1);

			const iconCanvas = getSkillIconCanvas(pk.passiveId, false);
			if (iconCanvas) {
				const sz = 32;
				const ix = Math.round(pk.x - sz * 0.5);
				const iy = Math.round(pk.y - sz * 0.5 - 4 + bob);
				ctx.drawImage(iconCanvas, ix, iy, sz, sz);
			}
		} else if (pk.kind === "heart") {
			drawPixelSprite(ctx, atlas.heart, pk.x, pk.y + bob, 2.35);
		} else {
			drawPixelSprite(ctx, atlas.magnet, pk.x, pk.y + bob, 2.35);
		}
	}

	// 8. Y-Sorted World Actors (Scenery Props + Enemies + Hunter)
	drawQueueActive.length = 0;

	for (let i = 0; i < scenery.length; i += 1) {
		const prop = scenery[i];
		const footOffset =
			prop.kind === "pillar"
				? 26
				: prop.kind === "brazier"
					? 18
					: prop.kind === "gravestone"
						? 15
						: 6;
		pushDrawEntry(prop.y + footOffset, 0, prop, null);
	}

	for (let i = 0; i < enemies.length; i += 1) {
		const enemy = enemies[i];
		if (
			enemy.x < viewX - 80 ||
			enemy.x > viewRight + 80 ||
			enemy.y < viewY - 80 ||
			enemy.y > viewBottom + 80
		) {
			continue;
		}
		pushDrawEntry(enemy.y + enemy.radius * 0.82, 1, null, enemy);
	}

	pushDrawEntry(player.y + player.radius * 0.96, 2, null, null);

	drawQueueActive.sort(compareDrawEntry);
	for (let i = 0; i < drawQueueActive.length; i += 1) {
		const entry = drawQueueActive[i];
		if (entry.kind === 0 && entry.prop) {
			drawSceneryProp(ctx, atlas, entry.prop, clock);
		} else if (entry.kind === 1 && entry.enemy) {
			drawEnemyEntity(ctx, atlas, entry.enemy, player.x, clock);
		} else {
			drawHeroEntity(ctx, atlas, player, magnetRadius, clock);
		}
	}

	// Always-readable under-hero HP bar above swarms
	drawHeroHpBar(ctx, player);

	// 8b. Vampire Survivors–style Onscreen Chest & Floating Passive Relic Beacons (drawn ABOVE enemies so swarms never hide them!)
	for (let i = 0; i < pickups.length; i += 1) {
		const pk = pickups[i];
		if (pk.kind !== "chest" && !(pk.kind === "passive" && pk.passiveId)) continue;
		if (
			pk.x < viewX - 48 ||
			pk.x > viewRight + 48 ||
			pk.y < viewY - 120 ||
			pk.y > viewBottom + 48
		) {
			continue;
		}
		const cx = Math.round(pk.x);
		const cy = Math.round(pk.y);

		if (pk.kind === "passive" && pk.passiveId) {
			const def = SKILL_DEFS[pk.passiveId];
			const shimmer = 0.65 + 0.35 * Math.sin(clock * 4.5 + pk.id);
			// Rising arcane sparkles above the floating passive so dense swarms never obscure it
			ctx.fillStyle = def.accent;
			for (let sp = 0; sp < 2; sp += 1) {
				const phase = (clock * 0.78 + pk.id * 0.41 + sp * 0.5) % 1;
				const sx = Math.round(cx + Math.sin(clock * 3.5 + sp * 2.8 + pk.id) * 7);
				const sy = Math.round(cy - 10 - phase * 38);
				ctx.globalAlpha = (1 - phase) * 0.85 * shimmer;
				ctx.fillRect(sx, sy, 2, 2);
			}
			ctx.globalAlpha = 1;
			continue;
		}

		const shimmer = 0.72 + 0.28 * Math.sin(clock * 6 + pk.id);

		// Subtle vertical golden light pillar rising above the swarm
		const pillarH = 76;
		const segs = 6;
		for (let sIdx = 0; sIdx < segs; sIdx += 1) {
			const frac = sIdx / segs;
			const segH = Math.ceil(pillarH / segs);
			const sy = cy - 6 - Math.round((sIdx + 1) * (pillarH / segs));
			const alpha = (1 - frac) * 0.24 * shimmer;
			ctx.fillStyle = `rgba(245, 200, 92, ${alpha.toFixed(3)})`;
			ctx.fillRect(cx - 8, sy, 16, segH);
			ctx.fillStyle = `rgba(255, 244, 196, ${(alpha * 1.15).toFixed(3)})`;
			ctx.fillRect(cx - 3, sy, 6, segH);
		}

		// Rising pixel gold sparkles inside the beacon
		ctx.fillStyle = "#fff4bd";
		for (let sp = 0; sp < 3; sp += 1) {
			const phase = (clock * 0.95 + pk.id * 0.31 + sp * 0.33) % 1;
			const sx = Math.round(cx + Math.sin(clock * 4 + sp * 2.3 + pk.id) * 6);
			const sy = Math.round(cy - 8 - phase * 62);
			ctx.globalAlpha = (1 - phase) * 0.9;
			ctx.fillRect(sx, sy, 2, 2);
		}
		ctx.globalAlpha = 1;

		// Bouncing crisp pixel-art downward arrow above the chest
		const arrowY = Math.round(cy - 26 + Math.sin(clock * 7.5 + pk.id) * 3.5);
		ctx.fillStyle = "#0e080c";
		ctx.fillRect(cx - 7, arrowY - 7, 14, 4);
		ctx.fillRect(cx - 5, arrowY - 3, 10, 3);
		ctx.fillRect(cx - 3, arrowY, 6, 3);
		ctx.fillRect(cx - 1, arrowY + 3, 2, 2);

		ctx.fillStyle = "#e5b85c";
		ctx.fillRect(cx - 5, arrowY - 5, 10, 2);
		ctx.fillRect(cx - 3, arrowY - 3, 6, 3);
		ctx.fillRect(cx - 1, arrowY, 2, 3);

		ctx.fillStyle = "#fff4c2";
		ctx.fillRect(cx - 3, arrowY - 5, 4, 2);
	}

	// 8c. Dread Warden Boss Hellfire Pillars (drawn ABOVE enemies on detonation!)
	drawBossHellfirePillars(ctx, atlas, hazards, viewX, viewY, viewRight, viewBottom, clock);

	// 8d. Hunter's Whip / Evolved Sanguine Lash Pixel-Art Horizontal Crescent Waves
	for (let i = 0; i < whipSlashes.length; i += 1) {
		const slash = whipSlashes[i];
		const halfW = slash.width * 0.55;
		const halfH = slash.height * 0.7;
		if (
			slash.x + halfW < viewX - 16 ||
			slash.x - halfW > viewRight + 16 ||
			slash.y + halfH < viewY - 16 ||
			slash.y - halfH > viewBottom + 16
		) {
			continue;
		}
		const prog = 1 - clamp(slash.life / slash.maxLife, 0, 1);
		// Punchy snap-out sweep followed by clean crisp fade
		const snap = clamp(prog * 4.4, 0.35, 1);
		const alpha = prog < 0.25 ? 1 : clamp((1 - prog) / 0.75, 0, 1);
		const frames = slash.evolved ? atlas.sanguineArc : atlas.whipArc;
		const frameIdx = prog < 0.45 ? 0 : 1;
		const sprite = frames[frameIdx];

		const dw = Math.round(slash.width * snap);
		const dh = Math.round(slash.height * (slash.evolved ? 1.15 : 1.0));
		// Anchor whip origin near the Hunter so the lash visibly whips outward!
		const originX = slash.x - slash.dirX * (slash.width * 0.5);
		const drawCenterX = originX + slash.dirX * (dw * 0.5);

		ctx.save();
		ctx.imageSmoothingEnabled = false;
		ctx.globalAlpha = alpha;
		ctx.translate(Math.round(drawCenterX), Math.round(slash.y));
		if (slash.dirX < 0) ctx.scale(-1, 1);
		ctx.drawImage(sprite, Math.round(-dw * 0.5), Math.round(-dh * 0.5), dw, dh);

		// Evolved Sanguine Lash: gleaming crimson-gold crackle sparks along the cleave
		if (slash.evolved && prog < 0.65) {
			ctx.fillStyle = "#fffbeb";
			for (let sp = 0; sp < 4; sp += 1) {
				const st = 0.25 + sp * 0.22;
				const sx = Math.round(-dw * 0.5 + dw * st);
				const sy = Math.round(Math.sin(st * Math.PI * 2 + clock * 18 + sp) * (dh * 0.28));
				ctx.fillRect(sx - 1, sy - 1, 3, 3);
			}
		}
		ctx.restore();
	}

	// 9. Orbiting Pixel-Art Solar Scythes / Evolved Crimson Halberds
	if (blades.length > 0 && blades[0].evolved) {
		const bdx0 = blades[0].x - player.x;
		const bdy0 = blades[0].y - player.y;
		const ringR = Math.sqrt(bdx0 * bdx0 + bdy0 * bdy0);
		if (ringR > 8) {
			drawPixelRing(
				ctx,
				player.x,
				player.y,
				ringR,
				2,
				"rgba(242, 68, 97, 0.38)",
				Math.max(30, Math.round(ringR * 0.5)),
				clock * 1.5,
				3,
				1,
			);
		}
	}
	for (let i = 0; i < blades.length; i += 1) {
		const blade = blades[i];
		const bdx = blade.x - player.x;
		const bdy = blade.y - player.y;
		const orbitR = Math.sqrt(bdx * bdx + bdy * bdy);
		if (orbitR > 8) {
			const trailSteps = blade.evolved ? 6 : 4;
			for (let t = 1; t <= trailSteps; t += 1) {
				const ta = blade.angle - t * (blade.evolved ? 0.11 : 0.13);
				const tx = Math.round(player.x + Math.cos(ta) * orbitR);
				const ty = Math.round(player.y + Math.sin(ta) * orbitR);
				const sz = Math.max(2, (blade.evolved ? 7 : 5) - t);
				ctx.globalAlpha = 0.75 - t * (0.62 / trailSteps);
				ctx.fillStyle = "#0e0810";
				ctx.fillRect(tx - 1, ty - 1, sz + 2, sz + 2);
				ctx.fillStyle = blade.evolved
					? t <= 2
						? "#fff0b8"
						: t <= 4
							? "#ff5c72"
							: "#b81d39"
					: "#e5b85c";
				ctx.fillRect(tx, ty, sz, sz);
			}
			ctx.globalAlpha = 1;
		}

		const scytheSprite = blade.evolved ? atlas.evolvedScythe : atlas.scythe;
		const scytheScale = blade.evolved ? 2.95 : 2.45;
		drawPixelSprite(
			ctx,
			scytheSprite,
			blade.x,
			blade.y,
			scytheScale,
			false,
			blade.angle + clock * (blade.evolved ? 9.5 : 7.8),
		);
	}

	// 9b. Orbiting Dusk Raven / Twin Eclipse Sovereign Arch-Raven Familiars
	if (ravens.length > 0) {
		const wingIdx = Math.floor(clock * 8.5) % 2;
		for (let i = 0; i < ravens.length; i += 1) {
			const rv = ravens[i];
			const bob = Math.sin(clock * 7 + i * Math.PI) * 3;
			drawContactShadow(ctx, rv.x, rv.y + 22, 10, 4);

			const sprite = rv.solar ? atlas.eclipseRaven[wingIdx] : atlas.raven[wingIdx];
			drawPixelSprite(ctx, sprite, rv.x, rv.y + bob, rv.solar ? 2.35 : 2.15, rv.facingX < 0);
		}
	}

	// 10. Cohesive Handcrafted Pixel-Art Projectiles (with Distinct Evolved Trails & Scale!)
	const projAnimIdx = Math.floor(clock * 14) % 2;
	for (let i = 0; i < projectiles.length; i += 1) {
		const proj = projectiles[i];
		if (
			proj.x < viewX - 36 ||
			proj.x > viewRight + 36 ||
			proj.y < viewY - 64 ||
			proj.y > viewBottom + 36
		) {
			continue;
		}

		if (proj.kind === "flask" || proj.kind === "crucibleFlask") {
			const isCrucible = proj.kind === "crucibleFlask";
			const progress = 1 - clamp(proj.life / proj.maxLife, 0, 1);
			const arcHeight = Math.sin(progress * Math.PI) * (isCrucible ? 52 : 44);
			drawContactShadow(ctx, proj.x, proj.y + 5, isCrucible ? 8 : 6, 3);

			const flaskSprite = isCrucible ? atlas.crucibleFlask : atlas.flask;
			drawPixelSprite(
				ctx,
				flaskSprite,
				proj.x,
				proj.y - arcHeight,
				isCrucible ? 2.35 : 1.9,
				false,
				clock * 9.5,
			);
			continue;
		}

		const angle = Math.atan2(proj.vy, proj.vx);

		if (proj.kind === "bossShard") {
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.bossShard[fIdx], proj.x, proj.y, 2.15, false, angle);
		} else if (proj.kind === "spitterBolt") {
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.spitterBolt[fIdx], proj.x, proj.y, 1.95, false, angle);
		} else if (proj.kind === "hexBolt") {
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.hexBolt[fIdx], proj.x, proj.y, 1.95, false, angle);
		} else if (proj.kind === "astralLance") {
			// Evolved Astral Barrage: oversized solar-gold starlight spear + 4-step gold/violet comet ribbon!
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 4; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 6 - t;
				ctx.globalAlpha = 0.84 - t * 0.16;
				ctx.fillStyle = t <= 2 ? "#fde047" : "#c084fc";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.astralLance[fIdx], proj.x, proj.y, 2.5, false, angle);
		} else if (proj.kind === "bolt") {
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.arcBolt[fIdx], proj.x, proj.y, 1.85, false, angle);
		} else if (proj.kind === "wraithDagger") {
			// Evolved Wraith Volley: ghostly spectral teal-cyan blade + ectoplasm afterimage streak!
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 3; t += 1) {
				const tx = Math.round(proj.x - ux * t * 8);
				const ty = Math.round(proj.y - uy * t * 8);
				const sz = 5 - t;
				ctx.globalAlpha = 0.78 - t * 0.18;
				ctx.fillStyle = t === 1 ? "#99f6e4" : "#2dd4bf";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.wraithDagger, proj.x, proj.y, 2.35, false, angle);
		} else if (proj.kind === "dagger") {
			drawPixelSprite(ctx, atlas.dagger, proj.x, proj.y, 1.85, false, angle);
		} else if (proj.kind === "frostShard") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			ctx.globalAlpha = 0.65;
			ctx.fillStyle = "#c2f2ff";
			ctx.fillRect(Math.round(proj.x - ux * 10) - 2, Math.round(proj.y - uy * 10) - 2, 4, 4);
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.frostShard, proj.x, proj.y, 2.35, false, angle);
		} else if (proj.kind === "axe") {
			const spinDir = proj.vx >= 0 ? 1 : -1;
			drawPixelSprite(
				ctx,
				atlas.axe,
				proj.x,
				proj.y,
				2.25,
				spinDir < 0,
				clock * 11.5 * spinDir + proj.id,
			);
		} else if (proj.kind === "deathAxe") {
			// Evolved Death Spiral: giant blazing crimson-gold reaper axe + 3-step flame ribbon!
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 3; t += 1) {
				const tx = Math.round(proj.x - ux * t * 11);
				const ty = Math.round(proj.y - uy * t * 11);
				const sz = 7 - t;
				ctx.globalAlpha = 0.72 - t * 0.18;
				ctx.fillStyle = t === 1 ? "#fcd36a" : "#ff5c72";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.deathAxe[fIdx], proj.x, proj.y, 2.85, false, clock * 13 + proj.id);
		} else if (proj.kind === "cross") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			ctx.globalAlpha = 0.58;
			ctx.fillStyle = "#bae6fd";
			ctx.fillRect(Math.round(proj.x - ux * 11) - 2, Math.round(proj.y - uy * 11) - 2, 4, 4);
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.cross, proj.x, proj.y, 2.15, false, clock * 13.5 + proj.id);
		} else if (proj.kind === "heavenSword") {
			// Evolved Heaven Sword: colossal radiant golden broadsword + sparkling gold-white trail!
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 4; t += 1) {
				const tx = Math.round(proj.x - ux * t * 10);
				const ty = Math.round(proj.y - uy * t * 10);
				const sz = 6 - t;
				ctx.globalAlpha = 0.8 - t * 0.16;
				ctx.fillStyle = t <= 2 ? "#ffffff" : "#fde047";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.heavenSword, proj.x, proj.y, 2.55, false, clock * 15.5 + proj.id);
		} else if (proj.kind === "fireball") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 2; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 5 - t;
				ctx.globalAlpha = 0.72 - t * 0.22;
				ctx.fillStyle = t === 1 ? "#fde047" : "#f97316";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.fireball[fIdx], proj.x, proj.y, 2.15, false, angle);
		} else if (proj.kind === "meteor") {
			// Evolved Inferno Meteor: white-hot crimson-gold hellfire comet with roaring 5-step plasma wake!
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 5; t += 1) {
				const tx = Math.round(proj.x - ux * t * 10);
				const ty = Math.round(proj.y - uy * t * 10);
				const sz = 8 - t;
				ctx.globalAlpha = 0.88 - t * 0.14;
				ctx.fillStyle = t <= 2 ? "#ffffff" : t === 3 ? "#fde047" : "#e11d48";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.meteor[fIdx], proj.x, proj.y, 2.8, false, angle);
		} else if (proj.kind === "chakram") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 3; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 5 - t;
				ctx.globalAlpha = 0.72 - t * 0.18;
				ctx.fillStyle = t === 1 ? "#e0f2fe" : "#38bdf8";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.chakram, proj.x, proj.y, 2.1, false, clock * 14 + proj.id);
		} else if (proj.kind === "prismStar") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 5; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 7 - t;
				ctx.globalAlpha = 0.85 - t * 0.14;
				ctx.fillStyle = t <= 2 ? "#fde047" : t <= 4 ? "#38bdf8" : "#f43f8e";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(
				ctx,
				atlas.prismStar[fIdx],
				proj.x,
				proj.y,
				2.35,
				false,
				clock * 16 + proj.id,
			);
		} else if (proj.kind === "bone") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 2; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 5 - t;
				ctx.globalAlpha = 0.62 - t * 0.2;
				ctx.fillStyle = t === 1 ? "#86efac" : "#4ade80";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.bone, proj.x, proj.y, 2.0, false, clock * 15 + proj.id);
		} else if (proj.kind === "ossuarySkull") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			for (let t = 1; t <= 3; t += 1) {
				const tx = Math.round(proj.x - ux * t * 9);
				const ty = Math.round(proj.y - uy * t * 9);
				const sz = 6 - t;
				ctx.globalAlpha = 0.78 - t * 0.18;
				ctx.fillStyle = t === 1 ? "#fef08a" : "#4ade80";
				ctx.fillRect(tx - Math.floor(sz * 0.5), ty - Math.floor(sz * 0.5), sz, sz);
			}
			ctx.globalAlpha = 1;
			const fIdx = (projAnimIdx + (proj.id & 1)) % 2;
			drawPixelSprite(ctx, atlas.ossuarySkull[fIdx], proj.x, proj.y, 2.25, false, 0);
		} else if (proj.kind === "ravenFeather") {
			drawPixelSprite(ctx, atlas.ravenFeather, proj.x, proj.y, 1.95, false, angle);
		} else if (proj.kind === "eclipseFeather") {
			const invSpd = 1 / (Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1);
			const ux = proj.vx * invSpd;
			const uy = proj.vy * invSpd;
			ctx.globalAlpha = 0.72;
			ctx.fillStyle = "#fde047";
			ctx.fillRect(Math.round(proj.x - ux * 10) - 2, Math.round(proj.y - uy * 10) - 2, 4, 4);
			ctx.globalAlpha = 1;
			drawPixelSprite(ctx, atlas.eclipseFeather, proj.x, proj.y, 2.25, false, angle);
		}
	}

	// 11. Jagged Pixel-Snapped Chain Lightning Arcs (Evolved Tempest Sovereign: Triple-Layer Gold-Violet Forked Bolts!)
	for (const bolt of lightnings) {
		if (bolt.points.length < 2) continue;
		const a = clamp(bolt.life / bolt.maxLife, 0, 1);
		ctx.save();
		ctx.lineCap = "square";
		ctx.lineJoin = "miter";

		if (bolt.evolved) {
			// Outer electric cyan-gold storm corona (stark contrast vs base violet Storm Coil!)
			ctx.strokeStyle = `rgba(56, 189, 248, ${(a * 0.65).toFixed(3)})`;
			ctx.lineWidth = 10 * a;
			ctx.beginPath();
			ctx.moveTo(Math.round(bolt.points[0].x), Math.round(bolt.points[0].y));
			for (let i = 1; i < bolt.points.length; i += 1) {
				ctx.lineTo(Math.round(bolt.points[i].x), Math.round(bolt.points[i].y));
			}
			ctx.stroke();

			// Mid blazing solar-gold thunder core
			ctx.strokeStyle = `rgba(253, 224, 71, ${(a * 0.96).toFixed(3)})`;
			ctx.lineWidth = 5 * a;
			ctx.stroke();

			// Forked offshoot jagged branches at midpoints
			ctx.strokeStyle = `rgba(254, 240, 138, ${(a * 0.78).toFixed(3)})`;
			ctx.lineWidth = 2;
			for (let i = 1; i < bolt.points.length - 1; i += 2) {
				const pt = bolt.points[i];
				const sign = i % 4 === 1 ? 1 : -1;
				ctx.beginPath();
				ctx.moveTo(Math.round(pt.x), Math.round(pt.y));
				ctx.lineTo(Math.round(pt.x + sign * 14), Math.round(pt.y - sign * 10));
				ctx.lineTo(Math.round(pt.x + sign * 22), Math.round(pt.y + sign * 6));
				ctx.stroke();
			}
		} else {
			ctx.strokeStyle = `rgba(183, 148, 246, ${(a * 0.78).toFixed(3)})`;
			ctx.lineWidth = 5 * a;
			ctx.beginPath();
			ctx.moveTo(Math.round(bolt.points[0].x), Math.round(bolt.points[0].y));
			for (let i = 1; i < bolt.points.length; i += 1) {
				ctx.lineTo(Math.round(bolt.points[i].x), Math.round(bolt.points[i].y));
			}
			ctx.stroke();
		}

		ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
		ctx.lineWidth = (bolt.evolved ? 2.5 : 2) * a;
		ctx.stroke();

		// Pixel spark blocks / golden crowns at struck enemy nodes
		for (let i = 2; i < bolt.points.length; i += 2) {
			const pt = bolt.points[i];
			const rx = Math.round(pt.x);
			const ry = Math.round(pt.y);
			if (bolt.evolved) {
				ctx.fillStyle = "#0e0818";
				ctx.fillRect(rx - 5, ry - 5, 10, 10);
				ctx.fillStyle = "#fde047";
				ctx.fillRect(rx - 4, ry - 4, 8, 8);
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(rx - 2, ry - 2, 4, 4);
			} else {
				ctx.fillStyle = "#e9d5ff";
				ctx.fillRect(rx - 2, ry - 2, 4, 4);
			}
		}
		ctx.restore();
	}

	// 12. Crisp Pixel-Square Combat Particles
	for (let i = 0; i < particles.length; i += 1) {
		const pt = particles[i];
		if (pt.x < viewX - 16 || pt.x > viewRight + 16 || pt.y < viewY - 16 || pt.y > viewBottom + 16) {
			continue;
		}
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
	const mMaxX = Math.ceil(viewRight / moteGrid);
	const mMinY = Math.floor(viewY / moteGrid);
	const mMaxY = Math.ceil(viewBottom / moteGrid);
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

	// 14. Crisp Floating Damage & Heal Numbers (Pre-rendered bitmap glyph strips for digits -> 0 strokeText/fillText in combat!)
	if (texts.length > 0) {
		let fallbackInit = false;
		let lastCrit: boolean | null = null;
		for (let i = 0; i < texts.length; i += 1) {
			const ft = texts[i];
			if (
				ft.x < viewX - 48 ||
				ft.x > viewRight + 48 ||
				ft.y < viewY - 28 ||
				ft.y > viewBottom + 28
			) {
				continue;
			}
			const txt = ft.text;
			let isNumericGlyph = txt.length > 0;
			for (let ci = 0; ci < txt.length; ci += 1) {
				if (GLYPH_INDEX[txt[ci]] === undefined) {
					isNumericGlyph = false;
					break;
				}
			}

			ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
			const fx = Math.round(ft.x);
			const fy = Math.round(ft.y);

			if (isNumericGlyph) {
				const strip = getNumericGlyphStrip(ft.color, ft.crit, dpr);
				const srcW = strip.cellW * strip.scale;
				const srcH = strip.cellH * strip.scale;
				const totalW = (txt.length - 1) * strip.advance + strip.cellW;
				const startX = fx - totalW * 0.5;
				const drawY = Math.round(fy - strip.cellH * 0.5);
				for (let ci = 0; ci < txt.length; ci += 1) {
					const gIdx = GLYPH_INDEX[txt[ci]];
					ctx.drawImage(
						strip.canvas,
						gIdx * srcW,
						0,
						srcW,
						srcH,
						Math.round(startX + ci * strip.advance),
						drawY,
						strip.cellW,
						strip.cellH,
					);
				}
			} else {
				if (!fallbackInit) {
					fallbackInit = true;
					ctx.textAlign = "center";
					ctx.textBaseline = "middle";
					ctx.strokeStyle = "#0b0912";
					ctx.lineWidth = 3;
				}
				if (ft.crit !== lastCrit) {
					lastCrit = ft.crit;
					ctx.font = ft.crit
						? "800 14px ui-monospace, SFMono-Regular, monospace"
						: "700 11px ui-monospace, SFMono-Regular, monospace";
				}
				ctx.strokeText(txt, fx, fy);
				ctx.fillStyle = ft.color;
				ctx.fillText(txt, fx, fy);
			}
		}
		ctx.globalAlpha = 1;
	}

	inWorldTransform = false;
	ctx.restore(); // Exit world-space camera transform
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	// 15. Moody warm-obsidian edge vignette + cached crimson hurt vignette
	ctx.fillStyle = getStaticVignette(ctx, width, height);
	ctx.fillRect(0, 0, width, height);

	if (player.hurtFlash > 0.01) {
		ctx.globalAlpha = clamp(player.hurtFlash, 0, 1);
		ctx.fillStyle = getHurtVignette(ctx, width, height);
		ctx.fillRect(0, 0, width, height);
		ctx.globalAlpha = 1;
	}

	// 16. Vampire Survivors–style Offscreen & Boss-Bar-Aware Chest / Boss Edge Indicators
	offscreenTargets.length = 0;
	let hasActiveBoss = false;
	if (activeBoss !== undefined) {
		if (activeBoss && activeBoss.hp > 0) {
			hasActiveBoss = true;
			pushOffscreenTarget("boss", activeBoss.x, activeBoss.y);
		}
	} else {
		for (let i = 0; i < enemies.length; i += 1) {
			const e = enemies[i];
			if (e.kind === "boss" && e.hp > 0) {
				hasActiveBoss = true;
				pushOffscreenTarget("boss", e.x, e.y);
			}
		}
	}
	for (let i = 0; i < pickups.length; i += 1) {
		const pk = pickups[i];
		if (pk.kind === "chest") {
			pushOffscreenTarget("chest", pk.x, pk.y);
		} else if (pk.kind === "passive" && pk.passiveId) {
			pushOffscreenTarget("passive", pk.x, pk.y, pk.passiveId);
		}
	}
	if (offscreenTargets.length > 0) {
		const halfW = width * 0.5;
		const halfH = height * 0.5;
		const padX = 34;
		const padTop = 38;
		const padBottom = 38;
		// When the Boss HP bar is mounted at top-center, route top-center pickup indicators cleanly below it!
		const bossBarHalfW = Math.min(halfW - 12, 206);
		const bossBarClearY = 82;

		for (let i = 0; i < offscreenTargets.length; i += 1) {
			const t = offscreenTargets[i];
			const sx = t.x - viewX;
			const sy = t.y - viewY;
			const occludedByBossBar =
				hasActiveBoss &&
				(t.kind === "chest" || t.kind === "passive") &&
				sx >= halfW - bossBarHalfW &&
				sx <= halfW + bossBarHalfW &&
				sy >= -12 &&
				sy <= 68;
			const isOnscreenClear =
				!occludedByBossBar && sx >= 24 && sx <= width - 24 && sy >= 24 && sy <= height - 24;
			if (isOnscreenClear) continue;

			const dx = sx - halfW;
			const dy = sy - halfH;
			const ang = Math.atan2(dy, dx);

			let ex: number;
			let ey: number;
			if (occludedByBossBar) {
				// Chest is physically behind the Boss HP bar: anchor pointer directly below the bar aligned with chest X!
				ex = clamp(sx, padX, width - padX);
				ey = bossBarClearY;
			} else {
				// Exact ray-to-viewport-box intersection so indicators sit cleanly along the edge
				const maxRx = Math.max(24, halfW - padX);
				const maxRyTop = Math.max(24, halfH - padTop);
				const maxRyBot = Math.max(24, halfH - padBottom);
				const scaleX = Math.abs(dx) > 0.001 ? maxRx / Math.abs(dx) : Infinity;
				const scaleY =
					Math.abs(dy) > 0.001 ? (dy < 0 ? maxRyTop : maxRyBot) / Math.abs(dy) : Infinity;
				const edgeScale = Math.min(scaleX, scaleY);
				ex = clamp(halfW + dx * edgeScale, padX, width - padX);
				ey = clamp(halfH + dy * edgeScale, padTop, height - padBottom);

				// Notch around the Boss HP bar whenever an offscreen indicator lands in its horizontal span
				if (hasActiveBoss && Math.abs(ex - halfW) <= bossBarHalfW + 24 && ey < bossBarClearY) {
					ey = bossBarClearY;
				}
			}

			if (t.kind === "chest") {
				const pulse = 0.85 + 0.15 * Math.sin(clock * 6.5 + i);
				const bobY = Math.sin(clock * 5.5 + i) * 2;
				const dirX = Math.cos(ang);
				const dirY = Math.sin(ang);

				// Soft dark shadow + golden glow backing behind the offscreen chest icon
				ctx.globalAlpha = 0.65 * pulse;
				ctx.drawImage(chestGlow, Math.round(ex - 26), Math.round(ey - 26), 52, 52);
				ctx.globalAlpha = 1;

				// Crisp pixel-art mini chest right at the screen edge
				ctx.imageSmoothingEnabled = false;
				drawPixelSprite(ctx, atlas.chest, ex, ey + bobY, 2.0);

				// Crisp pixel-outlined golden directional arrow pointing outward toward the chest
				const ax = ex + dirX * 19;
				const ay = ey + dirY * 19;
				ctx.save();
				ctx.translate(Math.round(ax), Math.round(ay));
				ctx.rotate(ang);
				ctx.fillStyle = "#0e080c";
				ctx.beginPath();
				ctx.moveTo(9, 0);
				ctx.lineTo(-5, -6.5);
				ctx.lineTo(-2.5, 0);
				ctx.lineTo(-5, 6.5);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = "#f2c65e";
				ctx.beginPath();
				ctx.moveTo(6.5, 0);
				ctx.lineTo(-3.2, -4.2);
				ctx.lineTo(-1.2, 0);
				ctx.lineTo(-3.2, 4.2);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = "#fff6cc";
				ctx.fillRect(0, -1, 4, 2);
				ctx.restore();
			} else if (t.kind === "passive" && t.passiveId) {
				const def = SKILL_DEFS[t.passiveId];
				const bobY = Math.sin(clock * 4.2 + i) * 1.6;
				const dirX = Math.cos(ang);
				const dirY = Math.sin(ang);

				// Compact gothic obsidian badge framed in the passive's accent hue
				const bx = Math.round(ex);
				const by = Math.round(ey + bobY);
				ctx.save();
				ctx.fillStyle = "rgba(12, 13, 22, 0.86)";
				ctx.fillRect(bx - 12, by - 12, 24, 24);
				ctx.strokeStyle = def.color;
				ctx.lineWidth = 1.5;
				ctx.strokeRect(bx - 11.5, by - 11.5, 23, 23);

				const iconCanvas = getSkillIconCanvas(t.passiveId, false);
				if (iconCanvas) {
					ctx.imageSmoothingEnabled = false;
					ctx.drawImage(iconCanvas, bx - 9, by - 9, 18, 18);
				}
				ctx.restore();

				// Crisp directional compass arrow pointing toward the floating passive relic
				const ax = ex + dirX * 18;
				const ay = ey + dirY * 18;
				ctx.save();
				ctx.translate(Math.round(ax), Math.round(ay));
				ctx.rotate(ang);
				ctx.fillStyle = "#0b0912";
				ctx.beginPath();
				ctx.moveTo(8, 0);
				ctx.lineTo(-4.5, -5.5);
				ctx.lineTo(-2, 0);
				ctx.lineTo(-4.5, 5.5);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = def.accent;
				ctx.beginPath();
				ctx.moveTo(5.8, 0);
				ctx.lineTo(-2.8, -3.5);
				ctx.lineTo(-1, 0);
				ctx.lineTo(-2.8, 3.5);
				ctx.closePath();
				ctx.fill();
				ctx.restore();
			} else {
				// Dread Warden Boss crimson edge pointer
				ctx.save();
				ctx.translate(Math.round(ex), Math.round(ey));
				ctx.rotate(ang);
				ctx.fillStyle = "#0b0912";
				ctx.beginPath();
				ctx.moveTo(12, 0);
				ctx.lineTo(-7, -7.5);
				ctx.lineTo(-4, 0);
				ctx.lineTo(-7, 7.5);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = "#e63956";
				ctx.beginPath();
				ctx.moveTo(9, 0);
				ctx.lineTo(-4.5, -5);
				ctx.lineTo(-2, 0);
				ctx.lineTo(-4.5, 5);
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = "#fae08c";
				ctx.fillRect(-1, -1, 4, 2);
				ctx.restore();
			}
		}
	}

	// 17. Pointer steering feedback
	if (stick.active) {
		if (stick.mode === "touch") {
			const dx = stick.curX - stick.originX;
			const dy = stick.curY - stick.originY;
			const dist = Math.sqrt(dx * dx + dy * dy);
			const clampedDist = Math.min(dist, stick.maxRadius);
			const kx = stick.originX + (dist > 0.01 ? (dx / dist) * clampedDist : 0);
			const ky = stick.originY + (dist > 0.01 ? (dy / dist) * clampedDist : 0);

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
