import {
	createSampleBuffers,
	hash1i,
	MOUNTAIN_LAYERS,
	type MountainLayerSpec,
	type SampledLayer,
	sampleMountainElevation,
} from "./terrain";
import {
	lerp,
	lerpRGB,
	type MountainTheme,
	resolveTheme,
	rgb,
	rgba,
	type SpeedPreset,
	type TimeMood,
	type WeatherMode,
} from "./themes";

interface Star {
	xFrac: number;
	yFrac: number;
	radius: number;
	baseAlpha: number;
	twinkleSpeed: number;
	phase: number;
	warmth: number;
}

interface Cloud {
	x: number;
	yFrac: number;
	width: number;
	height: number;
	speed: number;
	puffs: { ox: number; oy: number; rx: number; ry: number }[];
	alpha: number;
}

interface BirdFlock {
	x: number;
	yFrac: number;
	speed: number;
	scale: number;
	birds: { dx: number; dy: number; phase: number; flapSpeed: number }[];
}

interface SnowFlake {
	x: number;
	y: number;
	depth: number;
	radius: number;
	speedY: number;
	drift: number;
	phase: number;
}

interface Firefly {
	x: number;
	yFrac: number;
	phase: number;
	speedX: number;
	bobAmp: number;
	size: number;
}

interface ShootingStar {
	active: boolean;
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	maxLife: number;
	cooldown: number;
}

export interface MountainWorld {
	width: number;
	height: number;
	dpr: number;
	seed: number;
	scrollX: number;
	/** User drag velocity boost (px/s), decays smoothly */
	dragVelocity: number;
	/** Pointer normalized parallax [-1, 1] */
	pointerTargetX: number;
	pointerTargetY: number;
	pointerX: number;
	pointerY: number;
	time: number;
	/** Continuous time-of-day phase in [0, 4). Starts at 0.08 (Firewatch Sunset) */
	cyclePhase: number;
	stars: Star[];
	clouds: Cloud[];
	flocks: BirdFlock[];
	snow: SnowFlake[];
	fireflies: Firefly[];
	shootingStar: ShootingStar;
	buffers: SampledLayer[];
}

export interface RenderConfig {
	mood: TimeMood;
	weather: WeatherMode;
	speed: SpeedPreset;
	paused: boolean;
}

const MAX_SAMPLES = 420;
/** Full Dawn -> Day -> Sunset -> Night cycle duration in seconds at 1x speed */
const FULL_CYCLE_SECONDS = 96;
/** Base scroll velocity for the closest foreground layer (px/sec at 1x speed) */
const BASE_SCROLL_SPEED = 56;

function makeRng(seed: number): () => number {
	let s = seed | 0 || 1234567;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) | 0;
		return (s >>> 0) / 4294967296;
	};
}

function createStars(seed: number): Star[] {
	const rng = makeRng(seed + 71);
	const stars: Star[] = [];
	for (let i = 0; i < 140; i++) {
		const bright = rng() > 0.86;
		stars.push({
			xFrac: rng(),
			yFrac: Math.pow(rng(), 1.35) * 0.58,
			radius: bright ? 1.2 + rng() * 1.15 : 0.55 + rng() * 0.75,
			baseAlpha: bright ? 0.65 + rng() * 0.35 : 0.25 + rng() * 0.45,
			twinkleSpeed: 1.1 + rng() * 2.4,
			phase: rng() * Math.PI * 2,
			warmth: rng(),
		});
	}
	return stars;
}

function createClouds(seed: number, width: number): Cloud[] {
	const rng = makeRng(seed + 211);
	const clouds: Cloud[] = [];
	const count = 8;
	const span = Math.max(width, 900) + 420;
	for (let i = 0; i < count; i++) {
		const puffCount = 4 + Math.floor(rng() * 4);
		const w = 120 + rng() * 170;
		const h = 24 + rng() * 26;
		const puffs: Cloud["puffs"] = [];
		for (let p = 0; p < puffCount; p++) {
			const t = puffCount === 1 ? 0 : p / (puffCount - 1) - 0.5;
			const arch = 1 - Math.abs(t) * 1.15;
			puffs.push({
				ox: t * w * 0.72 + (rng() - 0.5) * 16,
				oy: -arch * h * 0.45 + (rng() - 0.5) * 6,
				rx: (0.24 + arch * 0.24) * w * 0.58,
				ry: (0.38 + arch * 0.45) * h * 0.68,
			});
		}
		clouds.push({
			x: (i / count) * span - 210 + (rng() - 0.5) * 90,
			yFrac: 0.08 + rng() * 0.3,
			width: w,
			height: h,
			speed: 4.5 + rng() * 7.5,
			puffs,
			alpha: 0.34 + rng() * 0.32,
		});
	}
	return clouds;
}

function createFlocks(seed: number, width: number): BirdFlock[] {
	const rng = makeRng(seed + 389);
	const flocks: BirdFlock[] = [];
	const span = Math.max(width, 800) + 300;
	for (let f = 0; f < 2; f++) {
		const birdCount = 4 + Math.floor(rng() * 4);
		const birds: BirdFlock["birds"] = [];
		for (let i = 0; i < birdCount; i++) {
			birds.push({
				dx: i * (11 + rng() * 6) * (i % 2 === 0 ? -1 : -0.75),
				dy: (i - birdCount / 2) * (4 + rng() * 4.5),
				phase: rng() * Math.PI * 2,
				flapSpeed: 4.2 + rng() * 1.8,
			});
		}
		flocks.push({
			x: rng() * span,
			yFrac: 0.2 + rng() * 0.22,
			speed: 18 + rng() * 12,
			scale: 0.72 + rng() * 0.42,
			birds,
		});
	}
	return flocks;
}

function createSnow(seed: number, width: number, height: number): SnowFlake[] {
	const rng = makeRng(seed + 521);
	const flakes: SnowFlake[] = [];
	for (let i = 0; i < 120; i++) {
		const depth = rng();
		flakes.push({
			x: rng() * Math.max(width, 400),
			y: rng() * Math.max(height, 400),
			depth,
			radius: 0.9 + depth * 2.1,
			speedY: 20 + depth * 44,
			drift: 16 + depth * 42,
			phase: rng() * Math.PI * 2,
		});
	}
	return flakes;
}

function createFireflies(seed: number, width: number): Firefly[] {
	const rng = makeRng(seed + 709);
	const list: Firefly[] = [];
	for (let i = 0; i < 24; i++) {
		list.push({
			x: rng() * Math.max(width, 400),
			yFrac: 0.68 + rng() * 0.26,
			phase: rng() * Math.PI * 2,
			speedX: 6 + rng() * 14,
			bobAmp: 4 + rng() * 10,
			size: 1.3 + rng() * 1.4,
		});
	}
	return list;
}

export function createMountainWorld(
	width: number,
	height: number,
	dpr: number,
	seed: number,
): MountainWorld {
	return {
		width,
		height,
		dpr,
		seed,
		scrollX: seed * 13.7,
		dragVelocity: 0,
		pointerTargetX: 0,
		pointerTargetY: 0,
		pointerX: 0,
		pointerY: 0,
		time: 0,
		cyclePhase: 0.06,
		stars: createStars(seed),
		clouds: createClouds(seed, width),
		flocks: createFlocks(seed, width),
		snow: createSnow(seed, width, height),
		fireflies: createFireflies(seed, width),
		shootingStar: {
			active: false,
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			life: 0,
			maxLife: 0.8,
			cooldown: 4.5,
		},
		buffers: createSampleBuffers(MAX_SAMPLES),
	};
}

export function reseedMountainWorld(world: MountainWorld, newSeed: number): void {
	world.seed = newSeed;
	world.scrollX = newSeed * 19.3;
	world.stars = createStars(newSeed);
	world.clouds = createClouds(newSeed, world.width);
	world.flocks = createFlocks(newSeed, world.width);
}

export function stepMountainWorld(
	world: MountainWorld,
	dt: number,
	config: RenderConfig,
): MountainTheme {
	const clampedDt = Math.min(dt, 0.05);

	// Smooth camera parallax tilt even when paused
	const pointerEase = 1 - Math.exp(-clampedDt * 5.5);
	world.pointerX += (world.pointerTargetX - world.pointerX) * pointerEase;
	world.pointerY += (world.pointerTargetY - world.pointerY) * pointerEase;

	// Decay user drag momentum smoothly
	world.dragVelocity *= Math.exp(-clampedDt * 3.8);
	if (Math.abs(world.dragVelocity) < 0.2) {
		world.dragVelocity = 0;
	}

	const speedScale = config.paused ? 0 : config.speed;
	const effectiveDt = clampedDt * speedScale;

	if (!config.paused || Math.abs(world.dragVelocity) > 0.2) {
		world.scrollX +=
			(BASE_SCROLL_SPEED * speedScale + world.dragVelocity) * clampedDt;
	}

	world.time += config.paused ? clampedDt * 0.15 : clampedDt;

	if (config.mood === "cycle" && !config.paused) {
		world.cyclePhase =
			(world.cyclePhase + (effectiveDt * 4) / FULL_CYCLE_SECONDS) % 4;
	}

	const theme = resolveTheme(config.mood, world.cyclePhase);

	// Drift clouds
	const cloudSpan = world.width + 440;
	for (const c of world.clouds) {
		c.x -= (c.speed * speedScale + world.dragVelocity * 0.06) * clampedDt;
		if (c.x < -c.width - 60) {
			c.x += cloudSpan;
		} else if (c.x > world.width + 240) {
			c.x -= cloudSpan;
		}
	}

	// Drift bird flocks
	if (theme.birdAlpha > 0.05 && !config.paused) {
		const flockSpan = world.width + 320;
		for (const flock of world.flocks) {
			flock.x -= flock.speed * speedScale * clampedDt;
			if (flock.x < -160) {
				flock.x += flockSpan;
			}
		}
	}

	// Snow particles
	if (config.weather === "snow" && !config.paused) {
		for (const flake of world.snow) {
			const wind = -(flake.drift * speedScale + world.dragVelocity * 0.25);
			flake.x +=
				(wind + Math.sin(world.time * 1.4 + flake.phase) * 14) * clampedDt;
			flake.y += flake.speedY * (0.65 + speedScale * 0.35) * clampedDt;
			if (flake.y > world.height + 8) {
				flake.y = -8;
				flake.x = Math.random() * world.width;
			}
			if (flake.x < -10) flake.x += world.width + 20;
			if (flake.x > world.width + 10) flake.x -= world.width + 20;
		}
	}

	// Fireflies near trees & lake
	if (theme.fireflyAlpha > 0.05 && !config.paused) {
		for (const f of world.fireflies) {
			f.x -= (f.speedX * speedScale + world.dragVelocity * 0.35) * clampedDt;
			if (f.x < -16) f.x += world.width + 32;
			if (f.x > world.width + 16) f.x -= world.width + 32;
		}
	}

	// Shooting star at night
	const ss = world.shootingStar;
	if (theme.starAlpha > 0.45 && !config.paused) {
		if (ss.active) {
			ss.x += ss.vx * clampedDt;
			ss.y += ss.vy * clampedDt;
			ss.life += clampedDt;
			if (ss.life >= ss.maxLife) {
				ss.active = false;
				ss.cooldown = 5.5 + Math.random() * 8;
			}
		} else {
			ss.cooldown -= clampedDt;
			if (ss.cooldown <= 0) {
				ss.active = true;
				ss.life = 0;
				ss.maxLife = 0.65 + Math.random() * 0.35;
				ss.x = world.width * (0.25 + Math.random() * 0.65);
				ss.y = world.height * (0.04 + Math.random() * 0.22);
				ss.vx = -(280 + Math.random() * 190);
				ss.vy = 95 + Math.random() * 90;
			}
		}
	} else {
		ss.active = false;
	}

	return theme;
}

function drawSky(
	ctx: CanvasRenderingContext2D,
	w: number,
	shoreY: number,
	theme: MountainTheme,
): void {
	const grad = ctx.createLinearGradient(0, 0, 0, shoreY);
	grad.addColorStop(0, rgb(theme.skyTop));
	grad.addColorStop(0.52, rgb(theme.skyMid));
	grad.addColorStop(1, rgb(theme.skyHorizon));
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, w, shoreY + 4);
}

function drawStarsAndAurora(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
): void {
	const w = world.width;

	// Stars
	if (theme.starAlpha > 0.01) {
		ctx.save();
		const px = world.pointerX * 4;
		const py = world.pointerY * 2;
		for (const s of world.stars) {
			const twinkle =
				0.58 + 0.42 * Math.sin(world.time * s.twinkleSpeed + s.phase);
			const alpha = s.baseAlpha * twinkle * theme.starAlpha;
			if (alpha < 0.03) continue;
			const sx = s.xFrac * w + px;
			const sy = s.yFrac * shoreY + py;
			// Slight natural star color variation (blue-white to warm ivory)
			const r = s.warmth > 0.7 ? 255 : 225;
			const g = s.warmth > 0.7 ? 242 : 238;
			const b = s.warmth < 0.35 ? 255 : 244;
			ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
			ctx.fill();
		}

		// Shooting star
		const ss = world.shootingStar;
		if (ss.active) {
			const progress = ss.life / ss.maxLife;
			const fade = Math.sin(progress * Math.PI) * theme.starAlpha;
			const tailLen = 0.16;
			const tx = ss.x - ss.vx * tailLen;
			const ty = ss.y - ss.vy * tailLen;
			const grad = ctx.createLinearGradient(ss.x, ss.y, tx, ty);
			grad.addColorStop(0, `rgba(255,255,255,${(0.92 * fade).toFixed(3)})`);
			grad.addColorStop(0.35, `rgba(185,225,255,${(0.45 * fade).toFixed(3)})`);
			grad.addColorStop(1, "rgba(185,225,255,0)");
			ctx.strokeStyle = grad;
			ctx.lineWidth = 1.6;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.moveTo(ss.x, ss.y);
			ctx.lineTo(tx, ty);
			ctx.stroke();
		}
		ctx.restore();
	}

	// Painterly Northern Lights curtain at night (continuous silky ribbons, zero vertical banding)
	if (theme.auroraAlpha > 0.02) {
		ctx.save();
		ctx.globalCompositeOperation = "screen";
		const ribbonCount = 2;
		const samples = 56;

		for (let r = 0; r < ribbonCount; r++) {
			const baseY = shoreY * (0.2 + r * 0.11);
			const ribbonH = shoreY * (0.26 - r * 0.04);
			const drift = world.time * (0.22 + r * 0.09);
			const alpha = theme.auroraAlpha * (r === 0 ? 0.26 : 0.17);

			// Build one continuous wavy upper-to-lower curtain polygon
			ctx.beginPath();
			for (let i = 0; i <= samples; i++) {
				const nx = i / samples;
				const x = nx * w;
				const wave =
					Math.sin(nx * 4.8 + drift + r * 2.2) * 0.55 +
					Math.sin(nx * 8.4 - drift * 0.65 + r * 1.4) * 0.28;
				const thickness =
					ribbonH * (0.62 + 0.38 * Math.sin(nx * Math.PI) * (0.7 + 0.3 * Math.cos(nx * 6.2 + drift)));
				const topY = baseY + wave * (shoreY * 0.085) - thickness * 0.55;
				if (i === 0) ctx.moveTo(x, topY);
				else ctx.lineTo(x, topY);
			}
			for (let i = samples; i >= 0; i--) {
				const nx = i / samples;
				const x = nx * w;
				const wave =
					Math.sin(nx * 4.8 + drift + r * 2.2) * 0.55 +
					Math.sin(nx * 8.4 - drift * 0.65 + r * 1.4) * 0.28;
				const thickness =
					ribbonH * (0.62 + 0.38 * Math.sin(nx * Math.PI) * (0.7 + 0.3 * Math.cos(nx * 6.2 + drift)));
				const botY = baseY + wave * (shoreY * 0.085) + thickness * 0.45;
				ctx.lineTo(x, botY);
			}
			ctx.closePath();

			const vertGrad = ctx.createLinearGradient(
				0,
				baseY - ribbonH * 0.7,
				0,
				baseY + ribbonH * 0.6,
			);
			vertGrad.addColorStop(0, "rgba(104, 88, 232, 0)");
			vertGrad.addColorStop(
				0.28,
				`rgba(108, 96, 236, ${(alpha * 0.52).toFixed(3)})`,
			);
			vertGrad.addColorStop(
				0.72,
				`rgba(54, 224, 178, ${(alpha * 0.95).toFixed(3)})`,
			);
			vertGrad.addColorStop(1, "rgba(54, 224, 178, 0)");
			ctx.fillStyle = vertGrad;
			ctx.fill();

			// Soft luminous lower aurora glow band (delicate feather, no sharp wire edge)
			ctx.beginPath();
			for (let i = 0; i <= samples; i++) {
				const nx = i / samples;
				const x = nx * w;
				const wave =
					Math.sin(nx * 4.8 + drift + r * 2.2) * 0.55 +
					Math.sin(nx * 8.4 - drift * 0.65 + r * 1.4) * 0.28;
				const thickness =
					ribbonH * (0.62 + 0.38 * Math.sin(nx * Math.PI) * (0.7 + 0.3 * Math.cos(nx * 6.2 + drift)));
				const rimY = baseY + wave * (shoreY * 0.085) + thickness * 0.24;
				if (i === 0) ctx.moveTo(x, rimY);
				else ctx.lineTo(x, rimY);
			}
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.strokeStyle = `rgba(98, 240, 200, ${(alpha * 0.24).toFixed(3)})`;
			ctx.lineWidth = 10 - r * 3;
			ctx.stroke();
			ctx.strokeStyle = `rgba(150, 252, 224, ${(alpha * 0.22).toFixed(3)})`;
			ctx.lineWidth = 3.2 - r * 0.8;
			ctx.stroke();
		}
		ctx.restore();
	}
}

function getCelestialCoords(
	w: number,
	shoreY: number,
	azimuth: number,
	elevation: number,
	pointerX: number,
	pointerY: number,
): { x: number; y: number } {
	const x = w * azimuth + pointerX * 8;
	const y = shoreY * (0.66 - elevation * 0.56) + pointerY * 5;
	return { x, y };
}

function drawCelestialBodies(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
): { lightX: number; lightY: number } {
	const w = world.width;
	const minDim = Math.min(w, shoreY);
	let lightX = w * 0.5;
	let lightY = shoreY * 0.25;

	// Sun
	if (theme.sunElevation > -0.18) {
		const sunVisibility = Math.max(
			0,
			Math.min(1, (theme.sunElevation + 0.18) / 0.26),
		);
		const pos = getCelestialCoords(
			w,
			shoreY,
			theme.sunAzimuth,
			theme.sunElevation,
			world.pointerX,
			world.pointerY,
		);
		lightX = pos.x;
		lightY = pos.y;

		const radius = Math.max(18, Math.min(46, minDim * 0.068));

		// Wide atmospheric horizon bloom
		const bloomR = Math.max(w * 0.52, shoreY * 0.72);
		const bloom = ctx.createRadialGradient(
			pos.x,
			pos.y,
			radius * 0.4,
			pos.x,
			pos.y,
			bloomR,
		);
		bloom.addColorStop(0, rgba(theme.sunGlow, 0.42 * sunVisibility));
		bloom.addColorStop(0.28, rgba(theme.sunGlow, 0.16 * sunVisibility));
		bloom.addColorStop(0.65, rgba(theme.skyHorizon, 0.05 * sunVisibility));
		bloom.addColorStop(1, rgba(theme.skyHorizon, 0));
		ctx.fillStyle = bloom;
		ctx.fillRect(0, 0, w, shoreY);

		// Crisp inner corona
		const corona = ctx.createRadialGradient(
			pos.x,
			pos.y,
			radius * 0.65,
			pos.x,
			pos.y,
			radius * 3.1,
		);
		corona.addColorStop(0, rgba(theme.sunColor, 0.85 * sunVisibility));
		corona.addColorStop(0.35, rgba(theme.sunGlow, 0.34 * sunVisibility));
		corona.addColorStop(1, rgba(theme.sunGlow, 0));
		ctx.fillStyle = corona;
		ctx.beginPath();
		ctx.arc(pos.x, pos.y, radius * 3.1, 0, Math.PI * 2);
		ctx.fill();

		// Sun disc
		ctx.fillStyle = rgba(theme.sunColor, 0.96 * sunVisibility);
		ctx.beginPath();
		ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
		ctx.fill();
	}

	// Moon
	if (theme.moonElevation > -0.15) {
		const moonVis = Math.max(
			0,
			Math.min(1, (theme.moonElevation + 0.15) / 0.25),
		);
		const pos = getCelestialCoords(
			w,
			shoreY,
			theme.moonAzimuth,
			theme.moonElevation,
			world.pointerX,
			world.pointerY,
		);
		if (theme.sunElevation <= 0) {
			lightX = pos.x;
			lightY = pos.y;
		}
		const radius = Math.max(14, Math.min(30, minDim * 0.048));

		// Soft lunar halo
		const halo = ctx.createRadialGradient(
			pos.x,
			pos.y,
			radius * 0.7,
			pos.x,
			pos.y,
			radius * 5.2,
		);
		halo.addColorStop(0, rgba(theme.moonColor, 0.32 * moonVis));
		halo.addColorStop(0.35, rgba(theme.moonColor, 0.11 * moonVis));
		halo.addColorStop(1, rgba(theme.moonColor, 0));
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(pos.x, pos.y, radius * 5.2, 0, Math.PI * 2);
		ctx.fill();

		// Moon disc with subtle maria shading
		ctx.save();
		ctx.beginPath();
		ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
		ctx.clip();

		const discGrad = ctx.createRadialGradient(
			pos.x - radius * 0.25,
			pos.y - radius * 0.25,
			radius * 0.1,
			pos.x,
			pos.y,
			radius * 1.15,
		);
		discGrad.addColorStop(0, rgba(theme.moonColor, 0.96 * moonVis));
		discGrad.addColorStop(
			1,
			rgba(lerpRGB(theme.moonColor, theme.skyMid, 0.28), 0.9 * moonVis),
		);
		ctx.fillStyle = discGrad;
		ctx.fillRect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);

		// Subtle organic lunar maria shading (soft overlapping washes, no cartoonish circles)
		const mariaGrad = ctx.createRadialGradient(
			pos.x + radius * 0.32,
			pos.y + radius * 0.12,
			radius * 0.05,
			pos.x + radius * 0.22,
			pos.y + radius * 0.14,
			radius * 0.78,
		);
		mariaGrad.addColorStop(0, rgba(theme.skyTop, 0.14 * moonVis));
		mariaGrad.addColorStop(0.55, rgba(theme.skyMid, 0.08 * moonVis));
		mariaGrad.addColorStop(1, rgba(theme.skyMid, 0));
		ctx.fillStyle = mariaGrad;
		ctx.fillRect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);

		// Soft limb shadow giving gentle waxing-gibbous 3D volume
		const limbGrad = ctx.createRadialGradient(
			pos.x - radius * 0.35,
			pos.y - radius * 0.25,
			radius * 0.45,
			pos.x,
			pos.y,
			radius * 1.12,
		);
		limbGrad.addColorStop(0, "rgba(0,0,0,0)");
		limbGrad.addColorStop(0.75, "rgba(0,0,0,0)");
		limbGrad.addColorStop(1, rgba(theme.skyTop, 0.22 * moonVis));
		ctx.fillStyle = limbGrad;
		ctx.fillRect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);
		ctx.restore();
	}

	return { lightX, lightY };
}

function drawClouds(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
	weather: WeatherMode,
): void {
	const weatherBoost = weather === "mist" ? 1.32 : weather === "snow" ? 1.15 : 1;
	const px = world.pointerX * 12;
	const py = world.pointerY * 5;

	for (const cloud of world.clouds) {
		const cx = cloud.x + px;
		const cy = cloud.yFrac * shoreY + py;
		const alpha = Math.min(0.75, cloud.alpha * weatherBoost);

		ctx.save();
		ctx.beginPath();
		for (const puff of cloud.puffs) {
			ctx.moveTo(cx + puff.ox + puff.rx, cy + puff.oy);
			ctx.ellipse(
				cx + puff.ox,
				cy + puff.oy,
				puff.rx,
				puff.ry,
				0,
				0,
				Math.PI * 2,
			);
		}
		// Flat soft cloud underside clip
		const grad = ctx.createLinearGradient(
			cx,
			cy - cloud.height * 0.9,
			cx,
			cy + cloud.height * 0.45,
		);
		grad.addColorStop(0, rgba(theme.cloudLit, alpha));
		grad.addColorStop(0.65, rgba(theme.cloudBase, alpha * 0.82));
		grad.addColorStop(1, rgba(theme.cloudBase, 0));
		ctx.fillStyle = grad;
		ctx.fill();
		ctx.restore();
	}
}

function drawBirds(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
): void {
	if (theme.birdAlpha < 0.04) return;
	ctx.save();
	ctx.strokeStyle = rgba(theme.ridgeTops[3], 0.72 * theme.birdAlpha);
	ctx.lineCap = "round";

	for (const flock of world.flocks) {
		const baseY = flock.yFrac * shoreY;
		for (const b of flock.birds) {
			const bx = flock.x + b.dx;
			const by =
				baseY + b.dy + Math.sin(world.time * 1.6 + b.phase) * 3.5;
			if (bx < -20 || bx > world.width + 20) continue;
			const wing = Math.sin(world.time * b.flapSpeed + b.phase);
			const span = 5.5 * flock.scale;
			const lift = wing * 3.2 * flock.scale;

			ctx.lineWidth = Math.max(1.05, 1.35 * flock.scale);
			ctx.beginPath();
			ctx.moveTo(bx - span, by - lift);
			ctx.quadraticCurveTo(bx - span * 0.45, by - Math.abs(lift) * 0.5 - 1.4, bx, by);
			ctx.quadraticCurveTo(bx + span * 0.45, by - Math.abs(lift) * 0.5 - 1.4, bx + span, by - lift);
			ctx.stroke();
		}
	}
	ctx.restore();
}

/**
 * Sample all 6 scrolling mountain ranges into preallocated buffers.
 */
function sampleAllLayers(
	world: MountainWorld,
	shoreY: number,
): void {
	const w = world.width;
	const step = Math.max(4, Math.ceil(w / (MAX_SAMPLES - 3)));
	const count = Math.min(MAX_SAMPLES, Math.ceil(w / step) + 2);

	for (let li = 0; li < MOUNTAIN_LAYERS.length; li++) {
		const buf = world.buffers[li];
		const spec = buf.spec;
		buf.count = count;

		// Subtle vertical & horizontal pointer parallax scales naturally with depth
		const depthRatio = (li + 1) / MOUNTAIN_LAYERS.length;
		const panX = world.pointerX * 26 * depthRatio;
		const panY = world.pointerY * 14 * depthRatio;
		const scrollOffset = world.scrollX * spec.parallax + panX;

		const baseY = shoreY * spec.baseYFrac + panY;
		// Scale amplitude gently on tall portrait viewports so peaks stay monumental yet graceful
		const aspectBoost = world.height > world.width ? 0.88 : 1.0;
		const ampPx = shoreY * spec.amplitudeFrac * aspectBoost;

		for (let i = 0; i < count; i++) {
			const sx = Math.min(w, i * step);
			const wx = sx + scrollOffset;
			const elev = sampleMountainElevation(wx, spec, world.seed);
			buf.xs[i] = sx;
			buf.worldXs[i] = wx;
			buf.elevations[i] = elev;
			buf.ys[i] = baseY - elev * ampPx;
		}
	}
}

/**
 * Draw painterly directional slope shading & diagonal alpine ridge spurs.
 * Uses continuous slope-aware shading + tapered gradient facets with ZERO vertical seams.
 */
function drawMountainFacets(
	ctx: CanvasRenderingContext2D,
	buf: SampledLayer,
	shoreY: number,
	theme: MountainTheme,
	lightOnRight: boolean,
): void {
	const { xs, ys, elevations, count, spec } = buf;
	if (!spec.hasFacets || count < 6) return;

	const depthFade = 1 - spec.index * 0.15;
	const litAlpha = theme.ridgeLitStrength * depthFade;
	const shadowAlpha = theme.ridgeShadowStrength * depthFade;

	// 1. Continuous silky sunlit rim glow along sun-facing ridge spans (zero per-segment vertical banding)
	ctx.save();
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	let iRun = 0;
	while (iRun < count - 1) {
		const dx0 = xs[iRun + 1] - xs[iRun];
		const slope0 = dx0 > 0.01 ? (ys[iRun + 1] - ys[iRun]) / dx0 : 0;
		const facing0 = lightOnRight ? slope0 : -slope0;
		if (facing0 <= 0.06) {
			iRun++;
			continue;
		}
		const start = iRun;
		while (iRun < count - 1) {
			const dx = xs[iRun + 1] - xs[iRun];
			const slope = dx > 0.01 ? (ys[iRun + 1] - ys[iRun]) / dx : 0;
			const facing = lightOnRight ? slope : -slope;
			if (facing <= 0.03) break;
			iRun++;
		}
		const end = iRun;
		if (end > start) {
			ctx.beginPath();
			ctx.moveTo(xs[start], ys[start]);
			for (let k = start + 1; k <= end; k++) {
				ctx.lineTo(xs[k], ys[k]);
			}
			// Broad soft atmospheric sun-spill inside the clipped ridge silhouette
			ctx.strokeStyle = rgba(theme.ridgeLit, litAlpha * 0.26);
			ctx.lineWidth = 22 - spec.index * 3;
			ctx.stroke();
			// Mid-soft shoulder glow
			ctx.strokeStyle = rgba(theme.ridgeLit, litAlpha * 0.42);
			ctx.lineWidth = 8 - spec.index;
			ctx.stroke();
			// Crisp sunlit ridge crest edge
			ctx.strokeStyle = rgba(theme.ridgeLit, litAlpha * 0.72);
			ctx.lineWidth = 2.2;
			ctx.stroke();
		}
	}
	ctx.restore();

	// 2. Crisp diagonal shadow faces anchored cleanly from prominent summits to their true valley saddles
	const minProminence = 0.28;
	for (let i = 3; i < count - 3; i++) {
		const e = elevations[i];
		if (e < minProminence) continue;
		if (
			e >= elevations[i - 1] &&
			e >= elevations[i + 1] &&
			e >= elevations[i - 2] &&
			e >= elevations[i + 2] &&
			e > elevations[i - 3] &&
			e > elevations[i + 3]
		) {
			const peakX = xs[i];
			const peakY = ys[i];

			// Walk outward strictly down the shadowed flank until the true saddle/valley floor
			let valleyIdx = i;
			if (lightOnRight) {
				while (
					valleyIdx > 0 &&
					elevations[valleyIdx - 1] <= elevations[valleyIdx] + 0.008
				) {
					valleyIdx--;
				}
			} else {
				while (
					valleyIdx < count - 1 &&
					elevations[valleyIdx + 1] <= elevations[valleyIdx] + 0.008
				) {
					valleyIdx++;
				}
			}

			const spanX = Math.abs(xs[valleyIdx] - peakX);
			if (spanX < 14) continue;

			const valleyY = ys[valleyIdx];
			const dropH = Math.max(26, Math.min(shoreY - peakY, (valleyY - peakY) * 1.65 + 34));
			const spineDir = lightOnRight ? -1 : 1;
			// Diagonal ridge spine descends organically into the mountain base without vertical walls
			const midX = peakX + spineDir * spanX * 0.22;
			const midY = peakY + dropH * 0.44;
			const footX = peakX + spineDir * spanX * 0.52;
			const footY = Math.min(shoreY + 8, peakY + dropH);

			ctx.beginPath();
			ctx.moveTo(peakX, peakY);
			if (lightOnRight) {
				for (let k = i - 1; k >= valleyIdx; k--) {
					ctx.lineTo(xs[k], ys[k]);
				}
			} else {
				for (let k = i + 1; k <= valleyIdx; k++) {
					ctx.lineTo(xs[k], ys[k]);
				}
			}
			// Taper diagonally back from the saddle toward the ridge foot (never a vertical cliff!)
			ctx.lineTo(footX, footY);
			ctx.lineTo(midX, midY);
			ctx.closePath();

			const shadeGrad = ctx.createLinearGradient(peakX, peakY, footX, footY);
			shadeGrad.addColorStop(0, rgba(theme.ridgeShadow, shadowAlpha * 0.95));
			shadeGrad.addColorStop(0.65, rgba(theme.ridgeShadow, shadowAlpha * 0.45));
			shadeGrad.addColorStop(1, rgba(theme.ridgeShadow, 0));
			ctx.fillStyle = shadeGrad;
			ctx.fill();
		}
	}
}

/**
 * Draw crisp alpine snow caps above snowLine on distant towering peaks.
 */
function drawSnowCaps(
	ctx: CanvasRenderingContext2D,
	buf: SampledLayer,
	theme: MountainTheme,
	lightOnRight: boolean,
): void {
	const { xs, ys, elevations, worldXs, count, spec } = buf;
	if (spec.snowLine === null || count < 4) return;
	const threshold = spec.snowLine;

	let i = 0;
	while (i < count) {
		if (elevations[i] <= threshold) {
			i++;
			continue;
		}
		const start = Math.max(0, i - 1);
		let peakIdx = i;
		while (i < count && elevations[i] > threshold) {
			if (elevations[i] > elevations[peakIdx]) peakIdx = i;
			i++;
		}
		const end = Math.min(count - 1, i);
		if (end - start < 2) continue;

		// Build a jagged natural glacier snow patch along the peak crest
		ctx.beginPath();
		ctx.moveTo(xs[start], ys[start]);
		for (let k = start + 1; k <= end; k++) {
			ctx.lineTo(xs[k], ys[k]);
		}
		// Return along a serrated glacier underside
		for (let k = end; k >= start; k--) {
			const excess = Math.max(0, elevations[k] - threshold);
			const serration =
				0.55 +
				0.45 *
					Math.sin(worldXs[k] * 0.055 + spec.index * 4.1) *
					Math.cos(worldXs[k] * 0.023);
			const snowDepth = excess * 68 * serration + 2;
			ctx.lineTo(xs[k], ys[k] + snowDepth);
		}
		ctx.closePath();

		// Split snow tint gently between sunlit and shadowed sides
		const grad = ctx.createLinearGradient(
			xs[start],
			ys[peakIdx],
			xs[end],
			ys[peakIdx],
		);
		if (lightOnRight) {
			grad.addColorStop(0, rgba(theme.snowShadow, 0.72));
			grad.addColorStop(0.55, rgba(theme.snowLit, 0.88));
			grad.addColorStop(1, rgba(theme.snowLit, 0.94));
		} else {
			grad.addColorStop(0, rgba(theme.snowLit, 0.94));
			grad.addColorStop(0.45, rgba(theme.snowLit, 0.88));
			grad.addColorStop(1, rgba(theme.snowShadow, 0.72));
		}
		ctx.fillStyle = grad;
		ctx.fill();
	}
}

/**
 * Draw deterministic, world-anchored alpine conifer trees along wooded ridges.
 * Trees are keyed to integer world slots so they move solidly with the terrain!
 */
function drawPineTreeline(
	ctx: CanvasRenderingContext2D,
	buf: SampledLayer,
	world: MountainWorld,
	shoreY: number,
	color: string,
): void {
	const spec: MountainLayerSpec = buf.spec;
	if (spec.treeDensity <= 0 || buf.count < 2) return;

	const scaleFactor = Math.max(0.55, Math.min(1.25, shoreY / 640));
	const baseTreeH = spec.treeScale * scaleFactor;
	const spacing = Math.max(6, baseTreeH * (0.58 - spec.treeDensity * 0.16));

	const worldStart = buf.worldXs[0];
	const worldEnd = buf.worldXs[buf.count - 1];
	const firstSlot = Math.floor(worldStart / spacing) - 1;
	const lastSlot = Math.ceil(worldEnd / spacing) + 1;

	const stepPx = buf.xs[1] - buf.xs[0];
	if (stepPx <= 0) return;

	ctx.fillStyle = color;
	ctx.beginPath();

	const layerSeed = world.seed * 17 + spec.index * 401;

	for (let slot = firstSlot; slot <= lastSlot; slot++) {
		const rPresence = hash1i(slot * 3 + 1, layerSeed);
		if (rPresence > spec.treeDensity) continue;

		const jitter = (hash1i(slot * 3 + 2, layerSeed) - 0.5) * spacing * 0.72;
		const treeWorldX = slot * spacing + jitter;
		const screenX = treeWorldX - worldStart;
		if (screenX < -24 || screenX > world.width + 24) continue;

		// Interpolate ridge Y at screenX from sampled buffer
		const idxF = screenX / stepPx;
		const idx0 = Math.max(0, Math.min(buf.count - 2, Math.floor(idxF)));
		const frac = Math.max(0, Math.min(1, idxF - idx0));
		const groundY = lerp(buf.ys[idx0], buf.ys[idx0 + 1], frac);
		const elev = lerp(buf.elevations[idx0], buf.elevations[idx0 + 1], frac);

		// Keep high barren rocky crests clear of trees on mid ranges
		if (spec.index === 2 && elev > 0.72) continue;

		const sizeVar = 0.65 + hash1i(slot * 3 + 3, layerSeed) * 0.72;
		const h = baseTreeH * sizeVar;
		const halfW = h * (0.28 + hash1i(slot * 5 + 7, layerSeed) * 0.08);
		const baseY = groundY + h * 0.22;

		// 3-tier alpine spruce silhouette (fast single-path batch!)
		const topY = baseY - h;
		const tier1Y = baseY - h * 0.56;
		const tier2Y = baseY - h * 0.28;

		// Top spire
		ctx.moveTo(screenX, topY);
		ctx.lineTo(screenX + halfW * 0.55, tier1Y);
		ctx.lineTo(screenX + halfW * 0.24, tier1Y - h * 0.04);
		// Middle boughs
		ctx.lineTo(screenX + halfW * 0.82, tier2Y);
		ctx.lineTo(screenX + halfW * 0.42, tier2Y - h * 0.04);
		// Lower boughs
		ctx.lineTo(screenX + halfW, baseY);
		ctx.lineTo(screenX - halfW, baseY);
		ctx.lineTo(screenX - halfW * 0.42, tier2Y - h * 0.04);
		ctx.lineTo(screenX - halfW * 0.82, tier2Y);
		ctx.lineTo(screenX - halfW * 0.24, tier1Y - h * 0.04);
		ctx.lineTo(screenX - halfW * 0.55, tier1Y);
		ctx.closePath();
	}

	ctx.fill();
}

/**
 * Draw atmospheric valley mist sitting cleanly between mountain layers.
 */
function drawValleyMist(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	spec: MountainLayerSpec,
	theme: MountainTheme,
	weather: WeatherMode,
): void {
	const weatherMul = weather === "mist" ? 1.65 : weather === "snow" ? 1.25 : 1.0;
	const alpha = Math.min(0.62, theme.mistAlpha * spec.mistStrength * weatherMul);
	if (alpha < 0.02) return;

	const mistBottom = Math.min(shoreY + 6, shoreY * (spec.baseYFrac + 0.16));
	const mistHeight = shoreY * (0.16 + (5 - spec.index) * 0.018) * (weather === "mist" ? 1.25 : 1);
	const mistTop = mistBottom - mistHeight;

	const grad = ctx.createLinearGradient(0, mistTop, 0, mistBottom);
	grad.addColorStop(0, rgba(theme.mistColor, 0));
	grad.addColorStop(0.55, rgba(theme.mistColor, alpha * 0.55));
	grad.addColorStop(1, rgba(theme.mistColor, alpha));
	ctx.fillStyle = grad;
	ctx.fillRect(0, mistTop, world.width, mistHeight);

	// Extra drifting fog ribbons in Mist mode or on mid-front valleys
	if (weather === "mist" && spec.index >= 2 && spec.index <= 4) {
		const drift = (world.scrollX * spec.parallax * 0.65) % 360;
		const ribbonY = mistBottom - mistHeight * 0.36;
		ctx.fillStyle = rgba(theme.mistColor, alpha * 0.28);
		for (let x = -drift - 180; x < world.width + 260; x += 260) {
			ctx.beginPath();
			ctx.ellipse(x, ribbonY, 165, mistHeight * 0.22, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}
}

function drawMountainRanges(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
	weather: WeatherMode,
	lightX: number,
): void {
	const lightOnRight = lightX >= world.width * 0.5;

	for (let li = 0; li < MOUNTAIN_LAYERS.length; li++) {
		const buf = world.buffers[li];
		const spec = buf.spec;
		const topColor = theme.ridgeTops[li];
		const bottomColor = theme.ridgeBottoms[li];

		// Find highest crest on screen for accurate vertical gradient
		let minY = shoreY;
		for (let i = 0; i < buf.count; i++) {
			if (buf.ys[i] < minY) minY = buf.ys[i];
		}

		// Clip mountain body cleanly so facets & snow caps stay strictly inside the silhouette
		ctx.save();
		ctx.beginPath();
		ctx.moveTo(0, shoreY + 4);
		for (let i = 0; i < buf.count; i++) {
			ctx.lineTo(buf.xs[i], buf.ys[i]);
		}
		ctx.lineTo(world.width, shoreY + 4);
		ctx.closePath();

		const bodyGrad = ctx.createLinearGradient(0, minY, 0, shoreY + 4);
		bodyGrad.addColorStop(0, rgb(topColor));
		bodyGrad.addColorStop(1, rgb(bottomColor));
		ctx.fillStyle = bodyGrad;
		ctx.fill();

		ctx.clip();
		drawMountainFacets(ctx, buf, shoreY, theme, lightOnRight);
		drawSnowCaps(ctx, buf, theme, lightOnRight);
		ctx.restore();

		// World-anchored pine forest silhouette along the crest of wooded ranges
		drawPineTreeline(ctx, buf, world, shoreY, rgb(topColor));

		// Layered mist sitting between this ridge and the next closer ridge
		drawValleyMist(ctx, world, shoreY, spec, theme, weather);
	}
}

/**
 * Draw the reflective alpine lake anchoring the bottom ~17% of the composition.
 * Reflects the distant sky glow, sun/moon shimmer column, and soft mountain mirror.
 */
function drawAlpineLake(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	shoreY: number,
	theme: MountainTheme,
	lightX: number,
): void {
	const w = world.width;
	const lakeH = world.height - shoreY;
	if (lakeH <= 2) return;

	ctx.save();
	ctx.beginPath();
	ctx.rect(0, shoreY, w, lakeH);
	ctx.clip();

	// Base water gradient tinted by sky horizon near the shoreline
	const waterGrad = ctx.createLinearGradient(0, shoreY, 0, world.height);
	waterGrad.addColorStop(
		0,
		rgb(lerpRGB(theme.waterTop, theme.skyHorizon, 0.24)),
	);
	waterGrad.addColorStop(0.32, rgb(theme.waterTop));
	waterGrad.addColorStop(1, rgb(theme.waterBottom));
	ctx.fillStyle = waterGrad;
	ctx.fillRect(0, shoreY, w, lakeH);

	// Soft inverted reflection of distant alpine silhouette (layer 0 & layer 4)
	const farBuf = world.buffers[0];
	ctx.beginPath();
	ctx.moveTo(0, shoreY);
	for (let i = 0; i < farBuf.count; i++) {
		const mirroredY = shoreY + (shoreY - farBuf.ys[i]) * 0.26;
		ctx.lineTo(farBuf.xs[i], mirroredY);
	}
	ctx.lineTo(w, shoreY);
	ctx.closePath();
	ctx.fillStyle = rgba(theme.ridgeTops[1], 0.24);
	ctx.fill();

	// Sun or moon reflection shimmer column across the water
	const hasCelestial = theme.sunElevation > -0.14 || theme.moonElevation > -0.12;
	if (hasCelestial) {
		const colGrad = ctx.createRadialGradient(
			lightX,
			shoreY + lakeH * 0.12,
			4,
			lightX,
			shoreY + lakeH * 0.45,
			Math.max(w * 0.26, 130),
		);
		colGrad.addColorStop(0, rgba(theme.waterHighlight, 0.34));
		colGrad.addColorStop(0.45, rgba(theme.waterHighlight, 0.12));
		colGrad.addColorStop(1, rgba(theme.waterHighlight, 0));
		ctx.fillStyle = colGrad;
		ctx.fillRect(0, shoreY, w, lakeH);

		// Horizontal glinting water-ripple streaks inside the light column
		const streakCount = 16;
		for (let i = 0; i < streakCount; i++) {
			const t = (i + 0.5) / streakCount;
			const ry = shoreY + Math.pow(t, 1.35) * lakeH * 0.88 + 3;
			const spread = (1 - t * 0.45) * Math.min(w * 0.16, 86);
			const waveOffset =
				Math.sin(world.time * 1.9 + i * 1.7 - world.scrollX * 0.025) * 14;
			const streakW = Math.max(8, spread * (0.45 + 0.45 * Math.sin(i * 2.3 + world.time)));
			const alpha = (0.34 - t * 0.24) * (0.65 + 0.35 * Math.sin(world.time * 2.4 + i * 3.1));

			ctx.fillStyle = rgba(theme.waterHighlight, Math.max(0.02, alpha));
			ctx.fillRect(lightX + waveOffset - streakW * 0.5, ry, streakW, 1.4);
		}
	}

	// Subtle horizontal shoreline mist seam
	const seamGrad = ctx.createLinearGradient(0, shoreY - 2, 0, shoreY + 14);
	seamGrad.addColorStop(0, rgba(theme.mistColor, theme.mistAlpha * 0.55));
	seamGrad.addColorStop(1, rgba(theme.mistColor, 0));
	ctx.fillStyle = seamGrad;
	ctx.fillRect(0, shoreY, w, 14);

	// Organic, staggered water-surface ripple strokes (world-anchored, non-uniform)
	const rippleRows = 7;
	for (let r = 0; r < rippleRows; r++) {
		const depthT = (r + 0.5) / rippleRows;
		const y = shoreY + 6 + Math.pow(depthT, 1.25) * (lakeH - 12);
		const parallax = 0.25 + depthT * 0.65;
		const slotW = 72 + depthT * 68;
		const worldStart = world.scrollX * parallax;
		const firstSlot = Math.floor(worldStart / slotW) - 1;
		const lastSlot = Math.ceil((worldStart + w) / slotW) + 1;

		for (let slot = firstSlot; slot <= lastSlot; slot++) {
			const hVal = hash1i(slot * 13 + r * 97, world.seed + 503);
			if (hVal < 0.42) continue;
			const jitterX = (hash1i(slot * 19 + r * 41, world.seed + 509) - 0.5) * slotW * 0.65;
			const sx = slot * slotW - worldStart + jitterX;
			const len = (18 + hash1i(slot * 7 + r * 29, world.seed + 521) * 44) * (0.7 + depthT * 0.55);
			const isLight = hVal > 0.78;
			const alpha = isLight
				? (0.12 - depthT * 0.05) * (0.7 + 0.3 * Math.sin(world.time * 1.8 + slot))
				: 0.16 * (0.6 + depthT * 0.4);
			ctx.fillStyle = isLight
				? rgba(theme.waterHighlight, Math.max(0.02, alpha))
				: rgba(theme.waterBottom, alpha);
			ctx.fillRect(sx, y, len, isLight ? 1 : 1.25);
		}
	}

	ctx.restore();
}

function drawWeatherAndFireflies(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	theme: MountainTheme,
	weather: WeatherMode,
): void {
	// Fireflies in dusk / night when clear or misty
	if (theme.fireflyAlpha > 0.04 && weather !== "snow") {
		ctx.save();
		for (const f of world.fireflies) {
			const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(world.time * 2.3 + f.phase), 2);
			const alpha = theme.fireflyAlpha * pulse * 0.78;
			const fy =
				f.yFrac * world.height + Math.sin(world.time * 1.4 + f.phase) * f.bobAmp;
			const glow = ctx.createRadialGradient(f.x, fy, 0, f.x, fy, f.size * 4.5);
			glow.addColorStop(0, `rgba(255, 244, 178, ${alpha.toFixed(3)})`);
			glow.addColorStop(0.35, `rgba(255, 214, 110, ${(alpha * 0.35).toFixed(3)})`);
			glow.addColorStop(1, "rgba(255, 214, 110, 0)");
			ctx.fillStyle = glow;
			ctx.beginPath();
			ctx.arc(f.x, fy, f.size * 4.5, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}

	// Layered parallax snowfall (soft radial snowflakes for atmospheric depth)
	if (weather === "snow") {
		ctx.save();
		for (const flake of world.snow) {
			const alpha = 0.28 + flake.depth * 0.58;
			if (flake.radius > 1.7) {
				const r = flake.radius * 1.7;
				const g = ctx.createRadialGradient(
					flake.x,
					flake.y,
					0,
					flake.x,
					flake.y,
					r,
				);
				g.addColorStop(0, rgba(theme.snowLit, alpha));
				g.addColorStop(0.55, rgba(theme.snowLit, alpha * 0.55));
				g.addColorStop(1, rgba(theme.snowLit, 0));
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(flake.x, flake.y, r, 0, Math.PI * 2);
				ctx.fill();
			} else {
				ctx.fillStyle = rgba(theme.snowLit, alpha * 0.85);
				ctx.beginPath();
				ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		ctx.restore();
	}
}

function drawVignette(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
): void {
	const grad = ctx.createRadialGradient(
		w * 0.5,
		h * 0.45,
		Math.min(w, h) * 0.34,
		w * 0.5,
		h * 0.5,
		Math.hypot(w, h) * 0.62,
	);
	grad.addColorStop(0, "rgba(0, 0, 0, 0)");
	grad.addColorStop(1, "rgba(4, 8, 16, 0.32)");
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, w, h);
}

export function renderMountainScene(
	ctx: CanvasRenderingContext2D,
	world: MountainWorld,
	theme: MountainTheme,
	weather: WeatherMode,
): void {
	const w = world.width;
	const h = world.height;
	if (w <= 0 || h <= 0) return;

	// Lake occupies bottom 16-19% so the foreground ridge & reflective water frame cleanly
	const shoreY = Math.round(h * (h > w ? 0.84 : 0.82));

	ctx.save();
	ctx.scale(world.dpr, world.dpr);

	drawSky(ctx, w, shoreY, theme);
	drawStarsAndAurora(ctx, world, shoreY, theme);
	const { lightX } = drawCelestialBodies(ctx, world, shoreY, theme);
	drawClouds(ctx, world, shoreY, theme, weather);
	drawBirds(ctx, world, shoreY, theme);

	sampleAllLayers(world, shoreY);
	drawMountainRanges(ctx, world, shoreY, theme, weather, lightX);

	drawAlpineLake(ctx, world, shoreY, theme, lightX);
	drawWeatherAndFireflies(ctx, world, theme, weather);
	drawVignette(ctx, w, h);

	ctx.restore();
}
