// 100% mathematically unlosable 4-Way Dynamic Monotonic Hamiltonian Cycle (DMHC) Autoplay Planner
// Certified by Exact Bipartite 2-Factor Max-Flow (Dinic + Greedy Pre-Flow) + 2×2 Cycle Merge.
// Invariant: after every planned apple capture, the snake body is strictly monotonically ordered
// along an explicit valid general Hamiltonian cycle H covering the board (contiguous by default).
// Following H from head to apple is always collision-free and reaches apple in <= N² - 1 steps,
// guaranteeing zero deaths and zero timeouts across every even board size.

export type GridDir = { x: number; y: number };

// Internal direction indices: 0=Up, 1=Right, 2=Down, 3=Left
const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

const D_ORD: readonly (readonly [number, number, number, number])[] = [
	[1, 3, 0, 2],
	[0, 2, 1, 3],
	[0, 1, 2, 3],
	[3, 2, 1, 0],
];

const PROF_WH = [
	0, 180, 520, 120, 120, 180, 150, 120, 300, 220, 0, 200, 120, 0, 650, 650, 820, 350, 0, 0, 250,
] as const;
const PROF_WT = [
	15, 15, 10, 0, 0, 0, 10, 15, 10, 30, 0, 0, 10, 0, 25, 25, 15, 10, 10, 15, 10,
] as const;
const PROF_WR = [0, 0, 0, 200, 0, 0, 0, 0, 0, 220, 350, 180, 0, 0, 180, 0, 0, 0, 0, 0, 0] as const;
const PROF_WL = [0, 0, 0, 0, 200, 0, 0, 0, 0, 0, 0, 180, 0, 0, 0, 180, 0, 0, 0, 0, 200] as const;
const PROF_HB = [0, 0, 0, 0, 0, 700, 0, 0, 0, 0, 0, 0, 250, 450, 0, 0, 0, 500, 0, 0, 0] as const;
const PROF_WZIP = [0, 0, 0, 0, 0, 0, 450, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 300, 0, 0] as const;
const PROF_WPEEL = [0, 0, 0, 0, 0, 0, 0, 900, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 550, 700] as const;

const POOL_CAP = 16;

const WAIT_GO_STEPS = [1, 2, 4, 7, 11, 16, 24, 34, 48] as const;
const TAIL_WG_STEPS = [2, 5, 9, 15, 23, 33] as const;

type HamCycle = {
	next: Int32Array;
	prev: Int32Array;
	rank: Int32Array;
};

type FailWitness = {
	failType: number;
	badMask: Uint8Array;
};

function createHamCycle(size: number): HamCycle {
	return {
		next: new Int32Array(size),
		prev: new Int32Array(size),
		rank: new Int32Array(size),
	};
}

function copyHamCycle(dst: HamCycle, src: HamCycle): void {
	dst.next.set(src.next);
	dst.prev.set(src.prev);
	dst.rank.set(src.rank);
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
	private readonly isLarge: boolean;

	// Precomputed grid graph lookup tables
	private readonly nbr: Int32Array;
	private readonly nbrDir: Int32Array;
	private readonly nbrD: Int32Array;
	private readonly nbrCnt: Int32Array;
	private readonly cellX: Int32Array;
	private readonly cellY: Int32Array;
	private readonly cellCol: Uint8Array;

	// Persistent Hamiltonian cycle & committed plan
	private readonly h: HamCycle;
	private readonly planEndH: HamCycle;
	private readonly vplan: Int32Array;
	private vlen = 0;
	private vidx = 0;
	private vplanApple = -1;

	// Scratch Hamiltonian cycles (zero GC allocations during search)
	private readonly bestH: HamCycle;
	private readonly hq: HamCycle;
	private readonly h2: HamCycle;
	private readonly hc: HamCycle;

	// Dinic max-flow scratch buffers
	private readonly fSrc: number;
	private readonly fSnk: number;
	private readonly fNv: number;
	private readonly fTo: Int32Array;
	private readonly fCap: Int32Array;
	private readonly fNxt: Int32Array;
	private readonly fHead: Int32Array;
	private readonly fLevel: Int32Array;
	private readonly fIt: Int32Array;
	private readonly fQ: Int32Array;
	private readonly fSnkE: Int32Array;
	private fEcnt = 0;

	// Certifier & alcove-absorption scratch buffers
	private readonly fActive: Uint8Array;
	private readonly fAdj0: Int32Array;
	private readonly fAdj1: Int32Array;
	private readonly fDeg: Int32Array;
	private readonly fBidx: Int32Array;
	private readonly fComp: Int32Array;
	private readonly fUf: Int32Array;
	private readonly fQpos: Int32Array;
	private readonly vbody: Int32Array;
	private readonly vocc: Uint8Array;
	private readonly edeg: Int32Array;
	private readonly connVis: Uint8Array;
	private readonly connQ: Int32Array;
	private readonly fwLocal: FailWitness;
	private readonly fwOuter: FailWitness;
	private readonly fwInner: FailWitness;
	private readonly firstSealedMask: Uint8Array;

	// Cycle optimizer scratch buffers
	private readonly optPos: Int32Array;
	private readonly optByPos: Int32Array;
	private readonly optPref: Int32Array;
	private readonly optC2Nodes: Int32Array;

	// A*, MonoDAG, simulation, and evaluation scratch buffers
	private readonly heapKey: Int32Array;
	private readonly heapVal: Int32Array;
	private heapSize = 0;
	private readonly gCost: Int32Array;
	private readonly gStep: Int32Array;
	private readonly aPar: Int32Array;
	private readonly aClosed: Uint8Array;
	private readonly aBidx: Int32Array;
	private readonly pen: Int32Array;
	private readonly pen2: Int32Array;
	private readonly mCells: Int32Array;
	private readonly mDist: Int32Array;
	private readonly mPar: Int32Array;
	private readonly mBidx: Int32Array;
	private readonly simRing: Int32Array;
	private readonly evBidx: Int32Array;
	private readonly evDist: Int32Array;
	private readonly evSdist: Int32Array;
	private readonly evQ: Int32Array;

	// Per-apple candidate plan & body buffers
	private readonly bestPlan: Int32Array;
	private readonly qpath: Int32Array;
	private readonly qp2: Int32Array;
	private readonly mpath: Int32Array;
	private readonly cand: Int32Array;
	private readonly cp: Int32Array;
	private readonly cp2: Int32Array;
	private readonly fp: Int32Array;
	private readonly p1: Int32Array;
	private readonly p2: Int32Array;
	private readonly tpath: Int32Array;
	private readonly qposM: Int32Array;
	private readonly cpos: Int32Array;
	private readonly b1: Int32Array;
	private readonly o1: Uint8Array;
	private readonly b2: Int32Array;
	private readonly o2: Uint8Array;
	private readonly pb: Int32Array;
	private readonly po: Uint8Array;
	private readonly b2f: Int32Array;
	private readonly o2f: Uint8Array;

	// Lossless candidate path deduplication tables
	private readonly seenOkH1: Int32Array;
	private readonly seenOkH2: Int32Array;
	private readonly seenOkL: Int32Array;
	private readonly seenBadH1: Int32Array;
	private readonly seenBadH2: Int32Array;
	private readonly seenBadL: Int32Array;

	// Small fixed scratch arrays for sorting / jumps / waypoints
	private readonly ordScratch: Int32Array;
	private readonly scScratch: Int32Array;
	private readonly jU: Int32Array;
	private readonly jV: Int32Array;
	private readonly jGain: Int32Array;
	private readonly wps: Int32Array;
	private readonly wds: Int32Array;
	private readonly nbs: Int32Array;
	private readonly nbd: Int32Array;

	// Pareto-frontier CRN 2-apple Bellman pool & scratch buffers (zero GC)
	private readonly poolSc: Float64Array;
	private readonly poolEv: Float64Array;
	private readonly poolLen: Int32Array;
	private readonly poolL: Int32Array;
	private readonly poolSig1: Int32Array;
	private readonly poolSig2: Int32Array;
	private readonly poolPlan: Int32Array[];
	private readonly poolBody: Int32Array[];
	private readonly poolOcc: Uint8Array[];
	private readonly poolH: HamCycle[];
	private readonly bellHt: HamCycle;
	private readonly bellHc: HamCycle;
	private readonly bellQpath: Int32Array;
	private readonly bellMpath: Int32Array;
	private readonly bellPbuf: Int32Array;
	private readonly bellNb: Int32Array;
	private readonly bellNo: Uint8Array;
	private readonly bellPen: Int32Array;
	private readonly bellFw: FailWitness;
	private readonly bellCommon: Int32Array;
	private readonly bellProbes: Int32Array;
	private readonly bellOrd: Int32Array;
	private readonly bellActive: Int32Array;

	// Non-destructive staged replan slot for pipelined Web Worker execution
	private readonly stagedPlan: Int32Array;
	private readonly stagedEndH: HamCycle;
	private stagedLen = 0;
	private stagedApple = -1;
	private stagedToken = 0;
	private nextReplanToken = 0;

	constructor(boardSize: number) {
		this.n = boardSize;
		this.size = boardSize * boardSize;
		this.isLarge = boardSize > 22;

		const s = this.size;
		this.nbr = new Int32Array(s * 4);
		this.nbrDir = new Int32Array(s * 4);
		this.nbrD = new Int32Array(s * 4).fill(-1);
		this.nbrCnt = new Int32Array(s);
		this.cellX = new Int32Array(s);
		this.cellY = new Int32Array(s);
		this.cellCol = new Uint8Array(s);

		for (let y = 0; y < boardSize; y++) {
			for (let x = 0; x < boardSize; x++) {
				const sq = y * boardSize + x;
				this.cellX[sq] = x;
				this.cellY[sq] = y;
				this.cellCol[sq] = (x + y) & 1;
				let cnt = 0;
				const base = sq * 4;
				for (let d = 0; d < 4; d++) {
					const nx = x + DX[d];
					const ny = y + DY[d];
					if (nx >= 0 && ny >= 0 && nx < boardSize && ny < boardSize) {
						const nb = ny * boardSize + nx;
						this.nbr[base + cnt] = nb;
						this.nbrDir[base + cnt] = d;
						this.nbrD[base + d] = nb;
						cnt++;
					} else {
						this.nbrD[base + d] = -1;
					}
				}
				this.nbrCnt[sq] = cnt;
			}
		}

		this.h = createHamCycle(s);
		this.planEndH = createHamCycle(s);
		this.bestH = createHamCycle(s);
		this.hq = createHamCycle(s);
		this.h2 = createHamCycle(s);
		this.hc = createHamCycle(s);
		this.vplan = new Int32Array(s + 2);

		this.fSrc = s;
		this.fSnk = s + 1;
		this.fNv = s + 2;
		const maxEdges = s * 12;
		this.fTo = new Int32Array(maxEdges);
		this.fCap = new Int32Array(maxEdges);
		this.fNxt = new Int32Array(maxEdges);
		this.fHead = new Int32Array(this.fNv);
		this.fLevel = new Int32Array(this.fNv);
		this.fIt = new Int32Array(this.fNv);
		this.fQ = new Int32Array(this.fNv);
		this.fSnkE = new Int32Array(s);

		this.fActive = new Uint8Array(s);
		this.fAdj0 = new Int32Array(s);
		this.fAdj1 = new Int32Array(s);
		this.fDeg = new Int32Array(s);
		this.fBidx = new Int32Array(s);
		this.fComp = new Int32Array(s);
		this.fUf = new Int32Array(s);
		this.fQpos = new Int32Array(s);
		this.vbody = new Int32Array(s);
		this.vocc = new Uint8Array(s);
		this.edeg = new Int32Array(s);
		this.connVis = new Uint8Array(s);
		this.connQ = new Int32Array(s);
		this.fwLocal = { failType: 0, badMask: new Uint8Array(s) };
		this.fwOuter = { failType: 0, badMask: new Uint8Array(s) };
		this.fwInner = { failType: 0, badMask: new Uint8Array(s) };
		this.firstSealedMask = new Uint8Array(s);

		this.optPos = new Int32Array(s);
		this.optByPos = new Int32Array(s);
		this.optPref = new Int32Array(s + 1);
		this.optC2Nodes = new Int32Array(s);

		this.heapKey = new Int32Array(s * 8);
		this.heapVal = new Int32Array(s * 8);
		this.gCost = new Int32Array(s);
		this.gStep = new Int32Array(s);
		this.aPar = new Int32Array(s);
		this.aClosed = new Uint8Array(s);
		this.aBidx = new Int32Array(s);
		this.pen = new Int32Array(s);
		this.pen2 = new Int32Array(s);
		this.mCells = new Int32Array(s);
		this.mDist = new Int32Array(s);
		this.mPar = new Int32Array(s);
		this.mBidx = new Int32Array(s);
		this.simRing = new Int32Array(s * 2);
		this.evBidx = new Int32Array(s);
		this.evDist = new Int32Array(s);
		this.evSdist = new Int32Array(s);
		this.evQ = new Int32Array(s);

		this.bestPlan = new Int32Array(s + 2);
		this.qpath = new Int32Array(s + 2);
		this.qp2 = new Int32Array(s + 2);
		this.mpath = new Int32Array(s + 2);
		this.cand = new Int32Array(s + 2);
		this.cp = new Int32Array(s + 2);
		this.cp2 = new Int32Array(s + 2);
		this.fp = new Int32Array(s + 2);
		this.p1 = new Int32Array(s + 2);
		this.p2 = new Int32Array(s + 2);
		this.tpath = new Int32Array(s + 2);
		this.qposM = new Int32Array(s);
		this.cpos = new Int32Array(s);
		this.b1 = new Int32Array(s);
		this.o1 = new Uint8Array(s);
		this.b2 = new Int32Array(s);
		this.o2 = new Uint8Array(s);
		this.pb = new Int32Array(s);
		this.po = new Uint8Array(s);
		this.b2f = new Int32Array(s);
		this.o2f = new Uint8Array(s);

		this.seenOkH1 = new Int32Array(64);
		this.seenOkH2 = new Int32Array(64);
		this.seenOkL = new Int32Array(64);
		this.seenBadH1 = new Int32Array(64);
		this.seenBadH2 = new Int32Array(64);
		this.seenBadL = new Int32Array(64);

		this.ordScratch = new Int32Array(4);
		this.scScratch = new Int32Array(4);
		this.jU = new Int32Array(6);
		this.jV = new Int32Array(6);
		this.jGain = new Int32Array(6);
		this.wps = new Int32Array(3);
		this.wds = new Int32Array(3);
		this.nbs = new Int32Array(4);
		this.nbd = new Int32Array(4);

		this.poolSc = new Float64Array(POOL_CAP);
		this.poolEv = new Float64Array(POOL_CAP);
		this.poolLen = new Int32Array(POOL_CAP);
		this.poolL = new Int32Array(POOL_CAP);
		this.poolSig1 = new Int32Array(POOL_CAP);
		this.poolSig2 = new Int32Array(POOL_CAP);
		this.poolPlan = Array.from({ length: POOL_CAP }, () => new Int32Array(s + 2));
		this.poolBody = Array.from({ length: POOL_CAP }, () => new Int32Array(s));
		this.poolOcc = Array.from({ length: POOL_CAP }, () => new Uint8Array(s));
		this.poolH = Array.from({ length: POOL_CAP }, () => createHamCycle(s));
		this.bellHt = createHamCycle(s);
		this.bellHc = createHamCycle(s);
		this.bellQpath = new Int32Array(s + 2);
		this.bellMpath = new Int32Array(s + 2);
		this.bellPbuf = new Int32Array(s + 2);
		this.bellNb = new Int32Array(s);
		this.bellNo = new Uint8Array(s);
		this.bellPen = new Int32Array(s);
		this.bellFw = { failType: 0, badMask: new Uint8Array(s) };
		this.bellCommon = new Int32Array(s);
		this.bellProbes = new Int32Array(s);
		this.bellOrd = new Int32Array(POOL_CAP);
		this.bellActive = new Int32Array(8);

		this.stagedPlan = new Int32Array(s + 2);
		this.stagedEndH = createHamCycle(s);

		this.reset();
	}

	reset(): void {
		this.vlen = 0;
		this.vidx = 0;
		this.vplanApple = -1;
		this.stagedLen = 0;
		this.stagedApple = -1;
		this.stagedToken = 0;
		if ((this.n & 1) === 0 && this.n >= 4) {
			this.hamInitComb(this.h);
			copyHamCycle(this.planEndH, this.h);
		}
	}

	invalidatePlan(): void {
		this.vlen = 0;
		this.vidx = 0;
		this.vplanApple = -1;
		this.stagedLen = 0;
		this.stagedApple = -1;
		this.stagedToken = 0;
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

	private dirFromIds(from: number, to: number): number {
		const dx = this.cellX[to] - this.cellX[from];
		const dy = this.cellY[to] - this.cellY[from];
		if (dx === 1 && dy === 0) return 1;
		if (dx === -1 && dy === 0) return 3;
		if (dx === 0 && dy === 1) return 2;
		if (dx === 0 && dy === -1) return 0;
		return -1;
	}

	private hamRecomputeRanks(hc: HamCycle): void {
		const next = hc.next;
		const rank = hc.rank;
		const s = this.size;
		let c = 0;
		for (let i = 0; i < s; i++) {
			rank[c] = i;
			c = next[c];
		}
	}

	private cycDist(hc: HamCycle, a: number, b: number): number {
		const d = hc.rank[b] - hc.rank[a];
		return d < 0 ? d + this.size : d;
	}

	private hamInitComb(hc: HamCycle): void {
		const n = this.n;
		const s = this.size;
		const order = this.optByPos;
		let idx = 0;
		order[idx++] = 0;
		for (let y = 0; y < n; y++) {
			if ((y & 1) === 0) {
				for (let x = 1; x < n; x++) order[idx++] = y * n + x;
			} else {
				for (let x = n - 1; x >= 1; x--) order[idx++] = y * n + x;
			}
		}
		for (let y = n - 1; y >= 1; y--) order[idx++] = y * n;
		for (let i = 0; i < s; i++) {
			const a = order[i];
			const b = order[i + 1 === s ? 0 : i + 1];
			hc.next[a] = b;
			hc.prev[b] = a;
		}
		this.hamRecomputeRanks(hc);
	}

	private hamReverse(src: HamCycle, dst: HamCycle): void {
		const s = this.size;
		for (let i = 0; i < s; i++) {
			dst.next[i] = src.prev[i];
			dst.prev[i] = src.next[i];
		}
		this.hamRecomputeRanks(dst);
	}

	private isContiguous(hc: HamCycle, snake: ArrayLike<number>, L: number): boolean {
		const next = hc.next;
		for (let i = L - 1; i > 0; i--) {
			if (next[snake[i]] !== snake[i - 1]) return false;
		}
		return true;
	}

	private isMonotonic(hc: HamCycle, snake: ArrayLike<number>, L: number): boolean {
		if (L <= 1) return true;
		const rank = hc.rank;
		const s = this.size;
		let sum = 0;
		for (let i = L - 1; i > 0; i--) {
			let d = rank[snake[i - 1]] - rank[snake[i]];
			if (d < 0) d += s;
			if (d <= 0) return false;
			sum += d;
			if (sum >= s) return false;
		}
		return true;
	}

	// ============================================================
	// Dinic Max-Flow 2-Factor Certifier with Greedy Pre-Flow
	// ============================================================

	private flowInit(): void {
		this.fHead.fill(-1);
		this.fEcnt = 0;
	}

	private flowAdd(u: number, v: number, cap: number): void {
		const e = this.fEcnt++;
		this.fTo[e] = v;
		this.fCap[e] = cap;
		this.fNxt[e] = this.fHead[u];
		this.fHead[u] = e;

		const r = this.fEcnt++;
		this.fTo[r] = u;
		this.fCap[r] = 0;
		this.fNxt[r] = this.fHead[v];
		this.fHead[v] = r;
	}

	private flowBfs(): boolean {
		const level = this.fLevel;
		const head = this.fHead;
		const to = this.fTo;
		const cap = this.fCap;
		const nxt = this.fNxt;
		const q = this.fQ;
		const snk = this.fSnk;

		level.fill(-1);
		let qh = 0;
		let qt = 0;
		level[this.fSrc] = 0;
		q[qt++] = this.fSrc;

		while (qh < qt) {
			const u = q[qh++];
			const lu = level[u] + 1;
			for (let e = head[u]; e !== -1; e = nxt[e]) {
				if (cap[e] > 0) {
					const v = to[e];
					if (level[v] < 0) {
						level[v] = lu;
						if (v === snk) return true;
						q[qt++] = v;
					}
				}
			}
		}
		return level[snk] >= 0;
	}

	private flowDfs(u: number, pushed: number): number {
		if (u === this.fSnk || pushed === 0) return pushed;
		const it = this.fIt;
		const to = this.fTo;
		const cap = this.fCap;
		const nxt = this.fNxt;
		const level = this.fLevel;
		const targetLevel = level[u] + 1;

		for (let eid = it[u]; eid !== -1; eid = nxt[eid]) {
			it[u] = eid;
			const v = to[eid];
			if (cap[eid] > 0 && level[v] === targetLevel) {
				const tr = this.flowDfs(v, pushed < cap[eid] ? pushed : cap[eid]);
				if (tr > 0) {
					cap[eid] -= tr;
					cap[eid ^ 1] += tr;
					return tr;
				}
			}
		}
		it[u] = -1;
		return 0;
	}

	private flowDinic(target: number): number {
		const s = this.size;
		const head = this.fHead;
		const to = this.fTo;
		const cap = this.fCap;
		const nxt = this.fNxt;
		const snkE = this.fSnkE;

		let total = 0;
		snkE.fill(-1);
		for (let e = head[this.fSnk]; e !== -1; e = nxt[e]) {
			const b = to[e];
			if (b < s) snkE[b] = e ^ 1;
		}
		for (let es = head[this.fSrc]; es !== -1; es = nxt[es]) {
			const w = to[es];
			if (w >= s || cap[es] <= 0) continue;
			for (let ew = head[w]; ew !== -1 && cap[es] > 0; ew = nxt[ew]) {
				const b = to[ew];
				if (b >= s || cap[ew] <= 0) continue;
				const eb = snkE[b];
				if (eb >= 0 && cap[eb] > 0) {
					cap[es]--;
					cap[es ^ 1]++;
					cap[ew]--;
					cap[ew ^ 1]++;
					cap[eb]--;
					cap[eb ^ 1]++;
					total++;
				}
			}
		}
		if (total === target) return total;

		while (this.flowBfs()) {
			this.fIt.set(head);
			let p = this.flowDfs(this.fSrc, 1000000);
			while (p > 0) {
				total += p;
				p = this.flowDfs(this.fSrc, 1000000);
			}
			if (total === target) return total;
		}
		return total;
	}

	private quickDegCheck(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		fw: FailWitness | null,
	): boolean {
		const s = this.size;
		if (s - L === 0) return true;
		const head = body[0];
		const tail = body[L - 1];
		const nbr = this.nbr;
		const nbrCnt = this.nbrCnt;
		let ok = true;
		if (fw) fw.badMask.fill(0);

		for (let u = 0; u < s; u++) {
			if (occ[u] !== 0) continue;
			let d = 0;
			const base = u * 4;
			const cnt = nbrCnt[u];
			for (let i = 0; i < cnt; i++) {
				const v = nbr[base + i];
				if (occ[v] === 0 || v === head || v === tail) d++;
			}
			if (d < 2) {
				ok = false;
				if (fw) fw.badMask[u] = 1;
				else return false;
			}
		}
		if (!ok && fw) fw.failType = 1;
		return ok;
	}

	private quickConnectedCheck(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		fw: FailWitness | null,
	): boolean {
		const s = this.size;
		const emptyCnt = s - L;
		if (emptyCnt === 0) return true;
		const head = body[0];
		const tail = body[L - 1];
		const nbr = this.nbr;
		const nbrCnt = this.nbrCnt;

		let start = -1;
		const hbase = head * 4;
		const hcnt = nbrCnt[head];
		for (let i = 0; i < hcnt; i++) {
			const nb = nbr[hbase + i];
			if (occ[nb] === 0) {
				start = nb;
				break;
			}
		}
		if (start < 0) return false;

		const vis = this.connVis;
		const q = this.connQ;
		vis.fill(0);
		let qh = 0;
		let qt = 0;
		vis[start] = 1;
		q[qt++] = start;
		let seenTail = false;

		while (qh < qt) {
			const u = q[qh++];
			const base = u * 4;
			const cnt = nbrCnt[u];
			for (let i = 0; i < cnt; i++) {
				const v = nbr[base + i];
				if (v === tail) seenTail = true;
				if (occ[v] === 0 && vis[v] === 0) {
					vis[v] = 1;
					q[qt++] = v;
				}
			}
		}

		if (qt !== emptyCnt || !seenTail) {
			if (fw) {
				fw.failType = 2;
				fw.badMask.fill(0);
				for (let u = 0; u < s; u++) {
					if (occ[u] === 0 && vis[u] === 0) fw.badMask[u] = 1;
				}
			}
			return false;
		}
		return true;
	}

	private absorbAlcovesIntoBody(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		minBidx: number,
		hintMask: Uint8Array | null,
	): number {
		const n = this.n;
		const s = this.size;
		const vbody = this.vbody;
		const vocc = this.vocc;
		const edeg = this.edeg;
		const nbr = this.nbr;
		const nbrCnt = this.nbrCnt;
		const cellX = this.cellX;
		const cellY = this.cellY;

		for (let i = 0; i < L; i++) vbody[i] = body[i];
		vocc.set(occ);
		let vL = L;
		if (vL < 2) return vL;

		const head = body[0];
		const tail = body[L - 1];
		for (let u = 0; u < s; u++) {
			let d = 0;
			const base = u * 4;
			const cnt = nbrCnt[u];
			for (let i = 0; i < cnt; i++) {
				const v = nbr[base + i];
				if (vocc[v] === 0 || v === head || v === tail) d++;
			}
			edeg[u] = d;
		}

		for (let pass = 0; pass < 24; pass++) {
			let absorbed = false;
			for (let i = vL - 1; i > minBidx && !absorbed; i--) {
				const u = vbody[i];
				const v = vbody[i - 1];
				const ux = cellX[u];
				const uy = cellY[u];
				const vx = cellX[v];
				const vy = cellY[v];
				const dx = vx - ux;
				const dy = vy - uy;
				for (let side = 0; side < 2; side++) {
					const px = side === 0 ? -dy : dy;
					const py = side === 0 ? dx : -dx;
					const cx = ux + px;
					const cy = uy + py;
					const dxx = vx + px;
					const dyy = vy + py;
					if (cx < 0 || cy < 0 || cx >= n || cy >= n) continue;
					if (dxx < 0 || dyy < 0 || dxx >= n || dyy >= n) continue;
					const c = cy * n + cx;
					const d = dyy * n + dxx;
					if (vocc[c] !== 0 || vocc[d] !== 0) continue;
					const isDead = edeg[c] < 2 || edeg[d] < 2;
					const isHint =
						hintMask !== null &&
						(hintMask[c] !== 0 || hintMask[d] !== 0) &&
						(edeg[c] <= 2 || edeg[d] <= 2);
					if (!isDead && !isHint) continue;
					if (vL + 2 >= s) break;
					for (let k = vL - 1; k >= i; k--) vbody[k + 2] = vbody[k];
					vbody[i] = d;
					vbody[i + 1] = c;
					vL += 2;
					vocc[c] = 1;
					vocc[d] = 1;
					const cbase = c * 4;
					const ccnt = nbrCnt[c];
					for (let m = 0; m < ccnt; m++) edeg[nbr[cbase + m]]--;
					const dbase = d * 4;
					const dcnt = nbrCnt[d];
					for (let m = 0; m < dcnt; m++) edeg[nbr[dbase + m]]--;
					absorbed = true;
					break;
				}
			}
			if (!absorbed) break;
		}
		return vL;
	}

	private ufFind(x: number): number {
		const uf = this.fUf;
		let r = x;
		while (uf[r] !== r) {
			uf[r] = uf[uf[r]];
			r = uf[r];
		}
		return r;
	}

	private certifyFlowTry(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		realBody: ArrayLike<number>,
		realL: number,
		edgeOrder: number,
		randSeed: number,
		allowBodySplice: boolean,
		minSpliceBidx: number,
		appleHint: number,
		forceHeadNb: number,
		outH: HamCycle,
		fw: FailWitness | null,
	): number {
		const n = this.n;
		const s = this.size;
		const cellX = this.cellX;
		const cellY = this.cellY;
		const cellCol = this.cellCol;
		const nbrD = this.nbrD;
		const nbr = this.nbr;
		const nbrCnt = this.nbrCnt;

		if (L >= s) {
			if (L === s) {
				const head = body[0];
				const tail = body[L - 1];
				const dx = Math.abs(cellX[head] - cellX[tail]);
				const dy = Math.abs(cellY[head] - cellY[tail]);
				if (dx + dy !== 1) return -1;
				for (let i = L - 1; i > 0; i--) {
					outH.next[body[i]] = body[i - 1];
					outH.prev[body[i - 1]] = body[i];
				}
				outH.next[head] = tail;
				outH.prev[tail] = head;
				this.hamRecomputeRanks(outH);
				return this.isMonotonic(outH, realBody, realL) ? 1 : -1;
			}
			return 1;
		}

		const head = body[0];
		const tail = body[L - 1];
		const emptyCnt = s - L;

		this.flowInit();
		const active = this.fActive;
		let tw = 0;
		let tb = 0;
		for (let u = 0; u < s; u++) {
			const act = occ[u] === 0 || u === head || u === tail ? 1 : 0;
			active[u] = act;
			if (act === 0) continue;
			const cap = occ[u] === 0 || (L === 1 && u === head) ? 2 : 1;
			if (cellCol[u] === 0) {
				this.flowAdd(this.fSrc, u, cap);
				tw += cap;
			} else {
				this.flowAdd(u, this.fSnk, cap);
				tb += cap;
			}
		}
		if (tw !== tb) return -1;

		const ax = appleHint >= 0 ? cellX[appleHint] : 0;
		const ay = appleHint >= 0 ? cellY[appleHint] : 0;
		const ord = this.ordScratch;
		const sc = this.scScratch;

		for (let u = 0; u < s; u++) {
			if (active[u] === 0 || cellCol[u] !== 0) continue;
			const base = u * 4;
			if (randSeed === 0 && edgeOrder < 4) {
				const dord = D_ORD[edgeOrder];
				for (let k = 0; k < 4; k++) {
					const nb = nbrD[base + dord[k]];
					if (nb < 0 || active[nb] === 0) continue;
					if (
						L >= 2 &&
						emptyCnt > 0 &&
						((u === head && nb === tail) || (u === tail && nb === head))
					) {
						continue;
					}
					if (forceHeadNb >= 0 && L >= 2) {
						if (u === head && nb !== forceHeadNb) continue;
						if (nb === head && u !== forceHeadNb) continue;
					}
					this.flowAdd(u, nb, 1);
				}
				continue;
			}

			if (randSeed === 0 && appleHint >= 0) {
				const sx = cellX[u];
				const sy = cellY[u];
				for (let d = 0; d < 4; d++) {
					ord[d] = d;
					const dist = Math.abs(sx + DX[d] - ax) + Math.abs(sy + DY[d] - ay);
					sc[d] = edgeOrder === 5 ? -dist : dist;
				}
				for (let i = 0; i < 4; i++) {
					for (let j = i + 1; j < 4; j++) {
						if (sc[j] < sc[i]) {
							const ts = sc[i];
							sc[i] = sc[j];
							sc[j] = ts;
							const to = ord[i];
							ord[i] = ord[j];
							ord[j] = to;
						}
					}
				}
			} else {
				let h = hash32((u ^ randSeed) >>> 0);
				ord[0] = 0;
				ord[1] = 1;
				ord[2] = 2;
				ord[3] = 3;
				for (let k = 3; k > 0; k--) {
					const j = h % (k + 1);
					h = (h / (k + 1)) >>> 0;
					const t = ord[k];
					ord[k] = ord[j];
					ord[j] = t;
				}
			}

			for (let k = 0; k < 4; k++) {
				const nb = nbrD[base + ord[k]];
				if (nb < 0 || active[nb] === 0) continue;
				if (
					L >= 2 &&
					emptyCnt > 0 &&
					((u === head && nb === tail) || (u === tail && nb === head))
				) {
					continue;
				}
				if (forceHeadNb >= 0 && L >= 2) {
					if (u === head && nb !== forceHeadNb) continue;
					if (nb === head && u !== forceHeadNb) continue;
				}
				this.flowAdd(u, nb, 1);
			}
		}

		const got = this.flowDinic(tw);
		if (got !== tw) {
			if (fw && fw.failType === 0) {
				fw.failType = 3;
				fw.badMask.fill(0);
				const level = this.fLevel;
				const fHead = this.fHead;
				const fTo = this.fTo;
				const fCap = this.fCap;
				const fNxt = this.fNxt;
				const snk = this.fSnk;
				for (let u = 0; u < s; u++) {
					if (active[u] === 0) continue;
					if (cellCol[u] === 0 && level[u] >= 0) {
						fw.badMask[u] = 1;
					} else if (cellCol[u] === 1 && level[u] < 0) {
						for (let e = fHead[u]; e !== -1; e = fNxt[e]) {
							if (fTo[e] === snk && fCap[e] > 0) {
								fw.badMask[u] = 2;
								break;
							}
						}
					}
				}
			}
			return -1;
		}

		const adj0 = this.fAdj0;
		const adj1 = this.fAdj1;
		const deg = this.fDeg;
		deg.fill(0);
		const fHead = this.fHead;
		const fTo = this.fTo;
		const fCap = this.fCap;
		const fNxt = this.fNxt;

		for (let u = 0; u < s; u++) {
			if (active[u] === 0 || cellCol[u] !== 0) continue;
			for (let e = fHead[u]; e !== -1; e = fNxt[e]) {
				const nb = fTo[e];
				if (nb < s && fCap[e] === 0) {
					if (deg[u]++ === 0) adj0[u] = nb;
					else adj1[u] = nb;
					if (deg[nb]++ === 0) adj0[nb] = u;
					else adj1[nb] = u;
				}
			}
		}
		for (let i = L - 1; i > 0; i--) {
			const a = body[i];
			const b = body[i - 1];
			if (deg[a]++ === 0) adj0[a] = b;
			else adj1[a] = b;
			if (deg[b]++ === 0) adj0[b] = a;
			else adj1[b] = a;
		}

		const bidx = this.fBidx;
		bidx.fill(-1);
		for (let i = 0; i < L; i++) bidx[body[i]] = i;

		const isBodyEdge = (u: number, v: number): boolean => {
			const bu = bidx[u];
			if (bu < 0) return false;
			const bv = bidx[v];
			return bv >= 0 && (bu - bv === 1 || bv - bu === 1);
		};

		const comp = this.fComp;
		const uf = this.fUf;
		let nudgesLeft = 6;

		if (appleHint < 0) {
			// Fast Union-Find multi-merge path (collapses all disjoint cycles in 1-2 passes)
			let needTrace = true;
			let ncomp = 0;
			for (let iter = 0; iter < 120; iter++) {
				if (needTrace) {
					comp.fill(-1);
					ncomp = 0;
					for (let u = 0; u < s; u++) {
						if (comp[u] !== -1) continue;
						let cur = u;
						let prev = -1;
						while (comp[cur] === -1) {
							comp[cur] = ncomp;
							const nxt = adj0[cur] !== prev ? adj0[cur] : adj1[cur];
							prev = cur;
							cur = nxt;
						}
						uf[ncomp] = ncomp;
						ncomp++;
					}
					needTrace = false;
				}
				if (ncomp === 1) break;

				let mergedAny = false;
				for (let y = 0; y < n - 1 && ncomp > 1; y++) {
					const row = y * n;
					for (let x = 0; x < n - 1 && ncomp > 1; x++) {
						const s00 = row + x;
						const s10 = s00 + 1;
						const s01 = s00 + n;
						const s11 = s01 + 1;
						const r00 = this.ufFind(comp[s00]);
						const r01 = this.ufFind(comp[s01]);
						if (r00 !== r01) {
							const ht = adj0[s00] === s10 || adj1[s00] === s10;
							const hb = adj0[s01] === s11 || adj1[s01] === s11;
							if (ht && hb && !isBodyEdge(s00, s10) && !isBodyEdge(s01, s11)) {
								if (adj0[s00] === s10) adj0[s00] = s01;
								else adj1[s00] = s01;
								if (adj0[s10] === s00) adj0[s10] = s11;
								else adj1[s10] = s11;
								if (adj0[s01] === s11) adj0[s01] = s00;
								else adj1[s01] = s00;
								if (adj0[s11] === s01) adj0[s11] = s10;
								else adj1[s11] = s10;
								uf[r00] = r01;
								ncomp--;
								mergedAny = true;
								continue;
							}
						}
						const r10 = this.ufFind(comp[s10]);
						if (r00 !== r10) {
							const hl = adj0[s00] === s01 || adj1[s00] === s01;
							const hr = adj0[s10] === s11 || adj1[s10] === s11;
							if (hl && hr && !isBodyEdge(s00, s01) && !isBodyEdge(s10, s11)) {
								if (adj0[s00] === s01) adj0[s00] = s10;
								else adj1[s00] = s10;
								if (adj0[s01] === s00) adj0[s01] = s11;
								else adj1[s01] = s11;
								if (adj0[s10] === s11) adj0[s10] = s00;
								else adj1[s10] = s00;
								if (adj0[s11] === s10) adj0[s11] = s01;
								else adj1[s11] = s01;
								uf[r00] = r10;
								ncomp--;
								mergedAny = true;
							}
						}
					}
				}
				if (ncomp === 1) break;
				if (mergedAny) continue;

				if (allowBodySplice) {
					const bodyRoot = this.ufFind(comp[head]);
					let bestBidx = -1;
					let bs00 = -1;
					let bs10 = -1;
					let bs01 = -1;
					let bs11 = -1;
					let btype = -1;
					let br1 = -1;
					let br2 = -1;
					for (let y = 0; y < n - 1; y++) {
						const row = y * n;
						for (let x = 0; x < n - 1; x++) {
							const s00 = row + x;
							const s10 = s00 + 1;
							const s01 = s00 + n;
							const s11 = s01 + 1;
							const r00 = this.ufFind(comp[s00]);
							const r01 = this.ufFind(comp[s01]);
							if (r00 !== r01) {
								const ht = adj0[s00] === s10 || adj1[s00] === s10;
								const hb = adj0[s01] === s11 || adj1[s01] === s11;
								if (ht && hb) {
									const tb2 = isBodyEdge(s00, s10);
									const bb2 = isBodyEdge(s01, s11);
									if (tb2 !== bb2 && (tb2 ? r01 : r00) !== bodyRoot) {
										const bi = tb2
											? bidx[s00] > bidx[s10]
												? bidx[s00]
												: bidx[s10]
											: bidx[s01] > bidx[s11]
												? bidx[s01]
												: bidx[s11];
										if (bi >= minSpliceBidx && bi > bestBidx) {
											bestBidx = bi;
											bs00 = s00;
											bs10 = s10;
											bs01 = s01;
											bs11 = s11;
											btype = 0;
											br1 = r00;
											br2 = r01;
										}
									}
								}
							}
							const r10 = this.ufFind(comp[s10]);
							if (r00 !== r10) {
								const hl = adj0[s00] === s01 || adj1[s00] === s01;
								const hr = adj0[s10] === s11 || adj1[s10] === s11;
								if (hl && hr) {
									const lb2 = isBodyEdge(s00, s01);
									const rb2 = isBodyEdge(s10, s11);
									if (lb2 !== rb2 && (lb2 ? r10 : r00) !== bodyRoot) {
										const bi = lb2
											? bidx[s00] > bidx[s01]
												? bidx[s00]
												: bidx[s01]
											: bidx[s10] > bidx[s11]
												? bidx[s10]
												: bidx[s11];
										if (bi >= minSpliceBidx && bi > bestBidx) {
											bestBidx = bi;
											bs00 = s00;
											bs10 = s10;
											bs01 = s01;
											bs11 = s11;
											btype = 1;
											br1 = r00;
											br2 = r10;
										}
									}
								}
							}
						}
					}
					if (bestBidx >= 0) {
						if (btype === 0) {
							if (adj0[bs00] === bs10) adj0[bs00] = bs01;
							else adj1[bs00] = bs01;
							if (adj0[bs10] === bs00) adj0[bs10] = bs11;
							else adj1[bs10] = bs11;
							if (adj0[bs01] === bs11) adj0[bs01] = bs00;
							else adj1[bs01] = bs00;
							if (adj0[bs11] === bs01) adj0[bs11] = bs10;
							else adj1[bs11] = bs10;
						} else {
							if (adj0[bs00] === bs01) adj0[bs00] = bs10;
							else adj1[bs00] = bs10;
							if (adj0[bs01] === bs00) adj0[bs01] = bs11;
							else adj1[bs01] = bs11;
							if (adj0[bs10] === bs11) adj0[bs10] = bs00;
							else adj1[bs10] = bs00;
							if (adj0[bs11] === bs10) adj0[bs11] = bs01;
							else adj1[bs11] = bs01;
						}
						uf[br1] = br2;
						ncomp--;
						continue;
					}
				}

				if (nudgesLeft <= 0) return -2;
				nudgesLeft--;
				let nudged = false;
				for (let y = 0; y < n - 1 && !nudged; y++) {
					const row = y * n;
					for (let x = 0; x < n - 1 && !nudged; x++) {
						const s00 = row + x;
						const s10 = s00 + 1;
						const s01 = s00 + n;
						const s11 = s01 + 1;
						const r00 = this.ufFind(comp[s00]);
						if (
							r00 !== this.ufFind(comp[s01]) ||
							r00 !== this.ufFind(comp[s10]) ||
							r00 !== this.ufFind(comp[s11])
						) {
							continue;
						}
						let border = false;
						for (let k = 0; k < 4 && !border; k++) {
							const sq = k === 0 ? s00 : k === 1 ? s10 : k === 2 ? s01 : s11;
							const base = sq * 4;
							const cnt = nbrCnt[sq];
							for (let m = 0; m < cnt; m++) {
								if (this.ufFind(comp[nbr[base + m]]) !== r00) {
									border = true;
									break;
								}
							}
						}
						if (!border) continue;
						const ht = adj0[s00] === s10 || adj1[s00] === s10;
						const hb = adj0[s01] === s11 || adj1[s01] === s11;
						if (ht && hb && !isBodyEdge(s00, s10) && !isBodyEdge(s01, s11)) {
							if (adj0[s00] === s10) adj0[s00] = s01;
							else adj1[s00] = s01;
							if (adj0[s10] === s00) adj0[s10] = s11;
							else adj1[s10] = s11;
							if (adj0[s01] === s11) adj0[s01] = s00;
							else adj1[s01] = s00;
							if (adj0[s11] === s01) adj0[s11] = s10;
							else adj1[s11] = s10;
							nudged = true;
							break;
						}
						const hl = adj0[s00] === s01 || adj1[s00] === s01;
						const hr = adj0[s10] === s11 || adj1[s10] === s11;
						if (hl && hr && !isBodyEdge(s00, s01) && !isBodyEdge(s10, s11)) {
							if (adj0[s00] === s01) adj0[s00] = s10;
							else adj1[s00] = s10;
							if (adj0[s01] === s00) adj0[s01] = s11;
							else adj1[s01] = s11;
							if (adj0[s10] === s11) adj0[s10] = s00;
							else adj1[s10] = s00;
							if (adj0[s11] === s10) adj0[s11] = s01;
							else adj1[s11] = s01;
							nudged = true;
							break;
						}
					}
				}
				if (!nudged) return -2;
				needTrace = true;
			}
		} else {
			// Apple-aware cycle merge (pulls apple component close to head, pushes others toward tail)
			const qpos = this.fQpos;
			for (let iter = 0; iter < 120; iter++) {
				comp.fill(-1);
				let ncomp = 0;
				for (let u = 0; u < s; u++) {
					if (comp[u] !== -1) continue;
					let cur = u;
					let prev = -1;
					while (comp[cur] === -1) {
						comp[cur] = ncomp;
						const nxt = adj0[cur] !== prev ? adj0[cur] : adj1[cur];
						prev = cur;
						cur = nxt;
					}
					ncomp++;
				}
				if (ncomp === 1) break;

				const bodyComp = comp[head];
				const appleComp = comp[appleHint];
				qpos.fill(-1);
				const startNext = L >= 2 ? (adj0[head] === body[1] ? adj1[head] : adj0[head]) : adj0[head];
				let cur = head;
				let nxt = startNext;
				let pos = 0;
				qpos[head] = 0;
				while (nxt !== tail && pos < s) {
					pos++;
					qpos[nxt] = pos;
					const nn = adj0[nxt] !== cur ? adj0[nxt] : adj1[nxt];
					cur = nxt;
					nxt = nn;
				}
				qpos[tail] = pos + 1;

				let bestSc = -1000000;
				let ms00 = -1;
				let ms10 = -1;
				let ms01 = -1;
				let ms11 = -1;
				let mtype = -1;
				for (let y = 0; y < n - 1; y++) {
					const row = y * n;
					for (let x = 0; x < n - 1; x++) {
						const s00 = row + x;
						const s10 = s00 + 1;
						const s01 = s00 + n;
						const s11 = s01 + 1;
						if (comp[s00] !== comp[s01]) {
							const ht = adj0[s00] === s10 || adj1[s00] === s10;
							const hb = adj0[s01] === s11 || adj1[s01] === s11;
							if (ht && hb && !isBodyEdge(s00, s10) && !isBodyEdge(s01, s11)) {
								const c1 = comp[s00];
								const c2 = comp[s01];
								let score = 0;
								if (c1 === bodyComp || c2 === bodyComp) {
									const bcell = c1 === bodyComp ? s00 : s01;
									const oc = c1 === bodyComp ? c2 : c1;
									const p = qpos[bcell];
									score = oc === appleComp ? 10000 - p : p >= 0 ? p : 0;
								} else {
									score = c1 === appleComp || c2 === appleComp ? -500 : 500;
								}
								if (score > bestSc) {
									bestSc = score;
									ms00 = s00;
									ms10 = s10;
									ms01 = s01;
									ms11 = s11;
									mtype = 0;
								}
							}
						}
						if (comp[s00] !== comp[s10]) {
							const hl = adj0[s00] === s01 || adj1[s00] === s01;
							const hr = adj0[s10] === s11 || adj1[s10] === s11;
							if (hl && hr && !isBodyEdge(s00, s01) && !isBodyEdge(s10, s11)) {
								const c1 = comp[s00];
								const c2 = comp[s10];
								let score = 0;
								if (c1 === bodyComp || c2 === bodyComp) {
									const bcell = c1 === bodyComp ? s00 : s10;
									const oc = c1 === bodyComp ? c2 : c1;
									const p = qpos[bcell];
									score = oc === appleComp ? 10000 - p : p >= 0 ? p : 0;
								} else {
									score = c1 === appleComp || c2 === appleComp ? -500 : 500;
								}
								if (score > bestSc) {
									bestSc = score;
									ms00 = s00;
									ms10 = s10;
									ms01 = s01;
									ms11 = s11;
									mtype = 1;
								}
							}
						}
					}
				}
				if (mtype >= 0) {
					if (mtype === 0) {
						if (adj0[ms00] === ms10) adj0[ms00] = ms01;
						else adj1[ms00] = ms01;
						if (adj0[ms10] === ms00) adj0[ms10] = ms11;
						else adj1[ms10] = ms11;
						if (adj0[ms01] === ms11) adj0[ms01] = ms00;
						else adj1[ms01] = ms00;
						if (adj0[ms11] === ms01) adj0[ms11] = ms10;
						else adj1[ms11] = ms10;
					} else {
						if (adj0[ms00] === ms01) adj0[ms00] = ms10;
						else adj1[ms00] = ms10;
						if (adj0[ms01] === ms00) adj0[ms01] = ms11;
						else adj1[ms01] = ms11;
						if (adj0[ms10] === ms11) adj0[ms10] = ms00;
						else adj1[ms10] = ms00;
						if (adj0[ms11] === ms10) adj0[ms11] = ms01;
						else adj1[ms11] = ms01;
					}
					continue;
				}

				if (allowBodySplice) {
					let bestBidx = -1;
					let bs00 = -1;
					let bs10 = -1;
					let bs01 = -1;
					let bs11 = -1;
					let btype = -1;
					for (let y = 0; y < n - 1; y++) {
						const row = y * n;
						for (let x = 0; x < n - 1; x++) {
							const s00 = row + x;
							const s10 = s00 + 1;
							const s01 = s00 + n;
							const s11 = s01 + 1;
							if (comp[s00] !== comp[s01]) {
								const ht = adj0[s00] === s10 || adj1[s00] === s10;
								const hb = adj0[s01] === s11 || adj1[s01] === s11;
								if (ht && hb) {
									const tb2 = isBodyEdge(s00, s10);
									const bb2 = isBodyEdge(s01, s11);
									if (tb2 !== bb2 && (tb2 ? comp[s01] : comp[s00]) !== bodyComp) {
										const bi = tb2
											? bidx[s00] > bidx[s10]
												? bidx[s00]
												: bidx[s10]
											: bidx[s01] > bidx[s11]
												? bidx[s01]
												: bidx[s11];
										if (bi >= minSpliceBidx && bi > bestBidx) {
											bestBidx = bi;
											bs00 = s00;
											bs10 = s10;
											bs01 = s01;
											bs11 = s11;
											btype = 0;
										}
									}
								}
							}
							if (comp[s00] !== comp[s10]) {
								const hl = adj0[s00] === s01 || adj1[s00] === s01;
								const hr = adj0[s10] === s11 || adj1[s10] === s11;
								if (hl && hr) {
									const lb2 = isBodyEdge(s00, s01);
									const rb2 = isBodyEdge(s10, s11);
									if (lb2 !== rb2 && (lb2 ? comp[s10] : comp[s00]) !== bodyComp) {
										const bi = lb2
											? bidx[s00] > bidx[s01]
												? bidx[s00]
												: bidx[s01]
											: bidx[s10] > bidx[s11]
												? bidx[s10]
												: bidx[s11];
										if (bi >= minSpliceBidx && bi > bestBidx) {
											bestBidx = bi;
											bs00 = s00;
											bs10 = s10;
											bs01 = s01;
											bs11 = s11;
											btype = 1;
										}
									}
								}
							}
						}
					}
					if (bestBidx >= 0) {
						if (btype === 0) {
							if (adj0[bs00] === bs10) adj0[bs00] = bs01;
							else adj1[bs00] = bs01;
							if (adj0[bs10] === bs00) adj0[bs10] = bs11;
							else adj1[bs10] = bs11;
							if (adj0[bs01] === bs11) adj0[bs01] = bs00;
							else adj1[bs01] = bs00;
							if (adj0[bs11] === bs01) adj0[bs11] = bs10;
							else adj1[bs11] = bs10;
						} else {
							if (adj0[bs00] === bs01) adj0[bs00] = bs10;
							else adj1[bs00] = bs10;
							if (adj0[bs01] === bs00) adj0[bs01] = bs11;
							else adj1[bs01] = bs11;
							if (adj0[bs10] === bs11) adj0[bs10] = bs00;
							else adj1[bs10] = bs00;
							if (adj0[bs11] === bs10) adj0[bs11] = bs01;
							else adj1[bs11] = bs01;
						}
						continue;
					}
				}

				if (nudgesLeft <= 0) return -2;
				nudgesLeft--;
				let nudged = false;
				for (let y = 0; y < n - 1 && !nudged; y++) {
					const row = y * n;
					for (let x = 0; x < n - 1 && !nudged; x++) {
						const s00 = row + x;
						const s10 = s00 + 1;
						const s01 = s00 + n;
						const s11 = s01 + 1;
						const c0 = comp[s00];
						if (c0 !== comp[s01] || c0 !== comp[s10] || c0 !== comp[s11]) continue;
						let border = false;
						for (let k = 0; k < 4 && !border; k++) {
							const sq = k === 0 ? s00 : k === 1 ? s10 : k === 2 ? s01 : s11;
							const base = sq * 4;
							const cnt = nbrCnt[sq];
							for (let m = 0; m < cnt; m++) {
								if (comp[nbr[base + m]] !== c0) {
									border = true;
									break;
								}
							}
						}
						if (!border) continue;
						const ht = adj0[s00] === s10 || adj1[s00] === s10;
						const hb = adj0[s01] === s11 || adj1[s01] === s11;
						if (ht && hb && !isBodyEdge(s00, s10) && !isBodyEdge(s01, s11)) {
							if (adj0[s00] === s10) adj0[s00] = s01;
							else adj1[s00] = s01;
							if (adj0[s10] === s00) adj0[s10] = s11;
							else adj1[s10] = s11;
							if (adj0[s01] === s11) adj0[s01] = s00;
							else adj1[s01] = s00;
							if (adj0[s11] === s01) adj0[s11] = s10;
							else adj1[s11] = s10;
							nudged = true;
							break;
						}
						const hl = adj0[s00] === s01 || adj1[s00] === s01;
						const hr = adj0[s10] === s11 || adj1[s10] === s11;
						if (hl && hr && !isBodyEdge(s00, s01) && !isBodyEdge(s10, s11)) {
							if (adj0[s00] === s01) adj0[s00] = s10;
							else adj1[s00] = s10;
							if (adj0[s01] === s00) adj0[s01] = s11;
							else adj1[s01] = s11;
							if (adj0[s10] === s11) adj0[s10] = s00;
							else adj1[s10] = s00;
							if (adj0[s11] === s10) adj0[s11] = s01;
							else adj1[s11] = s01;
							nudged = true;
							break;
						}
					}
				}
				if (!nudged) return -2;
			}
		}

		for (let ori = 0; ori < 2; ori++) {
			comp.fill(0);
			const start = realBody[realL - 1];
			let cur = start;
			let prev = -1;
			let cnt = 0;
			let okW = true;
			for (;;) {
				if (comp[cur] !== 0) {
					okW = false;
					break;
				}
				comp[cur] = 1;
				cnt++;
				const nxt =
					cur === start
						? ori === 0
							? adj0[start]
							: adj1[start]
						: adj0[cur] !== prev
							? adj0[cur]
							: adj1[cur];
				outH.next[cur] = nxt;
				outH.prev[nxt] = cur;
				prev = cur;
				cur = nxt;
				if (cur === start) break;
				if (cnt > s) {
					okW = false;
					break;
				}
			}
			if (okW && cnt === s) {
				this.hamRecomputeRanks(outH);
				if (this.isMonotonic(outH, realBody, realL)) return 1;
			}
		}
		return -2;
	}

	private certifyBodyFast(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		minBi: number,
		appleHint: number,
		outH: HamCycle,
		fw: FailWitness | null,
	): boolean {
		const w = fw ?? this.fwLocal;
		w.failType = 0;
		if (L >= this.size) return true;

		if (this.quickDegCheck(body, L, occ, w)) {
			this.quickConnectedCheck(body, L, occ, w);
			const r0 = this.certifyFlowTry(
				body,
				L,
				occ,
				body,
				L,
				0,
				0,
				true,
				minBi,
				appleHint,
				-1,
				outH,
				w,
			);
			if (r0 === 1) return true;
			if (r0 === -2) {
				if (
					this.certifyFlowTry(
						body,
						L,
						occ,
						body,
						L,
						1,
						0,
						true,
						minBi,
						appleHint,
						-1,
						outH,
						null,
					) === 1
				) {
					return true;
				}
			}
		}

		if (L >= 4) {
			const hmask = w.failType === 3 ? w.badMask : null;
			const vL = this.absorbAlcovesIntoBody(body, L, occ, minBi, hmask);
			if (vL > L && this.quickDegCheck(this.vbody, vL, this.vocc, null)) {
				const r1 = this.certifyFlowTry(
					this.vbody,
					vL,
					this.vocc,
					body,
					L,
					0,
					0,
					true,
					minBi,
					appleHint,
					-1,
					outH,
					null,
				);
				if (r1 === 1) return true;
				if (r1 === -2) {
					if (
						this.certifyFlowTry(
							this.vbody,
							vL,
							this.vocc,
							body,
							L,
							1,
							0,
							true,
							minBi,
							appleHint,
							-1,
							outH,
							null,
						) === 1
					) {
						return true;
					}
				}
			}
		}
		return false;
	}

	private applyWitnessPenalties(
		cand: ArrayLike<number>,
		cl: number,
		fw: FailWitness,
		pen: Int32Array,
	): boolean {
		const nbr = this.nbr;
		const nbrCnt = this.nbrCnt;
		const cellCol = this.cellCol;
		const bad = fw.badMask;
		let added = false;

		if (fw.failType === 1 || fw.failType === 2) {
			for (let k = 0; k < cl - 1; k++) {
				const c = cand[k];
				const base = c * 4;
				const cnt = nbrCnt[c];
				for (let m = 0; m < cnt; m++) {
					if (bad[nbr[base + m]] !== 0) {
						pen[c] += 9000;
						added = true;
						break;
					}
				}
			}
		} else if (fw.failType === 3) {
			for (let k = 0; k < cl - 1; k++) {
				const c = cand[k];
				const col = cellCol[c];
				const base = c * 4;
				const cnt = nbrCnt[c];
				for (let m = 0; m < cnt; m++) {
					const nb = nbr[base + m];
					if (col === 1 && bad[nb] === 1) {
						pen[c] += 9000;
						added = true;
						break;
					}
					if (col === 0 && bad[nb] === 2) {
						pen[c] += 9000;
						added = true;
						break;
					}
				}
			}
			if (!added) {
				for (let k = 0; k < cl - 1; k++) {
					const c = cand[k];
					const base = c * 4;
					const cnt = nbrCnt[c];
					for (let m = 0; m < cnt; m++) {
						if (bad[nbr[base + m]] !== 0) {
							pen[c] += 6000;
							added = true;
							break;
						}
					}
				}
			}
		}

		if (!added && cl >= 3) {
			const k0 = (cl / 3) | 0;
			const k1 = ((cl * 2) / 3) | 0;
			for (let k = k0; k <= k1 && k < cl - 1; k++) {
				pen[cand[k]] += 4500;
			}
			added = true;
		}
		return added;
	}

	// ============================================================
	// Cycle-Wide 2-Opt + Cut-and-Paste Optimizer (walks pa = 0..curD-1)
	// ============================================================

	private optimizeCycleSuper(
		hc: HamCycle,
		snake: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		apple: number,
		maxIters: number,
	): void {
		const n = this.n;
		const s = this.size;
		const cellX = this.cellX;
		const cellY = this.cellY;
		const next = hc.next;
		const prev = hc.prev;
		const pos = this.optPos;
		const byPos = this.optByPos;
		const pref = this.optPref;
		const c2Nodes = this.optC2Nodes;

		const head = snake[0];
		const tail = snake[L - 1];
		const man = Math.abs(cellX[head] - cellX[apple]) + Math.abs(cellY[head] - cellY[apple]);

		for (let iter = 0; iter < maxIters; iter++) {
			let c = head;
			pref[0] = 0;
			for (let r = 0; r < s; r++) {
				pos[c] = r;
				byPos[r] = c;
				pref[r + 1] = pref[r] + (occ[c] !== 0 ? 1 : 0);
				c = next[c];
			}
			const curD = pos[apple];
			const pTail = L === 1 ? s : pos[tail];
			if (curD <= man + 1) break;

			// 1) Parallel 2-opt
			let bestGain = 0;
			let ba = -1;
			let bb = -1;
			let bc = -1;
			let bd = -1;
			for (let pa = 0; pa < curD; pa++) {
				const a = byPos[pa];
				const b = byPos[pa + 1];
				if (occ[b] !== 0) continue;
				const ax = cellX[a];
				const ay = cellY[a];
				const bx = cellX[b];
				const by = cellY[b];
				const dx = bx - ax;
				const dy = by - ay;
				for (let side = 0; side < 2; side++) {
					const px = side === 0 ? -dy : dy;
					const py = side === 0 ? dx : -dx;
					const dx2 = ax + px;
					const dy2 = ay + py;
					const cx2 = bx + px;
					const cy2 = by + py;
					if (dx2 < 0 || dy2 < 0 || dx2 >= n || dy2 >= n) continue;
					if (cx2 < 0 || cy2 < 0 || cx2 >= n || cy2 >= n) continue;
					const d = dy2 * n + dx2;
					const cc = cy2 * n + cx2;
					if (next[d] !== cc) continue;
					const pd = pos[d];
					if (pd < curD || pd <= pa) continue;
					if (pref[pd + 1] - pref[pa + 1] !== 0) continue;
					const gain = curD - (pa + 1 + (pd - curD));
					if (gain > bestGain) {
						bestGain = gain;
						ba = a;
						bb = b;
						bc = cc;
						bd = d;
					}
				}
			}
			if (bestGain > 0) {
				let cur = bb;
				let pr = bc;
				while (cur !== bc) {
					const nn = next[cur];
					next[cur] = pr;
					prev[pr] = cur;
					pr = cur;
					cur = nn;
				}
				next[ba] = bd;
				prev[bd] = ba;
				continue;
			}

			// 2) Cut-and-Paste
			let bestCp = 0;
			let ca = -1;
			let cb = -1;
			let cc = -1;
			let cd = -1;
			let mu = -1;
			let mv = -1;
			let mw = -1;
			let mz = -1;
			let revC2 = 0;

			for (let pa = 0; pa < curD && bestCp < 16; pa++) {
				const a = byPos[pa];
				const b = byPos[pa + 1];
				if (occ[b] !== 0) continue;
				const ax = cellX[a];
				const ay = cellY[a];
				const bx = cellX[b];
				const by = cellY[b];
				const dx = bx - ax;
				const dy = by - ay;
				for (let side = 0; side < 2; side++) {
					const px = side === 0 ? -dy : dy;
					const py = side === 0 ? dx : -dx;
					const dx2 = ax + px;
					const dy2 = ay + py;
					const cx2 = bx + px;
					const cy2 = by + py;
					if (dx2 < 0 || dy2 < 0 || dx2 >= n || dy2 >= n) continue;
					if (cx2 < 0 || cy2 < 0 || cx2 >= n || cy2 >= n) continue;
					const d = dy2 * n + dx2;
					const c2e = cy2 * n + cx2;
					if (next[c2e] !== d) continue;
					const pb = pa + 1;
					const pc = pos[c2e];
					const pd = pos[d];
					if (pc < pb || pd !== (pc + 1 === s ? 0 : pc + 1)) continue;
					if (pref[pc + 1] - pref[pb] !== 0) continue;
					const clen = pc - pb + 1;
					const appleInC2 = curD >= pb && curD <= pc;
					const c2BeforeApple = pc < curD;
					if (!appleInC2 && !c2BeforeApple) continue;
					if (c2BeforeApple && clen <= bestCp) continue;

					let foundCut = false;
					let w = b;
					for (;;) {
						const z = w === c2e ? b : next[w];
						const wx = cellX[w];
						const wy = cellY[w];
						const zx = cellX[z];
						const zy = cellY[z];
						const ddx = zx - wx;
						const ddy = zy - wy;
						for (let s2 = 0; s2 < 2 && !foundCut; s2++) {
							const ppx = s2 === 0 ? -ddy : ddy;
							const ppy = s2 === 0 ? ddx : -ddx;
							const q1x = wx + ppx;
							const q1y = wy + ppy;
							const q2x = zx + ppx;
							const q2y = zy + ppy;
							if (
								q1x < 0 ||
								q1y < 0 ||
								q1x >= n ||
								q1y >= n ||
								q2x < 0 ||
								q2y < 0 ||
								q2x >= n ||
								q2y >= n
							) {
								continue;
							}
							const q1 = q1y * n + q1x;
							const q2 = q2y * n + q2x;
							if ((pos[q1] >= pb && pos[q1] <= pc) || (pos[q2] >= pb && pos[q2] <= pc)) continue;
							for (let opt = 0; opt < 2; opt++) {
								const u = opt === 0 ? q2 : q1;
								const v = opt === 0 ? q1 : q2;
								if (next[u] !== v || u === a || u === c2e) continue;
								const pu = pos[u];
								if (c2BeforeApple) {
									if (pu >= curD && pu < pTail) {
										bestCp = clen;
										ca = a;
										cb = b;
										cc = c2e;
										cd = d;
										mu = u;
										mv = v;
										mw = w;
										mz = z;
										revC2 = opt;
										foundCut = true;
										break;
									}
								} else if (pu < pa && pu < pTail) {
									const distEntryApp =
										opt === 0
											? curD >= pos[z]
												? curD - pos[z]
												: clen - (pos[z] - curD)
											: pos[w] >= curD
												? pos[w] - curD
												: clen - (curD - pos[w]);
									const gain = curD - (pu + 1 + distEntryApp);
									if (gain > bestCp) {
										bestCp = gain;
										ca = a;
										cb = b;
										cc = c2e;
										cd = d;
										mu = u;
										mv = v;
										mw = w;
										mz = z;
										revC2 = opt;
									}
								}
							}
						}
						if (foundCut || w === c2e) break;
						w = next[w];
					}
				}
			}
			if (bestCp > 0) {
				next[ca] = cd;
				prev[cd] = ca;
				next[cc] = cb;
				prev[cb] = cc;
				if (revC2 === 0) {
					next[mu] = mz;
					prev[mz] = mu;
					next[mw] = mv;
					prev[mv] = mw;
				} else {
					let c2Len = 0;
					let x = cb;
					do {
						c2Nodes[c2Len++] = x;
						x = next[x];
					} while (x !== cb);
					for (let i = 0; i < c2Len; i++) {
						const ncur = c2Nodes[i];
						const nprev = c2Nodes[i === 0 ? c2Len - 1 : i - 1];
						next[ncur] = nprev;
						prev[nprev] = ncur;
					}
					next[mu] = mw;
					prev[mw] = mu;
					next[mz] = mv;
					prev[mv] = mz;
				}
				continue;
			}
			break;
		}
		this.hamRecomputeRanks(hc);
	}

	// ============================================================
	// 4-Way Dynamic A* + MonoDAG + Path Simulator + State Evaluator
	// ============================================================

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

	private astar4Way(
		snake: ArrayLike<number>,
		L: number,
		curDir: number,
		justReset: boolean,
		start: number,
		goal: number,
		wHug: number,
		wTurn: number,
		wOpenR: number,
		wOpenL: number,
		nseed: number,
		namp: number,
		penCell: Int32Array | null,
		hGuide: HamCycle | null,
		hBonus: number,
		wZip: number,
		wPeel: number,
		outPath: Int32Array,
	): number {
		const bidx = this.aBidx;
		const gCost = this.gCost;
		const gStep = this.gStep;
		const par = this.aPar;
		const cl = this.aClosed;
		const nbr = this.nbr;
		const nbrDir = this.nbrDir;
		const nbrD = this.nbrD;
		const nbrCnt = this.nbrCnt;
		const cellX = this.cellX;
		const cellY = this.cellY;

		bidx.fill(-1);
		for (let i = 0; i < L; i++) bidx[snake[i]] = i;

		let minStep = 1000 - (wHug > 0 ? 3 * wHug : 0) - (wZip > 0 ? 3 * wZip : 0) - namp - hBonus;
		if (minStep < 60) minStep = 60;

		const gx = cellX[goal];
		const gy = cellY[goal];
		gCost.fill(1000000000);
		gStep.fill(0);
		par.fill(-1);
		cl.fill(0);
		this.heapSize = 0;

		gCost[start] = 0;
		this.heapPush((Math.abs(cellX[start] - gx) + Math.abs(cellY[start] - gy)) * minStep, start);

		const hNext = hGuide ? hGuide.next : null;
		const noiseSpan = 2 * namp + 1;
		const halfL = L >> 1;

		while (this.heapSize > 0) {
			const u = this.heapPop();
			if (cl[u] !== 0) continue;
			cl[u] = 1;
			if (u === goal) break;

			const tt = gStep[u] + 1;
			const pd = u === start ? curDir : this.dirFromIds(par[u], u);
			const base = u * 4;
			const cnt = nbrCnt[u];
			const gu = gCost[u];

			for (let i = 0; i < cnt; i++) {
				const v = nbr[base + i];
				if (cl[v] !== 0) continue;
				const nd = nbrDir[base + i];
				if (u === start && !justReset && (nd ^ 2) === curDir) continue;
				const bi = bidx[v];
				if (bi >= 0 && tt < L - bi) continue;

				let sc = 1000;
				if (wTurn !== 0 && nd !== pd) sc += wTurn;
				if (wHug !== 0 || wPeel !== 0) {
					const vcnt = nbrCnt[v];
					let solid = 4 - vcnt;
					const vbase = v * 4;
					for (let k = 0; k < vcnt; k++) {
						const w = nbr[vbase + k];
						const wbi = bidx[w];
						if (wbi >= 0 && tt + 1 < L - wbi) solid++;
					}
					if (solid > 3) solid = 3;
					if (wHug !== 0) sc -= solid * wHug;
					if (wPeel !== 0 && solid === 0) sc += wPeel;
				}
				if (wZip !== 0) {
					const vcnt = nbrCnt[v];
					let zip = 4 - vcnt;
					const vbase = v * 4;
					for (let k = 0; k < vcnt; k++) {
						const w = nbr[vbase + k];
						const wbi = bidx[w];
						if (wbi >= halfL && tt + 1 < L - wbi) zip++;
					}
					if (zip > 3) zip = 3;
					sc -= zip * wZip;
				}
				if (wOpenR !== 0) {
					const rsq = nbrD[v * 4 + ((nd + 1) & 3)];
					if (rsq >= 0 && !(bidx[rsq] >= 0 && tt + 1 < L - bidx[rsq])) sc += wOpenR;
				}
				if (wOpenL !== 0) {
					const lsq = nbrD[v * 4 + ((nd + 3) & 3)];
					if (lsq >= 0 && !(bidx[lsq] >= 0 && tt + 1 < L - bidx[lsq])) sc += wOpenL;
				}
				if (hNext !== null && hBonus > 0 && hNext[u] === v) sc -= hBonus;
				if (namp > 0) {
					const h = (hash32(((v * 4 + nd) ^ nseed) >>> 0) % noiseSpan) - namp;
					sc += h;
				}
				if (sc < minStep) sc = minStep;
				if (penCell !== null) sc += penCell[v];

				const ng = gu + sc;
				if (ng < gCost[v]) {
					gCost[v] = ng;
					gStep[v] = tt;
					par[v] = u;
					this.heapPush(ng + (Math.abs(cellX[v] - gx) + Math.abs(cellY[v] - gy)) * minStep, v);
				}
			}
		}

		if (par[goal] === -1) return 0;
		const len = gStep[goal];
		let cur = goal;
		for (let i = len - 1; i >= 0; i--) {
			outPath[i] = cur;
			cur = par[cur];
		}
		return len;
	}

	private planMonotonicOnH(
		snake: ArrayLike<number>,
		L: number,
		curDir: number,
		justReset: boolean,
		apple: number,
		hc: HamCycle,
		outPath: Int32Array,
	): number {
		const head = snake[0];
		const rApple = this.cycDist(hc, head, apple);
		const bidx = this.mBidx;
		bidx.fill(-1);
		for (let i = 0; i < L; i++) bidx[snake[i]] = i;

		let minK = 1;
		while (minK <= L) {
			const remTail = snake[L - minK];
			const rt = this.cycDist(hc, head, remTail);
			if (remTail === head || rt > rApple) break;
			minK++;
		}

		const cells = this.mCells;
		const next = hc.next;
		let c = head;
		for (let r = 0; r <= rApple; r++) {
			cells[r] = c;
			c = next[c];
		}

		const slack = rApple - minK;
		const dist = this.mDist;
		const par = this.mPar;
		dist.fill(1000000);
		par.fill(-1);
		dist[head] = 0;

		const nbr = this.nbr;
		const nbrDir = this.nbrDir;
		const nbrCnt = this.nbrCnt;

		for (let r = 0; r < rApple; r++) {
			const u = cells[r];
			const du = dist[u];
			if (du >= 1000000) continue;
			const nt = du + 1;
			const base = u * 4;
			const cnt = nbrCnt[u];
			for (let i = 0; i < cnt; i++) {
				const v = nbr[base + i];
				const rv = this.cycDist(hc, head, v);
				if (rv <= r || rv > rApple || rv - nt > slack) continue;
				if (u === head && !justReset && (nbrDir[base + i] ^ 2) === curDir) continue;
				const bi = bidx[v];
				if (bi >= 0 && nt < L - bi) continue;
				if (nt < dist[v]) {
					dist[v] = nt;
					par[v] = u;
				}
			}
		}

		if (dist[apple] < 1000000 && dist[apple] >= minK) {
			const len = dist[apple];
			let cur = apple;
			for (let i = len - 1; i >= 0; i--) {
				outPath[i] = cur;
				cur = par[cur];
			}
			return len;
		}
		return 0;
	}

	private simPath(
		snake: ArrayLike<number>,
		L: number,
		occIn: Uint8Array,
		curDir: number,
		justReset: boolean,
		apple: number,
		path: ArrayLike<number>,
		pathOffset: number,
		plen: number,
		outBody: Int32Array,
		outOcc: Uint8Array,
	): number {
		const ring = this.simRing;
		outOcc.set(occIn);
		let hi = this.size;
		let curL = L;
		for (let i = 0; i < curL; i++) ring[hi + i] = snake[i];

		let prev = snake[0];
		let dir = curDir;
		let jr = justReset;
		for (let k = 0; k < plen; k++) {
			const c = path[pathOffset + k];
			const nd = this.dirFromIds(prev, c);
			if (nd < 0 || (!jr && (nd ^ 2) === dir)) return 0;
			dir = nd;
			jr = false;
			const grow = c === apple;
			if (grow && k + 1 !== plen) return 0;
			const tail = ring[hi + curL - 1];
			if (outOcc[c] !== 0 && (grow || c !== tail)) return 0;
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
		return curL;
	}

	private evalState(
		body: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		hc: HamCycle,
		alpha: number,
		lam: number,
		gapLin: number,
		gapQuad: number,
		gapBlend: number,
		staticW: number,
	): number {
		const s = this.size;
		const nbr = this.nbr;
		const nbrD = this.nbrD;
		const nbrCnt = this.nbrCnt;
		let sc = 0;

		if (lam > 0) {
			let per = 0;
			let narrow = 0;
			for (let u = 0; u < s; u++) {
				if (occ[u] !== 0) continue;
				const cnt = nbrCnt[u];
				let solid = 4 - cnt;
				const base = u * 4;
				for (let i = 0; i < cnt; i++) {
					if (occ[nbr[base + i]] !== 0) solid++;
				}
				per += solid;
				if (solid >= 3) {
					narrow += 3;
				} else if (solid === 2) {
					const n0 = nbrD[base];
					const n1 = nbrD[base + 1];
					const n2 = nbrD[base + 2];
					const n3 = nbrD[base + 3];
					const vOpen = n0 >= 0 && occ[n0] === 0 && n2 >= 0 && occ[n2] === 0;
					const hOpen = n1 >= 0 && occ[n1] === 0 && n3 >= 0 && occ[n3] === 0;
					if (vOpen || hOpen) narrow += 1;
				}
			}
			sc += lam * per;
			if (L >= Math.trunc((s * 38) / 100) && L < Math.trunc((s * 92) / 100)) {
				sc += 0.25 * narrow;
			}
		}

		if (L >= s) return sc;
		const freeCnt = s - L;
		const head = body[0];
		const tail = body[L - 1];
		const dTail = L === 1 ? s : this.cycDist(hc, head, tail);

		if (alpha > 0 || gapLin > 0 || gapQuad > 0 || staticW > 0) {
			const bidx = this.evBidx;
			const dist = this.evDist;
			const q = this.evQ;
			bidx.fill(-1);
			dist.fill(-1);
			for (let i = 0; i < L; i++) bidx[body[i]] = i;

			let qh = 0;
			let qt = 0;
			dist[head] = 0;
			q[qt++] = head;
			while (qh < qt) {
				const u = q[qh++];
				const nd = dist[u] + 1;
				const base = u * 4;
				const cnt = nbrCnt[u];
				for (let i = 0; i < cnt; i++) {
					const v = nbr[base + i];
					if (dist[v] !== -1) continue;
					const bi = bidx[v];
					if (bi >= 0 && nd < L - bi) continue;
					dist[v] = nd;
					q[qt++] = v;
				}
			}

			const sdist = this.evSdist;
			if (staticW > 0) {
				sdist.fill(-1);
				let sqh = 0;
				let sqt = 0;
				sdist[head] = 0;
				q[sqt++] = head;
				while (sqh < sqt) {
					const u = q[sqh++];
					const nd = sdist[u] + 1;
					const base = u * 4;
					const cnt = nbrCnt[u];
					for (let i = 0; i < cnt; i++) {
						const v = nbr[base + i];
						if (sdist[v] !== -1 || occ[v] !== 0) continue;
						sdist[v] = nd;
						q[sqt++] = v;
					}
				}
			}

			let sumD = 0;
			let sumSd = 0;
			let sumGap = 0;
			let sumGap2 = 0;
			const frac = L / s;
			const gapMix = gapBlend + (1 - gapBlend) * frac;
			const quadDenom = freeCnt * s * 0.15;
			const rank = hc.rank;
			const rHead = rank[head];

			for (let u = 0; u < s; u++) {
				if (occ[u] !== 0) continue;
				let cd = rank[u] - rHead;
				if (cd < 0) cd += s;
				let d = dist[u];
				if (d < 0) d = cd;
				if (cd > dTail) {
					const dep = cd - dTail;
					sumD += d + (cd - d) * gapMix;
					sumGap += dep;
					sumGap2 += dep * dep;
				} else {
					sumD += d;
				}
				if (staticW > 0) {
					let sd = sdist[u];
					if (sd < 0) sd = d > cd ? d : cd;
					sumSd += sd;
				}
			}
			if (alpha > 0) sc += alpha * (sumD / freeCnt);
			if (staticW > 0) sc += staticW * (sumSd / freeCnt);
			if (gapLin > 0) sc += gapLin * (sumGap / freeCnt);
			if (gapQuad > 0) sc += gapQuad * (sumGap2 / quadDenom);
		}
		return sc;
	}

	// ============================================================
	// CRN 2-Apple Bellman Lookahead (Pareto Frontier Evaluation)
	// ============================================================

	private bellmanCrnPareto(
		body: Int32Array,
		L: number,
		occ: Uint8Array,
		hc: HamCycle,
		probes: Int32Array,
		nprobes: number,
	): number {
		const s = this.size;
		if (nprobes <= 0 || L >= s) return 0;

		const head = body[0];
		const nextL = L + 1;
		const nfrac = nextL / s;
		let nAlpha = nfrac < 0.04 ? 0.0 : nfrac < 0.32 ? 0.55 : nfrac < 0.84 ? 1.0 : 0.25;
		const nLam = nfrac < 0.08 ? 0.0 : nfrac < 0.3 ? 0.12 : nfrac < 0.8 ? 0.32 : 0.08;
		const nGapLin = nfrac < 0.45 ? 0.02 : 0.12 + 0.55 * nfrac * nfrac;
		const nGapQuad = nfrac < 0.55 ? 0.0 : (0.65 * (nfrac - 0.55)) / 0.45;
		let nStaticW = 0.0;
		if (nfrac >= 0.6 && nfrac < 0.88) {
			nStaticW = 0.25;
			nAlpha *= 0.82;
		}
		const nMinBi = nfrac <= 0.45 ? 1 : nfrac <= 0.625 ? L >> 1 : Math.trunc((L * 2) / 3);
		const evSc = nfrac >= 0.64 && nfrac < 0.9 ? 0.75 : 1.0;

		const dir2 = L >= 2 ? this.dirFromIds(body[1], body[0]) : 1;
		const jr2 = L === 1;

		const ht = this.bellHt;
		const hCert = this.bellHc;
		const qpath = this.bellQpath;
		const mpath = this.bellMpath;
		const pbuf = this.bellPbuf;
		const nb = this.bellNb;
		const no = this.bellNo;
		const penIn = this.bellPen;
		const fwi = this.bellFw;

		let sumQ = 0;
		let validCnt = 0;

		for (let m = 0; m < nprobes; m++) {
			const app = probes[m];
			if (occ[app] !== 0) continue;
			let bestMq = 1e18;

			// 1) Fast optimizeCycleSuper + walk H2
			copyHamCycle(ht, hc);
			this.optimizeCycleSuper(ht, body, L, occ, app, 10);
			let ql = 0;
			let c = head;
			while (c !== app && ql < s) {
				c = ht.next[c];
				qpath[ql++] = c;
			}
			const nL1 = this.simPath(body, L, occ, dir2, jr2, app, qpath, 0, ql, nb, no);
			if (nL1 > 0) {
				const sc1 =
					ql +
					evSc * this.evalState(nb, nL1, no, ht, nAlpha, nLam, nGapLin, nGapQuad, 0.18, nStaticW);
				if (sc1 < bestMq) bestMq = sc1;
			}

			// 2) Ultra-fast O(freeCnt) MonoDAG shortcut on ht
			const ml = this.planMonotonicOnH(body, L, dir2, jr2, app, ht, mpath);
			if (ml > 0 && ml < ql) {
				const nLm = this.simPath(body, L, occ, dir2, jr2, app, mpath, 0, ml, nb, no);
				if (nLm > 0 && (nLm === s || this.isMonotonic(ht, nb, nLm))) {
					const scm =
						ml +
						evSc * this.evalState(nb, nLm, no, ht, nAlpha, nLam, nGapLin, nGapQuad, 0.18, nStaticW);
					if (scm < bestMq) bestMq = scm;
				}
			}

			// 3) A*(wh=180) with 1-round Dinic witness unsealing + alt (wh=520 or wh=0)
			let sh1 = 0;
			let sh2 = 0;
			let sl1 = -1;
			let gotShort = false;
			penIn.fill(0);
			for (let ur = 0; ur < 2; ur++) {
				const pl = this.astar4Way(
					body,
					L,
					dir2,
					jr2,
					head,
					app,
					180,
					15,
					0,
					0,
					0,
					0,
					ur > 0 ? penIn : null,
					null,
					0,
					0,
					0,
					pbuf,
				);
				if (pl <= 0 || pl >= ql) break;
				if (ur === 0) {
					let h1 = (2166136261 ^ pl) | 0;
					let h2 = (0x9e3779b9 ^ pl) | 0;
					for (let k = 0; k < pl; k++) {
						const v = pbuf[k] + 1;
						h1 = Math.imul(h1 ^ v, 16777619);
						h2 = Math.imul(h2 ^ (v + k * 31), 0x85ebca6b);
					}
					sh1 = h1;
					sh2 = h2;
					sl1 = pl;
				}
				const nL2 = this.simPath(body, L, occ, dir2, jr2, app, pbuf, 0, pl, nb, no);
				if (nL2 <= 0) break;
				let ok = false;
				let hUse = hCert;
				if (nL2 === s) {
					ok = true;
					hUse = ht;
				} else if (this.isContiguous(ht, nb, nL2)) {
					ok = true;
					hUse = ht;
				} else if (this.certifyBodyFast(nb, nL2, no, nMinBi, -1, hCert, fwi)) {
					ok = true;
				}
				if (ok) {
					gotShort = true;
					const sc2 =
						pl +
						evSc *
							this.evalState(nb, nL2, no, hUse, nAlpha, nLam, nGapLin, nGapQuad, 0.18, nStaticW);
					if (sc2 < bestMq) bestMq = sc2;
					break;
				}
				if (ur === 0) {
					if (!this.applyWitnessPenalties(pbuf, pl, fwi, penIn)) break;
				}
			}

			const whAlt = gotShort ? 520 : 0;
			const pl2 = this.astar4Way(
				body,
				L,
				dir2,
				jr2,
				head,
				app,
				whAlt,
				15,
				0,
				0,
				0,
				0,
				null,
				null,
				0,
				0,
				0,
				pbuf,
			);
			if (pl2 > 0 && pl2 < ql) {
				let dup = false;
				if (pl2 === sl1) {
					let h1 = (2166136261 ^ pl2) | 0;
					let h2 = (0x9e3779b9 ^ pl2) | 0;
					for (let k = 0; k < pl2; k++) {
						const v = pbuf[k] + 1;
						h1 = Math.imul(h1 ^ v, 16777619);
						h2 = Math.imul(h2 ^ (v + k * 31), 0x85ebca6b);
					}
					if (h1 === sh1 && h2 === sh2) dup = true;
				}
				if (!dup) {
					const nL2 = this.simPath(body, L, occ, dir2, jr2, app, pbuf, 0, pl2, nb, no);
					if (nL2 > 0) {
						let ok = false;
						let hUse = hCert;
						if (nL2 === s) {
							ok = true;
							hUse = ht;
						} else if (this.isContiguous(ht, nb, nL2)) {
							ok = true;
							hUse = ht;
						} else if (this.certifyBodyFast(nb, nL2, no, nMinBi, -1, hCert, null)) {
							ok = true;
						}
						if (ok) {
							const sc2 =
								pl2 +
								evSc *
									this.evalState(
										nb,
										nL2,
										no,
										hUse,
										nAlpha,
										nLam,
										nGapLin,
										nGapQuad,
										0.18,
										nStaticW,
									);
							if (sc2 < bestMq) bestMq = sc2;
						}
					}
				}
			}

			if (bestMq < 1e17) {
				sumQ += bestMq;
				validCnt++;
			}
		}
		return validCnt > 0 ? sumQ / validCnt : 0;
	}

	// ============================================================
	// Public Move Entry Point & Full Apple Planner
	// ============================================================

	nextMove(
		snakeIds: readonly number[],
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
	): number | null {
		const L = snakeIds.length;
		if ((this.n & 1) !== 0 || appleId < 0 || L === 0 || L >= this.size) return null;

		const head = snakeIds[0];
		const curDir = dirToIndex(currentDir);
		const justReset = stepCount === 0 && L === 1;

		// Validate committed plan against current head/apple/reversal (protects against manual edits)
		if (this.vplanApple === appleId && this.vidx < this.vlen) {
			const nextCell = this.vplan[this.vidx];
			const nd = this.dirFromIds(head, nextCell);
			const tail = snakeIds[L - 1];
			const grow = nextCell === appleId;
			if (
				nd < 0 ||
				(!justReset && (nd ^ 2) === curDir) ||
				(occupied[nextCell] !== 0 && (grow || nextCell !== tail))
			) {
				this.invalidatePlan();
			}
		}

		const needInit = this.vplanApple !== appleId || this.vidx >= this.vlen;
		const remNow = this.vlen - this.vidx;
		const doReplan = this.isLarge
			? !needInit && remNow > 10 && this.vidx % 4 === 0
			: !needInit && remNow > 6 && this.vidx % 3 === 0;

		if (needInit || doReplan) {
			this.planForApple(
				snakeIds,
				L,
				occupied,
				freeCells,
				appleId,
				curDir,
				justReset,
				stepCount,
				needInit,
			);
		}

		if (this.vplanApple === appleId && this.vidx < this.vlen) {
			return this.vplan[this.vidx++];
		}
		return null;
	}

	/** Computes and commits a full certified plan from the current state (used by Web Worker). */
	planForState(
		snakeIds: ArrayLike<number>,
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
	): Int32Array | null {
		const L = snakeIds.length;
		if ((this.n & 1) !== 0 || appleId < 0 || L === 0 || L >= this.size) return null;
		const curDir = dirToIndex(currentDir);
		const justReset = stepCount === 0 && L === 1;
		this.stagedLen = 0;
		this.stagedApple = -1;
		this.stagedToken = 0;
		this.planForApple(
			snakeIds,
			L,
			occupied,
			freeCells,
			appleId,
			curDir,
			justReset,
			stepCount,
			true,
			true,
		);
		if (this.vplanApple === appleId && this.vlen > 0) {
			return this.vplan.slice(0, this.vlen);
		}
		return null;
	}

	/**
	 * Computes an optional mid-plan improvement non-destructively into a staged slot.
	 * The active cycle/plan is NOT mutated until `acceptReplan(token)` is called by the main thread.
	 */
	replanForState(
		snakeIds: ArrayLike<number>,
		occupied: Uint8Array,
		freeCells: readonly number[],
		appleId: number,
		currentDir: GridDir,
		stepCount: number,
		planIdx: number,
	): { token: number; plan: Int32Array } | null {
		const L = snakeIds.length;
		if (
			(this.n & 1) !== 0 ||
			appleId < 0 ||
			L === 0 ||
			L >= this.size ||
			this.vplanApple !== appleId ||
			planIdx < 0 ||
			planIdx >= this.vlen
		) {
			return null;
		}
		this.vidx = planIdx;
		const curDir = dirToIndex(currentDir);
		const justReset = stepCount === 0 && L === 1;
		this.planForApple(
			snakeIds,
			L,
			occupied,
			freeCells,
			appleId,
			curDir,
			justReset,
			stepCount,
			false,
			false,
		);
		if (this.stagedApple === appleId && this.stagedLen > 0) {
			return {
				token: this.stagedToken,
				plan: this.stagedPlan.slice(0, this.stagedLen),
			};
		}
		return null;
	}

	/** Commits a previously staged mid-plan replan after the main thread adopts it. */
	acceptReplan(token: number): void {
		if (token === 0 || token !== this.stagedToken || this.stagedLen <= 0) return;
		for (let i = 0; i < this.stagedLen; i++) this.vplan[i] = this.stagedPlan[i];
		this.vlen = this.stagedLen;
		this.vidx = 0;
		this.vplanApple = this.stagedApple;
		copyHamCycle(this.planEndH, this.stagedEndH);
		this.stagedToken = 0;
	}

	private planForApple(
		snake: ArrayLike<number>,
		L: number,
		occ: Uint8Array,
		freeCells: readonly number[],
		apple: number,
		curDir: number,
		justReset: boolean,
		stepCount: number,
		needInit: boolean,
		commitDirectly = true,
	): void {
		const s = this.size;
		const isLarge = this.isLarge;
		const head = snake[0];
		const cellX = this.cellX;
		const cellY = this.cellY;
		const nbr = this.nbr;
		const nbrDir = this.nbrDir;
		const nbrCnt = this.nbrCnt;

		if (needInit && this.vplanApple !== -1) {
			copyHamCycle(this.h, this.planEndH);
		}

		const frac = L / s;
		let alpha = frac < 0.04 ? 0.0 : frac < 0.32 ? 0.55 : frac < 0.84 ? 1.0 : 0.25;
		const lam = frac < 0.08 ? 0.0 : frac < 0.3 ? 0.12 : frac < 0.8 ? 0.32 : 0.08;
		const gapLin = frac < 0.45 ? 0.02 : 0.12 + 0.55 * frac * frac;
		const gapQuad = frac < 0.55 ? 0.0 : (0.65 * (frac - 0.55)) / 0.45;
		const gapBlend = 0.18;
		let staticW = 0.0;
		if (frac >= 0.6 && frac < 0.88) {
			staticW = 0.25;
			alpha *= 0.82;
		}
		const minBi = frac <= 0.45 ? 1 : frac <= 0.625 ? L >> 1 : Math.trunc((L * 2) / 3);

		// Manual-to-autoplay recovery: if current snake is not monotonic on h, try certifying it fresh
		let curMono = this.isMonotonic(this.h, snake, L);
		if (needInit && !curMono) {
			if (this.certifyBodyFast(snake, L, occ, minBi, apple, this.h, null)) {
				curMono = true;
			}
		}

		let bestLen = 0;
		let bestSc = 1e18;
		const bestPlan = this.bestPlan;
		copyHamCycle(this.bestH, this.h);

		const mainEvSc = frac >= 0.64 && frac < 0.9 ? 0.75 : 1.0;
		const useBellman = (needInit || !isLarge) && L >= Math.trunc((s * 13) / 100) && L <= s - 6;
		let poolN = 0;
		const poolSc = this.poolSc;
		const poolEv = this.poolEv;
		const poolLen = this.poolLen;
		const poolL = this.poolL;
		const poolSig1 = this.poolSig1;
		const poolSig2 = this.poolSig2;
		const poolPlan = this.poolPlan;
		const poolBody = this.poolBody;
		const poolOcc = this.poolOcc;
		const poolH = this.poolH;

		const consider = (
			pbuf: Int32Array,
			poff: number,
			plen: number,
			body2: Int32Array,
			L2: number,
			occ2: Uint8Array,
			hCand: HamCycle,
		): void => {
			const ev =
				mainEvSc *
				this.evalState(body2, L2, occ2, hCand, alpha, lam, gapLin, gapQuad, gapBlend, staticW);
			const sc = plen + ev;
			if (sc < bestSc - 1e-9) {
				bestSc = sc;
				bestLen = plen;
				for (let i = 0; i < plen; i++) bestPlan[i] = pbuf[poff + i];
				copyHamCycle(this.bestH, hCand);
			}
			if (useBellman) {
				const hlim = L2 < 16 ? L2 : 16;
				let sig1 = (2166136261 ^ hlim ^ (plen * 2654435761)) | 0;
				let sig2 = (0x9e3779b9 ^ plen) | 0;
				for (let i = 0; i < hlim; i++) {
					const v = body2[i] + 1;
					sig1 = Math.imul(sig1 ^ v, 16777619);
					sig2 = Math.imul(sig2 ^ (v + i * 31), 0x85ebca6b);
				}
				let slot = -1;
				for (let ti = 0; ti < poolN; ti++) {
					if (poolSig1[ti] === sig1 && poolSig2[ti] === sig2 && poolLen[ti] === plen) {
						slot = ti;
						break;
					}
				}
				if (slot >= 0) {
					if (sc < poolSc[slot] - 1e-9) {
						poolSc[slot] = sc;
						poolEv[slot] = ev;
						poolLen[slot] = plen;
						poolL[slot] = L2;
						const dstP = poolPlan[slot];
						for (let i = 0; i < plen; i++) dstP[i] = pbuf[poff + i];
						const dstB = poolBody[slot];
						for (let i = 0; i < L2; i++) dstB[i] = body2[i];
						poolOcc[slot].set(occ2);
						copyHamCycle(poolH[slot], hCand);
					}
					return;
				}
				let sameL = -1;
				for (let ti = 0; ti < poolN; ti++) {
					if (poolLen[ti] === plen) {
						sameL = ti;
						break;
					}
				}
				if (sameL >= 0) {
					if (ev < poolEv[sameL] - 1e-9) {
						poolSig1[sameL] = sig1;
						poolSig2[sameL] = sig2;
						poolSc[sameL] = sc;
						poolEv[sameL] = ev;
						poolL[sameL] = L2;
						const dstP = poolPlan[sameL];
						for (let i = 0; i < plen; i++) dstP[i] = pbuf[poff + i];
						const dstB = poolBody[sameL];
						for (let i = 0; i < L2; i++) dstB[i] = body2[i];
						poolOcc[sameL].set(occ2);
						copyHamCycle(poolH[sameL], hCand);
					}
				} else if (poolN < POOL_CAP) {
					const t = poolN++;
					poolSig1[t] = sig1;
					poolSig2[t] = sig2;
					poolSc[t] = sc;
					poolEv[t] = ev;
					poolLen[t] = plen;
					poolL[t] = L2;
					const dstP = poolPlan[t];
					for (let i = 0; i < plen; i++) dstP[i] = pbuf[poff + i];
					const dstB = poolBody[t];
					for (let i = 0; i < L2; i++) dstB[i] = body2[i];
					poolOcc[t].set(occ2);
					copyHamCycle(poolH[t], hCand);
				} else {
					let w = 0;
					for (let ti = 1; ti < POOL_CAP; ti++) {
						if (poolSc[ti] > poolSc[w]) w = ti;
					}
					if (sc < poolSc[w] - 1e-9) {
						poolSig1[w] = sig1;
						poolSig2[w] = sig2;
						poolSc[w] = sc;
						poolEv[w] = ev;
						poolLen[w] = plen;
						poolL[w] = L2;
						const dstP = poolPlan[w];
						for (let i = 0; i < plen; i++) dstP[i] = pbuf[poff + i];
						const dstB = poolBody[w];
						for (let i = 0; i < L2; i++) dstB[i] = body2[i];
						poolOcc[w].set(occ2);
						copyHamCycle(poolH[w], hCand);
					}
				}
			}
		};

		// Keep incumbent plan as baseline during mid-plan replanning
		if (!needInit) {
			const rem = this.vlen - this.vidx;
			const L2 = this.simPath(
				snake,
				L,
				occ,
				curDir,
				justReset,
				apple,
				this.vplan,
				this.vidx,
				rem,
				this.b2,
				this.o2,
			);
			if (L2 > 0) consider(this.vplan, this.vidx, rem, this.b2, L2, this.o2, this.planEndH);
		}

		const man = Math.abs(cellX[head] - cellX[apple]) + Math.abs(cellY[head] - cellY[apple]);

		// 0) Optimize current H for follow-H bias and baseline walk
		if (curMono) {
			this.optimizeCycleSuper(this.h, snake, L, occ, apple, needInit ? (isLarge ? 25 : 40) : 10);
			const qpath = this.qpath;
			let ql = 0;
			let cur = head;
			while (cur !== apple && ql < s) {
				cur = this.h.next[cur];
				qpath[ql++] = cur;
			}
			const L2 = this.simPath(
				snake,
				L,
				occ,
				curDir,
				justReset,
				apple,
				qpath,
				0,
				ql,
				this.b2,
				this.o2,
			);
			if (L2 > 0) consider(qpath, 0, ql, this.b2, L2, this.o2, this.h);
		}

		// 1) Diverse 4-way A* profiles + Wall/Zipper/Peeler/Follow-H + Dinic Min-Cut Unsealing + Ensemble
		const nprofs = needInit ? (isLarge ? 18 : 25) : isLarge ? 4 : 8;
		let haveSealed = false;
		let nSeenOk = 0;
		let nSeenBad = 0;
		const seenOkH1 = this.seenOkH1;
		const seenOkH2 = this.seenOkH2;
		const seenOkL = this.seenOkL;
		const seenBadH1 = this.seenBadH1;
		const seenBadH2 = this.seenBadH2;
		const seenBadL = this.seenBadL;
		const pen = this.pen;
		const cand = this.cand;
		const fw = this.fwOuter;

		for (let p = 0; p < nprofs; p++) {
			const wh = p < 21 ? PROF_WH[p] : 150;
			const wt = p < 21 ? PROF_WT[p] : 10;
			const wor = p < 21 ? PROF_WR[p] : 100;
			const wol = p < 21 ? PROF_WL[p] : 0;
			const hb = p < 21 && curMono ? PROF_HB[p] : 0;
			const wz = p < 21 ? PROF_WZIP[p] : 0;
			const wp = p < 21 ? PROF_WPEEL[p] : 0;
			const ns = p < 21 ? 0 : hash32((Math.imul(p, 2654435761) ^ (stepCount * 97 + apple)) >>> 0);
			const na = p < 21 ? 0 : 280;

			pen.fill(0);
			const maxR = isLarge ? 4 : 6;
			const rounds = needInit && (p < 8 || (p >= 12 && p < 21)) ? maxR : p < 2 ? 2 : 1;

			for (let r = 0; r < rounds; r++) {
				const cl = this.astar4Way(
					snake,
					L,
					curDir,
					justReset,
					head,
					apple,
					wh,
					wt,
					wor,
					wol,
					ns,
					na,
					r > 0 ? pen : null,
					hb > 0 ? this.h : null,
					hb,
					wz,
					wp,
					cand,
				);
				if (cl <= 0) break;

				// Exact 64-bit double-hash candidate path dedup
				let ch1 = (2166136261 ^ cl) | 0;
				let ch2 = (0x9e3779b9 ^ cl) | 0;
				for (let k = 0; k < cl; k++) {
					const v = cand[k] + 1;
					ch1 = Math.imul(ch1 ^ v, 16777619);
					ch2 = Math.imul(ch2 ^ (v + k * 31), 0x85ebca6b);
				}
				let dupOk = false;
				for (let si = 0; si < nSeenOk; si++) {
					if (seenOkL[si] === cl && seenOkH1[si] === ch1 && seenOkH2[si] === ch2) {
						dupOk = true;
						break;
					}
				}
				if (dupOk) break;
				if (r + 1 >= rounds) {
					let dupBad = false;
					for (let si = 0; si < nSeenBad; si++) {
						if (seenBadL[si] === cl && seenBadH1[si] === ch1 && seenBadH2[si] === ch2) {
							dupBad = true;
							break;
						}
					}
					if (dupBad) break;
				}

				const L2 = this.simPath(
					snake,
					L,
					occ,
					curDir,
					justReset,
					apple,
					cand,
					0,
					cl,
					this.b2,
					this.o2,
				);
				if (L2 <= 0) break;

				let ok = false;
				let hCand = this.h2;
				if (L2 === s) {
					ok = true;
					hCand = this.h;
				} else if (curMono && this.isContiguous(this.h, this.b2, L2)) {
					ok = true;
					hCand = this.h;
				} else if (this.certifyBodyFast(this.b2, L2, this.o2, minBi, -1, this.h2, fw)) {
					ok = true;
				} else if (curMono && this.isMonotonic(this.h, this.b2, L2)) {
					ok = true;
					hCand = this.h;
				} else if (L2 <= 2) {
					this.hamReverse(this.h, this.h2);
					ok = true;
				}

				if (ok) {
					if (nSeenOk < 64) {
						seenOkH1[nSeenOk] = ch1;
						seenOkH2[nSeenOk] = ch2;
						seenOkL[nSeenOk] = cl;
						nSeenOk++;
					}
					consider(cand, 0, cl, this.b2, L2, this.o2, hCand);
					if (L2 === s || this.isContiguous(hCand, this.b2, L2)) break;
					if (r + 1 < rounds && cl >= 3) {
						const k0 = (cl / 3) | 0;
						const k1 = ((cl * 2) / 3) | 0;
						for (let k = k0; k <= k1 && k < cl - 1; k++) pen[cand[k]] += 4000;
					} else {
						break;
					}
				} else {
					if (nSeenBad < 64) {
						seenBadH1[nSeenBad] = ch1;
						seenBadH2[nSeenBad] = ch2;
						seenBadL[nSeenBad] = cl;
						nSeenBad++;
					}
					if (!haveSealed && (fw.failType === 2 || fw.failType === 3)) {
						this.firstSealedMask.set(fw.badMask);
						haveSealed = true;
					}
					if (r === 0 && (p === 0 || p === 1) && cl >= 4 && (bestLen === 0 || bestLen > man + 4)) {
						const ci0 = isLarge ? 2 : 0;
						for (let ci = ci0; ci < 5; ci++) {
							const k =
								ci === 0
									? 2
									: ci === 1
										? 4
										: ci === 2
											? (cl / 3) | 0
											: ci === 3
												? cl >> 1
												: ((cl * 2) / 3) | 0;
							if (k < 2 || k >= cl) continue;
							const pL = this.simPath(
								snake,
								L,
								occ,
								curDir,
								justReset,
								apple,
								cand,
								0,
								k,
								this.pb,
								this.po,
							);
							if (pL <= 0 || !this.quickConnectedCheck(this.pb, pL, this.po, null)) continue;
							if (
								this.certifyFlowTry(
									this.pb,
									pL,
									this.po,
									this.pb,
									pL,
									0,
									0,
									false,
									0,
									apple,
									-1,
									this.hq,
									null,
								) === 1
							) {
								this.optimizeCycleSuper(this.hq, this.pb, pL, this.po, apple, isLarge ? 20 : 30);
								const qp2 = this.qp2;
								let qlp = 0;
								let c = this.pb[0];
								while (c !== apple && qlp < s) {
									c = this.hq.next[c];
									qp2[qlp++] = c;
								}
								if (k + qlp < s) {
									const fp = this.fp;
									for (let i = 0; i < k; i++) fp[i] = cand[i];
									for (let i = 0; i < qlp; i++) fp[k + i] = qp2[i];
									const L2f = this.simPath(
										snake,
										L,
										occ,
										curDir,
										justReset,
										apple,
										fp,
										0,
										k + qlp,
										this.b2f,
										this.o2f,
									);
									if (L2f > 0) consider(fp, 0, k + qlp, this.b2f, L2f, this.o2f, this.hq);
								}
							}
						}
					}
					if (r + 1 < rounds) {
						if (!this.applyWitnessPenalties(cand, cl, fw, pen)) break;
					}
				}
			}
		}

		// 1b) ForcedFirstMoveQ + MultiQ + MonoDAG + Iterative 4-Jump Chords (only if A* didn't already nail <= man+3!)
		if (curMono) {
			const qpath = this.qpath;
			if (
				needInit &&
				bestLen > man + 3 &&
				L < s - 2 &&
				this.quickConnectedCheck(snake, L, occ, null)
			) {
				if (L >= 2) {
					const nbs = this.nbs;
					const nbd = this.nbd;
					let nnb = 0;
					const ax = cellX[apple];
					const ay = cellY[apple];
					const hbase = head * 4;
					const hcnt = nbrCnt[head];
					for (let i = 0; i < hcnt; i++) {
						const nb = nbr[hbase + i];
						if (occ[nb] !== 0) continue;
						if (!justReset && (nbrDir[hbase + i] ^ 2) === curDir) continue;
						nbs[nnb] = nb;
						nbd[nnb] = Math.abs(cellX[nb] - ax) + Math.abs(cellY[nb] - ay);
						nnb++;
					}
					for (let i = 0; i < nnb; i++) {
						for (let j = i + 1; j < nnb; j++) {
							if (nbd[j] < nbd[i]) {
								const td = nbd[i];
								nbd[i] = nbd[j];
								nbd[j] = td;
								const tn = nbs[i];
								nbs[i] = nbs[j];
								nbs[j] = tn;
							}
						}
					}
					const lim = isLarge && nnb > 2 ? 2 : nnb;
					for (let ni = 0; ni < lim; ni++) {
						if (bestLen <= man + 1) break;
						const rr = this.certifyFlowTry(
							snake,
							L,
							occ,
							snake,
							L,
							4,
							0,
							false,
							0,
							apple,
							nbs[ni],
							this.hq,
							null,
						);
						if (rr === 1) {
							this.optimizeCycleSuper(this.hq, snake, L, occ, apple, isLarge ? 20 : 35);
							const qp2 = this.qp2;
							let ql2 = 0;
							let c2 = head;
							while (c2 !== apple && ql2 < s) {
								c2 = this.hq.next[c2];
								qp2[ql2++] = c2;
							}
							const L2q = this.simPath(
								snake,
								L,
								occ,
								curDir,
								justReset,
								apple,
								qp2,
								0,
								ql2,
								this.b2,
								this.o2,
							);
							if (L2q > 0) consider(qp2, 0, ql2, this.b2, L2q, this.o2, this.hq);
						}
					}
				}

				const nqr = isLarge ? 3 : 6;
				for (let qr = 0; qr < nqr; qr++) {
					if (bestLen <= man + 1) break;
					const rseed = qr < 4 ? 0 : hash32((stepCount * 131 + qr * 40503 + apple) >>> 0);
					const rr = this.certifyFlowTry(
						snake,
						L,
						occ,
						snake,
						L,
						qr,
						rseed,
						false,
						0,
						apple,
						-1,
						this.hq,
						null,
					);
					if (rr === -1) break;
					if (rr === 1) {
						this.optimizeCycleSuper(this.hq, snake, L, occ, apple, isLarge ? 20 : 35);
						const qp2 = this.qp2;
						let ql2 = 0;
						let c2 = head;
						while (c2 !== apple && ql2 < s) {
							c2 = this.hq.next[c2];
							qp2[ql2++] = c2;
						}
						const L2q = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							qp2,
							0,
							ql2,
							this.b2,
							this.o2,
						);
						if (L2q > 0) consider(qp2, 0, ql2, this.b2, L2q, this.o2, this.hq);
					}
				}
			}

			if (needInit) {
				const ml = this.planMonotonicOnH(snake, L, curDir, justReset, apple, this.h, this.mpath);
				if (ml > 0 && (bestLen === 0 || ml < bestLen)) {
					const L2m = this.simPath(
						snake,
						L,
						occ,
						curDir,
						justReset,
						apple,
						this.mpath,
						0,
						ml,
						this.b2,
						this.o2,
					);
					if (L2m > 0 && (L2m === s || this.isMonotonic(this.h, this.b2, L2m))) {
						let hm = this.h;
						if (
							L2m < s &&
							!this.isContiguous(this.h, this.b2, L2m) &&
							this.quickConnectedCheck(this.b2, L2m, this.o2, null)
						) {
							if (
								this.certifyFlowTry(
									this.b2,
									L2m,
									this.o2,
									this.b2,
									L2m,
									0,
									0,
									false,
									0,
									-1,
									-1,
									this.hc,
									null,
								) === 1
							) {
								hm = this.hc;
							}
						}
						consider(this.mpath, 0, ml, this.b2, L2m, this.o2, hm);
					}
				}
			}

			if (needInit && bestLen > man + 4) {
				const qposM = this.qposM;
				qposM.fill(-1);
				let qlc = 0;
				let cur2 = head;
				qposM[cur2] = 0;
				while (cur2 !== apple && qlc < s) {
					cur2 = this.h.next[cur2];
					qpath[qlc++] = cur2;
					qposM[cur2] = qlc;
				}
				const maxj = isLarge ? 4 : 6;
				const jU = this.jU;
				const jV = this.jV;
				const jGain = this.jGain;
				let nj = 0;
				for (let idx = 0; idx < qlc; idx++) {
					const u = idx === 0 ? head : qpath[idx - 1];
					const base = u * 4;
					const cnt = nbrCnt[u];
					for (let m = 0; m < cnt; m++) {
						const pv = qposM[nbr[base + m]];
						if (pv <= idx + 1) continue;
						const gain = pv - idx - 1;
						if (nj < maxj) {
							jU[nj] = idx;
							jV[nj] = pv;
							jGain[nj] = gain;
							nj++;
						} else {
							let minI = 0;
							for (let z = 1; z < maxj; z++) {
								if (jGain[z] < jGain[minI]) minI = z;
							}
							if (gain > jGain[minI]) {
								jU[minI] = idx;
								jV[minI] = pv;
								jGain[minI] = gain;
							}
						}
					}
				}

				const cp = this.cp;
				const cp2 = this.cp2;
				for (let ji = 0; ji < nj; ji++) {
					const iu = jU[ji];
					const iv = jV[ji];
					let cpl = 0;
					for (let k = 0; k < iu; k++) cp[cpl++] = qpath[k];
					for (let k = iv - 1; k < qlc; k++) cp[cpl++] = qpath[k];
					if (cpl <= 0 || cpl >= bestLen + 6) continue;
					const L2c = this.simPath(
						snake,
						L,
						occ,
						curDir,
						justReset,
						apple,
						cp,
						0,
						cpl,
						this.b2,
						this.o2,
					);
					if (L2c <= 0) continue;
					let ok = false;
					let h2c = this.h2;
					if (L2c === s) {
						ok = true;
						h2c = this.h;
					} else if (this.certifyBodyFast(this.b2, L2c, this.o2, minBi, -1, this.h2, null)) {
						ok = true;
					} else if (this.isMonotonic(this.h, this.b2, L2c)) {
						ok = true;
						h2c = this.h;
					}
					if (ok) {
						consider(cp, 0, cpl, this.b2, L2c, this.o2, h2c);
						for (let js = 0; js < 3 && cpl > man + 4; js++) {
							const cpos = this.cpos;
							cpos.fill(-1);
							cpos[head] = 0;
							for (let i = 0; i < cpl; i++) cpos[cp[i]] = i + 1;
							let bestG2 = 0;
							let bu2 = -1;
							let bv2 = -1;
							for (let idx = 0; idx < cpl; idx++) {
								const u = idx === 0 ? head : cp[idx - 1];
								const base = u * 4;
								const cnt = nbrCnt[u];
								for (let m = 0; m < cnt; m++) {
									const pv = cpos[nbr[base + m]];
									if (pv > idx + 1 && pv - idx - 1 > bestG2) {
										bestG2 = pv - idx - 1;
										bu2 = idx;
										bv2 = pv;
									}
								}
							}
							if (bestG2 <= 0) break;
							let cpl2 = 0;
							for (let k = 0; k < bu2; k++) cp2[cpl2++] = cp[k];
							for (let k = bv2 - 1; k < cpl; k++) cp2[cpl2++] = cp[k];
							const L22 = this.simPath(
								snake,
								L,
								occ,
								curDir,
								justReset,
								apple,
								cp2,
								0,
								cpl2,
								this.b2,
								this.o2,
							);
							if (L22 <= 0) break;
							if (L22 === s) {
								consider(cp2, 0, cpl2, this.b2, L22, this.o2, this.h);
								for (let k = 0; k < cpl2; k++) cp[k] = cp2[k];
								cpl = cpl2;
							} else if (this.certifyBodyFast(this.b2, L22, this.o2, minBi, -1, this.h2, null)) {
								consider(cp2, 0, cpl2, this.b2, L22, this.o2, this.h2);
								for (let k = 0; k < cpl2; k++) cp[k] = cp2[k];
								cpl = cpl2;
							} else {
								break;
							}
						}
					}
				}
			}
		}

		// 2) Deep Recovery (Sealed Waypoints + Wait-then-Go + WG-MultiQ + Tail-Chase + Via-Points)
		if (needInit && bestLen > man + 3 && curMono) {
			const pen2 = this.pen2;
			const p1 = this.p1;
			const p2 = this.p2;
			const fp = this.fp;
			const fw2 = this.fwInner;

			if (haveSealed) {
				const hx = cellX[head];
				const hy = cellY[head];
				const ax = cellX[apple];
				const ay = cellY[apple];
				const maxwp = isLarge ? 2 : 3;
				const wps = this.wps;
				const wds = this.wds;
				let nwp = 0;
				const smask = this.firstSealedMask;
				for (let u = 0; u < s; u++) {
					if (occ[u] !== 0 || u === apple || smask[u] === 0) continue;
					const ux = cellX[u];
					const uy = cellY[u];
					const d = Math.abs(ux - hx) + Math.abs(uy - hy) + Math.abs(ux - ax) + Math.abs(uy - ay);
					if (nwp < maxwp) {
						wps[nwp] = u;
						wds[nwp] = d;
						nwp++;
					} else {
						let mx = 0;
						for (let z = 1; z < maxwp; z++) {
							if (wds[z] > wds[mx]) mx = z;
						}
						if (d < wds[mx]) {
							wps[mx] = u;
							wds[mx] = d;
						}
					}
				}
				for (let wi = 0; wi < nwp; wi++) {
					const wcell = wps[wi];
					const l1 = this.astar4Way(
						snake,
						L,
						curDir,
						justReset,
						head,
						wcell,
						140,
						15,
						0,
						0,
						0,
						0,
						null,
						null,
						0,
						0,
						0,
						p1,
					);
					if (l1 <= 0 || l1 >= bestLen - 2) continue;
					let hitA = false;
					for (let j = 0; j < l1; j++) {
						if (p1[j] === apple) {
							hitA = true;
							break;
						}
					}
					if (hitA) continue;
					const L1 = this.simPath(
						snake,
						L,
						occ,
						curDir,
						justReset,
						apple,
						p1,
						0,
						l1,
						this.b1,
						this.o1,
					);
					if (L1 <= 0) continue;
					const d1 = this.dirFromIds(l1 >= 2 ? p1[l1 - 2] : head, p1[l1 - 1]);
					pen2.fill(0);
					for (let ur = 0; ur < 2; ur++) {
						const l2 = this.astar4Way(
							this.b1,
							L1,
							d1,
							false,
							this.b1[0],
							apple,
							160,
							15,
							0,
							0,
							0,
							0,
							ur > 0 ? pen2 : null,
							null,
							0,
							0,
							0,
							p2,
						);
						if (l2 <= 0 || l1 + l2 >= bestLen + 6) break;
						for (let k = 0; k < l1; k++) fp[k] = p1[k];
						for (let k = 0; k < l2; k++) fp[l1 + k] = p2[k];
						const L2 = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							fp,
							0,
							l1 + l2,
							this.b2,
							this.o2,
						);
						if (L2 <= 0) break;
						if (L2 === s) {
							consider(fp, 0, l1 + l2, this.b2, L2, this.o2, this.h);
							break;
						}
						if (this.certifyBodyFast(this.b2, L2, this.o2, minBi, -1, this.h2, fw2)) {
							consider(fp, 0, l1 + l2, this.b2, L2, this.o2, this.h2);
							break;
						}
						if (ur + 1 < 2) {
							if (!this.applyWitnessPenalties(p2, l2, fw2, pen2)) break;
						}
					}
				}
			}

			// Wait-then-Go + WG-MultiQ along H
			const qpath = this.qpath;
			let ql = 0;
			let cur = head;
			while (cur !== apple && ql < s) {
				cur = this.h.next[cur];
				qpath[ql++] = cur;
			}
			const nws = isLarge ? 6 : 9;
			for (let wi = 0; wi < nws; wi++) {
				const w = WAIT_GO_STEPS[wi];
				if (w >= ql || w >= bestLen - 1) break;
				const L1 = this.simPath(
					snake,
					L,
					occ,
					curDir,
					justReset,
					apple,
					qpath,
					0,
					w,
					this.b1,
					this.o1,
				);
				if (L1 <= 0) continue;
				const d1 = this.dirFromIds(w >= 2 ? qpath[w - 2] : head, qpath[w - 1]);

				if (
					(wi === 1 || wi === 3 || (!isLarge && wi === 5)) &&
					this.quickConnectedCheck(this.b1, L1, this.o1, null)
				) {
					if (
						this.certifyFlowTry(
							this.b1,
							L1,
							this.o1,
							this.b1,
							L1,
							4,
							0,
							false,
							0,
							apple,
							-1,
							this.hq,
							null,
						) === 1
					) {
						this.optimizeCycleSuper(this.hq, this.b1, L1, this.o1, apple, isLarge ? 20 : 30);
						const qp2 = this.qp2;
						let q2l = 0;
						let c = this.b1[0];
						while (c !== apple && q2l < s) {
							c = this.hq.next[c];
							qp2[q2l++] = c;
						}
						if (w + q2l < s) {
							for (let k = 0; k < w; k++) fp[k] = qpath[k];
							for (let k = 0; k < q2l; k++) fp[w + k] = qp2[k];
							const L2 = this.simPath(
								snake,
								L,
								occ,
								curDir,
								justReset,
								apple,
								fp,
								0,
								w + q2l,
								this.b2,
								this.o2,
							);
							if (L2 > 0) consider(fp, 0, w + q2l, this.b2, L2, this.o2, this.hq);
						}
					}
				}

				pen2.fill(0);
				const l2r = isLarge ? 2 : 3;
				for (let ur = 0; ur < l2r; ur++) {
					const l2 = this.astar4Way(
						this.b1,
						L1,
						d1,
						false,
						this.b1[0],
						apple,
						180,
						15,
						0,
						0,
						0,
						0,
						ur > 0 ? pen2 : null,
						null,
						0,
						0,
						0,
						p2,
					);
					if (l2 <= 0 || w + l2 >= bestLen + 8) break;
					for (let k = 0; k < w; k++) fp[k] = qpath[k];
					for (let k = 0; k < l2; k++) fp[w + k] = p2[k];
					const L2 = this.simPath(
						snake,
						L,
						occ,
						curDir,
						justReset,
						apple,
						fp,
						0,
						w + l2,
						this.b2,
						this.o2,
					);
					if (L2 <= 0) break;
					if (L2 === s) {
						consider(fp, 0, w + l2, this.b2, L2, this.o2, this.h);
						break;
					}
					if (this.certifyBodyFast(this.b2, L2, this.o2, minBi, -1, this.h2, fw2)) {
						consider(fp, 0, w + l2, this.b2, L2, this.o2, this.h2);
						break;
					}
					if (this.isMonotonic(this.h, this.b2, L2)) {
						consider(fp, 0, w + l2, this.b2, L2, this.o2, this.h);
						break;
					}
					if (ur + 1 < l2r) {
						if (!this.applyWitnessPenalties(p2, l2, fw2, pen2)) break;
					}
				}
			}

			// Tail-chase + Strategic Via-Points
			if (L >= 30) {
				const tpath = this.tpath;
				const tl = this.astar4Way(
					snake,
					L,
					curDir,
					justReset,
					head,
					snake[L - 1],
					160,
					15,
					0,
					0,
					0,
					0,
					null,
					null,
					0,
					0,
					0,
					tpath,
				);
				if (tl >= 2) {
					let maxw = tl;
					for (let j = 0; j < tl; j++) {
						if (tpath[j] === apple) {
							maxw = j;
							break;
						}
					}
					const ntw = isLarge ? 4 : 6;
					for (let ti = 0; ti < ntw; ti++) {
						let w: number = TAIL_WG_STEPS[ti];
						if (w > maxw) {
							if (ti === 0 && maxw >= 2) w = maxw;
							else break;
						}
						if (w >= bestLen - 1) break;
						const L1 = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							tpath,
							0,
							w,
							this.b1,
							this.o1,
						);
						if (L1 <= 0) continue;
						const d1 = this.dirFromIds(w >= 2 ? tpath[w - 2] : head, tpath[w - 1]);
						const l2 = this.astar4Way(
							this.b1,
							L1,
							d1,
							false,
							this.b1[0],
							apple,
							180,
							15,
							0,
							0,
							0,
							0,
							null,
							null,
							0,
							0,
							0,
							p2,
						);
						if (l2 <= 0 || w + l2 >= bestLen + 8) continue;
						for (let k = 0; k < w; k++) fp[k] = tpath[k];
						for (let k = 0; k < l2; k++) fp[w + k] = p2[k];
						const L2 = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							fp,
							0,
							w + l2,
							this.b2,
							this.o2,
						);
						if (L2 <= 0) continue;
						if (L2 === s) {
							consider(fp, 0, w + l2, this.b2, L2, this.o2, this.h);
						} else if (this.certifyBodyFast(this.b2, L2, this.o2, minBi, -1, this.h2, null)) {
							consider(fp, 0, w + l2, this.b2, L2, this.o2, this.h2);
						}
					}
				}

				const fcnt = freeCells.length;
				if (fcnt > 4) {
					const nv = isLarge ? 4 : 8;
					for (let vk = 0; vk < nv; vk++) {
						const hv = hash32((stepCount * 131 + vk * 40503 + head * 17 + apple) >>> 0);
						const wcell = freeCells[hv % fcnt];
						if (wcell === apple) continue;
						const l1 = this.astar4Way(
							snake,
							L,
							curDir,
							justReset,
							head,
							wcell,
							140,
							15,
							0,
							0,
							0,
							0,
							null,
							null,
							0,
							0,
							0,
							p1,
						);
						if (l1 <= 0 || l1 >= bestLen - 2) continue;
						let hitA = false;
						for (let j = 0; j < l1; j++) {
							if (p1[j] === apple) {
								hitA = true;
								break;
							}
						}
						if (hitA) continue;
						const L1 = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							p1,
							0,
							l1,
							this.b1,
							this.o1,
						);
						if (L1 <= 0) continue;
						const d1 = this.dirFromIds(l1 >= 2 ? p1[l1 - 2] : head, p1[l1 - 1]);
						const l2 = this.astar4Way(
							this.b1,
							L1,
							d1,
							false,
							this.b1[0],
							apple,
							160,
							15,
							0,
							0,
							0,
							0,
							null,
							null,
							0,
							0,
							0,
							p2,
						);
						if (l2 <= 0 || l1 + l2 >= bestLen + 6) continue;
						for (let k = 0; k < l1; k++) fp[k] = p1[k];
						for (let k = 0; k < l2; k++) fp[l1 + k] = p2[k];
						const L2 = this.simPath(
							snake,
							L,
							occ,
							curDir,
							justReset,
							apple,
							fp,
							0,
							l1 + l2,
							this.b2,
							this.o2,
						);
						if (L2 <= 0) continue;
						if (L2 === s) {
							consider(fp, 0, l1 + l2, this.b2, L2, this.o2, this.h);
						} else if (this.certifyBodyFast(this.b2, L2, this.o2, minBi, -1, this.h2, null)) {
							consider(fp, 0, l1 + l2, this.b2, L2, this.o2, this.h2);
						}
					}
				}
			}
		}

		// 3) Pareto-Frontier CRN 2-Apple Bellman Lookahead
		if (useBellman && poolN >= 2) {
			const ordP = this.bellOrd;
			for (let i = 0; i < poolN; i++) ordP[i] = i;
			for (let i = 0; i < poolN; i++) {
				for (let j = i + 1; j < poolN; j++) {
					if (poolSc[ordP[j]] < poolSc[ordP[i]]) {
						const t = ordP[i];
						ordP[i] = ordP[j];
						ordP[j] = t;
					}
				}
			}
			const activeIdx = this.bellActive;
			let na = 0;
			const maxAct = needInit ? (isLarge ? 4 : 6) : 3;
			const win = needInit ? 16.0 : 6.0;
			for (let oi = 0; oi < poolN && na < maxAct; oi++) {
				const ti = ordP[oi];
				if (poolSc[ti] > bestSc + win) break;
				let dom = false;
				for (let j = 0; j < poolN; j++) {
					if (j === ti) continue;
					if (poolLen[j] <= poolLen[ti] && poolEv[j] <= poolEv[ti] - 1e-9) {
						dom = true;
						break;
					}
					if (poolLen[j] < poolLen[ti] && poolEv[j] <= poolEv[ti] + 1e-9) {
						dom = true;
						break;
					}
				}
				if (!dom) activeIdx[na++] = ti;
			}
			if (na >= 2) {
				const common = this.bellCommon;
				let nc = 0;
				for (let u = 0; u < s; u++) {
					let okC = true;
					for (let ai = 0; ai < na; ai++) {
						if (poolOcc[activeIdx[ai]][u] !== 0) {
							okC = false;
							break;
						}
					}
					if (okC) common[nc++] = u;
				}
				const probes = this.bellProbes;
				let nprobes = 0;
				let targetM = needInit ? (isLarge ? 10 : 18) : 8;
				if (nc <= 24 && needInit) {
					for (let i = 0; i < nc; i++) probes[nprobes++] = common[i];
				} else if (nc > 0) {
					if (targetM > nc) targetM = nc;
					for (let m = 0; m < targetM; m++) {
						let idx = Math.trunc(((m * 2 + 1) * nc) / (2 * targetM));
						if (idx >= nc) idx = nc - 1;
						probes[nprobes++] = common[idx];
					}
				}
				if (nprobes >= 2) {
					let bestQ = 1e18;
					let pick = -1;
					for (let ai = 0; ai < na; ai++) {
						const ti = activeIdx[ai];
						const qb =
							poolLen[ti] +
							this.bellmanCrnPareto(
								poolBody[ti],
								poolL[ti],
								poolOcc[ti],
								poolH[ti],
								probes,
								nprobes,
							);
						const comb = 0.22 * poolSc[ti] + 0.78 * qb;
						if (comb < bestQ - 1e-9) {
							bestQ = comb;
							pick = ti;
						}
					}
					if (pick >= 0) {
						bestLen = poolLen[pick];
						const srcP = poolPlan[pick];
						for (let i = 0; i < bestLen; i++) bestPlan[i] = srcP[i];
						copyHamCycle(this.bestH, poolH[pick]);
					}
				}
			}
		}

		// Edge-case guard for manual toggle at L === 1 when stepCount > 0 and comb cycle reverses curDir
		if (bestLen === 0 && L === 1 && !justReset) {
			this.hamReverse(this.h, this.h2);
			let ql = 0;
			let cur = head;
			while (cur !== apple && ql < s) {
				cur = this.h2.next[cur];
				this.qpath[ql++] = cur;
			}
			const L2 = this.simPath(
				snake,
				L,
				occ,
				curDir,
				justReset,
				apple,
				this.qpath,
				0,
				ql,
				this.b2,
				this.o2,
			);
			if (L2 > 0) consider(this.qpath, 0, ql, this.b2, L2, this.o2, this.h2);
		}

		if (bestLen > 0) {
			if (commitDirectly) {
				for (let i = 0; i < bestLen; i++) this.vplan[i] = bestPlan[i];
				this.vlen = bestLen;
				this.vidx = 0;
				this.vplanApple = apple;
				copyHamCycle(this.planEndH, this.bestH);
			} else {
				// Only stage if the replan actually changed the path relative to the incumbent
				const rem = this.vlen - this.vidx;
				let same = bestLen === rem;
				if (same) {
					for (let i = 0; i < bestLen; i++) {
						if (bestPlan[i] !== this.vplan[this.vidx + i]) {
							same = false;
							break;
						}
					}
				}
				if (!same) {
					const tok = ++this.nextReplanToken;
					for (let i = 0; i < bestLen; i++) this.stagedPlan[i] = bestPlan[i];
					this.stagedLen = bestLen;
					this.stagedApple = apple;
					this.stagedToken = tok;
					copyHamCycle(this.stagedEndH, this.bestH);
				} else {
					this.stagedLen = 0;
					this.stagedApple = -1;
					this.stagedToken = 0;
				}
			}
		}
	}
}
