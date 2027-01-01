import type React from "react";

export type GameModule = { default: React.ComponentType<any> };
export type GameImporter = () => Promise<GameModule>;

export type LoadableGame = {
	id: string;
	importer: GameImporter;
	heavy?: boolean;
	usesPhaser?: boolean;
};

type PhaserModule = typeof import("phaser");

const PENDING_GAME_KEY = "devblog:playground:pending-game";
const RELOAD_GUARD_KEY = "devblog:playground:reload-guard";
const PENDING_GAME_MAX_AGE_MS = 20_000;
const RELOAD_COOLDOWN_MS = 30_000;

const loadedGameCache = new Map<string, React.ComponentType<any>>();
const inFlightGameLoads = new Map<string, Promise<React.ComponentType<any>>>();

let cachedPhaserModule: PhaserModule | null = null;
let inFlightPhaserLoad: Promise<PhaserModule> | null = null;

function isBrowser(): boolean {
	return typeof window !== "undefined";
}

function safeSessionGet(key: string): string | null {
	if (!isBrowser()) return null;
	try {
		return window.sessionStorage.getItem(key);
	} catch {
		return null;
	}
}

function safeSessionSet(key: string, value: string): void {
	if (!isBrowser()) return;
	try {
		window.sessionStorage.setItem(key, value);
	} catch {
		// Ignore storage quota/privacy-mode errors.
	}
}

function safeSessionRemove(key: string): void {
	if (!isBrowser()) return;
	try {
		window.sessionStorage.removeItem(key);
	} catch {
		// Ignore storage errors.
	}
}

export function getCachedGameComponent(gameId: string): React.ComponentType<any> | null {
	return loadedGameCache.get(gameId) ?? null;
}

export function consumePendingGameId(): string | null {
	const raw = safeSessionGet(PENDING_GAME_KEY);
	if (!raw) return null;
	safeSessionRemove(PENDING_GAME_KEY);
	try {
		const parsed = JSON.parse(raw) as { gameId?: unknown; at?: unknown };
		if (
			typeof parsed.gameId === "string" &&
			typeof parsed.at === "number" &&
			Date.now() - parsed.at <= PENDING_GAME_MAX_AGE_MS
		) {
			return parsed.gameId;
		}
	} catch {
		// Ignore malformed data.
	}
	return null;
}

function canAutoReloadForGame(gameId: string): boolean {
	const raw = safeSessionGet(RELOAD_GUARD_KEY);
	if (!raw) return true;
	try {
		const parsed = JSON.parse(raw) as { gameId?: unknown; at?: unknown };
		if (
			typeof parsed.at === "number" &&
			Date.now() - parsed.at < RELOAD_COOLDOWN_MS &&
			parsed.gameId === gameId
		) {
			return false;
		}
	} catch {
		return true;
	}
	return true;
}

function markAutoReload(gameId: string): void {
	const now = Date.now();
	safeSessionSet(PENDING_GAME_KEY, JSON.stringify({ gameId, at: now }));
	safeSessionSet(RELOAD_GUARD_KEY, JSON.stringify({ gameId, at: now }));
}

function clearReloadGuardIfExpired(): void {
	const raw = safeSessionGet(RELOAD_GUARD_KEY);
	if (!raw) return;
	try {
		const parsed = JSON.parse(raw) as { at?: unknown };
		if (typeof parsed.at !== "number" || Date.now() - parsed.at >= RELOAD_COOLDOWN_MS) {
			safeSessionRemove(RELOAD_GUARD_KEY);
		}
	} catch {
		safeSessionRemove(RELOAD_GUARD_KEY);
	}
}

function isAbortError(error: unknown): boolean {
	return error instanceof DOMException && error.name === "AbortError";
}

function createAbortError(): DOMException {
	return new DOMException("Aborted", "AbortError");
}

function raceWithTimeoutAndAbort<T>(
	promise: Promise<T>,
	timeoutMs: number,
	signal?: AbortSignal,
): Promise<T> {
	if (signal?.aborted) {
		return Promise.reject(createAbortError());
	}

	return new Promise<T>((resolve, reject) => {
		let settled = false;

		const cleanup = () => {
			window.clearTimeout(timerId);
			signal?.removeEventListener("abort", onAbort);
		};

		const onAbort = () => {
			if (settled) return;
			settled = true;
			cleanup();
			reject(createAbortError());
		};

		const timerId = window.setTimeout(() => {
			if (settled) return;
			settled = true;
			cleanup();
			reject(new Error(`Module load timed out after ${timeoutMs}ms`));
		}, timeoutMs);

		signal?.addEventListener("abort", onAbort, { once: true });

		promise.then(
			(value) => {
				if (settled) return;
				settled = true;
				cleanup();
				resolve(value);
			},
			(error) => {
				if (settled) return;
				settled = true;
				cleanup();
				reject(error);
			},
		);
	});
}

function waitForRetryDelay(delayMs: number, signal?: AbortSignal): Promise<void> {
	if (signal?.aborted) {
		return Promise.reject(createAbortError());
	}

	return new Promise<void>((resolve, reject) => {
		let done = false;

		const finish = (err?: unknown) => {
			if (done) return;
			done = true;
			window.clearTimeout(timerId);
			window.removeEventListener("online", onWake);
			window.removeEventListener("focus", onWake);
			document.removeEventListener("visibilitychange", onVisibility);
			signal?.removeEventListener("abort", onAbort);
			if (err) {
				reject(err);
			} else {
				resolve();
			}
		};

		const onWake = () => {
			if (navigator.onLine !== false) {
				finish();
			}
		};

		const onVisibility = () => {
			if (document.visibilityState === "visible" && navigator.onLine !== false) {
				finish();
			}
		};

		const onAbort = () => finish(createAbortError());

		const timerId = window.setTimeout(() => finish(), delayMs);
		window.addEventListener("online", onWake);
		window.addEventListener("focus", onWake);
		document.addEventListener("visibilitychange", onVisibility);
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}

async function isServerReachable(signal?: AbortSignal): Promise<boolean> {
	if (!isBrowser()) return false;
	if (navigator.onLine === false) return false;

	const controller = new AbortController();
	const onOuterAbort = () => controller.abort();
	signal?.addEventListener("abort", onOuterAbort, { once: true });
	const timerId = window.setTimeout(() => controller.abort(), 3500);

	try {
		const res = await fetch(window.location.href, {
			method: "GET",
			cache: "no-store",
			credentials: "same-origin",
			headers: { Accept: "text/html" },
			signal: controller.signal,
		});
		return res.ok;
	} catch {
		return false;
	} finally {
		window.clearTimeout(timerId);
		signal?.removeEventListener("abort", onOuterAbort);
	}
}

export async function recoverGameFromStaleBuild(
	gameId: string | undefined,
	signal?: AbortSignal,
): Promise<boolean> {
	if (!isBrowser() || !gameId || signal?.aborted) {
		return false;
	}
	clearReloadGuardIfExpired();
	if (!canAutoReloadForGame(gameId)) {
		return false;
	}
	const reachable = await isServerReachable(signal);
	if (!reachable || signal?.aborted) {
		return false;
	}
	markAutoReload(gameId);
	window.location.reload();
	// Keep pending briefly so the caller stays in loading state while the browser navigates.
	await new Promise<void>((resolve) => {
		window.setTimeout(resolve, 4000);
	});
	return true;
}

function invokeGameImporterOnce(game: LoadableGame): Promise<React.ComponentType<any>> {
	const cached = loadedGameCache.get(game.id);
	if (cached) {
		return Promise.resolve(cached);
	}

	const existing = inFlightGameLoads.get(game.id);
	if (existing) {
		return existing;
	}

	const promise = Promise.resolve()
		.then(() => game.importer())
		.then((mod) => {
			const component = mod?.default;
			if (!component || (typeof component !== "function" && typeof component !== "object")) {
				throw new Error(`Invalid game module export for "${game.id}"`);
			}
			loadedGameCache.set(game.id, component);
			return component;
		})
		.finally(() => {
			if (inFlightGameLoads.get(game.id) === promise) {
				inFlightGameLoads.delete(game.id);
			}
		});

	inFlightGameLoads.set(game.id, promise);
	return promise;
}

function invokeFreshGameImporter(game: LoadableGame): Promise<React.ComponentType<any>> {
	inFlightGameLoads.delete(game.id);
	return invokeGameImporterOnce(game);
}

export function preloadGameModule(game: LoadableGame): void {
	if (!isBrowser()) return;
	if (!loadedGameCache.has(game.id) && !inFlightGameLoads.has(game.id)) {
		void invokeGameImporterOnce(game).catch(() => {
			// Background preloads fail silently and clear inFlightGameLoads for the next attempt.
		});
	}
	if (game.usesPhaser) {
		preloadPhaserModule();
	}
}

export async function loadGameModule(
	game: LoadableGame,
	options?: {
		signal?: AbortSignal;
		onRetrying?: (attempt: number) => void;
		timeoutMs?: number;
		retryBaseDelayMs?: number;
	},
): Promise<React.ComponentType<any>> {
	const cached = loadedGameCache.get(game.id);
	if (cached) {
		return cached;
	}

	const signal = options?.signal;
	const baseTimeoutMs = options?.timeoutMs ?? (game.heavy ? 14_000 : 7_000);
	const retryBaseDelayMs = options?.retryBaseDelayMs ?? 350;
	let attempt = 0;
	let onlineFailures = 0;

	while (true) {
		if (signal?.aborted) {
			throw createAbortError();
		}

		attempt += 1;
		const timeoutMs = Math.min(baseTimeoutMs + (attempt - 1) * 2_500, 20_000);

		try {
			const loaderPromise =
				attempt === 1 ? invokeGameImporterOnce(game) : invokeFreshGameImporter(game);
			return await raceWithTimeoutAndAbort(loaderPromise, timeoutMs, signal);
		} catch (error) {
			if (isAbortError(error) || signal?.aborted) {
				throw createAbortError();
			}

			// Clear any hung in-flight entry so subsequent attempts invoke a fresh import.
			inFlightGameLoads.delete(game.id);

			if (navigator.onLine !== false) {
				onlineFailures += 1;
			}

			// After 2 failed attempts while online, check if a newer deployment replaced
			// the hashed chunks (or the browser's preload cache is stuck) and reload seamlessly.
			if (onlineFailures === 2) {
				const reloaded = await recoverGameFromStaleBuild(game.id, signal);
				if (reloaded) {
					return new Promise<never>(() => {});
				}
			}

			options?.onRetrying?.(attempt);

			const delayMs =
				navigator.onLine === false
					? Math.min(3_000, Math.max(retryBaseDelayMs * 4, 50))
					: Math.min(retryBaseDelayMs * 2 ** Math.min(attempt - 1, 3), 3_500);
			await waitForRetryDelay(delayMs, signal);
		}
	}
}

function invokePhaserImporterOnce(): Promise<PhaserModule> {
	if (cachedPhaserModule) {
		return Promise.resolve(cachedPhaserModule);
	}
	if (inFlightPhaserLoad) {
		return inFlightPhaserLoad;
	}

	const promise = import("phaser")
		.then((mod) => {
			const resolved = ("default" in mod ? mod.default : mod) as PhaserModule;
			if (!resolved) {
				throw new Error("Invalid Phaser module export");
			}
			cachedPhaserModule = resolved;
			return resolved;
		})
		.finally(() => {
			if (inFlightPhaserLoad === promise) {
				inFlightPhaserLoad = null;
			}
		});

	inFlightPhaserLoad = promise;
	return promise;
}

export function preloadPhaserModule(): void {
	if (!isBrowser()) return;
	if (!cachedPhaserModule && !inFlightPhaserLoad) {
		void invokePhaserImporterOnce().catch(() => {
			// Background preloads fail silently.
		});
	}
}

export async function loadPhaserModule(options?: {
	gameId?: string;
	signal?: AbortSignal;
}): Promise<PhaserModule> {
	if (cachedPhaserModule) {
		return cachedPhaserModule;
	}

	const signal = options?.signal;
	let attempt = 0;
	let onlineFailures = 0;

	while (true) {
		if (signal?.aborted) {
			throw createAbortError();
		}

		attempt += 1;
		const timeoutMs = Math.min(12_000 + (attempt - 1) * 3_000, 22_000);

		try {
			const loaderPromise =
				attempt === 1
					? invokePhaserImporterOnce()
					: ((inFlightPhaserLoad = null), invokePhaserImporterOnce());
			return await raceWithTimeoutAndAbort(loaderPromise, timeoutMs, signal);
		} catch (error) {
			if (isAbortError(error) || signal?.aborted) {
				throw createAbortError();
			}

			inFlightPhaserLoad = null;

			if (navigator.onLine !== false) {
				onlineFailures += 1;
			}

			if (onlineFailures === 2 && options?.gameId) {
				const reloaded = await recoverGameFromStaleBuild(options.gameId, signal);
				if (reloaded) {
					return new Promise<never>(() => {});
				}
			}

			const delayMs =
				navigator.onLine === false ? 3_000 : Math.min(400 * 2 ** Math.min(attempt - 1, 3), 3_500);
			await waitForRetryDelay(delayMs, signal);
		}
	}
}

function shouldSkipBackgroundPrefetch(): boolean {
	if (!isBrowser()) return true;
	const conn = (
		navigator as Navigator & {
			connection?: { saveData?: boolean; effectiveType?: string };
		}
	).connection;
	if (conn?.saveData) return true;
	if (
		conn?.effectiveType === "slow-2g" ||
		conn?.effectiveType === "2g" ||
		conn?.effectiveType === "3g"
	) {
		return true;
	}
	return false;
}

export type IdlePreloadOptions = {
	isPaused?: () => boolean;
	initialDelayMs?: number;
	betweenDelayMs?: number;
};

export function scheduleIdleGamePreloads(
	games: LoadableGame[],
	options?: IdlePreloadOptions,
): () => void {
	if (!isBrowser() || shouldSkipBackgroundPrefetch()) {
		return () => {};
	}

	const queue = games.filter((g) => !g.heavy && !loadedGameCache.has(g.id));
	if (queue.length === 0) {
		return () => {};
	}

	const initialDelayMs = options?.initialDelayMs ?? 1200;
	const betweenDelayMs = options?.betweenDelayMs ?? 350;
	let cancelled = false;
	let index = 0;
	let idleHandle: number | null = null;
	let timerHandle: number | null = null;
	let waitingForLoad = false;

	const win = window as Window & {
		requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
		cancelIdleCallback?: (id: number) => void;
	};

	const scheduleNext = (delayMs: number) => {
		if (cancelled || index >= queue.length) return;
		timerHandle = window.setTimeout(() => {
			timerHandle = null;
			if (cancelled || index >= queue.length) return;
			if (typeof win.requestIdleCallback === "function") {
				idleHandle = win.requestIdleCallback(runNext, { timeout: 3000 });
			} else {
				runNext();
			}
		}, delayMs);
	};

	const runNext = () => {
		idleHandle = null;
		if (cancelled || index >= queue.length) return;
		if (
			document.visibilityState !== "visible" ||
			navigator.onLine === false ||
			options?.isPaused?.()
		) {
			scheduleNext(1500);
			return;
		}

		// Skip games already warmed by hover/focus/click without wasting an idle slice.
		while (index < queue.length) {
			const candidate = queue[index];
			index += 1;
			if (!candidate || loadedGameCache.has(candidate.id) || inFlightGameLoads.has(candidate.id)) {
				continue;
			}
			void invokeGameImporterOnce(candidate)
				.catch(() => {
					// Background preloads fail silently.
				})
				.finally(() => {
					scheduleNext(betweenDelayMs);
				});
			return;
		}
	};

	const onWindowLoad = () => {
		waitingForLoad = false;
		scheduleNext(initialDelayMs);
	};

	if (document.readyState === "complete" || document.readyState === undefined) {
		scheduleNext(initialDelayMs);
	} else {
		waitingForLoad = true;
		window.addEventListener("load", onWindowLoad, { once: true });
	}

	return () => {
		cancelled = true;
		if (waitingForLoad) {
			window.removeEventListener("load", onWindowLoad);
		}
		if (timerHandle !== null) {
			window.clearTimeout(timerHandle);
		}
		if (idleHandle !== null && typeof win.cancelIdleCallback === "function") {
			win.cancelIdleCallback(idleHandle);
		}
	};
}
