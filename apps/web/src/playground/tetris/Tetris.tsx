import { type MutableRefObject, useEffect, useRef, useState } from "react";
import {
	FaAnglesDown,
	FaArrowRotateRight,
	FaBoxArchive,
	FaChevronDown,
	FaChevronLeft,
	FaChevronRight,
	FaGaugeHigh,
	FaPause,
	FaPlay,
	FaRobot,
	FaRotateRight,
} from "react-icons/fa6";
import { loadPhaserModule } from "../gameLoader";
import {
	bindPhaserResize,
	getCanvasDpr,
	measureHostMetrics,
	type PhaserResizeHandle,
} from "../phaserResize";
import {
	type ActivePiece,
	COLORS,
	COLS,
	ORDER,
	PREVIEW_QUEUE,
	type PieceKey,
	type PlanMove,
	ROWS,
	SHAPE_ROTATIONS,
	clearCompletedLines,
	collides,
	createEmptyBoard,
	ensureTetrisTables,
	getKicksFor,
	normalizeRotation,
	placePiece,
	spawnXFor,
} from "./engine";
import type { TetrisPlan } from "./solver";
import { createTetrisSolverClient } from "./solverClient";

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserGraphics = import("phaser").GameObjects.Graphics;
type PhaserText = import("phaser").GameObjects.Text;

type SpeedMode = "Normal" | "Fast" | "Turbo";

type UiState = {
	score: number;
	lines: number;
	level: number;
	paused: boolean;
	gameOver: boolean;
	autoplay: boolean;
	speed: SpeedMode;
};

type TetrisControls = {
	reset: () => void;
	togglePause: () => void;
	toggleAutoplay: () => void;
	cycleSpeed: () => void;
	hardDrop: () => void;
	holdPiece: () => void;
	moveLeft: () => void;
	moveRight: () => void;
	rotate: () => void;
	setSoftDrop: (active: boolean) => void;
};

type MountBridge = {
	autoplayRef: MutableRefObject<boolean>;
	controlsRef: MutableRefObject<TetrisControls | null>;
	onReady: () => void;
	onUiState: (state: UiState) => void;
	setAutoplay: (next: boolean) => void;
};

type LayoutMetrics = {
	frameX: number;
	frameY: number;
	frameWidth: number;
	frameHeight: number;
	boardX: number;
	boardY: number;
	boardWidth: number;
	boardHeight: number;
	panelX: number;
	panelY: number;
	panelWidth: number;
	panelHeight: number;
	cell: number;
	titleSize: number;
	labelSize: number;
	valueSize: number;
	statusSize: number;
	previewCell: number;
	previewCount: number;
	dpr: number;
};

const LOCK_DELAY_MS = 450;
const SPEED_ORDER: readonly SpeedMode[] = ["Normal", "Fast", "Turbo"];
const SPEED_CONFIG: Record<
	SpeedMode,
	{
		stepMs: number;
		instantPiece: boolean;
		lookahead: number;
		beamWidth: number;
	}
> = {
	Normal: { stepMs: 42, instantPiece: false, lookahead: 4, beamWidth: 10 },
	Fast: { stepMs: 16, instantPiece: false, lookahead: 4, beamWidth: 10 },
	Turbo: { stepMs: 28, instantPiece: true, lookahead: 3, beamWidth: 8 },
};

const EMPTY_UI_STATE: UiState = {
	score: 0,
	lines: 0,
	level: 1,
	paused: false,
	gameOver: false,
	autoplay: false,
	speed: "Normal",
};

function mulberry32(seed: number) {
	return () => {
		let value = (seed += 0x6d2b79f5);
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffleBag<T>(items: readonly T[], random: () => number): T[] {
	const copy = items.slice();
	for (let index = copy.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.floor(random() * (index + 1));
		[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
	}
	return copy;
}

function dropIntervalForLevel(level: number): number {
	const gravity = (0.8 - (level - 1) * 0.007) ** level;
	return Math.max(70, gravity * 1000);
}

function clampByte(value: number): number {
	return Math.max(0, Math.min(255, Math.round(value)));
}

function adjustColor(color: number, delta: number): number {
	const r = clampByte(((color >> 16) & 0xff) + delta);
	const g = clampByte(((color >> 8) & 0xff) + delta);
	const b = clampByte((color & 0xff) + delta);
	return (r << 16) | (g << 8) | b;
}

function resolveLayout(
	width: number,
	height: number,
	dpr: number,
): LayoutMetrics {
	const outerPad = Math.max(
		Math.round(10 * dpr),
		Math.floor(Math.min(width, height) * 0.028),
	);
	const frameWidth = Math.max(120, width - outerPad * 2);
	const frameHeight = Math.max(120, height - outerPad * 2);
	const innerPad = Math.max(
		Math.round(10 * dpr),
		Math.floor(Math.min(frameWidth, frameHeight) * 0.025),
	);
	const usableWidth = Math.max(80, frameWidth - innerPad);
	const usableHeight = Math.max(80, frameHeight);
	// Keep side panel proportional (~4.8 cells wide, capped neatly) so NEXT & HOLD stay balanced.
	const cell = Math.max(
		Math.round(8 * dpr),
		Math.floor(Math.min(usableHeight / ROWS, usableWidth / (COLS + 4.8))),
	);
	const boardWidth = cell * COLS;
	const boardHeight = cell * ROWS;
	const panelWidth = Math.max(
		Math.round(74 * dpr),
		Math.min(
			Math.round(cell * 4.8),
			Math.max(Math.round(74 * dpr), usableWidth - boardWidth),
		),
	);
	const contentWidth = boardWidth + panelWidth + innerPad;
	const frameX = Math.floor((width - frameWidth) / 2);
	const frameY = Math.floor((height - frameHeight) / 2);
	const boardX =
		frameX + Math.max(0, Math.floor((frameWidth - contentWidth) / 2));
	const boardY =
		frameY + Math.max(0, Math.floor((frameHeight - boardHeight) / 2));
	const panelX = boardX + boardWidth + innerPad;
	const panelY = boardY;
	const panelInset = Math.max(Math.round(8 * dpr), Math.floor(cell * 0.45));
	const maxPreviewCellByWidth = Math.floor((panelWidth - panelInset * 2) / 4.2);
	const previewCell = Math.max(
		Math.round(6 * dpr),
		Math.min(
			Math.floor(cell * 0.62),
			Math.max(Math.round(6 * dpr), maxPreviewCellByWidth),
		),
	);
	const queueAvailableH = Math.max(
		previewCell * 2,
		Math.floor(boardHeight * 0.66) - Math.floor(cell * 1.4),
	);
	const previewCount = Math.max(
		1,
		Math.min(
			PREVIEW_QUEUE,
			Math.floor(queueAvailableH / Math.max(1, Math.floor(previewCell * 2.85))),
		),
	);

	return {
		frameX,
		frameY,
		frameWidth,
		frameHeight,
		boardX,
		boardY,
		boardWidth,
		boardHeight,
		panelX,
		panelY,
		panelWidth,
		panelHeight: boardHeight,
		cell,
		titleSize: Math.max(Math.round(11 * dpr), Math.floor(cell * 0.46)),
		labelSize: Math.max(Math.round(11 * dpr), Math.floor(cell * 0.46)),
		valueSize: Math.max(Math.round(10 * dpr), Math.floor(cell * 0.44)),
		statusSize: Math.max(Math.round(9 * dpr), Math.floor(cell * 0.4)),
		previewCell,
		previewCount,
		dpr,
	};
}

function mountTetris(
	host: HTMLDivElement,
	PhaserLib: PhaserModule,
	bridge: MountBridge,
) {
	ensureTetrisTables();
	const solverClient = createTetrisSolverClient();

	let game: PhaserGame | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let activeScene: TetrisScene | null = null;
	let removeInputListeners: (() => void) | null = null;
	let destroyed = false;

	const publishUiState = (() => {
		let lastState = "";

		return (next: UiState, force = false) => {
			const signature = JSON.stringify(next);
			if (!force && signature === lastState) return;
			lastState = signature;
			bridge.onUiState(next);
		};
	})();

	class TetrisScene extends PhaserLib.Scene {
		private graphics: PhaserGraphics | null = null;

		private titleText: PhaserText | null = null;

		private holdLabelText: PhaserText | null = null;

		private board = createEmptyBoard();

		private active: ActivePiece | null = null;

		private hold: PieceKey | null = null;

		private canHold = true;

		private nextQueue: PieceKey[] = [];

		private bag: PieceKey[] = [];

		private plannedMoves: PlanMove[] = [];

		private planGeneration = 0;

		private planInFlight = false;

		private speed: SpeedMode = "Normal";

		private random = mulberry32(Math.floor(Math.random() * 1_000_000_000));

		private score = 0;

		private lines = 0;

		private level = 1;

		private dropAccumulator = 0;

		private lockAccumulator = 0;

		private autoplayAccumulator = 0;

		private dropInterval = dropIntervalForLevel(1);

		private softDrop = false;

		private paused = false;

		private gameOver = false;

		constructor() {
			super("tetris-phaser");
		}

		create() {
			const canvas = this.game.canvas;
			canvas.style.display = "block";
			canvas.style.width = "100%";
			canvas.style.height = "100%";
			canvas.style.touchAction = "none";
			canvas.style.userSelect = "none";

			this.graphics = this.add.graphics();
			this.titleText = this.add.text(0, 0, "NEXT");
			this.holdLabelText = this.add.text(0, 0, "HOLD");

			this.cameras.main.setBackgroundColor("#14171a");
			this.bindInput();
			this.installControls();
			this.resetGame(false);
			resizeHandle?.sync(true);
			this.drawFrame();
			bridge.onReady();
		}

		update(_time: number, delta: number) {
			const autoRunning =
				bridge.autoplayRef.current &&
				!this.gameOver &&
				!this.paused &&
				Boolean(this.active);

			if (autoRunning) {
				const cfg = SPEED_CONFIG[this.speed];
				this.autoplayAccumulator += delta;

				if (this.plannedMoves.length === 0 && !this.planInFlight) {
					this.requestAutoplayPlan();
				}

				if (cfg.instantPiece) {
					if (
						this.plannedMoves.length > 0 &&
						this.autoplayAccumulator >= cfg.stepMs
					) {
						this.autoplayAccumulator = 0;
						this.executeFullPlannedPiece();
					}
				} else {
					while (
						this.autoplayAccumulator >= cfg.stepMs &&
						this.plannedMoves.length > 0
					) {
						this.autoplayAccumulator -= cfg.stepMs;
						if (!this.runAutoplayStep()) break;
					}
				}
			} else {
				this.autoplayAccumulator = 0;
			}

			// Run passive gravity during manual play (suspended only while autoplay is
			// stepping a certified BFS path so overhang tucks never desync at Lv 20+ gravity)
			const freezeGravityForAuto =
				autoRunning && (this.plannedMoves.length > 0 || this.planInFlight);

			if (
				!this.paused &&
				!this.gameOver &&
				this.active &&
				!freezeGravityForAuto
			) {
				this.dropAccumulator += delta;
				const stepInterval = this.softDrop
					? Math.max(28, this.dropInterval / 18)
					: this.dropInterval;

				while (this.dropAccumulator >= stepInterval) {
					this.dropAccumulator -= stepInterval;
					this.tryMove(0, 1, false);
				}

				if (this.isGrounded()) {
					this.lockAccumulator += delta;
					if (this.lockAccumulator >= LOCK_DELAY_MS) {
						this.lockActivePiece();
					}
				} else {
					this.lockAccumulator = 0;
				}
			}

			this.drawFrame();
		}

		private bindInput() {
			const shouldIgnoreEvent = (event: KeyboardEvent) => {
				const target = event.target as HTMLElement | null;
				if (!target) return false;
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
			};

			const handleKeyDown = (event: KeyboardEvent) => {
				if (shouldIgnoreEvent(event)) return;

				const code = event.code;
				const isMovementKey =
					code === "ArrowLeft" ||
					code === "ArrowRight" ||
					code === "ArrowDown" ||
					code === "ArrowUp" ||
					code === "Space" ||
					code === "KeyA" ||
					code === "KeyD" ||
					code === "KeyS" ||
					code === "KeyW";

				if (isMovementKey) {
					event.preventDefault();
				}

				if (code === "KeyP" && !event.repeat) {
					this.togglePause();
					return;
				}

				if (this.gameOver && code === "Enter" && !event.repeat) {
					this.resetGame(false);
					return;
				}

				if (this.paused || this.gameOver || !this.active) {
					return;
				}

				if (code === "ArrowLeft" || code === "KeyA") {
					this.claimManualControl();
					this.tryMove(-1, 0, true);
				} else if (code === "ArrowRight" || code === "KeyD") {
					this.claimManualControl();
					this.tryMove(1, 0, true);
				} else if (code === "ArrowDown" || code === "KeyS") {
					this.claimManualControl();
					this.softDrop = true;
				} else if (code === "Space" && !event.repeat) {
					this.claimManualControl();
					this.hardDrop();
				} else if ((code === "ArrowUp" || code === "KeyW") && !event.repeat) {
					this.claimManualControl();
					this.tryRotate(1, true);
				} else if ((code === "KeyZ" || code === "KeyQ") && !event.repeat) {
					this.claimManualControl();
					this.tryRotate(-1, true);
				} else if (
					(code === "KeyC" || code === "ShiftLeft" || code === "ShiftRight") &&
					!event.repeat
				) {
					this.claimManualControl();
					this.holdPiece(true);
				}
			};

			const handleKeyUp = (event: KeyboardEvent) => {
				if (shouldIgnoreEvent(event)) return;
				if (event.code === "ArrowDown" || event.code === "KeyS") {
					this.softDrop = false;
				}
			};

			window.addEventListener("keydown", handleKeyDown, { passive: false });
			window.addEventListener("keyup", handleKeyUp);

			removeInputListeners = () => {
				window.removeEventListener("keydown", handleKeyDown);
				window.removeEventListener("keyup", handleKeyUp);
			};

			this.events.once("shutdown", () => {
				removeInputListeners?.();
				removeInputListeners = null;
				this.softDrop = false;
			});
		}

		private cancelPlan() {
			this.planGeneration += 1;
			this.planInFlight = false;
			this.plannedMoves = [];
			solverClient.cancelPending();
		}

		private claimManualControl() {
			if (bridge.autoplayRef.current) {
				bridge.autoplayRef.current = false;
				this.cancelPlan();
				bridge.setAutoplay(false);
			}
		}

		private installControls() {
			bridge.controlsRef.current = {
				reset: () => this.resetGame(false),
				togglePause: () => this.togglePause(),
				toggleAutoplay: () => this.toggleAutoplay(),
				cycleSpeed: () => this.cycleSpeed(),
				hardDrop: () => {
					if (this.paused || this.gameOver || !this.active) return;
					this.claimManualControl();
					this.hardDrop();
				},
				holdPiece: () => {
					if (this.paused || this.gameOver || !this.active) return;
					this.claimManualControl();
					this.holdPiece(true);
				},
				moveLeft: () => {
					if (this.paused || this.gameOver || !this.active) return;
					this.claimManualControl();
					this.tryMove(-1, 0, true);
				},
				moveRight: () => {
					if (this.paused || this.gameOver || !this.active) return;
					this.claimManualControl();
					this.tryMove(1, 0, true);
				},
				rotate: () => {
					if (this.paused || this.gameOver || !this.active) return;
					this.claimManualControl();
					this.tryRotate(1, true);
				},
				setSoftDrop: (active: boolean) => {
					if (active) {
						if (this.paused || this.gameOver || !this.active) return;
						this.claimManualControl();
					}
					this.softDrop = active;
				},
			};
		}

		private syncUi(force = false) {
			publishUiState(
				{
					score: this.score,
					lines: this.lines,
					level: this.level,
					paused: this.paused,
					gameOver: this.gameOver,
					autoplay: bridge.autoplayRef.current,
					speed: this.speed,
				},
				force,
			);
		}

		private resetGame(keepAutoplay: boolean) {
			this.cancelPlan();
			this.board = createEmptyBoard();
			this.active = null;
			this.hold = null;
			this.canHold = true;
			this.nextQueue = [];
			this.bag = [];
			this.random = mulberry32(Math.floor(Math.random() * 1_000_000_000));
			this.score = 0;
			this.lines = 0;
			this.level = 1;
			this.dropAccumulator = 0;
			this.lockAccumulator = 0;
			this.autoplayAccumulator = 0;
			this.dropInterval = dropIntervalForLevel(this.level);
			this.softDrop = false;
			this.paused = false;
			this.gameOver = false;
			if (!keepAutoplay && bridge.autoplayRef.current) {
				bridge.autoplayRef.current = false;
				bridge.setAutoplay(false);
			}
			this.refillQueue();
			this.spawnNextPiece();
			this.syncUi(true);
		}

		private togglePause() {
			if (this.gameOver) return;
			this.paused = !this.paused;
			this.syncUi();
		}

		private cycleSpeed() {
			const idx = SPEED_ORDER.indexOf(this.speed);
			this.speed = SPEED_ORDER[(idx + 1) % SPEED_ORDER.length];
			this.autoplayAccumulator = 0;
			this.syncUi();
		}

		private toggleAutoplay() {
			if (this.gameOver && !bridge.autoplayRef.current) {
				bridge.autoplayRef.current = true;
				bridge.setAutoplay(true);
				this.resetGame(true);
				return;
			}
			const next = !bridge.autoplayRef.current;
			bridge.setAutoplay(next);
			this.cancelPlan();

			if (next && this.active && !this.gameOver) {
				if (this.paused) this.paused = false;
				this.requestAutoplayPlan();
			}

			this.syncUi();
		}

		private refillQueue() {
			while (this.nextQueue.length < PREVIEW_QUEUE) {
				if (this.bag.length === 0) {
					this.bag = shuffleBag(ORDER, this.random);
				}

				const piece = this.bag.pop();
				if (piece) this.nextQueue.push(piece);
			}
		}

		private spawnNextPiece() {
			this.canHold = true;
			const key = this.nextQueue.shift();
			if (!key) return;

			this.refillQueue();
			this.active = {
				key,
				rotation: 0,
				x: spawnXFor(key),
				y: -2,
			};
			this.cancelPlan();
			this.dropAccumulator = 0;
			this.lockAccumulator = 0;

			if (collides(this.board, this.active)) {
				this.gameOver = true;
				this.active = null;
				if (bridge.autoplayRef.current) {
					bridge.autoplayRef.current = false;
					bridge.setAutoplay(false);
				}
			} else if (bridge.autoplayRef.current) {
				this.requestAutoplayPlan();
			}

			this.syncUi();
		}

		private tryMove(dx: number, dy: number, manual: boolean): boolean {
			if (!this.active) return false;

			const candidate: ActivePiece = {
				...this.active,
				x: this.active.x + dx,
				y: this.active.y + dy,
			};

			if (collides(this.board, candidate)) {
				return false;
			}

			this.active = candidate;

			if (manual && dy > 0) {
				this.score += 1;
			}

			this.lockAccumulator = 0;

			if (manual) {
				this.syncUi();
			}

			return true;
		}

		private tryRotate(direction: 1 | -1, manual: boolean): boolean {
			if (!this.active) return false;

			const candidateRotation = normalizeRotation(
				this.active.rotation + direction,
			);
			const baseCandidate: ActivePiece = {
				...this.active,
				rotation: candidateRotation,
			};
			const kicks = getKicksFor(this.active.key);

			for (const kick of kicks) {
				const candidate: ActivePiece = {
					...baseCandidate,
					x: baseCandidate.x + kick.x,
					y: baseCandidate.y + kick.y,
				};

				if (collides(this.board, candidate)) continue;

				this.active = candidate;
				this.lockAccumulator = 0;
				if (manual) {
					this.syncUi();
				}
				return true;
			}

			return false;
		}

		private hardDrop() {
			if (!this.active || this.paused || this.gameOver) return;

			let traveled = 0;
			while (this.tryMove(0, 1, false)) {
				traveled += 1;
			}

			if (traveled > 0) {
				this.score += traveled * 2;
			}

			this.lockActivePiece();
			this.syncUi();
		}

		private holdPiece(manual: boolean) {
			if (!this.active || !this.canHold || this.paused || this.gameOver) return;

			const currentKey = this.active.key;
			const swapKey = this.hold;
			this.hold = currentKey;
			this.canHold = false;
			this.dropAccumulator = 0;
			this.lockAccumulator = 0;

			if (manual) {
				this.cancelPlan();
			}

			if (swapKey) {
				this.active = {
					key: swapKey,
					rotation: 0,
					x: spawnXFor(swapKey),
					y: -2,
				};

				if (collides(this.board, this.active)) {
					this.gameOver = true;
					this.active = null;
					if (bridge.autoplayRef.current) {
						bridge.autoplayRef.current = false;
						bridge.setAutoplay(false);
					}
				}
			} else {
				const nextKey = this.nextQueue.shift();
				this.refillQueue();
				if (nextKey) {
					this.active = {
						key: nextKey,
						rotation: 0,
						x: spawnXFor(nextKey),
						y: -2,
					};
					if (collides(this.board, this.active)) {
						this.gameOver = true;
						this.active = null;
						if (bridge.autoplayRef.current) {
							bridge.autoplayRef.current = false;
							bridge.setAutoplay(false);
						}
					}
				} else {
					this.active = null;
				}
			}

			this.syncUi();
		}

		private isGrounded(): boolean {
			if (!this.active) return false;
			return collides(this.board, { ...this.active, y: this.active.y + 1 });
		}

		private ghostY(piece: ActivePiece): number {
			let y = piece.y;
			while (!collides(this.board, { ...piece, y: y + 1 })) {
				y += 1;
			}
			return y;
		}

		private lockActivePiece() {
			if (!this.active) return;

			let placedAboveBoard = false;
			const shape = SHAPE_ROTATIONS[this.active.key][this.active.rotation];

			for (let y = 0; y < shape.length; y += 1) {
				for (let x = 0; x < shape[0].length; x += 1) {
					if (!shape[y][x]) continue;
					if (this.active.y + y < 0) {
						placedAboveBoard = true;
					}
				}
			}

			this.board = placePiece(this.board, this.active);
			const clearedState = clearCompletedLines(this.board);
			this.board = clearedState.board;

			if (clearedState.cleared > 0) {
				const points = [0, 100, 300, 500, 800][clearedState.cleared] ?? 0;
				this.score += points * this.level;
				this.lines += clearedState.cleared;
				this.level = 1 + Math.floor(this.lines / 10);
				this.dropInterval = dropIntervalForLevel(this.level);
			}

			this.active = null;
			this.lockAccumulator = 0;
			this.dropAccumulator = 0;

			if (placedAboveBoard) {
				this.gameOver = true;
				if (bridge.autoplayRef.current) {
					bridge.autoplayRef.current = false;
					bridge.setAutoplay(false);
				}
				this.syncUi();
				return;
			}

			this.spawnNextPiece();
		}

		private requestAutoplayPlan() {
			if (
				destroyed ||
				!bridge.autoplayRef.current ||
				!this.active ||
				this.gameOver ||
				this.planInFlight
			) {
				return;
			}

			const gen = ++this.planGeneration;
			this.planInFlight = true;
			const cfg = SPEED_CONFIG[this.speed];

			const request = {
				board: this.board.map((row) => row.slice()),
				active: { ...this.active },
				hold: this.hold,
				canHold: this.canHold,
				nextQueue: this.nextQueue.slice(),
				lookahead: cfg.lookahead,
				beamWidth: cfg.beamWidth,
			};

			void solverClient.planAsync(request).then((plan: TetrisPlan | null) => {
				if (
					destroyed ||
					gen !== this.planGeneration ||
					!bridge.autoplayRef.current ||
					this.gameOver ||
					!this.active
				) {
					return;
				}
				this.planInFlight = false;
				if (plan && plan.moves.length > 0) {
					this.plannedMoves = plan.moves.slice();
				} else {
					this.plannedMoves = ["DROP"];
				}
			});
		}

		private executeSinglePlanMove(step: PlanMove): boolean {
			if (step === "HOLD") {
				this.holdPiece(false);
				return true;
			}
			if (step === "L") {
				return this.tryMove(-1, 0, false);
			}
			if (step === "R") {
				return this.tryMove(1, 0, false);
			}
			if (step === "D") {
				if (this.tryMove(0, 1, false)) {
					this.score += 1;
					return true;
				}
				return false;
			}
			if (step === "CW") {
				return this.tryRotate(1, false);
			}
			if (step === "CCW") {
				return this.tryRotate(-1, false);
			}
			if (step === "DROP") {
				this.hardDrop();
				return true;
			}
			return false;
		}

		private runAutoplayStep(): boolean {
			if (
				!bridge.autoplayRef.current ||
				!this.active ||
				this.paused ||
				this.gameOver
			) {
				return false;
			}

			const step = this.plannedMoves.shift();
			if (!step) return false;

			this.executeSinglePlanMove(step);
			return true;
		}

		private executeFullPlannedPiece(): void {
			if (
				!bridge.autoplayRef.current ||
				!this.active ||
				this.paused ||
				this.gameOver
			) {
				return;
			}

			let guard = 0;
			while (
				this.plannedMoves.length > 0 &&
				this.active &&
				!this.gameOver &&
				guard < 64
			) {
				guard += 1;
				const step = this.plannedMoves.shift();
				if (!step) break;
				this.executeSinglePlanMove(step);
				if (step === "DROP") break;
			}
		}

		redraw() {
			this.drawFrame();
		}

		private drawFrame() {
			if (!this.graphics || !this.titleText || !this.holdLabelText) {
				return;
			}

			const graphics = this.graphics;
			const layout = resolveLayout(
				this.scale.width,
				this.scale.height,
				getCanvasDpr(),
			);

			graphics.clear();
			graphics.fillStyle(0x14171a, 1);
			graphics.fillRect(0, 0, this.scale.width, this.scale.height);

			graphics.fillStyle(0x181b21, 1);
			graphics.fillRect(
				layout.boardX,
				layout.boardY,
				layout.boardWidth,
				layout.boardHeight,
			);
			graphics.lineStyle(Math.max(1.5, layout.dpr * 1.25), 0x2e323a, 1);
			graphics.strokeRect(
				layout.boardX,
				layout.boardY,
				layout.boardWidth,
				layout.boardHeight,
			);

			graphics.lineStyle(1, 0x242830, 0.85);
			for (let column = 1; column < COLS; column += 1) {
				const x = layout.boardX + column * layout.cell;
				graphics.lineBetween(
					x,
					layout.boardY,
					x,
					layout.boardY + layout.boardHeight,
				);
			}
			for (let row = 1; row < ROWS; row += 1) {
				const y = layout.boardY + row * layout.cell;
				graphics.lineBetween(
					layout.boardX,
					y,
					layout.boardX + layout.boardWidth,
					y,
				);
			}

			for (let row = 0; row < ROWS; row += 1) {
				for (let column = 0; column < COLS; column += 1) {
					const piece = this.board[row][column];
					if (!piece) continue;

					this.drawBlock(
						graphics,
						layout.boardX + column * layout.cell,
						layout.boardY + row * layout.cell,
						layout.cell,
						COLORS[piece],
						1,
					);
				}
			}

			if (this.active) {
				const ghostY = this.ghostY(this.active);
				const shape = SHAPE_ROTATIONS[this.active.key][this.active.rotation];

				for (let y = 0; y < shape.length; y += 1) {
					for (let x = 0; x < shape[0].length; x += 1) {
						if (!shape[y][x]) continue;

						const drawX = this.active.x + x;
						const drawGhostY = ghostY + y;
						const drawY = this.active.y + y;

						if (drawGhostY >= 0) {
							this.drawBlock(
								graphics,
								layout.boardX + drawX * layout.cell,
								layout.boardY + drawGhostY * layout.cell,
								layout.cell,
								COLORS[this.active.key],
								0.22,
							);
						}

						if (drawY >= 0) {
							this.drawBlock(
								graphics,
								layout.boardX + drawX * layout.cell,
								layout.boardY + drawY * layout.cell,
								layout.cell,
								COLORS[this.active.key],
								1,
							);
						}
					}
				}
			}

			const panelInset = Math.max(
				Math.round(8 * layout.dpr),
				Math.floor(layout.cell * 0.45),
			);
			const panelCenterX = layout.panelX + layout.panelWidth / 2;
			const holdDividerY =
				layout.panelY + Math.floor(layout.panelHeight * 0.72);
			const queueTitleY = layout.panelY + Math.floor(layout.cell * 0.45);
			const queueItemsY =
				queueTitleY +
				Math.max(
					Math.round(18 * layout.dpr),
					Math.floor(layout.titleSize * 1.8),
				);
			const holdTitleY = holdDividerY + Math.floor(layout.cell * 0.45);
			const holdBoxTop =
				holdTitleY +
				Math.max(
					Math.round(18 * layout.dpr),
					Math.floor(layout.labelSize * 1.8),
				);
			const holdBoxHeight = Math.max(
				layout.previewCell * 2,
				layout.panelY + layout.panelHeight - holdBoxTop - panelInset,
			);

			this.drawPanelCard(
				graphics,
				layout.panelX,
				layout.panelY,
				layout.panelWidth,
				layout.panelHeight,
			);
			graphics.lineStyle(Math.max(1, layout.dpr), 0x2e323a, 1);
			graphics.lineBetween(
				layout.panelX + panelInset,
				holdDividerY,
				layout.panelX + layout.panelWidth - panelInset,
				holdDividerY,
			);

			this.drawQueuePreview(
				graphics,
				panelCenterX,
				queueItemsY,
				holdDividerY - queueItemsY - panelInset,
				layout.previewCell,
				layout.previewCount,
			);
			this.drawHoldPreview(
				graphics,
				panelCenterX,
				holdBoxTop + holdBoxHeight / 2,
				layout.previewCell,
			);

			const labelStyle = {
				fontFamily:
					'"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, sans-serif',
				fontSize: `${layout.titleSize}px`,
				fontStyle: "bold",
				color: "#a5a7ae",
			};

			this.titleText
				.setOrigin(0.5, 0)
				.setPosition(panelCenterX, queueTitleY)
				.setText("NEXT")
				.setStyle(labelStyle);

			this.holdLabelText
				.setOrigin(0.5, 0)
				.setPosition(panelCenterX, holdTitleY)
				.setText("HOLD")
				.setStyle(labelStyle);
		}

		private drawPanelCard(
			graphics: PhaserGraphics,
			x: number,
			y: number,
			width: number,
			height: number,
		) {
			graphics.fillStyle(0x1b1e23, 1);
			graphics.fillRect(x, y, width, height);
			graphics.lineStyle(Math.max(1.5, getCanvasDpr() * 1.25), 0x2e323a, 1);
			graphics.strokeRect(x, y, width, height);
		}

		private drawQueuePreview(
			graphics: PhaserGraphics,
			centerX: number,
			startY: number,
			availableHeight: number,
			cell: number,
			count: number,
		) {
			const items = this.nextQueue.slice(0, count);
			if (items.length === 0) return;
			const slotH = Math.max(
				cell * 2.5,
				Math.floor(availableHeight / items.length),
			);

			items.forEach((key, index) => {
				const slotCenterY = startY + index * slotH + slotH * 0.5;
				this.drawMiniPieceCentered(graphics, centerX, slotCenterY, cell, key);
			});
		}

		private drawHoldPreview(
			graphics: PhaserGraphics,
			centerX: number,
			centerY: number,
			cell: number,
		) {
			if (!this.hold) return;
			this.drawMiniPieceCentered(graphics, centerX, centerY, cell, this.hold);
		}

		private drawMiniPieceCentered(
			graphics: PhaserGraphics,
			centerX: number,
			centerY: number,
			cell: number,
			key: PieceKey,
		) {
			const shape = SHAPE_ROTATIONS[key][0];
			let minR = shape.length;
			let maxR = -1;
			let minC = shape[0].length;
			let maxC = -1;

			for (let r = 0; r < shape.length; r += 1) {
				for (let c = 0; c < shape[0].length; c += 1) {
					if (!shape[r][c]) continue;
					if (r < minR) minR = r;
					if (r > maxR) maxR = r;
					if (c < minC) minC = c;
					if (c > maxC) maxC = c;
				}
			}
			if (maxR < minR || maxC < minC) return;

			const tightW = (maxC - minC + 1) * cell;
			const tightH = (maxR - minR + 1) * cell;
			const originX = Math.round(centerX - tightW / 2);
			const originY = Math.round(centerY - tightH / 2);

			for (let r = minR; r <= maxR; r += 1) {
				for (let c = minC; c <= maxC; c += 1) {
					if (!shape[r][c]) continue;
					this.drawBlock(
						graphics,
						originX + (c - minC) * cell,
						originY + (r - minR) * cell,
						cell,
						COLORS[key],
						1,
					);
				}
			}
		}

		private drawBlock(
			graphics: PhaserGraphics,
			x: number,
			y: number,
			size: number,
			color: number,
			alpha: number,
		) {
			const inset = Math.max(1, Math.floor(size * 0.08));
			const radius = Math.max(1, Math.floor(size * 0.06));

			graphics.fillStyle(color, alpha);
			graphics.fillRoundedRect(
				x + inset,
				y + inset,
				size - inset * 2,
				size - inset * 2,
				radius,
			);
			graphics.lineStyle(
				Math.max(1, size * 0.08),
				adjustColor(color, 52),
				alpha,
			);
			graphics.lineBetween(x + inset, y + inset, x + size - inset, y + inset);
			graphics.lineBetween(x + inset, y + inset, x + inset, y + size - inset);
			graphics.lineStyle(
				Math.max(1, size * 0.08),
				adjustColor(color, -76),
				alpha,
			);
			graphics.lineBetween(
				x + inset,
				y + size - inset,
				x + size - inset,
				y + size - inset,
			);
			graphics.lineBetween(
				x + size - inset,
				y + inset,
				x + size - inset,
				y + size - inset,
			);
		}
	}

	host.innerHTML = "";
	const initialSize = measureHostMetrics(host);
	const tetrisScene = new TetrisScene();
	activeScene = tetrisScene;

	game = new PhaserLib.Game({
		type: PhaserLib.CANVAS,
		parent: host,
		width: initialSize.pixelWidth,
		height: initialSize.pixelHeight,
		scene: tetrisScene as PhaserScene,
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
			activeScene?.redraw();
		},
	});

	return () => {
		destroyed = true;
		solverClient.destroy();
		bridge.controlsRef.current = null;
		removeInputListeners?.();
		removeInputListeners = null;
		resizeHandle?.destroy();
		resizeHandle = null;
		activeScene = null;

		if (game) {
			game.destroy(true);
			game = null;
		}
	};
}

export default function Tetris() {
	const hostRef = useRef<HTMLDivElement | null>(null);
	const controlsRef = useRef<TetrisControls | null>(null);
	const autoplayRef = useRef(false);
	const repeatTimeoutRef = useRef<number | null>(null);
	const repeatIntervalRef = useRef<number | null>(null);
	const stageGestureRef = useRef<{
		id: number;
		startX: number;
		startY: number;
		lastStepX: number;
		moved: boolean;
		dropped: boolean;
	} | null>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "error">(
		"loading",
	);
	const [autoplay, setAutoplay] = useState(false);
	const [uiState, setUiState] = useState<UiState>(EMPTY_UI_STATE);

	const applyAutoplay = (next: boolean) => {
		autoplayRef.current = next;
		setAutoplay(next);
		setUiState((current) => ({ ...current, autoplay: next }));
	};

	const stopHoldRepeat = () => {
		if (repeatTimeoutRef.current !== null) {
			window.clearTimeout(repeatTimeoutRef.current);
			repeatTimeoutRef.current = null;
		}
		if (repeatIntervalRef.current !== null) {
			window.clearInterval(repeatIntervalRef.current);
			repeatIntervalRef.current = null;
		}
	};

	const startHoldRepeat = (action: () => void) => {
		stopHoldRepeat();
		action();
		repeatTimeoutRef.current = window.setTimeout(() => {
			repeatIntervalRef.current = window.setInterval(action, 85);
		}, 160);
	};

	useEffect(() => {
		return () => {
			stopHoldRepeat();
		};
	}, []);

	useEffect(() => {
		autoplayRef.current = autoplay;
	}, [autoplay]);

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
					gameId: "tetris",
					signal: controller.signal,
				});

				if (cancelled || controller.signal.aborted || !hostRef.current) return;

				cleanup = mountTetris(hostRef.current, PhaserLib, {
					autoplayRef,
					controlsRef,
					onReady: () => {
						if (!cancelled) setStatus("ready");
					},
					onUiState: (next) => {
						if (!cancelled) setUiState(next);
					},
					setAutoplay: (next) => {
						if (!cancelled) applyAutoplay(next);
					},
				});
			} catch (error) {
				if (cancelled || controller.signal.aborted) return;
				console.error("Unable to initialize Tetris:", error);
				setStatus("error");
			}
		})();

		return () => {
			cancelled = true;
			controller.abort();
			cleanup?.();
		};
	}, []);

	const handleStagePointerDown = (
		event: React.PointerEvent<HTMLDivElement>,
	) => {
		if (event.pointerType === "mouse") return;
		stageGestureRef.current = {
			id: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			lastStepX: event.clientX,
			moved: false,
			dropped: false,
		};
	};

	const handleStagePointerMove = (
		event: React.PointerEvent<HTMLDivElement>,
	) => {
		const g = stageGestureRef.current;
		if (!g || g.id !== event.pointerId || g.dropped) return;
		const dxFromStep = event.clientX - g.lastStepX;
		const dyTotal = event.clientY - g.startY;

		if (Math.abs(dxFromStep) >= 24) {
			const dir = dxFromStep < 0 ? -1 : 1;
			if (dir < 0) controlsRef.current?.moveLeft();
			else controlsRef.current?.moveRight();
			g.lastStepX = event.clientX;
			g.moved = true;
			return;
		}

		if (dyTotal >= 64 && Math.abs(event.clientX - g.startX) < 40) {
			controlsRef.current?.hardDrop();
			g.moved = true;
			g.dropped = true;
		}
	};

	const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
		const g = stageGestureRef.current;
		if (!g || g.id !== event.pointerId) return;
		stageGestureRef.current = null;
		if (!g.moved) {
			const dist = Math.hypot(
				event.clientX - g.startX,
				event.clientY - g.startY,
			);
			if (dist < 14) {
				controlsRef.current?.rotate();
			}
		}
	};

	const handleStagePointerCancel = (
		event: React.PointerEvent<HTMLDivElement>,
	) => {
		if (stageGestureRef.current?.id === event.pointerId) {
			stageGestureRef.current = null;
		}
	};

	const topBtnClass =
		"inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium leading-none text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[760px]:h-9 @[760px]:px-3";

	return (
		<div className="@container flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat">
			{/* Single unified DevBlog Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg px-3 py-2 @[760px]:px-5">
				<div className="flex flex-col gap-2 @[760px]:flex-row @[760px]:items-center @[760px]:justify-between">
					{/* Live stats */}
					<div className="flex items-center justify-between gap-3 text-xs @[760px]:justify-start @[760px]:gap-5">
						<div className="flex items-center gap-4 tabular-nums">
							<span className="text-zinc-400">
								Score{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.score}
								</strong>
							</span>
							<span className="text-zinc-400">
								Lines{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.lines}
								</strong>
							</span>
							<span className="text-zinc-400">
								Level{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.level}
								</strong>
							</span>
						</div>

						{uiState.gameOver || uiState.paused || autoplay ? (
							<span
								className={`rounded-md px-2 py-0.5 text-[11px] font-medium @[760px]:hidden ${
									uiState.gameOver
										? "bg-rose-500/15 text-rose-300"
										: uiState.paused
											? "bg-amber-400/15 text-amber-200"
											: "bg-purpleContrast/20 text-[#c8c0ff]"
								}`}
							>
								{uiState.gameOver
									? "Game Over"
									: uiState.paused
										? "Paused"
										: "Auto"}
							</span>
						) : null}
					</div>

					{/* Action buttons: 5-col grid on mobile, compact row on desktop */}
					<div className="grid grid-cols-5 gap-1.5 @[760px]:flex @[760px]:items-center">
						<button
							type="button"
							aria-pressed={autoplay}
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.toggleAutoplay();
							}}
							className={
								autoplay
									? "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/20 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/28 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[760px]:h-9 @[760px]:px-3"
									: topBtnClass
							}
						>
							<FaRobot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>{autoplay ? "Auto On" : "Auto"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.cycleSpeed();
							}}
							aria-label={`Autoplay speed: ${uiState.speed}`}
							title="Cycle autoplay speed"
							className={topBtnClass}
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
								controlsRef.current?.togglePause();
							}}
							className={
								uiState.paused
									? "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-2.5 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[760px]:h-9 @[760px]:px-3"
									: topBtnClass
							}
						>
							{uiState.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span className="hidden @[440px]:inline">
								{uiState.paused ? "Resume" : "Pause"}
							</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.holdPiece();
							}}
							className={topBtnClass}
						>
							<FaBoxArchive className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span className="hidden @[440px]:inline">Hold</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.reset();
							}}
							className={topBtnClass}
						>
							<FaArrowRotateRight
								className="h-3 w-3 shrink-0"
								aria-hidden="true"
							/>
							<span className="hidden @[440px]:inline">Reset</span>
						</button>
					</div>
				</div>
			</div>

			{/* Phaser Board & Preview Stage */}
			<div
				onPointerDown={handleStagePointerDown}
				onPointerMove={handleStagePointerMove}
				onPointerUp={handleStagePointerUp}
				onPointerCancel={handleStagePointerCancel}
				className="relative min-h-0 flex-1 touch-none overflow-hidden bg-darkBg"
			>
				<div ref={hostRef} className="absolute inset-0 overflow-hidden" />

				{(uiState.paused || uiState.gameOver) && status === "ready" ? (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/70 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[260px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								{uiState.gameOver ? "Game Over" : "Paused"}
							</h3>
							<p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
								Score {uiState.score} · Lines {uiState.lines} · Lv{" "}
								{uiState.level}
							</p>
							<button
								type="button"
								onClick={() => {
									if (uiState.gameOver) controlsRef.current?.reset();
									else controlsRef.current?.togglePause();
								}}
								className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
							>
								{uiState.gameOver ? (
									<>
										<FaArrowRotateRight
											className="h-3.5 w-3.5"
											aria-hidden="true"
										/>
										<span>Play Again</span>
									</>
								) : (
									<>
										<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
										<span>Resume</span>
									</>
								)}
							</button>
						</div>
					</div>
				) : null}

				{status === "loading" ? (
					<div className="absolute inset-0 grid place-items-center bg-darkBg/80 px-6 text-center text-sm text-zinc-400">
						Loading Tetris...
					</div>
				) : null}

				{status === "error" ? (
					<div
						role="alert"
						className="absolute inset-0 grid place-items-center bg-darkBg/85 px-6 text-center text-sm text-rose-300"
					>
						Unable to initialize Tetris.
					</div>
				) : null}
			</div>

			{/* Desktop quiet shortcut bar */}
			<div className="hidden shrink-0 border-t border-zinc-800 bg-lessDarkBg px-5 py-2 text-center text-xs text-zinc-500 @[760px]:block">
				<span className="font-mono text-zinc-400">WASD / Arrows</span> move &amp;
				rotate · <span className="font-mono text-zinc-400">Z / Q</span> ccw ·{" "}
				<span className="font-mono text-zinc-400">Space</span> hard drop ·{" "}
				<span className="font-mono text-zinc-400">C</span> hold ·{" "}
				<span className="font-mono text-zinc-400">P</span> pause
			</div>

			{/* Mobile tactile arcade controls */}
			<div className="shrink-0 border-t border-zinc-800 bg-lessDarkBg px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] @[760px]:hidden">
				<div className="mx-auto grid max-w-[440px] grid-cols-5 gap-1.5">
					<button
						type="button"
						aria-label="Move left"
						onPointerDown={(event) => {
							event.preventDefault();
							event.currentTarget.setPointerCapture(event.pointerId);
							startHoldRepeat(() => controlsRef.current?.moveLeft());
						}}
						onPointerUp={stopHoldRepeat}
						onPointerCancel={stopHoldRepeat}
						className="flex h-12 items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg text-wheat transition-colors active:bg-greyBg touch-manipulation"
					>
						<FaChevronLeft className="h-4 w-4" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Move right"
						onPointerDown={(event) => {
							event.preventDefault();
							event.currentTarget.setPointerCapture(event.pointerId);
							startHoldRepeat(() => controlsRef.current?.moveRight());
						}}
						onPointerUp={stopHoldRepeat}
						onPointerCancel={stopHoldRepeat}
						className="flex h-12 items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg text-wheat transition-colors active:bg-greyBg touch-manipulation"
					>
						<FaChevronRight className="h-4 w-4" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Rotate piece"
						onPointerDown={(event) => {
							event.preventDefault();
							controlsRef.current?.rotate();
						}}
						className="flex h-12 items-center justify-center rounded-[10px] border border-purpleContrast/70 bg-purpleContrast/25 text-wheat transition-colors active:bg-purpleContrast/40 touch-manipulation"
					>
						<FaRotateRight className="h-4 w-4" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Soft drop"
						onPointerDown={(event) => {
							event.preventDefault();
							event.currentTarget.setPointerCapture(event.pointerId);
							controlsRef.current?.setSoftDrop(true);
						}}
						onPointerUp={() => controlsRef.current?.setSoftDrop(false)}
						onPointerCancel={() => controlsRef.current?.setSoftDrop(false)}
						className="flex h-12 items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg text-wheat transition-colors active:bg-greyBg touch-manipulation"
					>
						<FaChevronDown className="h-4 w-4" aria-hidden="true" />
					</button>
					<button
						type="button"
						aria-label="Hard drop"
						onPointerDown={(event) => {
							event.preventDefault();
							controlsRef.current?.hardDrop();
						}}
						className="flex h-12 items-center justify-center rounded-[10px] border border-[#a99bff]/50 bg-[#a99bff]/15 text-[#d4cdff] transition-colors active:bg-[#a99bff]/30 touch-manipulation"
					>
						<FaAnglesDown className="h-4 w-4" aria-hidden="true" />
					</button>
				</div>
			</div>
		</div>
	);
}
