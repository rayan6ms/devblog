import { WORLD_SIZE } from "./types";

/**
 * Zero-allocation uniform spatial hash grid backed by flat Int32Arrays.
 * Supports O(1) clear + insert and allocation-free neighborhood queries.
 */
export class SpatialHash {
	readonly cellSize: number;
	readonly cols: number;
	readonly rows: number;
	private head: Int32Array;
	private next: Int32Array;
	private itemIdx: Int32Array;
	private nodeCount = 0;

	constructor(cellSize = 200, maxNodes = 4096) {
		this.cellSize = cellSize;
		this.cols = Math.ceil(WORLD_SIZE / cellSize) + 1;
		this.rows = Math.ceil(WORLD_SIZE / cellSize) + 1;
		this.head = new Int32Array(this.cols * this.rows);
		this.head.fill(-1);
		this.next = new Int32Array(maxNodes);
		this.itemIdx = new Int32Array(maxNodes);
	}

	clear(): void {
		this.head.fill(-1);
		this.nodeCount = 0;
	}

	private ensureCapacity(needed: number): void {
		if (needed <= this.next.length) return;
		const nextCap = Math.max(needed, this.next.length * 2);
		const nNext = new Int32Array(nextCap);
		nNext.set(this.next);
		this.next = nNext;
		const nItem = new Int32Array(nextCap);
		nItem.set(this.itemIdx);
		this.itemIdx = nItem;
	}

	insert(index: number, x: number, y: number, radius = 0): void {
		const inv = 1 / this.cellSize;
		const minCX = Math.max(0, Math.min(this.cols - 1, Math.floor((x - radius) * inv)));
		const maxCX = Math.max(0, Math.min(this.cols - 1, Math.floor((x + radius) * inv)));
		const minCY = Math.max(0, Math.min(this.rows - 1, Math.floor((y - radius) * inv)));
		const maxCY = Math.max(0, Math.min(this.rows - 1, Math.floor((y + radius) * inv)));

		const needed = this.nodeCount + (maxCX - minCX + 1) * (maxCY - minCY + 1);
		this.ensureCapacity(needed);

		for (let cy = minCY; cy <= maxCY; cy += 1) {
			const rowOff = cy * this.cols;
			for (let cx = minCX; cx <= maxCX; cx += 1) {
				const cell = rowOff + cx;
				const node = this.nodeCount++;
				this.itemIdx[node] = index;
				this.next[node] = this.head[cell];
				this.head[cell] = node;
			}
		}
	}

	query(
		x: number,
		y: number,
		radius: number,
		visit: (index: number) => boolean | void,
	): void {
		const inv = 1 / this.cellSize;
		const minCX = Math.max(0, Math.min(this.cols - 1, Math.floor((x - radius) * inv)));
		const maxCX = Math.max(0, Math.min(this.cols - 1, Math.floor((x + radius) * inv)));
		const minCY = Math.max(0, Math.min(this.rows - 1, Math.floor((y - radius) * inv)));
		const maxCY = Math.max(0, Math.min(this.rows - 1, Math.floor((y + radius) * inv)));

		for (let cy = minCY; cy <= maxCY; cy += 1) {
			const rowOff = cy * this.cols;
			for (let cx = minCX; cx <= maxCX; cx += 1) {
				let node = this.head[rowOff + cx];
				while (node !== -1) {
					if (visit(this.itemIdx[node]) === false) return;
					node = this.next[node];
				}
			}
		}
	}
}
