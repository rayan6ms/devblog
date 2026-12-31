import type { FlappyAudio } from "./audio";
import { BIRD_SKINS, SKY_KEYFRAMES, sampleSkyPalette } from "./palettes";
import type { BirdSkinId, Layout, MedalTier, PipeState, RuntimeState, UiState } from "./types";

export const STORAGE_BEST_KEY = "flappy-bird-phaser-best";
export const STORAGE_SKIN_KEY = "flappy-bird-skin";
export const STORAGE_MUTE_KEY = "flappy-bird-muted";

export const WORLD_HEIGHT = 720;
export const GROUND_HEIGHT = 116;
export const PLAY_HEIGHT = WORLD_HEIGHT - GROUND_HEIGHT; // 604
export const BASE_VIEW_WIDTH = 420;

export const BIRD_RADIUS_X = 16;
export const BIRD_RADIUS_Y = 13.5;
export const READY_BIRD_Y = PLAY_HEIGHT * 0.46;

export const PIPE_WIDTH = 78;
export const PIPE_CAP_OVERHANG = 6;
export const PIPE_CAP_HEIGHT = 26;
export const PIPE_GAP_START = 188;
export const PIPE_GAP_MIN = 148;
export const PIPE_SPACING_START = 286;
export const PIPE_SPACING_MIN = 252;
export const PIPE_SPEED_START = 194;
export const PIPE_SPEED_MAX = 256;
export const PIPE_MARGIN_TOP = 78;
export const PIPE_MARGIN_BOTTOM = 76;

export const COIN_RADIUS = 13;
export const COIN_PICKUP_RADIUS = 28;

export const GRAVITY = 1580;
export const FLAP_VELOCITY = -430;
export const TERMINAL_VELOCITY = 760;
export const FIXED_STEP = 1 / 120;
export const MAX_CATCHUP = 0.16;
export const MAX_DELTA_SECONDS = 0.05;
export const GROUND_STRIPE_PERIOD = 36;
export const GAME_OVER_RETRY_COOLDOWN = 0.34;
export const POINTS_PER_SKY_PHASE = 6.5;

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

export function lerp(from: number, to: number, alpha: number): number {
	return from + (to - from) * alpha;
}

export function wrapOffset(value: number, span: number): number {
	const result = value % span;
	return result < 0 ? result + span : result;
}

export function getMedalTier(score: number): MedalTier {
	if (score >= 50) return "platinum";
	if (score >= 30) return "gold";
	if (score >= 15) return "silver";
	if (score >= 5) return "bronze";
	return "none";
}

export function getNextMedalTarget(
	score: number,
): { tier: Exclude<MedalTier, "none">; remaining: number } | null {
	if (score < 5) return { tier: "bronze", remaining: 5 - score };
	if (score < 15) return { tier: "silver", remaining: 15 - score };
	if (score < 30) return { tier: "gold", remaining: 30 - score };
	if (score < 50) return { tier: "platinum", remaining: 50 - score };
	return null;
}

export function loadBestScore(): number {
	if (typeof window === "undefined") return 0;
	try {
		const raw = window.localStorage.getItem(STORAGE_BEST_KEY);
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
	} catch {
		return 0;
	}
}

export function saveBestScore(best: number): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(STORAGE_BEST_KEY, String(Math.max(0, Math.floor(best))));
	} catch {
		// Ignore storage errors
	}
}

export function loadSavedSkin(): BirdSkinId {
	if (typeof window === "undefined") return "gold";
	try {
		const raw = window.localStorage.getItem(STORAGE_SKIN_KEY);
		if (raw === "gold" || raw === "azure" || raw === "crimson") return raw;
	} catch {
		// Ignore
	}
	return "gold";
}

export function saveSkin(skin: BirdSkinId): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(STORAGE_SKIN_KEY, skin);
	} catch {
		// Ignore
	}
}

export function loadSavedMuted(): boolean {
	if (typeof window === "undefined") return false;
	try {
		return window.localStorage.getItem(STORAGE_MUTE_KEY) === "1";
	} catch {
		return false;
	}
}

export function saveMuted(muted: boolean): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(STORAGE_MUTE_KEY, muted ? "1" : "0");
	} catch {
		// Ignore
	}
}

export function resolveLayout(cssWidth: number, cssHeight: number, dpr: number): Layout {
	const safeW = Math.max(1, cssWidth);
	const safeH = Math.max(1, cssHeight);
	const scale = safeH / WORLD_HEIGHT;
	const viewWidth = safeW / scale;
	const birdX = clamp(viewWidth * 0.3, 110, 390);

	return {
		widthPx: Math.max(1, Math.round(safeW * dpr)),
		heightPx: Math.max(1, Math.round(safeH * dpr)),
		scale,
		viewWidth,
		offsetY: 0,
		dpr,
		birdX,
	};
}

export function createRuntimeState(
	best: number,
	skin: BirdSkinId,
	muted: boolean,
	viewWidth = BASE_VIEW_WIDTH,
	birdX = 132,
	landmarkSeed = Math.floor(Math.random() * 10_000),
	skyBaseOffset = 0,
): RuntimeState {
	return {
		phase: "ready",
		paused: false,
		score: 0,
		pipesCleared: 0,
		coinsCollected: 0,
		coinStreak: 0,
		cleanStreak: 0,
		best,
		isNewBest: false,
		skin,
		muted,

		viewWidth,
		birdX,

		birdY: READY_BIRD_Y,
		birdVelocity: 0,
		birdRotation: -0.06,
		birdSquashX: 1,
		birdSquashY: 1,
		floatTime: 0,
		wingTime: 0,
		flapBoost: 0,
		inUpdraft: false,

		shakeTime: 0,
		shakeIntensity: 0,
		flashAlpha: 0,
		scorePop: 0,
		hitstopTimer: 0,
		gameOverCooldown: 0,

		scrollDistance: 0,
		groundOffset: 0,
		skyBaseOffset,
		skyCycle: skyBaseOffset,
		targetSkyCycle: skyBaseOffset,
		landmarkSeed,

		nextEntityId: 1,
		nextSpawnX: viewWidth + 80,
		lastGapY: PLAY_HEIGHT * 0.46,
		patternQueue: [],
		pipes: [],
		collectibles: [],
		windCurrents: [],
		particles: [],
		floatingLabels: [],
	};
}

export function toUiState(state: RuntimeState): UiState {
	const palette = sampleSkyPalette(state.skyCycle);
	return {
		phase: state.phase,
		paused: state.paused,
		score: state.score,
		pipesCleared: state.pipesCleared,
		coinsCollected: state.coinsCollected,
		best: state.best,
		isNewBest: state.isNewBest,
		medal: getMedalTier(state.score),
		skin: state.skin,
		muted: state.muted,
		timeOfDay: palette.name,
		isNight: palette.moonFactor > 0.5,
	};
}

export function cycleSkyMood(state: RuntimeState): void {
	const nextBase = (Math.round(state.skyBaseOffset) + 1) % SKY_KEYFRAMES.length;
	state.skyBaseOffset = nextBase;
	state.targetSkyCycle = nextBase + state.score / POINTS_PER_SKY_PHASE;
	// Immediate smooth preview on ready screen
	if (state.phase === "ready") {
		state.skyCycle = nextBase;
	}
}

export function currentPipeSpeed(score: number): number {
	return Math.min(PIPE_SPEED_MAX, PIPE_SPEED_START + score * 2.4);
}

export function currentPipeGap(score: number): number {
	return Math.max(PIPE_GAP_MIN, PIPE_GAP_START - score * 1.15);
}

export function currentPipeSpacing(score: number): number {
	return Math.max(PIPE_SPACING_MIN, PIPE_SPACING_START - score * 0.85);
}

function getSafeGapBounds(gapSize: number, extraMargin = 0): [number, number] {
	const minY = PIPE_MARGIN_TOP + gapSize / 2 + extraMargin;
	const maxY = PLAY_HEIGHT - PIPE_MARGIN_BOTTOM - gapSize / 2 - extraMargin;
	return [minY, Math.max(minY, maxY)];
}

function enqueuePattern(state: RuntimeState): void {
	const gap = currentPipeGap(state.score);
	const [minY, maxY] = getSafeGapBounds(gap);
	const midY = (minY + maxY) * 0.5;
	const span = maxY - minY;
	const allowMoving = state.pipesCleared >= 2 || state.score >= 3;
	const allowWind = state.pipesCleared >= 3 || state.score >= 5;
	const roll = Math.random();

	// 1. Staircase (3 pipes gently ascending or descending with a 3-coin swoop arc!)
	if (state.pipesCleared >= 2 && roll < 0.27) {
		const dir = state.lastGapY > midY ? -1 : 1;
		const startY = clamp(dir < 0 ? maxY - span * 0.12 : minY + span * 0.12, minY, maxY);
		const step = dir * clamp(span * 0.28, 44, 72);
		for (let i = 0; i < 3; i += 1) {
			const y = clamp(startY + step * i, minY, maxY);
			state.patternQueue.push({
				gapY: y,
				gapSize: gap,
				kind: "standard",
				moveAmplitude: 0,
				moveSpeed: 0,
				withCoin: i === 1 ? "arc" : i === 2 ? "gap" : undefined,
				coinOffsetY: i === 2 ? dir * 18 : 0,
				withWindBefore: allowWind && dir < 0 && i === 1,
			});
		}
		return;
	}

	// 2. Smooth Moving Brass-Ringed Pipe sequence
	if (allowMoving && roll < 0.58) {
		const amp = clamp(32 + state.score * 0.45, 32, 54);
		const [mMin, mMax] = getSafeGapBounds(gap, amp + 6);
		const centerY = clamp(
			lerp(state.lastGapY, mMin + Math.random() * (mMax - mMin), 0.72),
			mMin,
			mMax,
		);
		const speed = clamp(1.35 + state.score * 0.015, 1.35, 2.05);
		state.patternQueue.push({
			gapY: centerY,
			gapSize: Math.min(gap + 8, PIPE_GAP_START),
			kind: "moving",
			moveAmplitude: amp,
			moveSpeed: speed,
			withCoin: Math.random() < 0.65 ? "gap" : undefined,
			coinOffsetY: 0,
		});
		return;
	}

	// 3. Wave Duo (high-low or low-high rhythmic swoop with a 3-coin arc or thermal updraft)
	if (state.pipesCleared >= 1 && roll < 0.8) {
		const firstHigh = state.lastGapY > midY;
		const y1 = firstHigh ? minY + span * 0.16 : maxY - span * 0.16;
		const y2 = firstHigh ? maxY - span * 0.16 : minY + span * 0.16;
		state.patternQueue.push(
			{
				gapY: y1,
				gapSize: gap,
				kind: "standard",
				moveAmplitude: 0,
				moveSpeed: 0,
				withCoin: "between",
				coinOffsetY: firstHigh ? -16 : 16,
				withWindBefore: allowWind && firstHigh,
			},
			{
				gapY: y2,
				gapSize: gap,
				kind: "standard",
				moveAmplitude: 0,
				moveSpeed: 0,
				withCoin: "arc",
				coinOffsetY: 0,
				withWindBefore: allowWind && !firstHigh,
			},
		);
		return;
	}

	// 4. Classic Organic Single Pipe
	const raw = lerp(state.lastGapY, minY + Math.random() * span, 0.75);
	const gapY = clamp(Math.round(raw / 4) * 4, minY, maxY);
	const coinRoll = Math.random();
	state.patternQueue.push({
		gapY,
		gapSize: gap,
		kind: "standard",
		moveAmplitude: 0,
		moveSpeed: 0,
		withCoin: coinRoll < 0.35 ? "gap" : coinRoll < 0.56 ? "between" : undefined,
		coinOffsetY: (Math.random() - 0.5) * 44,
	});
}

function spawnNextPipeAt(state: RuntimeState, x: number): void {
	if (state.patternQueue.length === 0) {
		enqueuePattern(state);
	}
	const item = state.patternQueue.shift()!;
	const spacing = currentPipeSpacing(state.score);

	const pipe: PipeState = {
		id: state.nextEntityId++,
		x,
		baseGapY: item.gapY,
		gapY: item.gapY,
		gapSize: item.gapSize,
		kind: item.kind,
		moveAmplitude: item.moveAmplitude,
		moveSpeed: item.moveSpeed,
		movePhase: Math.random() * Math.PI * 2,
		scored: false,
	};
	state.pipes.push(pipe);

	if (item.withWindBefore) {
		state.windCurrents.push({
			id: state.nextEntityId++,
			x: x - spacing * 0.5,
			width: 78,
			phase: Math.random() * Math.PI * 2,
			strength: 380,
		});
	}

	if (item.withCoin === "gap") {
		const coinY = clamp(
			item.gapY + (item.coinOffsetY ?? 0),
			item.gapY - item.gapSize * 0.24,
			item.gapY + item.gapSize * 0.24,
		);
		state.collectibles.push({
			id: state.nextEntityId++,
			x,
			baseY: coinY,
			y: coinY,
			bobPhase: Math.random() * Math.PI * 2,
			collected: false,
			collectAnim: 0,
		});
	} else if (item.withCoin === "between") {
		const midY = clamp(
			(state.lastGapY + item.gapY) * 0.5 + (item.coinOffsetY ?? 0),
			PIPE_MARGIN_TOP + 36,
			PLAY_HEIGHT - PIPE_MARGIN_BOTTOM - 36,
		);
		state.collectibles.push({
			id: state.nextEntityId++,
			x: x - spacing * 0.5,
			baseY: midY,
			y: midY,
			bobPhase: Math.random() * Math.PI * 2,
			collected: false,
			collectAnim: 0,
		});
	} else if (item.withCoin === "arc") {
		// Graceful 3-coin swooping arc between previous pipe and current pipe
		const prevX = x - spacing;
		for (let i = 1; i <= 3; i += 1) {
			const frac = i / 4;
			const cx = lerp(prevX, x, frac);
			const arcLift = Math.sin(frac * Math.PI) * -28;
			const cy = clamp(
				lerp(state.lastGapY, item.gapY, frac) + arcLift,
				PIPE_MARGIN_TOP + 36,
				PLAY_HEIGHT - PIPE_MARGIN_BOTTOM - 36,
			);
			state.collectibles.push({
				id: state.nextEntityId++,
				x: cx,
				baseY: cy,
				y: cy,
				bobPhase: i * 0.55,
				collected: false,
				collectAnim: 0,
			});
		}
	}

	state.lastGapY = item.gapY;
}

function spawnFlapParticles(state: RuntimeState): void {
	const palette = BIRD_SKINS[state.skin];
	// Soft airy wing puffs (zero harsh outlines!) + 1 tiny light feather plume
	for (let i = 0; i < 2; i += 1) {
		state.particles.push({
			kind: "puff",
			x: state.birdX - 11 - i * 4,
			y: state.birdY + 6 + (Math.random() - 0.5) * 5,
			vx: -58 - Math.random() * 34,
			vy: 28 + Math.random() * 32,
			size: 4.2 + Math.random() * 2.5,
			rotation: 0,
			vRot: 0,
			life: 0.34 + Math.random() * 0.14,
			maxLife: 0.48,
			color: "rgba(255, 255, 255, 0.72)",
		});
	}

	state.particles.push({
		kind: "feather",
		x: state.birdX - 13,
		y: state.birdY + 2,
		vx: -70 - Math.random() * 32,
		vy: 14 + Math.random() * 28,
		size: 5 + Math.random() * 2.2,
		rotation: (Math.random() - 0.5) * 1.4,
		vRot: (Math.random() - 0.5) * 5.5,
		life: 0.46 + Math.random() * 0.18,
		maxLife: 0.64,
		color: palette.featherColors[Math.random() < 0.5 ? 0 : 1]!,
	});
}

function spawnScoreParticles(state: RuntimeState, x: number, y: number, isCoin: boolean): void {
	const count = isCoin ? 9 : 4;
	for (let i = 0; i < count; i += 1) {
		const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
		const speed = (isCoin ? 92 : 52) + Math.random() * 72;
		state.particles.push({
			kind: "sparkle",
			x,
			y,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 18,
			size: isCoin ? 3.8 + Math.random() * 2.6 : 2.8 + Math.random() * 1.8,
			rotation: Math.random() * Math.PI,
			vRot: (Math.random() - 0.5) * 7,
			life: 0.42 + Math.random() * 0.18,
			maxLife: 0.6,
			color: isCoin ? "#fde047" : "#ffffff",
		});
	}
	if (isCoin) {
		state.particles.push({
			kind: "ring",
			x,
			y,
			vx: 0,
			vy: 0,
			size: 11,
			rotation: 0,
			vRot: 0,
			life: 0.32,
			maxLife: 0.32,
			color: "#fef08a",
		});
	}
}

function spawnCrashParticles(state: RuntimeState): void {
	const palette = BIRD_SKINS[state.skin];
	for (let i = 0; i < 10; i += 1) {
		const angle = Math.random() * Math.PI * 2;
		const speed = 70 + Math.random() * 135;
		state.particles.push({
			kind: i % 3 === 0 ? "sparkle" : "feather",
			x: state.birdX,
			y: state.birdY,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 60,
			size: 5 + Math.random() * 3.5,
			rotation: Math.random() * Math.PI * 2,
			vRot: (Math.random() - 0.5) * 10,
			life: 0.58 + Math.random() * 0.32,
			maxLife: 0.9,
			color: palette.featherColors[i % 2]!,
		});
	}
}

function spawnGroundDust(state: RuntimeState): void {
	for (let i = 0; i < 7; i += 1) {
		state.particles.push({
			kind: "dust",
			x: state.birdX + (Math.random() - 0.5) * 20,
			y: PLAY_HEIGHT - 3,
			vx: (Math.random() - 0.5) * 105 - 26,
			vy: -28 - Math.random() * 58,
			size: 4.5 + Math.random() * 4.5,
			rotation: 0,
			vRot: 0,
			life: 0.4 + Math.random() * 0.22,
			maxLife: 0.62,
			color: "#ead4a7",
		});
	}
}

function addFloatingLabel(
	state: RuntimeState,
	text: string,
	x: number,
	y: number,
	color: string,
	scale = 1,
): void {
	state.floatingLabels.push({
		text,
		x,
		y,
		vy: -52,
		life: 0.72,
		maxLife: 0.72,
		color,
		scale,
	});
}

function updateBestScore(state: RuntimeState): void {
	if (state.score <= state.best) return;
	state.best = state.score;
	state.isNewBest = true;
	saveBestScore(state.best);
}

function awardPoint(
	state: RuntimeState,
	amount: number,
	audio: FlappyAudio,
	source: "pipe" | "coin",
	x: number,
	y: number,
): void {
	const prevTen = Math.floor(state.score / 10);
	state.score += amount;
	state.scorePop = 1;
	state.targetSkyCycle = state.skyBaseOffset + state.score / POINTS_PER_SKY_PHASE;
	updateBestScore(state);

	const nextTen = Math.floor(state.score / 10);
	if (nextTen > prevTen && state.score > 0) {
		audio.playMilestone();
		addFloatingLabel(state, `${nextTen * 10}!`, x, y - 28, "#fef08a", 1.2);
	} else if (source === "coin") {
		audio.playCoin(state.coinStreak);
	} else {
		audio.playScore();
	}
}

export function syncLayoutToState(state: RuntimeState, layout: Layout): void {
	state.viewWidth = layout.viewWidth;
	state.birdX = layout.birdX;
}

export function beginRun(state: RuntimeState): void {
	if (state.phase !== "ready") return;
	state.phase = "running";
	state.paused = false;
	state.nextSpawnX = Math.max(state.birdX + 360, state.viewWidth + PIPE_WIDTH * 0.7);
}

export function flapBird(state: RuntimeState, audio: FlappyAudio): void {
	state.birdVelocity = FLAP_VELOCITY;
	state.birdRotation = -0.44;
	state.birdSquashX = 0.87;
	state.birdSquashY = 1.16;
	state.flapBoost = 1;
	state.wingTime += 0.12;
	spawnFlapParticles(state);
	audio.playFlap();
}

export function triggerGameOver(state: RuntimeState, audio: FlappyAudio, hitGround = false): void {
	if (state.phase === "gameOver") return;
	state.phase = "gameOver";
	state.paused = false;
	state.inUpdraft = false;
	state.flashAlpha = 0.78;
	state.shakeTime = 0.24;
	state.shakeIntensity = 8.5;
	state.hitstopTimer = 0.065;
	state.gameOverCooldown = GAME_OVER_RETRY_COOLDOWN;
	state.birdVelocity = hitGround ? 0 : Math.min(state.birdVelocity, -140);
	state.birdRotation = hitGround ? 1.35 : 0.45;
	state.birdSquashX = 1.2;
	state.birdSquashY = 0.82;
	updateBestScore(state);
	spawnCrashParticles(state);
	if (hitGround) spawnGroundDust(state);
	audio.playCrash();
}

export function restartRound(
	state: RuntimeState,
	startImmediately: boolean,
	audio: FlappyAudio,
): RuntimeState {
	const nextState = createRuntimeState(
		state.best,
		state.skin,
		state.muted,
		state.viewWidth,
		state.birdX,
		(state.landmarkSeed + 137) % 10_000,
		state.skyBaseOffset,
	);
	if (startImmediately) {
		beginRun(nextState);
		flapBird(nextState, audio);
	}
	return nextState;
}

function birdHitsPipe(pipe: PipeState, birdX: number, birdY: number): boolean {
	const halfW = PIPE_WIDTH * 0.5;
	const capHalfW = halfW + PIPE_CAP_OVERHANG * 0.65;
	const gapTop = pipe.gapY - pipe.gapSize * 0.5;
	const gapBottom = pipe.gapY + pipe.gapSize * 0.5;

	const dx = Math.abs(pipe.x - birdX);
	if (dx > capHalfW + BIRD_RADIUS_X) return false;

	if (birdY - BIRD_RADIUS_Y >= gapTop && birdY + BIRD_RADIUS_Y <= gapBottom) {
		return false;
	}

	const inCapZone =
		(birdY + BIRD_RADIUS_Y > gapTop - PIPE_CAP_HEIGHT && birdY - BIRD_RADIUS_Y < gapTop) ||
		(birdY - BIRD_RADIUS_Y < gapBottom + PIPE_CAP_HEIGHT && birdY + BIRD_RADIUS_Y > gapBottom);

	const effectiveHalfW = inCapZone ? capHalfW : halfW;
	if (dx > effectiveHalfW + BIRD_RADIUS_X) return false;

	const nearestX = clamp(birdX, pipe.x - effectiveHalfW, pipe.x + effectiveHalfW);
	if (birdY < pipe.gapY) {
		const nearestY = Math.min(birdY, gapTop);
		const distX = (birdX - nearestX) / BIRD_RADIUS_X;
		const distY = (birdY - nearestY) / BIRD_RADIUS_Y;
		return distX * distX + distY * distY < 0.92;
	}
	const nearestY = Math.max(birdY, gapBottom);
	const distX = (birdX - nearestX) / BIRD_RADIUS_X;
	const distY = (birdY - nearestY) / BIRD_RADIUS_Y;
	return distX * distX + distY * distY < 0.92;
}

function stepParticlesAndLabels(state: RuntimeState, dt: number): void {
	for (let i = state.particles.length - 1; i >= 0; i -= 1) {
		const p = state.particles[i]!;
		p.life -= dt;
		if (p.life <= 0) {
			state.particles.splice(i, 1);
			continue;
		}
		if (p.kind === "ring") {
			p.size += 115 * dt;
			continue;
		}
		p.x += p.vx * dt;
		p.y += p.vy * dt;
		if (p.kind === "puff") {
			p.vx *= 1 - 2.4 * dt;
			p.vy *= 1 - 1.8 * dt;
			p.size += 6.5 * dt;
		} else if (p.kind === "feather") {
			p.vy += 95 * dt;
			p.vx *= 1 - 1.8 * dt;
			p.rotation += p.vRot * dt;
		} else if (p.kind === "dust") {
			p.vy += 155 * dt;
			p.size += 5.5 * dt;
		} else {
			p.vy += 200 * dt;
			p.rotation += p.vRot * dt;
		}
	}

	for (let i = state.floatingLabels.length - 1; i >= 0; i -= 1) {
		const label = state.floatingLabels[i]!;
		label.life -= dt;
		if (label.life <= 0) {
			state.floatingLabels.splice(i, 1);
			continue;
		}
		label.y += label.vy * dt;
		label.vy *= 1 - 2.4 * dt;
	}
}

function stepReady(state: RuntimeState, dt: number): void {
	state.floatTime += dt;
	state.wingTime += dt * 1.15;
	const idleSpeed = 58;
	state.scrollDistance += idleSpeed * dt;
	state.groundOffset = wrapOffset(state.groundOffset + idleSpeed * dt, GROUND_STRIPE_PERIOD);
	state.skyCycle = lerp(state.skyCycle, state.targetSkyCycle, Math.min(1, dt * 5));
	state.birdY = READY_BIRD_Y + Math.sin(state.floatTime * 3.2) * 10;
	state.birdRotation = Math.sin(state.floatTime * 2.5) * 0.045 - 0.05;
	state.birdSquashX = lerp(state.birdSquashX, 1, 10 * dt);
	state.birdSquashY = lerp(state.birdSquashY, 1, 10 * dt);
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.8);
	stepParticlesAndLabels(state, dt);
}

function stepRunning(state: RuntimeState, dt: number, audio: FlappyAudio): void {
	const baseSpeed = currentPipeSpeed(state.score);

	let introMultiplier = 1;
	if (state.pipesCleared === 0) {
		const leadPipe = state.pipes[0];
		const distAhead = leadPipe ? leadPipe.x - state.birdX : state.nextSpawnX - state.birdX;
		if (distAhead > 400) {
			introMultiplier = 1 + clamp((distAhead - 400) / 360, 0, 1.35);
		}
	}
	const scrollSpeed = baseSpeed * introMultiplier;

	state.floatTime += dt;
	state.wingTime += dt * (4.4 + state.flapBoost * 2.8);
	state.flapBoost = Math.max(0, state.flapBoost - dt * 4.5);
	state.scorePop = Math.max(0, state.scorePop - dt * 4.2);
	state.scrollDistance += scrollSpeed * dt;
	state.groundOffset = wrapOffset(state.groundOffset + scrollSpeed * dt, GROUND_STRIPE_PERIOD);
	state.skyCycle = lerp(state.skyCycle, state.targetSkyCycle, Math.min(1, dt * 1.35));

	// Check if bird is gliding inside a thermal updraft current
	let updraftLift = 0;
	state.inUpdraft = false;
	for (const wind of state.windCurrents) {
		wind.x -= scrollSpeed * dt;
		wind.phase += dt * 3.8;
		if (Math.abs(wind.x - state.birdX) < wind.width * 0.5) {
			state.inUpdraft = true;
			updraftLift = Math.max(updraftLift, wind.strength);
		}
	}

	// Bird physics + gentle updraft buoyancy + squash recovery
	const effectiveGravity = GRAVITY - updraftLift;
	state.birdVelocity = Math.min(TERMINAL_VELOCITY, state.birdVelocity + effectiveGravity * dt);
	state.birdY += state.birdVelocity * dt;
	const targetRot = clamp((state.birdVelocity - 50) / 560, -0.48, 1.34);
	state.birdRotation = lerp(state.birdRotation, targetRot, state.birdVelocity < 0 ? 0.24 : 0.14);
	state.birdSquashX = lerp(state.birdSquashX, 1, Math.min(1, dt * 11));
	state.birdSquashY = lerp(state.birdSquashY, 1, Math.min(1, dt * 11));
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.6);

	// Spawn pipes cleanly beyond right edge
	state.nextSpawnX -= scrollSpeed * dt;
	const spawnHorizon = state.viewWidth + PIPE_WIDTH * 0.9;
	while (state.nextSpawnX <= spawnHorizon) {
		spawnNextPipeAt(state, state.nextSpawnX);
		state.nextSpawnX += currentPipeSpacing(state.score);
	}

	// Update pipes & scoring
	for (const pipe of state.pipes) {
		pipe.x -= scrollSpeed * dt;
		if (pipe.kind === "moving") {
			pipe.movePhase += pipe.moveSpeed * dt;
			pipe.gapY = pipe.baseGapY + Math.sin(pipe.movePhase) * pipe.moveAmplitude;
		}

		if (!pipe.scored && pipe.x + PIPE_WIDTH * 0.15 < state.birdX) {
			pipe.scored = true;
			state.pipesCleared += 1;
			awardPoint(state, 1, audio, "pipe", state.birdX + 12, state.birdY - 22);
			spawnScoreParticles(state, state.birdX + 8, state.birdY - 12, false);

			const centerOffset = Math.abs(state.birdY - pipe.gapY);
			if (centerOffset < 26) {
				state.cleanStreak += 1;
			} else {
				state.cleanStreak = 0;
			}

			const topClearance = state.birdY - BIRD_RADIUS_Y - (pipe.gapY - pipe.gapSize * 0.5);
			const botClearance = pipe.gapY + pipe.gapSize * 0.5 - (state.birdY + BIRD_RADIUS_Y);
			const minClearance = Math.min(topClearance, botClearance);
			if (minClearance < 14 && minClearance >= 0) {
				addFloatingLabel(state, "CLOSE!", state.birdX + 18, state.birdY - 28, "#fde68a", 0.88);
			}
		}
	}

	// Update collectibles (Sun-Coins)
	for (const coin of state.collectibles) {
		coin.x -= scrollSpeed * dt;
		coin.bobPhase += dt * 3.4;
		coin.y = coin.baseY + Math.sin(coin.bobPhase) * 6.5;

		if (!coin.collected) {
			const dx = coin.x - state.birdX;
			const dy = coin.y - state.birdY;
			if (dx * dx + dy * dy <= COIN_PICKUP_RADIUS * COIN_PICKUP_RADIUS) {
				coin.collected = true;
				coin.collectAnim = 1;
				state.coinsCollected += 1;
				state.coinStreak += 1;
				awardPoint(state, 1, audio, "coin", coin.x, coin.y - 10);
				spawnScoreParticles(state, coin.x, coin.y, true);
				addFloatingLabel(
					state,
					state.coinStreak >= 3 ? `+1 ×${state.coinStreak}` : "+1",
					coin.x,
					coin.y - 16,
					"#fde047",
					1.05,
				);
			} else if (coin.x < state.birdX - 64) {
				state.coinStreak = 0;
			}
		} else if (coin.collectAnim > 0) {
			coin.collectAnim = Math.max(0, coin.collectAnim - dt * 4.5);
		}
	}

	state.pipes = state.pipes.filter((p) => p.x > -PIPE_WIDTH * 1.6);
	state.collectibles = state.collectibles.filter(
		(c) => c.x > -60 && (!c.collected || c.collectAnim > 0),
	);
	state.windCurrents = state.windCurrents.filter((w) => w.x + w.width > -40);

	stepParticlesAndLabels(state, dt);

	// Soft ceiling clamp
	if (state.birdY - BIRD_RADIUS_Y < 6) {
		state.birdY = 6 + BIRD_RADIUS_Y;
		if (state.birdVelocity < 0) state.birdVelocity = 40;
	}

	// Ground collision
	if (state.birdY + BIRD_RADIUS_Y >= PLAY_HEIGHT) {
		state.birdY = PLAY_HEIGHT - BIRD_RADIUS_Y;
		triggerGameOver(state, audio, true);
		return;
	}

	// Pipe collision
	if (state.pipes.some((pipe) => birdHitsPipe(pipe, state.birdX, state.birdY))) {
		triggerGameOver(state, audio, false);
	}
}

function stepGameOver(state: RuntimeState, dt: number): void {
	if (state.hitstopTimer > 0) {
		state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
		state.shakeTime = Math.max(0, state.shakeTime - dt);
		return;
	}

	state.floatTime += dt;
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.1);
	state.shakeTime = Math.max(0, state.shakeTime - dt);
	state.gameOverCooldown = Math.max(0, state.gameOverCooldown - dt);
	state.birdSquashX = lerp(state.birdSquashX, 1, Math.min(1, dt * 8));
	state.birdSquashY = lerp(state.birdSquashY, 1, Math.min(1, dt * 8));

	const wasAboveGround = state.birdY + BIRD_RADIUS_Y < PLAY_HEIGHT;
	if (wasAboveGround) {
		state.birdVelocity = Math.min(TERMINAL_VELOCITY, state.birdVelocity + GRAVITY * dt);
		state.birdY = Math.min(PLAY_HEIGHT - BIRD_RADIUS_Y, state.birdY + state.birdVelocity * dt);
		if (state.birdY + BIRD_RADIUS_Y >= PLAY_HEIGHT) {
			spawnGroundDust(state);
			state.birdSquashX = 1.24;
			state.birdSquashY = 0.78;
		}
	}

	state.birdRotation = lerp(state.birdRotation, 1.42, 0.14);
	stepParticlesAndLabels(state, dt);
}

export function stepGame(state: RuntimeState, dt: number, audio: FlappyAudio): void {
	if (state.paused) return;

	if (state.phase === "ready") {
		stepReady(state, dt);
		return;
	}

	if (state.phase === "running") {
		stepRunning(state, dt, audio);
		return;
	}

	stepGameOver(state, dt);
}
