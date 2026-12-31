import { describe, expect, it } from "bun:test";
import {
	ALL_DIRS,
	addRandomTile,
	applyMove,
	countBitboardEmpties,
	emptyGrid,
	ensureBitboardTables,
	evaluateBitboard,
	type Grid,
	getEmptyCells,
	hasMovesAvailable,
	maxTile,
	moveBitboardInto,
	packGridToHi,
	packGridToLo,
} from "./engine";
import { createAutoplaySolver } from "./solver";
import { createSolverClient } from "./solverClient";

function makeRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x1_0000_0000;
	};
}

describe("2048 bitboard engine & expectimax solver", () => {
	ensureBitboardTables();

	it("matches exact grid moves across 2,000 random boards in all 4 directions", () => {
		const rng = makeRng(204801);
		const out = new Uint32Array(2);

		for (let i = 0; i < 2000; i += 1) {
			const grid = emptyGrid();
			for (let r = 0; r < 4; r += 1) {
				for (let c = 0; c < 4; c += 1) {
					grid[r][c] = rng() < 0.3 ? 0 : 1 + Math.floor(rng() * 13);
				}
			}
			const lo = packGridToLo(grid);
			const hi = packGridToHi(grid);
			expect(countBitboardEmpties(lo, hi)).toBe(getEmptyCells(grid).length);

			for (const dir of ALL_DIRS) {
				const exact = applyMove(grid, dir);
				const moved = moveBitboardInto(lo, hi, dir, out, 0);
				expect(moved).toBe(exact.moved);
				expect(out[0]).toBe(packGridToLo(exact.grid));
				expect(out[1]).toBe(packGridToHi(exact.grid));
			}
		}
	});

	it("scores monotonic corner-anchored boards higher than sandwiched traps", () => {
		const cleanSnake: Grid = [
			[11, 10, 9, 8],
			[4, 5, 6, 7],
			[3, 2, 1, 0],
			[0, 0, 0, 0],
		];
		const sandwichedTrap: Grid = [
			[11, 1, 10, 8],
			[4, 9, 2, 7],
			[3, 5, 6, 0],
			[0, 0, 0, 0],
		];

		const cleanScore = evaluateBitboard(
			packGridToLo(cleanSnake),
			packGridToHi(cleanSnake),
		);
		const trapScore = evaluateBitboard(
			packGridToLo(sandwichedTrap),
			packGridToHi(sandwichedTrap),
		);
		expect(cleanScore).toBeGreaterThan(trapScore);
	});

	it("returns null on a dead board and avoids lethal moves when survival exists", () => {
		const solver = createAutoplaySolver();

		const deadBoard: Grid = [
			[1, 2, 3, 4],
			[5, 6, 7, 8],
			[9, 10, 11, 12],
			[2, 3, 4, 5],
		];
		expect(hasMovesAvailable(deadBoard)).toBe(false);
		expect(solver.findBestMove(deadBoard, 10)).toBeNull();

		// Moving Left/Right is illegal; Down leaves a full dead board after any spawn,
		// whereas Up merges two 1s and creates space + follow-up merges.
		const survivalBoard: Grid = [
			[1, 2, 3, 4],
			[1, 6, 7, 8],
			[9, 10, 11, 12],
			[2, 3, 4, 5],
		];
		const move = solver.findBestMove(survivalBoard, 15);
		expect(move).not.toBeNull();
		if (move !== null) {
			expect(applyMove(survivalBoard, move).moved).toBe(true);
		}
	});

	it("safely handles 65536 (exp 16) overflow tiles at the root without illegal moves", () => {
		const solver = createAutoplaySolver();
		const overflowBoard: Grid = [
			[16, 15, 14, 13],
			[9, 10, 11, 12],
			[8, 7, 6, 5],
			[1, 2, 3, 0],
		];
		// Note: 16 (65536) and 15 (32768) must NOT merge when moving left/right!
		const leftResult = applyMove(overflowBoard, 0);
		expect(leftResult.grid[0][0]).toBe(16);
		expect(leftResult.grid[0][1]).toBe(15);

		const move = solver.findBestMove(overflowBoard, 10);
		expect(move).not.toBeNull();
		if (move !== null) {
			expect(applyMove(overflowBoard, move).moved).toBe(true);
		}
	});

	it("reaches 2048+ reliably in a fast full-game run", () => {
		const solver = createAutoplaySolver();
		const rng = makeRng(424242);
		let grid = emptyGrid();
		addRandomTile(grid, rng);
		addRandomTile(grid, rng);

		let score = 0;
		let moves = 0;
		while (hasMovesAvailable(grid) && maxTile(grid) < 2048 && moves < 2500) {
			const res = solver.solve(grid, { budgetMs: 3, maxStep: 3 });
			if (res.dir === null) break;
			const moved = applyMove(grid, res.dir);
			expect(moved.moved).toBe(true);
			grid = moved.grid;
			score += moved.gained;
			moves += 1;
			addRandomTile(grid, rng);
		}

		expect(maxTile(grid)).toBeGreaterThanOrEqual(2048);
		expect(score).toBeGreaterThan(15_000);
	});

	it("cancels stale async requests cleanly in SolverClient fallback mode", async () => {
		const client = createSolverClient();
		const grid: Grid = [
			[2, 1, 0, 0],
			[0, 0, 0, 0],
			[0, 0, 0, 0],
			[0, 0, 0, 0],
		];

		const firstPromise = client.solveAsync(grid, { budgetMs: 5, maxStep: 2 });
		client.cancelPending();
		const firstResult = await firstPromise;
		expect(firstResult).toBeNull();

		const secondResult = await client.solveAsync(grid, {
			budgetMs: 5,
			maxStep: 2,
		});
		expect(secondResult).not.toBeNull();
		expect(secondResult?.dir).not.toBeNull();
		client.destroy();
	});
});
