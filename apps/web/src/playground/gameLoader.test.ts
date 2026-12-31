import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	consumePendingGameId,
	getCachedGameComponent,
	type LoadableGame,
	loadGameModule,
	preloadGameModule,
} from "./gameLoader";

type Listener = () => void;

function installMockBrowser() {
	const storage = new Map<string, string>();
	const winListeners = new Map<string, Set<Listener>>();
	const docListeners = new Map<string, Set<Listener>>();
	let reloadCount = 0;
	let online = true;
	let serverReachable = true;

	const mockWindow = {
		sessionStorage: {
			getItem: (k: string) => storage.get(k) ?? null,
			setItem: (k: string, v: string) => {
				storage.set(k, v);
			},
			removeItem: (k: string) => {
				storage.delete(k);
			},
		},
		location: {
			href: "https://example.com/playground",
			reload: () => {
				reloadCount += 1;
			},
		},
		setTimeout: globalThis.setTimeout.bind(globalThis),
		clearTimeout: globalThis.clearTimeout.bind(globalThis),
		addEventListener: (event: string, fn: Listener) => {
			if (!winListeners.has(event)) winListeners.set(event, new Set());
			winListeners.get(event)?.add(fn);
		},
		removeEventListener: (event: string, fn: Listener) => {
			winListeners.get(event)?.delete(fn);
		},
		dispatch: (event: string) => {
			for (const fn of winListeners.get(event) ?? []) fn();
		},
	};

	const mockDocument = {
		visibilityState: "visible",
		addEventListener: (event: string, fn: Listener) => {
			if (!docListeners.has(event)) docListeners.set(event, new Set());
			docListeners.get(event)?.add(fn);
		},
		removeEventListener: (event: string, fn: Listener) => {
			docListeners.get(event)?.delete(fn);
		},
	};

	Object.defineProperty(globalThis, "window", {
		value: mockWindow,
		configurable: true,
		writable: true,
	});
	Object.defineProperty(globalThis, "document", {
		value: mockDocument,
		configurable: true,
		writable: true,
	});
	Object.defineProperty(globalThis, "navigator", {
		value: {
			get onLine() {
				return online;
			},
		},
		configurable: true,
		writable: true,
	});
	Object.defineProperty(globalThis, "fetch", {
		value: async () => {
			if (!serverReachable) {
				throw new Error("Network down");
			}
			return { ok: true };
		},
		configurable: true,
		writable: true,
	});

	return {
		storage,
		getReloadCount: () => reloadCount,
		setOnline: (value: boolean) => {
			online = value;
			if (value) {
				mockWindow.dispatch("online");
			}
		},
		setServerReachable: (value: boolean) => {
			serverReachable = value;
		},
	};
}

describe("playground gameLoader", () => {
	let env: ReturnType<typeof installMockBrowser>;
	let originalWindow: unknown;
	let originalDocument: unknown;
	let originalNavigator: unknown;
	let originalFetch: unknown;

	beforeEach(() => {
		originalWindow = globalThis.window;
		originalDocument = globalThis.document;
		originalNavigator = globalThis.navigator;
		originalFetch = globalThis.fetch;
		env = installMockBrowser();
	});

	afterEach(() => {
		Object.defineProperty(globalThis, "window", {
			value: originalWindow,
			configurable: true,
			writable: true,
		});
		Object.defineProperty(globalThis, "document", {
			value: originalDocument,
			configurable: true,
			writable: true,
		});
		Object.defineProperty(globalThis, "navigator", {
			value: originalNavigator,
			configurable: true,
			writable: true,
		});
		Object.defineProperty(globalThis, "fetch", {
			value: originalFetch,
			configurable: true,
			writable: true,
		});
	});

	it("deduplicates preload + load and caches synchronously", async () => {
		const Comp = () => null;
		let calls = 0;
		const game: LoadableGame = {
			id: "test-dedupe",
			importer: async () => {
				calls += 1;
				await new Promise((r) => setTimeout(r, 15));
				return { default: Comp };
			},
		};

		preloadGameModule(game);
		const loaded = await loadGameModule(game);
		expect(loaded).toBe(Comp);
		expect(calls).toBe(1);
		expect(getCachedGameComponent("test-dedupe")).toBe(Comp);

		const loadedAgain = await loadGameModule(game);
		expect(loadedAgain).toBe(Comp);
		expect(calls).toBe(1);
	});

	it("recovers from a hung dynamic import via timeout and retry", async () => {
		const Comp = () => null;
		let calls = 0;
		const game: LoadableGame = {
			id: "test-hang-recovery",
			importer: () => {
				calls += 1;
				if (calls === 1) {
					// Simulate a stalled VPN/HTTP2 socket that never settles.
					return new Promise(() => {});
				}
				return Promise.resolve({ default: Comp });
			},
		};

		const loaded = await loadGameModule(game, {
			timeoutMs: 40,
			retryBaseDelayMs: 10,
		});
		expect(loaded).toBe(Comp);
		expect(calls).toBe(2);
		expect(env.getReloadCount()).toBe(0);
	});

	it("does not reload when offline and wakes up immediately when online returns", async () => {
		const Comp = () => null;
		let calls = 0;
		env.setOnline(false);
		env.setServerReachable(false);

		const game: LoadableGame = {
			id: "test-offline-retry",
			importer: async () => {
				calls += 1;
				if (calls <= 2) {
					throw new Error("Offline");
				}
				return { default: Comp };
			},
		};

		const loadPromise = loadGameModule(game, {
			timeoutMs: 100,
			retryBaseDelayMs: 50,
		});

		setTimeout(() => {
			env.setServerReachable(true);
			env.setOnline(true);
		}, 40);

		const loaded = await loadPromise;
		expect(loaded).toBe(Comp);
		expect(env.getReloadCount()).toBe(0);
		expect(calls).toBe(3);
	});

	it("triggers a single guarded auto-reload and restores pending game on stale build", async () => {
		env.setOnline(true);
		env.setServerReachable(true);
		const controller = new AbortController();
		let calls = 0;

		const game: LoadableGame = {
			id: "newtonCannon",
			importer: async () => {
				calls += 1;
				throw new TypeError("Failed to fetch dynamically imported module");
			},
		};

		void loadGameModule(game, {
			signal: controller.signal,
			timeoutMs: 80,
			retryBaseDelayMs: 10,
		}).catch(() => {});

		await new Promise((r) => setTimeout(r, 120));
		controller.abort();

		expect(calls).toBe(2);
		expect(env.getReloadCount()).toBe(1);
		expect(consumePendingGameId()).toBe("newtonCannon");
		// Consuming clears the pending game immediately.
		expect(consumePendingGameId()).toBeNull();
	});
});
