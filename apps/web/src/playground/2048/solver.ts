import {
	ALL_DIRS,
	applyMove,
	countBitboardEmpties,
	type Dir,
	ensureBitboardTables,
	evaluateBitboard,
	type Grid,
	maxExp,
	moveBitboardInto,
	packGridToHi,
	packGridToLo,
	ROW_LEFT,
	ROW_RIGHT,
} from "./engine";

export type SolveOptions = {
	/** Time budget in milliseconds for probability-driven iterative deepening. */
	budgetMs: number;
	/** Maximum deepening step index (0..6). Defaults to all 7 steps (up to depth 13). */
	maxStep?: number;
};

export type SolveResult = {
	dir: Dir | null;
	depth: number;
	nodes: number;
	score: number;
	elapsedMs: number;
};

export type AutoplaySolver = {
	findBestMove: (grid: Grid, options: number | SolveOptions) => Dir | null;
	solve: (grid: Grid, options: SolveOptions) => SolveResult;
};

// Fixed-size flat typed-array transposition table (131,072 entries, ~3 MB, zero GC)
const TT_BITS = 17;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const MAX_CACHE_DEPTH = 15;

// Probability-driven iterative deepening schedule (proven strongest in C tournament:
// 100% 2048/4096/8192, ~58-85% 16384, reaches 32768).
// Step 0 finishes in <0.1ms and guarantees we never fall back to 0-ply greedy;
// deeper steps tighten the cumulative probability threshold so tight boards
// automatically search 9-13 plies deep while open boards stay crisp and balanced.
const CPROB_SCHEDULE = [
	0.015, 0.004, 0.001, 0.0003, 0.0001, 0.00003, 0.00001,
] as const;
const DEPTH_SCHEDULE = [3, 5, 7, 9, 11, 12, 13] as const;

export function createAutoplaySolver(): AutoplaySolver {
	ensureBitboardTables();

	const ttLo = new Uint32Array(TT_SIZE);
	const ttHi = new Uint32Array(TT_SIZE);
	const ttVal = new Float64Array(TT_SIZE);
	const ttCprob = new Float32Array(TT_SIZE);
	// Packs (generation << 4) | (depth & 0xf)
	const ttMeta = new Uint32Array(TT_SIZE);

	let generation = 0;
	let deadline = 0;
	let timedOut = false;
	let nodes = 0;
	let enforceDeadline = false;
	let cprobThresh: number = CPROB_SCHEDULE[0];

	const checkDeadline = (): boolean => {
		if (timedOut) return true;
		if (
			enforceDeadline &&
			(nodes & 255) === 0 &&
			performance.now() >= deadline
		) {
			timedOut = true;
			return true;
		}
		return false;
	};

	const hashBoard = (lo: number, hi: number): number => {
		let h = Math.imul(lo ^ (lo >>> 16), 0x45d9f3b);
		h ^= Math.imul(hi ^ (hi >>> 16), 0x27d4eb2d);
		h ^= h >>> 15;
		return h & TT_MASK;
	};

	// Chance node (after player move, before random 2/4 tile spawn).
	const scoreChanceNode = (
		lo: number,
		hi: number,
		depth: number,
		cprob: number,
	): number => {
		nodes += 1;
		if (cprob < cprobThresh || depth <= 0) {
			return evaluateBitboard(lo, hi);
		}
		if (checkDeadline()) {
			return 0;
		}

		const canCache = depth <= MAX_CACHE_DEPTH;
		let slot = 0;
		if (canCache) {
			slot = hashBoard(lo, hi);
			const meta = ttMeta[slot];
			if (
				meta >>> 4 === generation &&
				(meta & 0xf) >= depth &&
				ttLo[slot] === lo &&
				ttHi[slot] === hi &&
				ttCprob[slot] >= cprob
			) {
				return ttVal[slot];
			}
		}

		const empties = countBitboardEmpties(lo, hi);
		if (empties === 0) {
			return scoreMoveNode(lo, hi, depth, cprob);
		}

		const cellProb = cprob / empties;
		const probTwo = cellProb * 0.9;
		const probFour = cellProb * 0.1;
		let total = 0;

		// Iterate empty nibbles in lo (cells 0..7)
		let v = lo;
		for (let i = 0; i < 8; i += 1) {
			if ((v & 0xf) === 0) {
				const shift = i * 4;
				const loWithTwo = (lo | (1 << shift)) >>> 0;
				const loWithFour = (lo | (2 << shift)) >>> 0;
				total +=
					0.9 * scoreMoveNode(loWithTwo, hi, depth - 1, probTwo) +
					0.1 * scoreMoveNode(loWithFour, hi, depth - 1, probFour);
				if (timedOut) return 0;
			}
			v >>>= 4;
		}

		// Iterate empty nibbles in hi (cells 8..15)
		v = hi;
		for (let i = 0; i < 8; i += 1) {
			if ((v & 0xf) === 0) {
				const shift = i * 4;
				const hiWithTwo = (hi | (1 << shift)) >>> 0;
				const hiWithFour = (hi | (2 << shift)) >>> 0;
				total +=
					0.9 * scoreMoveNode(lo, hiWithTwo, depth - 1, probTwo) +
					0.1 * scoreMoveNode(lo, hiWithFour, depth - 1, probFour);
				if (timedOut) return 0;
			}
			v >>>= 4;
		}

		const avg = total / empties;

		// Only store if the entire subtree completed cleanly (never poison TT on timeout)
		if (canCache && !timedOut) {
			ttLo[slot] = lo;
			ttHi[slot] = hi;
			ttVal[slot] = avg;
			ttCprob[slot] = cprob;
			ttMeta[slot] = (generation << 4) | depth;
		}

		return avg;
	};

	// Player decision node (maximize over all 4 directions).
	// Computes row & column splits once per node (avoiding duplicate transposes for Up/Down)
	// and evaluates leaves inline when depth === 0. Returns 0 if no legal move exists (game over).
	const scoreMoveNode = (
		lo: number,
		hi: number,
		depth: number,
		cprob: number,
	): number => {
		if (checkDeadline()) {
			return 0;
		}

		const r0 = lo & 0xffff;
		const r1 = lo >>> 16;
		const r2 = hi & 0xffff;
		const r3 = hi >>> 16;

		let best = 0;

		// Dir 0: Left
		const leftLo = (ROW_LEFT[r0] | (ROW_LEFT[r1] << 16)) >>> 0;
		const leftHi = (ROW_LEFT[r2] | (ROW_LEFT[r3] << 16)) >>> 0;
		if (leftLo !== lo || leftHi !== hi) {
			const s =
				depth === 0
					? ((nodes += 1), evaluateBitboard(leftLo, leftHi))
					: scoreChanceNode(leftLo, leftHi, depth, cprob);
			if (timedOut) return 0;
			if (s > best) best = s;
		}

		// Dir 2: Right
		const rightLo = (ROW_RIGHT[r0] | (ROW_RIGHT[r1] << 16)) >>> 0;
		const rightHi = (ROW_RIGHT[r2] | (ROW_RIGHT[r3] << 16)) >>> 0;
		if (rightLo !== lo || rightHi !== hi) {
			const s =
				depth === 0
					? ((nodes += 1), evaluateBitboard(rightLo, rightHi))
					: scoreChanceNode(rightLo, rightHi, depth, cprob);
			if (timedOut) return 0;
			if (s > best) best = s;
		}

		// Shared transpose for Up (Dir 1) and Down (Dir 3)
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

		// Dir 1: Up
		const u0 = ROW_LEFT[c0];
		const u1 = ROW_LEFT[c1];
		const u2 = ROW_LEFT[c2];
		const u3 = ROW_LEFT[c3];
		if (u0 !== c0 || u1 !== c1 || u2 !== c2 || u3 !== c3) {
			const ur0 =
				(u0 & 0x000f) |
				((u1 & 0x000f) << 4) |
				((u2 & 0x000f) << 8) |
				((u3 & 0x000f) << 12);
			const ur1 =
				((u0 >>> 4) & 0x000f) |
				(u1 & 0x00f0) |
				((u2 & 0x00f0) << 4) |
				((u3 & 0x00f0) << 8);
			const ur2 =
				((u0 >>> 8) & 0x000f) |
				((u1 >>> 4) & 0x00f0) |
				(u2 & 0x0f00) |
				((u3 & 0x0f00) << 4);
			const ur3 =
				(u0 >>> 12) |
				((u1 >>> 8) & 0x00f0) |
				((u2 >>> 4) & 0x0f00) |
				(u3 & 0xf000);
			const upLo = (ur0 | (ur1 << 16)) >>> 0;
			const upHi = (ur2 | (ur3 << 16)) >>> 0;
			const s =
				depth === 0
					? ((nodes += 1), evaluateBitboard(upLo, upHi))
					: scoreChanceNode(upLo, upHi, depth, cprob);
			if (timedOut) return 0;
			if (s > best) best = s;
		}

		// Dir 3: Down
		const d0 = ROW_RIGHT[c0];
		const d1 = ROW_RIGHT[c1];
		const d2 = ROW_RIGHT[c2];
		const d3 = ROW_RIGHT[c3];
		if (d0 !== c0 || d1 !== c1 || d2 !== c2 || d3 !== c3) {
			const dr0 =
				(d0 & 0x000f) |
				((d1 & 0x000f) << 4) |
				((d2 & 0x000f) << 8) |
				((d3 & 0x000f) << 12);
			const dr1 =
				((d0 >>> 4) & 0x000f) |
				(d1 & 0x00f0) |
				((d2 & 0x00f0) << 4) |
				((d3 & 0x00f0) << 8);
			const dr2 =
				((d0 >>> 8) & 0x000f) |
				((d1 >>> 4) & 0x00f0) |
				(d2 & 0x0f00) |
				((d3 & 0x0f00) << 4);
			const dr3 =
				(d0 >>> 12) |
				((d1 >>> 8) & 0x00f0) |
				((d2 >>> 4) & 0x0f00) |
				(d3 & 0xf000);
			const downLo = (dr0 | (dr1 << 16)) >>> 0;
			const downHi = (dr2 | (dr3 << 16)) >>> 0;
			const s =
				depth === 0
					? ((nodes += 1), evaluateBitboard(downLo, downHi))
					: scoreChanceNode(downLo, downHi, depth, cprob);
			if (timedOut) return 0;
			if (s > best) best = s;
		}

		return best;
	};

	const solve = (grid: Grid, options: SolveOptions): SolveResult => {
		const start = performance.now();
		const hasOverflowTile = maxExp(grid) >= 16;

		// Collect legal root moves (using exact Grid rules if a 65536+ tile exists)
		const legalMoves: Array<{
			dir: Dir;
			lo: number;
			hi: number;
			score: number;
		}> = [];

		const rootLo = packGridToLo(grid);
		const rootHi = packGridToHi(grid);
		const rootScratch = new Uint32Array(2);

		for (const dir of ALL_DIRS) {
			if (hasOverflowTile) {
				const exact = applyMove(grid, dir);
				if (!exact.moved) continue;
				const nextLo = packGridToLo(exact.grid);
				const nextHi = packGridToHi(exact.grid);
				legalMoves.push({
					dir,
					lo: nextLo,
					hi: nextHi,
					score: evaluateBitboard(nextLo, nextHi),
				});
			} else if (moveBitboardInto(rootLo, rootHi, dir, rootScratch, 0)) {
				const nextLo = rootScratch[0];
				const nextHi = rootScratch[1];
				legalMoves.push({
					dir,
					lo: nextLo,
					hi: nextHi,
					score: evaluateBitboard(nextLo, nextHi),
				});
			}
		}

		if (legalMoves.length === 0) {
			return {
				dir: null,
				depth: 0,
				nodes: 0,
				score: 0,
				elapsedMs: performance.now() - start,
			};
		}

		if (legalMoves.length === 1) {
			return {
				dir: legalMoves[0].dir,
				depth: 0,
				nodes: 1,
				score: legalMoves[0].score,
				elapsedMs: performance.now() - start,
			};
		}

		// Order root moves best-first by immediate heuristic
		legalMoves.sort((a, b) => b.score - a.score);

		generation = (generation + 1) & 0x07ff_ffff;
		if (generation === 0) {
			ttMeta.fill(0);
			generation = 1;
		}

		const budgetMs = Math.max(1, options.budgetMs);
		deadline = start + budgetMs;
		nodes = 0;

		const maxStep = Math.min(
			CPROB_SCHEDULE.length - 1,
			options.maxStep ?? CPROB_SCHEDULE.length - 1,
		);

		let bestDir: Dir = legalMoves[0].dir;
		let bestScore = legalMoves[0].score;
		let completedDepth = 0;

		for (let step = 0; step <= maxStep; step += 1) {
			cprobThresh = CPROB_SCHEDULE[step];
			const stepDepth = DEPTH_SCHEDULE[step];
			// Step 0 always completes so we never fall back to 0-ply greedy
			enforceDeadline = step > 0;
			timedOut = false;

			if (enforceDeadline && performance.now() >= deadline) {
				break;
			}

			let iterBestDir: Dir = legalMoves[0].dir;
			let iterBestScore = -1;

			for (let i = 0; i < legalMoves.length; i += 1) {
				const candidate = legalMoves[i];
				const score = scoreChanceNode(
					candidate.lo,
					candidate.hi,
					stepDepth,
					1.0,
				);
				if (timedOut) break;
				candidate.score = score;
				if (score > iterBestScore) {
					iterBestScore = score;
					iterBestDir = candidate.dir;
				}
			}

			if (timedOut) {
				break;
			}

			bestDir = iterBestDir;
			bestScore = iterBestScore;
			completedDepth = stepDepth;

			legalMoves.sort((a, b) => b.score - a.score);

			// Next step expands ~3-4x more nodes; stop cleanly if >60% of budget is spent
			if (performance.now() - start > budgetMs * 0.6) {
				break;
			}
		}

		return {
			dir: bestDir,
			depth: completedDepth,
			nodes,
			score: bestScore,
			elapsedMs: performance.now() - start,
		};
	};

	return {
		solve,
		findBestMove(grid: Grid, options: number | SolveOptions): Dir | null {
			const normalized: SolveOptions =
				typeof options === "number" ? { budgetMs: options } : options;
			return solve(grid, normalized).dir;
		},
	};
}
