import { describe, expect, it } from "bun:test";
import {
	type ActivePiece,
	type Board,
	COLS,
	ORDER,
	PIECE_TO_ID,
	type PieceKey,
	type PlanMove,
	ROWS,
	type Rotation,
	clearCompletedLines,
	collides,
	collidesBitboard,
	createEmptyBoard,
	ensureTetrisTables,
	findActionPath,
	generateReachablePlacements,
	getKicksFor,
	normalizeRotation,
	packBoard,
	placeAndClearBitboard,
	placePiece,
	spawnXFor,
} from "./engine";
import { planBestTetrisMove } from "./solver";
import { createTetrisSolverClient } from "./solverClient";

function makeRng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 0x1_0000_0000;
	};
}

function replayMoves(
	board: Board,
	initialActive: ActivePiece,
	moves: readonly PlanMove[],
): ActivePiece {
	let active = { ...initialActive };
	for (const step of moves) {
		if (step === "L") {
			const cand = { ...active, x: active.x - 1 };
			expect(collides(board, cand)).toBe(false);
			active = cand;
		} else if (step === "R") {
			const cand = { ...active, x: active.x + 1 };
			expect(collides(board, cand)).toBe(false);
			active = cand;
		} else if (step === "D") {
			const cand = { ...active, y: active.y + 1 };
			expect(collides(board, cand)).toBe(false);
			active = cand;
		} else if (step === "CW" || step === "CCW") {
			const dir = step === "CW" ? 1 : -1;
			const nextRot = normalizeRotation(active.rotation + dir);
			const kicks = getKicksFor(active.key);
			let rotated = false;
			for (const kick of kicks) {
				const cand: ActivePiece = {
					...active,
					rotation: nextRot,
					x: active.x + kick.x,
					y: active.y + kick.y,
				};
				if (!collides(board, cand)) {
					active = cand;
					rotated = true;
					break;
				}
			}
			expect(rotated).toBe(true);
		} else if (step === "DROP") {
			while (!collides(board, { ...active, y: active.y + 1 })) {
				active = { ...active, y: active.y + 1 };
			}
		}
	}
	return active;
}

describe("Tetris bitboard engine, BFS pathfinder & Cold-Clear beam solver", () => {
	ensureTetrisTables();

	it("matches exact Board collision, placement, and line clears across random boards", () => {
		const rng = makeRng(7772048);
		const scratch = new Uint16Array(ROWS);

		for (let i = 0; i < 300; i += 1) {
			const board = createEmptyBoard();
			for (let r = 10; r < ROWS; r += 1) {
				for (let c = 0; c < COLS; c += 1) {
					if (rng() < 0.65) board[r][c] = "J";
				}
			}
			const bit = packBoard(board);
			const key = ORDER[Math.floor(rng() * ORDER.length)];
			const id = PIECE_TO_ID[key];
			const rot = Math.floor(rng() * 4) as Rotation;
			const x = -1 + Math.floor(rng() * 10);
			const y = 6 + Math.floor(rng() * 12);

			const exactCol = collides(board, { key, rotation: rot, x, y });
			expect(collidesBitboard(bit, id, rot, x, y)).toBe(exactCol);

			if (!exactCol) {
				const exactPlaced = clearCompletedLines(
					placePiece(board, { key, rotation: rot, x, y }),
				);
				const bitRes = placeAndClearBitboard(bit, id, rot, x, y, scratch);
				expect(bitRes.cleared).toBe(exactPlaced.cleared);
				expect(Array.from(scratch)).toEqual(Array.from(packBoard(exactPlaced.board)));
			}
		}
	});

	it("finds and replays a legal overhang-tuck path unreachable by straight hard drop", () => {
		const board = createEmptyBoard();
		// Build a 1-row overhang ceiling on row 18 covering cols 0..3, leaving cols 0..3 open on row 19!
		for (let c = 0; c < 4; c += 1) {
			board[18][c] = "J";
		}
		const bit = packBoard(board);
		// Horizontal I-piece (rot=0, blocks at dy=1, dx=0..3) at (x=0, y=18) sits in row 19 cols 0..3
		// strictly underneath the row-18 ceiling!
		const target = { x: 0, y: 18, rotation: 0 as Rotation };

		const placements = generateReachablePlacements(bit, PIECE_TO_ID.I, true);
		expect(
			placements.some(
				(p) => p.x === target.x && p.y === target.y && p.rotation === target.rotation,
			),
		).toBe(true);

		const path = findActionPath(
			bit,
			PIECE_TO_ID.I,
			spawnXFor("I"),
			-2,
			0,
			target,
		);
		expect(path).not.toBeNull();
		expect(path).toContain("D");

		const landed = replayMoves(
			board,
			{ key: "I", rotation: 0, x: spawnXFor("I"), y: -2 },
			path!,
		);
		expect(landed.x).toBe(target.x);
		expect(landed.y).toBe(target.y);
		expect(landed.rotation).toBe(target.rotation);
	});

	it("executes a full 250-piece 7-bag game cleanly with high 4-line Tetris rate", () => {
		const rng = makeRng(133742);
		let bag: PieceKey[] = [];
		const nextQueue: PieceKey[] = [];
		const draw = (): PieceKey => {
			if (bag.length === 0) {
				bag = ORDER.slice();
				for (let i = bag.length - 1; i > 0; i -= 1) {
					const j = Math.floor(rng() * (i + 1));
					[bag[i], bag[j]] = [bag[j], bag[i]];
				}
			}
			return bag.pop()!;
		};
		while (nextQueue.length < 5) nextQueue.push(draw());

		let board = createEmptyBoard();
		let hold: PieceKey | null = null;
		let lines = 0;
		let tetrises = 0;

		for (let pieceIdx = 0; pieceIdx < 250; pieceIdx += 1) {
			const activeKey = nextQueue.shift()!;
			nextQueue.push(draw());
			const active: ActivePiece = {
				key: activeKey,
				rotation: 0,
				x: spawnXFor(activeKey),
				y: -2,
			};
			expect(collides(board, active)).toBe(false);

			const plan = planBestTetrisMove({
				board,
				active,
				hold,
				canHold: true,
				nextQueue,
				lookahead: 3,
				beamWidth: 10,
			});
			expect(plan).not.toBeNull();

			let placedStart = active;
			let moves = plan!.moves;
			if (plan!.useHold) {
				expect(moves[0]).toBe("HOLD");
				moves = moves.slice(1);
				if (hold !== null) {
					const swapKey = hold;
					hold = activeKey;
					placedStart = {
						key: swapKey,
						rotation: 0,
						x: spawnXFor(swapKey),
						y: -2,
					};
				} else {
					hold = activeKey;
					const nextKey = nextQueue.shift()!;
					nextQueue.push(draw());
					placedStart = {
						key: nextKey,
						rotation: 0,
						x: spawnXFor(nextKey),
						y: -2,
					};
				}
			}

			const landed = replayMoves(board, placedStart, moves);
			expect(landed.x).toBe(plan!.target.x);
			expect(landed.y).toBe(plan!.target.y);
			expect(landed.rotation).toBe(plan!.target.rotation);

			const cleared = clearCompletedLines(placePiece(board, landed));
			board = cleared.board;
			lines += cleared.cleared;
			if (cleared.cleared >= 4) tetrises += 1;
		}

		expect(lines).toBeGreaterThanOrEqual(80);
		const tetrisRate = (tetrises * 4) / lines;
		expect(tetrisRate).toBeGreaterThan(0.75);
	});

	it("cancels stale async requests cleanly in TetrisSolverClient fallback mode", async () => {
		const client = createTetrisSolverClient();
		const board = createEmptyBoard();
		const request = {
			board,
			active: { key: "T" as PieceKey, rotation: 0 as Rotation, x: 3, y: -2 },
			hold: null,
			canHold: true,
			nextQueue: ["I", "O", "J", "L", "S"] as PieceKey[],
			lookahead: 2,
			beamWidth: 8,
		};

		const first = client.planAsync(request);
		client.cancelPending();
		expect(await first).toBeNull();

		const second = await client.planAsync(request);
		expect(second).not.toBeNull();
		expect(second?.moves.at(-1)).toBe("DROP");
		client.destroy();
	});
});
