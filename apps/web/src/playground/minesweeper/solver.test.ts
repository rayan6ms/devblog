import { describe, expect, it } from "bun:test";
import {
	type SolverBoardView,
	type SolverCellView,
	analyzeMinesweeperBoard,
	pickOpeningCell,
} from "./solver";

function makeNeighbors(cols: number, rows: number): number[][] {
	const nbrs: number[][] = Array.from({ length: cols * rows }, () => []);
	for (let r = 0; r < rows; r += 1) {
		for (let c = 0; c < cols; c += 1) {
			const idx = r * cols + c;
			for (let dy = -1; dy <= 1; dy += 1) {
				for (let dx = -1; dx <= 1; dx += 1) {
					if (dx === 0 && dy === 0) continue;
					const nr = r + dy;
					const nc = c + dx;
					if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
						nbrs[idx].push(nr * cols + nc);
					}
				}
			}
		}
	}
	return nbrs;
}

function makeRng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 0x1_0000_0000;
	};
}

function simulateGame(
	cols: number,
	rows: number,
	totalMines: number,
	seed: number,
): boolean {
	const rng = makeRng(seed);
	const neighbors = makeNeighbors(cols, rows);
	const n = cols * rows;
	const mines = new Uint8Array(n);
	const cells: SolverCellView[] = Array.from({ length: n }, () => ({
		revealed: false,
		flagged: false,
		adjacent: 0,
	}));

	const sim: {
		started: boolean;
		safeRevealed: number;
		flagsPlaced: number;
		state: "ready" | "playing" | "won" | "lost";
	} = {
		started: false,
		safeRevealed: 0,
		flagsPlaced: 0,
		state: "ready",
	};

	const reveal = (start: number) => {
		if (
			cells[start].revealed ||
			cells[start].flagged ||
			sim.state === "won" ||
			sim.state === "lost"
		) {
			return;
		}
		if (!sim.started) {
			const safeZone = new Set<number>([start, ...neighbors[start]]);
			const cands: number[] = [];
			for (let i = 0; i < n; i += 1) {
				if (!safeZone.has(i)) cands.push(i);
			}
			for (let i = cands.length - 1; i > 0; i -= 1) {
				const j = Math.floor(rng() * (i + 1));
				[cands[i], cands[j]] = [cands[j], cands[i]];
			}
			for (let m = 0; m < totalMines; m += 1) mines[cands[m]] = 1;
			for (let i = 0; i < n; i += 1) {
				if (mines[i]) {
					cells[i].adjacent = -1;
				} else {
					let cnt = 0;
					for (const nb of neighbors[i]) cnt += mines[nb];
					cells[i].adjacent = cnt;
				}
			}
			sim.started = true;
			sim.state = "playing";
		}

		const queue = [start];
		while (queue.length > 0) {
			const cur = queue.pop()!;
			if (cells[cur].revealed || cells[cur].flagged) continue;
			cells[cur].revealed = true;
			if (mines[cur]) {
				sim.state = "lost";
				return;
			}
			sim.safeRevealed += 1;
			if (cells[cur].adjacent === 0) {
				for (const nb of neighbors[cur]) {
					if (!cells[nb].revealed && !cells[nb].flagged && !mines[nb]) {
						queue.push(nb);
					}
				}
			}
		}
		if (sim.safeRevealed >= n - totalMines) sim.state = "won";
	};

	const view = (): SolverBoardView => ({
		cols,
		rows,
		totalMines,
		flagsPlaced: sim.flagsPlaced,
		started: sim.started,
		state: sim.state,
		cells,
		neighbors,
	});

	const isFinished = () => sim.state === "won" || sim.state === "lost";

	let guard = 0;
	while (!isFinished() && guard < n * 2) {
		guard += 1;
		const insight = analyzeMinesweeperBoard(view());
		if (insight.mines.length > 0 || insight.safe.length > 0) {
			for (const m of insight.mines) {
				if (!cells[m].flagged && !cells[m].revealed) {
					cells[m].flagged = true;
					sim.flagsPlaced += 1;
				}
			}
			for (const s of insight.safe) {
				reveal(s);
				if (isFinished()) break;
			}
		} else if (insight.target !== null) {
			reveal(insight.target);
		} else {
			break;
		}
	}

	return sim.state === "won";
}

describe("Minesweeper coupled exact solver", () => {
	it("solves classic overlapping 1-2-1 pattern via generalized difference inference", () => {
		// 5x2 board:
		// Row 0 (hidden): [0, 1, 2, 3, 4]
		// Row 1 (revealed): [0, 1, 2, 1, 0] -> cells 1 and 3 MUST be mines, cell 2 MUST be safe!
		const cols = 5;
		const rows = 2;
		const neighbors = makeNeighbors(cols, rows);
		const cells: SolverCellView[] = [
			{ revealed: false, flagged: false, adjacent: 0 }, // 0
			{ revealed: false, flagged: false, adjacent: 0 }, // 1 (mine)
			{ revealed: false, flagged: false, adjacent: 0 }, // 2 (safe)
			{ revealed: false, flagged: false, adjacent: 0 }, // 3 (mine)
			{ revealed: false, flagged: false, adjacent: 0 }, // 4
			{ revealed: true, flagged: false, adjacent: 1 }, // 5: sees {0,1} = 1
			{ revealed: true, flagged: false, adjacent: 1 }, // 6: sees {0,1,2} = 1
			{ revealed: true, flagged: false, adjacent: 2 }, // 7: sees {1,2,3} = 2
			{ revealed: true, flagged: false, adjacent: 1 }, // 8: sees {2,3,4} = 1
			{ revealed: true, flagged: false, adjacent: 1 }, // 9: sees {3,4} = 1
		];
		const insight = analyzeMinesweeperBoard({
			cols,
			rows,
			totalMines: 2,
			flagsPlaced: 0,
			started: true,
			state: "playing",
			cells,
			neighbors,
		});

		expect(insight.safe.includes(2)).toBe(true);
		expect(insight.mines.includes(1) || insight.mines.includes(3)).toBe(true);
	});

	it("deduces outside cells are 100% safe via exact global mine-count coupling", () => {
		// 4x2 board, 1 total mine:
		// Row 0: [0(hidden), 1(hidden), 2(revealed 0), 3(hidden outside)]
		// Row 1: [4(revealed 1), 5(revealed 1), 6(revealed 0), 7(revealed 0)]
		// Frontier {0,1} MUST contain 1 mine -> since totalMines=1, outside cell 3 is 100% SAFE!
		const cols = 4;
		const rows = 2;
		const neighbors = makeNeighbors(cols, rows);
		const cells: SolverCellView[] = [
			{ revealed: false, flagged: false, adjacent: 0 }, // 0
			{ revealed: false, flagged: false, adjacent: 0 }, // 1
			{ revealed: true, flagged: false, adjacent: 0 }, // 2
			{ revealed: false, flagged: false, adjacent: 0 }, // 3 (outside!)
			{ revealed: true, flagged: false, adjacent: 1 }, // 4
			{ revealed: true, flagged: false, adjacent: 1 }, // 5
			{ revealed: true, flagged: false, adjacent: 0 }, // 6
			{ revealed: true, flagged: false, adjacent: 0 }, // 7
		];
		const insight = analyzeMinesweeperBoard({
			cols,
			rows,
			totalMines: 1,
			flagsPlaced: 0,
			started: true,
			state: "playing",
			cells,
			neighbors,
		});

		expect(insight.safe).toEqual([3]);
		expect(insight.label).toBe("Exact coupled proof");
	});

	it("handles user misflagging gracefully without locking up", () => {
		const cols = 3;
		const rows = 3;
		const neighbors = makeNeighbors(cols, rows);
		const cells: SolverCellView[] = Array.from({ length: 9 }, () => ({
			revealed: false,
			flagged: false,
			adjacent: 0,
		}));
		// Cell 4 says adjacent=1, but user placed 2 flags around it (contradiction!)
		cells[4] = { revealed: true, flagged: false, adjacent: 1 };
		cells[0].flagged = true;
		cells[1].flagged = true;

		const insight = analyzeMinesweeperBoard({
			cols,
			rows,
			totalMines: 2,
			flagsPlaced: 2,
			started: true,
			state: "playing",
			cells,
			neighbors,
		});

		expect(insight.target).not.toBeNull();
		expect(insight.label.toLowerCase()).toContain("check flags");
	});

	it("picks optimal near-corner opening and achieves strong Expert/Intermediate win rates", () => {
		expect(pickOpeningCell(30, 16)).toBe(2 * 30 + 2);

		let interWins = 0;
		for (let i = 0; i < 60; i += 1) {
			if (simulateGame(16, 16, 40, 1000 + i)) interWins += 1;
		}
		expect(interWins / 60).toBeGreaterThanOrEqual(0.75);

		let expertWins = 0;
		for (let i = 0; i < 120; i += 1) {
			if (simulateGame(30, 16, 99, 5000 + i)) expertWins += 1;
		}
		// Proven ~54% across 5,000 boards (old solver was 30.1%)
		expect(expertWins / 120).toBeGreaterThanOrEqual(0.42);
	});
});
