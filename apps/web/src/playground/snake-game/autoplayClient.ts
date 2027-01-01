import { CertifiedSnakeAutoplay, type GridDir } from "./autoplay";
import type { SnakeAppleSegment, SnakeWorkerRequest, SnakeWorkerResponse } from "./autoplay.worker";

export type { SnakeAppleSegment };

export type SnakeStreamSnapshot = {
	boardSize: number;
	snakeIds: readonly number[];
	freeCells: readonly number[];
	appleId: number;
	currentDir: GridDir;
	stepCount: number;
	rngState: number;
};

export type SnakeAutoplayClient = {
	readonly isWorkerMode: () => boolean;
	startStream: (snapshot: SnakeStreamSnapshot, onSegmentAvailable?: () => void) => void;
	stopStream: () => void;
	takeNextSegment: () => SnakeAppleSegment | null;
	hasBufferedSegment: () => boolean;
	hasStreamFailed: () => boolean;
	destroy: () => void;
};

// Keep ~6 seconds (600 moves) / up to 40 apples pre-planned ahead in the worker so
// worst-case late-midgame planning spikes never stall 100x playback on the main thread.
const TARGET_BUFFER_MOVES = 600;
const TARGET_BUFFER_APPLES = 40;

function nextLcgState(state: number): number {
	return (Math.imul(1664525, state >>> 0) + 1013904223) >>> 0;
}

class SyncFallbackSimulator {
	private planner: CertifiedSnakeAutoplay;
	private n: number;
	private size: number;
	private snake: number[] = [];
	private occ: Uint8Array;
	private free: number[] = [];
	private freeIdx: Int32Array;
	private appleId = -1;
	private dir: GridDir = { x: 1, y: 0 };
	private stepCount = 0;
	private rngState = 0x9e3779b9;
	private done = true;

	constructor(boardSize: number) {
		this.n = boardSize;
		this.size = boardSize * boardSize;
		this.planner = new CertifiedSnakeAutoplay(boardSize);
		this.occ = new Uint8Array(this.size);
		this.freeIdx = new Int32Array(this.size).fill(-1);
	}

	init(snapshot: SnakeStreamSnapshot): void {
		if (this.n !== snapshot.boardSize) {
			this.n = snapshot.boardSize;
			this.size = snapshot.boardSize * snapshot.boardSize;
			this.planner = new CertifiedSnakeAutoplay(snapshot.boardSize);
			this.occ = new Uint8Array(this.size);
			this.freeIdx = new Int32Array(this.size).fill(-1);
		} else {
			this.planner.reset();
			this.occ.fill(0);
			this.freeIdx.fill(-1);
		}

		this.snake.length = 0;
		for (let i = 0; i < snapshot.snakeIds.length; i++) {
			const id = snapshot.snakeIds[i];
			this.snake.push(id);
			this.occ[id] = 1;
		}

		this.free.length = 0;
		for (let i = 0; i < snapshot.freeCells.length; i++) {
			const id = snapshot.freeCells[i];
			if (this.occ[id] === 0 && this.freeIdx[id] === -1) {
				this.freeIdx[id] = this.free.length;
				this.free.push(id);
			}
		}
		if (this.free.length + this.snake.length !== this.size) {
			this.free.length = 0;
			this.freeIdx.fill(-1);
			for (let id = 0; id < this.size; id++) {
				if (this.occ[id] === 0) {
					this.freeIdx[id] = this.free.length;
					this.free.push(id);
				}
			}
		}

		this.appleId = snapshot.appleId;
		this.dir = { x: snapshot.currentDir.x, y: snapshot.currentDir.y };
		this.stepCount = snapshot.stepCount;
		this.rngState = snapshot.rngState >>> 0 || 0x9e3779b9;
		this.done = snapshot.appleId < 0 || this.snake.length === 0 || this.snake.length >= this.size;
	}

	private occupy(id: number): void {
		this.occ[id] = 1;
		const idx = this.freeIdx[id];
		if (idx === -1) return;
		const last = this.free.pop();
		this.freeIdx[id] = -1;
		if (last !== undefined && last !== id) {
			this.free[idx] = last;
			this.freeIdx[last] = idx;
		}
	}

	private release(id: number): void {
		this.occ[id] = 0;
		if (this.freeIdx[id] !== -1) return;
		this.freeIdx[id] = this.free.length;
		this.free.push(id);
	}

	computeNextSegment(): SnakeAppleSegment | null {
		if (this.done) return null;
		const n = this.n;
		const size = this.size;
		const targetApple = this.appleId;
		if ((n & 1) !== 0 || targetApple < 0 || this.snake.length === 0 || this.snake.length >= size) {
			this.done = true;
			return null;
		}

		const moveList: number[] = [];
		const maxSteps = size * 3;
		while (moveList.length < maxSteps) {
			const nextId = this.planner.nextMove(
				this.snake,
				this.occ,
				this.free,
				targetApple,
				this.dir,
				this.stepCount,
			);
			if (nextId === null) {
				this.done = true;
				return null;
			}
			const head = this.snake[0];
			const dx = (nextId % n) - (head % n);
			const dy = ((nextId / n) | 0) - ((head / n) | 0);
			if (Math.abs(dx) + Math.abs(dy) !== 1) {
				this.done = true;
				return null;
			}

			const grow = nextId === targetApple;
			const tail = this.snake[this.snake.length - 1];
			if (this.occ[nextId] !== 0 && (grow || nextId !== tail)) {
				this.done = true;
				return null;
			}

			moveList.push(nextId);
			if (!grow) {
				const popped = this.snake.pop();
				if (popped !== undefined) this.release(popped);
			}
			this.snake.unshift(nextId);
			this.occupy(nextId);
			this.dir = { x: dx, y: dy };
			this.stepCount += 1;

			if (grow) {
				let nextAppleId = -1;
				if (this.snake.length >= size || this.free.length === 0) {
					this.done = true;
					this.appleId = -1;
				} else {
					this.rngState = nextLcgState(this.rngState);
					const pickIdx = Math.floor((this.rngState / 0x100000000) * this.free.length);
					nextAppleId = this.free[pickIdx];
					this.appleId = nextAppleId;
				}
				return {
					appleId: targetApple,
					nextAppleId,
					nextRngState: this.rngState,
					moves: Int32Array.from(moveList),
				};
			}
		}

		this.done = true;
		return null;
	}
}

export function createSnakeAutoplayClient(boardSize: number): SnakeAutoplayClient {
	let worker: Worker | null = null;
	let fallbackSim: SyncFallbackSimulator | null = null;
	let destroyed = false;
	let workerFailed = false;
	let nextStreamId = 0;
	let activeStreamId = 0;
	let streamFailed = false;
	let streamWon = false;
	let streamStarted = false;
	let onSegmentCb: (() => void) | null = null;
	const queue: SnakeAppleSegment[] = [];

	const getFallback = (size: number): SyncFallbackSimulator => {
		if (!fallbackSim) {
			fallbackSim = new SyncFallbackSimulator(size);
		}
		return fallbackSim;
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
				if (data.streamId !== activeStreamId) return;
				if (data.type === "segment") {
					queue.push(data.segment);
					onSegmentCb?.();
				} else if (data.type === "streamEnd") {
					if (data.reason === "win") {
						streamWon = true;
					} else {
						streamFailed = true;
					}
					onSegmentCb?.();
				}
			};
			instance.onerror = () => {
				workerFailed = true;
				instance.terminate();
				if (worker === instance) worker = null;
				streamFailed = true;
				onSegmentCb?.();
			};
			worker = instance;
			return worker;
		} catch {
			workerFailed = true;
			return null;
		}
	};

	const stopStream = () => {
		activeStreamId = ++nextStreamId;
		queue.length = 0;
		streamFailed = false;
		streamWon = false;
		streamStarted = false;
		onSegmentCb = null;
		if (worker) {
			const msg: SnakeWorkerRequest = { type: "stopStream" };
			worker.postMessage(msg);
		}
	};

	const startStream = (snapshot: SnakeStreamSnapshot, onSegmentAvailable?: () => void) => {
		if (destroyed) return;
		const streamId = ++nextStreamId;
		activeStreamId = streamId;
		queue.length = 0;
		streamFailed = false;
		streamWon = false;
		streamStarted = true;
		onSegmentCb = onSegmentAvailable ?? null;

		const bg = ensureWorker();
		if (bg) {
			const snakeCopy = Int32Array.from(snapshot.snakeIds);
			const freeCopy = Int32Array.from(snapshot.freeCells);
			const msg: SnakeWorkerRequest = {
				type: "startStream",
				streamId,
				boardSize: snapshot.boardSize,
				snakeIds: snakeCopy,
				freeCells: freeCopy,
				appleId: snapshot.appleId,
				currentDir: snapshot.currentDir,
				stepCount: snapshot.stepCount,
				rngState: snapshot.rngState,
				targetBufferMoves: TARGET_BUFFER_MOVES,
				targetBufferApples: TARGET_BUFFER_APPLES,
			};
			bg.postMessage(msg, [snakeCopy.buffer, freeCopy.buffer]);
			return;
		}

		// Synchronous fallback (SSR / tests without Web Workers)
		getFallback(snapshot.boardSize).init(snapshot);
	};

	const takeNextSegment = (): SnakeAppleSegment | null => {
		if (destroyed || !streamStarted) return null;
		if (queue.length > 0) {
			const seg = queue.shift() ?? null;
			if (seg && worker) {
				const msg: SnakeWorkerRequest = {
					type: "consumed",
					streamId: activeStreamId,
					moves: seg.moves.length,
				};
				worker.postMessage(msg);
			}
			return seg;
		}

		if (worker) {
			return null;
		}

		if (streamFailed || streamWon) return null;
		const sim = getFallback(boardSize);
		const seg = sim.computeNextSegment();
		if (!seg) {
			streamFailed = true;
			return null;
		}
		if (seg.nextAppleId === -1) {
			streamWon = true;
		}
		return seg;
	};

	const destroy = () => {
		if (destroyed) return;
		destroyed = true;
		stopStream();
		if (worker) {
			worker.terminate();
			worker = null;
		}
	};

	return {
		isWorkerMode: () => ensureWorker() !== null,
		startStream,
		stopStream,
		takeNextSegment,
		hasBufferedSegment: () => queue.length > 0,
		hasStreamFailed: () => streamFailed,
		destroy,
	};
}
