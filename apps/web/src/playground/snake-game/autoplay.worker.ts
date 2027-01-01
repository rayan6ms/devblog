import { CertifiedSnakeAutoplay, type GridDir } from "./autoplay";

export type SnakeAppleSegment = {
	appleId: number;
	nextAppleId: number;
	nextRngState: number;
	moves: Int32Array;
};

export type SnakeWorkerRequest =
	| {
			type: "startStream";
			streamId: number;
			boardSize: number;
			snakeIds: Int32Array;
			freeCells: Int32Array;
			appleId: number;
			currentDir: GridDir;
			stepCount: number;
			rngState: number;
			targetBufferMoves: number;
			targetBufferApples: number;
	  }
	| {
			type: "consumed";
			streamId: number;
			moves: number;
	  }
	| {
			type: "stopStream";
	  };

export type SnakeWorkerResponse =
	| {
			type: "segment";
			streamId: number;
			segment: SnakeAppleSegment;
	  }
	| {
			type: "streamEnd";
			streamId: number;
			reason: "win" | "fallback";
	  };

function nextLcgState(state: number): number {
	return (Math.imul(1664525, state >>> 0) + 1013904223) >>> 0;
}

class WorkerStreamSimulator {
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

	init(
		boardSize: number,
		snakeIds: ArrayLike<number>,
		freeCells: ArrayLike<number>,
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
		rngState: number,
	): void {
		if (this.n !== boardSize) {
			this.n = boardSize;
			this.size = boardSize * boardSize;
			this.planner = new CertifiedSnakeAutoplay(boardSize);
			this.occ = new Uint8Array(this.size);
			this.freeIdx = new Int32Array(this.size).fill(-1);
		} else {
			this.planner.reset();
			this.occ.fill(0);
			this.freeIdx.fill(-1);
		}

		this.snake.length = 0;
		for (let i = 0; i < snakeIds.length; i++) {
			const id = snakeIds[i];
			this.snake.push(id);
			this.occ[id] = 1;
		}

		this.free.length = 0;
		for (let i = 0; i < freeCells.length; i++) {
			const id = freeCells[i];
			if (this.occ[id] === 0 && this.freeIdx[id] === -1) {
				this.freeIdx[id] = this.free.length;
				this.free.push(id);
			}
		}
		// Ensure every unoccupied cell is present even if caller omitted freeCells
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

		this.appleId = appleId;
		this.dir = { x: currentDir.x, y: currentDir.y };
		this.stepCount = stepCount;
		this.rngState = rngState >>> 0 || 0x9e3779b9;
		this.done = appleId < 0 || this.snake.length === 0 || this.snake.length >= this.size;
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

	computeNextSegment(): { segment: SnakeAppleSegment | null; reason: "ok" | "win" | "fallback" } {
		if (this.done) return { segment: null, reason: "win" };
		const n = this.n;
		const size = this.size;
		const targetApple = this.appleId;
		if ((n & 1) !== 0 || targetApple < 0 || this.snake.length === 0 || this.snake.length >= size) {
			this.done = true;
			return { segment: null, reason: "fallback" };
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
				return { segment: null, reason: "fallback" };
			}
			const head = this.snake[0];
			const dx = (nextId % n) - (head % n);
			const dy = ((nextId / n) | 0) - ((head / n) | 0);
			if (Math.abs(dx) + Math.abs(dy) !== 1) {
				this.done = true;
				return { segment: null, reason: "fallback" };
			}

			const grow = nextId === targetApple;
			const tail = this.snake[this.snake.length - 1];
			if (this.occ[nextId] !== 0 && (grow || nextId !== tail)) {
				this.done = true;
				return { segment: null, reason: "fallback" };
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
					segment: {
						appleId: targetApple,
						nextAppleId,
						nextRngState: this.rngState,
						moves: Int32Array.from(moveList),
					},
					reason: this.done ? "win" : "ok",
				};
			}
		}

		this.done = true;
		return { segment: null, reason: "fallback" };
	}
}

let simulator: WorkerStreamSimulator | null = null;
let activeStreamId = 0;
let streamRunning = false;
let bufferedMoves = 0;
let bufferedApples = 0;
let targetBufferMoves = 600;
let targetBufferApples = 40;
let pumpScheduled = false;
let pumpTimer: ReturnType<typeof setTimeout> | null = null;
const pumpChannel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;

function runPumpStep() {
	pumpScheduled = false;
	pumpTimer = null;
	if (!needsMoreBuffer()) return;
	if (emitOneSegment() && needsMoreBuffer()) {
		schedulePump();
	}
}

if (pumpChannel) {
	pumpChannel.port1.onmessage = runPumpStep;
}

function cancelPump() {
	pumpScheduled = false;
	if (pumpTimer !== null) {
		clearTimeout(pumpTimer);
		pumpTimer = null;
	}
}

function needsMoreBuffer(): boolean {
	if (!streamRunning || !simulator) return false;
	return bufferedMoves < targetBufferMoves && bufferedApples < targetBufferApples;
}

function emitOneSegment(): boolean {
	if (!streamRunning || !simulator) return false;
	const streamId = activeStreamId;
	const result = simulator.computeNextSegment();
	if (streamId !== activeStreamId || !streamRunning) return false;

	if (result.segment) {
		bufferedMoves += result.segment.moves.length;
		bufferedApples += 1;
		const msg: SnakeWorkerResponse = {
			type: "segment",
			streamId,
			segment: result.segment,
		};
		self.postMessage(msg);
		if (result.reason === "win") {
			streamRunning = false;
			const endMsg: SnakeWorkerResponse = { type: "streamEnd", streamId, reason: "win" };
			self.postMessage(endMsg);
			return false;
		}
		return true;
	}

	streamRunning = false;
	const endMsg: SnakeWorkerResponse = {
		type: "streamEnd",
		streamId,
		reason: result.reason === "win" ? "win" : "fallback",
	};
	self.postMessage(endMsg);
	return false;
}

function schedulePump() {
	if (pumpScheduled || !needsMoreBuffer()) return;
	pumpScheduled = true;
	if (pumpChannel) {
		pumpChannel.port2.postMessage(null);
	} else {
		pumpTimer = setTimeout(runPumpStep, 0);
	}
}

self.onmessage = (event: MessageEvent<SnakeWorkerRequest>) => {
	const msg = event.data;

	if (msg.type === "stopStream") {
		streamRunning = false;
		activeStreamId = 0;
		bufferedMoves = 0;
		bufferedApples = 0;
		cancelPump();
		return;
	}

	if (msg.type === "consumed") {
		if (!streamRunning || msg.streamId !== activeStreamId) return;
		bufferedMoves = Math.max(0, bufferedMoves - msg.moves);
		bufferedApples = Math.max(0, bufferedApples - 1);
		if (needsMoreBuffer()) {
			schedulePump();
		}
		return;
	}

	cancelPump();
	activeStreamId = msg.streamId;
	bufferedMoves = 0;
	bufferedApples = 0;
	targetBufferMoves = Math.max(60, msg.targetBufferMoves);
	targetBufferApples = Math.max(4, msg.targetBufferApples);

	if (!simulator) {
		simulator = new WorkerStreamSimulator(msg.boardSize);
	}
	simulator.init(
		msg.boardSize,
		msg.snakeIds,
		msg.freeCells,
		msg.appleId,
		msg.currentDir,
		msg.stepCount,
		msg.rngState,
	);
	streamRunning = true;

	// Emit the first segment immediately so playback starts without an extra macrotask hop,
	// then yield between subsequent lookahead segments so stop/reset messages preempt cleanly.
	if (emitOneSegment() && needsMoreBuffer()) {
		schedulePump();
	}
};
