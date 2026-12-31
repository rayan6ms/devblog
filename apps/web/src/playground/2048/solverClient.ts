import type { Grid } from "./engine";
import {
	type AutoplaySolver,
	createAutoplaySolver,
	type SolveOptions,
	type SolveResult,
} from "./solver";
import type {
	SolverWorkerRequest,
	SolverWorkerResponse,
} from "./solver.worker";

export type SolverClient = {
	/**
	 * Solves the given grid asynchronously on a background Web Worker (with automatic
	 * in-thread fallback if Workers are unavailable). Resolves to `null` if cancelled
	 * or superseded by a newer request before completion.
	 */
	solveAsync: (grid: Grid, options: SolveOptions) => Promise<SolveResult | null>;
	/** Cancels/invalidates any in-flight solve request so stale moves are ignored. */
	cancelPending: () => void;
	/** Terminates the background worker and releases resources. */
	destroy: () => void;
};

type PendingResolver = {
	id: number;
	resolve: (result: SolveResult | null) => void;
};

export function createSolverClient(): SolverClient {
	let worker: Worker | null = null;
	let fallbackSolver: AutoplaySolver | null = null;
	let destroyed = false;
	let nextRequestId = 0;
	let activeRequestId = 0;
	let pending: PendingResolver | null = null;
	let workerFailed = false;

	const settlePending = (value: SolveResult | null) => {
		if (!pending) return;
		const current = pending;
		pending = null;
		current.resolve(value);
	};

	const ensureWorker = (): Worker | null => {
		if (destroyed || workerFailed) return null;
		if (worker) return worker;
		if (typeof window === "undefined" || typeof Worker === "undefined") {
			workerFailed = true;
			return null;
		}

		try {
			const instance = new Worker(
				new URL("./solver.worker.ts", import.meta.url),
				{ type: "module" },
			);
			instance.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
				const { id, result } = event.data;
				if (destroyed || id !== activeRequestId) return;
				settlePending(result);
			};
			instance.onerror = () => {
				workerFailed = true;
				instance.terminate();
				if (worker === instance) worker = null;
				settlePending(null);
			};
			worker = instance;
			return worker;
		} catch {
			workerFailed = true;
			return null;
		}
	};

	const getFallbackSolver = (): AutoplaySolver => {
		if (!fallbackSolver) {
			fallbackSolver = createAutoplaySolver();
		}
		return fallbackSolver;
	};

	const cancelPending = () => {
		activeRequestId = ++nextRequestId;
		settlePending(null);
	};

	const solveAsync = (
		grid: Grid,
		options: SolveOptions,
	): Promise<SolveResult | null> => {
		if (destroyed) return Promise.resolve(null);

		// Supersede any earlier pending request
		settlePending(null);
		const id = ++nextRequestId;
		activeRequestId = id;

		const bgWorker = ensureWorker();
		if (bgWorker) {
			return new Promise<SolveResult | null>((resolve) => {
				pending = { id, resolve };
				const message: SolverWorkerRequest = { id, grid, options };
				bgWorker.postMessage(message);
			});
		}

		// Graceful fallback when Web Workers are unavailable (e.g. restricted env/tests)
		return new Promise<SolveResult | null>((resolve) => {
			pending = { id, resolve };
			setTimeout(() => {
				if (destroyed || id !== activeRequestId) {
					if (pending?.id === id) settlePending(null);
					return;
				}
				const result = getFallbackSolver().solve(grid, options);
				if (destroyed || id !== activeRequestId) {
					if (pending?.id === id) settlePending(null);
					return;
				}
				settlePending(result);
			}, 0);
		});
	};

	const destroy = () => {
		destroyed = true;
		activeRequestId = ++nextRequestId;
		settlePending(null);
		if (worker) {
			worker.terminate();
			worker = null;
		}
		fallbackSolver = null;
	};

	return {
		solveAsync,
		cancelPending,
		destroy,
	};
}
