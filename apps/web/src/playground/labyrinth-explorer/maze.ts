import {
	type Enemy,
	type EnemyKind,
	MAX_RAY_DIST,
	type MazeCell,
	type MazeData,
	type Pickup,
	type RayHit,
	type Vec2,
	clamp,
	createRng,
	dist2D,
} from "./types";

const CELL_STEP = 3; // 2 open tiles + 1 wall tile per logical cell

export function cellIdx(x: number, y: number, cols: number, rows: number): number {
	if (x < 0 || y < 0 || x >= cols || y >= rows) return -1;
	return y * cols + x;
}

export function cellCenter(c: number): number {
	return c * CELL_STEP + 2; // center of the 2x2 open room (tiles 1..2)
}

export function readGrid(maze: MazeData, gx: number, gy: number): number {
	if (gx < 0 || gy < 0 || gx >= maze.mapWidth || gy >= maze.mapHeight) return 1;
	return maze.grid[gy * maze.mapWidth + gx] ?? 1;
}

export function isPositionBlocked(
	maze: MazeData,
	x: number,
	y: number,
	radius: number,
): boolean {
	const minX = Math.floor(x - radius);
	const maxX = Math.floor(x + radius);
	const minY = Math.floor(y - radius);
	const maxY = Math.floor(y + radius);

	for (let gy = minY; gy <= maxY; gy += 1) {
		for (let gx = minX; gx <= maxX; gx += 1) {
			if (readGrid(maze, gx, gy) !== 0) return true;
		}
	}
	return false;
}

export function revealAround(maze: MazeData, x: number, y: number, radius = 3.6): void {
	const r2 = radius * radius;
	const minX = Math.max(0, Math.floor(x - radius));
	const maxX = Math.min(maze.mapWidth - 1, Math.ceil(x + radius));
	const minY = Math.max(0, Math.floor(y - radius));
	const maxY = Math.min(maze.mapHeight - 1, Math.ceil(y + radius));

	for (let gy = minY; gy <= maxY; gy += 1) {
		for (let gx = minX; gx <= maxX; gx += 1) {
			const dx = gx + 0.5 - x;
			const dy = gy + 0.5 - y;
			if (dx * dx + dy * dy <= r2) {
				maze.explored[gy * maze.mapWidth + gx] = 1;
			}
		}
	}
}

export function computeBfsDistances(
	cells: MazeCell[],
	cols: number,
	rows: number,
	originCell: number,
): Int32Array {
	const dist = new Int32Array(cols * rows).fill(-1);
	const queue = new Int32Array(cols * rows);
	let head = 0;
	let tail = 0;
	dist[originCell] = 0;
	queue[tail++] = originCell;

	const dirs: ReadonlyArray<{ dx: number; dy: number; wall: 0 | 1 | 2 | 3 }> = [
		{ dx: 0, dy: -1, wall: 0 },
		{ dx: 1, dy: 0, wall: 1 },
		{ dx: 0, dy: 1, wall: 2 },
		{ dx: -1, dy: 0, wall: 3 },
	];

	while (head < tail) {
		const cur = queue[head++];
		const cx = cur % cols;
		const cy = Math.floor(cur / cols);
		const cell = cells[cur];

		for (const d of dirs) {
			if (cell.walls[d.wall]) continue;
			const next = cellIdx(cx + d.dx, cy + d.dy, cols, rows);
			if (next < 0 || dist[next] !== -1) continue;
			dist[next] = dist[cur] + 1;
			queue[tail++] = next;
		}
	}

	return dist;
}

export function generateLabyrinth(floor: number, seed: number): MazeData {
	const rng = createRng(seed);
	const cols = clamp(6 + Math.floor((floor - 1) * 0.8), 6, 11);
	const rows = clamp(6 + Math.floor((floor - 1) * 0.8), 6, 11);
	const total = cols * rows;

	const cells: MazeCell[] = Array.from({ length: total }, () => ({
		walls: [true, true, true, true],
	}));
	const visited = new Uint8Array(total);
	const stack: number[] = [0];
	visited[0] = 1;

	const dirs: ReadonlyArray<{
		dx: number;
		dy: number;
		wall: 0 | 1 | 2 | 3;
		opp: 0 | 1 | 2 | 3;
	}> = [
		{ dx: 0, dy: -1, wall: 0, opp: 2 },
		{ dx: 1, dy: 0, wall: 1, opp: 3 },
		{ dx: 0, dy: 1, wall: 2, opp: 0 },
		{ dx: -1, dy: 0, wall: 3, opp: 1 },
	];

	// Randomized DFS spanning tree
	while (stack.length > 0) {
		const cur = stack[stack.length - 1];
		const cx = cur % cols;
		const cy = Math.floor(cur / cols);

		const options: Array<{ next: number; wall: 0 | 1 | 2 | 3; opp: 0 | 1 | 2 | 3 }> = [];
		for (const d of dirs) {
			const next = cellIdx(cx + d.dx, cy + d.dy, cols, rows);
			if (next >= 0 && !visited[next]) {
				options.push({ next, wall: d.wall, opp: d.opp });
			}
		}

		if (options.length === 0) {
			stack.pop();
			continue;
		}

		const pick = options[Math.floor(rng() * options.length)];
		cells[cur].walls[pick.wall] = false;
		cells[pick.next].walls[pick.opp] = false;
		visited[pick.next] = 1;
		stack.push(pick.next);
	}

	// Braid ~22% of dead-ends / internal walls so players can flank, kite, and loop around enemies!
	for (let cy = 0; cy < rows; cy += 1) {
		for (let cx = 0; cx < cols; cx += 1) {
			const cur = cy * cols + cx;
			const wallCount = cells[cur].walls.filter(Boolean).length;
			const braidChance = wallCount >= 3 ? 0.42 : 0.1;
			if (rng() > braidChance) continue;

			const candidates = dirs.filter((d) => {
				if (!cells[cur].walls[d.wall]) return false;
				return cellIdx(cx + d.dx, cy + d.dy, cols, rows) >= 0;
			});
			if (candidates.length === 0) continue;
			const pick = candidates[Math.floor(rng() * candidates.length)];
			const next = cellIdx(cx + pick.dx, cy + pick.dy, cols, rows);
			cells[cur].walls[pick.wall] = false;
			cells[next].walls[pick.opp] = false;
		}
	}

	// Carve onto tile grid (each cell is 2x2 open space separated by 1-tile walls)
	const mapWidth = cols * CELL_STEP + 1;
	const mapHeight = rows * CELL_STEP + 1;
	const grid = new Uint8Array(mapWidth * mapHeight).fill(1);
	const explored = new Uint8Array(mapWidth * mapHeight);

	// Sprinkle rune monolith walls (2) and wall torch sconces (3) deterministically for landmarks & lighting
	for (let gy = 0; gy < mapHeight; gy += 1) {
		for (let gx = 0; gx < mapWidth; gx += 1) {
			if ((gx % 3 === 0 && gy % 3 === 1) || (gx % 3 === 1 && gy % 3 === 0)) {
				if ((gx + gy) % 2 === 0) {
					grid[gy * mapWidth + gx] = 3; // Wall sconce / torch alcove
				}
			} else if ((gx + gy * 3) % 7 === 0 || (gx % 6 === 0 && gy % 6 === 0)) {
				grid[gy * mapWidth + gx] = 2; // Carved arcane rune pillar
			}
		}
	}

	const carve = (x0: number, y0: number, w: number, h: number) => {
		for (let y = y0; y < y0 + h; y += 1) {
			for (let x = x0; x < x0 + w; x += 1) {
				if (x > 0 && y > 0 && x < mapWidth - 1 && y < mapHeight - 1) {
					grid[y * mapWidth + x] = 0;
				}
			}
		}
	};

	for (let cy = 0; cy < rows; cy += 1) {
		for (let cx = 0; cx < cols; cx += 1) {
			const ox = cx * CELL_STEP + 1;
			const oy = cy * CELL_STEP + 1;
			carve(ox, oy, 2, 2);
			const cell = cells[cy * cols + cx];
			if (!cell.walls[1]) carve(ox + 2, oy, 1, 2);
			if (!cell.walls[2]) carve(ox, oy + 2, 2, 1);
		}
	}

	// Place start at a corner and goal at the farthest BFS cell
	const startCell = 0;
	const dists = computeBfsDistances(cells, cols, rows, startCell);
	let goalCell = total - 1;
	let bestDist = -1;
	for (let i = 0; i < total; i += 1) {
		if (dists[i] > bestDist) {
			bestDist = dists[i];
			goalCell = i;
		}
	}

	const start: Vec2 = {
		x: cellCenter(startCell % cols),
		y: cellCenter(Math.floor(startCell / cols)),
	};
	const goal: Vec2 = {
		x: cellCenter(goalCell % cols),
		y: cellCenter(Math.floor(goalCell / cols)),
	};

	const maze: MazeData = {
		cols,
		rows,
		mapWidth,
		mapHeight,
		grid,
		explored,
		cells,
		start,
		goal,
		startCell,
		goalCell,
	};
	revealAround(maze, start.x, start.y, 4.2);
	return maze;
}

export function spawnPickupsAndEnemies(
	maze: MazeData,
	floor: number,
	seed: number,
): { pickups: Pickup[]; enemies: Enemy[] } {
	const rng = createRng(seed ^ 0x51f15e);
	const distFromStart = computeBfsDistances(
		maze.cells,
		maze.cols,
		maze.rows,
		maze.startCell,
	);

	const candidates: number[] = [];
	for (let i = 0; i < maze.cols * maze.rows; i += 1) {
		if (i === maze.startCell || i === maze.goalCell) continue;
		if (distFromStart[i] >= 2) {
			candidates.push(i);
		}
	}

	// Shuffle deterministically
	for (let i = candidates.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		const tmp = candidates[i];
		candidates[i] = candidates[j];
		candidates[j] = tmp;
	}

	const usedCells = new Set<number>([maze.startCell, maze.goalCell]);
	const pickups: Pickup[] = [];
	const shardCount = clamp(4 + Math.floor((floor - 1) * 0.7), 4, 8);
	const medkitCount = floor >= 2 ? 2 : 1;
	let nextPickupId = 1;

	for (const cell of candidates) {
		if (pickups.length >= shardCount + medkitCount) break;
		const cx = cell % maze.cols;
		const cy = Math.floor(cell / maze.cols);
		const px = cellCenter(cx);
		const py = cellCenter(cy);
		if (pickups.some((p) => dist2D(p.x, p.y, px, py) < 3.6)) continue;

		pickups.push({
			id: nextPickupId++,
			x: px,
			y: py,
			kind: pickups.length < shardCount ? "shard" : "medkit",
			collected: false,
		});
		usedCells.add(cell);
	}

	const enemies: Enemy[] = [];
	const enemyCount = clamp(4 + floor * 2, 5, 16);
	let nextEnemyId = 1;

	for (const cell of candidates) {
		if (enemies.length >= enemyCount) break;
		if (usedCells.has(cell) || distFromStart[cell] < 3) continue;

		const cx = cell % maze.cols;
		const cy = Math.floor(cell / maze.cols);
		const ex = cellCenter(cx);
		const ey = cellCenter(cy);
		if (enemies.some((e) => dist2D(e.x, e.y, ex, ey) < 3.2)) continue;

		const roll = rng();
		let kind: EnemyKind = "stalker";
		if (floor >= 2 && roll > 0.72) {
			kind = "brute";
		} else if (roll > 0.42) {
			kind = "wraith";
		}

		const maxHp =
			kind === "brute"
				? 5 + Math.floor(floor * 0.7)
				: kind === "wraith"
					? 3 + Math.floor(floor * 0.4)
					: 3 + Math.floor(floor * 0.5);

		const speed =
			kind === "brute"
				? 1.35 + floor * 0.04
				: kind === "wraith"
					? 1.55 + floor * 0.05
					: 2.05 + floor * 0.06;

		enemies.push({
			id: nextEnemyId++,
			kind,
			x: ex,
			y: ey,
			vx: 0,
			vy: 0,
			hp: maxHp,
			maxHp,
			speed,
			alert: false,
			lostTimer: 0,
			attackCooldown: 0.6 + rng() * 0.6,
			windupTimer: 0,
			hitFlash: 0,
			revealedUntil: 0,
			patrolTarget: null,
			animPhase: rng() * Math.PI * 2,
		});
		usedCells.add(cell);
	}

	return { pickups, enemies };
}

export function castRay(
	maze: MazeData,
	originX: number,
	originY: number,
	angle: number,
	playerAngle: number,
): RayHit {
	const dirX = Math.cos(angle);
	const dirY = Math.sin(angle);

	let mapX = Math.floor(originX);
	let mapY = Math.floor(originY);

	const deltaDistX = Math.abs(dirX) < 1e-6 ? 1e30 : Math.abs(1 / dirX);
	const deltaDistY = Math.abs(dirY) < 1e-6 ? 1e30 : Math.abs(1 / dirY);

	let stepX: number;
	let sideDistX: number;
	if (dirX < 0) {
		stepX = -1;
		sideDistX = (originX - mapX) * deltaDistX;
	} else {
		stepX = 1;
		sideDistX = (mapX + 1.0 - originX) * deltaDistX;
	}

	let stepY: number;
	let sideDistY: number;
	if (dirY < 0) {
		stepY = -1;
		sideDistY = (originY - mapY) * deltaDistY;
	} else {
		stepY = 1;
		sideDistY = (mapY + 1.0 - originY) * deltaDistY;
	}

	let side: 0 | 1 = 0;
	let wallType = 1;
	let rawDist = MAX_RAY_DIST;

	for (let step = 0; step < 96; step += 1) {
		if (sideDistX < sideDistY) {
			rawDist = sideDistX;
			sideDistX += deltaDistX;
			mapX += stepX;
			side = 0;
		} else {
			rawDist = sideDistY;
			sideDistY += deltaDistY;
			mapY += stepY;
			side = 1;
		}

		if (rawDist > MAX_RAY_DIST) {
			rawDist = MAX_RAY_DIST;
			break;
		}

		wallType = readGrid(maze, mapX, mapY);
		if (wallType !== 0) break;
	}

	const hitX = originX + dirX * rawDist;
	const hitY = originY + dirY * rawDist;
	let texU = side === 0 ? hitY - Math.floor(hitY) : hitX - Math.floor(hitX);
	if ((side === 0 && dirX < 0) || (side === 1 && dirY > 0)) {
		texU = 1 - texU;
	}

	const perpDist = Math.max(0.05, rawDist * Math.cos(angle - playerAngle));

	return {
		distance: rawDist,
		perpDist,
		hitX,
		hitY,
		cellX: mapX,
		cellY: mapY,
		wallType,
		side,
		texU: clamp(texU, 0, 0.999),
	};
}

export function hasLineOfSight(
	maze: MazeData,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): boolean {
	const d = dist2D(ax, ay, bx, by);
	if (d < 0.05) return true;
	const angle = Math.atan2(by - ay, bx - ax);
	const hit = castRay(maze, ax, ay, angle, angle);
	return hit.distance + 0.1 >= d;
}

export function worldToCell(maze: MazeData, x: number, y: number): number {
	const cx = clamp(Math.floor((x - 1) / CELL_STEP), 0, maze.cols - 1);
	const cy = clamp(Math.floor((y - 1) / CELL_STEP), 0, maze.rows - 1);
	return cy * maze.cols + cx;
}
