import { useCallback, useRef, useSyncExternalStore } from "react";

type Listener = () => void;

export class DraftStore<T extends Record<string, unknown>> {
	private values: T;
	private listeners = new Set<Listener>();
	private fieldListeners = new Map<keyof T, Set<Listener>>();

	constructor(initialValues: T) {
		this.values = { ...initialValues };
	}

	getValues(): T {
		return this.values;
	}

	getField<K extends keyof T>(key: K): T[K] {
		return this.values[key];
	}

	setField<K extends keyof T>(key: K, value: T[K]): void {
		if (Object.is(this.values[key], value)) {
			return;
		}
		this.values = { ...this.values, [key]: value };
		this.notifyFields([key]);
	}

	setFields(patch: Partial<T>): void {
		const changedKeys: Array<keyof T> = [];
		for (const key of Object.keys(patch) as Array<keyof T>) {
			const nextVal = patch[key] as T[keyof T];
			if (!Object.is(this.values[key], nextVal)) {
				changedKeys.push(key);
			}
		}
		if (changedKeys.length === 0) {
			return;
		}
		this.values = { ...this.values, ...patch };
		this.notifyFields(changedKeys);
	}

	reset(nextValues: T): void {
		const changedKeys: Array<keyof T> = [];
		for (const key of Object.keys(nextValues) as Array<keyof T>) {
			if (!Object.is(this.values[key], nextValues[key])) {
				changedKeys.push(key);
			}
		}
		if (changedKeys.length === 0) {
			return;
		}
		this.values = { ...nextValues };
		this.notifyFields(changedKeys);
	}

	subscribe = (listener: Listener): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	subscribeField = <K extends keyof T>(key: K, listener: Listener): (() => void) => {
		let set = this.fieldListeners.get(key);
		if (!set) {
			set = new Set<Listener>();
			this.fieldListeners.set(key, set);
		}
		set.add(listener);
		return () => {
			set?.delete(listener);
			if (set && set.size === 0) {
				this.fieldListeners.delete(key);
			}
		};
	};

	private notifyFields(keys: Array<keyof T>): void {
		for (const key of keys) {
			const set = this.fieldListeners.get(key);
			if (set) {
				for (const listener of set) {
					listener();
				}
			}
		}
		for (const listener of this.listeners) {
			listener();
		}
	}
}

export function useDraftStore<T extends Record<string, unknown>>(initialValues: T): DraftStore<T> {
	const storeRef = useRef<DraftStore<T> | null>(null);
	if (!storeRef.current) {
		storeRef.current = new DraftStore(initialValues);
	}
	return storeRef.current;
}

export function useDraftField<T extends Record<string, unknown>, K extends keyof T>(
	store: DraftStore<T>,
	key: K,
): T[K] {
	const subscribe = useCallback(
		(listener: Listener) => store.subscribeField(key, listener),
		[key, store],
	);
	const getSnapshot = useCallback(() => store.getField(key), [key, store]);
	return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useDraftSelector<T extends Record<string, unknown>, R>(
	store: DraftStore<T>,
	selector: (values: T) => R,
	isEqual: (a: R, b: R) => boolean = Object.is,
): R {
	const cacheRef = useRef<{ initialized: boolean; value: R }>({
		initialized: false,
		value: undefined as R,
	});
	const getSnapshot = useCallback(() => {
		const next = selector(store.getValues());
		if (cacheRef.current.initialized && isEqual(cacheRef.current.value, next)) {
			return cacheRef.current.value;
		}
		cacheRef.current = { initialized: true, value: next };
		return next;
	}, [isEqual, selector, store]);

	return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
