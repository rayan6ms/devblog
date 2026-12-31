import { useEffect, useRef, useState } from "react";
import {
	FaArrowRotateRight,
	FaFlag,
	FaGaugeHigh,
	FaHandPointer,
	FaLightbulb,
	FaPause,
	FaPlay,
	FaRobot,
	FaSliders,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import { loadPhaserModule } from "../gameLoader";
import {
	bindPhaserResize,
	measureHostMetrics,
	type PhaserResizeHandle,
	type PhaserViewportMetrics,
} from "../phaserResize";

type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;
type PhaserScene = import("phaser").Scene;
type PhaserCanvasTexture = import("phaser").Textures.CanvasTexture;
type PhaserImage = import("phaser").GameObjects.Image;

type DifficultyKey = "beginner" | "intermediate" | "expert";
type PointerMode = "reveal" | "flag";
type LoadStatus = "loading" | "ready" | "error";
type GameStatus = "ready" | "playing" | "won" | "lost";

type Size = {
	width: number;
	height: number;
};

type ThemePalette = {
	background: string;
	panel: string;
	panelEdge: string;
	hidden: string;
	hiddenStroke: string;
	revealed: string;
	revealedEdge: string;
	accent: string;
	accentAlt: string;
	accentGlow: string;
	text: string;
	muted: string;
	flag: string;
	mine: string;
	mineGlow: string;
	numberColors: Record<number, string>;
};

type LevelConfig = {
	key: DifficultyKey;
	label: string;
	cols: number;
	rows: number;
	mines: number;
};

type RuntimeCell = {
	mine: boolean;
	revealed: boolean;
	flagged: boolean;
	adjacent: number;
};

type RuntimeGame = {
	level: LevelConfig;
	cells: RuntimeCell[];
	neighbors: number[][];
	state: GameStatus;
	paused: boolean;
	safeRevealed: number;
	flagsPlaced: number;
	startedAt: number | null;
	finishedAt: number | null;
	pauseStartedAt: number | null;
	pausedTotalMs: number;
	elapsedMs: number;
	explosion: number | null;
	solverFocus: number | null;
	solverLabel: string;
	solverRisk: number | null;
};

type Constraint = {
	cells: number[];
	need: number;
};

type SolverInsight = {
	safe: number[];
	mines: number[];
	target: number | null;
	targetRisk: number | null;
	label: string;
	probabilities: Map<number, number>;
};

type LayoutMetrics = {
	frameX: number;
	frameY: number;
	frameWidth: number;
	frameHeight: number;
	headerHeight: number;
	boardX: number;
	boardY: number;
	boardWidth: number;
	boardHeight: number;
	cellSize: number;
	boardRadius: number;
	pad: number;
};

type Surface = {
	width: number;
	height: number;
	dpr: number;
	canvas: HTMLCanvasElement;
	context: CanvasRenderingContext2D;
	texture: PhaserCanvasTexture;
	image: PhaserImage;
	textureKey: string;
};

type SettingsSnapshot = {
	difficulty: DifficultyKey;
	autoplay: boolean;
	solverDelayMs: number;
	pointerMode: PointerMode;
};

type UiState = {
	status: GameStatus;
	paused: boolean;
	minesLeft: number;
	elapsedSec: number;
	score: number;
	progress: number;
	solverLabel: string;
	solverRiskText: string;
	difficultyLabel: string;
	autoplay: boolean;
	pointerMode: PointerMode;
};

type SceneControls = {
	reset: () => void;
	solverStep: () => void;
	togglePause: () => void;
};

type CurrentRef<T> = {
	current: T;
};

type Bridge = {
	settingsRef: CurrentRef<SettingsSnapshot>;
	controlsRef: CurrentRef<SceneControls | null>;
	onUiState: (state: UiState) => void;
};

const FONT_STACK =
	'"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, sans-serif';

const DIFFICULTIES: Record<DifficultyKey, LevelConfig> = {
	beginner: { key: "beginner", label: "Beginner", cols: 9, rows: 9, mines: 10 },
	intermediate: {
		key: "intermediate",
		label: "Intermediate",
		cols: 16,
		rows: 16,
		mines: 40,
	},
	expert: { key: "expert", label: "Expert", cols: 30, rows: 16, mines: 99 },
};

const DIFFICULTY_ORDER: DifficultyKey[] = [
	"beginner",
	"intermediate",
	"expert",
];

const SPEED_OPTIONS = [
	{ label: "Slow", delayMs: 850 },
	{ label: "Normal", delayMs: 420 },
	{ label: "Fast", delayMs: 160 },
] as const;

const EMPTY_UI_STATE: UiState = {
	status: "ready",
	paused: false,
	minesLeft: DIFFICULTIES.intermediate.mines,
	elapsedSec: 0,
	score: 0,
	progress: 0,
	solverLabel: "Opening ready",
	solverRiskText: "0%",
	difficultyLabel: DIFFICULTIES.intermediate.label,
	autoplay: false,
	pointerMode: "reveal",
};

const DEVBLOG_THEME: ThemePalette = {
	background: "#14171a",
	panel: "#1b1e23",
	panelEdge: "#2e323a",
	hidden: "#2c313d",
	hiddenStroke: "#3c4354",
	revealed: "#16191f",
	revealedEdge: "#232730",
	accent: "#a99bff",
	accentAlt: "#7c66ff",
	accentGlow: "#674ff8",
	text: "#ede7da",
	muted: "#a5a7ae",
	flag: "#f43f5e",
	mine: "#fb7185",
	mineGlow: "rgba(244, 63, 94, 0.22)",
	numberColors: {
		1: "#60a5fa",
		2: "#4ade80",
		3: "#fb7185",
		4: "#c084fc",
		5: "#fbbf24",
		6: "#2dd4bf",
		7: "#ede7da",
		8: "#a1a1aa",
	},
};

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function createNeighbors(cols: number, rows: number) {
	const neighbors: number[][] = Array.from({ length: cols * rows }, () => []);

	for (let row = 0; row < rows; row += 1) {
		for (let col = 0; col < cols; col += 1) {
			const index = row * cols + col;
			for (let dy = -1; dy <= 1; dy += 1) {
				for (let dx = -1; dx <= 1; dx += 1) {
					if (dx === 0 && dy === 0) continue;
					const nextRow = row + dy;
					const nextCol = col + dx;
					if (nextRow < 0 || nextRow >= rows || nextCol < 0 || nextCol >= cols) {
						continue;
					}
					neighbors[index].push(nextRow * cols + nextCol);
				}
			}
		}
	}

	return neighbors;
}

function createRuntime(level: LevelConfig): RuntimeGame {
	return {
		level,
		cells: Array.from({ length: level.cols * level.rows }, () => ({
			mine: false,
			revealed: false,
			flagged: false,
			adjacent: 0,
		})),
		neighbors: createNeighbors(level.cols, level.rows),
		state: "ready",
		paused: false,
		safeRevealed: 0,
		flagsPlaced: 0,
		startedAt: null,
		finishedAt: null,
		pauseStartedAt: null,
		pausedTotalMs: 0,
		elapsedMs: 0,
		explosion: null,
		solverFocus: Math.floor((level.rows / 2)) * level.cols + Math.floor(level.cols / 2),
		solverLabel: "Opening move",
		solverRisk: 0,
	};
}

function resetRuntime(runtime: RuntimeGame, level: LevelConfig) {
	const fresh = createRuntime(level);
	runtime.level = fresh.level;
	runtime.cells = fresh.cells;
	runtime.neighbors = fresh.neighbors;
	runtime.state = fresh.state;
	runtime.paused = fresh.paused;
	runtime.safeRevealed = fresh.safeRevealed;
	runtime.flagsPlaced = fresh.flagsPlaced;
	runtime.startedAt = fresh.startedAt;
	runtime.finishedAt = fresh.finishedAt;
	runtime.pauseStartedAt = fresh.pauseStartedAt;
	runtime.pausedTotalMs = fresh.pausedTotalMs;
	runtime.elapsedMs = fresh.elapsedMs;
	runtime.explosion = fresh.explosion;
	runtime.solverFocus = fresh.solverFocus;
	runtime.solverLabel = fresh.solverLabel;
	runtime.solverRisk = fresh.solverRisk;
}

function seededShuffle(values: number[]) {
	for (let index = values.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.floor(Math.random() * (index + 1));
		[values[index], values[swapIndex]] = [values[swapIndex], values[index]];
	}
	return values;
}

function placeMines(runtime: RuntimeGame, startIndex: number) {
	const safeZone = new Set<number>([startIndex, ...runtime.neighbors[startIndex]]);
	const candidates = new Set<number>();

	for (let index = 0; index < runtime.cells.length; index += 1) {
		if (safeZone.has(index)) continue;
		candidates.add(index);
	}

	if (candidates.size < runtime.level.mines) {
		for (let index = 0; index < runtime.cells.length; index += 1) {
			if (index !== startIndex) candidates.add(index);
		}
	}

	const shuffled = seededShuffle(Array.from(candidates));

	for (let mine = 0; mine < runtime.level.mines; mine += 1) {
		runtime.cells[shuffled[mine]].mine = true;
	}

	for (let index = 0; index < runtime.cells.length; index += 1) {
		const cell = runtime.cells[index];
		if (cell.mine) {
			cell.adjacent = -1;
			continue;
		}
		let adjacent = 0;
		for (const neighbor of runtime.neighbors[index]) {
			if (runtime.cells[neighbor].mine) adjacent += 1;
		}
		cell.adjacent = adjacent;
	}
}

function ensureStarted(runtime: RuntimeGame, index: number, now: number) {
	if (runtime.startedAt !== null) return;
	placeMines(runtime, index);
	runtime.startedAt = now;
	runtime.state = "playing";
	runtime.paused = false;
	runtime.pauseStartedAt = null;
	runtime.pausedTotalMs = 0;
}

function finalizeWin(runtime: RuntimeGame, now: number) {
	runtime.state = "won";
	runtime.paused = false;
	runtime.finishedAt = now;
	runtime.pauseStartedAt = null;
	runtime.elapsedMs =
		runtime.startedAt === null ? 0 : now - runtime.startedAt - runtime.pausedTotalMs;

	for (const cell of runtime.cells) {
		if (cell.mine && !cell.flagged) {
			cell.flagged = true;
		}
	}

	runtime.flagsPlaced = runtime.level.mines;
}

function checkWin(runtime: RuntimeGame, now: number) {
	if (runtime.state === "lost") return;
	const safeCells = runtime.cells.length - runtime.level.mines;
	if (runtime.safeRevealed >= safeCells) {
		finalizeWin(runtime, now);
	}
}

function revealIndex(runtime: RuntimeGame, index: number, now: number) {
	const startCell = runtime.cells[index];
	if (
		startCell.revealed ||
		startCell.flagged ||
		runtime.state === "won" ||
		runtime.state === "lost" ||
		runtime.paused
	) {
		return false;
	}

	ensureStarted(runtime, index, now);

	const queue = [index];
	let changed = false;

	while (queue.length > 0) {
		const current = queue.pop();
		if (current === undefined) continue;
		const cell = runtime.cells[current];

		if (cell.revealed || cell.flagged) continue;
		cell.revealed = true;
		changed = true;

		if (cell.mine) {
			runtime.state = "lost";
			runtime.paused = false;
			runtime.finishedAt = now;
			runtime.pauseStartedAt = null;
			runtime.elapsedMs =
				runtime.startedAt === null ? 0 : now - runtime.startedAt - runtime.pausedTotalMs;
			runtime.explosion = current;
			return true;
		}

		runtime.safeRevealed += 1;
		if (cell.adjacent === 0) {
			for (const neighbor of runtime.neighbors[current]) {
				const nextCell = runtime.cells[neighbor];
				if (!nextCell.revealed && !nextCell.flagged && !nextCell.mine) {
					queue.push(neighbor);
				}
			}
		}
	}

	checkWin(runtime, now);
	return changed;
}

function toggleFlag(runtime: RuntimeGame, index: number) {
	const cell = runtime.cells[index];
	if (
		cell.revealed ||
		runtime.state === "won" ||
		runtime.state === "lost" ||
		runtime.paused
	) {
		return false;
	}
	cell.flagged = !cell.flagged;
	runtime.flagsPlaced += cell.flagged ? 1 : -1;
	return true;
}

function chordIndex(runtime: RuntimeGame, index: number, now: number) {
	const cell = runtime.cells[index];
	if (
		!cell.revealed ||
		cell.adjacent <= 0 ||
		runtime.state === "won" ||
		runtime.state === "lost" ||
		runtime.paused
	) {
		return false;
	}

	let flagged = 0;
	const hidden: number[] = [];

	for (const neighbor of runtime.neighbors[index]) {
		const nextCell = runtime.cells[neighbor];
		if (nextCell.flagged) flagged += 1;
		else if (!nextCell.revealed) hidden.push(neighbor);
	}

	if (flagged !== cell.adjacent) return false;

	let changed = false;
	for (const neighbor of hidden) {
		changed = revealIndex(runtime, neighbor, now) || changed;
		if (runtime.explosion !== null) return true;
	}
	return changed;
}

function updateElapsed(runtime: RuntimeGame, now: number) {
	if (runtime.startedAt === null) {
		runtime.elapsedMs = 0;
		return false;
	}
	const nextElapsed =
		runtime.finishedAt !== null
			? runtime.finishedAt - runtime.startedAt - runtime.pausedTotalMs
			: runtime.paused && runtime.pauseStartedAt !== null
				? runtime.pauseStartedAt - runtime.startedAt - runtime.pausedTotalMs
				: now - runtime.startedAt - runtime.pausedTotalMs;
	if (nextElapsed === runtime.elapsedMs) return false;
	runtime.elapsedMs = nextElapsed;
	return true;
}

function togglePause(runtime: RuntimeGame, now: number) {
	if (runtime.startedAt === null || runtime.state === "won" || runtime.state === "lost") {
		return false;
	}

	if (runtime.paused) {
		runtime.paused = false;
		runtime.pausedTotalMs += now - (runtime.pauseStartedAt ?? now);
		runtime.pauseStartedAt = null;
		updateElapsed(runtime, now);
		return true;
	}

	runtime.paused = true;
	runtime.pauseStartedAt = now;
	updateElapsed(runtime, now);
	return true;
}

function buildConstraints(runtime: RuntimeGame) {
	const constraints: Constraint[] = [];
	const seen = new Set<string>();

	for (let index = 0; index < runtime.cells.length; index += 1) {
		const cell = runtime.cells[index];
		if (!cell.revealed || cell.adjacent <= 0) continue;

		let flagged = 0;
		const frontier: number[] = [];

		for (const neighbor of runtime.neighbors[index]) {
			const nextCell = runtime.cells[neighbor];
			if (nextCell.flagged) flagged += 1;
			else if (!nextCell.revealed) frontier.push(neighbor);
		}

		if (frontier.length === 0) continue;
		const need = cell.adjacent - flagged;
		if (need < 0 || need > frontier.length) continue;
		frontier.sort((left, right) => left - right);
		const key = `${need}|${frontier.join(",")}`;
		if (seen.has(key)) continue;
		seen.add(key);
		constraints.push({ cells: frontier, need });
	}

	return constraints;
}

function collectDeterministic(runtime: RuntimeGame) {
	const safe = new Set<number>();
	const mines = new Set<number>();

	for (let index = 0; index < runtime.cells.length; index += 1) {
		const cell = runtime.cells[index];
		if (!cell.revealed || cell.adjacent <= 0) continue;

		let flagged = 0;
		const hidden: number[] = [];

		for (const neighbor of runtime.neighbors[index]) {
			const nextCell = runtime.cells[neighbor];
			if (nextCell.flagged) flagged += 1;
			else if (!nextCell.revealed) hidden.push(neighbor);
		}

		if (hidden.length === 0) continue;
		if (flagged === cell.adjacent) {
			for (const neighbor of hidden) safe.add(neighbor);
		} else if (flagged + hidden.length === cell.adjacent) {
			for (const neighbor of hidden) mines.add(neighbor);
		}
	}

	return {
		safe: Array.from(safe),
		mines: Array.from(mines),
	};
}

function isSubset(source: number[], target: number[]) {
	let sourceIndex = 0;
	let targetIndex = 0;

	while (sourceIndex < source.length && targetIndex < target.length) {
		if (source[sourceIndex] === target[targetIndex]) {
			sourceIndex += 1;
			targetIndex += 1;
			continue;
		}
		if (source[sourceIndex] > target[targetIndex]) {
			targetIndex += 1;
			continue;
		}
		return false;
	}

	return sourceIndex === source.length;
}

function subtractSorted(from: number[], values: number[]) {
	const result: number[] = [];
	let fromIndex = 0;
	let valueIndex = 0;

	while (fromIndex < from.length) {
		if (valueIndex >= values.length || from[fromIndex] < values[valueIndex]) {
			result.push(from[fromIndex]);
			fromIndex += 1;
			continue;
		}
		if (from[fromIndex] === values[valueIndex]) {
			fromIndex += 1;
			valueIndex += 1;
			continue;
		}
		valueIndex += 1;
	}

	return result;
}

function collectSubsetInferences(constraints: Constraint[]) {
	const safe = new Set<number>();
	const mines = new Set<number>();

	for (let leftIndex = 0; leftIndex < constraints.length; leftIndex += 1) {
		const left = constraints[leftIndex];
		for (let rightIndex = 0; rightIndex < constraints.length; rightIndex += 1) {
			if (leftIndex === rightIndex) continue;
			const right = constraints[rightIndex];
			if (left.cells.length >= right.cells.length) continue;
			if (!isSubset(left.cells, right.cells)) continue;

			const delta = subtractSorted(right.cells, left.cells);
			if (delta.length === 0) continue;

			if (left.need === right.need) {
				for (const cell of delta) safe.add(cell);
			}

			if (right.need - left.need === delta.length) {
				for (const cell of delta) mines.add(cell);
			}
		}
	}

	return {
		safe: Array.from(safe),
		mines: Array.from(mines),
	};
}

function enumerateComponent(variables: number[], constraints: Constraint[]) {
	const probabilities = new Map<number, number>();
	const variableToLocal = new Map<number, number>();
	const variableDegrees = Array.from({ length: variables.length }, () => 0);
	variables.forEach((variable, index) => variableToLocal.set(variable, index));

	const localConstraints = constraints.map((constraint) => ({
		cells: constraint.cells
			.map((cell) => variableToLocal.get(cell))
			.filter((value): value is number => value !== undefined),
		need: constraint.need,
	}));

	for (const constraint of localConstraints) {
		for (const cell of constraint.cells) {
			variableDegrees[cell] += 1;
		}
	}

	const order = variables
		.map((_, index) => index)
		.sort((left, right) => variableDegrees[right] - variableDegrees[left]);

	const constraintRefsByVariable: number[][] = Array.from(
		{ length: variables.length },
		() => [],
	);

	localConstraints.forEach((constraint, constraintIndex) => {
		for (const cell of constraint.cells) {
			constraintRefsByVariable[cell].push(constraintIndex);
		}
	});

	const needLeft = localConstraints.map((constraint) => constraint.need);
	const remaining = localConstraints.map((constraint) => constraint.cells.length);
	const assignment = new Int8Array(variables.length).fill(-1);
	const tally = new Float64Array(variables.length);
	let worlds = 0;

	function recurse(position: number) {
		if (position >= order.length) {
			for (const need of needLeft) {
				if (need !== 0) return;
			}
			worlds += 1;
			for (let index = 0; index < assignment.length; index += 1) {
				if (assignment[index] === 1) tally[index] += 1;
			}
			return;
		}

		const variable = order[position];
		const relatedConstraints = constraintRefsByVariable[variable];

		for (const value of [0, 1]) {
			let valid = true;
			for (const constraintIndex of relatedConstraints) {
				remaining[constraintIndex] -= 1;
				if (value === 1) needLeft[constraintIndex] -= 1;
				if (
					needLeft[constraintIndex] < 0 ||
					needLeft[constraintIndex] > remaining[constraintIndex]
				) {
					valid = false;
				}
			}

			assignment[variable] = value;
			if (valid) recurse(position + 1);

			for (const constraintIndex of relatedConstraints) {
				if (value === 1) needLeft[constraintIndex] += 1;
				remaining[constraintIndex] += 1;
			}
			assignment[variable] = -1;
		}
	}

	recurse(0);

	if (worlds === 0) {
		return {
			worlds,
			probabilities,
		};
	}

	for (let index = 0; index < variables.length; index += 1) {
		probabilities.set(variables[index], tally[index] / worlds);
	}

	return {
		worlds,
		probabilities,
	};
}

function solveProbabilities(constraints: Constraint[]) {
	const frontier = new Set<number>();
	for (const constraint of constraints) {
		for (const cell of constraint.cells) frontier.add(cell);
	}

	const frontierList = Array.from(frontier);
	const constraintRefsByCell = new Map<number, number[]>();
	constraints.forEach((constraint, constraintIndex) => {
		for (const cell of constraint.cells) {
			const existing = constraintRefsByCell.get(cell);
			if (existing) existing.push(constraintIndex);
			else constraintRefsByCell.set(cell, [constraintIndex]);
		}
	});

	const probabilities = new Map<number, number>();
	const solved = new Set<number>();
	const visitedCells = new Set<number>();
	const visitedConstraints = new Set<number>();
	const maxExactVariables = 18;

	for (const root of frontierList) {
		if (visitedCells.has(root)) continue;

		const variableQueue = [root];
		const componentVariables: number[] = [];
		const componentConstraintIndices = new Set<number>();
		visitedCells.add(root);

		while (variableQueue.length > 0) {
			const cell = variableQueue.pop();
			if (cell === undefined) continue;
			componentVariables.push(cell);

			for (const constraintIndex of constraintRefsByCell.get(cell) ?? []) {
				if (!visitedConstraints.has(constraintIndex)) {
					visitedConstraints.add(constraintIndex);
				}
				componentConstraintIndices.add(constraintIndex);
				for (const relatedCell of constraints[constraintIndex].cells) {
					if (visitedCells.has(relatedCell)) continue;
					visitedCells.add(relatedCell);
					variableQueue.push(relatedCell);
				}
			}
		}

		if (componentVariables.length > maxExactVariables) {
			continue;
		}

		const componentConstraints = Array.from(componentConstraintIndices).map(
			(index) => constraints[index],
		);
		const result = enumerateComponent(componentVariables, componentConstraints);
		if (result.worlds === 0) continue;

		for (const [cell, probability] of result.probabilities) {
			probabilities.set(cell, probability);
			solved.add(cell);
		}
	}

	return {
		frontier: frontierList,
		probabilities,
		solved,
	};
}

function heuristicProbabilityMap(
	runtime: RuntimeGame,
	constraints: Constraint[],
	probabilities: Map<number, number>,
) {
	const frontierSet = new Set<number>();
	const mineBudget = runtime.level.mines - runtime.flagsPlaced;

	for (const constraint of constraints) {
		for (const cell of constraint.cells) frontierSet.add(cell);
	}

	for (const cell of frontierSet) {
		if (probabilities.has(cell)) continue;

		let weightedTotal = 0;
		let weightSum = 0;

		for (const constraint of constraints) {
			if (!constraint.cells.includes(cell)) continue;
			const density = constraint.need / constraint.cells.length;
			const weight = 1 + Math.max(0, 6 - constraint.cells.length) * 0.18;
			weightedTotal += density * weight;
			weightSum += weight;
		}

		if (weightSum > 0) {
			probabilities.set(cell, clamp(weightedTotal / weightSum, 0, 1));
		}
	}

	let expectedFrontierMines = 0;
	for (const cell of frontierSet) {
		expectedFrontierMines += probabilities.get(cell) ?? 0;
	}

	const hiddenOutside = runtime.cells.reduce((count, cell, index) => {
		if (cell.revealed || cell.flagged || frontierSet.has(index)) return count;
		return count + 1;
	}, 0);

	const outsideRisk =
		hiddenOutside > 0
			? clamp((mineBudget - expectedFrontierMines) / hiddenOutside, 0, 1)
			: 1;

	return {
		probabilities,
		frontier: frontierSet,
		outsideRisk,
	};
}

function chooseBestTarget(
	runtime: RuntimeGame,
	probabilities: Map<number, number>,
	frontier: Set<number>,
	outsideRisk: number,
) {
	const centerColumn = (runtime.level.cols - 1) / 2;
	const centerRow = (runtime.level.rows - 1) / 2;
	let bestIndex: number | null = null;
	let bestRisk = Number.POSITIVE_INFINITY;
	let bestScore = Number.NEGATIVE_INFINITY;

	for (let index = 0; index < runtime.cells.length; index += 1) {
		const cell = runtime.cells[index];
		if (cell.revealed || cell.flagged) continue;

		const row = Math.floor(index / runtime.level.cols);
		const col = index % runtime.level.cols;
		const probability = frontier.has(index)
			? probabilities.get(index) ?? outsideRisk
			: outsideRisk;
		let pressure = 0;
		let frontierDegree = 0;

		for (const neighbor of runtime.neighbors[index]) {
			const neighborCell = runtime.cells[neighbor];
			if (neighborCell.revealed && neighborCell.adjacent > 0) frontierDegree += 1;
			if (!neighborCell.revealed && !neighborCell.flagged) pressure += 1;
		}

		const centrality =
			1 -
			(Math.abs(col - centerColumn) / Math.max(1, centerColumn + 0.5) +
				Math.abs(row - centerRow) / Math.max(1, centerRow + 0.5)) /
				2;
		const score = frontierDegree * 1.5 + pressure * 0.18 + centrality * 0.9;

		if (
			probability < bestRisk - 0.0001 ||
			(Math.abs(probability - bestRisk) < 0.0001 && score > bestScore)
		) {
			bestIndex = index;
			bestRisk = probability;
			bestScore = score;
		}
	}

	return {
		index: bestIndex,
		risk: Number.isFinite(bestRisk) ? bestRisk : null,
	};
}

function analyzeRuntime(runtime: RuntimeGame): SolverInsight {
	if (runtime.state === "won") {
		return {
			safe: [],
			mines: [],
			target: null,
			targetRisk: null,
			label: "Board cleared",
			probabilities: new Map(),
		};
	}

	if (runtime.state === "lost") {
		return {
			safe: [],
			mines: [],
			target: null,
			targetRisk: null,
			label: "Board exploded",
			probabilities: new Map(),
		};
	}

	if (runtime.startedAt === null) {
		const opening =
			Math.floor(runtime.level.rows / 2) * runtime.level.cols +
			Math.floor(runtime.level.cols / 2);
		return {
			safe: [],
			mines: [],
			target: opening,
			targetRisk: 0,
			label: "Center opening",
			probabilities: new Map([[opening, 0]]),
		};
	}

	const deterministic = collectDeterministic(runtime);
	if (deterministic.safe.length > 0 || deterministic.mines.length > 0) {
		return {
			safe: deterministic.safe,
			mines: deterministic.mines,
			target: deterministic.safe[0] ?? deterministic.mines[0] ?? null,
			targetRisk: deterministic.safe.length > 0 ? 0 : 1,
			label: "Deterministic sweep",
			probabilities: new Map(),
		};
	}

	const constraints = buildConstraints(runtime);
	const subset = collectSubsetInferences(constraints);
	if (subset.safe.length > 0 || subset.mines.length > 0) {
		return {
			safe: subset.safe,
			mines: subset.mines,
			target: subset.safe[0] ?? subset.mines[0] ?? null,
			targetRisk: subset.safe.length > 0 ? 0 : 1,
			label: "Subset inference",
			probabilities: new Map(),
		};
	}

	if (constraints.length === 0) {
		const hidden = runtime.cells.findIndex((cell) => !cell.revealed && !cell.flagged);
		return {
			safe: [],
			mines: [],
			target: hidden >= 0 ? hidden : null,
			targetRisk:
				hidden >= 0
					? clamp(
							(runtime.level.mines - runtime.flagsPlaced) /
								Math.max(1, runtime.cells.filter((cell) => !cell.revealed && !cell.flagged).length),
							0,
							1,
						)
					: null,
			label: "Open field search",
			probabilities: new Map(),
		};
	}

	const exact = solveProbabilities(constraints);
	const exactSafe: number[] = [];
	const exactMines: number[] = [];

	for (const [cell, probability] of exact.probabilities) {
		if (probability <= 0) exactSafe.push(cell);
		else if (probability >= 1) exactMines.push(cell);
	}

	if (exactSafe.length > 0 || exactMines.length > 0) {
		return {
			safe: exactSafe,
			mines: exactMines,
			target: exactSafe[0] ?? exactMines[0] ?? null,
			targetRisk: exactSafe.length > 0 ? 0 : 1,
			label: "Exact frontier search",
			probabilities: exact.probabilities,
		};
	}

	const heuristic = heuristicProbabilityMap(runtime, constraints, exact.probabilities);
	const best = chooseBestTarget(
		runtime,
		heuristic.probabilities,
		heuristic.frontier,
		heuristic.outsideRisk,
	);

	return {
		safe: [],
		mines: [],
		target: best.index,
		targetRisk: best.risk,
		label:
			exact.solved.size > 0
				? "Exact risk model"
				: heuristic.frontier.size > 0
					? "Probability-guided guess"
					: "Density guess",
		probabilities: heuristic.probabilities,
	};
}

function refreshSolverPreview(runtime: RuntimeGame) {
	const insight = analyzeRuntime(runtime);
	runtime.solverFocus = insight.target;
	runtime.solverLabel = insight.label;
	runtime.solverRisk = insight.targetRisk;
	return insight;
}

function applySolverMove(runtime: RuntimeGame, now: number, singleStep = false) {
	if (runtime.state === "won" || runtime.state === "lost" || runtime.paused) return false;

	let insight = refreshSolverPreview(runtime);
	let changed = false;
	const batchLimit = singleStep ? 1 : 16;
	let applied = 0;

	if (insight.mines.length > 0 || insight.safe.length > 0) {
		for (const mine of insight.mines) {
			if (applied >= batchLimit) break;
			changed = toggleFlag(runtime, mine) || changed;
			applied += 1;
		}

		for (const safe of insight.safe) {
			if (applied >= batchLimit) break;
			changed = revealIndex(runtime, safe, now) || changed;
			applied += 1;
			if (runtime.explosion !== null) break;
		}

		refreshSolverPreview(runtime);
		return changed;
	}

	if (insight.target !== null) {
		changed = revealIndex(runtime, insight.target, now) || changed;
		insight = refreshSolverPreview(runtime);
		return changed || insight.target !== null;
	}

	return changed;
}

function toUiState(runtime: RuntimeGame, settings: SettingsSnapshot): UiState {
	const progress =
		(runtime.safeRevealed /
			Math.max(1, runtime.cells.length - runtime.level.mines)) *
		100;
	const score =
		runtime.safeRevealed * 10 +
		(runtime.flagsPlaced * 2) +
		(runtime.state === "won" ? 250 : 0);

	return {
		status: runtime.state,
		paused: runtime.paused,
		minesLeft: runtime.level.mines - runtime.flagsPlaced,
		elapsedSec: Math.floor(runtime.elapsedMs / 1000),
		score,
		progress,
		solverLabel: runtime.solverLabel,
		solverRiskText:
			runtime.solverRisk === null ? "n/a" : `${Math.round(runtime.solverRisk * 100)}%`,
		difficultyLabel: runtime.level.label,
		autoplay: settings.autoplay,
		pointerMode: settings.pointerMode,
	};
}

function createSurface(
	metrics: PhaserViewportMetrics,
	scene: PhaserScene,
	textureKey: string,
) {
	const { cssWidth, cssHeight, pixelWidth, pixelHeight, dpr } = metrics;
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, pixelWidth);
	canvas.height = Math.max(1, pixelHeight);
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error("Unable to create 2D canvas context");
	}
	context.setTransform(dpr, 0, 0, dpr, 0, 0);
	context.imageSmoothingEnabled = true;

	const existingTexture = scene.textures.exists(textureKey)
		? scene.textures.get(textureKey)
		: null;

	if (existingTexture) {
		scene.textures.remove(textureKey);
	}

	const texture = scene.textures.addCanvas(textureKey, canvas);
	if (!texture) {
		throw new Error("Unable to create Phaser canvas texture");
	}
	const image = scene.add.image(0, 0, textureKey).setOrigin(0, 0);
	image.setDisplaySize(pixelWidth, pixelHeight);

	return {
		width: cssWidth,
		height: cssHeight,
		dpr,
		canvas,
		context,
		texture,
		image,
		textureKey,
	};
}

function destroySurface(scene: PhaserScene, surface: Surface | null) {
	if (!surface) return;
	surface.image.destroy();
	if (scene.textures.exists(surface.textureKey)) {
		scene.textures.remove(surface.textureKey);
	}
}

function roundedPath(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
) {
	const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
	context.beginPath();
	context.moveTo(x + safeRadius, y);
	context.lineTo(x + width - safeRadius, y);
	context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
	context.lineTo(x + width, y + height - safeRadius);
	context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
	context.lineTo(x + safeRadius, y + height);
	context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
	context.lineTo(x, y + safeRadius);
	context.quadraticCurveTo(x, y, x + safeRadius, y);
	context.closePath();
}

function fillRoundedRect(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
	fillStyle: string | CanvasGradient,
) {
	roundedPath(context, x, y, width, height, radius);
	context.fillStyle = fillStyle;
	context.fill();
}

function strokeRoundedRect(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
	strokeStyle: string | CanvasGradient,
	lineWidth: number,
) {
	roundedPath(context, x, y, width, height, radius);
	context.strokeStyle = strokeStyle;
	context.lineWidth = lineWidth;
	context.stroke();
}

function resolveLayout(size: Size, runtime: RuntimeGame): LayoutMetrics {
	const minDim = Math.min(size.width, size.height);
	const pad = clamp(minDim * 0.035, 10, 24);
	const boardPad = clamp(minDim * 0.02, 8, 14);
	const availW = Math.max(40, size.width - (pad + boardPad) * 2);
	const availH = Math.max(40, size.height - (pad + boardPad) * 2);
	const cellSize = Math.max(
		8,
		Math.floor(Math.min(availW / runtime.level.cols, availH / runtime.level.rows)),
	);
	const boardWidth = cellSize * runtime.level.cols;
	const boardHeight = cellSize * runtime.level.rows;
	const boardX = Math.floor((size.width - boardWidth) / 2);
	const boardY = Math.floor((size.height - boardHeight) / 2);
	const frameX = boardX - boardPad;
	const frameY = boardY - boardPad;
	const frameWidth = boardWidth + boardPad * 2;
	const frameHeight = boardHeight + boardPad * 2;

	return {
		frameX,
		frameY,
		frameWidth,
		frameHeight,
		headerHeight: 0,
		boardX,
		boardY,
		boardWidth,
		boardHeight,
		cellSize,
		boardRadius: clamp(Math.round(boardPad * 1.4), 12, 18),
		pad,
	};
}

function drawFlagIcon(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	size: number,
	theme: ThemePalette,
) {
	context.save();
	context.translate(x, y);
	context.strokeStyle = theme.text;
	context.lineWidth = Math.max(1.5, size * 0.08);
	context.lineCap = "round";
	context.beginPath();
	context.moveTo(size * 0.38, size * 0.78);
	context.lineTo(size * 0.38, size * 0.2);
	context.stroke();

	context.fillStyle = theme.flag;
	context.beginPath();
	context.moveTo(size * 0.42, size * 0.22);
	context.lineTo(size * 0.78, size * 0.34);
	context.lineTo(size * 0.42, size * 0.5);
	context.closePath();
	context.fill();

	context.strokeStyle = "rgba(255,255,255,0.15)";
	context.beginPath();
	context.moveTo(size * 0.4, size * 0.78);
	context.lineTo(size * 0.7, size * 0.78);
	context.stroke();
	context.restore();
}

function drawMineIcon(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	size: number,
	theme: ThemePalette,
) {
	context.save();
	context.translate(x + size / 2, y + size / 2);
	context.fillStyle = theme.mineGlow;
	context.beginPath();
	context.arc(0, 0, size * 0.4, 0, Math.PI * 2);
	context.fill();

	context.strokeStyle = theme.mine;
	context.lineWidth = Math.max(1.2, size * 0.07);
	for (let spoke = 0; spoke < 8; spoke += 1) {
		const angle = (Math.PI * 2 * spoke) / 8;
		context.beginPath();
		context.moveTo(Math.cos(angle) * size * 0.18, Math.sin(angle) * size * 0.18);
		context.lineTo(Math.cos(angle) * size * 0.42, Math.sin(angle) * size * 0.42);
		context.stroke();
	}

	context.fillStyle = theme.mine;
	context.beginPath();
	context.arc(0, 0, size * 0.24, 0, Math.PI * 2);
	context.fill();
	context.restore();
}

function drawBoard(
	surface: Surface,
	runtime: RuntimeGame,
	hoveredCell: number | null,
	pulseTimeMs: number,
) {
	const theme = DEVBLOG_THEME;
	const context = surface.context;
	const size = { width: surface.width, height: surface.height };
	const layout = resolveLayout(size, runtime);
	const pulse = 0.5 + Math.sin(pulseTimeMs / 420) * 0.5;
	const inset = Math.max(1, Math.min(2, layout.cellSize * 0.045));

	context.clearRect(0, 0, surface.width, surface.height);
	context.fillStyle = theme.background;
	context.fillRect(0, 0, surface.width, surface.height);

	fillRoundedRect(
		context,
		layout.frameX,
		layout.frameY,
		layout.frameWidth,
		layout.frameHeight,
		layout.boardRadius,
		theme.panel,
	);
	strokeRoundedRect(
		context,
		layout.frameX,
		layout.frameY,
		layout.frameWidth,
		layout.frameHeight,
		layout.boardRadius,
		theme.panelEdge,
		1.5,
	);

	for (let index = 0; index < runtime.cells.length; index += 1) {
		const row = Math.floor(index / runtime.level.cols);
		const col = index % runtime.level.cols;
		const x = layout.boardX + col * layout.cellSize + inset;
		const y = layout.boardY + row * layout.cellSize + inset;
		const sizePx = Math.max(4, layout.cellSize - inset * 2);
		const cell = runtime.cells[index];
		const radius = Math.max(3, Math.min(8, sizePx * 0.16));
		const isFocus =
			runtime.solverFocus === index &&
			runtime.state !== "lost" &&
			runtime.state !== "won";
		const isHover = hoveredCell === index;

		if (cell.revealed) {
			fillRoundedRect(context, x, y, sizePx, sizePx, radius, theme.revealed);
			strokeRoundedRect(context, x, y, sizePx, sizePx, radius, theme.revealedEdge, 1);
		} else {
			fillRoundedRect(context, x, y, sizePx, sizePx, radius, theme.hidden);
			strokeRoundedRect(context, x, y, sizePx, sizePx, radius, theme.hiddenStroke, 1);
			context.strokeStyle = "rgba(255,255,255,0.06)";
			context.lineWidth = 1;
			context.beginPath();
			context.moveTo(x + sizePx * 0.22, y + 1.5);
			context.lineTo(x + sizePx * 0.78, y + 1.5);
			context.stroke();
		}

		if (!cell.revealed && (isHover || isFocus)) {
			context.save();
			context.globalAlpha = isFocus ? 0.12 + pulse * 0.08 : 0.1;
			fillRoundedRect(context, x, y, sizePx, sizePx, radius, theme.accentGlow);
			context.restore();
			strokeRoundedRect(
				context,
				x + 0.5,
				y + 0.5,
				sizePx - 1,
				sizePx - 1,
				radius,
				isFocus ? theme.accent : theme.accentAlt,
				isFocus ? 2 : 1.5,
			);
		}

		if (cell.flagged && !cell.revealed) {
			drawFlagIcon(context, x, y, sizePx, theme);
		}

		const showMine =
			cell.mine &&
			(cell.revealed || runtime.state === "lost" || runtime.state === "won");

		if (showMine) {
			if (runtime.explosion === index) {
				fillRoundedRect(context, x, y, sizePx, sizePx, radius, "rgba(244,63,94,0.24)");
			}
			drawMineIcon(context, x, y, sizePx, theme);
			continue;
		}

		if (cell.revealed && cell.adjacent > 0) {
			context.fillStyle = theme.numberColors[cell.adjacent] ?? theme.text;
			context.font = `700 ${Math.max(11, Math.round(sizePx * 0.56))}px ${FONT_STACK}`;
			context.textAlign = "center";
			context.textBaseline = "middle";
			context.fillText(`${cell.adjacent}`, x + sizePx / 2, y + sizePx / 2 + 0.5);
			context.textAlign = "left";
			context.textBaseline = "alphabetic";
		}
	}

	surface.texture.refresh();
}

function mountMinesweeper(
	host: HTMLDivElement,
	PhaserLib: PhaserModule,
	bridge: Bridge,
) {
	let game: PhaserGame | null = null;
	let resizeHandle: PhaserResizeHandle | null = null;
	let activeScene: MinesweeperScene | null = null;
	let currentMetrics = measureHostMetrics(host);

	class MinesweeperScene extends PhaserLib.Scene {
		private runtime = createRuntime(DIFFICULTIES[bridge.settingsRef.current.difficulty]);

		private surface: Surface | null = null;

		private hoveredCell: number | null = null;

		private pulseTimeMs = 0;

		private solverAccumulator = 0;

		private cleanupInput: (() => void) | null = null;

		private difficultyKey = bridge.settingsRef.current.difficulty;

		constructor() {
			super("minesweeper-phaser");
		}

		create() {
			currentMetrics = measureHostMetrics(host);
			this.surface = createSurface(
				currentMetrics,
				this,
				`minesweeper-surface-${Math.random().toString(36).slice(2)}`,
			);
			this.cameras.main.setBackgroundColor("#14171a");
			this.input.mouse?.disableContextMenu();
			this.cleanupInput = this.bindInput();
			refreshSolverPreview(this.runtime);
			this.syncUi();
			this.renderBoard();
			bridge.controlsRef.current = {
				reset: () => {
					this.resetBoard();
				},
				solverStep: () => {
					this.runSolver(true);
				},
				togglePause: () => {
					if (togglePause(this.runtime, performance.now())) {
						this.syncUi();
						this.renderBoard();
					}
				},
			};
			this.events.once(PhaserLib.Scenes.Events.SHUTDOWN, this.cleanup, this);
			this.events.once(PhaserLib.Scenes.Events.DESTROY, this.cleanup, this);
			resizeHandle?.sync(true);
		}

		update(_time: number, delta: number) {
			let needsRender = updateElapsed(this.runtime, performance.now());
			this.pulseTimeMs += delta;

			if (this.difficultyKey !== bridge.settingsRef.current.difficulty) {
				this.difficultyKey = bridge.settingsRef.current.difficulty;
				this.resetBoard();
				needsRender = true;
			}

			if (
				bridge.settingsRef.current.autoplay &&
				!this.runtime.paused &&
				this.runtime.state !== "won" &&
				this.runtime.state !== "lost"
			) {
				this.solverAccumulator += delta;
				const delay = bridge.settingsRef.current.solverDelayMs;
				while (this.solverAccumulator >= delay) {
					this.solverAccumulator -= delay;
					if (!this.runSolver(false)) break;
					needsRender = true;
					if (bridge.settingsRef.current.solverDelayMs > 100) break;
				}
			} else {
				this.solverAccumulator = 0;
			}

			if (needsRender) {
				this.syncUi();
				this.renderBoard();
			}
		}

		handleResize(nextMetrics: PhaserViewportMetrics) {
			currentMetrics = nextMetrics;
			if (!this.surface) return;
			destroySurface(this, this.surface);
			this.surface = createSurface(
				nextMetrics,
				this,
				`minesweeper-surface-${Math.random().toString(36).slice(2)}`,
			);
			this.renderBoard();
		}

		private bindInput() {
			const canvas = this.game.canvas;
			if (!canvas) return null;

			canvas.style.touchAction = "manipulation";
			canvas.style.userSelect = "none";

			let activeTouch: {
				id: number;
				startX: number;
				startY: number;
				cell: number | null;
				moved: boolean;
				longPressed: boolean;
				timer: number | null;
			} | null = null;

			const clearTouchTimer = () => {
				if (activeTouch?.timer != null) {
					window.clearTimeout(activeTouch.timer);
					activeTouch.timer = null;
				}
			};

			const toLogicalPoint = (event: PointerEvent) => {
				const rect = canvas.getBoundingClientRect();
				const x =
					((event.clientX - rect.left) / Math.max(1, rect.width)) *
					currentMetrics.cssWidth;
				const y =
					((event.clientY - rect.top) / Math.max(1, rect.height)) *
					currentMetrics.cssHeight;
				return { x, y };
			};

			const onPointerDown = (event: PointerEvent) => {
				if (event.pointerType === "mouse") return;
				clearTouchTimer();
				const point = toLogicalPoint(event);
				const cell = this.cellAtPoint(point.x, point.y);
				activeTouch = {
					id: event.pointerId,
					startX: event.clientX,
					startY: event.clientY,
					cell,
					moved: false,
					longPressed: false,
					timer:
						cell !== null
							? window.setTimeout(() => {
									if (!activeTouch || activeTouch.moved || activeTouch.cell === null) {
										return;
									}
									activeTouch.longPressed = true;
									if (this.handleInputAction(activeTouch.cell, true)) {
										this.syncUi();
										this.renderBoard();
									}
								}, 360)
							: null,
				};
			};

			const onPointerMove = (event: PointerEvent) => {
				if (event.pointerType !== "mouse") {
					if (activeTouch && activeTouch.id === event.pointerId) {
						const dx = event.clientX - activeTouch.startX;
						const dy = event.clientY - activeTouch.startY;
						if (Math.hypot(dx, dy) > 10) {
							activeTouch.moved = true;
							clearTouchTimer();
						}
					}
					return;
				}
				const point = toLogicalPoint(event);
				const hovered = this.cellAtPoint(point.x, point.y);
				if (hovered !== this.hoveredCell) {
					this.hoveredCell = hovered;
					this.renderBoard();
				}
			};

			const onPointerLeave = () => {
				if (this.hoveredCell === null) return;
				this.hoveredCell = null;
				this.renderBoard();
			};

			const onPointerUp = (event: PointerEvent) => {
				if (event.pointerType !== "mouse") {
					if (!activeTouch || activeTouch.id !== event.pointerId) return;
					const { moved, longPressed } = activeTouch;
					clearTouchTimer();
					activeTouch = null;
					if (moved || longPressed) return;
				}

				const point = toLogicalPoint(event);
				const cell = this.cellAtPoint(point.x, point.y);
				if (cell === null) return;
				const alternate =
					event.button === 2 ||
					(event.pointerType !== "mouse" &&
						bridge.settingsRef.current.pointerMode === "flag");
				if (this.handleInputAction(cell, alternate)) {
					this.syncUi();
					this.renderBoard();
				}
			};

			const onPointerCancel = (event: PointerEvent) => {
				if (activeTouch && activeTouch.id === event.pointerId) {
					clearTouchTimer();
					activeTouch = null;
				}
			};

			const onContextMenu = (event: MouseEvent) => {
				event.preventDefault();
			};

			canvas.addEventListener("pointerdown", onPointerDown);
			canvas.addEventListener("pointermove", onPointerMove);
			canvas.addEventListener("pointerleave", onPointerLeave);
			canvas.addEventListener("pointerup", onPointerUp);
			canvas.addEventListener("pointercancel", onPointerCancel);
			canvas.addEventListener("contextmenu", onContextMenu);

			return () => {
				clearTouchTimer();
				canvas.removeEventListener("pointerdown", onPointerDown);
				canvas.removeEventListener("pointermove", onPointerMove);
				canvas.removeEventListener("pointerleave", onPointerLeave);
				canvas.removeEventListener("pointerup", onPointerUp);
				canvas.removeEventListener("pointercancel", onPointerCancel);
				canvas.removeEventListener("contextmenu", onContextMenu);
			};
		}

		private cellAtPoint(x: number, y: number) {
			const layout = resolveLayout(
				{ width: currentMetrics.cssWidth, height: currentMetrics.cssHeight },
				this.runtime,
			);
			if (
				x < layout.boardX ||
				y < layout.boardY ||
				x >= layout.boardX + layout.boardWidth ||
				y >= layout.boardY + layout.boardHeight
			) {
				return null;
			}

			const col = Math.floor((x - layout.boardX) / layout.cellSize);
			const row = Math.floor((y - layout.boardY) / layout.cellSize);
			if (
				row < 0 ||
				row >= this.runtime.level.rows ||
				col < 0 ||
				col >= this.runtime.level.cols
			) {
				return null;
			}

			return row * this.runtime.level.cols + col;
		}

		private handleInputAction(index: number, alternate: boolean) {
			const now = performance.now();
			let changed = false;

			if (alternate) {
				changed = toggleFlag(this.runtime, index);
			} else {
				const cell = this.runtime.cells[index];
				changed = cell.revealed
					? chordIndex(this.runtime, index, now)
					: revealIndex(this.runtime, index, now);
			}

			if (changed) {
				refreshSolverPreview(this.runtime);
			}

			return changed;
		}

		private runSolver(singleStep: boolean) {
			const changed = applySolverMove(this.runtime, performance.now(), singleStep);
			if (changed) {
				this.syncUi();
				this.renderBoard();
			}
			return changed;
		}

		private resetBoard() {
			resetRuntime(this.runtime, DIFFICULTIES[bridge.settingsRef.current.difficulty]);
			this.hoveredCell = null;
			this.solverAccumulator = 0;
			refreshSolverPreview(this.runtime);
			this.syncUi();
			this.renderBoard();
		}

		private syncUi() {
			bridge.onUiState(toUiState(this.runtime, bridge.settingsRef.current));
		}

		private renderBoard() {
			if (!this.surface) return;
			drawBoard(
				this.surface,
				this.runtime,
				this.hoveredCell,
				this.pulseTimeMs,
			);
		}

		private cleanup() {
			this.cleanupInput?.();
			this.cleanupInput = null;
			destroySurface(this, this.surface);
			this.surface = null;
			activeScene = null;
			bridge.controlsRef.current = null;
		}
	}

	host.innerHTML = "";
	const minesweeperScene = new MinesweeperScene();
	activeScene = minesweeperScene;

	game = new PhaserLib.Game({
		type: PhaserLib.CANVAS,
		parent: host,
		backgroundColor: "#14171a",
		width: currentMetrics.pixelWidth,
		height: currentMetrics.pixelHeight,
		banner: false,
		disableContextMenu: true,
		audio: { noAudio: true },
		antialias: true,
		pixelArt: false,
		scene: minesweeperScene as PhaserScene,
	});

	resizeHandle = bindPhaserResize(host, game, PhaserLib, {
		onResize: (metrics) => {
			currentMetrics = metrics;
			activeScene?.handleResize(metrics);
		},
	});

	return () => {
		resizeHandle?.destroy();
		resizeHandle = null;
		activeScene = null;
		bridge.controlsRef.current = null;
		game?.destroy(true);
		game = null;
	};
}

function defaultDifficultyForViewport(): DifficultyKey {
	if (typeof window !== "undefined" && window.innerWidth < 640) {
		return "beginner";
	}
	return "intermediate";
}

export default function MineSweeper() {
	const initialDifficulty = defaultDifficultyForViewport();
	const stageRef = useRef<HTMLDivElement | null>(null);
	const hostRef = useRef<HTMLDivElement | null>(null);
	const controlsRef = useRef<SceneControls | null>(null);
	const settingsRef = useRef<SettingsSnapshot>({
		difficulty: initialDifficulty,
		autoplay: false,
		solverDelayMs: SPEED_OPTIONS[1].delayMs,
		pointerMode: "reveal",
	});
	const [status, setStatus] = useState<LoadStatus>("loading");
	const [errorMessage, setErrorMessage] = useState("");
	const [uiState, setUiState] = useState<UiState>(() => ({
		...EMPTY_UI_STATE,
		minesLeft: DIFFICULTIES[initialDifficulty].mines,
		difficultyLabel: DIFFICULTIES[initialDifficulty].label,
	}));
	const [difficulty, setDifficulty] = useState<DifficultyKey>(initialDifficulty);
	const [autoplay, setAutoplay] = useState(false);
	const [speedIndex, setSpeedIndex] = useState(1);
	const [pointerMode, setPointerMode] = useState<PointerMode>("reveal");
	const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
	useRegisterPlaygroundDismiss(mobileOptionsOpen, () =>
		setMobileOptionsOpen(false),
	);

	useEffect(() => {
		settingsRef.current.difficulty = difficulty;
	}, [difficulty]);

	useEffect(() => {
		settingsRef.current.autoplay = autoplay;
	}, [autoplay]);

	useEffect(() => {
		settingsRef.current.solverDelayMs =
			SPEED_OPTIONS[speedIndex]?.delayMs ?? SPEED_OPTIONS[1].delayMs;
	}, [speedIndex]);

	useEffect(() => {
		settingsRef.current.pointerMode = pointerMode;
	}, [pointerMode]);

	useEffect(() => {
		let cleanup: (() => void) | null = null;
		const controller = new AbortController();

		void (async () => {
			if (!hostRef.current) return;

			try {
				const PhaserLib = await loadPhaserModule({
					gameId: "minesweeper",
					signal: controller.signal,
				});
				if (controller.signal.aborted || !hostRef.current) return;

				cleanup = mountMinesweeper(hostRef.current, PhaserLib, {
					settingsRef,
					controlsRef,
					onUiState: setUiState,
				});
				setErrorMessage("");
				setStatus("ready");
				stageRef.current?.focus({ preventScroll: true });
			} catch (error) {
				if (controller.signal.aborted) return;
				console.error("Minesweeper failed to initialize", error);
				setErrorMessage(
					error instanceof Error ? error.message : "Unknown initialization error",
				);
				setStatus("error");
			}
		})();

		return () => {
			controller.abort();
			cleanup?.();
		};
	}, []);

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

			if (event.repeat) return;
			const key = event.key.toLowerCase();
			if (key === "p") {
				event.preventDefault();
				controlsRef.current?.togglePause();
			} else if (key === "r") {
				event.preventDefault();
				controlsRef.current?.reset();
			} else if (key === "h") {
				event.preventDefault();
				controlsRef.current?.solverStep();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const speed = SPEED_OPTIONS[speedIndex] ?? SPEED_OPTIONS[1];
	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const btnSurfaceBase = `h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[880px]:h-9 @[880px]:px-3 ${focusRing}`;
	const btnSurfaceActive = `h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/20 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/28 @[880px]:h-9 @[880px]:px-3 ${focusRing}`;
	const btnBase = `inline-flex ${btnSurfaceBase}`;
	const btnActive = `inline-flex ${btnSurfaceActive}`;

	return (
		<div className="@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top HUD */}
			<div className="shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[880px]:px-5 @[880px]:py-2.5">
				<div className="flex flex-col gap-2 @[880px]:flex-row @[880px]:items-center @[880px]:justify-between @[880px]:gap-4">
					{/* Left: Stats + Desktop Difficulty Switcher */}
					<div className="flex items-center justify-between gap-3 @[880px]:justify-start @[880px]:gap-5">
						<div className="flex flex-1 items-center justify-between gap-3 text-xs tabular-nums @[880px]:flex-none @[880px]:gap-4">
							<span className="text-zinc-400">
								Mines{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.minesLeft}
								</strong>
							</span>
							<span className="text-zinc-400">
								Time{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.elapsedSec}s
								</strong>
							</span>
							<span className="text-zinc-400">
								Clear{" "}
								<strong className="font-mono font-semibold text-wheat">
									{uiState.progress.toFixed(0)}%
								</strong>
							</span>
						</div>

						{/* Desktop segmented difficulty switcher */}
						<div className="hidden overflow-hidden rounded-[10px] border border-zinc-800 bg-darkBg/80 @[880px]:inline-flex">
							{DIFFICULTY_ORDER.map((key) => {
								const active = difficulty === key;
								return (
									<button
										key={key}
										type="button"
										aria-pressed={active}
										onClick={(event) => {
											event.currentTarget.blur();
											setDifficulty(key);
										}}
										className={`inline-flex h-9 cursor-pointer items-center justify-center px-3 text-xs leading-none transition-colors ${focusRing} ${
											active
												? "bg-purpleContrast/25 font-semibold text-wheat"
												: "font-medium text-zinc-400 hover:bg-greyBg hover:text-wheat"
										}`}
									>
										{DIFFICULTIES[key].label}
									</button>
								);
							})}
						</div>
					</div>

					{/* Mobile 4-button action bar */}
					<div className="grid grid-cols-4 gap-1.5 @[880px]:hidden">
						<button
							type="button"
							aria-pressed={pointerMode === "flag"}
							onClick={(event) => {
								event.currentTarget.blur();
								setPointerMode((value) => (value === "reveal" ? "flag" : "reveal"));
							}}
							className={
								pointerMode === "flag"
									? `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-rose-500/60 bg-rose-500/20 px-2 text-xs font-semibold leading-none text-rose-100 transition-colors ${focusRing}`
									: btnBase
							}
						>
							{pointerMode === "flag" ? (
								<FaFlag className="h-3 w-3 shrink-0 text-rose-300" aria-hidden="true" />
							) : (
								<FaHandPointer className="h-3 w-3 shrink-0 text-zinc-300" aria-hidden="true" />
							)}
							<span>{pointerMode === "flag" ? "Flag" : "Reveal"}</span>
						</button>

						<button
							type="button"
							aria-pressed={uiState.paused}
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.togglePause();
							}}
							className={
								uiState.paused
									? `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-2 text-xs font-semibold leading-none text-white transition-colors ${focusRing}`
									: btnBase
							}
						>
							{uiState.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span>{uiState.paused ? "Resume" : "Pause"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.reset();
							}}
							className={btnBase}
						>
							<FaArrowRotateRight className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>New</span>
						</button>

						<button
							type="button"
							aria-expanded={mobileOptionsOpen}
							onClick={(event) => {
								event.currentTarget.blur();
								setMobileOptionsOpen((open) => !open);
							}}
							className={mobileOptionsOpen ? btnActive : btnBase}
						>
							<FaSliders className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>{mobileOptionsOpen ? "Done" : "Options"}</span>
						</button>
					</div>

					{/* Desktop action bar */}
					<div className="hidden items-center gap-2 @[880px]:flex">
						<button
							type="button"
							aria-pressed={autoplay}
							onClick={(event) => {
								event.currentTarget.blur();
								setAutoplay((value) => !value);
							}}
							className={autoplay ? btnActive : btnBase}
						>
							<FaRobot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
							<span>{autoplay ? "Auto On" : "Auto"}</span>
						</button>

						{autoplay ? (
							<button
								type="button"
								onClick={(event) => {
									event.currentTarget.blur();
									setSpeedIndex((value) => (value + 1) % SPEED_OPTIONS.length);
								}}
								aria-label={`Solver speed: ${speed.label}`}
								title="Cycle autoplay speed"
								className={btnBase}
							>
								<FaGaugeHigh className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
								<span>{speed.label}</span>
							</button>
						) : null}

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.solverStep();
							}}
							title="Reveal one safe hint step (H)"
							className={btnBase}
						>
							<FaLightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
							<span>Hint</span>
						</button>

						<button
							type="button"
							aria-pressed={uiState.paused}
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.togglePause();
							}}
							className={
								uiState.paused
									? `inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 ${focusRing}`
									: btnBase
							}
						>
							{uiState.paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span>{uiState.paused ? "Resume" : "Pause"}</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								controlsRef.current?.reset();
							}}
							className={btnBase}
						>
							<FaArrowRotateRight className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>New</span>
						</button>
					</div>
				</div>
			</div>

			{/* Board Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-darkBg pb-[env(safe-area-inset-bottom)] outline-none @[880px]:pb-0"
			>
				<div ref={hostRef} className="absolute inset-0" />

				{/* Mobile Options popover (anchored cleanly inside stage) */}
				{mobileOptionsOpen ? (
					<>
						<div
							aria-hidden="true"
							onClick={() => setMobileOptionsOpen(false)}
							className="absolute inset-0 z-10 bg-black/45 @[880px]:hidden"
						/>
						<div className="absolute inset-x-3 top-3 z-20 rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-4 shadow-2xl shadow-black/60 backdrop-blur-md @[880px]:hidden">
							<div className="mb-3 flex items-center justify-between border-b border-zinc-800/80 pb-2">
								<span className="text-xs font-semibold text-wheat">
									Options
								</span>
								<button
									type="button"
									onClick={() => setMobileOptionsOpen(false)}
									className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-darkBg px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-greyBg hover:text-wheat ${focusRing}`}
								>
									Done
								</button>
							</div>
							<div className="flex flex-col gap-3.5">
							<div>
								<div className="mb-2 text-xs font-medium text-zinc-400">
									Difficulty
								</div>
								<div className="grid grid-cols-3 gap-1.5">
									{DIFFICULTY_ORDER.map((key) => {
										const active = difficulty === key;
										return (
											<button
												key={key}
												type="button"
												aria-pressed={active}
												onClick={() => {
													setDifficulty(key);
													setMobileOptionsOpen(false);
												}}
												className={active ? btnActive : btnBase}
											>
												{DIFFICULTIES[key].label}
											</button>
										);
									})}
								</div>
							</div>

							<div>
								<div className="mb-2 text-xs font-medium text-zinc-400">
									Solver & Assist
								</div>
								<div className="grid grid-cols-3 gap-1.5">
									<button
										type="button"
										aria-pressed={autoplay}
										onClick={() => setAutoplay((value) => !value)}
										className={autoplay ? btnActive : btnBase}
									>
										<FaRobot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
										<span>{autoplay ? "Auto On" : "Auto"}</span>
									</button>
									<button
										type="button"
										onClick={() => {
											controlsRef.current?.solverStep();
											setMobileOptionsOpen(false);
										}}
										className={btnBase}
									>
										<FaLightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
										<span>Hint</span>
									</button>
									<button
										type="button"
										onClick={() =>
											setSpeedIndex((value) => (value + 1) % SPEED_OPTIONS.length)
										}
										className={btnBase}
									>
										<FaGaugeHigh className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
										<span>{speed.label}</span>
									</button>
								</div>
							</div>

							<p className="text-xs leading-relaxed text-zinc-400">
								Tip: long-press any tile to place a flag without switching modes.
							</p>
							</div>
						</div>
					</>
				) : null}

				{status === "loading" && (
					<div className="absolute inset-0 grid place-items-center bg-darkBg/80 px-6 text-center text-sm text-zinc-400">
						Loading Minesweeper...
					</div>
				)}

				{status === "error" && (
					<div className="absolute inset-0 grid place-items-center bg-darkBg/90 px-6 text-center text-sm text-rose-300">
						<div>
							<div>Unable to load Minesweeper right now.</div>
							{errorMessage ? (
								<div className="mt-2 font-mono text-xs text-zinc-400">
									{errorMessage}
								</div>
							) : null}
						</div>
					</div>
				)}

				{status === "ready" && uiState.paused && (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/70 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[272px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								Paused
							</h3>
							<p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
								{uiState.minesLeft} mines · {uiState.elapsedSec}s ·{" "}
								{uiState.progress.toFixed(0)}% clear
							</p>
							<div className="mt-4 flex flex-col gap-2">
								<button
									type="button"
									onClick={() => controlsRef.current?.togglePause()}
									className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] ${focusRing}`}
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>Resume</span>
								</button>
								<button
									type="button"
									onClick={() => controlsRef.current?.reset()}
									className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-700 bg-darkBg/80 px-4 text-sm font-medium text-wheat transition-colors hover:border-zinc-500 hover:bg-greyBg ${focusRing}`}
								>
									<FaArrowRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
									<span>New Board</span>
								</button>
							</div>
						</div>
					</div>
				)}

				{status === "ready" && (uiState.status === "won" || uiState.status === "lost") && (
					<div className="absolute inset-0 z-10 grid place-items-center bg-darkBg/70 p-4 backdrop-blur-[2px]">
						<div className="w-full max-w-[272px] rounded-2xl border border-zinc-800 bg-lessDarkBg/96 p-5 text-center shadow-2xl shadow-black/60">
							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat">
								{uiState.status === "won" ? "Field Cleared" : "Mine Hit"}
							</h3>
							<div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-zinc-800/80 bg-darkBg/70 p-3">
								<div>
									<div className="text-[11px] text-zinc-400">Time</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.elapsedSec}s
									</div>
								</div>
								<div>
									<div className="text-[11px] text-zinc-400">Cleared</div>
									<div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-wheat">
										{uiState.progress.toFixed(0)}%
									</div>
								</div>
							</div>
							<button
								type="button"
								onClick={() => controlsRef.current?.reset()}
								className={`mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-4 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.99] ${focusRing}`}
							>
								<FaArrowRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
								<span>{uiState.status === "won" ? "Play Again" : "Try Again"}</span>
							</button>
						</div>
					</div>
				)}
			</div>

			{/* Quiet Desktop Shortcut Strip */}
			<div className="hidden shrink-0 items-center justify-center gap-2 border-t border-zinc-800/80 bg-lessDarkBg/90 px-4 py-2 text-[11px] text-zinc-400 @[880px]:flex">
				<span className="font-mono text-zinc-300">Click</span>
				<span>reveal</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">Right-click</span>
				<span>flag</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">H</span>
				<span>hint</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">P</span>
				<span>pause</span>
				<span aria-hidden="true">·</span>
				<span className="font-mono text-zinc-300">R</span>
				<span>new</span>
			</div>
		</div>
	);
}
