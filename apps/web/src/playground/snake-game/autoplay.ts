// 100% mathematically unlosable 2×2 Spanning-Tree Certified Autoplay Planner
// Invariant: after every planned apple capture, the snake body embeds as a contiguous arc
// of a spanning-tree Hamiltonian cycle on the (N/2)×(N/2) macro-cell grid.
// Zero deaths & zero timeouts are guaranteed by construction across every even board size.

export type GridDir = { x: number; y: number };

// Internal direction indices: 0=Up, 1=Right, 2=Down, 3=Left
const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;
const WAIT_GO_STEPS = [1, 2, 4, 7, 11, 16, 24, 34, 48] as const;
const TAIL_WG_STEPS = [3, 6, 10, 15, 22, 32] as const;

const PROF_OPEN_R = [0, 120, 350, 0, 0, 0, -80, 180] as const;
const PROF_OPEN_L = [0, 0, 0, 140, 340, 0, 0, 180] as const;
const PROF_HUG = [0, 0, 0, 0, 0, 200, 0, 0] as const;
const PROF_SAME = [0, 350, 0, 350, 0, 150, 900, 0] as const;

type PlannerConfig = {
	unsealRounds: number;
	sweepPasses: number;
	ensRuns: number;
	viaPts: number;
	rpThresh: number;
	rpEvery: number;
	heavyGateSlack: number;
	alphaMid: number;
	lamMid: number;
};

function configForBoard(n: number): PlannerConfig {
	if (n <= 22) {
		return {
			unsealRounds: 6,
			sweepPasses: 2,
			ensRuns: 5,
			viaPts: 10,
			rpThresh: 8,
			rpEvery: 2,
			heavyGateSlack: 4,
			alphaMid: 0.85,
			lamMid: 0.3,
		};
	}
	return {
		unsealRounds: 4,
		sweepPasses: 1,
		ensRuns: 3,
		viaPts: 6,
		rpThresh: 10,
		rpEvery: 3,
		heavyGateSlack: 5,
		alphaMid: 0.85,
		lamMid: 0.3,
	};
}

function hash32(x: number): number {
	let v = x >>> 0;
	v ^= v >>> 16;
	v = Math.imul(v, 0x7feb352d) >>> 0;
	v ^= v >>> 15;
	v = Math.imul(v, 0x846ca68b) >>> 0;
	v ^= v >>> 16;
	return v >>> 0;
}

function dirToIndex(d: GridDir): number {
	if (d.x === 1) return 1;
	if (d.x === -1) return 3;
	if (d.y === 1) return 2;
	return 0;
}

export class CertifiedSnakeAutoplay {
	readonly n: number;
	readonly size: number;
	readonly c: number;
	readonly cs: number;
	readonly ne: number;
	private readonly cfg: PlannerConfig;

	// Precomputed 2×2 macro-cell tables
	private readonly cellOf: Int32Array;
	private readonly insideNext: Int32Array;
	private readonly outsideNext: Int32Array;
	private readonly insideDir: Int32Array;
	private readonly outsideDir: Int32Array;
	private readonly sideEdge: Int32Array;
	private readonly edgeA: Int32Array;
	private readonly edgeB: Int32Array;
	private readonly edgeValid: Uint8Array;
	private readonly moveTbl: Int32Array;

	// Reusable zero-GC scratch buffers
	private readonly heapKey: Int32Array;
	private readonly heapVal: Int32Array;
	private heapSize = 0;

	private readonly gCost: Int32Array;
	private readonly gStep: Int32Array;
	private readonly aPar: Int32Array;
	private readonly closed: Uint8Array;
	private readonly bidx: Int32Array;
	private readonly cellMaxVac: Int32Array;
	private readonly penIn: Int32Array;
	private readonly penOut: Int32Array;
	private readonly bfsD: Int32Array;
	private readonly bfsQ: Int32Array;
	private readonly cycD: Int32Array;
	private readonly ufParent: Int32Array;
	private readonly perm: Int32Array;
	private readonly freeE: Int32Array;
	private readonly sweepPrev: Int32Array;
	private readonly sweepPe: Int32Array;
	private readonly sweepQ: Int32Array;
	private readonly sweepPathE: Int32Array;
	private readonly sweepTree: Uint8Array;
	private readonly simRing: Int32Array;

	// Per-plan buffers
	private readonly stBuf: Uint8Array;
	private readonly st2Buf: Uint8Array;
	private readonly pstBuf: Uint8Array;
	private readonly candTree: Uint8Array;
	private readonly baseTree: Uint8Array;
	private readonly altTree: Uint8Array;
	private readonly tmpTree: Uint8Array;
	private readonly compBuf: Int32Array;
	private readonly firstSealedComp: Int32Array;

	private readonly bestPlan: Int32Array;
	private readonly tpBuf: Int32Array;
	private readonly cwBuf: Int32Array;
	private readonly fpBuf: Int32Array;
	private readonly p1Buf: Int32Array;
	private readonly p2Buf: Int32Array;
	private readonly sbBuf: Int32Array;
	private readonly soBuf: Uint8Array;
	private readonly s1Buf: Int32Array;
	private readonly o1Buf: Uint8Array;
	private readonly psbBuf: Int32Array;
	private readonly psoBuf: Uint8Array;

	// Persistent state across steps
	private readonly vplan: Int32Array;
	private vlen = 0;
	private vidx = 0;
	private vplanApple = -1;
	private readonly otree: Uint8Array;
	private hasOtree = false;
	private lsRng = 0x12345678;

	// Diagnostic output holders (avoids tuple allocations)
	private lastConflictEdge = -1;
	private lastCycleEdge = -1;
	private lastSimLen = 0;
	private lastWalkLen = 0;

	constructor(boardSize: number) {
		this.n = boardSize;
		this.size = boardSize * boardSize;
		this.c = boardSize >> 1;
		this.cs = this.c * this.c;
		this.ne = 2 * this.cs;
		this.cfg = configForBoard(boardSize);

		const s = this.size;
		const cs = this.cs;
		const ne = this.ne;

		this.cellOf = new Int32Array(s);
		this.insideNext = new Int32Array(s);
		this.outsideNext = new Int32Array(s);
		this.insideDir = new Int32Array(s);
		this.outsideDir = new Int32Array(s);
		this.sideEdge = new Int32Array(s);
		this.edgeA = new Int32Array(ne);
		this.edgeB = new Int32Array(ne);
		this.edgeValid = new Uint8Array(ne);
		this.moveTbl = new Int32Array(s * 4);

		for (let y = 0; y < boardSize; y++) {
			for (let x = 0; x < boardSize; x++) {
				const sq = y * boardSize + x;
				const cx = x >> 1;
				const cy = y >> 1;
				this.cellOf[sq] = cy * this.c + cx;
				for (let d = 0; d < 4; d++) {
					const nx = x + DX[d];
					const ny = y + DY[d];
					this.moveTbl[sq * 4 + d] =
						nx >= 0 && ny >= 0 && nx < boardSize && ny < boardSize
							? ny * boardSize + nx
							: -1;
				}
				const lx = x & 1;
				const ly = y & 1;
				let idir: number;
				let odir: number;
				let se: number;
				if (lx === 0 && ly === 0) {
					idir = 2;
					odir = 3;
					se = cx > 0 ? cy * this.c + cx - 1 : -1;
				} else if (lx === 0 && ly === 1) {
					idir = 1;
					odir = 2;
					se = cy < this.c - 1 ? cs + cy * this.c + cx : -1;
				} else if (lx === 1 && ly === 1) {
					idir = 0;
					odir = 1;
					se = cx < this.c - 1 ? cy * this.c + cx : -1;
				} else {
					idir = 3;
					odir = 0;
					se = cy > 0 ? cs + (cy - 1) * this.c + cx : -1;
				}
				this.insideDir[sq] = idir;
				this.outsideDir[sq] = odir;
				this.insideNext[sq] = this.moveTbl[sq * 4 + idir];
				this.outsideNext[sq] = this.moveTbl[sq * 4 + odir];
				this.sideEdge[sq] = se;
			}
		}

		for (let e = 0; e < ne; e++) {
			if (e < cs) {
				this.edgeA[e] = e;
				this.edgeB[e] = e + 1;
				this.edgeValid[e] = e % this.c < this.c - 1 ? 1 : 0;
			} else {
				const k = e - cs;
				this.edgeA[e] = k;
				this.edgeB[e] = k + this.c;
				this.edgeValid[e] = k + this.c < cs ? 1 : 0;
			}
		}

		this.heapKey = new Int32Array(s * 8);
		this.heapVal = new Int32Array(s * 8);
		this.gCost = new Int32Array(s);
		this.gStep = new Int32Array(s);
		this.aPar = new Int32Array(s);
		this.closed = new Uint8Array(s);
		this.bidx = new Int32Array(s);
		this.cellMaxVac = new Int32Array(cs);
		this.penIn = new Int32Array(s);
		this.penOut = new Int32Array(s);
		this.bfsD = new Int32Array(s);
		this.bfsQ = new Int32Array(s);
		this.cycD = new Int32Array(s);
		this.ufParent = new Int32Array(cs);
		this.perm = new Int32Array(ne);
		this.freeE = new Int32Array(ne);
		this.sweepPrev = new Int32Array(cs);
		this.sweepPe = new Int32Array(cs);
		this.sweepQ = new Int32Array(cs);
		this.sweepPathE = new Int32Array(cs);
		this.sweepTree = new Uint8Array(ne);
		this.simRing = new Int32Array(s * 2);

		this.stBuf = new Uint8Array(ne);
		this.st2Buf = new Uint8Array(ne);
		this.pstBuf = new Uint8Array(ne);
		this.candTree = new Uint8Array(ne);
		this.baseTree = new Uint8Array(ne);
		this.altTree = new Uint8Array(ne);
		this.tmpTree = new Uint8Array(ne);
		this.compBuf = new Int32Array(cs);
		this.firstSealedComp = new Int32Array(cs);

		this.bestPlan = new Int32Array(s + 2);
		this.tpBuf = new Int32Array(s + 2);
		this.cwBuf = new Int32Array(s + 2);
		this.fpBuf = new Int32Array(s + 2);
		this.p1Buf = new Int32Array(s + 2);
		this.p2Buf = new Int32Array(s + 2);
		this.sbBuf = new Int32Array(s);
		this.soBuf = new Uint8Array(s);
		this.s1Buf = new Int32Array(s);
		this.o1Buf = new Uint8Array(s);
		this.psbBuf = new Int32Array(s);
		this.psoBuf = new Uint8Array(s);

		this.vplan = new Int32Array(s + 2);
		this.otree = new Uint8Array(ne);
	}

	reset(): void {
		this.vlen = 0;
		this.vidx = 0;
		this.vplanApple = -1;
		this.hasOtree = false;
		this.lsRng = 0x12345678;
	}

	invalidatePlan(): void {
		this.vlen = 0;
		this.vidx = 0;
		this.vplanApple = -1;
	}

	getPlannedPath(headId: number, appleId: number): number[] | null {
		if (appleId < 0 || this.vplanApple !== appleId || this.vidx >= this.vlen) {
			return null;
		}
		const rem = this.vlen - this.vidx;
		const out: number[] = [headId];
		for (let i = 0; i < rem; i++) {
			out.push(this.vplan[this.vidx + i]);
		}
		return out;
	}

	private brnd(): number {
		this.lsRng = (Math.imul(this.lsRng, 1103515245) + 12345) >>> 0;
		return this.lsRng >>> 8;
	}

	private heapPush(k: number, v: number): void {
		const keys = this.heapKey;
		const vals = this.heapVal;
		let i = this.heapSize++;
		keys[i] = k;
		vals[i] = v;
		while (i > 0) {
			const p = (i - 1) >> 1;
			if (keys[p] <= keys[i]) break;
			const tk = keys[p];
			keys[p] = keys[i];
			keys[i] = tk;
			const tv = vals[p];
			vals[p] = vals[i];
			vals[i] = tv;
			i = p;
		}
	}

	private heapPop(): number {
		const keys = this.heapKey;
		const vals = this.heapVal;
		const top = vals[0];
		const last = --this.heapSize;
		if (last > 0) {
			keys[0] = keys[last];
			vals[0] = vals[last];
			let i = 0;
			for (;;) {
				const l = (i << 1) + 1;
				const r = l + 1;
				let m = i;
				if (l < last && keys[l] < keys[m]) m = l;
				if (r < last && keys[r] < keys[m]) m = r;
				if (m === i) break;
				const tk = keys[m];
				keys[m] = keys[i];
				keys[i] = tk;
				const tv = vals[m];
				vals[m] = vals[i];
				vals[i] = tv;
				i = m;
			}
		}
		return top;
	}

	private ufFind(a: number): number {
		const p = this.ufParent;
		let cur = a;
		while (p[cur] !== cur) {
			p[cur] = p[p[cur]];
			cur = p[cur];
		}
		return cur;
	}

	private cycleNext(tree: Uint8Array, s: number): number {
		const e = this.sideEdge[s];
		return e >= 0 && tree[e] !== 0 ? this.outsideNext[s] : this.insideNext[s];
	}

	private cycleWalk(
		tree: Uint8Array,
		head: number,
		apple: number,
		out: Int32Array,
	): number {
		let c = head;
		let len = 0;
		const limit = this.size;
		while (c !== apple) {
			c = this.cycleNext(tree, c);
			out[len++] = c;
			if (len > limit) break;
		}
		return len;
	}

	private walkLenCap(
		tree: Uint8Array,
		head: number,
		apple: number,
		cap: number,
	): number {
		let c = head;
		let len = 0;
		while (c !== apple) {
			c = this.cycleNext(tree, c);
			if (++len > cap) return cap + 1;
		}
		return len;
	}

	private bodyConstraints(
		body: ArrayLike<number>,
		L: number,
		st: Uint8Array,
	): number {
		st.fill(0);
		this.lastConflictEdge = -1;
		const insideNext = this.insideNext;
		const outsideNext = this.outsideNext;
		const sideEdge = this.sideEdge;
		for (let i = 0; i < L - 1; i++) {
			const s = body[i + 1];
			const t = body[i];
			const v = t === insideNext[s] ? 2 : t === outsideNext[s] ? 1 : 0;
			if (v === 0) return -1;
			const e = sideEdge[s];
			if (e < 0) {
				if (v === 1) return -1;
				continue;
			}
			const cur = st[e];
			if (cur !== 0 && cur !== v) {
				this.lastConflictEdge = e;
				return -1;
			}
			st[e] = v;
		}
		return 0;
	}

	// Returns 0 = spanning tree built, 1 = required edges form a cycle, 2 = disconnected (fills compOut if provided)
	private buildSpanningTree(
		st: Uint8Array,
		tree: Uint8Array,
		compOut: Int32Array | null,
	): number {
		const cs = this.cs;
		const ne = this.ne;
		const p = this.ufParent;
		const edgeA = this.edgeA;
		const edgeB = this.edgeB;
		const edgeValid = this.edgeValid;

		for (let i = 0; i < cs; i++) p[i] = i;
		tree.fill(0);
		this.lastCycleEdge = -1;
		let comps = cs;

		for (let e = 0; e < ne; e++) {
			if (st[e] !== 1 || edgeValid[e] === 0) continue;
			const ra = this.ufFind(edgeA[e]);
			const rb = this.ufFind(edgeB[e]);
			if (ra === rb) {
				this.lastCycleEdge = e;
				return 1;
			}
			p[ra] = rb;
			comps--;
			tree[e] = 1;
		}
		for (let e = 0; e < ne; e++) {
			if (st[e] !== 0 || edgeValid[e] === 0) continue;
			const ra = this.ufFind(edgeA[e]);
			const rb = this.ufFind(edgeB[e]);
			if (ra === rb) continue;
			p[ra] = rb;
			comps--;
			tree[e] = 1;
		}
		if (comps === 1) return 0;
		if (compOut) {
			for (let i = 0; i < cs; i++) compOut[i] = this.ufFind(i);
		}
		return 2;
	}

	private buildSpanningTreeRand(st: Uint8Array, tree: Uint8Array): boolean {
		const cs = this.cs;
		const ne = this.ne;
		const p = this.ufParent;
		const edgeA = this.edgeA;
		const edgeB = this.edgeB;
		const edgeValid = this.edgeValid;
		const perm = this.perm;

		for (let i = 0; i < cs; i++) p[i] = i;
		tree.fill(0);
		let comps = cs;
		let np = 0;

		for (let e = 0; e < ne; e++) {
			if (edgeValid[e] === 0) continue;
			if (st[e] === 1) {
				const ra = this.ufFind(edgeA[e]);
				const rb = this.ufFind(edgeB[e]);
				if (ra === rb) return false;
				p[ra] = rb;
				comps--;
				tree[e] = 1;
			} else if (st[e] === 0) {
				perm[np++] = e;
			}
		}
		for (let i = np - 1; i > 0; i--) {
			const j = this.brnd() % (i + 1);
			const t = perm[i];
			perm[i] = perm[j];
			perm[j] = t;
		}
		for (let i = 0; i < np && comps > 1; i++) {
			const e = perm[i];
			const ra = this.ufFind(edgeA[e]);
			const rb = this.ufFind(edgeB[e]);
			if (ra === rb) continue;
			p[ra] = rb;
			comps--;
			tree[e] = 1;
		}
		return comps === 1;
	}

	private optSpanningTreeSweep(
		st: Uint8Array,
		initTree: Uint8Array | null,
		head: number,
		apple: number,
		passes: number,
		restarts: number,
		bestTree: Uint8Array,
	): boolean {
		const cs = this.cs;
		const ne = this.ne;
		const C = this.c;
		const tree = this.sweepTree;
		const prev = this.sweepPrev;
		const pe = this.sweepPe;
		const q = this.sweepQ;
		const pathE = this.sweepPathE;
		const freeE = this.freeE;
		const edgeA = this.edgeA;
		const edgeB = this.edgeB;
		const edgeValid = this.edgeValid;

		let nfree = 0;
		for (let e = 0; e < ne; e++) {
			if (edgeValid[e] !== 0 && st[e] === 0) freeE[nfree++] = e;
		}

		let globalBest = this.size + 1;
		const totalRuns = 1 + restarts;

		for (let run = 0; run < totalRuns; run++) {
			let ok = false;
			if (run === 0 && initTree) {
				ok = true;
				for (let e = 0; e < ne; e++) {
					if (
						(st[e] === 1 && initTree[e] === 0) ||
						(st[e] === 2 && initTree[e] !== 0)
					) {
						ok = false;
						break;
					}
				}
				if (ok) tree.set(initTree);
			}
			if (!ok) {
				ok =
					run === 0
						? this.buildSpanningTree(st, tree, null) === 0
						: this.buildSpanningTreeRand(st, tree);
				if (!ok) return false;
			}

			let best = this.walkLenCap(tree, head, apple, this.size);
			for (let pass = 0; pass < passes && best > 2; pass++) {
				for (let i = nfree - 1; i > 0; i--) {
					const j = this.brnd() % (i + 1);
					const t = freeE[i];
					freeE[i] = freeE[j];
					freeE[j] = t;
				}
				let anyImp = false;
				for (let fi = 0; fi < nfree && best > 2; fi++) {
					const eAdd = freeE[fi];
					if (tree[eAdd] !== 0) continue;
					const u = edgeA[eAdd];
					const v = edgeB[eAdd];
					prev.fill(-1);
					let qh = 0;
					let qt = 0;
					prev[u] = u;
					q[qt++] = u;
					while (qh < qt) {
						const x = q[qh++];
						if (x === v) break;
						const cx = x % C;
						const cy = (x / C) | 0;
						if (cx + 1 < C && tree[cy * C + cx] !== 0 && prev[x + 1] === -1) {
							prev[x + 1] = x;
							pe[x + 1] = cy * C + cx;
							q[qt++] = x + 1;
						}
						if (cx > 0 && tree[cy * C + cx - 1] !== 0 && prev[x - 1] === -1) {
							prev[x - 1] = x;
							pe[x - 1] = cy * C + cx - 1;
							q[qt++] = x - 1;
						}
						if (
							cy + 1 < C &&
							tree[cs + cy * C + cx] !== 0 &&
							prev[x + C] === -1
						) {
							prev[x + C] = x;
							pe[x + C] = cs + cy * C + cx;
							q[qt++] = x + C;
						}
						if (
							cy > 0 &&
							tree[cs + (cy - 1) * C + cx] !== 0 &&
							prev[x - C] === -1
						) {
							prev[x - C] = x;
							pe[x - C] = cs + (cy - 1) * C + cx;
							q[qt++] = x - C;
						}
					}

					let plen = 0;
					for (let x = v; x !== u; x = prev[x]) pathE[plen++] = pe[x];

					tree[eAdd] = 1;
					let bestRem = -1;
					let bestV = best;
					for (let k = 0; k < plen; k++) {
						const eRem = pathE[k];
						if (st[eRem] === 1) continue;
						tree[eRem] = 0;
						const w = this.walkLenCap(tree, head, apple, bestV);
						if (w < bestV) {
							bestV = w;
							bestRem = eRem;
						}
						tree[eRem] = 1;
					}
					if (bestRem !== -1) {
						tree[bestRem] = 0;
						best = bestV;
						anyImp = true;
					} else {
						tree[eAdd] = 0;
					}
				}
				if (!anyImp) break;
			}

			if (best < globalBest) {
				globalBest = best;
				bestTree.set(tree);
			}
		}

		this.lastWalkLen = globalBest;
		return globalBest <= this.size;
	}

	private msnAStar(
		snake: ArrayLike<number>,
		L: number,
		curDir: number,
		start: number,
		goal: number,
		wTurn: number,
		wOpenR: number,
		wOpenL: number,
		wHugAll: number,
		wSameCell: number,
		noiseSeed: number,
		noiseAmp: number,
		penIn: Int32Array | null,
		penOut: Int32Array | null,
		outPath: Int32Array,
	): number {
		const n = this.n;
		const bidx = this.bidx;
		const cellMaxVac = this.cellMaxVac;
		const cellOf = this.cellOf;
		const gCost = this.gCost;
		const gStep = this.gStep;
		const aPar = this.aPar;
		const closed = this.closed;
		const insideNext = this.insideNext;
		const outsideNext = this.outsideNext;
		const insideDir = this.insideDir;
		const outsideDir = this.outsideDir;
		const moveTbl = this.moveTbl;

		bidx.fill(-1);
		cellMaxVac.fill(0);
		for (let i = 0; i < L; i++) {
			const sq = snake[i];
			bidx[sq] = i;
			const vac = L - i;
			const cid = cellOf[sq];
			if (vac > cellMaxVac[cid]) cellMaxVac[cid] = vac;
		}

		let minStep =
			1000 -
			(wHugAll > 0 ? 3 * wHugAll : 0) +
			(wOpenR < 0 ? wOpenR : 0) +
			(wOpenL < 0 ? wOpenL : 0) -
			noiseAmp;
		if (minStep < 250) minStep = 250;

		const gx = goal % n;
		const gy = (goal / n) | 0;
		gCost.fill(1000000000);
		gStep.fill(0);
		aPar.fill(-1);
		closed.fill(0);
		this.heapSize = 0;

		gCost[start] = 0;
		this.heapPush(
			(Math.abs((start % n) - gx) + Math.abs(((start / n) | 0) - gy)) * minStep,
			start,
		);

		while (this.heapSize > 0) {
			const cur = this.heapPop();
			if (closed[cur] !== 0) continue;
			closed[cur] = 1;
			if (cur === goal) break;

			const g = gCost[cur];
			const tt = gStep[cur] + 1;
			let pd = curDir;
			if (cur !== start) {
				const pr = aPar[cur];
				pd = cur === insideNext[pr] ? insideDir[pr] : outsideDir[pr];
			}

			for (let kind = 0; kind < 2; kind++) {
				const nx = kind === 0 ? insideNext[cur] : outsideNext[cur];
				if (nx < 0 || closed[nx] !== 0) continue;
				const bi = bidx[nx];
				if (bi >= 0 && tt < L - bi) continue;

				const d = kind === 0 ? insideDir[cur] : outsideDir[cur];
				let stepC = 1000;
				if (wTurn !== 0 && d !== pd) stepC += wTurn;
				if (wOpenR !== 0) {
					const rsq = moveTbl[nx * 4 + ((d + 1) & 3)];
					const isOpen =
						rsq >= 0 && !(bidx[rsq] >= 0 && tt + 1 < L - bidx[rsq]);
					if (isOpen) stepC += wOpenR;
				}
				if (wOpenL !== 0) {
					const lsq = moveTbl[nx * 4 + ((d + 3) & 3)];
					const isOpen =
						lsq >= 0 && !(bidx[lsq] >= 0 && tt + 1 < L - bidx[lsq]);
					if (isOpen) stepC += wOpenL;
				}
				if (wHugAll !== 0) {
					let solid = 0;
					const base = nx * 4;
					for (let k = 0; k < 4; k++) {
						const w = moveTbl[base + k];
						if (w < 0 || (bidx[w] >= 0 && tt + 1 < L - bidx[w])) solid++;
					}
					if (solid > 3) solid = 3;
					stepC -= solid * wHugAll;
				}
				if (wSameCell > 0 && kind === 1) {
					if (cellMaxVac[cellOf[nx]] > tt) stepC += wSameCell;
				}
				if (noiseAmp > 0) {
					const h =
						(hash32((cur * 4 + kind) ^ noiseSeed) % (2 * noiseAmp + 1)) -
						noiseAmp;
					stepC += h;
				}
				if (stepC < minStep) stepC = minStep;
				if (kind === 0 && penIn) stepC += penIn[cur];
				if (kind === 1 && penOut) stepC += penOut[cur];

				const ng = g + stepC;
				if (ng < gCost[nx]) {
					gCost[nx] = ng;
					gStep[nx] = tt;
					aPar[nx] = cur;
					const h =
						(Math.abs((nx % n) - gx) + Math.abs(((nx / n) | 0) - gy)) * minStep;
					this.heapPush(ng + h, nx);
				}
			}
		}

		if (aPar[goal] === -1) return 0;
		let len = 0;
		for (let c = goal; c !== start; c = aPar[c]) outPath[len++] = c;
		for (let l = 0, r = len - 1; l < r; l++, r--) {
			const t = outPath[l];
			outPath[l] = outPath[r];
			outPath[r] = t;
		}
		return len;
	}

	private simPath(
		snake: ArrayLike<number>,
		L: number,
		occIn: Uint8Array,
		apple: number,
		path: ArrayLike<number>,
		pathOffset: number,
		P: number,
		outBody: Int32Array,
		outOcc: Uint8Array,
	): boolean {
		const n = this.n;
		const ring = this.simRing;
		outOcc.set(occIn);
		let hi = this.size;
		for (let i = 0; i < L; i++) ring[hi + i] = snake[i];
		let curL = L;
		let prev = snake[0];

		for (let k = 0; k < P; k++) {
			const c = path[pathOffset + k];
			const dx = Math.abs((prev % n) - (c % n));
			const dy = Math.abs(((prev / n) | 0) - ((c / n) | 0));
			if (dx + dy !== 1) return false;
			const grow = c === apple;
			if (grow && k + 1 !== P) return false;
			const tail = ring[hi + curL - 1];
			if (outOcc[c] !== 0 && (grow || c !== tail)) return false;
			if (!grow) {
				outOcc[tail] = 0;
				curL--;
			}
			ring[--hi] = c;
			outOcc[c] = 1;
			curL++;
			prev = c;
		}

		for (let i = 0; i < curL; i++) outBody[i] = ring[hi + i];
		this.lastSimLen = curL;
		return true;
	}

	private evalState(
		body: Int32Array,
		L: number,
		occ: Uint8Array,
		tree: Uint8Array,
		alphaNext: number,
		lamPer: number,
	): number {
		const size = this.size;
		let score = 0;

		if (lamPer > 0) {
			const moveTbl = this.moveTbl;
			let per = 0;
			for (let s = 0; s < size; s++) {
				if (occ[s] !== 0) continue;
				const base = s * 4;
				for (let d = 0; d < 4; d++) {
					const nb = moveTbl[base + d];
					if (nb < 0 || occ[nb] !== 0) per++;
				}
			}
			score += lamPer * per;
		}

		if (alphaNext > 0) {
			const freeCnt = size - L;
			if (freeCnt > 0) {
				const bidx = this.bidx;
				const bfsD = this.bfsD;
				const bfsQ = this.bfsQ;
				const insideNext = this.insideNext;
				const outsideNext = this.outsideNext;

				bidx.fill(-1);
				bfsD.fill(-1);
				for (let i = 0; i < L; i++) bidx[body[i]] = i;

				const head = body[0];
				let qh = 0;
				let qt = 0;
				bfsQ[qt++] = head;
				bfsD[head] = 0;

				while (qh < qt) {
					const u = bfsQ[qh++];
					const nd = bfsD[u] + 1;
					const nx0 = insideNext[u];
					if (nx0 >= 0 && bfsD[nx0] === -1) {
						const bi = bidx[nx0];
						if (bi < 0 || nd >= L - bi) {
							bfsD[nx0] = nd;
							bfsQ[qt++] = nx0;
						}
					}
					const nx1 = outsideNext[u];
					if (nx1 >= 0 && bfsD[nx1] === -1) {
						const bi = bidx[nx1];
						if (bi < 0 || nd >= L - bi) {
							bfsD[nx1] = nd;
							bfsQ[qt++] = nx1;
						}
					}
				}

				let haveCyc = false;
				let sumD = 0;
				const cycD = this.cycD;
				for (let s = 0; s < size; s++) {
					if (occ[s] !== 0) continue;
					let d = bfsD[s];
					if (d < 0) {
						if (!haveCyc) {
							let c = head;
							for (let k = 1; k <= size; k++) {
								c = this.cycleNext(tree, c);
								cycD[c] = k;
							}
							haveCyc = true;
						}
						d = cycD[s];
					}
					sumD += d;
				}
				score += alphaNext * (sumD / freeCnt);
			}
		}

		return score;
	}

	private tryLeg2Unsealed(
		snake: readonly number[],
		L: number,
		occ: Uint8Array,
		head: number,
		apple: number,
		pre: Int32Array,
		preLen: number,
		maxUnseal: number,
		wOr: number,
		wHg: number,
	): number {
		if (!this.simPath(snake, L, occ, apple, pre, 0, preLen, this.s1Buf, this.o1Buf)) {
			return 0;
		}
		const L1 = this.lastSimLen;
		const prev = preLen >= 2 ? pre[preLen - 2] : head;
		const start2 = pre[preLen - 1];
		const d1 =
			start2 === this.insideNext[prev]
				? this.insideDir[prev]
				: this.outsideDir[prev];

		this.penIn.fill(0);
		this.penOut.fill(0);
		const st = this.stBuf;
		const p2 = this.p2Buf;
		const fp = this.fpBuf;

		for (let ur = 0; ur <= maxUnseal; ur++) {
			const l2 = this.msnAStar(
				this.s1Buf,
				L1,
				d1,
				start2,
				apple,
				15,
				wOr,
				0,
				wHg,
				0,
				0,
				0,
				ur > 0 ? this.penIn : null,
				ur > 0 ? this.penOut : null,
				p2,
			);
			if (l2 === 0 || preLen + l2 >= this.size) return 0;

			for (let k = 0; k < preLen; k++) fp[k] = pre[k];
			for (let k = 0; k < l2; k++) fp[preLen + k] = p2[k];

			if (!this.simPath(snake, L, occ, apple, fp, 0, preLen + l2, this.sbBuf, this.soBuf)) {
				return 0;
			}
			const sL = this.lastSimLen;
			const cr = this.bodyConstraints(this.sbBuf, sL, st);
			if (cr === 0) {
				const tr = this.buildSpanningTree(st, this.candTree, this.compBuf);
				if (tr === 0) return preLen + l2;
				if (ur < maxUnseal) {
					let added = false;
					if (tr === 1 && this.lastCycleEdge >= 0) {
						let pv = start2;
						for (let k = 0; k < l2; k++) {
							const c = p2[k];
							if (c === this.outsideNext[pv]) {
								const e = this.sideEdge[pv];
								if (e === this.lastCycleEdge) {
									this.penOut[pv] += 12000;
									added = true;
								} else if (e >= 0 && st[e] === 1) {
									this.penOut[pv] += 3000;
									added = true;
								}
							}
							pv = c;
						}
					} else if (tr === 2) {
						const hc = this.compBuf[this.cellOf[this.sbBuf[0]]];
						let pv = start2;
						for (let k = 0; k < l2; k++) {
							const c = p2[k];
							if (c === this.insideNext[pv]) {
								const e = this.sideEdge[pv];
								if (e >= 0) {
									const other =
										this.edgeA[e] === this.cellOf[pv]
											? this.edgeB[e]
											: this.edgeA[e];
									if (this.compBuf[other] !== hc) {
										this.penIn[pv] += 10000;
										added = true;
									}
								}
							}
							pv = c;
						}
					}
					if (!added) return 0;
				}
			} else if (this.lastConflictEdge >= 0 && ur < maxUnseal) {
				let added = false;
				let pv = start2;
				for (let k = 0; k < l2; k++) {
					const c = p2[k];
					if (this.sideEdge[pv] === this.lastConflictEdge) {
						if (c === this.insideNext[pv]) this.penIn[pv] += 8000;
						else this.penOut[pv] += 8000;
						added = true;
					}
					pv = c;
				}
				if (!added) return 0;
			} else {
				return 0;
			}
		}

		return 0;
	}

	// Returns next cell ID along a certified plan, or null if snake is currently in a
	// manually-created non-2×2 state that cannot yet reach apple into a certified state.
	nextMove(
		snakeIds: readonly number[],
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
	): number | null {
		const L = snakeIds.length;
		if (appleId < 0 || L === 0 || L >= this.size) return null;

		const head = snakeIds[0];
		// Verify committed plan still matches current head & apple (protects against manual edits!)
		if (this.vplanApple === appleId && this.vidx < this.vlen) {
			const nextCell = this.vplan[this.vidx];
			const dx = Math.abs((head % this.n) - (nextCell % this.n));
			const dy = Math.abs(((head / this.n) | 0) - ((nextCell / this.n) | 0));
			const tail = snakeIds[L - 1];
			const grow = nextCell === appleId;
			if (dx + dy !== 1 || (occupied[nextCell] !== 0 && (grow || nextCell !== tail))) {
				this.invalidatePlan();
			}
		}

		const needInit = this.vplanApple !== appleId || this.vidx >= this.vlen;
		const remNow = this.vlen - this.vidx;
		const doReplan =
			!needInit &&
			remNow > this.cfg.rpThresh &&
			(this.cfg.rpEvery <= 1 || this.vidx % this.cfg.rpEvery === 0);

		if (needInit || doReplan) {
			this.planForApple(
				snakeIds,
				occupied,
				freeCells,
				appleId,
				dirToIndex(currentDir),
				stepCount,
				needInit,
			);
		}

		if (this.vplanApple === appleId && this.vidx < this.vlen) {
			const chosen = this.vplan[this.vidx++];
			if (chosen === appleId) {
				this.vlen = 0;
				this.vidx = 0;
				this.vplanApple = -1;
			}
			return chosen;
		}

		return null;
	}

	private planForApple(
		snake: readonly number[],
		occ: Uint8Array,
		freeCells: readonly number[],
		apple: number,
		curDir: number,
		stepCount: number,
		needInit: boolean,
	): void {
		const n = this.n;
		const size = this.size;
		const L = snake.length;
		const head = snake[0];
		const cfg = this.cfg;

		const frac = L / size;
		const alpha =
			frac < 0.05 ? 0 : frac < 0.78 ? cfg.alphaMid : cfg.alphaMid * 0.3;
		const lam =
			frac < 0.12 ? 0 : frac < 0.75 ? cfg.lamMid : cfg.lamMid * 0.25;

		const st = this.stBuf;
		const candTree = this.candTree;
		const baseTree = this.baseTree;
		const altTree = this.altTree;
		const bestPlan = this.bestPlan;
		const sb = this.sbBuf;
		const so = this.soBuf;
		const cw = this.cwBuf;
		const tp = this.tpBuf;
		const fp = this.fpBuf;

		let haveBase = false;
		let haveAlt = false;
		let bestSc = 1e15;
		let bestLen = 0;
		const man =
			Math.abs((head % n) - (apple % n)) +
			Math.abs(((head / n) | 0) - ((apple / n) | 0));

		const consider = (
			pBuf: Int32Array,
			pOffset: number,
			pLen: number,
			simB: Int32Array,
			simL: number,
			simO: Uint8Array,
			tree: Uint8Array,
		) => {
			const sc = pLen + this.evalState(simB, simL, simO, tree, alpha, lam);
			if (sc < bestSc - 1e-9) {
				bestSc = sc;
				bestLen = pLen;
				for (let i = 0; i < pLen; i++) bestPlan[i] = pBuf[pOffset + i];
			}
		};

		// Keep current remaining plan as incumbent during mid-plan replanning
		if (!needInit) {
			const rem = this.vlen - this.vidx;
			if (
				this.simPath(snake, L, occ, apple, this.vplan, this.vidx, rem, sb, so) &&
				this.bodyConstraints(sb, this.lastSimLen, st) === 0 &&
				this.buildSpanningTree(st, this.tmpTree, null) === 0
			) {
				consider(this.vplan, this.vidx, rem, sb, this.lastSimLen, so, this.tmpTree);
			}
		}

		// 1) Warm-started systematic-sweep optSpanningTree (guaranteed safe baseline walk!)
		if (this.bodyConstraints(snake, L, st) === 0) {
			const passes = needInit ? cfg.sweepPasses : 1;
			const restarts = needInit ? 1 : 0;
			if (
				this.optSpanningTreeSweep(
					st,
					this.hasOtree ? this.otree : null,
					head,
					apple,
					passes,
					restarts,
					baseTree,
				)
			) {
				haveBase = true;
				this.otree.set(baseTree);
				this.hasOtree = true;
				const cwl = this.cycleWalk(baseTree, head, apple, cw);
				if (this.simPath(snake, L, occ, apple, cw, 0, cwl, sb, so)) {
					consider(cw, 0, cwl, sb, this.lastSimLen, so, baseTree);
				}
			}

			if (needInit) {
				const se = this.sideEdge[head];
				if (se >= 0 && st[se] === 0) {
					this.st2Buf.set(st);
					this.st2Buf[se] = baseTree[se] !== 0 ? 2 : 1;
					if (
						this.optSpanningTreeSweep(
							this.st2Buf,
							null,
							head,
							apple,
							passes,
							0,
							altTree,
						)
					) {
						haveAlt = true;
						const cwl = this.cycleWalk(altTree, head, apple, cw);
						if (this.simPath(snake, L, occ, apple, cw, 0, cwl, sb, so)) {
							consider(cw, 0, cwl, sb, this.lastSimLen, so, altTree);
						}
					}
				}
				if (n <= 22) {
					for (let mt = 0; mt < 2; mt++) {
						if (
							this.optSpanningTreeSweep(st, null, head, apple, 1, 1, this.tmpTree)
						) {
							const cwl = this.cycleWalk(this.tmpTree, head, apple, cw);
							if (this.simPath(snake, L, occ, apple, cw, 0, cwl, sb, so)) {
								consider(cw, 0, cwl, sb, this.lastSimLen, so, this.tmpTree);
							}
						}
					}
				}
			}
		}

		// 2) Diverse MSN-A* profiles + Dual-Failure Iterative Unsealing + Deterministic Noise Ensemble
		const totalP = needInit ? 8 + cfg.ensRuns : 3;
		let haveSealed = false;
		let firstHc = -1;

		for (let p = 0; p < totalP; p++) {
			const wOr = p < 8 ? PROF_OPEN_R[p] : 100;
			const wOl = p < 8 ? PROF_OPEN_L[p] : 0;
			const wHg = p < 8 ? PROF_HUG[p] : 140;
			const wSm = p < 8 ? PROF_SAME[p] : 0;
			const nseed =
				p < 8
					? 0
					: (Math.imul(p - 7, 2654435761) ^ (stepCount * 97 + apple)) >>> 0;
			const namp = p < 8 ? 0 : 280;

			this.penIn.fill(0);
			this.penOut.fill(0);
			const rounds =
				needInit && p < 5 ? 1 + cfg.unsealRounds : p < 2 || p >= 8 ? 3 : 1;

			for (let r = 0; r < rounds; r++) {
				const plen = this.msnAStar(
					snake,
					L,
					curDir,
					head,
					apple,
					p === 0 ? 15 : 0,
					wOr,
					wOl,
					wHg,
					wSm,
					nseed,
					namp,
					r > 0 ? this.penIn : null,
					r > 0 ? this.penOut : null,
					tp,
				);
				if (plen === 0) break;

				if (!this.simPath(snake, L, occ, apple, tp, 0, plen, sb, so)) break;
				const sL = this.lastSimLen;
				const cr = this.bodyConstraints(sb, sL, st);

				if (cr === 0) {
					const tr = this.buildSpanningTree(st, candTree, this.compBuf);
					if (tr === 0) {
						consider(tp, 0, plen, sb, sL, so, candTree);
						break;
					}

					// Partial-path truncation + opt_tree completion
					if (r === 0 && p === 0 && plen >= 6 && bestLen > man + 6) {
						const c0 = (plen / 3) | 0;
						const c1 = plen >> 1;
						const c2 = ((plen * 2) / 3) | 0;
						const cuts = [c0, c1, c2];
						for (let ci = 0; ci < 3; ci++) {
							const k = cuts[ci];
							if (k < 2 || k >= plen) continue;
							if (
								!this.simPath(snake, L, occ, apple, tp, 0, k, this.psbBuf, this.psoBuf)
							) {
								continue;
							}
							const psL = this.lastSimLen;
							if (this.bodyConstraints(this.psbBuf, psL, this.pstBuf) !== 0) continue;
							if (
								this.optSpanningTreeSweep(
									this.pstBuf,
									null,
									this.psbBuf[0],
									apple,
									1,
									0,
									this.tmpTree,
								) &&
								k + this.lastWalkLen < size
							) {
								const cwl = this.cycleWalk(
									this.tmpTree,
									this.psbBuf[0],
									apple,
									cw,
								);
								for (let i = 0; i < k; i++) fp[i] = tp[i];
								for (let i = 0; i < cwl; i++) fp[k + i] = cw[i];
								if (this.simPath(snake, L, occ, apple, fp, 0, k + cwl, sb, so)) {
									consider(fp, 0, k + cwl, sb, this.lastSimLen, so, this.tmpTree);
								}
							}
						}
					}

					if (r + 1 < rounds) {
						let added = false;
						if (tr === 1 && this.lastCycleEdge >= 0) {
							let prev = head;
							for (let k = 0; k < plen; k++) {
								const c = tp[k];
								if (c === this.outsideNext[prev]) {
									const e = this.sideEdge[prev];
									if (e === this.lastCycleEdge) {
										this.penOut[prev] += 12000;
										added = true;
									} else if (e >= 0 && st[e] === 1) {
										this.penOut[prev] += 3000;
										added = true;
									}
								}
								prev = c;
							}
						} else if (tr === 2) {
							const hc = this.compBuf[this.cellOf[sb[0]]];
							if (!haveSealed) {
								this.firstSealedComp.set(this.compBuf);
								firstHc = hc;
								haveSealed = true;
							}
							let prev = head;
							for (let k = 0; k < plen; k++) {
								const c = tp[k];
								if (c === this.insideNext[prev]) {
									const e = this.sideEdge[prev];
									if (e >= 0) {
										const other =
											this.edgeA[e] === this.cellOf[prev]
												? this.edgeB[e]
												: this.edgeA[e];
										if (this.compBuf[other] !== hc) {
											this.penIn[prev] += 10000;
											added = true;
										}
									}
								}
								prev = c;
							}
						}
						if (!added) break;
					}
				} else if (this.lastConflictEdge >= 0 && r + 1 < rounds) {
					let added = false;
					let prev = head;
					for (let k = 0; k < plen; k++) {
						const c = tp[k];
						if (this.sideEdge[prev] === this.lastConflictEdge) {
							if (c === this.insideNext[prev]) this.penIn[prev] += 8000;
							else this.penOut[prev] += 8000;
							added = true;
						}
						prev = c;
					}
					if (!added) break;
				} else {
					break;
				}
			}
		}

		// 3) Gated deep recovery on blocked / detoured apples (bestLen > man + heavyGateSlack)
		const isHard = needInit && (bestLen === 0 || bestLen > man + cfg.heavyGateSlack);

		// 3a) Waypoint through sealed macro-cell components
		if (isHard && haveSealed) {
			const hx = head % n;
			const hy = (head / n) | 0;
			const ax = apple % n;
			const ay = (apple / n) | 0;
			const seenK: number[] = [];

			for (let cid = 0; cid < this.cs && seenK.length < 3; cid++) {
				const k = this.firstSealedComp[cid];
				if (k === firstHc || seenK.includes(k)) continue;
				seenK.push(k);

				let bw = -1;
				let bd = 1000000;
				for (let sq = 0; sq < size; sq++) {
					if (
						occ[sq] !== 0 ||
						sq === apple ||
						this.firstSealedComp[this.cellOf[sq]] !== k
					) {
						continue;
					}
					const x = sq % n;
					const y = (sq / n) | 0;
					const d =
						Math.abs(x - hx) +
						Math.abs(y - hy) +
						Math.abs(x - ax) +
						Math.abs(y - ay);
					if (d < bd) {
						bd = d;
						bw = sq;
					}
				}
				if (bw < 0) continue;

				const l1 = this.msnAStar(
					snake,
					L,
					curDir,
					head,
					bw,
					15,
					80,
					0,
					120,
					0,
					0,
					0,
					null,
					null,
					this.p1Buf,
				);
				if (l1 === 0) continue;
				let hitA = false;
				for (let j = 0; j < l1; j++) {
					if (this.p1Buf[j] === apple) {
						hitA = true;
						break;
					}
				}
				if (hitA) continue;
				const fl = this.tryLeg2Unsealed(
					snake,
					L,
					occ,
					head,
					apple,
					this.p1Buf,
					l1,
					2,
					100,
					120,
				);
				if (fl > 0) consider(fp, 0, fl, sb, this.lastSimLen, so, candTree);
			}
		}

		// 3b) Fine-grained wait-then-go along baseTree & altTree
		if (isHard && haveBase) {
			const ntrees = haveAlt ? 2 : 1;
			for (let ti = 0; ti < ntrees; ti++) {
				const trp = ti === 0 ? baseTree : altTree;
				const cwl = this.cycleWalk(trp, head, apple, cw);
				for (let wi = 0; wi < WAIT_GO_STEPS.length; wi++) {
					const w = WAIT_GO_STEPS[wi];
					if (w >= cwl) break;
					let fl = this.tryLeg2Unsealed(
						snake,
						L,
						occ,
						head,
						apple,
						cw,
						w,
						2,
						100,
						120,
					);
					if (fl > 0) {
						consider(fp, 0, fl, sb, this.lastSimLen, so, candTree);
					} else if (bestLen > man + 14) {
						fl = this.tryLeg2Unsealed(
							snake,
							L,
							occ,
							head,
							apple,
							cw,
							w,
							2,
							0,
							0,
						);
						if (fl > 0) consider(fp, 0, fl, sb, this.lastSimLen, so, candTree);
					}
				}
			}
		}

		// 3c) Tail-chase wait-then-go (walk toward vacating tail, then sprint to apple!)
		if (isHard && L >= 35) {
			const tail = snake[L - 1];
			const tl = this.msnAStar(
				snake,
				L,
				curDir,
				head,
				tail,
				15,
				100,
				0,
				120,
				0,
				0,
				0,
				null,
				null,
				tp,
			);
			if (tl >= 2) {
				let maxW = tl;
				for (let j = 0; j < tl; j++) {
					if (tp[j] === apple) {
						maxW = j;
						break;
					}
				}
				for (let ti = 0; ti < TAIL_WG_STEPS.length; ti++) {
					let w: number = TAIL_WG_STEPS[ti];
					if (w > maxW) {
						if (ti === 0 && maxW >= 2) w = maxW;
						else break;
					}
					const fl = this.tryLeg2Unsealed(
						snake,
						L,
						occ,
						head,
						apple,
						tp,
						w,
						2,
						100,
						120,
					);
					if (fl > 0) consider(fp, 0, fl, sb, this.lastSimLen, so, candTree);
				}
			}
		}

		// 3d) Strategic via-point plans (head -> w -> apple)
		if (isHard && cfg.viaPts > 0 && freeCells.length > 2) {
			const fcnt = freeCells.length;
			for (let vk = 0; vk < cfg.viaPts; vk++) {
				const h = hash32(stepCount * 131 + vk * 40503 + head * 17 + apple);
				const w = freeCells[h % fcnt];
				if (w === apple) continue;
				const l1 = this.msnAStar(
					snake,
					L,
					curDir,
					head,
					w,
					15,
					100,
					0,
					100,
					0,
					0,
					0,
					null,
					null,
					this.p1Buf,
				);
				if (l1 === 0 || (bestLen > 0 && l1 >= bestLen - 2)) continue;
				let hitA = false;
				for (let j = 0; j < l1; j++) {
					if (this.p1Buf[j] === apple) {
						hitA = true;
						break;
					}
				}
				if (hitA) continue;
				const fl = this.tryLeg2Unsealed(
					snake,
					L,
					occ,
					head,
					apple,
					this.p1Buf,
					l1,
					1,
					100,
					120,
				);
				if (fl > 0) consider(fp, 0, fl, sb, this.lastSimLen, so, candTree);
			}
		}

		if (bestLen > 0) {
			this.vplanApple = apple;
			for (let i = 0; i < bestLen; i++) this.vplan[i] = bestPlan[i];
			this.vlen = bestLen;
			this.vidx = 0;
		}
	}
}
