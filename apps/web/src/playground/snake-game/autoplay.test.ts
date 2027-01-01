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

	test("autoplayClient streams full-game apple segments with exact RNG continuity to 100% win", () => {
		const n = 10;
		const size = n * n;
		let rngState = 31415 >>> 0;
		const nextRng = () => {
			rngState = (Math.imul(1664525, rngState) + 1013904223) >>> 0;
			return rngState / 0x100000000;
		};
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
		let appleId = freeCells[Math.floor(nextRng() * freeCells.length)] ?? -1;
		let dir: GridDir = DIRS[1];
		let steps = 0;
		let segments = 0;

		client.startStream({
			boardSize: n,
			snakeIds,
			freeCells,
			appleId,
			currentDir: dir,
			stepCount: 0,
			rngState,
		});

		while (appleId >= 0 && steps < 50_000) {
			const seg = client.takeNextSegment();
			expect(seg).not.toBeNull();
			if (!seg) break;
			expect(seg.appleId).toBe(appleId);
			expect(seg.moves.length).toBeGreaterThan(0);
			segments++;

			for (let i = 0; i < seg.moves.length; i++) {
				const nextId = seg.moves[i];
				const head = snakeIds[0];
				const dx = (nextId % n) - (head % n);
				const dy = ((nextId / n) | 0) - ((head / n) | 0);
				expect(Math.abs(dx) + Math.abs(dy)).toBe(1);
				dir = { x: dx, y: dy };
				const grow = nextId === appleId;
				if (!grow) {
					const tail = snakeIds.pop();
					if (tail !== undefined) release(tail);
				}
				expect(occ[nextId]).toBe(0);
				snakeIds.unshift(nextId);
				occupy(nextId);
				steps++;
			}

			if (snakeIds.length === size) {
				expect(seg.nextAppleId).toBe(-1);
				appleId = -1;
				break;
			}
			expect(seg.nextAppleId).toBeGreaterThanOrEqual(0);
			expect(occ[seg.nextAppleId]).toBe(0);
			appleId = seg.nextAppleId;
			rngState = seg.nextRngState;
		}

		client.destroy();
		expect(snakeIds.length).toBe(size);
		expect(segments).toBe(size - 1);
	});
});
