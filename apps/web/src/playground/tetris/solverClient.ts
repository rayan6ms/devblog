import {
	planBestTetrisMove,
	type TetrisPlan,
	type TetrisSolveRequest,
} from "./solver";
import type {
	TetrisWorkerRequest,
	TetrisWorkerResponse,
} from "./solver.worker";

export type TetrisSolverClient = {
	planAsync: (request: TetrisSolveRequest) => Promise<TetrisPlan | null>;
	cancelPending: () => void;
	destroy: () => void;
};

type PendingResolver = {
	id: number;
	resolve: (plan: TetrisPlan | null) => void;
};

export function createTetrisSolverClient(): TetrisSolverClient {
	let worker: Worker | null = null;
	let destroyed = false;
	let workerFailed = false;
	let nextRequestId = 0;
	let activeRequestId = 0;
	let pending: PendingResolver | null = null;

	const settlePending = (value: TetrisPlan | null) => {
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
			instance.onmessage = (event: MessageEvent<TetrisWorkerResponse>) => {
				const { id, plan } = event.data;
				if (destroyed || id !== activeRequestId) return;
				settlePending(plan);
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

	const cancelPending = () => {
		activeRequestId = ++nextRequestId;
		settlePending(null);
	};

	const planAsync = (
		request: TetrisSolveRequest,
	): Promise<TetrisPlan | null> => {
		if (destroyed) return Promise.resolve(null);

		settlePending(null);
		const id = ++nextRequestId;
		activeRequestId = id;

		const bgWorker = ensureWorker();
		if (bgWorker) {
			return new Promise<TetrisPlan | null>((resolve) => {
				pending = { id, resolve };
				const message: TetrisWorkerRequest = { id, request };
				bgWorker.postMessage(message);
			});
		}

		return new Promise<TetrisPlan | null>((resolve) => {
			pending = { id, resolve };
			setTimeout(() => {
				if (destroyed || id !== activeRequestId) {
					if (pending?.id === id) settlePending(null);
					return;
				}
				const plan = planBestTetrisMove(request);
				if (destroyed || id !== activeRequestId) {
					if (pending?.id === id) settlePending(null);
					return;
				}
				settlePending(plan);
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
	};

	return {
		planAsync,
		cancelPending,
		destroy,
	};
}
