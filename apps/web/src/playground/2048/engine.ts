export const BOARD_SIZE = 4;
export const SPAWN_FOUR_CHANCE = 0.1;

/** 0 = Left, 1 = Up, 2 = Right, 3 = Down */
export type Dir = 0 | 1 | 2 | 3;

/** 4x4 grid of tile exponents (0 = empty, 1 = 2, 2 = 4, ..., 11 = 2048, ...). */
export type Grid = number[][];

export type MoveTransition = {
	fromRow: number;
	fromCol: number;
	toRow: number;
	toCol: number;
	exp: number;
	merged: boolean;
};

export type SpawnTile = {
	row: number;
	col: number;
	exp: number;
};

export type GridMoveResult = {
	grid: Grid;
	moved: boolean;
	transitions: MoveTransition[];
	gained: number;
};

export const ALL_DIRS: readonly Dir[] = [0, 1, 2, 3];

export function emptyGrid(): Grid {
	return [
		[0, 0, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 0, 0],
	];
}

export function cloneGrid(grid: Grid): Grid {
	return [
		grid[0].slice(),
		grid[1].slice(),
		grid[2].slice(),
		grid[3].slice(),
	];
}

export function valueFromExp(exp: number): number {
	return exp === 0 ? 0 : 2 ** exp;
}

export function maxExp(grid: Grid): number {
	let best = 0;
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const line = grid[row];
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const exp = line[col];
			if (exp > best) best = exp;
		}
	}
	return best;
}

export function maxTile(grid: Grid): number {
	return valueFromExp(maxExp(grid));
}

export function getEmptyCells(grid: Grid): Array<{ row: number; col: number }> {
	const cells: Array<{ row: number; col: number }> = [];
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const line = grid[row];
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			if (line[col] === 0) cells.push({ row, col });
		}
	}
	return cells;
}

export function hasMovesAvailable(grid: Grid): boolean {
	for (let row = 0; row < BOARD_SIZE; row += 1) {
		const line = grid[row];
		for (let col = 0; col < BOARD_SIZE; col += 1) {
			const current = line[col];
			if (current === 0) return true;
			if (col + 1 < BOARD_SIZE && line[col + 1] === current) return true;
			if (row + 1 < BOARD_SIZE && grid[row + 1][col] === current) return true;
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

function rotateTransition(
	transition: MoveTransition,
	turns: number,
): MoveTransition {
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

function applyMoveLeft(grid: Grid): GridMoveResult {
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

export function applyMove(grid: Grid, dir: Dir): GridMoveResult {
	let rotated = cloneGrid(grid);
	for (let turn = 0; turn < dir; turn += 1) {
		rotated = rotateLeft(rotated);
	}

	const moved = applyMoveLeft(rotated);
	const restoreTurns = (4 - dir) % 4;
	let restored = moved.grid;
	for (let turn = 0; turn < restoreTurns; turn += 1) {
		restored = rotateLeft(restored);
	}

	return {
		grid: restored,
		moved: moved.moved,
		gained: moved.gained,
		transitions:
			restoreTurns === 0
				? moved.transitions
				: moved.transitions.map((transition) =>
						rotateTransition(transition, restoreTurns),
					),
	};
}

export function addRandomTile(
	grid: Grid,
	rng: () => number = Math.random,
): SpawnTile | null {
	const emptyCells = getEmptyCells(grid);
	if (emptyCells.length === 0) return null;

	const cell = emptyCells[Math.floor(rng() * emptyCells.length)];
	const exp = rng() < SPAWN_FOUR_CHANCE ? 2 : 1;
	grid[cell.row][cell.col] = exp;
	return { row: cell.row, col: cell.col, exp };
}

// ============================================================================
// High-performance 2x32-bit bitboard representation (zero BigInt, zero allocs)
// ============================================================================
// lo: row 0 in bits 0..15, row 1 in bits 16..31
// hi: row 2 in bits 0..15, row 3 in bits 16..31
// Each cell occupies 4 bits (nibble 0..15, representing empty..32768).

const ROW_TABLE_SIZE = 1 << 16;

export const ROW_LEFT = new Uint16Array(ROW_TABLE_SIZE);
export const ROW_RIGHT = new Uint16Array(ROW_TABLE_SIZE);
export const ROW_EMPTY = new Uint8Array(ROW_TABLE_SIZE);
export const EDGE_HEURISTIC = new Float64Array(ROW_TABLE_SIZE);
export const INNER_HEURISTIC = new Float64Array(ROW_TABLE_SIZE);

// Benchmark-proven line heuristic (nneonneo CMA-ES base + sandwich trap penalty
// + subtle edge/corner endpoint bias):
// - Every live board gets SCORE_LOST_PENALTY * 8 (= 1,600,000) base score,
//   while terminal/dead boards evaluate to 0 so expectimax fiercely avoids death.
// - Corners sit at the intersection of two edge lines (row 0/3 & col 0/3) and
//   automatically receive 2x edge endpoint bias at zero extra per-node cost.
const SCORE_LOST_PENALTY = 200_000.0;
const SCORE_MONOTONICITY_POWER = 4.0;
const SCORE_MONOTONICITY_WEIGHT = 47.0;
const SCORE_SUM_POWER = 3.5;
const SCORE_SUM_WEIGHT = 11.0;
const SCORE_MERGES_WEIGHT = 700.0;
const SCORE_EMPTY_WEIGHT = 270.0;
const SCORE_SANDWICH_WEIGHT = 6.0;
const SCORE_EDGE_END_BONUS = 1.5;

let tablesInitialized = false;

function reverseRow(row: number): number {
	return (
		((row & 0x000f) << 12) |
		((row & 0x00f0) << 4) |
		((row & 0x0f00) >>> 4) |
		((row & 0xf000) >>> 12)
	);
}

function slideRowLeft(c0: number, c1: number, c2: number, c3: number): number {
	const line = [c0, c1, c2, c3];
	for (let i = 0; i < 3; i += 1) {
		let j = i + 1;
		while (j < 4 && line[j] === 0) j += 1;
		if (j === 4) break;

		if (line[i] === 0) {
			line[i] = line[j];
			line[j] = 0;
			i -= 1; // retry this slot for a possible merge
		} else if (line[i] === line[j]) {
			if (line[i] < 15) {
				line[i] += 1;
			}
			line[j] = 0;
		}
	}
	return line[0] | (line[1] << 4) | (line[2] << 8) | (line[3] << 12);
}

export function ensureBitboardTables(): void {
	if (tablesInitialized) return;
	tablesInitialized = true;

	const monoPow = new Float64Array(16);
	const sumPow = new Float64Array(16);
	const cubePow = new Float64Array(16);
	for (let r = 0; r < 16; r += 1) {
		monoPow[r] = r ** SCORE_MONOTONICITY_POWER;
		sumPow[r] = r ** SCORE_SUM_POWER;
		cubePow[r] = r ** 3;
	}

	for (let row = 0; row < ROW_TABLE_SIZE; row += 1) {
		const c0 = row & 0x000f;
		const c1 = (row >>> 4) & 0x000f;
		const c2 = (row >>> 8) & 0x000f;
		const c3 = (row >>> 12) & 0x000f;

		const leftResult = slideRowLeft(c0, c1, c2, c3);
		ROW_LEFT[row] = leftResult;
		ROW_RIGHT[reverseRow(row)] = reverseRow(leftResult);

		// Heuristic evaluation for this 4-tile line
		let empty = 0;
		let sum = 0;
		let merges = 0;
		let prev = 0;
		let counter = 0;

		const cells = [c0, c1, c2, c3];
		for (let i = 0; i < 4; i += 1) {
			const rank = cells[i];
			sum += sumPow[rank];
			if (rank === 0) {
				empty += 1;
			} else {
				if (prev === rank) {
					counter += 1;
				} else if (counter > 0) {
					merges += 1 + counter;
					counter = 0;
				}
				prev = rank;
			}
		}
		if (counter > 0) {
			merges += 1 + counter;
		}
		ROW_EMPTY[row] = empty;

		let monoLeft = 0;
		let monoRight = 0;
		for (let i = 1; i < 4; i += 1) {
			const a = monoPow[cells[i - 1]];
			const b = monoPow[cells[i]];
			if (a > b) {
				monoLeft += a - b;
			} else {
				monoRight += b - a;
			}
		}

		// Penalize small tiles sandwiched between two significantly larger tiles
		let sandwich = 0;
		for (let i = 1; i < 3; i += 1) {
			const left = cells[i - 1];
			const center = cells[i];
			const right = cells[i + 1];
			if (center > 0 && left >= center + 2 && right >= center + 2) {
				const minSide = left < right ? left : right;
				sandwich += cubePow[minSide - center] * SCORE_SANDWICH_WEIGHT;
			}
		}

		const base =
			SCORE_LOST_PENALTY +
			SCORE_EMPTY_WEIGHT * empty +
			SCORE_MERGES_WEIGHT * merges -
			SCORE_MONOTONICITY_WEIGHT *
				(monoLeft < monoRight ? monoLeft : monoRight) -
			SCORE_SUM_WEIGHT * sum -
			sandwich;

		INNER_HEURISTIC[row] = base;
		EDGE_HEURISTIC[row] =
			base + SCORE_EDGE_END_BONUS * (sumPow[c0] + sumPow[c3]);
	}
}

export function packGridToLo(grid: Grid): number {
	const r0 =
		(Math.min(15, grid[0][0]) & 0xf) |
		((Math.min(15, grid[0][1]) & 0xf) << 4) |
		((Math.min(15, grid[0][2]) & 0xf) << 8) |
		((Math.min(15, grid[0][3]) & 0xf) << 12);
	const r1 =
		(Math.min(15, grid[1][0]) & 0xf) |
		((Math.min(15, grid[1][1]) & 0xf) << 4) |
		((Math.min(15, grid[1][2]) & 0xf) << 8) |
		((Math.min(15, grid[1][3]) & 0xf) << 12);
	return (r0 | (r1 << 16)) >>> 0;
}

export function packGridToHi(grid: Grid): number {
	const r2 =
		(Math.min(15, grid[2][0]) & 0xf) |
		((Math.min(15, grid[2][1]) & 0xf) << 4) |
		((Math.min(15, grid[2][2]) & 0xf) << 8) |
		((Math.min(15, grid[2][3]) & 0xf) << 12);
	const r3 =
		(Math.min(15, grid[3][0]) & 0xf) |
		((Math.min(15, grid[3][1]) & 0xf) << 4) |
		((Math.min(15, grid[3][2]) & 0xf) << 8) |
		((Math.min(15, grid[3][3]) & 0xf) << 12);
	return (r2 | (r3 << 16)) >>> 0;
}

/**
 * Evaluates a packed 2x32-bit board in ~30 CPU ops with zero heap allocations.
 * Always returns >= 1 for live boards (terminal boards return 0 in the solver).
 */
export function evaluateBitboard(lo: number, hi: number): number {
	const r0 = lo & 0xffff;
	const r1 = lo >>> 16;
	const r2 = hi & 0xffff;
	const r3 = hi >>> 16;

	const c0 =
		(r0 & 0x000f) |
		((r1 & 0x000f) << 4) |
		((r2 & 0x000f) << 8) |
		((r3 & 0x000f) << 12);
	const c1 =
		((r0 >>> 4) & 0x000f) |
		(r1 & 0x00f0) |
		((r2 & 0x00f0) << 4) |
		((r3 & 0x00f0) << 8);
	const c2 =
		((r0 >>> 8) & 0x000f) |
		((r1 >>> 4) & 0x00f0) |
		(r2 & 0x0f00) |
		((r3 & 0x0f00) << 4);
	const c3 =
		(r0 >>> 12) |
		((r1 >>> 8) & 0x00f0) |
		((r2 >>> 4) & 0x0f00) |
		(r3 & 0xf000);

	const score =
		EDGE_HEURISTIC[r0] +
		INNER_HEURISTIC[r1] +
		INNER_HEURISTIC[r2] +
		EDGE_HEURISTIC[r3] +
		EDGE_HEURISTIC[c0] +
		INNER_HEURISTIC[c1] +
		INNER_HEURISTIC[c2] +
		EDGE_HEURISTIC[c3];

	return score > 1 ? score : 1;
}

export function countBitboardEmpties(lo: number, hi: number): number {
	return (
		ROW_EMPTY[lo & 0xffff] +
		ROW_EMPTY[lo >>> 16] +
		ROW_EMPTY[hi & 0xffff] +
		ROW_EMPTY[hi >>> 16]
	);
}

export function countDistinctTiles(lo: number, hi: number): number {
	let bitset = 0;
	let v = lo;
	for (let i = 0; i < 8; i += 1) {
		bitset |= 1 << (v & 0xf);
		v >>>= 4;
	}
	v = hi;
	for (let i = 0; i < 8; i += 1) {
		bitset |= 1 << (v & 0xf);
		v >>>= 4;
	}
	bitset >>>= 1; // exclude empty (rank 0)
	let count = 0;
	while (bitset !== 0) {
		bitset &= bitset - 1;
		count += 1;
	}
	return count;
}

/**
 * Executes a move on a packed bitboard and writes results into a 2-element
 * scratch Uint32Array (`out[0] = nextLo, out[1] = nextHi`). Returns true if moved.
 */
export function moveBitboardInto(
	lo: number,
	hi: number,
	dir: Dir,
	out: Uint32Array,
	offset: number,
): boolean {
	const r0 = lo & 0xffff;
	const r1 = lo >>> 16;
	const r2 = hi & 0xffff;
	const r3 = hi >>> 16;

	if (dir === 0) {
		const nLo = (ROW_LEFT[r0] | (ROW_LEFT[r1] << 16)) >>> 0;
		const nHi = (ROW_LEFT[r2] | (ROW_LEFT[r3] << 16)) >>> 0;
		out[offset] = nLo;
		out[offset + 1] = nHi;
		return nLo !== lo || nHi !== hi;
	}

	if (dir === 2) {
		const nLo = (ROW_RIGHT[r0] | (ROW_RIGHT[r1] << 16)) >>> 0;
		const nHi = (ROW_RIGHT[r2] | (ROW_RIGHT[r3] << 16)) >>> 0;
		out[offset] = nLo;
		out[offset + 1] = nHi;
		return nLo !== lo || nHi !== hi;
	}

	// Transpose columns -> rows, slide, transpose back
	const c0 =
		(r0 & 0x000f) |
		((r1 & 0x000f) << 4) |
		((r2 & 0x000f) << 8) |
		((r3 & 0x000f) << 12);
	const c1 =
		((r0 >>> 4) & 0x000f) |
		(r1 & 0x00f0) |
		((r2 & 0x00f0) << 4) |
		((r3 & 0x00f0) << 8);
	const c2 =
		((r0 >>> 8) & 0x000f) |
		((r1 >>> 4) & 0x00f0) |
		(r2 & 0x0f00) |
		((r3 & 0x0f00) << 4);
	const c3 =
		(r0 >>> 12) |
		((r1 >>> 8) & 0x00f0) |
		((r2 >>> 4) & 0x0f00) |
		(r3 & 0xf000);

	const table = dir === 1 ? ROW_LEFT : ROW_RIGHT;
	const nc0 = table[c0];
	const nc1 = table[c1];
	const nc2 = table[c2];
	const nc3 = table[c3];

	const nr0 =
		(nc0 & 0x000f) |
		((nc1 & 0x000f) << 4) |
		((nc2 & 0x000f) << 8) |
		((nc3 & 0x000f) << 12);
	const nr1 =
		((nc0 >>> 4) & 0x000f) |
		(nc1 & 0x00f0) |
		((nc2 & 0x00f0) << 4) |
		((nc3 & 0x00f0) << 8);
	const nr2 =
		((nc0 >>> 8) & 0x000f) |
		((nc1 >>> 4) & 0x00f0) |
		(nc2 & 0x0f00) |
		((nc3 & 0x0f00) << 4);
	const nr3 =
		(nc0 >>> 12) |
		((nc1 >>> 8) & 0x00f0) |
		((nc2 >>> 4) & 0x0f00) |
		(nc3 & 0xf000);

	const nLo = (nr0 | (nr1 << 16)) >>> 0;
	const nHi = (nr2 | (nr3 << 16)) >>> 0;
	out[offset] = nLo;
	out[offset + 1] = nHi;
	return nLo !== lo || nHi !== hi;
}
