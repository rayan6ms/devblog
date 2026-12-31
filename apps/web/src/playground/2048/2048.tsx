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

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserGraphics = import("phaser").GameObjects.Graphics;
type PhaserText = import("phaser").GameObjects.Text;
type PhaserContainer = import("phaser").GameObjects.Container;

type SpeedMode = "Slow" | "Normal" | "Fast";
type Dir = 0 | 1 | 2 | 3;
type Grid = number[][];
type PackedBoard = bigint;

type MoveTransition = {
	fromRow: number;
	fromCol: number;
	toRow: number;
	toCol: number;
	exp: number;
	merged: boolean;
};

type SpawnTile = {
	row: number;
	col: number;
	exp: number;
};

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
	justReached2048: boolean;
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

type SolverCacheEntry = {
	generation: number;
	depth: number;
	isPlayerTurn: boolean;
	value: number;
};

type SearchContext = {
	deadline: number;
	generation: number;
};

type PackedMoveResult = {
	board: PackedBoard;
	gained: number;
	moved: boolean;
};

type OrderedPackedMove = PackedMoveResult & {
	dir: Dir;
	heuristic: number;
};

type AutoplaySolver = {
	findBestMove: (grid: Grid, budgetMs: number) => Dir | null;
};

const BOARD_SIZE = 4;
const SPAWN_FOUR_CHANCE = 0.1;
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
	justReached2048: false,
};

const SPEED_SETTINGS: Record<
	SpeedMode,
	{ animationMs: number; autoplayMs: number; searchBudgetMs: number }
> = {
	Slow: { animationMs: 220, autoplayMs: 260, searchBudgetMs: 96 },
	Normal: { animationMs: 140, autoplayMs: 125, searchBudgetMs: 44 },
	Fast: { animationMs: 90, autoplayMs: 56, searchBudgetMs: 20 },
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
};

const CELL_MASK = 0xfn;
const ROW_TABLE_SIZE = 1 << 16;
const ROW_MOVE_LEFT = new Uint16Array(ROW_TABLE_SIZE);
const ROW_MOVE_RIGHT = new Uint16Array(ROW_TABLE_SIZE);
const ROW_GAIN_LEFT = new Float64Array(ROW_TABLE_SIZE);
const ROW_GAIN_RIGHT = new Float64Array(ROW_TABLE_SIZE);
const ROW_EMPTY_COUNT = new Uint8Array(ROW_TABLE_SIZE);
const SOLVER_CACHE_LIMIT = 250_000;
const SNAKE_PATHS = [
	[0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12],
	[3, 2, 1, 0, 4, 5, 6, 7, 11, 10, 9, 8, 12, 13, 14, 15],
	[12, 13, 14, 15, 11, 10, 9, 8, 4, 5, 6, 7, 3, 2, 1, 0],
	[15, 14, 13, 12, 8, 9, 10, 11, 7, 6, 5, 4, 0, 1, 2, 3],
] as const;

initializeSolverTables();

function emptyGrid(): Grid {
	return Array.from({ length: BOARD_SIZE }, () =>
		Array.from({ length: BOARD_SIZE }, () => 0),
	);
}

function cloneGrid(grid: Grid): Grid {
	return grid.map((row) => row.slice());
}

function valueFromExp(exp: number): number {
	return exp === 0 ? 0 : 2 ** exp;
}

function maxExp(grid: Grid): number {
	let best = 0;
	for (const row of grid) {
		for (const cell of row) {
			if (cell > best) best = cell;
		}
	}
	return best;
}

function maxTile(grid: Grid): number {
	return valueFromExp(maxExp(grid));
}

function getEmptyCells(grid: Grid): Array<{ row: number; col: number }> {
	const cells: Array<{ row: number; col: number }> = [];
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			if (grid[row][col] === 0) cells.push({ row, col });
		}
	}
	return cells;
}

function hasMovesAvailable(grid: Grid): boolean {
	if (getEmptyCells(grid).length > 0) return true;

	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const current = grid[row][col];
			if (
				(row + 1 < BOARD_SIZE && grid[row + 1][col] === current) ||
				(col + 1 < BOARD_SIZE && grid[row][col + 1] === current)
			) {
				return true;
			}
		}
	}

	return false;
}

function rotateLeft(grid: Grid): Grid {
	const rotated = emptyGrid();
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			rotated[BOARD_SIZE - col - 1][row] = grid[row][col];
		}
	}
	return rotated;
}

function rotateTransition(transition: MoveTransition, turns: number): MoveTransition {
	let { fromRow, fromCol, toRow, toCol } = transition;
	for (let turn = 0; turn < turns; turn += 1) {
		const nextFromRow = BOARD_SIZE - fromCol - 1;
		const nextFromCol = fromRow;
		const nextToRow = BOARD_SIZE - toCol - 1;
		const nextToCol = toRow;
		fromRow = nextFromRow;
		fromCol = nextFromCol;
		toRow = nextToRow;
		toCol = nextToCol;
	}
	return { ...transition, fromRow, fromCol, toRow, toCol };
}

function applyMoveLeft(grid: Grid): {
	grid: Grid;
	moved: boolean;
	transitions: MoveTransition[];
	gained: number;
} {
	const nextGrid = emptyGrid();
	const transitions: MoveTransition[] = [];
	let moved = false;
	let gained = 0;

	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const tiles: Array<{ exp: number; fromCol: number }> = [];
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const exp = grid[row][col];
			if (exp > 0) tiles.push({ exp, fromCol: col });
		}

		let writeCol = 0;
		for (let index = 0; index < tiles.length; index += 1) {
			const current = tiles[index];
			const next = tiles[index + 1];

			if (next && next.exp === current.exp) {
				const mergedExp = current.exp + 1;
				nextGrid[row][writeCol] = mergedExp;
				gained += valueFromExp(mergedExp);
				moved =
					moved || current.fromCol !== writeCol || next.fromCol !== writeCol;
				transitions.push({
					fromRow: row,
					fromCol: current.fromCol,
					toRow: row,
					toCol: writeCol,
					exp: current.exp,
					merged: true,
				});
				transitions.push({
					fromRow: row,
					fromCol: next.fromCol,
					toRow: row,
					toCol: writeCol,
					exp: next.exp,
					merged: true,
				});
				writeCol += 1;
				index += 1;
				continue;
			}

			nextGrid[row][writeCol] = current.exp;
			moved = moved || current.fromCol !== writeCol;
			transitions.push({
				fromRow: row,
				fromCol: current.fromCol,
				toRow: row,
				toCol: writeCol,
				exp: current.exp,
				merged: false,
			});
			writeCol += 1;
		}
	}

	return { grid: nextGrid, moved, transitions, gained };
}

function applyMove(grid: Grid, dir: Dir): {
	grid: Grid;
	moved: boolean;
	transitions: MoveTransition[];
	gained: number;
} {
	let rotated = cloneGrid(grid);
	for (let turn = 0; turn < dir; turn += 1) {
		rotated = rotateLeft(rotated);
	}

	const moved = applyMoveLeft(rotated);
	let restored = moved.grid;
	for (let turn = 0; turn < (4 - dir) % 4; turn += 1) {
		restored = rotateLeft(restored);
	}

	return {
		grid: restored,
		moved: moved.moved,
		gained: moved.gained,
		transitions: moved.transitions.map((transition) =>
			rotateTransition(transition, (4 - dir) % 4),
		),
	};
}

function addRandomTile(grid: Grid): SpawnTile | null {
	const emptyCells = getEmptyCells(grid);
	if (emptyCells.length === 0) return null;

	const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
	const exp = Math.random() < SPAWN_FOUR_CHANCE ? 2 : 1;
	grid[cell.row][cell.col] = exp;
	return { row: cell.row, col: cell.col, exp };
}

function reverseRow(row: number): number {
	return (
		((row & 0x000f) << 12) |
		((row & 0x00f0) << 4) |
		((row & 0x0f00) >> 4) |
		((row & 0xf000) >> 12)
	);
}

function initializeSolverTables(): void {
	for (let row = 0; row < ROW_TABLE_SIZE; row += 1) {
		const cells = [
			row & 0x000f,
			(row >> 4) & 0x000f,
			(row >> 8) & 0x000f,
			(row >> 12) & 0x000f,
		];
		ROW_EMPTY_COUNT[row] = cells.reduce(
			(total, cell) => total + (cell === 0 ? 1 : 0),
			0,
		);

		const compacted = cells.filter((cell) => cell !== 0);
		const nextRow = [0, 0, 0, 0];
		let gained = 0;
		let writeIndex = 0;

		for (let index = 0; index < compacted.length; index += 1) {
			const current = compacted[index];
			const next = compacted[index + 1];
			if (next !== undefined && next === current) {
				const merged = current + 1;
				nextRow[writeIndex] = merged;
				gained += valueFromExp(merged);
				writeIndex += 1;
				index += 1;
				continue;
			}
			nextRow[writeIndex] = current;
			writeIndex += 1;
		}

		const packedLeft =
			nextRow[0] |
			(nextRow[1] << 4) |
			(nextRow[2] << 8) |
			(nextRow[3] << 12);
		ROW_MOVE_LEFT[row] = packedLeft;
		ROW_GAIN_LEFT[row] = gained;

		const reversed = reverseRow(row);
		const reversedCompacted = [
			reversed & 0x000f,
			(reversed >> 4) & 0x000f,
			(reversed >> 8) & 0x000f,
			(reversed >> 12) & 0x000f,
		].filter((cell) => cell !== 0);
		const nextRight = [0, 0, 0, 0];
		let rightGain = 0;
		let rightIndex = 0;
		for (let index = 0; index < reversedCompacted.length; index += 1) {
			const current = reversedCompacted[index];
			const next = reversedCompacted[index + 1];
			if (next !== undefined && next === current) {
				const merged = current + 1;
				nextRight[rightIndex] = merged;
				rightGain += valueFromExp(merged);
				rightIndex += 1;
				index += 1;
				continue;
			}
			nextRight[rightIndex] = current;
			rightIndex += 1;
		}
		const packedRight = reverseRow(
			nextRight[0] |
				(nextRight[1] << 4) |
				(nextRight[2] << 8) |
				(nextRight[3] << 12),
		);
		ROW_MOVE_RIGHT[row] = packedRight;
		ROW_GAIN_RIGHT[row] = rightGain;
	}
}

function packGrid(grid: Grid): PackedBoard {
	let board = 0n;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const shift = BigInt((row * BOARD_SIZE + col) * 4);
			board |= BigInt(grid[row][col]) << shift;
		}
	}
	return board;
}

function extractPackedRow(board: PackedBoard, rowIndex: number): number {
	return Number((board >> BigInt(rowIndex * 16)) & 0xffffn);
}

function transposePackedBoard(board: PackedBoard): PackedBoard {
	let transposed = 0n;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const sourceShift = BigInt((row * BOARD_SIZE + col) * 4);
			const targetShift = BigInt((col * BOARD_SIZE + row) * 4);
			transposed |= ((board >> sourceShift) & CELL_MASK) << targetShift;
		}
	}
	return transposed;
}

function movePackedLeft(board: PackedBoard): PackedMoveResult {
	let nextBoard = 0n;
	let gained = 0;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const sourceRow = extractPackedRow(board, row);
		nextBoard |= BigInt(ROW_MOVE_LEFT[sourceRow]) << BigInt(row * 16);
		gained += ROW_GAIN_LEFT[sourceRow];
	}
	return { board: nextBoard, gained, moved: nextBoard !== board };
}

function movePackedRight(board: PackedBoard): PackedMoveResult {
	let nextBoard = 0n;
	let gained = 0;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const sourceRow = extractPackedRow(board, row);
		nextBoard |= BigInt(ROW_MOVE_RIGHT[sourceRow]) << BigInt(row * 16);
		gained += ROW_GAIN_RIGHT[sourceRow];
	}
	return { board: nextBoard, gained, moved: nextBoard !== board };
}

function movePacked(board: PackedBoard, dir: Dir): PackedMoveResult {
	if (dir === 0) return movePackedLeft(board);
	if (dir === 2) return movePackedRight(board);

	const transposed = transposePackedBoard(board);
	const shifted = dir === 1 ? movePackedLeft(transposed) : movePackedRight(transposed);
	return {
		board: transposePackedBoard(shifted.board),
		gained: shifted.gained,
		moved: shifted.moved,
	};
}

function countPackedEmpties(board: PackedBoard): number {
	return (
		ROW_EMPTY_COUNT[extractPackedRow(board, 0)] +
		ROW_EMPTY_COUNT[extractPackedRow(board, 1)] +
		ROW_EMPTY_COUNT[extractPackedRow(board, 2)] +
		ROW_EMPTY_COUNT[extractPackedRow(board, 3)]
	);
}

function hasPackedMoves(board: PackedBoard): boolean {
	if (countPackedEmpties(board) > 0) return true;
	return (
		movePackedLeft(board).moved ||
		movePackedRight(board).moved ||
		movePacked(board, 1).moved ||
		movePacked(board, 3).moved
	);
}

function evaluatePackedBoard(board: PackedBoard): number {
	const cells = Array.from({ length: 16 }, () => 0);
	const values = Array.from({ length: 16 }, () => 0);
	let emptyCount = 0;
	let highestExp = 0;

	for (let index = 0; index < 16; index += 1) {
		const exp = Number((board >> BigInt(index * 4)) & CELL_MASK);
		cells[index] = exp;
		values[index] = valueFromExp(exp);
		if (exp === 0) emptyCount += 1;
		if (exp > highestExp) highestExp = exp;
	}

	let smoothness = 0;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const index = row * BOARD_SIZE + col;
			const value = cells[index];
			if (value === 0) continue;

			for (let nextCol = col + 1; nextCol < BOARD_SIZE; nextCol += 1) {
				const rightValue = cells[row * BOARD_SIZE + nextCol];
				if (rightValue !== 0) {
					smoothness -= Math.abs(value - rightValue);
					break;
				}
			}

			for (let nextRow = row + 1; nextRow < BOARD_SIZE; nextRow += 1) {
				const belowValue = cells[nextRow * BOARD_SIZE + col];
				if (belowValue !== 0) {
					smoothness -= Math.abs(value - belowValue);
					break;
				}
			}
		}
	}

	let monotonicity = 0;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		let descending = 0;
		let ascending = 0;
		for (let col = 0; col < BOARD_SIZE - 1; col += 1) {
			const current = cells[row * BOARD_SIZE + col];
			const next = cells[row * BOARD_SIZE + col + 1];
			if (current > next) descending += current - next;
			else if (next > current) ascending += next - current;
		}
		monotonicity += Math.max(descending, ascending);
	}

	for (let col = 0; col < BOARD_SIZE; col += 1) {
		let descending = 0;
		let ascending = 0;
		for (let row = 0; row < BOARD_SIZE - 1; row += 1) {
			const current = cells[row * BOARD_SIZE + col];
			const next = cells[(row + 1) * BOARD_SIZE + col];
			if (current > next) descending += current - next;
			else if (next > current) ascending += next - current;
		}
		monotonicity += Math.max(descending, ascending);
	}

	const cornerValues = [values[0], values[3], values[12], values[15]];
	let anchorIndex = 0;
	for (let index = 1; index < cornerValues.length; index += 1) {
		if (cornerValues[index] > cornerValues[anchorIndex]) {
			anchorIndex = index;
		}
	}
	const highestCornerValue = Math.max(...cornerValues);
	const highestInCorner = highestCornerValue === valueFromExp(highestExp);
	const snakePath = SNAKE_PATHS[anchorIndex];

	let gradientScore = 0;
	let snakeMonotonicity = 0;
	for (let index = 0; index < snakePath.length; index += 1) {
		const currentIndex = snakePath[index];
		gradientScore += values[currentIndex] * (snakePath.length - index);
		if (index + 1 < snakePath.length) {
			const nextIndex = snakePath[index + 1];
			if (cells[currentIndex] < cells[nextIndex]) {
				snakeMonotonicity -= cells[nextIndex] - cells[currentIndex];
			}
		}
	}

	return (
		smoothness * 0.45 +
		monotonicity * 5.4 +
		Math.log(emptyCount + 1) * 18 +
		highestExp * 3 +
		snakeMonotonicity * 16 +
		gradientScore * 0.0042 +
		(highestInCorner ? highestCornerValue * 0.55 : -valueFromExp(highestExp) * 0.45)
	);
}

function orderPackedMoves(board: PackedBoard): OrderedPackedMove[] {
	const moves: OrderedPackedMove[] = [];
	for (const dir of [0, 1, 2, 3] as const) {
		const result = movePacked(board, dir);
		if (!result.moved) continue;
		moves.push({
			...result,
			dir,
			heuristic:
				evaluatePackedBoard(result.board) +
				result.gained * 0.08 +
				countPackedEmpties(result.board) * 7,
		});
	}
	return moves.sort((left, right) => right.heuristic - left.heuristic);
}

function createAutoplaySolver(): AutoplaySolver {
	const cache = new Map<bigint, SolverCacheEntry>();
	let generation = 0;

	const makeCacheKey = (board: PackedBoard, isPlayerTurn: boolean) =>
		(board << 1n) | (isPlayerTurn ? 1n : 0n);

	const expectimax = (
		board: PackedBoard,
		depth: number,
		isPlayerTurn: boolean,
		probability: number,
		context: SearchContext,
	): number => {
		if (
			depth <= 0 ||
			probability < 0.00004 ||
			!hasPackedMoves(board) ||
			performance.now() >= context.deadline
		) {
			return evaluatePackedBoard(board);
		}

		const cacheKey = makeCacheKey(board, isPlayerTurn);
		const cached = cache.get(cacheKey);
		if (
			cached &&
			cached.generation === context.generation &&
			cached.isPlayerTurn === isPlayerTurn &&
			cached.depth >= depth
		) {
			return cached.value;
		}

		let resolved = evaluatePackedBoard(board);

		if (isPlayerTurn) {
			let best = -Infinity;
			const moves = orderPackedMoves(board);
			for (const move of moves) {
				if (performance.now() >= context.deadline) break;
				const value = expectimax(
					move.board,
					depth - 1,
					false,
					probability,
					context,
				);
				if (value > best) best = value;
			}
			if (best !== -Infinity) resolved = best;
		} else {
			const emptyIndices: number[] = [];
			for (let index = 0; index < 16; index += 1) {
				if (((board >> BigInt(index * 4)) & CELL_MASK) === 0n) {
					emptyIndices.push(index);
				}
			}

			if (emptyIndices.length > 0) {
				let total = 0;
				let completed = 0;
				const cellWeight = 1 / emptyIndices.length;
				for (const index of emptyIndices) {
					if (performance.now() >= context.deadline) break;
					const shift = BigInt(index * 4);
					const boardWithTwo = board | (1n << shift);
					const boardWithFour = board | (2n << shift);
					total +=
						cellWeight *
						(0.9 *
							expectimax(
								boardWithTwo,
								depth - 1,
								true,
								probability * 0.9 * cellWeight,
								context,
							) +
							0.1 *
								expectimax(
									boardWithFour,
									depth - 1,
									true,
									probability * 0.1 * cellWeight,
									context,
								));
					completed += 1;
				}
				if (completed === emptyIndices.length) resolved = total;
			}
		}

		cache.set(cacheKey, {
			generation: context.generation,
			depth,
			isPlayerTurn,
			value: resolved,
		});
		return resolved;
	};

	const startingDepthForBoard = (board: PackedBoard): number => {
		const emptyCount = countPackedEmpties(board);
		if (emptyCount >= 8) return 4;
		if (emptyCount >= 6) return 5;
		if (emptyCount >= 4) return 6;
		if (emptyCount >= 2) return 7;
		return 8;
	};

	return {
		findBestMove(grid: Grid, budgetMs: number): Dir | null {
			const board = packGrid(grid);
			const orderedMoves = orderPackedMoves(board);
			if (orderedMoves.length === 0) return null;

			generation += 1;
			if (cache.size > SOLVER_CACHE_LIMIT) cache.clear();

			const context: SearchContext = {
				deadline: performance.now() + budgetMs,
				generation,
			};

			let bestMove = orderedMoves[0]?.dir ?? null;
			let principalVariation = orderedMoves;
			let depth = startingDepthForBoard(board);

			while (performance.now() < context.deadline - 1 && depth <= 10) {
				let completedDepth = true;
				let depthBestMove = bestMove;
				let depthBestScore = -Infinity;
				const depthScores = new Map<Dir, number>();

				for (const move of principalVariation) {
					if (performance.now() >= context.deadline) {
						completedDepth = false;
						break;
					}
					const score =
						expectimax(move.board, depth - 1, false, 1, context) +
						move.gained * 0.04;
					depthScores.set(move.dir, score);
					if (score > depthBestScore) {
						depthBestScore = score;
						depthBestMove = move.dir;
					}
				}

				if (completedDepth && depthBestMove !== null) {
					bestMove = depthBestMove;
					principalVariation = [...principalVariation].sort(
						(left, right) =>
							(depthScores.get(right.dir) ?? right.heuristic) -
							(depthScores.get(left.dir) ?? left.heuristic),
					);
				}

				depth += 1;
			}

			return bestMove;
		},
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

function mount2048(host: HTMLDivElement, PhaserLib: PhaserModule, bridge: Bridge) {
	let game: PhaserGame | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let graphics: PhaserGraphics | null = null;
	let tileViews: TileView[] = [];
	let sceneRef: PhaserScene | null = null;
	let canvasEl: HTMLCanvasElement | null = null;
	let activeSwipe: { id: number; x: number; y: number } | null = null;
	const solver = createAutoplaySolver();

	const state: RuntimeState = {
		grid: emptyGrid(),
		score: 0,
		best: 0,
		moves: 0,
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
		bridge.onUiState({
			score: state.score,
			best: state.best,
			moves: state.moves,
			maxTile: maxTile(displayGrid),
			autoplay: state.autoplay,
			speed: state.speed,
			status: state.over ? "over" : state.won ? "won" : "playing",
			canUndo: Boolean(state.undo) && state.animation === null,
			justReached2048:
				state.won && !state.over && state.bannerUntil > performance.now(),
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

	const beginNewGame = () => {
		state.grid = emptyGrid();
		state.score = 0;
		state.moves = 0;
		state.won = false;
		state.over = false;
		state.animation = null;
		state.undo = null;
		state.bannerText = "";
		state.bannerUntil = 0;
		state.nextAutoAt = performance.now();
		resetMergePulse();
		addRandomTile(state.grid);
		addRandomTile(state.grid);
		syncUi();
	};

	const cycleSpeed = () => {
		state.speed =
			state.speed === "Slow"
				? "Normal"
				: state.speed === "Normal"
					? "Fast"
					: "Slow";
		syncUi();
	};

	const toggleAutoplay = () => {
		state.autoplay = !state.autoplay;
		state.nextAutoAt = performance.now();
		syncUi();
	};

	const undo = () => {
		if (!state.undo || state.animation) return;
		state.grid = cloneGrid(state.undo.grid);
		state.score = state.undo.score;
		state.moves = state.undo.moves;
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

	const performMove = (dir: Dir) => {
		if (state.animation || state.over) return false;

		const before = cloneGrid(state.grid);
		const result = applyMove(state.grid, dir);
		if (!result.moved) return false;

		state.undo = {
			grid: before,
			score: state.score,
			moves: state.moves,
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

		if (!state.won && maxExp(boardAfterSpawn) >= 11) {
			state.won = true;
			state.bannerText = "2048 reached";
			state.bannerUntil = performance.now() + 2200;
		}

		state.over = !hasMovesAvailable(boardAfterSpawn);
		if (state.over) {
			state.bannerText = "No more moves";
			state.bannerUntil = performance.now() + 2400;
		}

		state.animation = {
			startedAt: performance.now(),
			durationMs: SPEED_SETTINGS[state.speed].animationMs,
			moves: result.transitions,
			boardAfterSpawn,
			spawnTile,
			mergeTargets: result.transitions
				.filter((transition) => transition.merged)
				.map((transition) => ({
					row: transition.toRow,
					col: transition.toCol,
				})),
		};

		syncUi();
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
				fill: 0x674ff8,
				stroke: 0xc8c0ff,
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
						: payload.size * 0.21;
		const cacheKey = `${payload.size}:${payload.exp}`;

		if (view.cacheKey !== cacheKey) {
			const radius = Math.max(8, Math.floor(payload.size * 0.14));
			const strokeW = Math.max(1.5, Math.min(3, payload.size * 0.025));
			view.background.clear();
			view.background.fillStyle(colors.fill, 1);
			view.background.fillRoundedRect(0, 0, payload.size, payload.size, radius);
			view.background.lineStyle(strokeW, colors.stroke, 0.95);
			view.background.strokeRoundedRect(
				strokeW * 0.5,
				strokeW * 0.5,
				payload.size - strokeW,
				payload.size - strokeW,
				radius,
			);
			view.label.setPosition(payload.size / 2, payload.size / 2);
			view.cacheKey = cacheKey;
		}

		view.label.setText(String(value));
		view.label.setFontSize(`${fontSize}px`);
		view.label.setColor(colors.text);
		view.container.setPosition(payload.x, payload.y);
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
			performMove(0);
		} else if (code === "ArrowUp" || code === "KeyW") {
			if (state.animation) finalizeAnimation();
			performMove(1);
		} else if (code === "ArrowRight" || code === "KeyD") {
			if (state.animation) finalizeAnimation();
			performMove(2);
		} else if (code === "ArrowDown" || code === "KeyS") {
			if (state.animation) finalizeAnimation();
			performMove(3);
		} else if (code === "KeyR") {
			beginNewGame();
		} else if (code === "KeyZ") {
			undo();
		} else if (code === "Space") {
			toggleAutoplay();
		}
	};

	const updateScene = () => {
		if (state.animation) {
			if (
				performance.now() - state.animation.startedAt >=
				state.animation.durationMs
			) {
				finalizeAnimation();
			}
		} else if (state.autoplay && !state.over && performance.now() >= state.nextAutoAt) {
			const emptyCount = getEmptyCells(state.grid).length;
			const pressureBudget = Math.max(0, 7 - emptyCount) * 8;
			const dir = solver.findBestMove(
				state.grid,
				SPEED_SETTINGS[state.speed].searchBudgetMs + pressureBudget,
			);
			if (dir !== null) performMove(dir);
			state.nextAutoAt = performance.now() + SPEED_SETTINGS[state.speed].autoplayMs;
		}

		for (let row = 0; row < BOARD_SIZE; row += 1) {
			for (let col = 0; col < BOARD_SIZE; col += 1) {
				if (state.mergePulse[row][col] > 0) {
					state.mergePulse[row][col] = Math.max(0, state.mergePulse[row][col] - 0.08);
				}
			}
		}

		renderScene();
	};

	bridge.controlsRef.current = {
		newGame: beginNewGame,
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
			performMove(deltaX < 0 ? 0 : 2);
		} else {
			performMove(deltaY < 0 ? 1 : 3);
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

			tileViews = Array.from({ length: MAX_RENDER_TILES }, () => createTileView(this));

			this.scale.on("resize", () => {
				renderScene();
			});

			state.best = readBestScore();
			beginNewGame();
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
							<FaGaugeHigh className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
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
							<FaArrowRotateRight className="h-3 w-3 shrink-0" aria-hidden="true" />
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

				{status === "ready" && uiState.justReached2048 ? (
					<div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
						<div className="rounded-xl border border-purpleContrast/60 bg-lessDarkBg/95 px-4 py-2 text-xs font-semibold text-[#c8c0ff] shadow-xl backdrop-blur-sm">
							2048 reached — keep going!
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
									<FaArrowRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Play Again</span>
								</button>
								{uiState.canUndo ? (
									<button
										type="button"
										onClick={() => controlsRef.current?.undo()}
										className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-700 bg-darkBg/80 px-4 text-sm font-medium text-wheat transition-colors hover:border-zinc-500 hover:bg-greyBg ${focusRing}`}
									>
										<FaRotateLeft className="h-3.5 w-3.5" aria-hidden="true" />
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
