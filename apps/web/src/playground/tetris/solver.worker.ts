import {
	planBestTetrisMove,
	type TetrisPlan,
	type TetrisSolveRequest,
} from "./solver";

export type TetrisWorkerRequest = {
	id: number;
	request: TetrisSolveRequest;
};

export type TetrisWorkerResponse = {
	id: number;
	plan: TetrisPlan | null;
};

self.onmessage = (event: MessageEvent<TetrisWorkerRequest>) => {
	const { id, request } = event.data;
	const plan = planBestTetrisMove(request);
	const response: TetrisWorkerResponse = { id, plan };
	self.postMessage(response);
};
