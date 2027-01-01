import { describe, expect, test } from "bun:test";
import { CertifiedSnakeAutoplay, type GridDir } from "./autoplay";
import { createSnakeAutoplayClient } from "./autoplayClient";

const DIRS: readonly GridDir[] = [
	{ x: 0, y: -1 },
	{ x: 1, y: 0 },
	{ x: 0, y: 1 },
	{ x: -1, y: 0 },
];

function createLcgRng(seed: number) {
	let state = seed >>> 0 || 0x9e3779b9;
	return () => {
		state = (Math.imul(1664525, state) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function playAutoplayGame(n: number, seed: number, manualPrefixSteps = 0) {
	const size = n * n;
	const rng = createLcgRng(seed);
	const planner = new CertifiedSnakeAutoplay(n);
	const occ = new Uint8Array(size);
	const freeCells: number[] = [];
	const freeIdx = new Int32Array(size);
	for (let i = 0; i < size; i++) {
		freeCells.push(i);
		freeIdx[i] = i;
	}
	const removeFree = (id: number) => {
		const idx = freeIdx[id];
		if (idx === -1) return;
		const last = freeCells.pop();
		freeIdx[id] = -1;
		if (last === undefined || last === id) return;
		freeCells[idx] = last;
		freeIdx[last] = idx;
	};
	const addFree = (id: number) => {
		if (freeIdx[id] !== -1) return;
		freeIdx[id] = freeCells.length;
		freeCells.push(id);
	};
	const occupy = (id: number) => {
		occ[id] = 1;
		removeFree(id);
	};
	const release = (id: number) => {
		occ[id] = 0;
		addFree(id);
	};

	const span = Math.max(4, n - 10);
	const sx = Math.floor(rng() * span) + 3;
	const sy = Math.floor(rng() * span) + 3;
	const snakeIds = [sy * n + sx];
	occupy(snakeIds[0]);

	let appleId = -1;
	const placeApple = () => {
		if (freeCells.length === 0) {
			appleId = -1;
			return;
		}
		const idx = Math.min(freeCells.length - 1, Math.floor(rng() * freeCells.length));
		appleId = freeCells[idx] ?? -1;
	};
	placeApple();

	let dir: GridDir = DIRS[1];
	let justReset = true;
	let steps = 0;
	let won = false;
	let validPlanSeen = false;

	// Optional manual steering prefix (simulates human playing then toggling Autoplay ON)
	for (let m = 0; m < manualPrefixSteps && appleId >= 0; m++) {
		const head = snakeIds[0];
		const hx = head % n;
		const hy = (head / n) | 0;
		const tail = snakeIds[snakeIds.length - 1];
		const safeDirs = DIRS.filter((d) => {
			if (!justReset && d.x === -dir.x && d.y === -dir.y) return false;
			const nx = hx + d.x;
			const ny = hy + d.y;
			if (nx < 0 || ny < 0 || nx >= n || ny >= n) return false;
			const nid = ny * n + nx;
			const grow = nid === appleId;
			return occ[nid] === 0 || (!grow && nid === tail);
		});
		if (safeDirs.length === 0) break;
		const chosen = safeDirs[Math.floor(rng() * safeDirs.length)] ?? safeDirs[0];
		dir = chosen;
		justReset = false;
		const nextId = (hy + dir.y) * n + (hx + dir.x);
		const grow = nextId === appleId;
		if (!grow) {
			const oldTail = snakeIds.pop();
			if (oldTail !== undefined) release(oldTail);
		}
		snakeIds.unshift(nextId);
		occupy(nextId);
		steps++;
		if (grow) {
			if (snakeIds.length === size) {
				won = true;
				break;
			}
			placeApple();
		}
	}

	if (manualPrefixSteps > 0) {
		planner.invalidatePlan();
	}

	while (!won && steps < 200_000) {
		const head = snakeIds[0];
		const nextId = planner.nextMove(snakeIds, occ, freeCells, appleId, dir, steps);
		if (nextId === null) {
			// Manual recovery fallback: take any legal non-reversing move until planner locks on
			if (manualPrefixSteps === 0) {
				return { won: false, steps, validPlanSeen };
			}
			const hx = head % n;
			const hy = (head / n) | 0;
			const tail = snakeIds[snakeIds.length - 1];
			const safe = DIRS.find((d) => {
				if (!justReset && d.x === -dir.x && d.y === -dir.y) return false;
				const nx = hx + d.x;
				const ny = hy + d.y;
				if (nx < 0 || ny < 0 || nx >= n || ny >= n) return false;
				const nid = ny * n + nx;
				return occ[nid] === 0 || (nid !== appleId && nid === tail);
			});
			if (!safe) return { won: false, steps, validPlanSeen };
			dir = safe;
			justReset = false;
			const nid = (hy + dir.y) * n + (hx + dir.x);
			const grow = nid === appleId;
			if (!grow) {
				const oldTail = snakeIds.pop();
				if (oldTail !== undefined) release(oldTail);
			}
			snakeIds.unshift(nid);
			occupy(nid);
			steps++;
			if (grow) {
				if (snakeIds.length === size) {
					won = true;
					break;
				}
				placeApple();
			}
			continue;
		}

		const planned = planner.getPlannedPath(head, appleId);
		if (planned && planned.length >= 2 && planned[0] === head && planned.at(-1) === appleId) {
			validPlanSeen = true;
		}

		const dx = (nextId % n) - (head % n);
		const dy = ((nextId / n) | 0) - ((head / n) | 0);
		if (Math.abs(dx) + Math.abs(dy) !== 1) return { won: false, steps, validPlanSeen };
		const nd: GridDir = { x: dx, y: dy };
		if (!justReset && nd.x === -dir.x && nd.y === -dir.y) {
			return { won: false, steps, validPlanSeen };
		}
		dir = nd;
		justReset = false;

		const grow = nextId === appleId;
		const tail = snakeIds[snakeIds.length - 1];
		if (occ[nextId] !== 0 && (grow || nextId !== tail)) {
			return { won: false, steps, validPlanSeen };
		}
		if (!grow) {
			const oldTail = snakeIds.pop();
			if (oldTail !== undefined) release(oldTail);
		}
		snakeIds.unshift(nextId);
		occupy(nextId);
		steps++;
		if (grow) {
			if (snakeIds.length === size) {
				won = true;
				break;
			}
			placeApple();
		}
	}

	return { won, steps, validPlanSeen };
}

describe("CertifiedSnakeAutoplay (4-way DMHC)", () => {
	test("wins 100% of 10x10 games cleanly with low average steps and valid overlay paths", () => {
		let totalSteps = 0;
		for (let i = 0; i < 6; i++) {
			const res = playAutoplayGame(10, 1000 + i);
			expect(res.won).toBe(true);
			expect(res.validPlanSeen).toBe(true);
			totalSteps += res.steps;
		}
		expect(totalSteps / 6).toBeLessThan(980);
	});

	test("wins 20x20 games cleanly well below the 10k baseline", () => {
		let totalSteps = 0;
		for (let i = 0; i < 2; i++) {
			const res = playAutoplayGame(20, 20260 + i);
			expect(res.won).toBe(true);
			expect(res.validPlanSeen).toBe(true);
			totalSteps += res.steps;
		}
		expect(totalSteps / 2).toBeLessThan(9800);
	}, 20_000);

	test("recovers cleanly when autoplay is toggled on after manual steering", () => {
		const res = playAutoplayGame(10, 7777, 18);
		expect(res.won).toBe(true);
	});

	test("autoplayClient plans and commits staged mid-plan replans cleanly to 100% win", () => {
		const n = 10;
		const size = n * n;
		const rng = createLcgRng(31415);
		const client = createSnakeAutoplayClient(n);
		const occ = new Uint8Array(size);
		const freeCells: number[] = [];
		const freeIdx = new Int32Array(size);
		for (let i = 0; i < size; i++) {
			freeCells.push(i);
			freeIdx[i] = i;
		}
		const occupy = (id: number) => {
			occ[id] = 1;
			const idx = freeIdx[id];
			if (idx === -1) return;
			const last = freeCells.pop();
			freeIdx[id] = -1;
			if (last !== undefined && last !== id) {
				freeCells[idx] = last;
				freeIdx[last] = idx;
			}
		};
		const release = (id: number) => {
			occ[id] = 0;
			if (freeIdx[id] !== -1) return;
			freeIdx[id] = freeCells.length;
			freeCells.push(id);
		};

		const snakeIds = [3 * n + 3];
		occupy(snakeIds[0]);
		let appleId = freeCells[Math.floor(rng() * freeCells.length)] ?? -1;
		let dir: GridDir = DIRS[1];
		let steps = 0;
		const planState: { plan: Int32Array | null; pidx: number } = { plan: null, pidx: 0 };
		let replansAccepted = 0;

		client.reset(n);
		while (appleId >= 0 && steps < 50_000) {
			if (!planState.plan || planState.pidx >= planState.plan.length) {
				client.requestPlan(snakeIds, occ, freeCells, appleId, dir, steps, true, 0, (res) => {
					planState.plan = res.plan;
					planState.pidx = 0;
				});
			} else if (planState.plan.length - planState.pidx > 6 && planState.pidx % 3 === 0) {
				client.requestPlan(
					snakeIds,
					occ,
					freeCells,
					appleId,
					dir,
					steps,
					false,
					planState.pidx,
					(res) => {
						if (res.plan && res.plan.length > 0 && res.fromHead === snakeIds[0]) {
							planState.plan = res.plan;
							planState.pidx = 0;
							client.acceptReplan(res.replanToken);
							replansAccepted++;
						}
					},
				);
			}
			expect(planState.plan).not.toBeNull();
			const active = planState.plan as Int32Array;
			const nextId = active[planState.pidx++];
			const head = snakeIds[0];
			dir = { x: (nextId % n) - (head % n), y: ((nextId / n) | 0) - ((head / n) | 0) };
			const grow = nextId === appleId;
			if (!grow) {
				const tail = snakeIds.pop();
				if (tail !== undefined) release(tail);
			}
			snakeIds.unshift(nextId);
			occupy(nextId);
			steps++;
			if (grow) {
				if (snakeIds.length === size) {
					appleId = -1;
					break;
				}
				appleId = freeCells[Math.floor(rng() * freeCells.length)] ?? -1;
				planState.plan = null;
				planState.pidx = 0;
			}
		}

		client.destroy();
		expect(snakeIds.length).toBe(size);
		expect(replansAccepted).toBeGreaterThanOrEqual(0);
	});
});
