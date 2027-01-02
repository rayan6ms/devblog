import { type EnemyState } from "./types";

/**
 * Zero-allocation, stamp-versioned open-addressed spatial hash grid for enemies.
 *
 * - O(1) clear via monotonic stamp increment (no per-frame Map or array allocations).
 * - Open addressing with (cellX, cellY) verification guarantees zero hash-collision
 *   duplicates across multi-cell radius queries, even across infinite world coordinates.
 * - Dynamically grows table & linked-list capacity if entity counts spike.
 */
export class EnemySpatialHash {
	readonly cellSize: number;
	readonly invCellSize: number;

	private tableSize: number;
	private tableMask: number;
	private cellStamp: Int32Array;
	private cellX: Int32Array;
	private cellY: Int32Array;
	private cellHead: Int32Array;
	private occupiedCells = 0;
	private stamp = 1;

	/** Intrusive linked-list next-pointer per enemy array index (-1 = end of bucket). */
	nextIdx: Int32Array;
	/** Maximum enemy radius observed during the last rebuild (tightens spatial query bounds). */
	maxRadius = 30;
	/** Active boss reference cached during rebuild (avoids scanning enemies for HUD). */
	activeBoss: EnemyState | null = null;

	constructor(cellSize = 64, initialTableSize = 4096, initialEntityCap = 512) {
		this.cellSize = cellSize;
		this.invCellSize = 1 / cellSize;
		this.tableSize = initialTableSize;
		this.tableMask = initialTableSize - 1;
		this.cellStamp = new Int32Array(initialTableSize);
		this.cellX = new Int32Array(initialTableSize);
		this.cellY = new Int32Array(initialTableSize);
		this.cellHead = new Int32Array(initialTableSize);
		this.nextIdx = new Int32Array(initialEntityCap);
	}

	private hashCoords(cx: number, cy: number): number {
		return (Math.imul(cx, 73_856_093) ^ Math.imul(cy, 19_349_663)) & this.tableMask;
	}

	private growTable(): void {
		const oldSize = this.tableSize;
		const oldStamp = this.cellStamp;
		const oldX = this.cellX;
		const oldY = this.cellY;
		const oldHead = this.cellHead;
		const curStamp = this.stamp;

		const newSize = oldSize * 2;
		this.tableSize = newSize;
		this.tableMask = newSize - 1;
		this.cellStamp = new Int32Array(newSize);
		this.cellX = new Int32Array(newSize);
		this.cellY = new Int32Array(newSize);
		this.cellHead = new Int32Array(newSize);

		for (let i = 0; i < oldSize; i += 1) {
			if (oldStamp[i] !== curStamp) continue;
			const cx = oldX[i];
			const cy = oldY[i];
			let slot = this.hashCoords(cx, cy);
			while (this.cellStamp[slot] === curStamp) {
				slot = (slot + 1) & this.tableMask;
			}
			this.cellStamp[slot] = curStamp;
			this.cellX[slot] = cx;
			this.cellY[slot] = cy;
			this.cellHead[slot] = oldHead[i];
		}
	}

	clear(): void {
		this.stamp += 1;
		if (this.stamp >= 0x7fff_fff0) {
			this.cellStamp.fill(0);
			this.stamp = 1;
		}
		this.occupiedCells = 0;
		this.maxRadius = 15;
		this.activeBoss = null;
	}

	rebuild(enemies: readonly EnemyState[]): void {
		this.clear();
		const len = enemies.length;
		if (len > this.nextIdx.length) {
			let cap = this.nextIdx.length;
			while (cap < len) cap *= 2;
			this.nextIdx = new Int32Array(cap);
		}

		const inv = this.invCellSize;
		let maxR = 15;
		let boss: EnemyState | null = null;

		for (let i = 0; i < len; i += 1) {
			const e = enemies[i];
			if (e.hp <= 0) {
				this.nextIdx[i] = -1;
				continue;
			}
			if (e.radius > maxR) maxR = e.radius;
			if (e.kind === "boss" && boss === null) boss = e;

			if (this.occupiedCells * 2 >= this.tableSize) {
				this.growTable();
			}

			const cx = Math.floor(e.x * inv);
			const cy = Math.floor(e.y * inv);
			const curStamp = this.stamp;
			let slot = this.hashCoords(cx, cy);
			while (this.cellStamp[slot] === curStamp) {
				if (this.cellX[slot] === cx && this.cellY[slot] === cy) {
					this.nextIdx[i] = this.cellHead[slot];
					this.cellHead[slot] = i;
					break;
				}
				slot = (slot + 1) & this.tableMask;
			}
			if (this.cellStamp[slot] !== curStamp) {
				this.cellStamp[slot] = curStamp;
				this.cellX[slot] = cx;
				this.cellY[slot] = cy;
				this.cellHead[slot] = i;
				this.nextIdx[i] = -1;
				this.occupiedCells += 1;
			}
		}

		this.maxRadius = maxR;
		this.activeBoss = boss;
	}

	/** Returns head enemy index in cell `(cx, cy)`, or `-1` if empty. */
	bucketHead(cx: number, cy: number): number {
		const curStamp = this.stamp;
		let slot = this.hashCoords(cx, cy);
		while (this.cellStamp[slot] === curStamp) {
			if (this.cellX[slot] === cx && this.cellY[slot] === cy) {
				return this.cellHead[slot];
			}
			slot = (slot + 1) & this.tableMask;
		}
		return -1;
	}

	/**
	 * Exact nearest living enemy within `maxDist` of `(x, y)` using expanding Chebyshev rings.
	 * Guaranteed identical result to a full linear scan while visiting only nearby cells.
	 */
	findNearest(
		enemies: readonly EnemyState[],
		x: number,
		y: number,
		maxDist: number,
		excludeIds?: ReadonlySet<number>,
	): EnemyState | null {
		if (this.occupiedCells === 0) return null;
		const maxD2 = maxDist * maxDist;
		const inv = this.invCellSize;
		const cellSize = this.cellSize;
		const maxRing = Math.ceil(maxDist * inv);

		// Fast path when total enemies is small relative to search area
		const maxCells = (2 * maxRing + 1) * (2 * maxRing + 1);
		if (enemies.length <= 64 || enemies.length * 2 <= maxCells) {
			let best: EnemyState | null = null;
			let bestD2 = maxD2;
			for (let i = 0; i < enemies.length; i += 1) {
				const e = enemies[i];
				if (e.hp <= 0) continue;
				if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
				const dx = e.x - x;
				const dy = e.y - y;
				const d2 = dx * dx + dy * dy;
				if (d2 < bestD2) {
					bestD2 = d2;
					best = e;
				}
			}
			return best;
		}

		const pcx = Math.floor(x * inv);
		const pcy = Math.floor(y * inv);

		let best: EnemyState | null = null;
		let bestD2 = maxD2;
		const next = this.nextIdx;

		// Ring 0: center cell (inlined without closure allocation)
		let idx = this.bucketHead(pcx, pcy);
		while (idx !== -1) {
			const e = enemies[idx];
			idx = next[idx];
			if (e.hp <= 0) continue;
			if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
			const dx = e.x - x;
			const dy = e.y - y;
			const d2 = dx * dx + dy * dy;
			if (d2 < bestD2) {
				bestD2 = d2;
				best = e;
			}
		}

		for (let ring = 1; ring <= maxRing; ring += 1) {
			// Minimum possible distance from (x, y) to any point in ring `ring` or beyond
			const minPossibleDist = (ring - 1) * cellSize;
			if (best !== null && bestD2 <= minPossibleDist * minPossibleDist) {
				break;
			}

			const minX = pcx - ring;
			const maxX = pcx + ring;
			const minY = pcy - ring;
			const maxY = pcy + ring;

			for (let cx = minX; cx <= maxX; cx += 1) {
				let topIdx = this.bucketHead(cx, minY);
				while (topIdx !== -1) {
					const e = enemies[topIdx];
					topIdx = next[topIdx];
					if (e.hp <= 0) continue;
					if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
					const dx = e.x - x;
					const dy = e.y - y;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = e;
					}
				}
				let botIdx = this.bucketHead(cx, maxY);
				while (botIdx !== -1) {
					const e = enemies[botIdx];
					botIdx = next[botIdx];
					if (e.hp <= 0) continue;
					if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
					const dx = e.x - x;
					const dy = e.y - y;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = e;
					}
				}
			}
			for (let cy = minY + 1; cy < maxY; cy += 1) {
				let leftIdx = this.bucketHead(minX, cy);
				while (leftIdx !== -1) {
					const e = enemies[leftIdx];
					leftIdx = next[leftIdx];
					if (e.hp <= 0) continue;
					if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
					const dx = e.x - x;
					const dy = e.y - y;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = e;
					}
				}
				let rightIdx = this.bucketHead(maxX, cy);
				while (rightIdx !== -1) {
					const e = enemies[rightIdx];
					rightIdx = next[rightIdx];
					if (e.hp <= 0) continue;
					if (excludeIds !== undefined && excludeIds.has(e.id)) continue;
					const dx = e.x - x;
					const dy = e.y - y;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = e;
					}
				}
			}
		}

		return best;
	}

	/**
	 * Collects all living enemies within `radius` (center-to-center) of `(x, y)` into `out`.
	 * Reuses `out` array without allocating.
	 */
	collectWithinRadius(
		enemies: readonly EnemyState[],
		x: number,
		y: number,
		radius: number,
		out: EnemyState[],
		strictLess = false,
	): number {
		out.length = 0;
		if (this.occupiedCells === 0) return 0;
		const inv = this.invCellSize;
		const minCX = Math.floor((x - radius) * inv);
		const maxCX = Math.floor((x + radius) * inv);
		const minCY = Math.floor((y - radius) * inv);
		const maxCY = Math.floor((y + radius) * inv);
		const r2 = radius * radius;

		// Fast path when total enemies is smaller than bounding cell box
		const boxCells = (maxCX - minCX + 1) * (maxCY - minCY + 1);
		if (enemies.length <= boxCells) {
			for (let i = 0; i < enemies.length; i += 1) {
				const e = enemies[i];
				if (e.hp <= 0) continue;
				const dx = e.x - x;
				const dy = e.y - y;
				const d2 = dx * dx + dy * dy;
				if (strictLess ? d2 < r2 : d2 <= r2) {
					out.push(e);
				}
			}
			return out.length;
		}

		const next = this.nextIdx;

		for (let cy = minCY; cy <= maxCY; cy += 1) {
			for (let cx = minCX; cx <= maxCX; cx += 1) {
				let idx = this.bucketHead(cx, cy);
				while (idx !== -1) {
					const e = enemies[idx];
					idx = next[idx];
					if (e.hp <= 0) continue;
					const dx = e.x - x;
					const dy = e.y - y;
					const d2 = dx * dx + dy * dy;
					if (strictLess ? d2 < r2 : d2 <= r2) {
						out.push(e);
					}
				}
			}
		}
		return out.length;
	}
}
