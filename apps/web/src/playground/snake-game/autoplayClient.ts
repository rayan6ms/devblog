import { CertifiedSnakeAutoplay, type GridDir } from "./autoplay";
import type { SnakeWorkerRequest, SnakeWorkerResponse } from "./autoplay.worker";

export type SnakePlanResult = {
	appleId: number;
	fromHead: number;
	needInit: boolean;
	replanToken: number;
	plan: Int32Array | null;
};

export type SnakeAutoplayClient = {
	readonly isWorkerMode: () => boolean;
	reset: (boardSize: number) => void;
	invalidate: () => void;
	acceptReplan: (token: number) => void;
	requestPlan: (
		snakeIds: readonly number[],
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
		needInit: boolean,
		planIdx: number,
		onResult: (result: SnakePlanResult) => void,
	) => void;
	destroy: () => void;
};

export function createSnakeAutoplayClient(boardSize: number): SnakeAutoplayClient {
	let worker: Worker | null = null;
	let fallbackPlanner: CertifiedSnakeAutoplay | null = null;
	let destroyed = false;
	let workerFailed = false;
	let nextRequestId = 0;
	let activeInitId = 0;
	let activeReplanId = 0;
	let onInitResult: ((result: SnakePlanResult) => void) | null = null;
	let onReplanResult: ((result: SnakePlanResult) => void) | null = null;

	const getFallback = (): CertifiedSnakeAutoplay => {
		if (!fallbackPlanner || fallbackPlanner.n !== boardSize) {
			fallbackPlanner = new CertifiedSnakeAutoplay(boardSize);
		}
		return fallbackPlanner;
	};

	const ensureWorker = (): Worker | null => {
		if (destroyed || workerFailed) return null;
		if (worker) return worker;
		if (typeof window === "undefined" || typeof Worker === "undefined") {
			workerFailed = true;
			return null;
		}
		try {
			const instance = new Worker(new URL("./autoplay.worker.ts", import.meta.url), {
				type: "module",
			});
			instance.onmessage = (event: MessageEvent<SnakeWorkerResponse>) => {
				if (destroyed) return;
				const data = event.data;
				if (data.needInit) {
					if (data.id !== activeInitId) return;
					const cb = onInitResult;
					onInitResult = null;
					cb?.({
						appleId: data.appleId,
						fromHead: data.fromHead,
						needInit: true,
						replanToken: 0,
						plan: data.plan,
					});
				} else {
					if (data.id !== activeReplanId) return;
					const cb = onReplanResult;
					onReplanResult = null;
					cb?.({
						appleId: data.appleId,
						fromHead: data.fromHead,
						needInit: false,
						replanToken: data.replanToken,
						plan: data.plan,
					});
				}
			};
			instance.onerror = () => {
				workerFailed = true;
				instance.terminate();
				if (worker === instance) worker = null;
				const initCb = onInitResult;
				const replanCb = onReplanResult;
				onInitResult = null;
				onReplanResult = null;
				initCb?.({ appleId: -1, fromHead: -1, needInit: true, replanToken: 0, plan: null });
				replanCb?.({ appleId: -1, fromHead: -1, needInit: false, replanToken: 0, plan: null });
			};
			worker = instance;
			return worker;
		} catch {
			workerFailed = true;
			return null;
		}
	};

	const cancelPending = () => {
		activeInitId = ++nextRequestId;
		activeReplanId = ++nextRequestId;
		onInitResult = null;
		onReplanResult = null;
	};

	const reset = (nextBoardSize: number) => {
		cancelPending();
		const bg = ensureWorker();
		if (bg) {
			const msg: SnakeWorkerRequest = { type: "reset", boardSize: nextBoardSize };
			bg.postMessage(msg);
		} else if (fallbackPlanner) {
			fallbackPlanner.reset();
		}
	};

	const invalidate = () => {
		cancelPending();
		const bg = ensureWorker();
		if (bg) {
			const msg: SnakeWorkerRequest = { type: "invalidate" };
			bg.postMessage(msg);
		} else if (fallbackPlanner) {
			fallbackPlanner.invalidatePlan();
		}
	};

	const acceptReplan = (token: number) => {
		if (token <= 0 || destroyed) return;
		const bg = ensureWorker();
		if (bg) {
			const msg: SnakeWorkerRequest = { type: "acceptReplan", token };
			bg.postMessage(msg);
		} else if (fallbackPlanner) {
			fallbackPlanner.acceptReplan(token);
		}
	};

	const requestPlan = (
		snakeIds: readonly number[],
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
		needInit: boolean,
		planIdx: number,
		onResult: (result: SnakePlanResult) => void,
	) => {
		if (destroyed) return;
		const id = ++nextRequestId;
		if (needInit) {
			activeInitId = id;
			// Any in-flight replan from the previous apple is now obsolete
			activeReplanId = ++nextRequestId;
			onReplanResult = null;
			onInitResult = onResult;
		} else {
			activeReplanId = id;
			onReplanResult = onResult;
		}

		const bg = ensureWorker();
		if (bg) {
			const snakeCopy = Int32Array.from(snakeIds);
			const msg: SnakeWorkerRequest = {
				type: "plan",
				id,
				boardSize,
				snakeIds: snakeCopy,
				appleId,
				currentDir,
				stepCount,
				needInit,
				planIdx,
			};
			bg.postMessage(msg, [snakeCopy.buffer]);
			return;
		}

		// Synchronous fallback (SSR / test environments without Web Workers)
		const p = getFallback();
		const fromHead = snakeIds.length > 0 ? snakeIds[0] : -1;
		if (needInit) {
			const plan = p.planForState(snakeIds, occupied, freeCells, appleId, currentDir, stepCount);
			onInitResult = null;
			onResult({ appleId, fromHead, needInit: true, replanToken: 0, plan });
		} else {
			const res = p.replanForState(
				snakeIds,
				occupied,
				freeCells,
				appleId,
				currentDir,
				stepCount,
				planIdx,
			);
			onReplanResult = null;
			onResult({
				appleId,
				fromHead,
				needInit: false,
				replanToken: res ? res.token : 0,
				plan: res ? res.plan : null,
			});
		}
	};

	const destroy = () => {
		if (destroyed) return;
		destroyed = true;
		cancelPending();
		if (worker) {
			worker.terminate();
			worker = null;
		}
	};

	return {
		isWorkerMode: () => ensureWorker() !== null,
		reset,
		invalidate,
		acceptReplan,
		requestPlan,
		destroy,
	};
}
