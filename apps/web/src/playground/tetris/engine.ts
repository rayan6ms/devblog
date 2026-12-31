export const COLS = 10;
export const ROWS = 20;
export const FULL_ROW = 0x3ff;
export const PREVIEW_QUEUE = 5;

export type PieceKey = "I" | "J" | "L" | "O" | "S" | "T" | "Z";
export type PieceId = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Rotation = 0 | 1 | 2 | 3;
export type Cell = PieceKey | null;
export type Board = Cell[][];

export type ActivePiece = {
	key: PieceKey;
	rotation: Rotation;
	x: number;
	y: number;
};

export type PlanMove = "L" | "R" | "D" | "CW" | "CCW" | "DROP" | "HOLD";

export type Placement = {
	x: number;
	y: number;
	rotation: Rotation;
};

export const ROTATIONS: readonly Rotation[] = [0, 1, 2, 3];
export const ORDER: readonly PieceKey[] = ["I", "J", "L", "O", "S", "T", "Z"];

export const PIECE_TO_ID: Record<PieceKey, PieceId> = {
	I: 0,
	J: 1,
	L: 2,
	O: 3,
	S: 4,
	T: 5,
	Z: 6,
};

export const COLORS: Record<PieceKey, number> = {
	I: 0x22d3ee,
	J: 0x2563eb,
	L: 0xf97316,
	O: 0xfacc15,
	S: 0x22c55e,
	T: 0xa855f7,
	Z: 0xef4444,
};

export const SHAPES: Record<PieceKey, number[][]> = {
	I: [
		[0, 0, 0, 0],
		[1, 1, 1, 1],
		[0, 0, 0, 0],
		[0, 0, 0, 0],
	],
	J: [
		[1, 0, 0],
		[1, 1, 1],
		[0, 0, 0],
	],
	L: [
		[0, 0, 1],
		[1, 1, 1],
		[0, 0, 0],
	],
	O: [
		[1, 1],
		[1, 1],
	],
	S: [
		[0, 1, 1],
		[1, 1, 0],
		[0, 0, 0],
	],
	T: [
		[0, 1, 0],
		[1, 1, 1],
		[0, 0, 0],
	],
	Z: [
		[1, 1, 0],
		[0, 1, 1],
		[0, 0, 0],
	],
};

export const I_KICKS: ReadonlyArray<{ x: number; y: number }> = [
	{ x: 0, y: 0 },
	{ x: -2, y: 0 },
	{ x: 2, y: 0 },
	{ x: -1, y: 0 },
	{ x: 1, y: 0 },
	{ x: 0, y: -1 },
	{ x: 0, y: 1 },
	{ x: 0, y: -2 },
];

export const STD_KICKS: ReadonlyArray<{ x: number; y: number }> = [
	{ x: 0, y: 0 },
	{ x: -1, y: 0 },
	{ x: 1, y: 0 },
	{ x: -2, y: 0 },
	{ x: 2, y: 0 },
	{ x: 0, y: -1 },
	{ x: 0, y: -2 },
	{ x: 0, y: 1 },
];

function rotateMatrix(matrix: number[][]): number[][] {
	const height = matrix.length;
	const width = matrix[0]?.length ?? 0;
	const rotated: number[][] = Array.from({ length: width }, () =>
		Array(height).fill(0),
	);
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			rotated[x][height - 1 - y] = matrix[y][x];
		}
	}
	return rotated;
}

function createRotations(shape: number[][]): number[][][] {
	const first = shape.map((row) => row.slice());
	const second = rotateMatrix(first);
	const third = rotateMatrix(second);
	const fourth = rotateMatrix(third);
	return [first, second, third, fourth];
}

export const SHAPE_ROTATIONS: Record<PieceKey, number[][][]> = {
	I: createRotations(SHAPES.I),
	J: createRotations(SHAPES.J),
	L: createRotations(SHAPES.L),
	O: createRotations(SHAPES.O),
	S: createRotations(SHAPES.S),
	T: createRotations(SHAPES.T),
	Z: createRotations(SHAPES.Z),
};

export function normalizeRotation(value: number): Rotation {
	return ROTATIONS[((value % 4) + 4) % 4];
}

export function createEmptyBoard(): Board {
	return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
}

export function spawnXFor(key: PieceKey): number {
	const width = SHAPE_ROTATIONS[key][0][0]?.length ?? 0;
	return Math.floor((COLS - width) / 2);
}

export function collides(board: Board, piece: ActivePiece): boolean {
	const shape = SHAPE_ROTATIONS[piece.key][piece.rotation];
	for (let y = 0; y < shape.length; y += 1) {
		for (let x = 0; x < shape[0].length; x += 1) {
			if (!shape[y][x]) continue;
			const gridX = piece.x + x;
			const gridY = piece.y + y;
			if (gridX < 0 || gridX >= COLS || gridY >= ROWS) return true;
			if (gridY >= 0 && board[gridY][gridX]) return true;
		}
	}
	return false;
}

export function placePiece(board: Board, piece: ActivePiece): Board {
	const nextBoard = board.map((row) => row.slice());
	const shape = SHAPE_ROTATIONS[piece.key][piece.rotation];
	for (let y = 0; y < shape.length; y += 1) {
		for (let x = 0; x < shape[0].length; x += 1) {
			if (!shape[y][x]) continue;
			const gridX = piece.x + x;
			const gridY = piece.y + y;
			if (gridY >= 0 && gridY < ROWS && gridX >= 0 && gridX < COLS) {
				nextBoard[gridY][gridX] = piece.key;
			}
		}
	}
	return nextBoard;
}

export function clearCompletedLines(board: Board): {
	board: Board;
	cleared: number;
} {
	const remaining = board.filter((row) => row.some((cell) => !cell));
	const cleared = ROWS - remaining.length;
	while (remaining.length < ROWS) {
		remaining.unshift(Array<Cell>(COLS).fill(null));
	}
	return { board: remaining, cleared };
}

export function getKicksFor(key: PieceKey): ReadonlyArray<{ x: number; y: number }> {
	return key === "I" ? I_KICKS : STD_KICKS;
}

// ============================================================================
// High-Performance 10-Bit-Per-Row Bitboard Engine (Zero Alloc Hot Paths)
// ============================================================================

export type BitBoard = Uint16Array; // length = ROWS (20), each entry 10-bit mask 0..1023

export type PieceRotMeta = {
	dx: Int8Array;
	dy: Int8Array;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
};

export const SPAWN_X_BY_ID = new Int8Array([3, 3, 3, 4, 3, 3, 3]);
export const POPCOUNT_10 = new Uint8Array(1024);
export const ROW_TRANS_10 = new Uint8Array(1024);
export const ROW_TRANS_9 = new Uint8Array(512);
export const PIECE_ROTS: PieceRotMeta[][] = [];

let bitTablesReady = false;

export function ensureTetrisTables(): void {
	if (bitTablesReady) return;
	bitTablesReady = true;

	for (let m = 0; m < 1024; m += 1) {
		let bits = 0;
		let v = m;
		while (v !== 0) {
			v &= v - 1;
			bits += 1;
		}
		POPCOUNT_10[m] = bits;

		const full = (m << 1) | 1 | (1 << 11);
		let trans = 0;
		for (let b = 0; b < 11; b += 1) {
			if (((full >>> b) & 1) !== ((full >>> (b + 1)) & 1)) trans += 1;
		}
		ROW_TRANS_10[m] = trans;
	}

	for (let m = 0; m < 512; m += 1) {
		const full = (m << 1) | 1 | (1 << 10);
		let trans = 0;
		for (let b = 0; b < 10; b += 1) {
			if (((full >>> b) & 1) !== ((full >>> (b + 1)) & 1)) trans += 1;
		}
		ROW_TRANS_9[m] = trans;
	}

	for (let p = 0; p < ORDER.length; p += 1) {
		const key = ORDER[p];
		const rots: PieceRotMeta[] = [];
		for (let r = 0; r < 4; r += 1) {
			const shape = SHAPE_ROTATIONS[key][r];
			const dx = new Int8Array(4);
			const dy = new Int8Array(4);
			let idx = 0;
			let minX = 10;
			let maxX = -10;
			let minY = 10;
			let maxY = -10;
			for (let y = 0; y < shape.length; y += 1) {
				for (let x = 0; x < shape[0].length; x += 1) {
					if (shape[y][x]) {
						dx[idx] = x;
						dy[idx] = y;
						if (x < minX) minX = x;
						if (x > maxX) maxX = x;
						if (y < minY) minY = y;
						if (y > maxY) maxY = y;
						idx += 1;
					}
				}
			}
			rots.push({ dx, dy, minX, maxX, minY, maxY });
		}
		PIECE_ROTS.push(rots);
	}
}

export function packBoard(board: Board): BitBoard {
	const out = new Uint16Array(ROWS);
	for (let y = 0; y < ROWS; y += 1) {
		let mask = 0;
		const row = board[y];
		for (let x = 0; x < COLS; x += 1) {
			if (row[x] !== null) mask |= 1 << x;
		}
		out[y] = mask;
	}
	return out;
}

export function collidesBitboard(
	b: BitBoard,
	p: PieceId,
	r: Rotation,
	x: number,
	y: number,
): boolean {
	const pr = PIECE_ROTS[p][r];
	if (x + pr.minX < 0 || x + pr.maxX >= COLS || y + pr.maxY >= ROWS) {
		return true;
	}
	const dx = pr.dx;
	const dy = pr.dy;
	for (let i = 0; i < 4; i += 1) {
		const gy = y + dy[i];
		if (gy >= 0 && (b[gy] & (1 << (x + dx[i]))) !== 0) {
			return true;
		}
	}
	return false;
}

export function placeAndClearBitboard(
	src: BitBoard,
	p: PieceId,
	r: Rotation,
	x: number,
	y: number,
	dst: BitBoard,
): { cleared: number; aboveTop: boolean } {
	dst.set(src);
	const pr = PIECE_ROTS[p][r];
	const dx = pr.dx;
	const dy = pr.dy;
	let aboveTop = false;
	for (let i = 0; i < 4; i += 1) {
		const gy = y + dy[i];
		const gx = x + dx[i];
		if (gy < 0) {
			aboveTop = true;
		} else {
			dst[gy] |= 1 << gx;
		}
	}

	let write = ROWS - 1;
	let cleared = 0;
	for (let row = ROWS - 1; row >= 0; row -= 1) {
		if (dst[row] === FULL_ROW) {
			cleared += 1;
		} else {
			dst[write] = dst[row];
			write -= 1;
		}
	}
	while (write >= 0) {
		dst[write] = 0;
		write -= 1;
	}
	return { cleared, aboveTop };
}

// ============================================================================
// Exact BFS Reachability & Shortest Input-Sequence Pathfinder (Tucks + Kicks!)
// ============================================================================

const BFS_X_OFF = 2;
const BFS_Y_OFF = 2;
const BFS_X_DIM = 12;
const BFS_Y_DIM = 22;
const BFS_STATES = BFS_X_DIM * BFS_Y_DIM * 4;

// Action codes for compact BFS parent reconstruction
const ACT_NONE = 0;
const ACT_L = 1;
const ACT_R = 2;
const ACT_D = 3;
const ACT_CW = 4;
const ACT_CCW = 5;

const ACT_TO_MOVE: readonly PlanMove[] = [
	"DROP",
	"L",
	"R",
	"D",
	"CW",
	"CCW",
];

function bfsStateId(x: number, y: number, r: number): number {
	return ((y + BFS_Y_OFF) * BFS_X_DIM + (x + BFS_X_OFF)) * 4 + r;
}

const bfsVisited = new Uint8Array(BFS_STATES);
const bfsEmitted = new Uint8Array(BFS_STATES);
const bfsParent = new Int16Array(BFS_STATES);
const bfsAction = new Uint8Array(BFS_STATES);
const bfsQx = new Int8Array(BFS_STATES);
const bfsQy = new Int8Array(BFS_STATES);
const bfsQr = new Uint8Array(BFS_STATES);

/**
 * Generates all legally reachable lock placements for piece `p` starting at `(startX, startY, startRot)`.
 * When `useBfs` is true, discovers overhang tucks and wall-kick spins using exact game kick tables!
 */
export function generateReachablePlacements(
	b: BitBoard,
	p: PieceId,
	useBfs: boolean,
	startX: number = SPAWN_X_BY_ID[p],
	startY = -2,
	startRot: Rotation = 0,
): Placement[] {
	ensureTetrisTables();
	if (collidesBitboard(b, p, startRot, startX, startY)) return [];

	const maxRot = p === 3 ? 1 : 4;
	const out: Placement[] = [];

	if (!useBfs) {
		for (let r = 0 as Rotation; r < maxRot; r = (r + 1) as Rotation) {
			const pr = PIECE_ROTS[p][r];
			const minX = -pr.minX;
			const maxX = COLS - 1 - pr.maxX;
			for (let x = minX; x <= maxX; x += 1) {
				if (collidesBitboard(b, p, r, x, startY)) continue;
				let y = startY;
				while (!collidesBitboard(b, p, r, x, y + 1)) y += 1;
				if (y < -1) continue;
				out.push({ x, y, rotation: r });
			}
		}
		return out;
	}

	bfsVisited.fill(0);
	bfsEmitted.fill(0);

	const startId = bfsStateId(startX, startY, startRot);
	bfsVisited[startId] = 1;
	let head = 0;
	let tail = 0;
	bfsQx[tail] = startX;
	bfsQy[tail] = startY;
	bfsQr[tail] = startRot;
	tail += 1;

	const kicks = p === 0 ? I_KICKS : STD_KICKS;

	while (head < tail) {
		const x = bfsQx[head];
		const y = bfsQy[head];
		const r = bfsQr[head] as Rotation;
		head += 1;

		if (collidesBitboard(b, p, r, x, y + 1)) {
			const id = bfsStateId(x, y, r);
			if (bfsEmitted[id] === 0) {
				bfsEmitted[id] = 1;
				out.push({ x, y, rotation: r });
			}
		} else {
			const nid = bfsStateId(x, y + 1, r);
			if (bfsVisited[nid] === 0) {
				bfsVisited[nid] = 1;
				bfsQx[tail] = x;
				bfsQy[tail] = y + 1;
				bfsQr[tail] = r;
				tail += 1;
			}
		}

		if (!collidesBitboard(b, p, r, x - 1, y)) {
			const nid = bfsStateId(x - 1, y, r);
			if (bfsVisited[nid] === 0) {
				bfsVisited[nid] = 1;
				bfsQx[tail] = x - 1;
				bfsQy[tail] = y;
				bfsQr[tail] = r;
				tail += 1;
			}
		}
		if (!collidesBitboard(b, p, r, x + 1, y)) {
			const nid = bfsStateId(x + 1, y, r);
			if (bfsVisited[nid] === 0) {
				bfsVisited[nid] = 1;
				bfsQx[tail] = x + 1;
				bfsQy[tail] = y;
				bfsQr[tail] = r;
				tail += 1;
			}
		}

		if (maxRot > 1) {
			for (let dir = -1; dir <= 1; dir += 2) {
				const nr = ((r + dir + 4) & 3) as Rotation;
				for (let k = 0; k < kicks.length; k += 1) {
					const nx = x + kicks[k].x;
					const ny = y + kicks[k].y;
					if (nx < -2 || nx > 9 || ny < -2 || ny > 19) continue;
					if (!collidesBitboard(b, p, nr, nx, ny)) {
						const nid = bfsStateId(nx, ny, nr);
						if (bfsVisited[nid] === 0) {
							bfsVisited[nid] = 1;
							bfsQx[tail] = nx;
							bfsQy[tail] = ny;
							bfsQr[tail] = nr;
							tail += 1;
						}
						break; // first valid kick wins, exact match to tryRotate()
					}
				}
			}
		}
	}

	return out;
}

/**
 * Finds the shortest exact legal action sequence (`L/R/D/CW/CCW` + `"DROP"`) from
 * `(startX, startY, startRot)` to target placement `(target.x, target.y, target.rotation)`.
 * Automatically chooses a crisp early `"DROP"` as soon as the piece reaches a clear vertical
 * column above `target` (earning hard-drop points and zero wasted soft-drop steps), while
 * using full soft-drop + tuck/spin steps whenever an overhang requires it!
 */
export function findActionPath(
	b: BitBoard,
	p: PieceId,
	startX: number,
	startY: number,
	startRot: Rotation,
	target: Placement,
): PlanMove[] | null {
	ensureTetrisTables();
	if (collidesBitboard(b, p, startRot, startX, startY)) return null;

	// Helper: can we simply hard-drop straight from (x, y, r) and land EXACTLY on target?
	const dropsDirectlyToTarget = (
		x: number,
		y: number,
		r: Rotation,
	): boolean => {
		if (x !== target.x || r !== target.rotation || y > target.y) return false;
		let cy = y;
		while (!collidesBitboard(b, p, r, x, cy + 1)) cy += 1;
		return cy === target.y;
	};

	if (dropsDirectlyToTarget(startX, startY, startRot)) {
		return ["DROP"];
	}

	bfsVisited.fill(0);
	bfsParent.fill(-1);
	bfsAction.fill(ACT_NONE);

	const startId = bfsStateId(startX, startY, startRot);
	bfsVisited[startId] = 1;
	let head = 0;
	let tail = 0;
	bfsQx[tail] = startX;
	bfsQy[tail] = startY;
	bfsQr[tail] = startRot;
	tail += 1;

	const kicks = p === 0 ? I_KICKS : STD_KICKS;
	const maxRot = p === 3 ? 1 : 4;
	let goalId = -1;

	const enqueue = (
		nx: number,
		ny: number,
		nr: Rotation,
		parentId: number,
		act: number,
	): boolean => {
		const nid = bfsStateId(nx, ny, nr);
		if (bfsVisited[nid] !== 0) return false;
		bfsVisited[nid] = 1;
		bfsParent[nid] = parentId;
		bfsAction[nid] = act;
		if (dropsDirectlyToTarget(nx, ny, nr)) {
			goalId = nid;
			return true;
		}
		bfsQx[tail] = nx;
		bfsQy[tail] = ny;
		bfsQr[tail] = nr;
		tail += 1;
		return false;
	};

	while (head < tail && goalId === -1) {
		const x = bfsQx[head];
		const y = bfsQy[head];
		const r = bfsQr[head] as Rotation;
		const curId = bfsStateId(x, y, r);
		head += 1;

		// Prefer horizontal & rotations before soft-drops so straight hard-drop paths are found first!
		if (!collidesBitboard(b, p, r, x - 1, y)) {
			if (enqueue(x - 1, y, r, curId, ACT_L)) break;
		}
		if (!collidesBitboard(b, p, r, x + 1, y)) {
			if (enqueue(x + 1, y, r, curId, ACT_R)) break;
		}
		if (maxRot > 1) {
			for (let dir = 1; dir >= -1; dir -= 2) {
				const nr = ((r + dir + 4) & 3) as Rotation;
				const act = dir === 1 ? ACT_CW : ACT_CCW;
				for (let k = 0; k < kicks.length; k += 1) {
					const nx = x + kicks[k].x;
					const ny = y + kicks[k].y;
					if (nx < -2 || nx > 9 || ny < -2 || ny > 19) continue;
					if (!collidesBitboard(b, p, nr, nx, ny)) {
						if (enqueue(nx, ny, nr, curId, act)) {
							break;
						}
						break;
					}
				}
				if (goalId !== -1) break;
			}
			if (goalId !== -1) break;
		}
		if (!collidesBitboard(b, p, r, x, y + 1)) {
			if (enqueue(x, y + 1, r, curId, ACT_D)) break;
		}
	}

	if (goalId === -1) return null;

	const path: PlanMove[] = [];
	let cur = goalId;
	while (cur !== startId && cur !== -1) {
		const act = bfsAction[cur];
		if (act !== ACT_NONE) {
			path.push(ACT_TO_MOVE[act]);
		}
		cur = bfsParent[cur];
	}
	path.reverse();
	path.push("DROP");
	return path;
}
