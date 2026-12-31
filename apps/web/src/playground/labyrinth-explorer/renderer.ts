import { castRay, readGrid } from "./maze";
import { getLabyrinthAtlas } from "./sprites";
import {
	TEX_MASK,
	TEX_SIZE,
	type TextureBuffer,
	getThemeTextures,
} from "./textures";
import {
	type Enemy,
	FOV,
	type HitMarkerState,
	type MazeData,
	type MazeTheme,
	type Pickup,
	type Projectile,
	type Spark3D,
	TAU,
	type TracerBeam,
	type WallDecal,
	clamp,
	wrapAngle,
} from "./types";

export const WALL_HEIGHT_SCALE = 0.84;

export function computeProjScale(width: number, height: number): number {
	const projPlane = (width * 0.5) / Math.tan(FOV * 0.5);
	// Keeps wall masonry & sprites architecturally proportional across desktop & portrait mobile
	return clamp(projPlane * 0.82, height * 0.86, height * 1.45);
}

export type RenderInput = {
	ctx: CanvasRenderingContext2D;
	width: number;
	height: number;
	dpr: number;
	clock: number;
	maze: MazeData;
	theme: MazeTheme;
	playerX: number;
	playerY: number;
	playerAngle: number;
	playerPitch: number;
	walkBob: number;
	enemies: Enemy[];
	pickups: Pickup[];
	projectiles: Projectile[];
	decals: WallDecal[];
	sparks: Spark3D[];
	tracers: TracerBeam[];
	ammo: number;
	magSize: number;
	reloading: boolean;
	reloadProgress: number;
	recoil: number;
	muzzleFlash: number;
	hurtFlash: number;
	hitMarker: HitMarkerState;
	aimingAtEnemy: boolean;
	radarPulse: number;
	radarMaxRange: number;
	playing: boolean;
	showMinimap: boolean;
};

type DynamicLight = {
	x: number;
	y: number;
	r: number;
	g: number;
	b: number;
	radiusSq: number;
	invRadiusSq: number;
	intensity: number;
};

type ProjectedSprite = {
	perpDist: number;
	screenX: number;
	left: number;
	right: number;
	draw: (visLeft: number, visRight: number) => void;
};

type FramebufferCache = {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	img: ImageData;
	zBuffer: Float32Array;
	w: number;
	h: number;
};

let fbCache: FramebufferCache | null = null;

function getFramebuffer(width: number, height: number): FramebufferCache {
	const aspect = Math.max(0.35, width / Math.max(1, height));
	// ~92k internal retro-3D pixels -> razor-sharp boomer-shooter look at locked 60fps
	const targetPixels = 92_000;
	const fbW = clamp(Math.round(Math.sqrt(targetPixels * aspect)), 180, 440);
	const fbH = clamp(Math.round(fbW / aspect), 140, 420);

	if (fbCache && fbCache.w === fbW && fbCache.h === fbH) {
		return fbCache;
	}

	const canvas = document.createElement("canvas");
	canvas.width = fbW;
	canvas.height = fbH;
	const ctx = canvas.getContext("2d", { alpha: false });
	if (!ctx) {
		throw new Error("Could not acquire 2D framebuffer context");
	}
	const img = ctx.createImageData(fbW, fbH);
	fbCache = {
		canvas,
		ctx,
		img,
		zBuffer: new Float32Array(fbW),
		w: fbW,
		h: fbH,
	};
	return fbCache;
}

export function computeHorizonY(height: number, pitch: number): number {
	return clamp(
		height * 0.5 + pitch * height * 0.34,
		height * 0.22,
		height * 0.78,
	);
}

function visibleClipRange(
	zBuffer: Float32Array,
	scaleX: number,
	leftPx: number,
	rightPx: number,
	depth: number,
	width: number,
): [number, number] | null {
	const cStart = clamp(Math.floor(leftPx / scaleX), 0, zBuffer.length - 1);
	const cEnd = clamp(Math.ceil(rightPx / scaleX), 0, zBuffer.length - 1);

	let visStart = -1;
	let visEnd = -1;
	for (let c = cStart; c <= cEnd; c += 1) {
		if (depth < zBuffer[c] + 0.14) {
			if (visStart === -1) visStart = c;
			visEnd = c;
		}
	}
	if (visStart === -1) return null;
	return [
		Math.max(0, visStart * scaleX),
		Math.min(width, (visEnd + 1) * scaleX),
	];
}

function collectDynamicLights(input: RenderInput): DynamicLight[] {
	const {
		maze,
		theme,
		playerX,
		playerY,
		playerAngle,
		projectiles,
		muzzleFlash,
		clock,
	} = input;
	const lights: DynamicLight[] = [];

	// 1. Muzzle flash illuminates nearby walls, floor, and ceiling in real time!
	if (muzzleFlash > 0.04) {
		const r = 5.4;
		lights.push({
			x: playerX + Math.cos(playerAngle) * 0.45,
			y: playerY + Math.sin(playerAngle) * 0.45,
			r: 120,
			g: 218,
			b: 255,
			radiusSq: r * r,
			invRadiusSq: 1 / (r * r),
			intensity: muzzleFlash * 0.92,
		});
	}

	// 2. Exit portal emerald beacon
	const gd2 = (maze.goal.x - playerX) ** 2 + (maze.goal.y - playerY) ** 2;
	if (gd2 < 14 * 14) {
		const r = 4.6;
		const pulse = 0.72 + 0.16 * Math.sin(clock * 4.5);
		lights.push({
			x: maze.goal.x,
			y: maze.goal.y,
			r: 52,
			g: 224,
			b: 158,
			radiusSq: r * r,
			invRadiusSq: 1 / (r * r),
			intensity: pulse,
		});
	}

	// 3. Flying enemy plasma bolts cast moving violet-magenta pools across floor & walls
	for (const proj of projectiles) {
		if (lights.length >= 6) break;
		const d2 = (proj.x - playerX) ** 2 + (proj.y - playerY) ** 2;
		if (d2 > 12 * 12) continue;
		const r = 3.2;
		lights.push({
			x: proj.x,
			y: proj.y,
			r: 232,
			g: 112,
			b: 252,
			radiusSq: r * r,
			invRadiusSq: 1 / (r * r),
			intensity: 0.78,
		});
	}

	// 4. Nearest wall torch sconces (grid === 3) cast warm flickering light into corridors
	const minGX = Math.max(0, Math.floor(playerX - 7));
	const maxGX = Math.min(maze.mapWidth - 1, Math.ceil(playerX + 7));
	const minGY = Math.max(0, Math.floor(playerY - 7));
	const maxGY = Math.min(maze.mapHeight - 1, Math.ceil(playerY + 7));
	const torchCandidates: Array<{ x: number; y: number; d2: number }> = [];

	for (let gy = minGY; gy <= maxGY; gy += 1) {
		for (let gx = minGX; gx <= maxGX; gx += 1) {
			if (readGrid(maze, gx, gy) !== 3) continue;
			const tx = gx + 0.5;
			const ty = gy + 0.5;
			const d2 = (tx - playerX) ** 2 + (ty - playerY) ** 2;
			if (d2 <= 7.5 * 7.5) {
				torchCandidates.push({ x: tx, y: ty, d2 });
			}
		}
	}
	torchCandidates.sort((a, b) => a.d2 - b.d2);

	const flicker = 0.58 + 0.1 * Math.sin(clock * 11.3) + 0.06 * Math.sin(clock * 19.7);
	const torchR = 3.7;
	for (let i = 0; i < Math.min(4, torchCandidates.length); i += 1) {
		const tc = torchCandidates[i];
		lights.push({
			x: tc.x,
			y: tc.y,
			r: theme.torchRgb.r,
			g: theme.torchRgb.g,
			b: theme.torchRgb.b,
			radiusSq: torchR * torchR,
			invRadiusSq: 1 / (torchR * torchR),
			intensity: flicker,
		});
	}

	return lights;
}

// Compute weapon transform & exact muzzle screen position (shared by viewmodel & shot tracers!)
function computeWeaponPose(input: RenderInput) {
	const { width, height, walkBob, recoil, reloading, reloadProgress } = input;
	const atlas = getLabyrinthAtlas();
	const sprite = atlas.weaponIdle;

	// Crisp pixel scale proportional to viewport, clearing mobile touch buttons cleanly
	const isMobileTouch = width < 1024;
	const scale = isMobileTouch
		? clamp(Math.min(width, height) / 145, 2.2, 3.6)
		: clamp(Math.min(width, height) / 128, 3.0, 5.2);
	const bobX = Math.sin(walkBob) * 7.5 * (scale / 3.8);
	const bobY = Math.abs(Math.cos(walkBob)) * 6.5 * (scale / 3.8);
	const reloadDip = reloading
		? Math.sin(reloadProgress * Math.PI) * 58 * (scale / 3.8)
		: 0;
	const kickX = recoil * 6 * (scale / 3.8);
	const kickY = recoil * 20 * (scale / 3.8);
	const rot =
		-recoil * 0.055 + (reloading ? 0.22 * Math.sin(reloadProgress * Math.PI) : 0);

	// Classic Doom/Hexen lower center-right placement (centered enough on mobile to sit between thumbstick & fire button!)
	const drawW = sprite.width * scale;
	const drawH = sprite.height * scale;
	const anchorXRatio = width < 520 ? 0.53 : width < 1024 ? 0.57 : 0.61;
	const pivotX = width * anchorXRatio + bobX + kickX;
	const pivotY = height + 6 + bobY + kickY + reloadDip;
	const offsetX = -drawW * 0.54;
	const offsetY = -drawH * 0.94;

	// Local pixel (24.5, 6) is exact muzzle bore center inside the 68x54 weapon sprite
	const localMuzzleX = offsetX + 24.5 * scale;
	const localMuzzleY = offsetY + 6 * scale;
	const cosR = Math.cos(rot);
	const sinR = Math.sin(rot);
	const muzzleX = pivotX + localMuzzleX * cosR - localMuzzleY * sinR;
	const muzzleY = pivotY + localMuzzleX * sinR + localMuzzleY * cosR;

	return {
		scale,
		drawW,
		drawH,
		pivotX,
		pivotY,
		offsetX,
		offsetY,
		rot,
		muzzleX,
		muzzleY,
	};
}

function drawWeaponAndCrosshair(
	input: RenderInput,
	pose: ReturnType<typeof computeWeaponPose>,
): void {
	const {
		ctx,
		width,
		height,
		muzzleFlash,
		ammo,
		magSize,
		reloading,
		reloadProgress,
		recoil,
		hitMarker,
		aimingAtEnemy,
		playing,
	} = input;

	const atlas = getLabyrinthAtlas();
	const firing = muzzleFlash > 0.25;
	const weaponSprite = firing ? atlas.weaponFire : atlas.weaponIdle;

	ctx.save();
	ctx.globalAlpha = playing ? 1 : 0.44;
	ctx.imageSmoothingEnabled = false;

	// 1. Pixel-art starburst muzzle flash behind/at barrel tip
	if (muzzleFlash > 0.05) {
		const mf = muzzleFlash;
		const flashSize = pose.scale * 22 * (0.72 + 0.42 * mf);

		// Soft cyan bloom behind crisp starburst
		const glow = ctx.createRadialGradient(
			pose.muzzleX,
			pose.muzzleY,
			2,
			pose.muzzleX,
			pose.muzzleY,
			flashSize * 1.15,
		);
		glow.addColorStop(0, `rgba(224, 242, 254, ${(mf * 0.85).toFixed(3)})`);
		glow.addColorStop(0.45, `rgba(56, 189, 248, ${(mf * 0.45).toFixed(3)})`);
		glow.addColorStop(1, "rgba(56, 189, 248, 0)");
		ctx.fillStyle = glow;
		ctx.beginPath();
		ctx.arc(pose.muzzleX, pose.muzzleY, flashSize * 1.15, 0, TAU);
		ctx.fill();

		ctx.save();
		ctx.translate(Math.round(pose.muzzleX), Math.round(pose.muzzleY));
		ctx.rotate((1 - mf) * 0.65);
		ctx.globalAlpha = clamp(mf * 1.25, 0, 1) * (playing ? 1 : 0.44);
		ctx.drawImage(
			atlas.muzzleFlash,
			Math.round(-flashSize * 0.5),
			Math.round(-flashSize * 0.5),
			Math.round(flashSize),
			Math.round(flashSize),
		);
		ctx.restore();
	}

	// 2. Crisp handcrafted pixel-art Runic Rail-Carbine viewmodel
	ctx.save();
	ctx.translate(Math.round(pose.pivotX), Math.round(pose.pivotY));
	ctx.rotate(pose.rot);
	ctx.drawImage(
		weaponSprite,
		Math.round(pose.offsetX),
		Math.round(pose.offsetY),
		Math.round(pose.drawW),
		Math.round(pose.drawH),
	);

	// 3. Live crystalline energy charge strip embedded along top barrel spine!
	const ammoRatio = reloading
		? reloadProgress
		: magSize > 0
			? ammo / magSize
			: 0;
	const stripColor = reloading
		? "#fbbf24"
		: ammoRatio <= 0.25
			? "#fb7185"
			: "#56ccf2";
	const coreColor = reloading
		? "#fef3c7"
		: ammoRatio <= 0.25
			? "#ffe4e6"
			: "#e0f2fe";

	if (ammoRatio > 0.01) {
		// Foreshortened barrel spine channel runs from local (32.4, 30.0) -> (26.8, 13.0)
		const x0 = pose.offsetX + 32.4 * pose.scale;
		const y0 = pose.offsetY + 30.0 * pose.scale;
		const x1 = pose.offsetX + 26.8 * pose.scale;
		const y1 = pose.offsetY + 13.0 * pose.scale;
		const ex = x0 + (x1 - x0) * ammoRatio;
		const ey = y0 + (y1 - y0) * ammoRatio;

		ctx.lineCap = "butt";
		ctx.strokeStyle = stripColor;
		ctx.lineWidth = Math.max(2.5, pose.scale * 2.8);
		ctx.beginPath();
		ctx.moveTo(x0, y0);
		ctx.lineTo(ex, ey);
		ctx.stroke();

		ctx.strokeStyle = coreColor;
		ctx.lineWidth = Math.max(1.2, pose.scale * 1.15);
		ctx.beginPath();
		ctx.moveTo(x0, y0);
		ctx.lineTo(ex, ey);
		ctx.stroke();
	}
	ctx.restore();
	ctx.restore();

	// 4. Precision Center Crosshair & Reactive Hit-Marker
	if (!playing) return;
	const cx = Math.round(width * 0.5);
	const cy = Math.round(height * 0.5);
	const gap = 5 + recoil * 7;
	const arm = 7;
	const crossColor = aimingAtEnemy ? "#fb7185" : "rgba(236, 232, 224, 0.9)";

	ctx.save();
	ctx.strokeStyle = "rgba(8, 10, 16, 0.78)";
	ctx.lineWidth = 3.2;
	ctx.lineCap = "square";
	ctx.beginPath();
	ctx.moveTo(cx - gap - arm, cy);
	ctx.lineTo(cx - gap, cy);
	ctx.moveTo(cx + gap, cy);
	ctx.lineTo(cx + gap + arm, cy);
	ctx.moveTo(cx, cy - gap - arm);
	ctx.lineTo(cx, cy - gap);
	ctx.moveTo(cx, cy + gap);
	ctx.lineTo(cx, cy + gap + arm);
	ctx.stroke();

	ctx.strokeStyle = crossColor;
	ctx.lineWidth = 1.6;
	ctx.stroke();

	ctx.fillStyle = aimingAtEnemy ? "#fb7185" : "#67e8f9";
	ctx.fillRect(cx - 1, cy - 1, 2, 2);

	if (hitMarker.timer > 0) {
		const a = clamp(hitMarker.timer / 0.18, 0, 1);
		const spread = 6 + (1 - a) * 4;
		const len = hitMarker.kind === "kill" ? 9 : 7;
		ctx.globalAlpha = a;
		ctx.strokeStyle =
			hitMarker.kind === "kill"
				? "#f43f5e"
				: hitMarker.kind === "crit"
					? "#fde047"
					: "#ffffff";
		ctx.lineWidth = hitMarker.kind === "kill" ? 2.6 : 2;
		ctx.beginPath();
		for (const [sx, sy] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		] as const) {
			ctx.moveTo(cx + sx * spread, cy + sy * spread);
			ctx.lineTo(cx + sx * (spread + len), cy + sy * (spread + len));
		}
		ctx.stroke();
	}

	if (reloading) {
		ctx.globalAlpha = 0.88;
		ctx.strokeStyle = "#fbbf24";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(
			cx,
			cy,
			16,
			-Math.PI * 0.5,
			-Math.PI * 0.5 + reloadProgress * TAU,
		);
		ctx.stroke();
	}
	ctx.restore();
}

function drawMinimap(input: RenderInput): void {
	const {
		ctx,
		width,
		height,
		clock,
		maze,
		theme,
		playerX,
		playerY,
		playerAngle,
		enemies,
		pickups,
		radarPulse,
		radarMaxRange,
	} = input;

	const maxSize = width < 420 ? 92 : height < 340 ? 88 : 132;
	const tilePx = clamp(
		Math.floor(maxSize / Math.max(maze.mapWidth, maze.mapHeight)),
		3,
		6,
	);
	const mapW = maze.mapWidth * tilePx;
	const mapH = maze.mapHeight * tilePx;
	const pad = 8;
	const panelW = mapW + pad * 2;
	const panelH = mapH + pad * 2;
	const panelX = width - panelW - 10;
	const panelY = 10;
	const ox = panelX + pad;
	const oy = panelY + pad;

	ctx.save();

	// Outer obsidian frame with subtle antique-brass corner accents
	ctx.fillStyle = "rgba(8, 10, 16, 0.88)";
	ctx.strokeStyle = "rgba(148, 163, 184, 0.34)";
	ctx.lineWidth = 1.25;
	ctx.beginPath();
	ctx.roundRect(panelX, panelY, panelW, panelH, 10);
	ctx.fill();
	ctx.stroke();

	// Recessed inner map well
	ctx.fillStyle = "#06080e";
	ctx.fillRect(ox - 1, oy - 1, mapW + 2, mapH + 2);

	// Crisp corner brass L-brackets
	ctx.strokeStyle = "rgba(217, 164, 65, 0.58)";
	ctx.lineWidth = 1.5;
	const br = 6;
	ctx.beginPath();
	ctx.moveTo(panelX + 2, panelY + br + 2);
	ctx.lineTo(panelX + 2, panelY + 2);
	ctx.lineTo(panelX + br + 2, panelY + 2);
	ctx.moveTo(panelX + panelW - br - 2, panelY + 2);
	ctx.lineTo(panelX + panelW - 2, panelY + 2);
	ctx.lineTo(panelX + panelW - 2, panelY + br + 2);
	ctx.moveTo(panelX + 2, panelY + panelH - br - 2);
	ctx.lineTo(panelX + 2, panelY + panelH - 2);
	ctx.lineTo(panelX + br + 2, panelY + panelH - 2);
	ctx.moveTo(panelX + panelW - br - 2, panelY + panelH - 2);
	ctx.lineTo(panelX + panelW - 2, panelY + panelH - 2);
	ctx.lineTo(panelX + panelW - 2, panelY + panelH - br - 2);
	ctx.stroke();

	// Fog-of-war explored tiles with crisp wall top-lip highlight
	for (let gy = 0; gy < maze.mapHeight; gy += 1) {
		for (let gx = 0; gx < maze.mapWidth; gx += 1) {
			const idx = gy * maze.mapWidth + gx;
			if (!maze.explored[idx]) continue;
			const cell = maze.grid[idx];
			const tx = ox + gx * tilePx;
			const ty = oy + gy * tilePx;
			if (cell !== 0) {
				ctx.fillStyle = theme.mapWall;
				ctx.fillRect(tx, ty, tilePx, tilePx);
				ctx.fillStyle = cell === 2 ? theme.shardColor : theme.mapWallTop;
				ctx.globalAlpha = cell === 2 ? 0.55 : 0.72;
				ctx.fillRect(tx, ty, tilePx, 1);
				ctx.globalAlpha = 1;
			} else {
				ctx.fillStyle = theme.mapFloor;
				ctx.fillRect(tx, ty, tilePx, tilePx);
			}
		}
	}

	// Goal Portal: pulsing emerald diamond beacon
	const gx = ox + maze.goal.x * tilePx;
	const gy = oy + maze.goal.y * tilePx;
	const gPulse = 0.75 + 0.25 * Math.sin(clock * 5.2);
	const gr = Math.max(3, tilePx * 0.68);
	ctx.save();
	ctx.globalAlpha = gPulse;
	ctx.fillStyle = theme.goalColor;
	ctx.beginPath();
	ctx.moveTo(gx, gy - gr);
	ctx.lineTo(gx + gr, gy);
	ctx.lineTo(gx, gy + gr);
	ctx.lineTo(gx - gr, gy);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = "#ecfdf5";
	ctx.fillRect(Math.round(gx - 1), Math.round(gy - 1), 2, 2);
	ctx.restore();

	// Pickups (diamonds for shards, tiny crosses for medkits)
	for (const p of pickups) {
		if (p.collected) continue;
		const idx = Math.floor(p.y) * maze.mapWidth + Math.floor(p.x);
		if (!maze.explored[idx] && radarPulse <= 0) continue;
		const px = ox + p.x * tilePx;
		const py = oy + p.y * tilePx;
		if (p.kind === "medkit") {
			ctx.fillStyle = "#4ade80";
			ctx.fillRect(Math.round(px - 2.5), Math.round(py - 0.8), 5, 1.6);
			ctx.fillRect(Math.round(px - 0.8), Math.round(py - 2.5), 1.6, 5);
		} else {
			const r = Math.max(2, tilePx * 0.44);
			ctx.fillStyle = theme.shardColor;
			ctx.beginPath();
			ctx.moveTo(px, py - r);
			ctx.lineTo(px + r * 0.85, py);
			ctx.lineTo(px, py + r);
			ctx.lineTo(px - r * 0.85, py);
			ctx.closePath();
			ctx.fill();
		}
	}

	// Sonar radar expanding wave
	if (radarPulse > 0 && radarPulse <= radarMaxRange) {
		ctx.save();
		ctx.beginPath();
		ctx.rect(ox, oy, mapW, mapH);
		ctx.clip();
		ctx.strokeStyle = "rgba(86, 204, 242, 0.72)";
		ctx.lineWidth = 1.6;
		ctx.beginPath();
		ctx.arc(
			ox + playerX * tilePx,
			oy + playerY * tilePx,
			radarPulse * tilePx,
			0,
			TAU,
		);
		ctx.stroke();
		ctx.restore();
	}

	// Revealed / alerted enemies
	for (const enemy of enemies) {
		if (enemy.hp <= 0) continue;
		if (enemy.revealedUntil < clock && !enemy.alert) continue;
		const ex = ox + enemy.x * tilePx;
		const ey = oy + enemy.y * tilePx;
		ctx.fillStyle =
			enemy.kind === "wraith"
				? "#e879f9"
				: enemy.kind === "brute"
					? "#fb923c"
					: "#f43f5e";
		ctx.beginPath();
		ctx.arc(ex, ey, Math.max(2.1, tilePx * 0.46), 0, TAU);
		ctx.fill();
	}

	// Player FOV cone & directional arrow chevron
	const px = ox + playerX * tilePx;
	const py = oy + playerY * tilePx;
	ctx.save();
	ctx.beginPath();
	ctx.rect(ox, oy, mapW, mapH);
	ctx.clip();
	const coneGrad = ctx.createRadialGradient(px, py, 1, px, py, tilePx * 4.2);
	coneGrad.addColorStop(0, "rgba(250, 204, 21, 0.34)");
	coneGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
	ctx.fillStyle = coneGrad;
	ctx.beginPath();
	ctx.moveTo(px, py);
	ctx.arc(px, py, tilePx * 4.2, playerAngle - FOV * 0.5, playerAngle + FOV * 0.5);
	ctx.closePath();
	ctx.fill();
	ctx.restore();

	ctx.save();
	ctx.translate(px, py);
	ctx.rotate(playerAngle);
	const ar = Math.max(3.4, tilePx * 0.72);
	ctx.fillStyle = "#090b10";
	ctx.beginPath();
	ctx.moveTo(ar + 1.2, 0);
	ctx.lineTo(-ar * 0.85, -ar * 0.75);
	ctx.lineTo(-ar * 0.35, 0);
	ctx.lineTo(-ar * 0.85, ar * 0.75);
	ctx.closePath();
	ctx.fill();

	ctx.fillStyle = "#fde047";
	ctx.beginPath();
	ctx.moveTo(ar, 0);
	ctx.lineTo(-ar * 0.65, -ar * 0.56);
	ctx.lineTo(-ar * 0.22, 0);
	ctx.lineTo(-ar * 0.65, ar * 0.56);
	ctx.closePath();
	ctx.fill();
	ctx.restore();

	// Crisp North cardinal pill on top edge of minimap bezel
	ctx.fillStyle = "rgba(8, 10, 16, 0.92)";
	ctx.fillRect(panelX + panelW * 0.5 - 6, panelY - 2, 12, 9);
	ctx.fillStyle = "#d9a441";
	ctx.font = "700 8px ui-monospace, SFMono-Regular, monospace";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText("N", panelX + panelW * 0.5, panelY + 3);

	ctx.restore();
}

export function renderLabyrinthFrame(input: RenderInput): void {
	const {
		ctx,
		width,
		height,
		dpr,
		clock,
		maze,
		theme,
		playerX,
		playerY,
		playerAngle,
		playerPitch,
		enemies,
		pickups,
		projectiles,
		decals,
		sparks,
		tracers,
		hurtFlash,
		showMinimap,
	} = input;

	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	const horizon = computeHorizonY(height, playerPitch);
	const projPlane = (width * 0.5) / Math.tan(FOV * 0.5);
	const projScale = computeProjScale(width, height);
	const textures = getThemeTextures(theme);
	const atlas = getLabyrinthAtlas();
	const lights = collectDynamicLights(input);

	// =========================================================================
	// 1. REAL PER-PIXEL 3D TEXTURED FLOOR, CEILING & WALL SOFTWARE FRAMEBUFFER
	// =========================================================================
	const fb = getFramebuffer(width, height);
	const fbW = fb.w;
	const fbH = fb.h;
	const data = fb.img.data;
	const zBuffer = fb.zBuffer;
	const scaleX = width / fbW;
	const horizonFb = (horizon / height) * fbH;
	const projScaleFb = (projScale / height) * fbH;
	const halfProjFb = projScaleFb * 0.5;

	const fogR = theme.fogRgb.r;
	const fogG = theme.fogRgb.g;
	const fogB = theme.fogRgb.b;
	const dirX = Math.cos(playerAngle);
	const dirY = Math.sin(playerAngle);
	const tanHalfFov = Math.tan(FOV * 0.5);
	const planeX = -dirY * tanHalfFov;
	const planeY = dirX * tanHalfFov;
	const rayDirX0 = dirX - planeX;
	const rayDirY0 = dirY - planeY;
	const rayDirX1 = dirX + planeX;
	const rayDirY1 = dirY + planeY;
	const invFbW = 1 / fbW;

	const floorRgba = textures.floor.rgba;
	const ceilRgba = textures.ceiling.rgba;
	const numLights = lights.length;

	// 1a. Perspective Floor & Coffered Ceiling Casting
	for (let y = 0; y < fbH; y += 1) {
		const isFloor = y >= horizonFb;
		const dy = Math.abs(y + 0.5 - horizonFb);
		const rowOff = y * fbW * 4;

		if (dy < 0.75) {
			for (let x = 0; x < fbW; x += 1) {
				const p = rowOff + x * 4;
				data[p] = fogR;
				data[p + 1] = fogG;
				data[p + 2] = fogB;
				data[p + 3] = 255;
			}
			continue;
		}

		const rowDist = halfProjFb / dy;
		// Atmospheric distance fog + subtle player lantern warmth
		const fog = clamp((rowDist - 0.85) / 11.5, 0, 0.94);
		const baseLight = (isFloor ? 0.96 : 0.78) * (1 - fog);
		const fogMulR = fogR * fog;
		const fogMulG = fogG * fog;
		const fogMulB = fogB * fog;

		const stepX = (rowDist * (rayDirX1 - rayDirX0)) * invFbW;
		const stepY = (rowDist * (rayDirY1 - rayDirY0)) * invFbW;
		let wx = playerX + rowDist * rayDirX0;
		let wy = playerY + rowDist * rayDirY0;

		const srcRgba = isFloor ? floorRgba : ceilRgba;
		const applyLights = numLights > 0 && rowDist < 12.5;

		for (let x = 0; x < fbW; x += 1) {
			const tx = Math.floor(wx * TEX_SIZE) & TEX_MASK;
			const ty = Math.floor(wy * TEX_SIZE) & TEX_MASK;
			const ti = (ty * TEX_SIZE + tx) * 4;

			let lr = baseLight;
			let lg = baseLight;
			let lb = baseLight;

			if (applyLights) {
				for (let li = 0; li < numLights; li += 1) {
					const lt = lights[li];
					const ldx = wx - lt.x;
					const ldy = wy - lt.y;
					const d2 = ldx * ldx + ldy * ldy;
					if (d2 < lt.radiusSq) {
						const att = (1 - d2 * lt.invRadiusSq);
						const w = att * att * lt.intensity * (isFloor ? 0.82 : 0.45);
						lr += (lt.r / 255) * w;
						lg += (lt.g / 255) * w;
						lb += (lt.b / 255) * w;
					}
				}
			}

			const p = rowOff + x * 4;
			const r = srcRgba[ti] * lr + fogMulR;
			const g = srcRgba[ti + 1] * lg + fogMulG;
			const b = srcRgba[ti + 2] * lb + fogMulB;
			data[p] = r > 255 ? 255 : r;
			data[p + 1] = g > 255 ? 255 : g;
			data[p + 2] = b > 255 ? 255 : b;
			data[p + 3] = 255;

			wx += stepX;
			wy += stepY;
		}
	}

	// 1b. Textured DDA Raycast Walls (Standard Ashlar, Rune Monoliths & Animated Sconces)
	const sconceFrame = Math.floor(clock * 8) % 3;
	const sconceTex = textures.sconceFrames[sconceFrame];

	for (let x = 0; x < fbW; x += 1) {
		const camX = ((x + 0.5) * invFbW) * 2 - 1;
		const rayAngle = playerAngle + Math.atan(camX * tanHalfFov);
		const hit = castRay(maze, playerX, playerY, rayAngle, playerAngle);
		zBuffer[x] = hit.perpDist;

		const wallH = projScaleFb / hit.perpDist;
		const wallTopF = horizonFb - wallH * 0.5;
		const drawStart = Math.max(0, Math.floor(wallTopF));
		const drawEnd = Math.min(fbH - 1, Math.ceil(wallTopF + wallH));

		let tex: TextureBuffer = textures.standard;
		if (hit.wallType === 2) tex = textures.accent;
		else if (hit.wallType === 3) tex = sconceTex;

		const texX = clamp(Math.floor(hit.texU * TEX_SIZE), 0, TEX_MASK);
		const fog = clamp((hit.perpDist - 1.1) / 13.5, 0, 0.92);
		const sideShade = hit.side === 1 ? 0.78 : 1.0;

		// Dynamic point-light accumulation for this wall strip
		let addR = 0;
		let addG = 0;
		let addB = 0;
		if (numLights > 0 && hit.perpDist < 14) {
			for (let li = 0; li < numLights; li += 1) {
				const lt = lights[li];
				const ldx = hit.hitX - lt.x;
				const ldy = hit.hitY - lt.y;
				const d2 = ldx * ldx + ldy * ldy;
				if (d2 < lt.radiusSq) {
					const att = 1 - d2 * lt.invRadiusSq;
					const w = att * att * lt.intensity * 0.85;
					addR += (lt.r / 255) * w;
					addG += (lt.g / 255) * w;
					addB += (lt.b / 255) * w;
				}
			}
		}

		const baseShade = sideShade * (1 - fog);
		const lr = baseShade + addR;
		const lg = baseShade + addG;
		const lb = baseShade + addB;
		const fogMulR = fogR * fog;
		const fogMulG = fogG * fog;
		const fogMulB = fogB * fog;

		const step = TEX_SIZE / Math.max(1, wallH);
		let texPos = (drawStart - wallTopF) * step;
		const tRgba = tex.rgba;
		const tEm = tex.emissive;

		for (let y = drawStart; y <= drawEnd; y += 1) {
			const texY = clamp(Math.floor(texPos), 0, TEX_MASK);
			texPos += step;

			const ti = texY * TEX_SIZE + texX;
			const t4 = ti * 4;
			const em = tEm[ti];
			const p = (y * fbW + x) * 4;

			if (em === 0) {
				const r = tRgba[t4] * lr + fogMulR;
				const g = tRgba[t4 + 1] * lg + fogMulG;
				const b = tRgba[t4 + 2] * lb + fogMulB;
				data[p] = r > 255 ? 255 : r;
				data[p + 1] = g > 255 ? 255 : g;
				data[p + 2] = b > 255 ? 255 : b;
				data[p + 3] = 255;
			} else {
				// Emissive runes & torch flames shine clearly through corridor shadows!
				const emFrac = em / 255;
				const effFog = fog * (1 - emFrac * 0.78);
				const eR = tRgba[t4] * (lr * (1 - emFrac) + emFrac * (1 - effFog)) + fogR * effFog;
				const eG = tRgba[t4 + 1] * (lg * (1 - emFrac) + emFrac * (1 - effFog)) + fogG * effFog;
				const eB = tRgba[t4 + 2] * (lb * (1 - emFrac) + emFrac * (1 - effFog)) + fogB * effFog;
				data[p] = eR > 255 ? 255 : eR;
				data[p + 1] = eG > 255 ? 255 : eG;
				data[p + 2] = eB > 255 ? 255 : eB;
				data[p + 3] = 255;
			}
		}
	}

	// Blit crisp retro-3D framebuffer to display canvas
	fb.ctx.putImageData(fb.img, 0, 0);
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(fb.canvas, 0, 0, fbW, fbH, 0, 0, width, height);
	ctx.restore();

	// =========================================================================
	// 2. PERSPECTIVE-FORESHORTENED WALL IMPACT CRATERS & COOLING EMBERS
	// =========================================================================
	for (const decal of decals) {
		const dx = decal.x - playerX;
		const dy = decal.y - playerY;
		const rawDist = Math.hypot(dx, dy);
		if (rawDist < 0.2 || rawDist > 16) continue;

		const angleToDecal = Math.atan2(dy, dx);
		const relAngle = wrapAngle(angleToDecal - playerAngle);
		if (Math.abs(relAngle) > FOV * 0.62) continue;

		const perpDist = rawDist * Math.cos(relAngle);
		if (perpDist <= 0.12) continue;

		const sx = width * 0.5 + Math.tan(relAngle) * projPlane;
		const wallH = projScale / perpDist;
		const sy = horizon - wallH * 0.5 + wallH * decal.heightRatio;

		const viewCos = Math.abs(
			decal.side === 0 ? Math.cos(angleToDecal) : Math.sin(angleToDecal),
		);
		const radiusY = clamp(wallH * 0.032, 1.8, 14);
		const radiusX = Math.max(1.1, radiusY * clamp(viewCos, 0.22, 1));

		const clip = visibleClipRange(
			zBuffer,
			scaleX,
			sx - radiusX * 1.5,
			sx + radiusX * 1.5,
			perpDist - 0.08,
			width,
		);
		if (!clip) continue;

		const lifeRatio = 1 - clamp(decal.age / decal.maxAge, 0, 1);
		const fadeAlpha = lifeRatio < 0.25 ? lifeRatio / 0.25 : 1;
		const emberHeat = clamp(1 - decal.age / 2.2, 0, 1);
		const fogFade = clamp(1 - perpDist / 14, 0.14, 1);

		ctx.save();
		ctx.beginPath();
		ctx.rect(clip[0], 0, clip[1] - clip[0], height);
		ctx.clip();

		// Outer charred blast ring
		ctx.globalAlpha = 0.55 * fadeAlpha * fogFade;
		ctx.fillStyle = "#07090f";
		ctx.beginPath();
		ctx.ellipse(sx, sy, radiusX * 1.35, radiusY * 1.35, 0, 0, TAU);
		ctx.fill();

		// Dark stone pockmark crater
		ctx.globalAlpha = 0.9 * fadeAlpha * fogFade;
		ctx.fillStyle = "#020306";
		ctx.beginPath();
		ctx.ellipse(sx, sy, radiusX * 0.65, radiusY * 0.65, 0, 0, TAU);
		ctx.fill();

		// Hot cooling plasma ember core
		if (emberHeat > 0.02) {
			ctx.globalAlpha = emberHeat * 0.95 * fogFade;
			ctx.fillStyle = emberHeat > 0.5 ? "#7dd3fc" : "#fb923c";
			ctx.beginPath();
			ctx.ellipse(sx, sy, radiusX * 0.42, radiusY * 0.42, 0, 0, TAU);
			ctx.fill();
		}
		ctx.restore();
	}

	// =========================================================================
	// 3. PIXEL-ART 3D BILLBOARD SPRITES (Portal, Pickups, Enemies, Fireballs)
	// =========================================================================
	const sprites: ProjectedSprite[] = [];

	// 3a. Animated Gothic Exit Portal Archway
	{
		const dx = maze.goal.x - playerX;
		const dy = maze.goal.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) < FOV * 0.68) {
			const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
			if (perpDist > 0.2) {
				const sx = width * 0.5 + Math.tan(rel) * projPlane;
				const unitH = projScale / perpDist;
				const drawH = unitH * 0.96;
				const pFrame = atlas.portal[Math.floor(clock * 6) % 3];
				const drawW = drawH * (pFrame.width / pFrame.height);
				const baseY = horizon + unitH * 0.5;
				const topY = baseY - drawH;

				sprites.push({
					perpDist,
					screenX: sx,
					left: sx - drawW * 0.72,
					right: sx + drawW * 0.72,
					draw: (vl, vr) => {
						ctx.save();
						ctx.beginPath();
						ctx.rect(vl, 0, vr - vl, height);
						ctx.clip();

						// Emerald floor light spill beneath archway
						const g = ctx.createRadialGradient(
							sx,
							baseY - drawH * 0.04,
							2,
							sx,
							baseY - drawH * 0.04,
							drawW * 0.68,
						);
						g.addColorStop(0, "rgba(52, 211, 153, 0.44)");
						g.addColorStop(1, "rgba(52, 211, 153, 0)");
						ctx.fillStyle = g;
						ctx.beginPath();
						ctx.ellipse(
							sx,
							baseY - drawH * 0.02,
							drawW * 0.68,
							drawH * 0.12,
							0,
							0,
							TAU,
						);
						ctx.fill();

						ctx.imageSmoothingEnabled = false;
						ctx.drawImage(
							pFrame,
							Math.round(sx - drawW * 0.5),
							Math.round(topY),
							Math.round(drawW),
							Math.round(drawH),
						);

						// Subtle rising emerald pixel motes
						ctx.fillStyle = "#a7f3d0";
						const moteSz = Math.max(2, Math.round(drawH * 0.026));
						for (let m = 0; m < 4; m += 1) {
							const phase = (clock * 0.7 + m * 0.27) % 1;
							const mx =
								sx + Math.sin(clock * 3.5 + m * 2.1) * drawW * 0.22;
							const my = baseY - drawH * (0.14 + phase * 0.66);
							ctx.globalAlpha = (1 - phase) * 0.85;
							ctx.fillRect(Math.round(mx), Math.round(my), moteSz, moteSz);
						}
						ctx.restore();
					},
				});
			}
		}
	}

	// 3b. Pixel-Art Pickups (Aether Shards & Medkit Elixirs)
	for (const pickup of pickups) {
		if (pickup.collected) continue;
		const dx = pickup.x - playerX;
		const dy = pickup.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.64) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.18) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const sprite =
			pickup.kind === "medkit"
				? atlas.medkit
				: atlas.shard[Math.floor(clock * 4 + pickup.id) % 2];
		const drawH = unitH * (pickup.kind === "medkit" ? 0.36 : 0.42);
		const drawW = drawH * (sprite.width / sprite.height);
		const baseY = horizon + unitH * 0.5;
		const hover = Math.sin(clock * 4.2 + pickup.id) * unitH * 0.04;
		const topY = baseY - drawH - unitH * 0.12 + hover;
		const fogDim = clamp(1 - (perpDist - 2) / 14, 0.28, 1);

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - drawW * 0.8,
			right: sx + drawW * 0.8,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();

				// Ground contact shadow + colored glow pool
				const col = pickup.kind === "medkit" ? "#4ade80" : theme.shardColor;
				ctx.fillStyle = "rgba(5, 7, 12, 0.46)";
				ctx.beginPath();
				ctx.ellipse(sx, baseY - drawH * 0.05, drawW * 0.55, drawH * 0.12, 0, 0, TAU);
				ctx.fill();

				ctx.globalAlpha = 0.25 * fogDim;
				ctx.fillStyle = col;
				ctx.beginPath();
				ctx.ellipse(sx, baseY - drawH * 0.05, drawW * 0.72, drawH * 0.16, 0, 0, TAU);
				ctx.fill();

				ctx.globalAlpha = fogDim;
				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(
					sprite,
					Math.round(sx - drawW * 0.5),
					Math.round(topY),
					Math.round(drawW),
					Math.round(drawH),
				);
				ctx.restore();
			},
		});
	}

	// 3c. Handcrafted Pixel-Art Enemies (Stalker, Wraith, Brute)
	for (const enemy of enemies) {
		if (enemy.hp <= 0) continue;
		const dx = enemy.x - playerX;
		const dy = enemy.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.68) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.22) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const set =
			enemy.kind === "brute"
				? atlas.brute
				: enemy.kind === "wraith"
					? atlas.wraith
					: atlas.stalker;
		const drawH =
			unitH *
			(enemy.kind === "brute" ? 0.94 : enemy.kind === "wraith" ? 0.8 : 0.86);
		const drawW = drawH * (set.width / set.height);
		const baseY = horizon + unitH * 0.5;
		const hover =
			enemy.kind === "wraith"
				? -unitH * 0.08 + Math.sin(clock * 4.8 + enemy.animPhase) * unitH * 0.035
				: 0;
		const topY = baseY - drawH + hover;

		const walkRate = enemy.kind === "brute" ? 5 : enemy.kind === "wraith" ? 4 : 7.5;
		const walkIdx = Math.floor(clock * walkRate + enemy.animPhase) % 2;
		const windup = enemy.windupTimer > 0;
		const flash = enemy.hitFlash > 0;

		const sprite = flash
			? windup
				? set.flash[2]
				: set.flash[walkIdx]
			: windup
				? set.attack
				: set.walk[walkIdx];

		const fogVis = clamp(1 - (perpDist - 2.4) / 14.5, 0.22, 1);

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - drawW * 0.6,
			right: sx + drawW * 0.6,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();

				// Ground contact shadow anchoring enemy onto flagstones
				ctx.fillStyle = "rgba(4, 6, 10, 0.56)";
				ctx.beginPath();
				ctx.ellipse(
					sx,
					baseY - unitH * 0.02,
					drawW * 0.42,
					unitH * 0.065,
					0,
					0,
					TAU,
				);
				ctx.fill();

				// Subtle telegraph warning aura when enemy winds up an attack
				if (windup && !flash) {
					const aura = ctx.createRadialGradient(
						sx,
						topY + drawH * 0.44,
						2,
						sx,
						topY + drawH * 0.44,
						drawW * 0.62,
					);
					aura.addColorStop(0, "rgba(253, 224, 71, 0.36)");
					aura.addColorStop(1, "rgba(253, 224, 71, 0)");
					ctx.fillStyle = aura;
					ctx.beginPath();
					ctx.arc(sx, topY + drawH * 0.44, drawW * 0.62, 0, TAU);
					ctx.fill();
				}

				ctx.globalAlpha = flash ? 1 : fogVis;
				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(
					sprite,
					Math.round(sx - drawW * 0.5),
					Math.round(topY),
					Math.round(drawW),
					Math.round(drawH),
				);

				// Crisp pixel-bordered mini HP bar above wounded enemies
				if (enemy.hp < enemy.maxHp) {
					ctx.globalAlpha = clamp(fogVis + 0.15, 0.4, 1);
					const barW = Math.max(24, Math.round(drawW * 0.68));
					const barH = Math.max(3, Math.round(drawH * 0.032));
					const barX = Math.round(sx - barW * 0.5);
					const barY = Math.round(topY - barH - 6);
					ctx.fillStyle = "#08090f";
					ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
					ctx.fillStyle = "#2b1d28";
					ctx.fillRect(barX, barY, barW, barH);
					ctx.fillStyle = "#e0465c";
					ctx.fillRect(
						barX,
						barY,
						Math.max(1, Math.round(barW * (enemy.hp / enemy.maxHp))),
						barH,
					);
				}
				ctx.restore();
			},
		});
	}

	// 3d. Animated Pixel-Art Enemy Plasma Fireballs
	for (const proj of projectiles) {
		const dx = proj.x - playerX;
		const dy = proj.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.65) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.15) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const size = clamp(unitH * 0.28, 10, 68);
		const cy = horizon;
		const fbSprite = atlas.fireball[Math.floor(clock * 12 + proj.id) % 2];

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - size * 0.9,
			right: sx + size * 0.9,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();

				const glow = ctx.createRadialGradient(sx, cy, 2, sx, cy, size * 0.85);
				glow.addColorStop(0, "rgba(240, 171, 252, 0.55)");
				glow.addColorStop(1, "rgba(192, 38, 211, 0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(sx, cy, size * 0.85, 0, TAU);
				ctx.fill();

				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(
					fbSprite,
					Math.round(sx - size * 0.5),
					Math.round(cy - size * 0.5),
					Math.round(size),
					Math.round(size),
				);
				ctx.restore();
			},
		});
	}

	sprites.sort((a, b) => b.perpDist - a.perpDist);
	for (const sp of sprites) {
		const clip = visibleClipRange(
			zBuffer,
			scaleX,
			sp.left,
			sp.right,
			sp.perpDist,
			width,
		);
		if (!clip) continue;
		sp.draw(clip[0], clip[1]);
	}

	// Compute weapon pose once so shot tracers launch straight out of the barrel muzzle!
	const weaponPose = computeWeaponPose(input);

	// =========================================================================
	// 4. LAYERED ENERGY BOLT TRACERS (exact gun muzzle -> 3D hit point)
	// =========================================================================
	for (const tr of tracers) {
		const dx = tr.x2 - playerX;
		const dy = tr.y2 - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.72) continue;
		const perpDist = Math.max(0.15, Math.hypot(dx, dy) * Math.cos(rel));
		const endX = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const endY = horizon - unitH * 0.5 + unitH * tr.z2;

		const a = clamp(tr.life / tr.maxLife, 0, 1);
		ctx.save();
		ctx.lineCap = "round";
		// Outer cyan energy aura
		ctx.strokeStyle = `rgba(56, 189, 248, ${(a * 0.45).toFixed(3)})`;
		ctx.lineWidth = 6 * a;
		ctx.beginPath();
		ctx.moveTo(weaponPose.muzzleX, weaponPose.muzzleY);
		ctx.lineTo(endX, endY);
		ctx.stroke();

		// Hot white-cyan bolt core
		ctx.strokeStyle = `rgba(224, 242, 254, ${(a * 0.95).toFixed(3)})`;
		ctx.lineWidth = 2.2 * a;
		ctx.beginPath();
		ctx.moveTo(weaponPose.muzzleX, weaponPose.muzzleY);
		ctx.lineTo(endX, endY);
		ctx.stroke();

		// Crisp impact burst flash at hit point
		const burstR = clamp(12 * a, 2, 12);
		ctx.fillStyle = `rgba(224, 242, 254, ${(a * 0.9).toFixed(3)})`;
		ctx.fillRect(
			Math.round(endX - burstR * 0.5),
			Math.round(endY - burstR * 0.5),
			Math.round(burstR),
			Math.round(burstR),
		);
		ctx.restore();
	}

	// =========================================================================
	// 5. CRISP PIXEL-SQUARE 3D RICOCHET & HIT SPARKS
	// =========================================================================
	for (const sp of sparks) {
		const dx = sp.x - playerX;
		const dy = sp.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.65) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.14) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const col = clamp(Math.floor(sx / scaleX), 0, zBuffer.length - 1);
		if (perpDist > zBuffer[col] + 0.25) continue;

		const unitH = projScale / perpDist;
		const sy = horizon - unitH * 0.5 + unitH * sp.z;
		const sz = Math.max(2, Math.round(clamp((sp.size * unitH) / 72, 2, 9)));
		const a = clamp(sp.life / sp.maxLife, 0, 1);

		ctx.save();
		ctx.globalAlpha = a;
		ctx.fillStyle = "#08090f";
		ctx.fillRect(Math.round(sx - sz * 0.5) - 1, Math.round(sy - sz * 0.5) - 1, sz + 2, sz + 2);
		ctx.fillStyle = sp.color;
		ctx.fillRect(Math.round(sx - sz * 0.5), Math.round(sy - sz * 0.5), sz, sz);
		ctx.restore();
	}

	// =========================================================================
	// 6. SUBTLE ATMOSPHERIC DUNGEON EDGE VIGNETTE
	// =========================================================================
	const vig = ctx.createRadialGradient(
		width * 0.5,
		height * 0.5,
		Math.min(width, height) * 0.34,
		width * 0.5,
		height * 0.5,
		Math.max(width, height) * 0.74,
	);
	vig.addColorStop(0, "rgba(6, 8, 14, 0)");
	vig.addColorStop(1, "rgba(4, 6, 12, 0.44)");
	ctx.fillStyle = vig;
	ctx.fillRect(0, 0, width, height);

	// =========================================================================
	// 7. FIRST-PERSON PIXEL-ART WEAPON VIEWMODEL & CROSSHAIR
	// =========================================================================
	drawWeaponAndCrosshair(input, weaponPose);

	// 8. Red damage vignette flash
	if (hurtFlash > 0.01) {
		const hurtVig = ctx.createRadialGradient(
			width * 0.5,
			height * 0.5,
			Math.min(width, height) * 0.24,
			width * 0.5,
			height * 0.5,
			Math.max(width, height) * 0.7,
		);
		hurtVig.addColorStop(0, "rgba(239, 68, 68, 0)");
		hurtVig.addColorStop(
			1,
			`rgba(205, 32, 48, ${(hurtFlash * 0.5).toFixed(3)})`,
		);
		ctx.fillStyle = hurtVig;
		ctx.fillRect(0, 0, width, height);
	}

	// 9. Tactical dungeon cartographer minimap
	if (showMinimap) {
		drawMinimap(input);
	}
}
