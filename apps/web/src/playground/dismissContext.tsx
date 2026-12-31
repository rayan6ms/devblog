import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";

type DismissHandler = () => void;

type DismissRegistry = {
	register: (handler: DismissHandler) => () => void;
};

const PlaygroundDismissContext = createContext<DismissRegistry | null>(null);

export function PlaygroundDismissProvider({
	tryDismissRef,
	children,
}: {
	tryDismissRef: React.MutableRefObject<() => boolean>;
	children: ReactNode;
}) {
	const stackRef = useRef<DismissHandler[]>([]);

	const register = useCallback((handler: DismissHandler) => {
		stackRef.current.push(handler);
		return () => {
			const idx = stackRef.current.lastIndexOf(handler);
			if (idx !== -1) {
				stackRef.current.splice(idx, 1);
			}
		};
	}, []);

	useEffect(() => {
		tryDismissRef.current = () => {
			const top = stackRef.current[stackRef.current.length - 1];
			if (!top) return false;
			top();
			return true;
		};
		return () => {
			tryDismissRef.current = () => false;
		};
	}, [tryDismissRef]);

	const value = useMemo(() => ({ register }), [register]);

	return (
		<PlaygroundDismissContext.Provider value={value}>
			{children}
		</PlaygroundDismissContext.Provider>
	);
}

/**
 * Registers an in-game drawer, popover, or dismissible panel so pressing Escape
 * dismisses that in-game UI first instead of exiting the Playground game.
 */
export function useRegisterPlaygroundDismiss(
	active: boolean,
	onDismiss: DismissHandler,
): void {
	const ctx = useContext(PlaygroundDismissContext);
	const onDismissRef = useRef(onDismiss);
	onDismissRef.current = onDismiss;

	useEffect(() => {
		if (!active || !ctx) return;
		return ctx.register(() => onDismissRef.current());
	}, [active, ctx]);
}
