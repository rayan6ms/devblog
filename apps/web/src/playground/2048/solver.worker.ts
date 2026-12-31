import type { Grid } from "./engine";
import {
	createAutoplaySolver,
	type SolveOptions,
	type SolveResult,
} from "./solver";

export type SolverWorkerRequest = {
	id: number;
	grid: Grid;
	options: SolveOptions;
};

export type SolverWorkerResponse = {
	id: number;
	result: SolveResult;
};

const solver = createAutoplaySolver();

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
	const { id, grid, options } = event.data;
	const result = solver.solve(grid, options);
	const response: SolverWorkerResponse = { id, result };
	self.postMessage(response);
};
