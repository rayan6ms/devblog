import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaArrowDown,
	FaArrowLeft,
	FaArrowRight,
	FaArrowUp,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playChompSound,
	playDeathSound,
	playEatGhostSound,
	playFruitSound,
	playLevelClearSound,
	playPowerPelletSound,
} from "./audio";

type DirectionName = "left" | "right" | "up" | "down";
type GhostId = "blinky" | "pinky" | "inky" | "clyde";
type GhostMode =
	| "house"
	| "exiting"
	| "scatter"
	| "chase"
	| "frightened"
	| "eyes";
type Phase = "ready" | "playing" | "dying" | "levelClear" | "gameOver";

type GridPoint = {
	col: number;
	row: number;
};

type DirectionVector = {
	dx: number;
	dy: number;
	angle: number;
};

type PlayerState = {
	prevCol: number;
	prevRow: number;
	col: number;
	row: number;
	dir: DirectionName | null;
	nextDir: DirectionName | null;
	lastDir: DirectionName;
	mouth: number;
	mouthVelocity: number;
};

type GhostState = {
	id: GhostId;
	prevCol: number;
	prevRow: number;
	col: number;
	row: number;
	dir: DirectionName;
	color: string;
	mode: GhostMode;
	spawn: GridPoint;
	scatterTarget: GridPoint;
	releaseAt: number;
	stepAcc: number;
};

type ScorePopup = {
	col: number;
	row: number;
	text: string;
	color: string;
	life: number;
	maxLife: number;
};

type BonusFruit = {
	col: number;
	row: number;
	kind: "cherry" | "strawberry" | "orange" | "apple";
	points: number;
	remaining: number;
};

type RuntimeState = {
	player: PlayerState;
	ghosts: GhostState[];
	pellets: Set<string>;
	powerPellets: Set<string>;
	pelletsEaten: number;
	pelletsRemaining: number;
	score: number;
	lives: number;
	level: number;
	phase: Phase;
	phaseTimer: number;
	frightenedRemaining: number;
	modeIndex: number;
	modeElapsed: number;
	roundTime: number;
	ghostCombo: number;
	playerStepAcc: number;
	fruit: BonusFruit | null;
	fruitsSpawned: number;
	popups: ScorePopup[];
};

type HudSnapshot = {
	score: number;
	best: number;
	lives: number;
	level: number;
	phase: Phase;
	paused: boolean;
	activeDir: DirectionName | null;
};

type BoardMetrics = {
	tileSize: number;
	boardX: number;
	boardY: number;
	boardWidth: number;
	boardHeight: number;
};

const BEST_SCORE_KEY = "devblog-pacman-best-v1";
const TAU = Math.PI * 2;

// 28 x 26 classic arcade maze with ghost-house gate ('=') and side wrap tunnel (row 13)
const MAZE = [
	"############################",
	"#............##............#",
	"#.####.#####.##.#####.####.#",
	"#o####.#####.##.#####.####o#",
	"#.####.#####.##.#####.####.#",
	"#..........................#",
	"#.####.##.########.##.####.#",
	"#.####.##.########.##.####.#",
	"#......##....##....##......#",
	"######.##### ## #####.######",
	"######.##### ## #####.######",
	"######.##          ##.######",
	"######.## ###==### ##.######",
	"      .   #      #   .      ",
	"######.## #      # ##.######",
	"######.## ######## ##.######",
	"######.##          ##.######",
	"######.## ######## ##.######",
	"#............##............#",
	"#.####.#####.##.#####.####.#",
	"#o..##................##..o#",
	"###.##.##.########.##.##.###",
	"#......##....##....##......#",
	"#.##########.##.##########.#",
	"#..........................#",
	"############################",
] as const;

const COLS = MAZE[0].length;
const ROWS = MAZE.length;
const PLAYER_START: GridPoint = { col: 13, row: 20 };
const HOUSE_EXIT_TARGET: GridPoint = { col: 13, row: 11 };
const HOUSE_RETURN_TARGET: GridPoint = { col: 13, row: 13 };
const FRUIT_SPOT: GridPoint = { col: 13, row: 16 };

const MAX_DELTA_SECONDS = 0.05;
const GHOST_EAT_SCORES = [200, 400, 800, 1600] as const;
const MODE_SCHEDULE: Array<{ mode: "scatter" | "chase"; duration: number }> = [
	{ mode: "scatter", duration: 7 },
	{ mode: "chase", duration: 20 },
	{ mode: "scatter", duration: 7 },
	{ mode: "chase", duration: 20 },
	{ mode: "scatter", duration: 5 },
	{ mode: "chase", duration: Number.POSITIVE_INFINITY },
];

const DIRECTIONS: Record<DirectionName, DirectionVector> = {
	left: { dx: -1, dy: 0, angle: Math.PI },
	right: { dx: 1, dy: 0, angle: 0 },
	up: { dx: 0, dy: -1, angle: Math.PI * 1.5 },
	down: { dx: 0, dy: 1, angle: Math.PI * 0.5 },
};

const OPPOSITE: Record<DirectionName, DirectionName> = {
	left: "right",
	right: "left",
	up: "down",
	down: "up",
};

const GHOST_CONFIG = [
	{
		id: "blinky",
		col: 13,
		row: 11,
		dir: "left",
		color: "#ef4444",
		scatterTarget: { col: COLS - 2, row: 1 },
		releaseAt: 0,
	},
	{
		id: "pinky",
		col: 13,
		row: 13,
		dir: "up",
		color: "#f472b6",
		scatterTarget: { col: 1, row: 1 },
		releaseAt: 1.2,
	},
	{
		id: "inky",
		col: 12,
		row: 14,
		dir: "up",
		color: "#38bdf8",
		scatterTarget: { col: COLS - 2, row: ROWS - 2 },
		releaseAt: 3.6,
	},
	{
		id: "clyde",
		col: 15,
		row: 14,
		dir: "up",
		color: "#fb923c",
		scatterTarget: { col: 1, row: ROWS - 2 },
		releaseAt: 6.2,
	},
] as const satisfies ReadonlyArray<{
	id: GhostId;
	col: number;
	row: number;
	dir: DirectionName;
	color: string;
	scatterTarget: GridPoint;
	releaseAt: number;
}>;

const FRUITS: ReadonlyArray<{
	kind: BonusFruit["kind"];
	points: number;
}> = [
	{ kind: "cherry", points: 100 },
	{ kind: "strawberry", points: 300 },
	{ kind: "orange", points: 500 },
	{ kind: "apple", points: 700 },
];

function readBestScore(): number {
	if (typeof window === "undefined") return 0;
	try {
		const raw = window.localStorage.getItem(BEST_SCORE_KEY);
		const parsed = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
	} catch {
		return 0;
	}
}

function writeBestScore(score: number): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(BEST_SCORE_KEY, String(score));
	} catch {
		// Ignore storage quota / privacy mode errors
	}
}

function normalizeCol(col: number): number {
	if (col < 0) return COLS - 1;
	if (col >= COLS) return 0;
	return col;
}

function tileKey(col: number, row: number): string {
	return `${normalizeCol(col)},${row}`;
}

function getMazeTile(col: number, row: number): string {
	if (row < 0 || row >= ROWS) return "#";
	return MAZE[row][normalizeCol(col)] ?? "#";
}

function isWall(col: number, row: number): boolean {
	return getMazeTile(col, row) === "#";
}

function isGate(col: number, row: number): boolean {
	return getMazeTile(col, row) === "=";
}

function isPassableForPlayer(col: number, row: number): boolean {
	const t = getMazeTile(col, row);
	return t !== "#" && t !== "=";
}

function isPassableForGhost(
	col: number,
	row: number,
	mode: GhostMode,
): boolean {
	const t = getMazeTile(col, row);
	if (t === "#") return false;
	if (t === "=") return mode === "exiting" || mode === "eyes";
	return true;
}

function movePoint(point: GridPoint, direction: DirectionName): GridPoint {
	const v = DIRECTIONS[direction];
	return {
		col: normalizeCol(point.col + v.dx),
		row: point.row + v.dy,
	};
}

function wrapDelta(from: number, to: number): number {
	let delta = normalizeCol(to) - normalizeCol(from);
	if (delta > COLS / 2) delta -= COLS;
	if (delta < -COLS / 2) delta += COLS;
	return delta;
}

function tunnelDistance(fromCol: number, toCol: number): number {
	const raw = Math.abs(normalizeCol(toCol) - normalizeCol(fromCol));
	return Math.min(raw, COLS - raw);
}

function freezeEntity(entity: {
	prevCol: number;
	prevRow: number;
	col: number;
	row: number;
}): void {
	entity.prevCol = entity.col;
	entity.prevRow = entity.row;
}

function beginEntityStep(
	entity: { prevCol: number; prevRow: number; col: number; row: number },
	next: GridPoint,
): void {
	entity.prevCol = entity.col;
	entity.prevRow = entity.row;
	entity.col = next.col;
	entity.row = next.row;
}

function interpolatedPoint(
	entity: { prevCol: number; prevRow: number; col: number; row: number },
	progress: number,
): GridPoint {
	const clamped = Math.max(0, Math.min(1, progress));
	const deltaCol = wrapDelta(entity.prevCol, entity.col);
	let col = entity.prevCol + deltaCol * clamped;
	if (col < 0) col += COLS;
	if (col >= COLS) col -= COLS;
	return {
		col,
		row: entity.prevRow + (entity.row - entity.prevRow) * clamped,
	};
}

function playerStepSecondsForLevel(level: number): number {
	return Math.max(0.088, 0.112 - (level - 1) * 0.004);
}

function ghostStepSecondsFor(ghost: GhostState, level: number): number {
	if (ghost.mode === "eyes") return 0.052;
	if (ghost.mode === "exiting") return 0.135;
	if (ghost.mode === "frightened") {
		return Math.max(0.145, 0.185 - (level - 1) * 0.006);
	}
	return Math.max(0.095, 0.132 - (level - 1) * 0.006);
}

function frightenedDurationForLevel(level: number): number {
	return Math.max(3.2, 6.8 - (level - 1) * 0.6);
}

function initialPellets(): {
	pellets: Set<string>;
	powerPellets: Set<string>;
	pelletsRemaining: number;
} {
	const pellets = new Set<string>();
	const powerPellets = new Set<string>();

	for (let row = 0; row < ROWS; row += 1) {
		for (let col = 0; col < COLS; col += 1) {
			const tile = MAZE[row][col];
			if (tile === ".") {
				pellets.add(tileKey(col, row));
			} else if (tile === "o") {
				powerPellets.add(tileKey(col, row));
			}
		}
	}

	pellets.delete(tileKey(PLAYER_START.col, PLAYER_START.row));
	return {
		pellets,
		powerPellets,
		pelletsRemaining: pellets.size + powerPellets.size,
	};
}

function createPlayer(): PlayerState {
	return {
		prevCol: PLAYER_START.col,
		prevRow: PLAYER_START.row,
		col: PLAYER_START.col,
		row: PLAYER_START.row,
		dir: null,
		nextDir: null,
		lastDir: "left",
		mouth: 0.22,
		mouthVelocity: 4.2,
	};
}

function createGhosts(mode: GhostMode, level: number): GhostState[] {
	const releaseScale = Math.max(0.45, 1 - (level - 1) * 0.12);
	return GHOST_CONFIG.map((ghost, index) => ({
		id: ghost.id,
		prevCol: ghost.col,
		prevRow: ghost.row,
		col: ghost.col,
		row: ghost.row,
		dir: ghost.dir,
		color: ghost.color,
		mode: index === 0 ? mode : "house",
		spawn: { col: ghost.col, row: ghost.row },
		scatterTarget: ghost.scatterTarget,
		releaseAt: index === 0 ? 0 : ghost.releaseAt * releaseScale,
		stepAcc: 0,
	}));
}

function createRuntimeState(level = 1, score = 0, lives = 3): RuntimeState {
	const { pellets, powerPellets, pelletsRemaining } = initialPellets();
	return {
		player: createPlayer(),
		ghosts: createGhosts("scatter", level),
		pellets,
		powerPellets,
		pelletsEaten: 0,
		pelletsRemaining,
		score,
		lives,
		level,
		phase: "ready",
		phaseTimer: 0,
		frightenedRemaining: 0,
		modeIndex: 0,
		modeElapsed: 0,
		roundTime: 0,
		ghostCombo: 0,
		playerStepAcc: 0,
		fruit: null,
		fruitsSpawned: 0,
		popups: [],
	};
}

function globalMode(state: RuntimeState): "scatter" | "chase" {
	const step =
		MODE_SCHEDULE[Math.min(state.modeIndex, MODE_SCHEDULE.length - 1)];
	return step.mode;
}

function resetPositionsAfterDeath(state: RuntimeState): void {
	state.player = createPlayer();
	state.ghosts = createGhosts(globalMode(state), state.level);
	state.phase = "ready";
	state.phaseTimer = 0;
	state.frightenedRemaining = 0;
	state.modeIndex = 0;
	state.modeElapsed = 0;
	state.roundTime = 0;
	state.ghostCombo = 0;
	state.playerStepAcc = 0;
	state.fruit = null;
}

function getGhostTarget(ghost: GhostState, state: RuntimeState): GridPoint {
	if (ghost.mode === "exiting") return HOUSE_EXIT_TARGET;
	if (ghost.mode === "eyes") return HOUSE_RETURN_TARGET;
	if (ghost.mode === "scatter") return ghost.scatterTarget;

	const player = state.player;
	const facing = DIRECTIONS[player.dir ?? player.lastDir];
	switch (ghost.id) {
		case "blinky":
			return { col: player.col, row: player.row };
		case "pinky":
			return {
				col: player.col + facing.dx * 4,
				row: player.row + facing.dy * 4,
			};
		case "inky":
			return {
				col: player.col + facing.dx * 2,
				row: player.row + facing.dy * 2,
			};
		case "clyde": {
			const dist =
				tunnelDistance(ghost.col, player.col) + Math.abs(ghost.row - player.row);
			return dist > 8
				? { col: player.col, row: player.row }
				: ghost.scatterTarget;
		}
	}
}

function chooseGhostDirection(
	ghost: GhostState,
	state: RuntimeState,
	reservedTiles: Set<string>,
): DirectionName {
	const options: DirectionName[] = [];
	for (const d of ["up", "left", "down", "right"] as const) {
		const next = movePoint({ col: ghost.col, row: ghost.row }, d);
		if (isPassableForGhost(next.col, next.row, ghost.mode)) {
			options.push(d);
		}
	}
	if (options.length === 0) return ghost.dir;

	const candidates =
		options.length > 1 && ghost.mode !== "exiting"
			? options.filter((d) => d !== OPPOSITE[ghost.dir])
			: options;

	if (ghost.mode === "frightened") {
		return (
			candidates[Math.floor(Math.random() * candidates.length)] ?? candidates[0]
		);
	}

	const target = getGhostTarget(ghost, state);
	let bestDir = candidates[0];
	let bestScore = Number.POSITIVE_INFINITY;

	for (const dir of candidates) {
		const next = movePoint({ col: ghost.col, row: ghost.row }, dir);
		const key = tileKey(next.col, next.row);
		if (
			ghost.mode !== "eyes" &&
			ghost.mode !== "exiting" &&
			reservedTiles.has(key) &&
			candidates.length > 1
		) {
			continue;
		}
		const dist2 =
			tunnelDistance(next.col, target.col) ** 2 + (next.row - target.row) ** 2;
		const tie = dir === ghost.dir ? -0.02 : 0;
		if (dist2 + tie < bestScore) {
			bestScore = dist2 + tie;
			bestDir = dir;
		}
	}

	return bestDir;
}

function buildMazeCache(
	width: number,
	height: number,
	dpr: number,
	metrics: BoardMetrics,
): HTMLCanvasElement {
	const cache = document.createElement("canvas");
	cache.width = Math.max(1, Math.round(width * dpr));
	cache.height = Math.max(1, Math.round(height * dpr));
	const ctx = cache.getContext("2d");
	if (!ctx) return cache;

	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	// DevBlog charcoal stage surround
	ctx.fillStyle = "#14171a";
	ctx.fillRect(0, 0, width, height);

	const { tileSize: ts, boardX, boardY, boardWidth, boardHeight } = metrics;

	// Crisp arcade maze cabinet well framed in DevBlog surface border
	ctx.fillStyle = "#0b0e14";
	ctx.strokeStyle = "#2e323a";
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.roundRect(boardX - 6, boardY - 6, boardWidth + 12, boardHeight + 12, 12);
	ctx.fill();
	ctx.stroke();

	// Connected neon-blue walls: dark navy interior + glowing cyan-blue boundary strokes only where a wall faces open space
	ctx.fillStyle = "#0c1e3e";
	for (let r = 0; r < ROWS; r += 1) {
		for (let c = 0; c < COLS; c += 1) {
			if (!isWall(c, r)) continue;
			ctx.fillRect(
				boardX + c * ts,
				boardY + r * ts,
				ts + 0.5,
				ts + 0.5,
			);
		}
	}

	const inset = Math.max(1.2, ts * 0.14);
	ctx.save();
	ctx.strokeStyle = "#38bdf8";
	ctx.lineWidth = Math.max(1.5, ts * 0.11);
	ctx.lineCap = "round";
	ctx.shadowColor = "rgba(56, 189, 248, 0.55)";
	ctx.shadowBlur = Math.max(3, ts * 0.25);

	ctx.beginPath();
	for (let r = 0; r < ROWS; r += 1) {
		for (let c = 0; c < COLS; c += 1) {
			if (!isWall(c, r)) continue;
			const x = boardX + c * ts;
			const y = boardY + r * ts;

			const openTop = r > 0 && !isWall(c, r - 1);
			const openBottom = r < ROWS - 1 && !isWall(c, r + 1);
			const openLeft = c > 0 && !isWall(c - 1, r);
			const openRight = c < COLS - 1 && !isWall(c + 1, r);

			if (openTop) {
				ctx.moveTo(x + (openLeft ? inset : 0), y + inset);
				ctx.lineTo(x + ts - (openRight ? inset : 0), y + inset);
			}
			if (openBottom) {
				ctx.moveTo(x + (openLeft ? inset : 0), y + ts - inset);
				ctx.lineTo(x + ts - (openRight ? inset : 0), y + ts - inset);
			}
			if (openLeft) {
				ctx.moveTo(x + inset, y + (openTop ? inset : 0));
				ctx.lineTo(x + inset, y + ts - (openBottom ? inset : 0));
			}
			if (openRight) {
				ctx.moveTo(x + ts - inset, y + (openTop ? inset : 0));
				ctx.lineTo(x + ts - inset, y + ts - (openBottom ? inset : 0));
			}
		}
	}
	ctx.stroke();

	// Outer maze crisp perimeter border (skipping tunnel row 13 on left & right)
	ctx.lineWidth = Math.max(1.8, ts * 0.12);
	ctx.strokeStyle = "#60a5fa";
	ctx.beginPath();
	// Top & bottom borders
	ctx.moveTo(boardX + inset, boardY + inset);
	ctx.lineTo(boardX + boardWidth - inset, boardY + inset);
	ctx.moveTo(boardX + inset, boardY + boardHeight - inset);
	ctx.lineTo(boardX + boardWidth - inset, boardY + boardHeight - inset);
	// Left border above & below tunnel
	ctx.moveTo(boardX + inset, boardY + inset);
	ctx.lineTo(boardX + inset, boardY + 13 * ts - inset);
	ctx.moveTo(boardX + inset, boardY + 14 * ts + inset);
	ctx.lineTo(boardX + inset, boardY + boardHeight - inset);
	// Right border above & below tunnel
	ctx.moveTo(boardX + boardWidth - inset, boardY + inset);
	ctx.lineTo(boardX + boardWidth - inset, boardY + 13 * ts - inset);
	ctx.moveTo(boardX + boardWidth - inset, boardY + 14 * ts + inset);
	ctx.lineTo(boardX + boardWidth - inset, boardY + boardHeight - inset);
	ctx.stroke();
	ctx.restore();

	// Pink glowing ghost-house gate ('=')
	ctx.save();
	ctx.strokeStyle = "#f472b6";
	ctx.lineWidth = Math.max(2, ts * 0.18);
	ctx.lineCap = "round";
	ctx.shadowColor = "rgba(244, 114, 182, 0.8)";
	ctx.shadowBlur = 6;
	for (let r = 0; r < ROWS; r += 1) {
		for (let c = 0; c < COLS; c += 1) {
			if (!isGate(c, r)) continue;
			const x = boardX + c * ts;
			const y = boardY + r * ts + ts * 0.5;
			ctx.beginPath();
			ctx.moveTo(x + 1, y);
			ctx.lineTo(x + ts - 1, y);
			ctx.stroke();
		}
	}
	ctx.restore();

	return cache;
}

function drawBonusFruit(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	ts: number,
	kind: BonusFruit["kind"],
): void {
	const r = ts * 0.34;
	ctx.save();
	if (kind === "cherry") {
		ctx.strokeStyle = "#4ade80";
		ctx.lineWidth = Math.max(1.2, ts * 0.08);
		ctx.beginPath();
		ctx.moveTo(x - r * 0.45, y + r * 0.15);
		ctx.quadraticCurveTo(x, y - r * 1.15, x + r * 0.3, y - r * 0.85);
		ctx.moveTo(x + r * 0.5, y + r * 0.25);
		ctx.quadraticCurveTo(x + r * 0.35, y - r * 0.65, x + r * 0.3, y - r * 0.85);
		ctx.stroke();

		ctx.fillStyle = "#ef4444";
		ctx.beginPath();
		ctx.arc(x - r * 0.45, y + r * 0.32, r * 0.55, 0, TAU);
		ctx.arc(x + r * 0.48, y + r * 0.42, r * 0.55, 0, TAU);
		ctx.fill();
	} else if (kind === "strawberry") {
		ctx.fillStyle = "#f43f5e";
		ctx.beginPath();
		ctx.moveTo(x, y + r * 0.95);
		ctx.quadraticCurveTo(x + r, y, x + r * 0.65, y - r * 0.5);
		ctx.lineTo(x - r * 0.65, y - r * 0.5);
		ctx.quadraticCurveTo(x - r, y, x, y + r * 0.95);
		ctx.fill();
		ctx.fillStyle = "#4ade80";
		ctx.fillRect(x - r * 0.5, y - r * 0.72, r, r * 0.3);
	} else if (kind === "orange") {
		ctx.fillStyle = "#fb923c";
		ctx.beginPath();
		ctx.arc(x, y + r * 0.08, r * 0.82, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#4ade80";
		ctx.beginPath();
		ctx.ellipse(x + r * 0.22, y - r * 0.75, r * 0.35, r * 0.18, -0.4, 0, TAU);
		ctx.fill();
	} else {
		ctx.fillStyle = "#22c55e";
		ctx.beginPath();
		ctx.arc(x, y + r * 0.1, r * 0.82, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#fde68a";
		ctx.beginPath();
		ctx.arc(x - r * 0.25, y - r * 0.15, r * 0.2, 0, TAU);
		ctx.fill();
	}
	ctx.restore();
}

function drawGhostSprite(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	ts: number,
	ghost: GhostState,
	frightenedRemaining: number,
	clock: number,
): void {
	const w = ts * 0.88;
	const h = ts * 0.88;
	const r = w * 0.5;
	const top = y - h * 0.48;
	const bottom = y + h * 0.46;

	const isFlashing =
		ghost.mode === "frightened" &&
		frightenedRemaining < 2 &&
		Math.floor(frightenedRemaining * 9) % 2 === 0;

	if (ghost.mode !== "eyes") {
		const bodyColor =
			ghost.mode === "frightened"
				? isFlashing
					? "#f8fafc"
					: "#2563eb"
				: ghost.color;

		ctx.save();
		ctx.fillStyle = bodyColor;
		ctx.beginPath();
		ctx.arc(x, top + r, r, Math.PI, 0, false);
		ctx.lineTo(x + r, bottom - h * 0.14);

		// Animated waving arcade skirt
		const waves = 3;
		const segW = w / waves;
		const wavePhase = Math.sin(clock * 14 + ghost.spawn.col) * h * 0.05;
		for (let i = waves - 1; i >= 0; i -= 1) {
			const sx = x - r + i * segW;
			const midX = sx + segW * 0.5;
			ctx.quadraticCurveTo(
				midX,
				bottom + (i % 2 === 0 ? wavePhase : -wavePhase) + h * 0.06,
				sx,
				bottom - h * 0.14,
			);
		}
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	// Eyes
	const eyeOffsetX = w * 0.19;
	const eyeY = y - h * 0.06;
	const shift = DIRECTIONS[ghost.dir];

	if (ghost.mode === "frightened") {
		const faceColor = isFlashing ? "#ef4444" : "#f8fafc";
		ctx.fillStyle = faceColor;
		ctx.beginPath();
		ctx.arc(x - eyeOffsetX, eyeY, w * 0.08, 0, TAU);
		ctx.arc(x + eyeOffsetX, eyeY, w * 0.08, 0, TAU);
		ctx.fill();

		// Squiggly frightened mouth
		ctx.strokeStyle = faceColor;
		ctx.lineWidth = Math.max(1, ts * 0.065);
		ctx.beginPath();
		const my = y + h * 0.18;
		ctx.moveTo(x - w * 0.28, my);
		ctx.lineTo(x - w * 0.14, my - h * 0.07);
		ctx.lineTo(x, my);
		ctx.lineTo(x + w * 0.14, my - h * 0.07);
		ctx.lineTo(x + w * 0.28, my);
		ctx.stroke();
		return;
	}

	const px = shift.dx * w * 0.07;
	const py = shift.dy * h * 0.07;
	ctx.fillStyle = "#ffffff";
	ctx.beginPath();
	ctx.ellipse(x - eyeOffsetX, eyeY, w * 0.14, h * 0.17, 0, 0, TAU);
	ctx.ellipse(x + eyeOffsetX, eyeY, w * 0.14, h * 0.17, 0, 0, TAU);
	ctx.fill();

	ctx.fillStyle = "#1d4ed8";
	ctx.beginPath();
	ctx.arc(x - eyeOffsetX + px, eyeY + py, w * 0.07, 0, TAU);
	ctx.arc(x + eyeOffsetX + px, eyeY + py, w * 0.07, 0, TAU);
	ctx.fill();
}

export default function Pacman() {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const mazeCacheRef = useRef<HTMLCanvasElement | null>(null);
	const metricsRef = useRef<BoardMetrics>({
		tileSize: 16,
		boardX: 0,
		boardY: 0,
		boardWidth: COLS * 16,
		boardHeight: ROWS * 16,
	});
	const viewportRef = useRef({ width: 400, height: 400, dpr: 1 });

	const bestRef = useRef(readBestScore());
	const soundRef = useRef(true);
	const pausedRef = useRef(false);
	const stateRef = useRef<RuntimeState>(createRuntimeState());

	const [soundOn, setSoundOn] = useState(true);
	const [hud, setHud] = useState<HudSnapshot>(() => ({
		score: 0,
		best: bestRef.current,
		lives: 3,
		level: 1,
		phase: "ready",
		paused: false,
		activeDir: null,
	}));

	const syncHud = useCallback(() => {
		const s = stateRef.current;
		if (s.score > bestRef.current) {
			bestRef.current = s.score;
			writeBestScore(s.score);
		}
		setHud({
			score: s.score,
			best: bestRef.current,
			lives: s.lives,
			level: s.level,
			phase: s.phase,
			paused: pausedRef.current,
			activeDir: s.player.nextDir ?? s.player.dir,
		});
	}, []);

	const steer = useCallback(
		(direction: DirectionName) => {
			const s = stateRef.current;
			if (s.phase === "gameOver") {
				stateRef.current = createRuntimeState(1, 0, 3);
				pausedRef.current = false;
				stateRef.current.player.nextDir = direction;
				syncHud();
				return;
			}
			if (s.phase === "dying" || s.phase === "levelClear") return;
			if (pausedRef.current) {
				pausedRef.current = false;
			}
			s.player.nextDir = direction;
			syncHud();
		},
		[syncHud],
	);

	const restartGame = useCallback(() => {
		stateRef.current = createRuntimeState(1, 0, 3);
		pausedRef.current = false;
		syncHud();
	}, [syncHud]);

	const togglePause = useCallback(() => {
		const s = stateRef.current;
		if (s.phase === "gameOver") {
			restartGame();
			return;
		}
		if (s.phase === "ready") {
			s.player.nextDir = s.player.lastDir;
			pausedRef.current = false;
			syncHud();
			return;
		}
		pausedRef.current = !pausedRef.current;
		syncHud();
	}, [restartGame, syncHud]);

	const toggleSound = useCallback(() => {
		soundRef.current = !soundRef.current;
		setSoundOn(soundRef.current);
	}, []);

	// Sync high-DPI canvas & rebuild static neon maze cache on resize
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		const syncSize = () => {
			const rect = stage.getBoundingClientRect();
			const cssW = Math.max(1, Math.floor(stage.clientWidth || rect.width));
			const cssH = Math.max(1, Math.floor(stage.clientHeight || rect.height));
			if (cssW < 2 || cssH < 2) return;

			const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
			const bufW = Math.round(cssW * dpr);
			const bufH = Math.round(cssH * dpr);

			if (canvas.width !== bufW || canvas.height !== bufH) {
				canvas.width = bufW;
				canvas.height = bufH;
			}
			canvas.style.width = "100%";
			canvas.style.height = "100%";

			const pad = cssW < 420 || cssH < 300 ? 6 : 12;
			const tileSize = Math.max(
				5,
				Math.min((cssW - pad * 2) / COLS, (cssH - pad * 2) / ROWS),
			);
			const boardWidth = tileSize * COLS;
			const boardHeight = tileSize * ROWS;
			const boardX = (cssW - boardWidth) * 0.5;
			const boardY = (cssH - boardHeight) * 0.5;

			viewportRef.current = { width: cssW, height: cssH, dpr };
			metricsRef.current = { tileSize, boardX, boardY, boardWidth, boardHeight };
			mazeCacheRef.current = buildMazeCache(cssW, cssH, dpr, metricsRef.current);
		};

		syncSize();
		const rafId = window.requestAnimationFrame(syncSize);
		const t1 = window.setTimeout(syncSize, 90);
		const t2 = window.setTimeout(syncSize, 260);

		const observer = new ResizeObserver(syncSize);
		observer.observe(stage);
		window.addEventListener("resize", syncSize);
		window.addEventListener("orientationchange", syncSize);
		window.visualViewport?.addEventListener("resize", syncSize);

		return () => {
			window.cancelAnimationFrame(rafId);
			window.clearTimeout(t1);
			window.clearTimeout(t2);
			observer.disconnect();
			window.removeEventListener("resize", syncSize);
			window.removeEventListener("orientationchange", syncSize);
			window.visualViewport?.removeEventListener("resize", syncSize);
		};
	}, []);

	// Focus stage on mount so Space/Arrows work immediately without triggering modal close button
	useEffect(() => {
		stageRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard controls
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement) {
				if (
					target.isContentEditable ||
					target.closest("input, textarea, select")
				) {
					return;
				}
				if (
					(event.code === "Space" || event.code === "Enter") &&
					target.closest("button, a")
				) {
					return;
				}
			}
			const key = event.key.toLowerCase();
			if (key === "arrowleft" || key === "a") {
				event.preventDefault();
				steer("left");
			} else if (key === "arrowright" || key === "d") {
				event.preventDefault();
				steer("right");
			} else if (key === "arrowup" || key === "w") {
				event.preventDefault();
				steer("up");
			} else if (key === "arrowdown" || key === "s") {
				event.preventDefault();
				steer("down");
			} else if ((key === "p" || event.code === "Space") && !event.repeat) {
				event.preventDefault();
				if (stateRef.current.phase === "gameOver") {
					restartGame();
				} else {
					togglePause();
				}
			} else if ((key === "r" || event.key === "Enter") && !event.repeat) {
				if (
					key === "r" ||
					stateRef.current.phase === "gameOver" ||
					stateRef.current.phase === "ready"
				) {
					event.preventDefault();
					if (stateRef.current.phase === "ready") {
						steer(stateRef.current.player.lastDir);
					} else {
						restartGame();
					}
				}
			}
		};

		window.addEventListener("keydown", onKeyDown, { passive: false });
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [restartGame, steer, togglePause]);

	// Main 60fps simulation + render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let clock = 0;

		const checkCollisions = (state: RuntimeState) => {
			for (const ghost of state.ghosts) {
				if (
					ghost.mode === "house" ||
					ghost.mode === "exiting" ||
					ghost.mode === "eyes"
				) {
					continue;
				}
				const sameTile =
					ghost.col === state.player.col && ghost.row === state.player.row;
				const swapped =
					ghost.col === state.player.prevCol &&
					ghost.row === state.player.prevRow &&
					state.player.col === ghost.prevCol &&
					state.player.row === ghost.prevRow;
				if (!sameTile && !swapped) continue;

				if (ghost.mode === "frightened") {
					const idx = Math.min(state.ghostCombo, GHOST_EAT_SCORES.length - 1);
					const pts = GHOST_EAT_SCORES[idx];
					state.score += pts;
					state.ghostCombo += 1;
					ghost.mode = "eyes";
					ghost.stepAcc = 0;
					state.popups.push({
						col: ghost.col,
						row: ghost.row,
						text: `+${pts}`,
						color: "#67e8f9",
						life: 0.9,
						maxLife: 0.9,
					});
					playEatGhostSound(soundRef.current);
					syncHud();
					continue;
				}

				// Pac-Man caught!
				state.lives -= 1;
				state.phase = "dying";
				state.phaseTimer = 0.85;
				state.player.dir = null;
				state.player.nextDir = null;
				playDeathSound(soundRef.current);
				syncHud();
				return true;
			}
			return false;
		};

		const stepPlayer = (state: RuntimeState) => {
			const { player } = state;

			if (player.nextDir) {
				const candidate = movePoint(
					{ col: player.col, row: player.row },
					player.nextDir,
				);
				if (isPassableForPlayer(candidate.col, candidate.row)) {
					player.dir = player.nextDir;
					player.lastDir = player.nextDir;
					if (state.phase === "ready") {
						state.phase = "playing";
						syncHud();
					}
				}
			}

			if (player.dir) {
				const ahead = movePoint({ col: player.col, row: player.row }, player.dir);
				if (!isPassableForPlayer(ahead.col, ahead.row)) {
					player.dir = null;
				}
			}

			if (!player.dir) {
				freezeEntity(player);
				return;
			}

			const next = movePoint({ col: player.col, row: player.row }, player.dir);
			beginEntityStep(player, next);
			player.lastDir = player.dir;
			if (state.phase === "ready") {
				state.phase = "playing";
				syncHud();
			}

			// Collect pellet / power pellet
			const key = tileKey(player.col, player.row);
			let scoreChanged = false;
			if (state.pellets.delete(key)) {
				state.score += 10;
				state.pelletsEaten += 1;
				state.pelletsRemaining -= 1;
				scoreChanged = true;
				playChompSound(soundRef.current);
			} else if (state.powerPellets.delete(key)) {
				state.score += 50;
				state.pelletsEaten += 1;
				state.pelletsRemaining -= 1;
				state.frightenedRemaining = frightenedDurationForLevel(state.level);
				state.ghostCombo = 0;
				scoreChanged = true;
				playPowerPelletSound(soundRef.current);

				for (const ghost of state.ghosts) {
					if (
						ghost.mode === "house" ||
						ghost.mode === "exiting" ||
						ghost.mode === "eyes"
					) {
						continue;
					}
					ghost.mode = "frightened";
					ghost.dir = OPPOSITE[ghost.dir];
				}
			}

			// Spawn bonus fruit at 55 & 135 pellets eaten
			if (
				!state.fruit &&
				((state.fruitsSpawned === 0 && state.pelletsEaten >= 55) ||
					(state.fruitsSpawned === 1 && state.pelletsEaten >= 135))
			) {
				const def = FRUITS[(state.level - 1) % FRUITS.length];
				state.fruit = {
					col: FRUIT_SPOT.col,
					row: FRUIT_SPOT.row,
					kind: def.kind,
					points: def.points,
					remaining: 10,
				};
				state.fruitsSpawned += 1;
			}

			// Collect bonus fruit
			if (
				state.fruit &&
				player.col === state.fruit.col &&
				player.row === state.fruit.row
			) {
				const pts = state.fruit.points;
				state.score += pts;
				state.popups.push({
					col: state.fruit.col,
					row: state.fruit.row,
					text: `+${pts}`,
					color: "#fde68a",
					life: 1.0,
					maxLife: 1.0,
				});
				state.fruit = null;
				scoreChanged = true;
				playFruitSound(soundRef.current);
			}

			if (state.pelletsRemaining <= 0) {
				state.phase = "levelClear";
				state.phaseTimer = 1.45;
				state.player.dir = null;
				state.player.nextDir = null;
				playLevelClearSound(soundRef.current);
				syncHud();
				return;
			}

			if (scoreChanged) {
				syncHud();
			}

			checkCollisions(state);
		};

		const stepSingleGhost = (
			ghost: GhostState,
			state: RuntimeState,
			reserved: Set<string>,
		) => {
			if (ghost.mode === "house") {
				freezeEntity(ghost);
				if (state.roundTime >= ghost.releaseAt) {
					ghost.mode = "exiting";
				}
				return;
			}

			if (
				ghost.mode === "exiting" &&
				ghost.col === HOUSE_EXIT_TARGET.col &&
				ghost.row === HOUSE_EXIT_TARGET.row
			) {
				ghost.mode =
					state.frightenedRemaining > 0 ? "frightened" : globalMode(state);
			}

			if (
				ghost.mode === "eyes" &&
				ghost.col === HOUSE_RETURN_TARGET.col &&
				ghost.row === HOUSE_RETURN_TARGET.row
			) {
				freezeEntity(ghost);
				ghost.mode = "house";
				ghost.releaseAt = state.roundTime + 1.2;
				return;
			}

			ghost.dir = chooseGhostDirection(ghost, state, reserved);
			const next = movePoint({ col: ghost.col, row: ghost.row }, ghost.dir);
			beginEntityStep(ghost, next);
			reserved.add(tileKey(next.col, next.row));
		};

		const updateSim = (dt: number) => {
			const state = stateRef.current;

			// Floating score popups always tick
			for (let i = state.popups.length - 1; i >= 0; i -= 1) {
				state.popups[i].life -= dt;
				if (state.popups[i].life <= 0) {
					state.popups.splice(i, 1);
				}
			}

			if (pausedRef.current) return;

			if (state.phase === "dying") {
				state.phaseTimer -= dt;
				if (state.phaseTimer <= 0) {
					if (state.lives <= 0) {
						state.phase = "gameOver";
					} else {
						resetPositionsAfterDeath(state);
					}
					syncHud();
				}
				return;
			}

			if (state.phase === "levelClear") {
				state.phaseTimer -= dt;
				if (state.phaseTimer <= 0) {
					const nextLevel = state.level + 1;
					stateRef.current = createRuntimeState(
						nextLevel,
						state.score + 500,
						Math.min(5, state.lives),
					);
					syncHud();
				}
				return;
			}

			if (state.phase === "gameOver") return;

			// Animate Pac-Man mouth
			state.player.mouth += state.player.mouthVelocity * dt;
			if (state.player.mouth > 0.92) {
				state.player.mouth = 0.92;
				state.player.mouthVelocity = -Math.abs(state.player.mouthVelocity);
			} else if (state.player.mouth < 0.12) {
				state.player.mouth = 0.12;
				state.player.mouthVelocity = Math.abs(state.player.mouthVelocity);
			}

			// Step player
			const pStep = playerStepSecondsForLevel(state.level);
			state.playerStepAcc += dt;
			while (state.playerStepAcc >= pStep) {
				stepPlayer(state);
				state.playerStepAcc -= pStep;
				if (state.phase !== "ready" && state.phase !== "playing") {
					return;
				}
			}

			if (state.phase !== "playing") return;

			// Mode timers & fruit lifetime
			state.roundTime += dt;
			state.modeElapsed += dt;

			if (state.fruit) {
				state.fruit.remaining -= dt;
				if (state.fruit.remaining <= 0) {
					state.fruit = null;
				}
			}

			if (state.frightenedRemaining > 0) {
				state.frightenedRemaining = Math.max(0, state.frightenedRemaining - dt);
				if (state.frightenedRemaining === 0) {
					state.ghostCombo = 0;
					const targetMode = globalMode(state);
					for (const g of state.ghosts) {
						if (g.mode === "frightened") {
							g.mode = targetMode;
						}
					}
				}
			}

			const scheduleStep =
				MODE_SCHEDULE[Math.min(state.modeIndex, MODE_SCHEDULE.length - 1)];
			if (state.modeElapsed >= scheduleStep.duration) {
				state.modeElapsed = 0;
				state.modeIndex = Math.min(
					state.modeIndex + 1,
					MODE_SCHEDULE.length - 1,
				);
				if (state.frightenedRemaining <= 0) {
					const nextMode = globalMode(state);
					for (const g of state.ghosts) {
						if (g.mode === "scatter" || g.mode === "chase") {
							g.mode = nextMode;
							g.dir = OPPOSITE[g.dir];
						}
					}
				}
			}

			// Step ghosts independently (so returning eyes sprint smoothly!)
			const reserved = new Set<string>();
			for (const g of state.ghosts) {
				reserved.add(tileKey(g.col, g.row));
			}

			for (const ghost of state.ghosts) {
				const gStep = ghostStepSecondsFor(ghost, state.level);
				ghost.stepAcc += dt;
				while (ghost.stepAcc >= gStep) {
					stepSingleGhost(ghost, state, reserved);
					ghost.stepAcc -= gStep;
					if (checkCollisions(state)) {
						return;
					}
				}
			}
		};

		const renderFrame = (now: number) => {
			const dt = Math.min(MAX_DELTA_SECONDS, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;
			clock += dt;

			updateSim(dt);

			const state = stateRef.current;
			const vp = viewportRef.current;
			const m = metricsRef.current;
			const ts = m.tileSize;

			ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

			// Static neon maze backdrop cache
			if (mazeCacheRef.current) {
				ctx.drawImage(mazeCacheRef.current, 0, 0, vp.width, vp.height);
			} else {
				ctx.fillStyle = "#14171a";
				ctx.fillRect(0, 0, vp.width, vp.height);
			}

			// Pellets & pulsing golden power pellets
			const pulse = 0.5 + 0.5 * Math.sin(clock * 7.5);
			const dotR = Math.max(1.4, ts * 0.12);
			const powerR = Math.max(3, ts * (0.27 + pulse * 0.08));

			ctx.fillStyle = "#fde68a";
			for (const key of state.pellets) {
				const comma = key.indexOf(",");
				const col = Number(key.slice(0, comma));
				const row = Number(key.slice(comma + 1));
				const x = m.boardX + (col + 0.5) * ts;
				const y = m.boardY + (row + 0.5) * ts;
				ctx.beginPath();
				ctx.arc(x, y, dotR, 0, TAU);
				ctx.fill();
			}

			ctx.save();
			ctx.fillStyle = "#fef08a";
			ctx.shadowColor = "rgba(250, 204, 21, 0.85)";
			ctx.shadowBlur = 8 + pulse * 6;
			for (const key of state.powerPellets) {
				const comma = key.indexOf(",");
				const col = Number(key.slice(0, comma));
				const row = Number(key.slice(comma + 1));
				const x = m.boardX + (col + 0.5) * ts;
				const y = m.boardY + (row + 0.5) * ts;
				ctx.beginPath();
				ctx.arc(x, y, powerR, 0, TAU);
				ctx.fill();
			}
			ctx.restore();

			// Bonus fruit
			if (state.fruit) {
				const fx = m.boardX + (state.fruit.col + 0.5) * ts;
				const fy = m.boardY + (state.fruit.row + 0.5) * ts;
				drawBonusFruit(ctx, fx, fy, ts, state.fruit.kind);
			}

			// Pac-Man
			const pStep = playerStepSecondsForLevel(state.level);
			const pProg =
				state.phase === "ready" || state.phase === "playing"
					? state.playerStepAcc / pStep
					: 1;
			const pPt = interpolatedPoint(state.player, pProg);
			const px = m.boardX + (pPt.col + 0.5) * ts;
			const py = m.boardY + (pPt.row + 0.5) * ts;
			const pr = ts * 0.44;
			const facingAngle = DIRECTIONS[state.player.dir ?? state.player.lastDir].angle;

			ctx.save();
			ctx.fillStyle = "#facc15";
			ctx.shadowColor = "rgba(250, 204, 21, 0.45)";
			ctx.shadowBlur = 8;
			if (state.phase === "dying") {
				const deathProgress = 1 - Math.max(0, state.phaseTimer / 0.85);
				const openHalf = Math.min(Math.PI * 0.98, 0.25 + deathProgress * Math.PI * 0.82);
				if (openHalf < Math.PI * 0.95) {
					ctx.beginPath();
					ctx.moveTo(px, py);
					ctx.arc(px, py, pr, facingAngle + openHalf, facingAngle + TAU - openHalf);
					ctx.closePath();
					ctx.fill();
				}
			} else {
				const mouthHalf = state.player.dir
					? state.player.mouth * 0.44
					: 0.16;
				ctx.beginPath();
				ctx.moveTo(px, py);
				ctx.arc(
					px,
					py,
					pr,
					facingAngle + mouthHalf,
					facingAngle + TAU - mouthHalf,
				);
				ctx.closePath();
				ctx.fill();
			}
			ctx.restore();

			// Ghosts
			if (state.phase !== "dying") {
				for (const ghost of state.ghosts) {
					const gStep = ghostStepSecondsFor(ghost, state.level);
					const gProg = state.phase === "playing" ? ghost.stepAcc / gStep : 1;
					const gPt = interpolatedPoint(ghost, gProg);
					const gx = m.boardX + (gPt.col + 0.5) * ts;
					let gy = m.boardY + (gPt.row + 0.5) * ts;
					if (ghost.mode === "house") {
						gy += Math.sin(clock * 6 + ghost.spawn.col) * ts * 0.12;
					}
					drawGhostSprite(
						ctx,
						gx,
						gy,
						ts,
						ghost,
						state.frightenedRemaining,
						clock,
					);
				}
			}

			// Floating score popups
			for (const pop of state.popups) {
				const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
				const x = m.boardX + (pop.col + 0.5) * ts;
				const y =
					m.boardY + (pop.row + 0.5) * ts - (1 - alpha) * ts * 0.9;
				ctx.save();
				ctx.globalAlpha = alpha;
				ctx.font = `700 ${Math.max(10, Math.round(ts * 0.65))}px ui-monospace, SFMono-Regular, monospace`;
				ctx.textAlign = "center";
				ctx.textBaseline = "middle";
				ctx.strokeStyle = "#020617";
				ctx.lineWidth = 3;
				ctx.strokeText(pop.text, x, y);
				ctx.fillStyle = pop.color;
				ctx.fillText(pop.text, x, y);
				ctx.restore();
			}

			// Subtle level-clear maze flash
			if (state.phase === "levelClear") {
				const flash = Math.floor(clock * 8) % 2 === 0 ? 0.16 : 0;
				if (flash > 0) {
					ctx.fillStyle = `rgba(186, 230, 253, ${flash})`;
					ctx.fillRect(m.boardX, m.boardY, m.boardWidth, m.boardHeight);
				}
			}

			rafId = window.requestAnimationFrame(renderFrame);
		};

		rafId = window.requestAnimationFrame(renderFrame);
		return () => window.cancelAnimationFrame(rafId);
	}, [syncHud]);

	// Continuous touch/mouse swipe steering on the canvas
	const swipeRef = useRef<{
		active: boolean;
		pointerId: number;
		originX: number;
		originY: number;
	}>({
		active: false,
		pointerId: -1,
		originX: 0,
		originY: 0,
	});

	const handleCanvasPointerDown = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		swipeRef.current = {
			active: true,
			pointerId: event.pointerId,
			originX: event.clientX,
			originY: event.clientY,
		};
	};

	const handleCanvasPointerMove = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		const sw = swipeRef.current;
		if (!sw.active || sw.pointerId !== event.pointerId) return;
		const dx = event.clientX - sw.originX;
		const dy = event.clientY - sw.originY;
		if (Math.hypot(dx, dy) < 18) return;

		if (Math.abs(dx) >= Math.abs(dy)) {
			steer(dx > 0 ? "right" : "left");
		} else {
			steer(dy > 0 ? "down" : "up");
		}
		// Reset anchor so continuous finger drags steer through turns smoothly
		sw.originX = event.clientX;
		sw.originY = event.clientY;
	};

	const handleCanvasPointerEnd = (
		event: React.PointerEvent<HTMLCanvasElement>,
	) => {
		if (swipeRef.current.pointerId === event.pointerId) {
			swipeRef.current.active = false;
			swipeRef.current.pointerId = -1;
		}
	};

	const showOverlay =
		hud.phase === "gameOver" ||
		hud.phase === "levelClear" ||
		(hud.paused && hud.phase === "playing");
	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const iconBtnClass = `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-zinc-800 bg-darkBg/80 text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[640px]:h-9 @[640px]:w-9 ${focusRing}`;

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top Arcade HUD bar */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[640px]:px-5 @[640px]:py-2.5">
				<div className="flex items-center justify-between gap-2">
					{/* Score, Best, Level & Lives */}
					<div className="flex min-w-0 items-center gap-3 text-xs tabular-nums @[520px]:gap-4">
						<span className="whitespace-nowrap text-zinc-400">
							Score{" "}
							<strong className="font-mono font-semibold text-wheat">
								{hud.score.toString().padStart(4, "0")}
							</strong>
						</span>

						<span className="hidden whitespace-nowrap text-zinc-400 @[460px]:inline">
							Best{" "}
							<strong className="font-mono font-semibold text-wheat">
								{hud.best.toString().padStart(4, "0")}
							</strong>
						</span>

						<span className="whitespace-nowrap text-zinc-400">
							Lv{" "}
							<strong className="font-mono font-semibold text-[#c8c0ff]">
								{hud.level}
							</strong>
						</span>

						{/* Mini Pac-Man life icons */}
						<div
							className="flex items-center gap-1"
							aria-label={`Lives remaining: ${Math.max(0, hud.lives)}`}
						>
							{Array.from({ length: Math.max(0, hud.lives) }).map((_, i) => (
								<svg
									key={`life-${i}`}
									viewBox="0 0 16 16"
									className="h-3.5 w-3.5 text-amber-400"
									aria-hidden="true"
								>
									<path
										fill="currentColor"
										d="M8 8 L14.5 4.2 A7 7 0 1 0 14.5 11.8 Z"
									/>
								</svg>
							))}
						</div>
					</div>

					{/* Subtle Ready prompt in desktop HUD center (avoids overlapping maze wall!) */}
					{hud.phase === "ready" && !hud.paused ? (
						<span className="hidden rounded-lg border border-zinc-800 bg-darkBg/80 px-2.5 py-1 text-xs font-medium text-zinc-300 @[840px]:inline-flex">
							Press a direction to start
						</span>
					) : null}

					{/* Playback & audio buttons */}
					<div className="flex shrink-0 items-center gap-1.5">
						<button
							type="button"
							aria-pressed={hud.paused}
							onClick={(e) => {
								e.currentTarget.blur();
								togglePause();
							}}
							aria-label={hud.paused ? "Resume game" : "Pause game"}
							title={hud.paused ? "Resume (Space)" : "Pause (Space)"}
							className={
								hud.paused
									? `inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border border-purpleContrast bg-purpleContrast text-white transition-colors hover:bg-purpleContrast/90 @[640px]:h-9 @[640px]:w-9 ${focusRing}`
									: iconBtnClass
							}
						>
							{hud.paused || hud.phase === "ready" ? (
								<FaPlay className="h-3 w-3" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3" aria-hidden="true" />
							)}
						</button>
						<button
							type="button"
							aria-pressed={soundOn}
							onClick={(e) => {
								e.currentTarget.blur();
								toggleSound();
							}}
							aria-label={soundOn ? "Mute sound" : "Enable sound"}
							title={soundOn ? "Mute sound" : "Enable sound"}
							className={iconBtnClass}
						>
							{soundOn ? (
								<FaVolumeHigh className="h-3.5 w-3.5" aria-hidden="true" />
							) : (
								<FaVolumeXmark
									className="h-3.5 w-3.5 text-zinc-500"
									aria-hidden="true"
								/>
							)}
						</button>
						<button
							type="button"
							onClick={(e) => {
								e.currentTarget.blur();
								restartGame();
							}}
							aria-label="Restart game"
							title="Restart (R)"
							className={iconBtnClass}
						>
							<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</div>
				</div>
			</div>

			{/* Main Maze Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-darkBg outline-none"
			>
				<canvas
					ref={canvasRef}
					onPointerDown={handleCanvasPointerDown}
					onPointerMove={handleCanvasPointerMove}
					onPointerUp={handleCanvasPointerEnd}
					onPointerCancel={handleCanvasPointerEnd}
					className="block h-full w-full touch-none"
				/>

				{/* Mobile READY prompt in empty space below maze */}
				{hud.phase === "ready" && !hud.paused ? (
					<div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center @[840px]:hidden">
						<span className="inline-flex items-center justify-center rounded-xl border border-zinc-700/80 bg-lessDarkBg/92 px-3.5 py-2 text-xs font-medium leading-none text-wheat shadow-lg backdrop-blur-sm">
							Swipe or tap D-pad to start
						</span>
					</div>
				) : null}

				{/* Pause / Level Clear / Game Over overlay */}
				{showOverlay ? (
					<div className="absolute inset-0 z-10 flex items-center justify-center bg-darkBg/70 px-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[272px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								{hud.phase === "gameOver"
									? "Game Over"
									: hud.phase === "levelClear"
										? `Level ${hud.level} Clear`
										: "Paused"}
							</h3>
							<p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
								{hud.phase === "levelClear"
									? "Bonus +500 · Loading next maze..."
									: `Score ${hud.score} · Best ${hud.best}`}
							</p>
							{hud.phase !== "levelClear" ? (
								<div className="mt-4 flex flex-col gap-2">
									{hud.phase === "playing" ? (
										<button
											type="button"
											onClick={togglePause}
											className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] ${focusRing}`}
										>
											<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
											<span>Resume</span>
										</button>
									) : null}
									<button
										type="button"
										onClick={restartGame}
										className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] px-4 text-sm transition-colors ${focusRing} ${
											hud.phase === "gameOver"
												? "bg-purpleContrast font-semibold text-white hover:bg-purpleContrast/90 active:scale-[0.99]"
												: "border border-zinc-700 bg-darkBg/80 font-medium text-wheat hover:border-zinc-500 hover:bg-greyBg"
										}`}
									>
										<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
										<span>
											{hud.phase === "gameOver" ? "Play Again" : "Restart"}
										</span>
									</button>
								</div>
							) : null}
						</div>
					</div>
				) : null}
			</div>

			{/* Touch D-Pad for mobile/tablet portrait */}
			<div className="shrink-0 @[1024px]:hidden">
				<div className="hidden flex-col items-center border-t border-zinc-800 bg-lessDarkBg/95 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] [@media(min-height:520px)]:flex">
					<div className="grid grid-cols-3 gap-1.5">
						<div />
						<button
							type="button"
							aria-label="Move up"
							onPointerDown={(e) => {
								e.preventDefault();
								steer("up");
							}}
							className={`inline-flex h-12 w-14 cursor-pointer items-center justify-center rounded-[10px] border transition-colors active:scale-95 ${focusRing} ${
								hud.activeDir === "up"
									? "border-purpleContrast/60 bg-purpleContrast/20 text-[#c8c0ff]"
									: "border-zinc-800 bg-darkBg/85 text-wheat hover:bg-greyBg"
							}`}
						>
							<FaArrowUp className="h-4 w-4" aria-hidden="true" />
						</button>
						<div />

						<button
							type="button"
							aria-label="Move left"
							onPointerDown={(e) => {
								e.preventDefault();
								steer("left");
							}}
							className={`inline-flex h-12 w-14 cursor-pointer items-center justify-center rounded-[10px] border transition-colors active:scale-95 ${focusRing} ${
								hud.activeDir === "left"
									? "border-purpleContrast/60 bg-purpleContrast/20 text-[#c8c0ff]"
									: "border-zinc-800 bg-darkBg/85 text-wheat hover:bg-greyBg"
							}`}
						>
							<FaArrowLeft className="h-4 w-4" aria-hidden="true" />
						</button>
						<button
							type="button"
							aria-label="Move down"
							onPointerDown={(e) => {
								e.preventDefault();
								steer("down");
							}}
							className={`inline-flex h-12 w-14 cursor-pointer items-center justify-center rounded-[10px] border transition-colors active:scale-95 ${focusRing} ${
								hud.activeDir === "down"
									? "border-purpleContrast/60 bg-purpleContrast/20 text-[#c8c0ff]"
									: "border-zinc-800 bg-darkBg/85 text-wheat hover:bg-greyBg"
							}`}
						>
							<FaArrowDown className="h-4 w-4" aria-hidden="true" />
						</button>
						<button
							type="button"
							aria-label="Move right"
							onPointerDown={(e) => {
								e.preventDefault();
								steer("right");
							}}
							className={`inline-flex h-12 w-14 cursor-pointer items-center justify-center rounded-[10px] border transition-colors active:scale-95 ${focusRing} ${
								hud.activeDir === "right"
									? "border-purpleContrast/60 bg-purpleContrast/20 text-[#c8c0ff]"
									: "border-zinc-800 bg-darkBg/85 text-wheat hover:bg-greyBg"
							}`}
						>
							<FaArrowRight className="h-4 w-4" aria-hidden="true" />
						</button>
					</div>
				</div>
			</div>

			{/* Quiet Desktop Shortcut Strip */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[1024px]:flex">
				<span className="font-mono text-zinc-300">WASD / Arrows</span>
				<span>move</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">Space</span>
				<span>pause</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">R</span>
				<span>restart</span>
			</div>
		</div>
	);
}
