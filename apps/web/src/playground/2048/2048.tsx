import { useEffect, useRef, useState } from "react";
import {
	FaArrowRotateRight,
	FaGaugeHigh,
	FaRobot,
	FaRotateLeft,
} from "react-icons/fa6";
import { loadPhaserModule } from "../gameLoader";
import {
	bindPhaserResize,
	getCanvasDpr,
	measureHostMetrics,
	type PhaserResizeHandle,
} from "../phaserResize";
import {
	addRandomTile,
	applyMove,
	BOARD_SIZE,
	cloneGrid,
	type Dir,
	emptyGrid,
	type Grid,
	getEmptyCells,
	hasMovesAvailable,
	type MoveTransition,
	maxExp,
	maxTile,
	packGridToHi,
	packGridToLo,
	type SpawnTile,
	valueFromExp,
} from "./engine";
import type { SolveOptions } from "./solver";
import { createSolverClient } from "./solverClient";

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserGraphics = import("phaser").GameObjects.Graphics;
type PhaserText = import("phaser").GameObjects.Text;
type PhaserContainer = import("phaser").GameObjects.Container;

type SpeedMode = "Slow" | "Normal" | "Fast" | "Turbo";

type AnimationState = {
	startedAt: number;
	durationMs: number;
	moves: MoveTransition[];
	boardAfterSpawn: Grid;
	spawnTile: SpawnTile | null;
	mergeTargets: Array<{ row: number; col: number }>;
};

type UndoSnapshot = {
	grid: Grid;
	score: number;
	moves: number;
	highestMilestoneExp: number;
	won: boolean;
	over: boolean;
	bannerText: string;
	bannerUntil: number;
};

type RuntimeState = {
	grid: Grid;
	score: number;
	best: number;
	moves: number;
	highestMilestoneExp: number;
	won: boolean;
	over: boolean;
	autoplay: boolean;
	speed: SpeedMode;
	animation: AnimationState | null;
	undo: UndoSnapshot | null;
	mergePulse: number[][];
	bannerText: string;
	bannerUntil: number;
	nextAutoAt: number;
};

type UiState = {
	score: number;
	best: number;
	moves: number;
	maxTile: number;
	autoplay: boolean;
	speed: SpeedMode;
	status: "playing" | "won" | "over";
	canUndo: boolean;
	milestoneBanner: string | null;
};

type Game2048Controls = {
	newGame: () => void;
	undo: () => void;
	toggleAutoplay: () => void;
	cycleSpeed: () => void;
};

type Bridge = {
	controlsRef: React.MutableRefObject<Game2048Controls | null>;
	onReady: () => void;
	onUiState: (state: UiState) => void;
};

type TileView = {
	container: PhaserContainer;
	background: PhaserGraphics;
	label: PhaserText;
	cacheKey: string;
};

type PrefetchedMove = {
	boardKey: string;
	dir: Dir;
};

const MAX_RENDER_TILES = 20;
const STORAGE_KEY = "phaser-2048-best";
const FONT_STACK =
	'"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, sans-serif';
const EMPTY_UI_STATE: UiState = {
	score: 0,
	best: 0,
	moves: 0,
	maxTile: 0,
	autoplay: false,
	speed: "Normal",
	status: "playing",
	canUndo: false,
	milestoneBanner: null,
};

const SPEED_ORDER: readonly SpeedMode[] = ["Slow", "Normal", "Fast", "Turbo"];

const SPEED_SETTINGS: Record<
	SpeedMode,
	{
		animationMs: number;
		cadenceMs: number;
		baseBudgetMs: number;
		tightBudgetMs: number;
		maxStep: number;
	}
> = {
	Slow: {
		animationMs: 200,
		cadenceMs: 250,
		baseBudgetMs: 85,
		tightBudgetMs: 145,
		maxStep: 6,
	},
	Normal: {
		animationMs: 125,
		cadenceMs: 145,
		baseBudgetMs: 52,
		tightBudgetMs: 105,
		maxStep: 6,
	},
	Fast: {
		animationMs: 62,
		cadenceMs: 68,
		baseBudgetMs: 26,
		tightBudgetMs: 62,
		maxStep: 5,
	},
	Turbo: {
		animationMs: 0,
		cadenceMs: 0,
		baseBudgetMs: 8,
		tightBudgetMs: 22,
		maxStep: 5,
	},
};

const TILE_COLORS: Record<
	number,
	{ fill: number; stroke: number; text: string }
> = {
	2: { fill: 0x2b303b, stroke: 0x3f4656, text: "#ede7da" },
	4: { fill: 0x353b4a, stroke: 0x525b70, text: "#ede7da" },
	8: { fill: 0x7c3a1d, stroke: 0xc26133, text: "#fff7ed" },
	16: { fill: 0x9a4218, stroke: 0xe07133, text: "#fff7ed" },
	32: { fill: 0x9f2339, stroke: 0xe14962, text: "#fff1f2" },
	64: { fill: 0xb91c3c, stroke: 0xf43f5e, text: "#fff1f2" },
	128: { fill: 0x7c5a18, stroke: 0xd4a438, text: "#fefce8" },
	256: { fill: 0x8d6714, stroke: 0xeab308, text: "#fefce8" },
	512: { fill: 0x2c5e3b, stroke: 0x4ead69, text: "#f0fdf4" },
	1024: { fill: 0x1d5f5b, stroke: 0x2dd4bf, text: "#f0fdfa" },
	2048: { fill: 0x5842db, stroke: 0xa99bff, text: "#ffffff" },
	4096: { fill: 0x7e22ce, stroke: 0xd8b4fe, text: "#ffffff" },
	8192: { fill: 0x9d174d, stroke: 0xf9a8d4, text: "#ffffff" },
	16384: { fill: 0x0f766e, stroke: 0x5eead4, text: "#ffffff" },
	32768: { fill: 0xb45309, stroke: 0xfcd34d, text: "#ffffff" },
	65536: { fill: 0x1d4ed8, stroke: 0x93c5fd, text: "#ffffff" },
};

function boardKey(grid: Grid): string {
	const lo = packGridToLo(grid);
	const hi = packGridToHi(grid);
	// Include exact overflow suffix if a 65536+ tile ever appears
	if (maxExp(grid) >= 16) {
		return `${lo}:${hi}:${grid.map((row) => row.join(",")).join(";")}`;
	}
	return `${lo}:${hi}`;
}

function buildSolveOptions(grid: Grid, speed: SpeedMode): SolveOptions {
	const cfg = SPEED_SETTINGS[speed];
	const empties = getEmptyCells(grid).length;
	const topExp = maxExp(grid);
	const isTight = empties <= 4 || (empties <= 6 && topExp >= 11);
	const isCritical = empties <= 2 && topExp >= 10;

	let budgetMs = cfg.baseBudgetMs;
	if (isCritical) {
		budgetMs = cfg.tightBudgetMs;
	} else if (isTight) {
		budgetMs = Math.round((cfg.baseBudgetMs + cfg.tightBudgetMs) * 0.5);
	}

	return {
		budgetMs,
		maxStep: isCritical ? 6 : cfg.maxStep,
	};
}

function readBestScore(): number {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return 0;
		const parsed = Number.parseInt(raw, 10);
		return Number.isFinite(parsed) ? parsed : 0;
	} catch {
		return 0;
	}
}

function persistBestScore(best: number): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, String(best));
	} catch {}
}

function easeOutCubic(value: number): number {
	return 1 - (1 - value) ** 3;
}

function easeOutBack(value: number): number {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (value - 1) ** 3 + c1 * (value - 1) ** 2;
}

function mount2048(
	host: HTMLDivElement,
	PhaserLib: PhaserModule,
	bridge: Bridge,
) {
	let game: PhaserGame | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let graphics: PhaserGraphics | null = null;
	let tileViews: TileView[] = [];
	let sceneRef: PhaserScene | null = null;
	let canvasEl: HTMLCanvasElement | null = null;
	let activeSwipe: { id: number; x: number; y: number } | null = null;
	let destroyed = false;

	const solverClient = createSolverClient();
	let prefetchedMove: PrefetchedMove | null = null;
	let inFlightBoardKey: string | null = null;
	let lastBannerVisible = false;

	const state: RuntimeState = {
		grid: emptyGrid(),
		score: 0,
		best: 0,
		moves: 0,
		highestMilestoneExp: 10, // First milestone banner triggers at 2048 (exp 11)
		won: false,
		over: false,
		autoplay: false,
		speed: "Normal",
		animation: null,
		undo: null,
		mergePulse: Array.from({ length: BOARD_SIZE }, () =>
			Array.from({ length: BOARD_SIZE }, () => 0),
		),
		bannerText: "",
		bannerUntil: 0,
		nextAutoAt: 0,
	};

	const syncUi = () => {
		const displayGrid = state.animation?.boardAfterSpawn ?? state.grid;
		const bannerActive =
			!state.over &&
			state.bannerText.length > 0 &&
			state.bannerUntil > performance.now();
		lastBannerVisible = bannerActive;
		bridge.onUiState({
			score: state.score,
			best: state.best,
			moves: state.moves,
			maxTile: maxTile(displayGrid),
			autoplay: state.autoplay,
			speed: state.speed,
			status: state.over ? "over" : state.won ? "won" : "playing",
			canUndo: Boolean(state.undo) && state.animation === null,
			milestoneBanner: bannerActive ? state.bannerText : null,
		});
	};

	const clearAutoQueue = () => {
		prefetchedMove = null;
		inFlightBoardKey = null;
		solverClient.cancelPending();
	};

	const getAutoTargetGrid = (): Grid =>
		state.animation?.boardAfterSpawn ?? state.grid;

	const scheduleAutoPrefetch = () => {
		if (destroyed || !state.autoplay || state.over) return;
		const targetGrid = getAutoTargetGrid();
		if (!hasMovesAvailable(targetGrid)) return;

		const key = boardKey(targetGrid);
		if (prefetchedMove?.boardKey === key || inFlightBoardKey === key) return;

		inFlightBoardKey = key;
		const snapshot = cloneGrid(targetGrid);
		const options = buildSolveOptions(snapshot, state.speed);

		void solverClient.solveAsync(snapshot, options).then((result) => {
			if (inFlightBoardKey === key) {
				inFlightBoardKey = null;
			}
			if (destroyed || !state.autoplay || state.over || !result || result.dir === null) {
				return;
			}
			// Verify the board hasn't moved on while the worker was searching
			const expectedKey = boardKey(getAutoTargetGrid());
			if (expectedKey !== key) return;
			prefetchedMove = { boardKey: key, dir: result.dir };
		});
	};

	const updateBest = () => {
		if (state.score <= state.best) return;
		state.best = state.score;
		persistBestScore(state.best);
	};

	const resetMergePulse = () => {
		for (let row = 0; row < BOARD_SIZE; row += 1) {
			for (let col = 0; col < BOARD_SIZE; col += 1) {
				state.mergePulse[row][col] = 0;
			}
		}
	};

	const beginNewGame = (keepAutoplay = state.autoplay) => {
		clearAutoQueue();
		state.grid = emptyGrid();
		state.score = 0;
		state.moves = 0;
		state.highestMilestoneExp = 10;
		state.won = false;
		state.over = false;
		state.autoplay = keepAutoplay;
		state.animation = null;
		state.undo = null;
		state.bannerText = "";
		state.bannerUntil = 0;
		state.nextAutoAt = performance.now();
		resetMergePulse();
		addRandomTile(state.grid);
		addRandomTile(state.grid);
		syncUi();
		if (state.autoplay) {
			scheduleAutoPrefetch();
		}
	};

	const cycleSpeed = () => {
		const currentIdx = SPEED_ORDER.indexOf(state.speed);
		state.speed = SPEED_ORDER[(currentIdx + 1) % SPEED_ORDER.length];
		state.nextAutoAt = performance.now();
		syncUi();
	};

	const toggleAutoplay = () => {
		if (state.over && !state.autoplay) {
			beginNewGame(true);
			return;
		}
		state.autoplay = !state.autoplay;
		state.nextAutoAt = performance.now();
		if (state.autoplay) {
			scheduleAutoPrefetch();
		} else {
			clearAutoQueue();
		}
		syncUi();
	};

	const undo = () => {
		if (!state.undo || state.animation) return;
		clearAutoQueue();
		state.autoplay = false;
		state.grid = cloneGrid(state.undo.grid);
		state.score = state.undo.score;
		state.moves = state.undo.moves;
		state.highestMilestoneExp = state.undo.highestMilestoneExp;
		state.won = state.undo.won;
		state.over = state.undo.over;
		state.bannerText = state.undo.bannerText;
		state.bannerUntil = state.undo.bannerUntil;
		state.undo = null;
		resetMergePulse();
		syncUi();
	};

	const finalizeAnimation = () => {
		if (!state.animation) return;
		for (const mergeTarget of state.animation.mergeTargets) {
			state.mergePulse[mergeTarget.row][mergeTarget.col] = 1;
		}
		state.grid = cloneGrid(state.animation.boardAfterSpawn);
		state.animation = null;
		syncUi();
	};

	const performMove = (dir: Dir, source: "manual" | "auto" = "manual") => {
		if (state.animation || state.over) return false;

		const before = cloneGrid(state.grid);
		const result = applyMove(state.grid, dir);
		if (!result.moved) return false;

		if (source === "manual" && state.autoplay) {
			state.autoplay = false;
			clearAutoQueue();
		}

		state.undo = {
			grid: before,
			score: state.score,
			moves: state.moves,
			highestMilestoneExp: state.highestMilestoneExp,
			won: state.won,
			over: state.over,
			bannerText: state.bannerText,
			bannerUntil: state.bannerUntil,
		};

		const boardAfterSpawn = cloneGrid(result.grid);
		const spawnTile = addRandomTile(boardAfterSpawn);

		state.score += result.gained;
		state.moves += 1;
		updateBest();

		const topExp = maxExp(boardAfterSpawn);
		if (topExp > state.highestMilestoneExp) {
			state.highestMilestoneExp = topExp;
			state.won = true;
			const milestoneValue = valueFromExp(topExp);
			state.bannerText = `${milestoneValue} reached — keep going!`;
			state.bannerUntil = performance.now() + 2400;
		}

		state.over = !hasMovesAvailable(boardAfterSpawn);
		if (state.over) {
			state.autoplay = false;
			clearAutoQueue();
			state.bannerText = "";
			state.bannerUntil = 0;
		}

		const mergeTargetsMap = new Map<string, { row: number; col: number }>();
		for (const transition of result.transitions) {
			if (!transition.merged) continue;
			mergeTargetsMap.set(`${transition.toRow}:${transition.toCol}`, {
				row: transition.toRow,
				col: transition.toCol,
			});
		}
		const mergeTargets = Array.from(mergeTargetsMap.values());

		const animMs = SPEED_SETTINGS[state.speed].animationMs;
		if (animMs <= 0) {
			state.grid = boardAfterSpawn;
			for (const target of mergeTargets) {
				state.mergePulse[target.row][target.col] = 0.7;
			}
			state.animation = null;
		} else {
			state.animation = {
				startedAt: performance.now(),
				durationMs: animMs,
				moves: result.transitions,
				boardAfterSpawn,
				spawnTile,
				mergeTargets,
			};
		}

		syncUi();

		// Immediately pipeline the next AI search in the background while the
		// slide animation plays so there is zero pause between moves.
		if (state.autoplay && !state.over) {
			scheduleAutoPrefetch();
		}

		return true;
	};

	const createTileView = (scene: PhaserScene): TileView => {
		const background = scene.add.graphics();
		const label = scene.add.text(0, 0, "", {
			fontFamily: FONT_STACK,
			fontStyle: "700",
			color: "#f8fafc",
			align: "center",
		});
		label.setOrigin(0.5);
		const container = scene.add.container(0, 0, [background, label]);
		container.setDepth(20);
		container.setVisible(false);
		return { container, background, label, cacheKey: "" };
	};

	const updateTileView = (
		view: TileView,
		payload: {
			x: number;
			y: number;
			size: number;
			exp: number;
			scale: number;
			alpha: number;
		},
	) => {
		const value = valueFromExp(payload.exp);
		const colors =
			TILE_COLORS[value] ??
			({
				fill: 0x1d4ed8,
				stroke: 0x93c5fd,
				text: "#ffffff",
			} as const);
		const digits = String(value).length;
		const fontSize =
			digits <= 2
				? payload.size * 0.38
				: digits === 3
					? payload.size * 0.31
					: digits === 4
						? payload.size * 0.25
						: digits === 5
							? payload.size * 0.21
							: payload.size * 0.18;
		const cacheKey = `${payload.size}:${payload.exp}`;

		if (view.cacheKey !== cacheKey) {
			const half = payload.size / 2;
			const radius = Math.max(8, Math.floor(payload.size * 0.14));
			const strokeW = Math.max(1.5, Math.min(3, payload.size * 0.025));
			view.background.clear();
			view.background.fillStyle(colors.fill, 1);
			view.background.fillRoundedRect(
				-half,
				-half,
				payload.size,
				payload.size,
				radius,
			);
			view.background.lineStyle(strokeW, colors.stroke, 0.95);
			view.background.strokeRoundedRect(
				-half + strokeW * 0.5,
				-half + strokeW * 0.5,
				payload.size - strokeW,
				payload.size - strokeW,
				radius,
			);
			view.label.setPosition(0, 0);
			view.cacheKey = cacheKey;
		}

		view.label.setText(String(value));
		view.label.setFontSize(`${fontSize}px`);
		view.label.setColor(colors.text);
		// Position container at tile center so spawn/merge scale pops symmetrically
		view.container.setPosition(
			payload.x + payload.size / 2,
			payload.y + payload.size / 2,
		);
		view.container.setScale(payload.scale);
		view.container.setAlpha(payload.alpha);
		view.container.setVisible(true);
	};

	const renderScene = () => {
		if (!sceneRef || !graphics) return;

		const width = sceneRef.scale.width;
		const height = sceneRef.scale.height;
		const dpr = getCanvasDpr();
		const outerPad = Math.max(
			Math.round(14 * dpr),
			Math.floor(Math.min(width, height) * 0.045),
		);
		const maxBoardSize = Math.max(
			140,
			Math.min(width - outerPad * 2, height - outerPad * 2),
		);
		const gap = Math.max(Math.round(8 * dpr), Math.floor(maxBoardSize * 0.026));
		const tileSize = Math.max(
			16,
			Math.floor((maxBoardSize - gap * (BOARD_SIZE + 1)) / BOARD_SIZE),
		);
		const actualBoardSize = tileSize * BOARD_SIZE + gap * (BOARD_SIZE + 1);
		const boardX = Math.floor((width - actualBoardSize) / 2);
		const boardY = Math.floor((height - actualBoardSize) / 2);
		const boardRadius = Math.max(
			Math.round(14 * dpr),
			Math.floor(tileSize * 0.18),
		);
		const tileRadius = Math.max(
			Math.round(8 * dpr),
			Math.floor(tileSize * 0.14),
		);
		const strokeW = Math.max(1.5, Math.round(1.5 * dpr));

		graphics.clear();
		graphics.fillStyle(0x14171a, 1);
		graphics.fillRect(0, 0, width, height);

		graphics.fillStyle(0x1b1e23, 1);
		graphics.fillRoundedRect(
			boardX,
			boardY,
			actualBoardSize,
			actualBoardSize,
			boardRadius,
		);
		graphics.lineStyle(strokeW, 0x2e323a, 1);
		graphics.strokeRoundedRect(
			boardX,
			boardY,
			actualBoardSize,
			actualBoardSize,
			boardRadius,
		);

		for (let row = 0; row < BOARD_SIZE; row += 1) {
			for (let col = 0; col < BOARD_SIZE; col += 1) {
				const cellX = boardX + gap + col * (tileSize + gap);
				const cellY = boardY + gap + row * (tileSize + gap);
				graphics.fillStyle(0x22252c, 1);
				graphics.fillRoundedRect(cellX, cellY, tileSize, tileSize, tileRadius);
				graphics.lineStyle(Math.max(1, strokeW * 0.75), 0x2c303a, 0.9);
				graphics.strokeRoundedRect(cellX, cellY, tileSize, tileSize, tileRadius);
			}
		}

		const renders: Array<{
			x: number;
			y: number;
			exp: number;
			scale: number;
			alpha: number;
		}> = [];

		const animation = state.animation;
		if (animation) {
			const rawProgress = Math.min(
				1,
				(performance.now() - animation.startedAt) / animation.durationMs,
			);
			const progress = easeOutCubic(rawProgress);
			for (const move of animation.moves) {
				const startX = boardX + gap + move.fromCol * (tileSize + gap);
				const startY = boardY + gap + move.fromRow * (tileSize + gap);
				const endX = boardX + gap + move.toCol * (tileSize + gap);
				const endY = boardY + gap + move.toRow * (tileSize + gap);
				renders.push({
					x: startX + (endX - startX) * progress,
					y: startY + (endY - startY) * progress,
					exp: move.exp,
					scale: 1,
					alpha: 1,
				});
			}

			if (animation.spawnTile && rawProgress > 0.62) {
				const spawnProgress = Math.min(1, (rawProgress - 0.62) / 0.38);
				renders.push({
					x: boardX + gap + animation.spawnTile.col * (tileSize + gap),
					y: boardY + gap + animation.spawnTile.row * (tileSize + gap),
					exp: animation.spawnTile.exp,
					scale: 0.52 + 0.48 * easeOutBack(spawnProgress),
					alpha: 0.55 + 0.45 * spawnProgress,
				});
			}
		} else {
			for (let row = 0; row < BOARD_SIZE; row += 1) {
				for (let col = 0; col < BOARD_SIZE; col += 1) {
					const exp = state.grid[row][col];
					if (exp === 0) continue;
					const pulse = state.mergePulse[row][col];
					renders.push({
						x: boardX + gap + col * (tileSize + gap),
						y: boardY + gap + row * (tileSize + gap),
						exp,
						scale: pulse > 0 ? 1 + 0.08 * easeOutBack(pulse) : 1,
						alpha: 1,
					});
				}
			}
		}

		for (let index = 0; index < tileViews.length; index += 1) {
			const render = renders[index];
			const tileView = tileViews[index];
			if (!render) {
				tileView.container.setVisible(false);
				continue;
			}
			updateTileView(tileView, {
				x: render.x,
				y: render.y,
				size: tileSize,
				exp: render.exp,
				scale: render.scale,
				alpha: render.alpha,
			});
		}
	};

	const handleKeyDown = (event: KeyboardEvent) => {
		const target = event.target;
		if (target instanceof HTMLElement) {
			if (
				target.isContentEditable ||
				target.closest("input, textarea, select")
			) {
				return;
			}
			if (
				(event.code === "Space" || event.code === "Enter") &&
				target.closest("button, a")
			) {
				return;
			}
		}

		const code = event.code;
		if (
			code === "ArrowLeft" ||
			code === "ArrowRight" ||
			code === "ArrowUp" ||
			code === "ArrowDown" ||
			code === "Space"
		) {
			event.preventDefault();
		}

		if (event.repeat) return;

		if (code === "ArrowLeft" || code === "KeyA") {
			if (state.animation) finalizeAnimation();
			performMove(0, "manual");
		} else if (code === "ArrowUp" || code === "KeyW") {
			if (state.animation) finalizeAnimation();
			performMove(1, "manual");
		} else if (code === "ArrowRight" || code === "KeyD") {
			if (state.animation) finalizeAnimation();
			performMove(2, "manual");
		} else if (code === "ArrowDown" || code === "KeyS") {
			if (state.animation) finalizeAnimation();
			performMove(3, "manual");
		} else if (code === "KeyR") {
			beginNewGame(false);
		} else if (code === "KeyZ") {
			undo();
		} else if (code === "Space") {
			toggleAutoplay();
		}
	};

	const updateScene = () => {
		const now = performance.now();

		if (lastBannerVisible && now >= state.bannerUntil) {
			syncUi();
		}

		if (state.animation) {
			if (now - state.animation.startedAt >= state.animation.durationMs) {
				finalizeAnimation();
			}
		}

		if (!state.animation && state.autoplay && !state.over) {
			if (now >= state.nextAutoAt) {
				const currentKey = boardKey(state.grid);
				if (prefetchedMove && prefetchedMove.boardKey === currentKey) {
					const dir = prefetchedMove.dir;
					prefetchedMove = null;
					const moved = performMove(dir, "auto");
					if (moved) {
						state.nextAutoAt = now + SPEED_SETTINGS[state.speed].cadenceMs;
					} else {
						// Safety fallback: force a fresh search if anything was stale
						scheduleAutoPrefetch();
					}
				} else {
					scheduleAutoPrefetch();
				}
			}
		}

		for (let row = 0; row < BOARD_SIZE; row += 1) {
			for (let col = 0; col < BOARD_SIZE; col += 1) {
				if (state.mergePulse[row][col] > 0) {
					state.mergePulse[row][col] = Math.max(
						0,
						state.mergePulse[row][col] - 0.1,
					);
				}
			}
		}

		renderScene();
	};

	bridge.controlsRef.current = {
		newGame: () => beginNewGame(false),
		undo,
		toggleAutoplay,
		cycleSpeed,
	};

	const handleSwipeStart = (event: PointerEvent) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		activeSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
	};

	const handleSwipeEnd = (event: PointerEvent) => {
		if (!activeSwipe || activeSwipe.id !== event.pointerId) return;
		const deltaX = event.clientX - activeSwipe.x;
		const deltaY = event.clientY - activeSwipe.y;
		activeSwipe = null;

		const absX = Math.abs(deltaX);
		const absY = Math.abs(deltaY);
		if (Math.max(absX, absY) < 22) return;

		if (state.animation) {
			finalizeAnimation();
		}

		if (absX > absY) {
			performMove(deltaX < 0 ? 0 : 2, "manual");
		} else {
			performMove(deltaY < 0 ? 1 : 3, "manual");
		}
	};

	const handleSwipeCancel = (event: PointerEvent) => {
		if (activeSwipe && activeSwipe.id === event.pointerId) {
			activeSwipe = null;
		}
	};

	class Game2048Scene extends PhaserLib.Scene {
		constructor() {
			super("game-2048-phaser");
		}

		create() {
			canvasEl = this.game.canvas;
			canvasEl.style.display = "block";
			canvasEl.style.width = "100%";
			canvasEl.style.height = "100%";
			canvasEl.style.touchAction = "none";
			canvasEl.style.userSelect = "none";
			canvasEl.addEventListener("pointerdown", handleSwipeStart);
			window.addEventListener("pointerup", handleSwipeEnd);
			window.addEventListener("pointercancel", handleSwipeCancel);
			window.addEventListener("keydown", handleKeyDown, { passive: false });

			graphics = this.add.graphics();
			graphics.setDepth(0);

			tileViews = Array.from({ length: MAX_RENDER_TILES }, () =>
				createTileView(this),
			);

			this.scale.on("resize", () => {
				renderScene();
			});

			state.best = readBestScore();
			beginNewGame(false);
			renderScene();
			resizeHandle?.sync(true);
			bridge.onReady();
		}

		update() {
			updateScene();
		}
	}

	host.innerHTML = "";
	const initialSize = measureHostMetrics(host);
	const gameScene = new Game2048Scene();
	sceneRef = gameScene;

	game = new PhaserLib.Game({
		type: PhaserLib.CANVAS,
		parent: host,
		width: initialSize.pixelWidth,
		height: initialSize.pixelHeight,
		scene: gameScene as PhaserScene,
		banner: false,
		disableContextMenu: true,
		audio: { noAudio: true },
		transparent: false,
		antialias: true,
		pixelArt: false,
		backgroundColor: "#14171a",
	});

	resizeHandle = bindPhaserResize(host, game, PhaserLib, {
		onResize: () => {
			renderScene();
		},
	});

	return () => {
		destroyed = true;
		solverClient.destroy();
		bridge.controlsRef.current = null;
		resizeHandle?.destroy();
		resizeHandle = null;
		if (canvasEl) {
			canvasEl.removeEventListener("pointerdown", handleSwipeStart);
			canvasEl = null;
		}
		window.removeEventListener("pointerup", handleSwipeEnd);
		window.removeEventListener("pointercancel", handleSwipeCancel);
		window.removeEventListener("keydown", handleKeyDown);
		if (game) {
			game.destroy(true);
			game = null;
		}
		graphics = null;
		tileViews = [];
		sceneRef = null;
		activeSwipe = null;
	};
}

export default function Game2048({ className = "" }: { className?: string }) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const hostRef = useRef<HTMLDivElement | null>(null);
	const controlsRef = useRef<Game2048Controls | null>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
	const [uiState, setUiState] = useState<UiState>(EMPTY_UI_STATE);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;

		let cancelled = false;
		let cleanup: (() => void) | undefined;
		const waitForLayout = () =>
			new Promise<void>((resolve) => {
				let frames = 0;
				const tick = () => {
					frames += 1;
					if (frames >= 4) {
						resolve();
						return;
					}
					requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
			});

		setStatus("loading");

		const controller = new AbortController();

		void (async () => {
			try {
				const PhaserLib = await loadPhaserModule({
					gameId: "2048",
					signal: controller.signal,
				});
				await waitForLayout();

				if (cancelled || controller.signal.aborted || !hostRef.current) return;

				cleanup = mount2048(hostRef.current, PhaserLib, {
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
				console.error("Unable to initialize 2048:", error);
				setStatus("error");
			}
		})();

		return () => {
			cancelled = true;
			controller.abort();
			cleanup?.();
		};
	}, []);

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const btnBase = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg disabled:cursor-not-allowed disabled:opacity-40 @[720px]:h-9 @[720px]:px-3.5 ${focusRing}`;

	return (
		<div
			className={`@container flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat ${className}`}
		>
			{/* Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[720px]:px-5 @[720px]:py-2.5">
				<div className="flex flex-col gap-2 @[720px]:flex-row @[720px]:items-center @[720px]:justify-between @[720px]:gap-4">
					{/* Stats row */}
					<div className="grid grid-cols-4 gap-1.5 @[720px]:flex @[720px]:items-center @[720px]:gap-5">
						<div className="flex flex-col items-center rounded-[10px] border border-zinc-800/80 bg-darkBg/70 px-2 py-1.5 @[720px]:flex-row @[720px]:gap-1.5 @[720px]:border-0 @[720px]:bg-transparent @[720px]:p-0">
							<span className="text-[11px] text-zinc-400 @[720px]:text-xs">
								Score
							</span>
							<strong className="font-mono text-xs font-semibold tabular-nums text-wheat">
								{uiState.score}
							</strong>
						</div>
						<div className="flex flex-col items-center rounded-[10px] border border-zinc-800/80 bg-darkBg/70 px-2 py-1.5 @[720px]:flex-row @[720px]:gap-1.5 @[720px]:border-0 @[720px]:bg-transparent @[720px]:p-0">
							<span className="text-[11px] text-zinc-400 @[720px]:text-xs">
								Best
							</span>
							<strong className="font-mono text-xs font-semibold tabular-nums text-wheat">
								{uiState.best}
							</strong>
						</div>
						<div className="flex flex-col items-center rounded-[10px] border border-zinc-800/80 bg-darkBg/70 px-2 py-1.5 @[720px]:flex-row @[720px]:gap-1.5 @[720px]:border-0 @[720px]:bg-transparent @[720px]:p-0">
							<span className="text-[11px] text-zinc-400 @[720px]:text-xs">
								Moves
							</span>
							<strong className="font-mono text-xs font-semibold tabular-nums text-wheat">
								{uiState.moves}
							</strong>
						</div>
						<div className="flex flex-col items-center rounded-[10px] border border-zinc-800/80 bg-darkBg/70 px-2 py-1.5 @[720px]:flex-row @[720px]:gap-1.5 @[720px]:border-0 @[720px]:bg-transparent @[720px]:p-0">
							<span className="text-[11px] text-zinc-400 @[720px]:text-xs">
								Max
							</span>
							<strong className="font-mono text-xs font-semibold tabular-nums text-[#c8c0ff]">
								{uiState.maxTile || 2}
							</strong>
						</div>
					</div>

					{/* Action controls */}
					<div className="grid grid-cols-4 gap-1.5 @[720px]:flex @[720px]:items-center @[720px]:gap-2">
						<button
							type="button"
							aria-pressed={uiState.autoplay}
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.toggleAutoplay();
							}}
							className={
								uiState.autoplay
									? `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/20 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/28 @[720px]:h-9 @[720px]:px-3.5 ${focusRing}`
									: btnBase
							}
						>
							<FaRobot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>{uiState.autoplay ? "Auto On" : "Auto"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.cycleSpeed();
							}}
							aria-label={`Animation speed: ${uiState.speed}`}
							title="Cycle speed"
							className={btnBase}
						>
							<FaGaugeHigh
								className="h-3.5 w-3.5 shrink-0 text-zinc-400"
								aria-hidden="true"
							/>
							<span>{uiState.speed}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.undo();
							}}
							disabled={!uiState.canUndo}
							className={btnBase}
						>
							<FaRotateLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>Undo</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.newGame();
							}}
							className={btnBase}
						>
							<FaArrowRotateRight
								className="h-3 w-3 shrink-0"
								aria-hidden="true"
							/>
							<span>New</span>
						</button>
					</div>
				</div>
			</div>

			{/* Board Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-darkBg pb-[env(safe-area-inset-bottom)] outline-none @[720px]:pb-0"
			>
				<div ref={hostRef} className="absolute inset-0 touch-none" />

				{status === "ready" && uiState.milestoneBanner ? (
					<div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
						<div className="rounded-xl border border-purpleContrast/60 bg-lessDarkBg/95 px-4 py-2 text-xs font-semibold text-[#c8c0ff] shadow-xl backdrop-blur-sm">
							{uiState.milestoneBanner}
						</div>
					</div>
				) : null}

				{status === "ready" && uiState.status === "over" ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/70 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[272px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Game Over
							</h3>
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
							<div className="mt-4 flex flex-col gap-2">
								<button
									type="button"
									onClick={() => controlsRef.current?.newGame()}
									className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] ${focusRing}`}
								>
									<FaArrowRotateRight
										className="h-3.5 w-3.5"
										aria-hidden="true"
									/>
									<span>Play Again</span>
								</button>
								{uiState.canUndo ? (
									<button
										type="button"
										onClick={() => controlsRef.current?.undo()}
										className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-700 bg-darkBg/80 px-4 text-sm font-medium text-wheat transition-colors hover:border-zinc-500 hover:bg-greyBg ${focusRing}`}
									>
										<FaRotateLeft
											className="h-3.5 w-3.5"
											aria-hidden="true"
										/>
										<span>Undo Last Move</span>
									</button>
								) : null}
							</div>
						</div>
					</div>
				) : null}

				{status === "loading" && (
					<div className="absolute inset-0 grid place-items-center bg-darkBg/80 text-sm text-zinc-400">
						Loading 2048...
					</div>
				)}

				{status === "error" && (
					<div className="absolute inset-0 grid place-items-center bg-darkBg/90 px-6 text-center text-sm text-rose-300">
						Unable to load 2048 right now.
					</div>
				)}
			</div>

			{/* Quiet Desktop Shortcut Strip */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[720px]:flex">
				<span className="font-mono text-zinc-300">WASD / Arrows / Swipe</span>
				<span>move</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">Z</span>
				<span>undo</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">Space</span>
				<span>auto</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">R</span>
				<span>new</span>
			</div>
		</div>
	);
}
