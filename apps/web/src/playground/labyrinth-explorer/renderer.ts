import { castRay, readGrid } from "./maze";
import { TEX_SIZE, getThemeTextures } from "./textures";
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
	// Keeps wall bricks & sprites architecturally proportional on widescreen, landscape, and tall portrait screens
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

type ProjectedSprite = {
	perpDist: number;
	screenX: number;
	draw: (visLeft: number, visRight: number) => void;
	left: number;
	right: number;
};

export function computeHorizonY(height: number, pitch: number): number {
	return clamp(
		height * 0.5 + pitch * height * 0.34,
		height * 0.22,
		height * 0.78,
	);
}

function visibleClipRange(
	zBuffer: Float32Array,
	sliceW: number,
	leftPx: number,
	rightPx: number,
	depth: number,
	width: number,
): [number, number] | null {
	const cStart = clamp(Math.floor(leftPx / sliceW), 0, zBuffer.length - 1);
	const cEnd = clamp(Math.ceil(rightPx / sliceW), 0, zBuffer.length - 1);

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
		Math.max(0, visStart * sliceW),
		Math.min(width, (visEnd + 1) * sliceW),
	];
}

function drawEnemyBody(
	ctx: CanvasRenderingContext2D,
	cx: number,
	baseY: number,
	h: number,
	enemy: Enemy,
	clock: number,
): void {
	const w = h * (enemy.kind === "brute" ? 0.62 : enemy.kind === "wraith" ? 0.52 : 0.46);
	const bob = Math.sin(clock * 6 + enemy.animPhase) * h * 0.035;
	const topY = baseY - h + (enemy.kind === "wraith" ? -h * 0.08 + bob * 1.4 : bob * 0.4);
	const flash = enemy.hitFlash > 0;
	const windup = enemy.windupTimer > 0;

	ctx.save();
	// Ground contact shadow
	ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
	ctx.beginPath();
	ctx.ellipse(cx, baseY, w * 0.58, h * 0.075, 0, 0, TAU);
	ctx.fill();

	if (enemy.kind === "wraith") {
		// Floating arcane plasma sentinel
		const bodyY = topY + h * 0.42;
		const r = w * 0.42;

		// Outer rotating energy ring
		ctx.strokeStyle = flash
			? "#ffffff"
			: windup
				? "#fef08a"
				: "rgba(192, 132, 252, 0.85)";
		ctx.lineWidth = Math.max(1.5, h * 0.025);
		ctx.beginPath();
		ctx.ellipse(
			cx,
			bodyY,
			r * 1.38,
			r * 0.55,
			Math.sin(clock * 2.5 + enemy.animPhase) * 0.35,
			0,
			TAU,
		);
		ctx.stroke();

		// Core sphere
		const grad = ctx.createRadialGradient(
			cx - r * 0.25,
			bodyY - r * 0.25,
			r * 0.1,
			cx,
			bodyY,
			r,
		);
		if (flash) {
			grad.addColorStop(0, "#ffffff");
			grad.addColorStop(1, "#e9d5ff");
		} else {
			grad.addColorStop(0, "#7e22ce");
			grad.addColorStop(0.65, "#3b0764");
			grad.addColorStop(1, "#1e0536");
		}
		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.arc(cx, bodyY, r, 0, TAU);
		ctx.fill();

		// Glowing cyclops iris
		const eyeR = r * (windup ? 0.52 : 0.38);
		ctx.fillStyle = windup ? "#fef08a" : "#f472b6";
		ctx.shadowColor = windup ? "#facc15" : "#e879f9";
		ctx.shadowBlur = Math.max(6, r * 0.6);
		ctx.beginPath();
		ctx.arc(cx, bodyY, eyeR, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(cx, bodyY, eyeR * 0.42, 0, TAU);
		ctx.fill();
	} else if (enemy.kind === "brute") {
		// Heavy armored juggernaut
		const bodyFill = flash ? "#ffffff" : "#7c2d12";
		const armorFill = flash ? "#fef3c7" : "#431407";
		const coreColor = windup ? "#fef08a" : "#fb923c";

		// Heavy legs
		const stride = Math.sin(clock * 5.5 + enemy.animPhase) * h * 0.035;
		ctx.fillStyle = armorFill;
		ctx.fillRect(cx - w * 0.34, topY + h * 0.66, w * 0.24, h * 0.32 + stride);
		ctx.fillRect(cx + w * 0.1, topY + h * 0.66, w * 0.24, h * 0.32 - stride);

		// Broad torso & pauldrons
		ctx.fillStyle = bodyFill;
		ctx.beginPath();
		ctx.roundRect(cx - w * 0.46, topY + h * 0.2, w * 0.92, h * 0.5, w * 0.12);
		ctx.fill();

		ctx.fillStyle = armorFill;
		ctx.beginPath();
		ctx.arc(cx - w * 0.42, topY + h * 0.3, w * 0.18, 0, TAU);
		ctx.arc(cx + w * 0.42, topY + h * 0.3, w * 0.18, 0, TAU);
		ctx.fill();

		// Visored helm
		ctx.fillStyle = flash ? "#ffffff" : "#270e07";
		ctx.beginPath();
		ctx.roundRect(cx - w * 0.22, topY + h * 0.05, w * 0.44, h * 0.22, w * 0.08);
		ctx.fill();

		// Glowing visor slit + reactor chest core
		ctx.fillStyle = coreColor;
		ctx.shadowColor = coreColor;
		ctx.shadowBlur = 8;
		ctx.fillRect(cx - w * 0.14, topY + h * 0.13, w * 0.28, Math.max(2, h * 0.035));
		ctx.beginPath();
		ctx.arc(cx, topY + h * 0.42, w * 0.13, 0, TAU);
		ctx.fill();
	} else {
		// Crimson Stalker sentinel
		const cloakFill = flash ? "#ffffff" : enemy.alert ? "#991b1b" : "#7f1d1d";
		const darkFill = flash ? "#fecaca" : "#2b0909";
		const eyeColor = windup ? "#fef08a" : "#fb7185";
		const stride = Math.sin(clock * 8 + enemy.animPhase) * h * 0.04;

		// Tapered mantle & legs
		ctx.fillStyle = darkFill;
		ctx.fillRect(cx - w * 0.24, topY + h * 0.68, w * 0.16, h * 0.3 + stride);
		ctx.fillRect(cx + w * 0.08, topY + h * 0.68, w * 0.16, h * 0.3 - stride);

		ctx.fillStyle = cloakFill;
		ctx.beginPath();
		ctx.moveTo(cx, topY + h * 0.06);
		ctx.lineTo(cx + w * 0.44, topY + h * 0.32);
		ctx.lineTo(cx + w * 0.3, topY + h * 0.74);
		ctx.lineTo(cx - w * 0.3, topY + h * 0.74);
		ctx.lineTo(cx - w * 0.44, topY + h * 0.32);
		ctx.closePath();
		ctx.fill();

		// Hood & glowing eyes
		ctx.fillStyle = darkFill;
		ctx.beginPath();
		ctx.arc(cx, topY + h * 0.2, w * 0.22, 0, TAU);
		ctx.fill();

		ctx.fillStyle = eyeColor;
		ctx.shadowColor = eyeColor;
		ctx.shadowBlur = 7;
		ctx.fillRect(cx - w * 0.12, topY + h * 0.18, w * 0.08, Math.max(2, h * 0.032));
		ctx.fillRect(cx + w * 0.04, topY + h * 0.18, w * 0.08, Math.max(2, h * 0.032));

		// Glowing chest scar
		ctx.fillStyle = windup ? "#fef08a" : "rgba(251, 113, 133, 0.7)";
		ctx.beginPath();
		ctx.moveTo(cx, topY + h * 0.34);
		ctx.lineTo(cx + w * 0.07, topY + h * 0.46);
		ctx.lineTo(cx, topY + h * 0.56);
		ctx.lineTo(cx - w * 0.07, topY + h * 0.46);
		ctx.closePath();
		ctx.fill();
	}

	// Clean HP bar above wounded enemies
	if (enemy.hp < enemy.maxHp) {
		ctx.shadowBlur = 0;
		const barW = Math.max(24, w * 0.85);
		const barH = Math.max(3.5, h * 0.032);
		const barX = cx - barW * 0.5;
		const barY = topY - barH - 6;
		ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
		ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
		ctx.fillStyle = "#f43f5e";
		ctx.fillRect(barX, barY, barW * (enemy.hp / enemy.maxHp), barH);
	}
	ctx.restore();
}

function drawWeaponAndCrosshair(input: RenderInput): void {
	const {
		ctx,
		width,
		height,
		clock,
		walkBob,
		recoil,
		muzzleFlash,
		ammo,
		magSize,
		reloading,
		reloadProgress,
		hitMarker,
		aimingAtEnemy,
		playing,
	} = input;

	// --- Sleek First-Person Sci-Fi Pulse Carbine (lower right-center, crisp layered silhouette) ---
	const gunScale = clamp(Math.min(width, height) / 480, 0.58, 1.15);
	const reloadDip = reloading
		? Math.sin(reloadProgress * Math.PI) * 62 * gunScale
		: 0;
	const bobX = Math.sin(walkBob * 1.0) * 6 * gunScale;
	const bobY = Math.abs(Math.cos(walkBob * 1.0)) * 5 * gunScale;
	const kickY = recoil * 18 * gunScale;
	const kickScale = 1 + recoil * 0.045;

	const baseX = width * 0.65 + bobX;
	const baseY = height + 12 * gunScale + bobY + kickY + reloadDip;

	ctx.save();
	ctx.globalAlpha = playing ? 1 : 0.42;
	ctx.translate(baseX, baseY);
	ctx.scale(gunScale * kickScale, gunScale * kickScale);
	ctx.rotate(
		-0.12 - recoil * 0.075 + (reloading ? 0.24 * Math.sin(reloadProgress * Math.PI) : 0),
	);

	// Muzzle flash star & ambient gun-barrel rim glow
	if (muzzleFlash > 0) {
		const mf = muzzleFlash;
		const tipX = -52;
		const tipY = -152;
		const flashGrad = ctx.createRadialGradient(tipX, tipY, 2, tipX, tipY, 52 * mf);
		flashGrad.addColorStop(0, `rgba(255, 255, 255, ${mf})`);
		flashGrad.addColorStop(0.32, `rgba(125, 211, 252, ${mf * 0.88})`);
		flashGrad.addColorStop(0.7, `rgba(56, 189, 248, ${mf * 0.35})`);
		flashGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
		ctx.fillStyle = flashGrad;
		ctx.beginPath();
		ctx.arc(tipX, tipY, 52 * mf, 0, TAU);
		ctx.fill();
	}

	// Lower receiver & ergonomic grip
	ctx.fillStyle = "#0b1322";
	ctx.strokeStyle = "#334155";
	ctx.lineWidth = 1.6;
	ctx.beginPath();
	ctx.moveTo(-20, -68);
	ctx.lineTo(36, -54);
	ctx.lineTo(58, 26);
	ctx.lineTo(-10, 24);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	// Chamfered armored side cheek plate
	const cheekGrad = ctx.createLinearGradient(-40, -135, 38, -28);
	cheekGrad.addColorStop(0, "#334155");
	cheekGrad.addColorStop(0.5, "#1e293b");
	cheekGrad.addColorStop(1, "#0f172a");
	ctx.fillStyle = cheekGrad;
	ctx.beginPath();
	ctx.moveTo(-58, -142);
	ctx.lineTo(-22, -150);
	ctx.lineTo(42, -58);
	ctx.lineTo(20, -34);
	ctx.lineTo(-26, -46);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	// Brushed metallic upper barrel shroud
	const railGrad = ctx.createLinearGradient(-56, -148, 24, -54);
	railGrad.addColorStop(0, "#cbd5e1");
	railGrad.addColorStop(0.35, "#64748b");
	railGrad.addColorStop(1, "#1e293b");
	ctx.fillStyle = railGrad;
	ctx.beginPath();
	ctx.moveTo(-54, -144);
	ctx.lineTo(-26, -150);
	ctx.lineTo(24, -66);
	ctx.lineTo(-8, -58);
	ctx.closePath();
	ctx.fill();

	// Recessed dark muzzle ports / cooling vents along side
	ctx.fillStyle = "#020617";
	for (let v = 0; v < 3; v += 1) {
		const t = 0.28 + v * 0.16;
		const vx = -52 + t * 62;
		const vy = -132 + t * 76;
		ctx.beginPath();
		ctx.roundRect(vx, vy, 9, 4, 1.5);
		ctx.fill();
	}

	// Glowing ammo charge strip embedded along weapon top rail
	const ammoRatio = reloading ? reloadProgress : magSize > 0 ? ammo / magSize : 0;
	const stripColor = reloading
		? "#fbbf24"
		: ammoRatio <= 0.25
			? "#fb7185"
			: "#38bdf8";
	ctx.save();
	ctx.strokeStyle = "rgba(2, 6, 23, 0.92)";
	ctx.lineWidth = 8.5;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(-37, -132);
	ctx.lineTo(4, -66);
	ctx.stroke();

	if (ammoRatio > 0.01) {
		ctx.strokeStyle = stripColor;
		ctx.shadowColor = stripColor;
		ctx.shadowBlur = 10;
		ctx.lineWidth = 4.2;
		ctx.beginPath();
		ctx.moveTo(4, -66);
		ctx.lineTo(4 + (-37 - 4) * ammoRatio, -66 + (-132 + 66) * ammoRatio);
		ctx.stroke();
	}
	ctx.restore();

	// Twin holographic rear sight wings + cyan front bead
	ctx.strokeStyle = "#475569";
	ctx.fillStyle = "#1e293b";
	ctx.lineWidth = 1.4;
	ctx.beginPath();
	ctx.roundRect(-14, -68, 8, 12, 2);
	ctx.roundRect(14, -74, 8, 12, 2);
	ctx.fill();
	ctx.stroke();

	ctx.fillStyle = "#67e8f9";
	ctx.shadowColor = "#38bdf8";
	ctx.shadowBlur = 6;
	ctx.beginPath();
	ctx.arc(-40, -145, 2.8, 0, TAU);
	ctx.fill();
	ctx.restore();

	// --- Precision Center Crosshair & Hit Marker ---
	if (!playing) return;
	const cx = width * 0.5;
	const cy = height * 0.5;
	const gap = 5 + recoil * 7;
	const arm = 7;
	const crossColor = aimingAtEnemy ? "#fb7185" : "rgba(226, 232, 240, 0.88)";

	ctx.save();
	ctx.strokeStyle = "rgba(2, 6, 23, 0.7)";
	ctx.lineWidth = 3.2;
	ctx.lineCap = "round";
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

	ctx.fillStyle = aimingAtEnemy ? "#fb7185" : "#38bdf8";
	ctx.beginPath();
	ctx.arc(cx, cy, 1.8, 0, TAU);
	ctx.fill();

	// Dynamic X hit-marker on enemy hit / crit / kill
	if (hitMarker.timer > 0) {
		const a = clamp(hitMarker.timer / 0.18, 0, 1);
		const spread = 6 + (1 - a) * 4;
		const len = hitMarker.kind === "kill" ? 9 : 7;
		ctx.globalAlpha = a;
		ctx.strokeStyle =
			hitMarker.kind === "kill"
				? "#f43f5e"
				: hitMarker.kind === "crit"
					? "#facc15"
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

	// Reload progress arc right around crosshair!
	if (reloading) {
		ctx.globalAlpha = 0.85;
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

	// Ambient pulse on radar hint when idle
	void clock;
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

	const maxSize = width < 420 ? 86 : height < 340 ? 84 : 124;
	const tilePx = clamp(
		Math.floor(maxSize / Math.max(maze.mapWidth, maze.mapHeight)),
		3,
		6,
	);
	const mapW = maze.mapWidth * tilePx;
	const mapH = maze.mapHeight * tilePx;
	const pad = 6;
	const panelW = mapW + pad * 2;
	const panelH = mapH + pad * 2;
	const panelX = width - panelW - 10;
	const panelY = 10;
	const ox = panelX + pad;
	const oy = panelY + pad;

	ctx.save();
	ctx.fillStyle = "rgba(4, 10, 20, 0.8)";
	ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
	ctx.lineWidth = 1.25;
	ctx.beginPath();
	ctx.roundRect(panelX, panelY, panelW, panelH, 10);
	ctx.fill();
	ctx.stroke();

	// Fog-of-war explored maze tiles
	for (let gy = 0; gy < maze.mapHeight; gy += 1) {
		for (let gx = 0; gx < maze.mapWidth; gx += 1) {
			const idx = gy * maze.mapWidth + gx;
			if (!maze.explored[idx]) continue;
			const cell = maze.grid[idx];
			ctx.fillStyle = cell !== 0 ? theme.mapWall : theme.mapFloor;
			ctx.fillRect(ox + gx * tilePx, oy + gy * tilePx, tilePx, tilePx);
		}
	}

	// Goal portal (always subtly pulsing so player has directional orientation!)
	const gPulse = 0.7 + 0.3 * Math.sin(clock * 5);
	ctx.fillStyle = theme.goalColor;
	ctx.globalAlpha = gPulse;
	ctx.beginPath();
	ctx.arc(
		ox + maze.goal.x * tilePx,
		oy + maze.goal.y * tilePx,
		Math.max(2.6, tilePx * 0.65),
		0,
		TAU,
	);
	ctx.fill();
	ctx.globalAlpha = 1;

	// Pickups (shown once explored OR within sonar)
	for (const p of pickups) {
		if (p.collected) continue;
		const idx = Math.floor(p.y) * maze.mapWidth + Math.floor(p.x);
		if (!maze.explored[idx] && radarPulse <= 0) continue;
		ctx.fillStyle = p.kind === "medkit" ? "#4ade80" : theme.shardColor;
		ctx.beginPath();
		ctx.arc(ox + p.x * tilePx, oy + p.y * tilePx, Math.max(1.8, tilePx * 0.38), 0, TAU);
		ctx.fill();
	}

	// Sonar radar expanding wave ring
	if (radarPulse > 0 && radarPulse <= radarMaxRange) {
		ctx.save();
		ctx.beginPath();
		ctx.rect(ox, oy, mapW, mapH);
		ctx.clip();
		ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
		ctx.lineWidth = 1.5;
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

	// Revealed enemies
	for (const enemy of enemies) {
		if (enemy.hp <= 0) continue;
		if (enemy.revealedUntil < clock && !enemy.alert) continue;
		ctx.fillStyle = enemy.kind === "wraith" ? "#e879f9" : "#f43f5e";
		ctx.beginPath();
		ctx.arc(
			ox + enemy.x * tilePx,
			oy + enemy.y * tilePx,
			Math.max(2, tilePx * 0.44),
			0,
			TAU,
		);
		ctx.fill();
	}

	// Player FOV cone & dot
	const px = ox + playerX * tilePx;
	const py = oy + playerY * tilePx;
	ctx.fillStyle = "rgba(250, 204, 21, 0.22)";
	ctx.beginPath();
	ctx.moveTo(px, py);
	ctx.arc(px, py, tilePx * 3.2, playerAngle - FOV * 0.5, playerAngle + FOV * 0.5);
	ctx.closePath();
	ctx.fill();

	ctx.fillStyle = "#facc15";
	ctx.beginPath();
	ctx.arc(px, py, Math.max(2.4, tilePx * 0.5), 0, TAU);
	ctx.fill();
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
	const textures = getThemeTextures(theme);

	// 1. Atmospheric ceiling & floor gradients
	const ceilGrad = ctx.createLinearGradient(0, 0, 0, horizon);
	ceilGrad.addColorStop(0, theme.skyTop);
	ceilGrad.addColorStop(1, theme.skyBottom);
	ctx.fillStyle = ceilGrad;
	ctx.fillRect(0, 0, width, horizon + 1);

	const floorGrad = ctx.createLinearGradient(0, horizon, 0, height);
	floorGrad.addColorStop(0, theme.floorTop);
	floorGrad.addColorStop(1, theme.floorBottom);
	ctx.fillStyle = floorGrad;
	ctx.fillRect(0, horizon, width, height - horizon);

	// Subtle perspective floor depth lines (gives crisp sense of depth & motion!)
	ctx.save();
	ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
	ctx.lineWidth = 1;
	ctx.beginPath();
	const floorH = Math.max(1, height - horizon);
	for (let k = 1; k <= 8; k += 1) {
		const y = horizon + floorH * Math.pow(k / 8, 2.1);
		ctx.moveTo(0, y);
		ctx.lineTo(width, y);
	}
	ctx.stroke();
	ctx.restore();

	// 2. Textured DDA raycaster walls
	const sliceW = 2;
	const numRays = Math.ceil(width / sliceW);
	const zBuffer = new Float32Array(numRays);
	const projPlane = (width * 0.5) / Math.tan(FOV * 0.5);
	const projScale = computeProjScale(width, height);

	ctx.imageSmoothingEnabled = false;
	for (let i = 0; i < numRays; i += 1) {
		const camX = ((i + 0.5) / numRays) * 2 - 1;
		const rayAngle = playerAngle + Math.atan(camX * Math.tan(FOV * 0.5));
		const hit = castRay(maze, playerX, playerY, rayAngle, playerAngle);
		zBuffer[i] = hit.perpDist;

		const wallH = projScale / hit.perpDist;
		const top = horizon - wallH * 0.5;
		const x = i * sliceW;

		const tex = hit.wallType === 2 ? textures.accent : textures.standard;
		const srcX = clamp(Math.floor(hit.texU * TEX_SIZE), 0, TEX_SIZE - 1);

		ctx.drawImage(tex, srcX, 0, 1, TEX_SIZE, x, top, sliceW + 0.6, wallH);

		// Directional lighting (E/W darker) + atmospheric distance fog
		const fog = clamp((hit.perpDist - 1.2) / 14.5, 0, 0.88);
		const sideDark = hit.side === 1 ? 0.22 : 0;
		const combinedShade = clamp(fog + sideDark * (1 - fog * 0.5), 0, 0.92);
		if (combinedShade > 0.01) {
			ctx.fillStyle = `rgba(${theme.fogRgb.r}, ${theme.fogRgb.g}, ${theme.fogRgb.b}, ${combinedShade.toFixed(3)})`;
			ctx.fillRect(x, top, sliceW + 0.6, wallH);
		}
	}
	ctx.imageSmoothingEnabled = true;

	// 3. Crisp perspective-foreshortened circular scorched plasma wall decals!
	//    (Replaces the ugly vertical black barcode rectangles from the old game)
	for (const decal of decals) {
		const dx = decal.x - playerX;
		const dy = decal.y - playerY;
		const rawDist = Math.hypot(dx, dy);
		if (rawDist < 0.2 || rawDist > 18) continue;

		const angleToDecal = Math.atan2(dy, dx);
		const relAngle = wrapAngle(angleToDecal - playerAngle);
		if (Math.abs(relAngle) > FOV * 0.62) continue;

		const perpDist = rawDist * Math.cos(relAngle);
		if (perpDist <= 0.12) continue;

		const sx = width * 0.5 + Math.tan(relAngle) * projPlane;
		const wallH = projScale / perpDist;
		const sy = horizon - wallH * 0.5 + wallH * decal.heightRatio;

		// Foreshorten horizontally based on viewing angle relative to the wall surface normal
		const viewCos = Math.abs(
			decal.side === 0 ? Math.cos(angleToDecal) : Math.sin(angleToDecal),
		);
		const radiusY = clamp(wallH * 0.036, 1.8, 16);
		const radiusX = Math.max(1.1, radiusY * clamp(viewCos, 0.22, 1));

		const clip = visibleClipRange(
			zBuffer,
			sliceW,
			sx - radiusX * 1.4,
			sx + radiusX * 1.4,
			perpDist - 0.08,
			width,
		);
		if (!clip) continue;

		const lifeRatio = 1 - clamp(decal.age / decal.maxAge, 0, 1);
		const fadeAlpha = lifeRatio < 0.25 ? lifeRatio / 0.25 : 1;
		const emberHeat = clamp(1 - decal.age / 2.2, 0, 1);
		const fogFade = clamp(1 - perpDist / 16, 0.15, 1);

		ctx.save();
		ctx.beginPath();
		ctx.rect(clip[0], 0, clip[1] - clip[0], height);
		ctx.clip();

		// Outer soft carbon scorch halo
		ctx.globalAlpha = 0.52 * fadeAlpha * fogFade;
		ctx.fillStyle = "#06080d";
		ctx.beginPath();
		ctx.ellipse(sx, sy, radiusX * 1.35, radiusY * 1.35, 0, 0, TAU);
		ctx.fill();

		// Crisp inner crater
		ctx.globalAlpha = 0.85 * fadeAlpha * fogFade;
		ctx.fillStyle = "#020408";
		ctx.beginPath();
		ctx.ellipse(sx, sy, radiusX * 0.68, radiusY * 0.68, 0, 0, TAU);
		ctx.fill();

		// Cooling glowing plasma ember core right after impact
		if (emberHeat > 0.02) {
			ctx.globalAlpha = emberHeat * 0.9 * fogFade;
			ctx.fillStyle = emberHeat > 0.5 ? "#7dd3fc" : "#fb923c";
			ctx.shadowColor = emberHeat > 0.5 ? "#38bdf8" : "#f97316";
			ctx.shadowBlur = Math.max(4, radiusY * 0.9);
			ctx.beginPath();
			ctx.ellipse(sx, sy, radiusX * 0.44, radiusY * 0.44, 0, 0, TAU);
			ctx.fill();
		}
		ctx.restore();
	}

	// 4. Collect all 3D billboards (Goal portal, Pickups, Enemies, Projectiles) and sort back-to-front
	const sprites: ProjectedSprite[] = [];

	// Exit Portal Beacon
	{
		const dx = maze.goal.x - playerX;
		const dy = maze.goal.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) < FOV * 0.65) {
			const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
			if (perpDist > 0.18) {
				const sx = width * 0.5 + Math.tan(rel) * projPlane;
				const unitH = projScale / perpDist;
				const r = unitH * 0.34;
				const baseY = horizon + unitH * 0.5;
				const cy = baseY - unitH * 0.48;

				sprites.push({
					perpDist,
					screenX: sx,
					left: sx - r * 1.5,
					right: sx + r * 1.5,
					draw: (vl, vr) => {
						ctx.save();
						ctx.beginPath();
						ctx.rect(vl, 0, vr - vl, height);
						ctx.clip();

						// Vertical emerald light column
						const beamW = Math.max(4, r * 0.55);
						const colGrad = ctx.createLinearGradient(sx - beamW, 0, sx + beamW, 0);
						colGrad.addColorStop(0, "rgba(52, 211, 153, 0)");
						colGrad.addColorStop(0.5, "rgba(52, 211, 153, 0.38)");
						colGrad.addColorStop(1, "rgba(52, 211, 153, 0)");
						ctx.fillStyle = colGrad;
						ctx.fillRect(sx - beamW, horizon - unitH * 0.5, beamW * 2, unitH);

						// Spinning portal ring + crystal core
						const pulse = 0.88 + 0.12 * Math.sin(clock * 5.5);
						ctx.strokeStyle = theme.goalColor;
						ctx.lineWidth = Math.max(2, unitH * 0.025);
						ctx.shadowColor = theme.goalColor;
						ctx.shadowBlur = 14;
						ctx.beginPath();
						ctx.ellipse(sx, cy, r * 0.72 * pulse, r * 1.05 * pulse, 0, 0, TAU);
						ctx.stroke();

						ctx.fillStyle = "#ecfdf5";
						ctx.beginPath();
						ctx.moveTo(sx, cy - r * 0.65);
						ctx.lineTo(sx + r * 0.3, cy);
						ctx.lineTo(sx, cy + r * 0.65);
						ctx.lineTo(sx - r * 0.3, cy);
						ctx.closePath();
						ctx.fill();
						ctx.restore();
					},
				});
			}
		}
	}

	// Pickups (Shards & Medkits)
	for (const pickup of pickups) {
		if (pickup.collected) continue;
		const dx = pickup.x - playerX;
		const dy = pickup.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.62) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.18) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const size = unitH * 0.34;
		const baseY = horizon + unitH * 0.5;
		const hover = Math.sin(clock * 4.5 + pickup.id) * size * 0.14;
		const cy = baseY - size * 0.85 + hover;

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - size,
			right: sx + size,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();

				const color = pickup.kind === "medkit" ? "#4ade80" : theme.shardColor;
				ctx.fillStyle = color;
				ctx.globalAlpha = 0.2;
				ctx.beginPath();
				ctx.ellipse(sx, baseY - size * 0.05, size * 0.7, size * 0.18, 0, 0, TAU);
				ctx.fill();

				ctx.globalAlpha = 1;
				ctx.shadowColor = color;
				ctx.shadowBlur = 12;
				if (pickup.kind === "medkit") {
					const s = size * 0.44;
					ctx.fillStyle = "#064e3b";
					ctx.beginPath();
					ctx.roundRect(sx - s, cy - s, s * 2, s * 2, s * 0.3);
					ctx.fill();
					ctx.fillStyle = "#4ade80";
					ctx.fillRect(sx - s * 0.62, cy - s * 0.2, s * 1.24, s * 0.4);
					ctx.fillRect(sx - s * 0.2, cy - s * 0.62, s * 0.4, s * 1.24);
				} else {
					ctx.fillStyle = color;
					ctx.beginPath();
					ctx.moveTo(sx, cy - size * 0.62);
					ctx.lineTo(sx + size * 0.32, cy);
					ctx.lineTo(sx, cy + size * 0.62);
					ctx.lineTo(sx - size * 0.32, cy);
					ctx.closePath();
					ctx.fill();
					ctx.fillStyle = "#f0f9ff";
					ctx.beginPath();
					ctx.moveTo(sx, cy - size * 0.35);
					ctx.lineTo(sx + size * 0.12, cy);
					ctx.lineTo(sx, cy + size * 0.12);
					ctx.lineTo(sx - size * 0.12, cy);
					ctx.closePath();
					ctx.fill();
				}
				ctx.restore();
			},
		});
	}

	// Enemies
	for (const enemy of enemies) {
		if (enemy.hp <= 0) continue;
		const dx = enemy.x - playerX;
		const dy = enemy.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.68) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.2) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const enemyH = unitH * (enemy.kind === "brute" ? 0.94 : 0.82);
		const halfW = enemyH * 0.42;
		const baseY = horizon + unitH * 0.5;

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - halfW,
			right: sx + halfW,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();
				drawEnemyBody(ctx, sx, baseY, enemyH, enemy, clock);
				ctx.restore();
			},
		});
	}

	// Enemy plasma projectiles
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
		const r = clamp(unitH * 0.11, 3, 28);
		const cy = horizon;

		sprites.push({
			perpDist,
			screenX: sx,
			left: sx - r * 2,
			right: sx + r * 2,
			draw: (vl, vr) => {
				ctx.save();
				ctx.beginPath();
				ctx.rect(vl, 0, vr - vl, height);
				ctx.clip();
				const g = ctx.createRadialGradient(sx, cy, r * 0.1, sx, cy, r * 1.9);
				g.addColorStop(0, "#ffffff");
				g.addColorStop(0.35, proj.color);
				g.addColorStop(1, "rgba(232, 121, 249, 0)");
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(sx, cy, r * 1.9, 0, TAU);
				ctx.fill();
				ctx.restore();
			},
		});
	}

	sprites.sort((a, b) => b.perpDist - a.perpDist);
	for (const sp of sprites) {
		const clip = visibleClipRange(
			zBuffer,
			sliceW,
			sp.left,
			sp.right,
			sp.perpDist,
			width,
		);
		if (!clip) continue;
		sp.draw(clip[0], clip[1]);
	}

	// 5. Energy shot tracer beams (gun muzzle -> exact 3D hit point)
	for (const tr of tracers) {
		const dx = tr.x2 - playerX;
		const dy = tr.y2 - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.7) continue;
		const perpDist = Math.max(0.15, Math.hypot(dx, dy) * Math.cos(rel));
		const endX = width * 0.5 + Math.tan(rel) * projPlane;
		const unitH = projScale / perpDist;
		const endY = horizon - unitH * 0.5 + unitH * tr.z2;

		const a = clamp(tr.life / tr.maxLife, 0, 1);
		ctx.save();
		ctx.strokeStyle = `rgba(125, 211, 252, ${a * 0.85})`;
		ctx.lineWidth = 2.4 * a;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(width * 0.58, height * 0.76);
		ctx.lineTo(endX, endY);
		ctx.stroke();
		ctx.restore();
	}

	// 6. Flying 3D sparks (wall ricochets & enemy hit bursts!)
	for (const sp of sparks) {
		const dx = sp.x - playerX;
		const dy = sp.y - playerY;
		const angle = Math.atan2(dy, dx);
		const rel = wrapAngle(angle - playerAngle);
		if (Math.abs(rel) > FOV * 0.65) continue;
		const perpDist = Math.hypot(dx, dy) * Math.cos(rel);
		if (perpDist <= 0.14) continue;

		const sx = width * 0.5 + Math.tan(rel) * projPlane;
		const col = clamp(Math.floor(sx / sliceW), 0, zBuffer.length - 1);
		if (perpDist > zBuffer[col] + 0.25) continue;

		const unitH = projScale / perpDist;
		const sy = horizon - unitH * 0.5 + unitH * sp.z;
		const r = clamp((sp.size * unitH) / 130, 1.2, 6);
		const a = clamp(sp.life / sp.maxLife, 0, 1);

		ctx.save();
		ctx.globalAlpha = a;
		ctx.fillStyle = sp.color;
		ctx.beginPath();
		ctx.arc(sx, sy, r, 0, TAU);
		ctx.fill();
		ctx.restore();
	}

	// 7. First-person weapon & crosshair
	drawWeaponAndCrosshair(input);

	// 8. Red damage vignette flash
	if (hurtFlash > 0.01) {
		const vig = ctx.createRadialGradient(
			width * 0.5,
			height * 0.5,
			Math.min(width, height) * 0.25,
			width * 0.5,
			height * 0.5,
			Math.max(width, height) * 0.7,
		);
		vig.addColorStop(0, "rgba(239, 68, 68, 0)");
		vig.addColorStop(1, `rgba(220, 38, 38, ${(hurtFlash * 0.48).toFixed(3)})`);
		ctx.fillStyle = vig;
		ctx.fillRect(0, 0, width, height);
	}

	// 9. Tactical fog-of-war minimap
	if (showMinimap) {
		drawMinimap(input);
	}

	// Keep readGrid referenced for clean builds if needed
	void readGrid;
}
