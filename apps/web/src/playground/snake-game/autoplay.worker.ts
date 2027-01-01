import { CertifiedSnakeAutoplay, type GridDir } from "./autoplay";

export type SnakeWorkerRequest =
	| {
			type: "reset";
			boardSize: number;
	  }
	| {
			type: "invalidate";
	  }
	| {
			type: "acceptReplan";
			token: number;
	  }
	| {
			type: "plan";
			id: number;
			boardSize: number;
			snakeIds: Int32Array;
			appleId: number;
			currentDir: GridDir;
			stepCount: number;
			needInit: boolean;
			planIdx: number;
	  };

export type SnakeWorkerResponse = {
	id: number;
	appleId: number;
	fromHead: number;
	needInit: boolean;
	replanToken: number;
	plan: Int32Array | null;
};

let planner: CertifiedSnakeAutoplay | null = null;
let occBuf: Uint8Array | null = null;
let freeBuf: number[] = [];

function ensurePlanner(boardSize: number): CertifiedSnakeAutoplay {
	if (!planner || planner.n !== boardSize) {
		planner = new CertifiedSnakeAutoplay(boardSize);
		occBuf = new Uint8Array(boardSize * boardSize);
		freeBuf = [];
	}
	return planner;
}

self.onmessage = (event: MessageEvent<SnakeWorkerRequest>) => {
	const msg = event.data;

	if (msg.type === "reset") {
		ensurePlanner(msg.boardSize).reset();
		return;
	}

	if (msg.type === "invalidate") {
		planner?.invalidatePlan();
		return;
	}

	if (msg.type === "acceptReplan") {
		planner?.acceptReplan(msg.token);
		return;
	}

	const p = ensurePlanner(msg.boardSize);
	const size = p.size;
	const occ = occBuf ?? new Uint8Array(size);
	occ.fill(0);
	const snake = msg.snakeIds;
	for (let i = 0; i < snake.length; i++) {
		occ[snake[i]] = 1;
	}
	freeBuf.length = 0;
	for (let i = 0; i < size; i++) {
		if (occ[i] === 0) freeBuf.push(i);
	}

	const fromHead = snake.length > 0 ? snake[0] : -1;
	if (msg.needInit) {
		const plan = p.planForState(snake, occ, freeBuf, msg.appleId, msg.currentDir, msg.stepCount);
		const response: SnakeWorkerResponse = {
			id: msg.id,
			appleId: msg.appleId,
			fromHead,
			needInit: true,
			replanToken: 0,
			plan,
		};
		self.postMessage(response);
		return;
	}

	const replan = p.replanForState(
		snake,
		occ,
		freeBuf,
		msg.appleId,
		msg.currentDir,
		msg.stepCount,
		msg.planIdx,
	);
	const response: SnakeWorkerResponse = {
		id: msg.id,
		appleId: msg.appleId,
		fromHead,
		needInit: false,
		replanToken: replan ? replan.token : 0,
		plan: replan ? replan.plan : null,
	};
	self.postMessage(response);
};
