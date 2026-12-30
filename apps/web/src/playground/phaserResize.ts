type PhaserModule = typeof import("phaser");
type PhaserGame = import("phaser").Game;

export type PhaserViewportMetrics = {
	cssWidth: number;
	cssHeight: number;
	pixelWidth: number;
	pixelHeight: number;
	dpr: number;
};

export type BindPhaserResizeOptions = {
	maxDpr?: number;
	square?: boolean;
	onResize?: (metrics: PhaserViewportMetrics) => void;
};

export type PhaserResizeHandle = {
	sync: (force?: boolean) => PhaserViewportMetrics | null;
	destroy: () => void;
};

export function getCanvasDpr(maxDpr = 2): number {
	if (typeof window === "undefined") return 1;
	return Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr));
}

export function measureHostMetrics(
	host: HTMLElement,
	options?: { maxDpr?: number; square?: boolean },
): PhaserViewportMetrics {
	const rect = host.getBoundingClientRect();
	const rawW = host.clientWidth || rect.width || 1;
	const rawH = host.clientHeight || rect.height || 1;
	const cssWidth = Math.max(1, Math.floor(rawW));
	const cssHeight = options?.square
		? cssWidth
		: Math.max(1, Math.floor(rawH));
	const dpr = getCanvasDpr(options?.maxDpr ?? 2);
	return {
		cssWidth,
		cssHeight,
		pixelWidth: Math.max(1, Math.round(cssWidth * dpr)),
		pixelHeight: Math.max(1, Math.round(cssHeight * dpr)),
		dpr,
	};
}

function applyCanvasFillStyle(canvas: HTMLCanvasElement | null | undefined) {
	if (!canvas) return;
	canvas.style.display = "block";
	canvas.style.width = "100%";
	canvas.style.height = "100%";
}

/**
 * Keeps a Phaser canvas permanently synchronized with its host element across
 * cold/warm dynamic imports, dialog open animations, DPR changes, orientation
 * changes, and mobile browser viewport/address-bar resizes.
 */
export function bindPhaserResize(
	host: HTMLElement,
	game: PhaserGame,
	PhaserLib: PhaserModule,
	options: BindPhaserResizeOptions = {},
): PhaserResizeHandle {
	let destroyed = false;
	let rafId = 0;
	let lastPixelW = -1;
	let lastPixelH = -1;
	let lastCssW = -1;
	let lastCssH = -1;
	const timers: number[] = [];

	const sync = (force = false): PhaserViewportMetrics | null => {
		if (destroyed) return null;
		const metrics = measureHostMetrics(host, options);
		if (metrics.cssWidth < 2 || metrics.cssHeight < 2) {
			return null;
		}

		applyCanvasFillStyle(game.canvas);

		const changed =
			force ||
			metrics.pixelWidth !== lastPixelW ||
			metrics.pixelHeight !== lastPixelH ||
			metrics.cssWidth !== lastCssW ||
			metrics.cssHeight !== lastCssH ||
			game.scale.width !== metrics.pixelWidth ||
			game.scale.height !== metrics.pixelHeight;

		if (!changed) {
			return metrics;
		}

		lastPixelW = metrics.pixelWidth;
		lastPixelH = metrics.pixelHeight;
		lastCssW = metrics.cssWidth;
		lastCssH = metrics.cssHeight;

		if (
			game.scale.width !== metrics.pixelWidth ||
			game.scale.height !== metrics.pixelHeight
		) {
			game.scale.resize(metrics.pixelWidth, metrics.pixelHeight);
		}
		applyCanvasFillStyle(game.canvas);
		options.onResize?.(metrics);
		return metrics;
	};

	const scheduleSync = (force = false) => {
		if (destroyed) return;
		window.cancelAnimationFrame(rafId);
		rafId = window.requestAnimationFrame(() => {
			sync(force);
		});
	};

	const onWindowResize = () => scheduleSync(false);
	const onOrientationChange = () => {
		scheduleSync(true);
		timers.push(window.setTimeout(() => sync(true), 180));
	};
	const onVisibilityChange = () => {
		if (!document.hidden) scheduleSync(true);
	};
	const onGameReady = () => {
		sync(true);
		scheduleSync(true);
	};

	applyCanvasFillStyle(game.canvas);
	game.events.on(PhaserLib.Core.Events.READY, onGameReady);

	const observer = new ResizeObserver(() => {
		sync(false);
	});
	observer.observe(host);

	window.addEventListener("resize", onWindowResize);
	window.addEventListener("orientationchange", onOrientationChange);
	window.visualViewport?.addEventListener("resize", onWindowResize);
	document.addEventListener("visibilitychange", onVisibilityChange);

	// Settling checks cover CSS modal transitions, webfont swaps, and mobile bars.
	scheduleSync(true);
	for (const delay of [80, 220, 480]) {
		timers.push(window.setTimeout(() => sync(false), delay));
	}

	return {
		sync,
		destroy: () => {
			destroyed = true;
			observer.disconnect();
			window.cancelAnimationFrame(rafId);
			for (const id of timers) {
				window.clearTimeout(id);
			}
			timers.length = 0;
			game.events.off(PhaserLib.Core.Events.READY, onGameReady);
			window.removeEventListener("resize", onWindowResize);
			window.removeEventListener("orientationchange", onOrientationChange);
			window.visualViewport?.removeEventListener("resize", onWindowResize);
			document.removeEventListener("visibilitychange", onVisibilityChange);
		},
	};
}
