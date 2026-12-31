import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { FaArrowRotateRight, FaPause, FaPlay } from "react-icons/fa6";
import { loadPhaserModule } from "../gameLoader";
import {
	bindPhaserResize,
	getCanvasDpr,
	measureHostMetrics,
	type PhaserResizeHandle,
} from "../phaserResize";

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserGraphics = import("phaser").GameObjects.Graphics;
type PhaserImage = import("phaser").GameObjects.Image;
type PhaserText = import("phaser").GameObjects.Text;

type Phase = "ready" | "running" | "gameOver";

type PipeState = {
	x: number;
	gapY: number;
	gapSize: number;
	scored: boolean;
};

type RuntimeState = {
	phase: Phase;
	paused: boolean;
	score: number;
	best: number;
	isNewBest: boolean;
	viewportPaddingX: number;
	birdY: number;
	birdVelocity: number;
	birdRotation: number;
	floatTime: number;
	wingTime: number;
	scrollDistance: number;
	groundOffset: number;
	spawnTimer: number;
	lastGapY: number;
	flashAlpha: number;
	gameOverCooldown: number;
	pipes: PipeState[];
};

type UiState = {
	phase: Phase;
	paused: boolean;
	score: number;
	best: number;
	isNewBest: boolean;
};

type FlappyBirdControls = {
	primaryAction: () => void;
	restart: () => void;
	togglePause: () => void;
};

type Bridge = {
	controlsRef: MutableRefObject<FlappyBirdControls | null>;
	onReady: () => void;
	onUiState: (state: UiState) => void;
};

type Layout = {
	x: number;
	y: number;
	width: number;
	height: number;
	scale: number;
	viewWidth: number;
	gameplayOffsetX: number;
};

const FONT_STACK =
	'"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, sans-serif';
const STORAGE_KEY = "flappy-bird-phaser-best";
const WORLD_WIDTH = 420;
const WORLD_HEIGHT = 720;
const GROUND_HEIGHT = 124;
const PLAY_HEIGHT = WORLD_HEIGHT - GROUND_HEIGHT;
const BIRD_X = 136;
const BIRD_RADIUS_X = 18;
const BIRD_RADIUS_Y = 16;
const READY_BIRD_Y = 294;
const PIPE_WIDTH = 84;
const PIPE_CAP_HEIGHT = 24;
const PIPE_SPAWN_OFFSET = 56;
const PIPE_GAP_START = 196;
const PIPE_GAP_MIN = 164;
const PIPE_INTERVAL_START = 1.48;
const PIPE_INTERVAL_MIN = 1.3;
const PIPE_SPEED_START = 188;
const PIPE_SPEED_MAX = 228;
const PIPE_MARGIN_TOP = 92;
const PIPE_MARGIN_BOTTOM = 84;
const GRAVITY = 1_580;
const FLAP_VELOCITY = -420;
const TERMINAL_VELOCITY = 760;
const FIXED_STEP = 1 / 120;
const MAX_CATCHUP = 0.18;
const MAX_DELTA_SECONDS = 0.05;
const GROUND_PATTERN = 52;
const CLOUDS = [
	{ x: 72, y: 84, scale: 1, speed: 0.08 },
	{ x: 248, y: 144, scale: 1.2, speed: 0.12 },
	{ x: 372, y: 102, scale: 0.78, speed: 0.18 },
	{ x: 520, y: 188, scale: 0.96, speed: 0.1 },
] as const;

const EMPTY_UI_STATE: UiState = {
	phase: "ready",
	paused: false,
	score: 0,
	best: 0,
	isNewBest: false,
};

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function lerp(from: number, to: number, alpha: number): number {
	return from + (to - from) * alpha;
}

function wrapOffset(value: number, span: number): number {
	const result = value % span;
	return result < 0 ? result + span : result;
}

function shouldIgnoreKeyEvent(event: KeyboardEvent): boolean {
	const target = event.target;
	if (!(target instanceof HTMLElement)) return false;
	if (
		target.isContentEditable ||
		target.closest("input, textarea, select")
	) {
		return true;
	}
	if (
		(event.code === "Space" || event.code === "Enter") &&
		target.closest("button, a")
	) {
		return true;
	}
	return false;
}

const GAME_OVER_RETRY_COOLDOWN = 0.35;

function resolveLayout(scene: PhaserScene): Layout {
	const width = scene.scale.width;
	const height = scene.scale.height;
	const scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
	const worldWidth = width;
	const worldHeight = WORLD_HEIGHT * scale;
	const viewWidth = width / scale;
	const gameplayOffsetX = (viewWidth - WORLD_WIDTH) / 2;

	return {
		x: 0,
		y: Math.floor((height - worldHeight) / 2),
		width: worldWidth,
		height: worldHeight,
		scale,
		viewWidth,
		gameplayOffsetX,
	};
}

function loadBestScore(): number {
	if (typeof window === "undefined") return 0;

	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
	} catch {
		return 0;
	}
}

function saveBestScore(best: number): void {
	if (typeof window === "undefined") return;

	try {
		window.localStorage.setItem(STORAGE_KEY, String(Math.max(0, Math.floor(best))));
	} catch {
	}
}

function createRuntimeState(best: number): RuntimeState {
	return {
		phase: "ready",
		paused: false,
		score: 0,
		best,
		isNewBest: false,
		viewportPaddingX: 0,
		birdY: READY_BIRD_Y,
		birdVelocity: 0,
		birdRotation: -0.14,
		floatTime: 0,
		wingTime: 0,
		scrollDistance: 0,
		groundOffset: 0,
		spawnTimer: 0.92,
		lastGapY: PLAY_HEIGHT * 0.48,
		flashAlpha: 0,
		gameOverCooldown: 0,
		pipes: [],
	};
}

function currentPipeSpeed(score: number): number {
	return Math.min(PIPE_SPEED_MAX, PIPE_SPEED_START + score * 3.2);
}

function currentPipeGap(score: number): number {
	return Math.max(PIPE_GAP_MIN, PIPE_GAP_START - score * 1.6);
}

function currentPipeInterval(score: number): number {
	return Math.max(PIPE_INTERVAL_MIN, PIPE_INTERVAL_START - score * 0.012);
}

function spawnPipe(state: RuntimeState): void {
	const gapSize = currentPipeGap(state.score);
	const minGapY = PIPE_MARGIN_TOP + gapSize / 2;
	const maxGapY = PLAY_HEIGHT - PIPE_MARGIN_BOTTOM - gapSize / 2;
	const range = maxGapY - minGapY;
	const randomCenter = minGapY + Math.random() * range;
	const abruptChance = 0.38;
	const blend = Math.random() < abruptChance ? 1 : 0.68;
	const rawGapY = lerp(state.lastGapY, randomCenter, blend);
	const snappedGapY = Math.round(rawGapY / 6) * 6;
	const gapY = clamp(snappedGapY, minGapY, maxGapY);

	state.lastGapY = gapY;
	state.pipes.push({
		x:
			WORLD_WIDTH +
			state.viewportPaddingX +
			PIPE_WIDTH / 2 +
			PIPE_SPAWN_OFFSET,
		gapY,
		gapSize,
		scored: false,
	});
}

function birdHitsPipe(pipe: PipeState, birdY: number): boolean {
	const horizontalDistance = Math.abs(pipe.x - BIRD_X);
	if (horizontalDistance > PIPE_WIDTH / 2 + BIRD_RADIUS_X) return false;

	const gapTop = pipe.gapY - pipe.gapSize / 2;
	const gapBottom = pipe.gapY + pipe.gapSize / 2;
	return birdY - BIRD_RADIUS_Y < gapTop || birdY + BIRD_RADIUS_Y > gapBottom;
}

function birdHitsWorld(state: RuntimeState): boolean {
	return (
		state.birdY - BIRD_RADIUS_Y <= 0 ||
		state.birdY + BIRD_RADIUS_Y >= PLAY_HEIGHT
	);
}

function syncUi(bridge: Bridge, state: RuntimeState): void {
	bridge.onUiState({
		phase: state.phase,
		paused: state.paused,
		score: state.score,
		best: state.best,
		isNewBest: state.isNewBest,
	});
}

function syncViewportPadding(state: RuntimeState, layout: Layout): void {
	state.viewportPaddingX = Math.max(0, layout.gameplayOffsetX);
}

function beginRun(state: RuntimeState): void {
	if (state.phase !== "ready") return;
	state.phase = "running";
	state.paused = false;
}

function flapBird(state: RuntimeState): void {
	state.birdVelocity = FLAP_VELOCITY;
	state.birdRotation = -0.48;
	state.wingTime += 0.06;
}

function updateBestScore(state: RuntimeState): void {
	if (state.score <= state.best) return;
	state.best = state.score;
	state.isNewBest = true;
	saveBestScore(state.best);
}

function triggerGameOver(state: RuntimeState): void {
	if (state.phase === "gameOver") return;
	state.phase = "gameOver";
	state.paused = false;
	state.flashAlpha = 0.72;
	state.gameOverCooldown = GAME_OVER_RETRY_COOLDOWN;
	state.birdVelocity = Math.max(state.birdVelocity, 120);
	state.birdRotation = 1.18;
	updateBestScore(state);
}

function restartRound(state: RuntimeState, startImmediately: boolean): RuntimeState {
	const nextState = createRuntimeState(state.best);

	if (startImmediately) {
		beginRun(nextState);
		flapBird(nextState);
	}

	return nextState;
}

function stepReady(state: RuntimeState, dt: number): void {
	state.floatTime += dt;
	state.wingTime += dt * 0.9;
	state.scrollDistance += 30 * dt;
	state.groundOffset = wrapOffset(state.groundOffset + 68 * dt, GROUND_PATTERN);
	state.birdY = READY_BIRD_Y + Math.sin(state.floatTime * 3.4) * 11;
	state.birdRotation = Math.sin(state.floatTime * 2.6) * 0.05 - 0.1;
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.2);
}

function stepRunning(state: RuntimeState, dt: number): void {
	const pipeSpeed = currentPipeSpeed(state.score);

	state.floatTime += dt;
	state.wingTime += dt * 4.35;
	state.scrollDistance += pipeSpeed * dt;
	state.groundOffset = wrapOffset(
		state.groundOffset + pipeSpeed * dt,
		GROUND_PATTERN,
	);
	state.spawnTimer -= dt;
	state.birdVelocity = Math.min(
		TERMINAL_VELOCITY,
		state.birdVelocity + GRAVITY * dt,
	);
	state.birdY += state.birdVelocity * dt;
	state.birdRotation = lerp(
		state.birdRotation,
		clamp(state.birdVelocity / 600, -0.52, 1.28),
		0.18,
	);
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.6);

	while (state.spawnTimer <= 0) {
		spawnPipe(state);
		state.spawnTimer += currentPipeInterval(state.score);
	}

	for (const pipe of state.pipes) {
		pipe.x -= pipeSpeed * dt;
		if (!pipe.scored && pipe.x + PIPE_WIDTH / 2 < BIRD_X) {
			pipe.scored = true;
			state.score += 1;
			updateBestScore(state);
		}
	}

	state.pipes = state.pipes.filter(
		(pipe) =>
			pipe.x + PIPE_WIDTH / 2 >
			-state.viewportPaddingX - PIPE_SPAWN_OFFSET,
	);

	if (birdHitsWorld(state) || state.pipes.some((pipe) => birdHitsPipe(pipe, state.birdY))) {
		triggerGameOver(state);
	}
}

function stepGameOver(state: RuntimeState, dt: number): void {
	const pipeSpeed = currentPipeSpeed(state.score) * 0.45;

	state.floatTime += dt;
	state.wingTime += dt * 1.15;
	state.scrollDistance += pipeSpeed * dt;
	state.groundOffset = wrapOffset(
		state.groundOffset + pipeSpeed * dt,
		GROUND_PATTERN,
	);
	state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.75);
	state.gameOverCooldown = Math.max(0, state.gameOverCooldown - dt);

	for (const pipe of state.pipes) {
		pipe.x -= pipeSpeed * dt;
	}
	state.pipes = state.pipes.filter(
		(pipe) =>
			pipe.x + PIPE_WIDTH / 2 >
			-state.viewportPaddingX - PIPE_SPAWN_OFFSET,
	);

	if (state.birdY + BIRD_RADIUS_Y < PLAY_HEIGHT) {
		state.birdVelocity = Math.min(
			TERMINAL_VELOCITY,
			state.birdVelocity + GRAVITY * dt,
		);
		state.birdY = Math.min(
			PLAY_HEIGHT - BIRD_RADIUS_Y,
			state.birdY + state.birdVelocity * dt,
		);
	}

	state.birdRotation = lerp(state.birdRotation, 1.38, 0.16);
}

function stepGame(state: RuntimeState, dt: number): void {
	if (state.paused) return;

	if (state.phase === "ready") {
		stepReady(state, dt);
		return;
	}

	if (state.phase === "running") {
		stepRunning(state, dt);
		return;
	}

	stepGameOver(state, dt);
}

const SKY_TEXTURE_KEY = "flappy-twilight-sky";
const SUN_TEXTURE_KEY = "flappy-dusk-sun";

function ensureAtmosphereTextures(scene: PhaserScene): void {
	if (!scene.textures.exists(SKY_TEXTURE_KEY)) {
		const skyTex = scene.textures.createCanvas(SKY_TEXTURE_KEY, 2, 256);
		if (skyTex) {
			const ctx = skyTex.getContext();
			const grad = ctx.createLinearGradient(0, 0, 0, 256);
			grad.addColorStop(0, "#172338");
			grad.addColorStop(0.32, "#243d61");
			grad.addColorStop(0.62, "#3f6a91");
			grad.addColorStop(0.84, "#7ea3b8");
			grad.addColorStop(1, "#d8ac82");
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, 2, 256);
			skyTex.refresh();
		}
	}

	if (!scene.textures.exists(SUN_TEXTURE_KEY)) {
		const sunTex = scene.textures.createCanvas(SUN_TEXTURE_KEY, 160, 160);
		if (sunTex) {
			const ctx = sunTex.getContext();
			const glow = ctx.createRadialGradient(80, 80, 24, 80, 80, 76);
			glow.addColorStop(0, "rgba(254, 240, 179, 0.42)");
			glow.addColorStop(0.45, "rgba(253, 230, 138, 0.14)");
			glow.addColorStop(1, "rgba(253, 230, 138, 0)");
			ctx.fillStyle = glow;
			ctx.fillRect(0, 0, 160, 160);

			ctx.beginPath();
			ctx.arc(80, 80, 30, 0, Math.PI * 2);
			ctx.fillStyle = "#fef0b3";
			ctx.fill();
			sunTex.refresh();
		}
	}
}

function drawCloud(
	graphics: PhaserGraphics,
	x: number,
	y: number,
	scale: number,
): void {
	graphics.fillStyle(0xdbe3ec, 1);
	graphics.fillEllipse(x, y + 4 * scale, 72 * scale, 26 * scale);
	graphics.fillEllipse(x - 24 * scale, y + 5 * scale, 40 * scale, 20 * scale);
	graphics.fillEllipse(x + 22 * scale, y + 6 * scale, 44 * scale, 20 * scale);

	graphics.fillStyle(0xf1ece3, 1);
	graphics.fillEllipse(x, y, 70 * scale, 28 * scale);
	graphics.fillEllipse(x - 24 * scale, y + 2 * scale, 38 * scale, 22 * scale);
	graphics.fillEllipse(x + 22 * scale, y + 3 * scale, 42 * scale, 22 * scale);
}

function drawHillBand(
	graphics: PhaserGraphics,
	config: {
		width: number;
		baseline: number;
		radius: number;
		speed: number;
		offset: number;
		color: number;
	},
): void {
	const spacing = config.radius * 1.5;
	const loopWidth = config.width + spacing * 4;
	const travel = (config.offset * config.speed) % spacing;
	const count = Math.ceil((config.width + spacing * 6) / spacing);

	graphics.fillStyle(config.color, 1);
	for (let index = -3; index < count; index += 1) {
		const x = ((index * spacing - travel) % loopWidth) - spacing;
		graphics.fillCircle(x, config.baseline, config.radius);
	}
	graphics.fillRect(
		-spacing * 2,
		config.baseline,
		config.width + spacing * 4,
		WORLD_HEIGHT - config.baseline,
	);
}

function drawPipe(
	graphics: PhaserGraphics,
	pipe: PipeState,
	offsetX: number,
	extraTopHeight: number,
): void {
	const capInset = 7;
	const bodyInset = 8;
	const left = offsetX + pipe.x - PIPE_WIDTH / 2;
	const bodyLeft = left + bodyInset;
	const bodyWidth = PIPE_WIDTH - bodyInset * 2;
	const capLeft = left - capInset;
	const capWidth = PIPE_WIDTH + capInset * 2;
	const gapTop = pipe.gapY - pipe.gapSize / 2;
	const gapBottom = pipe.gapY + pipe.gapSize / 2;
	const topOriginY = -extraTopHeight;
	const topBodyHeight = Math.max(0, gapTop - PIPE_CAP_HEIGHT - topOriginY);
	const bottomBodyHeight = Math.max(0, PLAY_HEIGHT - gapBottom - PIPE_CAP_HEIGHT);

	graphics.fillStyle(0x217a46, 1);
	if (topBodyHeight > 0) {
		graphics.fillRect(bodyLeft, topOriginY, bodyWidth, topBodyHeight);
	}
	graphics.fillRoundedRect(capLeft, gapTop - PIPE_CAP_HEIGHT, capWidth, PIPE_CAP_HEIGHT, 10);
	if (bottomBodyHeight > 0) {
		graphics.fillRect(bodyLeft, gapBottom + PIPE_CAP_HEIGHT, bodyWidth, bottomBodyHeight);
	}
	graphics.fillRoundedRect(capLeft, gapBottom, capWidth, PIPE_CAP_HEIGHT, 10);

	graphics.fillStyle(0x36b569, 1);
	if (topBodyHeight > 0) {
		graphics.fillRect(bodyLeft + 8, topOriginY, 11, topBodyHeight);
	}
	graphics.fillRoundedRect(capLeft + 10, gapTop - PIPE_CAP_HEIGHT + 4, 11, PIPE_CAP_HEIGHT - 8, 5);
	if (bottomBodyHeight > 0) {
		graphics.fillRect(bodyLeft + 8, gapBottom + PIPE_CAP_HEIGHT, 11, bottomBodyHeight);
	}
	graphics.fillRoundedRect(capLeft + 10, gapBottom + 4, 11, PIPE_CAP_HEIGHT - 8, 5);

	graphics.lineStyle(3.5, 0x103b22, 1);
	if (topBodyHeight > 0) {
		graphics.strokeRect(bodyLeft, topOriginY, bodyWidth, topBodyHeight);
	}
	graphics.strokeRoundedRect(capLeft, gapTop - PIPE_CAP_HEIGHT, capWidth, PIPE_CAP_HEIGHT, 10);
	if (bottomBodyHeight > 0) {
		graphics.strokeRect(bodyLeft, gapBottom + PIPE_CAP_HEIGHT, bodyWidth, bottomBodyHeight);
	}
	graphics.strokeRoundedRect(capLeft, gapBottom, capWidth, PIPE_CAP_HEIGHT, 10);
}

function drawGround(
	graphics: PhaserGraphics,
	groundOffset: number,
	viewWidth: number,
	extraBottomHeight = 0,
): void {
	graphics.fillStyle(0x528f44, 1);
	graphics.fillRect(0, PLAY_HEIGHT - 8, viewWidth, 12);
	graphics.fillStyle(0xb9914c, 1);
	graphics.fillRect(0, PLAY_HEIGHT, viewWidth, GROUND_HEIGHT + extraBottomHeight);
	graphics.fillStyle(0x9e7738, 1);

	for (
		let x = -GROUND_PATTERN - groundOffset;
		x < viewWidth + GROUND_PATTERN;
		x += GROUND_PATTERN
	) {
		graphics.fillRoundedRect(x, PLAY_HEIGHT + 18, GROUND_PATTERN - 8, 20, 6);
		graphics.fillRoundedRect(x + 12, PLAY_HEIGHT + 52, GROUND_PATTERN - 10, 16, 6);
	}

	graphics.lineStyle(3.5, 0x3b2c12, 0.85);
	graphics.beginPath();
	graphics.moveTo(0, PLAY_HEIGHT);
	graphics.lineTo(viewWidth, PLAY_HEIGHT);
	graphics.strokePath();
}

function drawBird(graphics: PhaserGraphics, phase: Phase, wingTime: number): void {
	const flap = phase === "gameOver" ? 0.1 : 0.5 + Math.sin(wingTime * 10.5) * 0.5;
	const wingLift = lerp(-3, 9, flap);

	graphics.clear();

	// Outer body + subtle outline
	graphics.fillStyle(0x1f1912, 1);
	graphics.fillEllipse(0, 0, 41, 31);

	graphics.fillStyle(0xf59e0b, 1);
	graphics.fillEllipse(0, 0, 36, 26);

	// Warm belly / upper highlight
	graphics.fillStyle(0xfde047, 1);
	graphics.fillEllipse(-4, -3, 24, 17);

	// Beak pointing forward (+x)
	graphics.fillStyle(0xf97316, 1);
	graphics.fillTriangle(12, -4, 12, 5, 27, 0);
	graphics.lineStyle(2, 0x7c2d12, 0.9);
	graphics.strokeTriangle(12, -4, 12, 5, 27, 0);

	// Wing
	graphics.fillStyle(0xb45309, 1);
	graphics.fillEllipse(-7, wingLift, 20, 12);

	// Eye
	graphics.fillStyle(0xffffff, 1);
	graphics.fillCircle(6, -5, 5.8);
	graphics.fillStyle(0x14171a, 1);
	graphics.fillCircle(8, -5, 2.6);
}

function drawWorld(
	skyImage: PhaserImage,
	sunImage: PhaserImage,
	worldGraphics: PhaserGraphics,
	birdGraphics: PhaserGraphics,
	scene: PhaserScene,
	layout: Layout,
	state: RuntimeState,
): void {
	const extraTopHeight = Math.max(0, layout.y / layout.scale + 2);
	const extraBottomHeight = Math.max(
		0,
		(scene.scale.height - (layout.y + layout.height)) / layout.scale + 2,
	);
	const skyBottomPx = layout.y + PLAY_HEIGHT * layout.scale;

	skyImage
		.setPosition(0, 0)
		.setDisplaySize(scene.scale.width, Math.max(1, skyBottomPx + 2));

	sunImage
		.setPosition(
			layout.x + (layout.viewWidth - 76) * layout.scale,
			layout.y + 86 * layout.scale,
		)
		.setScale(layout.scale);

	worldGraphics.clear();
	worldGraphics.setPosition(layout.x, layout.y);
	worldGraphics.setScale(layout.scale);

	for (const cloud of CLOUDS) {
		const span = layout.viewWidth + 170;
		const x =
			((cloud.x - state.scrollDistance * cloud.speed) % span + span) % span - 70;
		drawCloud(worldGraphics, x, cloud.y, cloud.scale);
	}

	drawHillBand(worldGraphics, {
		width: layout.viewWidth,
		baseline: PLAY_HEIGHT - 138,
		radius: 72,
		speed: 0.18,
		offset: state.scrollDistance,
		color: 0x3b6357,
	});
	drawHillBand(worldGraphics, {
		width: layout.viewWidth,
		baseline: PLAY_HEIGHT - 96,
		radius: 86,
		speed: 0.32,
		offset: state.scrollDistance,
		color: 0x2a4e42,
	});

	for (const pipe of state.pipes) {
		drawPipe(worldGraphics, pipe, layout.gameplayOffsetX, extraTopHeight);
	}

	drawGround(worldGraphics, state.groundOffset, layout.viewWidth, extraBottomHeight);

	if (state.flashAlpha > 0) {
		worldGraphics.fillStyle(0xffffff, state.flashAlpha * 0.26);
		worldGraphics.fillRect(0, -extraTopHeight, layout.viewWidth, WORLD_HEIGHT + extraTopHeight + extraBottomHeight);
	}

	birdGraphics.setPosition(
		layout.x + (layout.gameplayOffsetX + BIRD_X) * layout.scale,
		layout.y + state.birdY * layout.scale,
	);
	birdGraphics.setScale(layout.scale);
	birdGraphics.setRotation(state.birdRotation);
	drawBird(birdGraphics, state.phase, state.wingTime);
}

function mountFlappyBird(
	host: HTMLDivElement,
	PhaserLib: PhaserModule,
	bridge: Bridge,
): () => void {
	let game: PhaserGame | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let activeScene: PhaserScene | null = null;
	let skyImage: PhaserImage | null = null;
	let sunImage: PhaserImage | null = null;
	let worldGraphics: PhaserGraphics | null = null;
	let birdGraphics: PhaserGraphics | null = null;
	let scoreText: PhaserText | null = null;
	let state = createRuntimeState(loadBestScore());
	let accumulator = 0;

	const sync = () => {
		syncUi(bridge, state);
	};

	const handlePrimaryAction = () => {
		if (state.paused) return;

		if (state.phase === "ready") {
			beginRun(state);
			flapBird(state);
			sync();
			return;
		}

		if (state.phase === "running") {
			flapBird(state);
			return;
		}

		if (state.gameOverCooldown > 0) return;
		state = restartRound(state, true);
		sync();
	};

	const handleRestart = () => {
		state = restartRound(state, false);
		accumulator = 0;
		sync();
	};

	const handleTogglePause = () => {
		if (state.phase !== "running") return;
		state.paused = !state.paused;
		sync();
	};

	const renderScene = (scene: PhaserScene) => {
		if (!skyImage || !sunImage || !worldGraphics || !birdGraphics || !scoreText) {
			return;
		}

		const dpr = getCanvasDpr();
		const layout = resolveLayout(scene);
		syncViewportPadding(state, layout);
		drawWorld(skyImage, sunImage, worldGraphics, birdGraphics, scene, layout, state);

		const showLiveScore = state.phase === "running" && !state.paused;
		scoreText.setVisible(showLiveScore);
		if (showLiveScore) {
			scoreText
				.setText(String(state.score))
				.setPosition(scene.scale.width / 2, Math.max(18 * dpr, layout.y + 18 * layout.scale))
				.setFontSize(Math.max(30 * dpr, Math.floor(layout.scale * 42)))
				.setStroke("#14171a", Math.max(4, Math.round(6 * dpr)));
		}
	};

	class FlappyBirdScene extends PhaserLib.Scene {
		constructor() {
			super("flappy-bird-phaser");
		}

		create() {
			const canvas = this.game.canvas;
			canvas.style.display = "block";
			canvas.style.width = "100%";
			canvas.style.height = "100%";
			canvas.style.touchAction = "none";
			canvas.style.userSelect = "none";

			ensureAtmosphereTextures(this);
			skyImage = this.add.image(0, 0, SKY_TEXTURE_KEY).setOrigin(0, 0).setDepth(0);
			sunImage = this.add.image(0, 0, SUN_TEXTURE_KEY).setOrigin(0.5, 0.5).setDepth(1);
			worldGraphics = this.add.graphics().setDepth(2);
			birdGraphics = this.add.graphics().setDepth(3);

			scoreText = this.add.text(0, 0, "0", {
				fontFamily: FONT_STACK,
				fontStyle: "700",
				color: "#ede7da",
				align: "center",
			});
			scoreText.setOrigin(0.5, 0).setDepth(5).setStroke("#14171a", 6).setVisible(false);

			this.input.on("pointerdown", () => {
				handlePrimaryAction();
			});

			this.scale.on("resize", () => {
				renderScene(this);
			});

			renderScene(this);
			resizeHandle?.sync(true);
			sync();
			bridge.onReady();
		}

		update(_time: number, deltaMs: number) {
			accumulator = Math.min(
				MAX_CATCHUP,
				accumulator + Math.min(MAX_DELTA_SECONDS, deltaMs / 1_000),
			);

			let changed = false;
			while (accumulator >= FIXED_STEP) {
				const scoreBefore = state.score;
				const phaseBefore = state.phase;
				stepGame(state, FIXED_STEP);
				accumulator -= FIXED_STEP;

				if (state.score !== scoreBefore || state.phase !== phaseBefore) {
					changed = true;
				}
			}

			if (changed) {
				sync();
			}

			renderScene(this);
		}
	}

	const handleKeyDown = (event: KeyboardEvent) => {
		if (shouldIgnoreKeyEvent(event)) return;

		if (
			event.code === "Space" ||
			event.code === "ArrowUp" ||
			event.code === "KeyW"
		) {
			event.preventDefault();
			handlePrimaryAction();
			return;
		}

		if (event.code === "KeyP" && !event.repeat) {
			event.preventDefault();
			handleTogglePause();
			return;
		}

		if ((event.code === "KeyR" || event.code === "Enter") && !event.repeat) {
			event.preventDefault();
			if (state.phase === "gameOver" && event.code === "Enter") {
				handlePrimaryAction();
			} else {
				handleRestart();
			}
		}
	};

	const handleVisibilityChange = () => {
		if (document.hidden && state.phase === "running" && !state.paused) {
			state.paused = true;
			sync();
		}
	};

	host.innerHTML = "";
	bridge.controlsRef.current = {
		primaryAction: handlePrimaryAction,
		restart: handleRestart,
		togglePause: handleTogglePause,
	};

	window.addEventListener("keydown", handleKeyDown, { passive: false });
	document.addEventListener("visibilitychange", handleVisibilityChange);

	const initialSize = measureHostMetrics(host);
	const flappyScene = new FlappyBirdScene();
	activeScene = flappyScene;

	game = new PhaserLib.Game({
		type: PhaserLib.CANVAS,
		parent: host,
		width: initialSize.pixelWidth,
		height: initialSize.pixelHeight,
		scene: flappyScene as PhaserScene,
		banner: false,
		disableContextMenu: true,
		audio: { noAudio: true },
		backgroundColor: "#14171a",
		transparent: false,
		antialias: true,
		pixelArt: false,
	});

	resizeHandle = bindPhaserResize(host, game, PhaserLib, {
		onResize: () => {
			if (activeScene) renderScene(activeScene);
		},
	});

	return () => {
		resizeHandle?.destroy();
		resizeHandle = null;
		activeScene = null;
		window.removeEventListener("keydown", handleKeyDown);
		document.removeEventListener("visibilitychange", handleVisibilityChange);
		bridge.controlsRef.current = null;
		skyImage = null;
		sunImage = null;
		worldGraphics = null;
		birdGraphics = null;
		scoreText = null;
		game?.destroy(true);
		game = null;
		host.innerHTML = "";
	};
}

export default function FlappyBird(): React.JSX.Element {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const hostRef = useRef<HTMLDivElement | null>(null);
	const controlsRef = useRef<FlappyBirdControls | null>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
	const [uiState, setUiState] = useState<UiState>(EMPTY_UI_STATE);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;

		let cancelled = false;
		const controller = new AbortController();
		let cleanup: (() => void) | undefined;

		setStatus("loading");

		void (async () => {
			try {
				const PhaserLib = await loadPhaserModule({
					gameId: "flappyBird",
					signal: controller.signal,
				});

				if (cancelled || controller.signal.aborted || !hostRef.current) return;

				cleanup = mountFlappyBird(hostRef.current, PhaserLib, {
					controlsRef,
					onReady: () => {
						if (!cancelled) {
							setStatus("ready");
							stageRef.current?.focus({ preventScroll: true });
						}
					},
					onUiState: (nextState) => {
						if (!cancelled) setUiState(nextState);
					},
				});
			} catch (error) {
				if (cancelled || controller.signal.aborted) return;
				console.error("Unable to initialize Flappy Bird.", error);
				setStatus("error");
			}
		})();

		return () => {
			cancelled = true;
			controller.abort();
			cleanup?.();
		};
	}, []);

	const topBtnClass =
		"inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-3 text-xs font-medium text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:px-3.5";

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[640px]:px-5 @[640px]:py-2.5">
				<div className="flex items-center justify-between gap-3">
					<div className="flex items-center gap-4 text-xs tabular-nums @[640px]:gap-5">
						<span className="text-zinc-400">
							Score{" "}
							<strong className="font-mono font-semibold text-wheat">
								{uiState.score}
							</strong>
						</span>
						<span className="text-zinc-400">
							Best{" "}
							<strong className="font-mono font-semibold text-wheat">
								{uiState.best}
							</strong>
						</span>
					</div>

					<div className="flex items-center gap-1.5 @[640px]:gap-2">
						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.togglePause();
							}}
							disabled={status !== "ready" || uiState.phase !== "running"}
							className={
								uiState.paused
									? "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold text-white transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:px-3.5"
									: topBtnClass
							}
						>
							{uiState.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span>{uiState.paused ? "Resume" : "Pause"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.restart();
							}}
							disabled={status !== "ready"}
							className={topBtnClass}
						>
							<FaArrowRotateRight
								className="h-3 w-3 shrink-0"
								aria-hidden="true"
							/>
							<span>Restart</span>
						</button>
					</div>
				</div>
			</div>

			{/* Phaser Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-darkBg outline-none"
			>
				<div ref={hostRef} className="h-full w-full touch-none" />

				{status === "ready" && uiState.phase === "ready" && !uiState.paused ? (
					<div className="pointer-events-none absolute inset-x-0 top-[14%] flex justify-center px-4">
						<div className="rounded-xl border border-zinc-700/70 bg-lessDarkBg/85 px-4 py-2 text-center shadow-lg shadow-black/40 backdrop-blur-sm">
							<p className="text-xs font-medium text-wheat pointer-coarse:hidden">
								Press{" "}
								<kbd className="rounded border border-zinc-700 bg-darkBg px-1.5 py-0.5 font-mono text-[11px] text-wheat">
									Space
								</kbd>{" "}
								or click to fly
							</p>
							<p className="hidden text-xs font-medium text-wheat pointer-coarse:block">
								Tap anywhere to fly
							</p>
						</div>
					</div>
				) : null}

				{status === "ready" && uiState.paused ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/65 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[264px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Paused
							</h3>
							<p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
								Score {uiState.score} · Best {uiState.best}
							</p>
							<div className="mt-4 flex flex-col gap-2">
								<button
									type="button"
									onClick={() => controlsRef.current?.togglePause()}
									className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Resume</span>
								</button>
								<button
									type="button"
									onClick={() => controlsRef.current?.restart()}
									className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-700 bg-darkBg/80 px-4 text-sm font-medium text-wheat transition-colors hover:border-zinc-500 hover:bg-greyBg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaArrowRotateRight
										className="h-3.5 w-3.5"
										aria-hidden="true"
									/>
									<span>Restart</span>
								</button>
							</div>
						</div>
					</div>
				) : null}

				{status === "ready" && uiState.phase === "gameOver" ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/65 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[272px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Game Over
							</h3>
							{uiState.isNewBest && uiState.score > 0 ? (
								<p className="mt-1 text-xs font-medium text-[#c8c0ff]">
									New personal best
								</p>
							) : null}
							<div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-zinc-800/80 bg-darkBg/70 p-3">
								<div>
									<div className="text-[11px] text-zinc-400">Score</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.score}
									</div>
								</div>
								<div>
									<div className="text-[11px] text-zinc-400">Best</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.best}
									</div>
								</div>
							</div>
							<button
								type="button"
								onClick={() => controlsRef.current?.primaryAction()}
								className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
							>
								<FaArrowRotateRight
									className="h-3.5 w-3.5"
									aria-hidden="true"
								/>
								<span>Play Again</span>
							</button>
						</div>
					</div>
				) : null}

				{status === "loading" ? (
					<div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-darkBg/80 text-sm text-zinc-400">
						Loading Flappy Bird...
					</div>
				) : null}

				{status === "error" ? (
					<div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-darkBg/90 px-6 text-center text-sm text-rose-300">
						Unable to load Flappy Bird right now.
					</div>
				) : null}
			</div>

			{/* Quiet Desktop Shortcut Hint */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[640px]:flex">
				<span className="font-mono text-zinc-300">Space / W / ↑ / Click</span>
				<span>flap</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">P</span>
				<span>pause</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">R</span>
				<span>restart</span>
			</div>
		</div>
	);
}
