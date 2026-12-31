import React, {
	memo,
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { FaArrowLeft, FaEye, FaPlay } from "react-icons/fa6";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import ModalDialog from "@/components/ModalDialog";
import { PlaygroundDismissProvider } from "./dismissContext";
import {
	consumePendingGameId,
	type GameImporter,
	getCachedGameComponent,
	loadGameModule,
	preloadGameModule,
	recoverGameFromStaleBuild,
	scheduleIdleGamePreloads,
} from "./gameLoader";

type Importer = GameImporter;
type GameId =
	| "chess"
	| "snakeGame"
	| "minesweeper"
	| "antSimulator"
	| "solarSystem"
	| "terminal"
	| "tankShooter"
	| "fallingSand"
	| "movingMountains"
	| "survivalShooter"
	| "tetris"
	| "binaryPong"
	| "sineWaves"
	| "voronoiWall"
	| "2048"
	| "pacman"
	| "newtonCannon"
	| "flappyBird"
	| "labyrinthExplorer";

type MobileSupport = "playable" | "view-only";

type GameBase = {
	id: GameId;
	img: string;
	importer: Importer;
	mobileSupport?: MobileSupport;
	heavy?: boolean;
	usesPhaser?: boolean;
};

type PlayableGame = GameBase & { mode: "play" };
type WatchGame = GameBase & { mode: "watch" };
type Game = PlayableGame | WatchGame;
type ModeFilter = "all" | "play" | "watch";

const games: Game[] = [
	{
		id: "chess",
		img: "playground/chess.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./chess/ChessPhaser"),
	},
	{
		id: "snakeGame",
		img: "playground/snake.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./snake-game/SnakePhaser"),
	},
	{
		id: "minesweeper",
		img: "playground/mine-sweeper.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./minesweeper/MineSweeper"),
	},
	{
		id: "antSimulator",
		img: "playground/ant-simulator.png",
		mode: "watch",
		mobileSupport: "playable",
		importer: () => import("./ant-simulator/AntSimulator"),
	},
	{
		id: "solarSystem",
		img: "playground/solar-system.png",
		mode: "watch",
		mobileSupport: "playable",
		heavy: true,
		importer: () => import("./solar-system/SolarSystem"),
	},
	{
		id: "terminal",
		img: "playground/terminal.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./terminal/Terminal"),
	},
	{
		id: "tankShooter",
		img: "playground/tank-shooter.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./tank-shooter/TankShooter"),
	},
	{
		id: "fallingSand",
		img: "playground/falling-sand.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./falling-sand/FallingSand"),
	},
	{
		id: "movingMountains",
		img: "playground/moving-mountains.png",
		mode: "watch",
		mobileSupport: "playable",
		importer: () => import("./moving-mountains/MovinMountains"),
	},
	{
		id: "survivalShooter",
		img: "playground/survival-shooter.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./survival-shooter/SurvivalShooter"),
	},
	{
		id: "tetris",
		img: "playground/tetris.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./tetris/Tetris"),
	},
	{
		id: "binaryPong",
		img: "playground/binary-pong.png",
		mode: "watch",
		mobileSupport: "playable",
		importer: () => import("./binary-pong/BinaryPong"),
	},
	{
		id: "sineWaves",
		img: "playground/sine-waves.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./sine-waves/SineWaves"),
	},
	{
		id: "voronoiWall",
		img: "playground/voronoi-wall.png",
		mode: "watch",
		mobileSupport: "playable",
		importer: () => import("./voronoi-wall/VoronoiWall"),
	},
	{
		id: "2048",
		img: "playground/2048.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./2048/2048"),
	},
	{
		id: "pacman",
		img: "playground/pacman.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./pacman/Pacman"),
	},
	{
		id: "newtonCannon",
		img: "playground/newton-cannon.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./newton-cannon/NewtonCannon"),
	},
	{
		id: "flappyBird",
		img: "playground/flappy-bird.png",
		mode: "play",
		mobileSupport: "playable",
		usesPhaser: true,
		importer: () => import("./flappy-bird/FlappyBird"),
	},
	{
		id: "labyrinthExplorer",
		img: "playground/labyrinth-explorer.png",
		mode: "play",
		mobileSupport: "playable",
		importer: () => import("./labyrinth-explorer/LabyrinthExplorer"),
	},
];

function useCardTilt(maxTiltDeg = 9, hoverScale = 1.025) {
	const containerRef = useRef<HTMLButtonElement | null>(null);
	const innerRef = useRef<HTMLDivElement | null>(null);
	const boundsRef = useRef<DOMRect | null>(null);
	const rafRef = useRef<number | null>(null);

	const setTransform = (rx: number, ry: number, scale = hoverScale) => {
		const el = innerRef.current;
		if (!el) return;
		el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`;
	};

	const handlePointerEnter = (e: React.PointerEvent<HTMLButtonElement>) => {
		if (e.pointerType === "touch") return;
		boundsRef.current = containerRef.current?.getBoundingClientRect() ?? null;
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
		if (e.pointerType === "touch") return;
		const container = containerRef.current;
		const inner = innerRef.current;
		if (!container || !inner) return;

		const rect = boundsRef.current ?? container.getBoundingClientRect();
		boundsRef.current = rect;
		const px = (e.clientX - rect.left) / rect.width;
		const py = (e.clientY - rect.top) / rect.height;

		const ry = (px - 0.5) * (maxTiltDeg * 2);
		const rx = (0.5 - py) * (maxTiltDeg * 2);

		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		rafRef.current = requestAnimationFrame(() => setTransform(rx, ry));
	};

	const handlePointerLeave = () => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		boundsRef.current = null;
		requestAnimationFrame(() => setTransform(0, 0, 1));
	};

	useEffect(
		() => () => {
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		},
		[],
	);

	return {
		containerRef,
		innerRef,
		handlePointerEnter,
		handlePointerMove,
		handlePointerLeave,
	};
}

type GameErrorBoundaryProps = {
	resetKey: string;
	loadingLabel: string;
	onExhausted?: () => void;
	children: React.ReactNode;
};

type GameErrorBoundaryState = {
	hasError: boolean;
	retryCount: number;
};

class GameErrorBoundary extends React.Component<
	GameErrorBoundaryProps,
	GameErrorBoundaryState
> {
	private retryTimer: number | null = null;

	override state: GameErrorBoundaryState = {
		hasError: false,
		retryCount: 0,
	};

	static getDerivedStateFromError(): Partial<GameErrorBoundaryState> {
		return { hasError: true };
	}

	override componentDidCatch() {
		if (typeof window === "undefined") return;
		if (this.state.retryCount >= 3) {
			this.props.onExhausted?.();
			return;
		}
		if (this.retryTimer !== null) {
			window.clearTimeout(this.retryTimer);
		}
		const delay = 220 * (this.state.retryCount + 1);
		this.retryTimer = window.setTimeout(() => {
			this.retryTimer = null;
			this.setState((prev) => ({
				hasError: false,
				retryCount: prev.retryCount + 1,
			}));
		}, delay);
	}

	override componentDidUpdate(prevProps: GameErrorBoundaryProps) {
		if (prevProps.resetKey !== this.props.resetKey) {
			if (this.retryTimer !== null) {
				window.clearTimeout(this.retryTimer);
				this.retryTimer = null;
			}
			if (this.state.hasError || this.state.retryCount !== 0) {
				this.setState({ hasError: false, retryCount: 0 });
			}
		}
	}

	override componentWillUnmount() {
		if (this.retryTimer !== null) {
			window.clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	override render() {
		if (this.state.hasError) {
			return (
				<div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
					<span
						aria-hidden="true"
						className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-purpleContrast"
					/>
					<p className="text-sm text-zinc-300">{this.props.loadingLabel}</p>
				</div>
			);
		}

		return (
			<React.Fragment key={this.state.retryCount}>
				{this.props.children}
			</React.Fragment>
		);
	}
}

const GameCard = memo(function GameCard({
	game,
	onClick,
	tiltEnabled,
}: {
	game: Game;
	onClick: (g: Game) => void;
	tiltEnabled: boolean;
}) {
	const { messages } = useI18n();
	const {
		containerRef,
		innerRef,
		handlePointerEnter,
		handlePointerMove,
		handlePointerLeave,
	} = useCardTilt(9, 1.025);
	const gameText = messages.playgroundPage.games[game.id];

	const warmGame = () => {
		preloadGameModule(game);
	};

	return (
		<button
			ref={containerRef}
			type="button"
			className="group block w-full cursor-pointer select-none text-left focus-visible:outline-none"
			style={{ perspective: "1000px" }}
			onPointerEnter={(e) => {
				warmGame();
				if (tiltEnabled) handlePointerEnter(e);
			}}
			onPointerDown={warmGame}
			onTouchStart={warmGame}
			onFocus={warmGame}
			onPointerMove={tiltEnabled ? handlePointerMove : undefined}
			onPointerLeave={tiltEnabled ? handlePointerLeave : undefined}
			onPointerCancel={tiltEnabled ? handlePointerLeave : undefined}
			onClick={() => onClick(game)}
		>
			<div
				ref={innerRef}
				className="flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 shadow-lg shadow-black/20 transition-[transform,border-color,box-shadow] duration-200 ease-out transform-gpu group-hover:border-purpleContrast/55 group-hover:shadow-xl group-hover:shadow-black/35 group-focus-visible:border-purpleContrast group-focus-visible:ring-2 group-focus-visible:ring-purpleContrast/40"
			>
				<div className="relative aspect-[4/3] w-full overflow-hidden bg-darkBg">
					<Image
						src={`/${game.img}`}
						alt={gameText.name}
						fill
						loading="lazy"
						className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
						draggable={false}
					/>
					<div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
					<span
						aria-hidden="true"
						className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-darkBg/80 text-wheat opacity-0 backdrop-blur-sm transition-all duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
					>
						{game.mode === "play" ? (
							<FaPlay className="ml-0.5 h-3 w-3" />
						) : (
							<FaEye className="h-3.5 w-3.5" />
						)}
					</span>
				</div>

				<div className="flex flex-1 flex-col p-3.5 sm:p-4">
					<div className="flex items-center justify-between gap-2">
						<h3 className="truncate text-sm font-semibold text-wheat transition-colors group-hover:text-white sm:text-[15px]">
							{gameText.name}
						</h3>
						<span
							aria-hidden="true"
							className={`h-2 w-2 shrink-0 rounded-full ${
								game.mode === "play" ? "bg-emerald-400/80" : "bg-sky-400/80"
							}`}
						/>
					</div>
					<p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-400">
						{gameText.description}
					</p>
				</div>
			</div>
		</button>
	);
});

const GameShelf: React.FC<{
	title: string;
	description: string;
	games: Game[];
	onOpen: (g: Game) => void;
	tiltEnabled: boolean;
}> = ({ title, description, games, onOpen, tiltEnabled }) => {
	return (
		<section>
			<div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
				<div className="flex items-baseline gap-2.5">
					<h2 className="text-2xl font-somerton uppercase text-wheat">
						{title}
					</h2>
					<span className="text-xs font-medium tabular-nums text-zinc-500">
						{games.length}
					</span>
				</div>
				<p className="text-sm text-zinc-400">{description}</p>
			</div>

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
				{games.map((game) => (
					<GameCard
						key={game.id}
						game={game}
						onClick={onOpen}
						tiltEnabled={tiltEnabled}
					/>
				))}
			</div>
		</section>
	);
};

const Playground: React.FC = () => {
	const { messages } = useI18n();
	const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
	const [selectedGame, setSelectedGame] = useState<Game | null>(null);
	const [SelectedComponent, setSelectedComponent] =
		useState<React.ComponentType | null>(null);
	const [isMobileViewport, setIsMobileViewport] = useState(false);
	const [isCardTiltEnabled, setIsCardTiltEnabled] = useState(false);
	const [isGameMountReady, setIsGameMountReady] = useState(false);
	const [gameMountVersion, setGameMountVersion] = useState(0);
	const [exitArmed, setExitArmed] = useState(false);
	const [mobileViewportBox, setMobileViewportBox] = useState<{
		height: number;
		offsetTop: number;
	} | null>(null);
	const gameViewportRef = useRef<HTMLDivElement | null>(null);
	const tryDismissInGameRef = useRef<() => boolean>(() => false);
	const gameOpenedAtRef = useRef(0);
	const exitArmTimerRef = useRef<number | null>(null);

	const playable = useMemo(() => games.filter((g) => g.mode === "play"), []);
	const watchOnly = useMemo(() => games.filter((g) => g.mode === "watch"), []);

	useEffect(() => {
		if (typeof window === "undefined") {
			return;
		}

		const mediaQuery = window.matchMedia("(max-width: 767px)");
		const syncViewport = () => setIsMobileViewport(mediaQuery.matches);

		syncViewport();
		mediaQuery.addEventListener("change", syncViewport);

		return () => {
			mediaQuery.removeEventListener("change", syncViewport);
		};
	}, []);

	// Automatically restore a game if a stale deployment triggered a seamless reload.
	useEffect(() => {
		const pendingId = consumePendingGameId();
		if (pendingId) {
			const match = games.find((g) => g.id === pendingId);
			if (match) {
				preloadGameModule(match);
				gameOpenedAtRef.current = performance.now();
				setSelectedGame(match);
			}
		}
		return scheduleIdleGamePreloads(games);
	}, []);

	useEffect(() => {
		if (!selectedGame) {
			setSelectedComponent(null);
			return;
		}

		const cached = getCachedGameComponent(selectedGame.id);
		if (cached) {
			setSelectedComponent(() => cached);
			return;
		}

		const controller = new AbortController();
		setSelectedComponent(null);

		void loadGameModule(selectedGame, {
			signal: controller.signal,
		})
			.then((component) => {
				if (!controller.signal.aborted) {
					setSelectedComponent(() => component);
				}
			})
			.catch(() => {
				// Aborted when the modal closes or user switches games.
			});

		return () => {
			controller.abort();
		};
	}, [selectedGame]);

	useEffect(() => {
		if (typeof window === "undefined") {
			return;
		}

		const motionQuery = window.matchMedia(
			"(prefers-reduced-motion: no-preference)",
		);
		const syncTilt = () => setIsCardTiltEnabled(motionQuery.matches);

		syncTilt();
		motionQuery.addEventListener("change", syncTilt);

		return () => {
			motionQuery.removeEventListener("change", syncTilt);
		};
	}, []);

	const clearExitArm = useCallback(() => {
		if (exitArmTimerRef.current !== null) {
			window.clearTimeout(exitArmTimerRef.current);
			exitArmTimerRef.current = null;
		}
		setExitArmed(false);
	}, []);

	useEffect(() => clearExitArm, [clearExitArm]);

	const openGame = useCallback(
		(g: Game) => {
			preloadGameModule(g);
			const cached = getCachedGameComponent(g.id);
			clearExitArm();
			gameOpenedAtRef.current = performance.now();
			startTransition(() => {
				setSelectedGame(g);
				setSelectedComponent(() => cached);
			});
		},
		[clearExitArm],
	);
	const closeGame = useCallback(() => {
		clearExitArm();
		startTransition(() => {
			setSelectedGame(null);
			setSelectedComponent(null);
		});
	}, [clearExitArm]);

	const requestExitGame = useCallback(() => {
		if (!selectedGame) return;
		const elapsedMs = performance.now() - gameOpenedAtRef.current;
		const needsConfirm = selectedGame.mode === "play" && elapsedMs >= 4000;
		if (!needsConfirm || exitArmed) {
			closeGame();
			return;
		}
		setExitArmed(true);
		if (exitArmTimerRef.current !== null) {
			window.clearTimeout(exitArmTimerRef.current);
		}
		exitArmTimerRef.current = window.setTimeout(() => {
			exitArmTimerRef.current = null;
			setExitArmed(false);
		}, 3000);
	}, [closeGame, exitArmed, selectedGame]);

	const handleDialogRequestClose = useCallback(() => {
		if (tryDismissInGameRef.current()) {
			clearExitArm();
			return;
		}
		requestExitGame();
	}, [clearExitArm, requestExitGame]);
	const selectedGameText = selectedGame
		? messages.playgroundPage.games[selectedGame.id]
		: null;

	const isOpen = !!selectedGame;
	const gameComponentKey = selectedGame
		? `${selectedGame.id}-${gameMountVersion}`
		: "playground-game";

	// Keep full-screen mobile modals pinned to the live visualViewport so soft keyboards
	// (Android & iOS) never push headers off-screen or shift elements on input/submit.
	useEffect(() => {
		if (!isOpen || !isMobileViewport || typeof window === "undefined") {
			setMobileViewportBox(null);
			return;
		}
		const vv = window.visualViewport;
		if (!vv) {
			setMobileViewportBox(null);
			return;
		}

		let rafId = 0;
		const syncVisualBox = () => {
			window.cancelAnimationFrame(rafId);
			rafId = window.requestAnimationFrame(() => {
				const h = Math.round(vv.height);
				const top = Math.max(0, Math.round(vv.offsetTop));
				const keyboardOrShiftActive =
					Math.abs(window.innerHeight - h) > 24 || top > 0;
				setMobileViewportBox((prev) => {
					if (!keyboardOrShiftActive) {
						return prev === null ? prev : null;
					}
					if (prev && prev.height === h && prev.offsetTop === top) {
						return prev;
					}
					return { height: h, offsetTop: top };
				});
			});
		};

		syncVisualBox();
		vv.addEventListener("resize", syncVisualBox);
		vv.addEventListener("scroll", syncVisualBox);
		return () => {
			window.cancelAnimationFrame(rafId);
			vv.removeEventListener("resize", syncVisualBox);
			vv.removeEventListener("scroll", syncVisualBox);
			setMobileViewportBox(null);
		};
	}, [isOpen, isMobileViewport]);

	useEffect(() => {
		if (!isOpen) {
			setIsGameMountReady(false);
			return;
		}

		let cancelled = false;
		let ready = false;
		let rafId = 0;
		let fallbackTimer = 0;
		let observer: ResizeObserver | null = null;
		let observedNode: HTMLDivElement | null = null;
		let stableSince = 0;
		let lastSignature = "";
		const startedAt = performance.now();
		const MIN_VIEWPORT_WIDTH = 160;
		const MIN_VIEWPORT_HEIGHT = 120;
		// Mobile modals have no CSS scale transform, so they settle almost immediately;
		// desktop modals finish their scale(0.97 -> 1) transition in ~220ms.
		const STABLE_FOR_MS = isMobileViewport ? 32 : 90;
		const MAX_WAIT_MS = isMobileViewport ? 140 : 280;

		const stopObserving = () => {
			observer?.disconnect();
			observer = null;
			observedNode = null;
		};

		const markReady = () => {
			if (cancelled || ready) {
				return;
			}

			ready = true;
			window.clearTimeout(fallbackTimer);
			window.cancelAnimationFrame(rafId);
			stopObserving();
			setIsGameMountReady(true);
			setGameMountVersion((version) => version + 1);
		};

		const scheduleCheck = () => {
			if (cancelled || ready) return;
			window.cancelAnimationFrame(rafId);
			rafId = window.requestAnimationFrame(waitForStableViewport);
		};

		const waitForStableViewport = () => {
			if (cancelled || ready) {
				return;
			}

			const now = performance.now();
			const elapsed = now - startedAt;
			const viewport = gameViewportRef.current;
			if (!viewport) {
				if (elapsed >= MAX_WAIT_MS) {
					markReady();
					return;
				}
				scheduleCheck();
				return;
			}

			if (observedNode !== viewport) {
				stopObserving();
				if (typeof ResizeObserver !== "undefined") {
					observer = new ResizeObserver(() => {
						if (ready || cancelled) return;
						scheduleCheck();
					});
					observer.observe(viewport);
					observedNode = viewport;
				}
			}

			const rect = viewport.getBoundingClientRect();
			const width = Math.round(viewport.clientWidth || rect.width);
			const height = Math.round(viewport.clientHeight || rect.height);
			const hasAnySize = width > 0 && height > 0;
			const hasUsableSize =
				width >= MIN_VIEWPORT_WIDTH && height >= MIN_VIEWPORT_HEIGHT;

			if (elapsed >= MAX_WAIT_MS) {
				markReady();
				return;
			}

			if (!hasUsableSize) {
				stableSince = 0;
				lastSignature = "";
				if (hasAnySize && elapsed >= MAX_WAIT_MS * 0.75) {
					markReady();
					return;
				}
			} else {
				const nextSignature = `${width}x${height}`;
				if (nextSignature === lastSignature) {
					if (stableSince > 0 && now - stableSince >= STABLE_FOR_MS) {
						markReady();
						return;
					}
				} else {
					lastSignature = nextSignature;
					stableSince = now;
				}
			}

			scheduleCheck();
		};

		setIsGameMountReady(false);
		// Hard wall-clock deadline guarantees the game never stalls on "Loading..."
		// even if rAF is throttled or mobile viewport chrome keeps resizing.
		fallbackTimer = window.setTimeout(markReady, MAX_WAIT_MS + 40);
		scheduleCheck();

		return () => {
			cancelled = true;
			window.clearTimeout(fallbackTimer);
			stopObserving();
			window.cancelAnimationFrame(rafId);
		};
	}, [isOpen, selectedGame?.id, isMobileViewport]);

	useEffect(() => {
		if (!isOpen) {
			return;
		}

		const isInteractiveTarget = (target: EventTarget | null) => {
			if (!(target instanceof HTMLElement)) {
				return false;
			}
			if (target.isContentEditable) {
				return true;
			}
			return Boolean(
				target.closest(
					"input, textarea, select, button, a, [contenteditable='true']",
				),
			);
		};

		const blockKeys = (e: KeyboardEvent) => {
			if (isInteractiveTarget(e.target)) {
				return;
			}

			const keys = [
				"ArrowUp",
				"ArrowDown",
				"ArrowLeft",
				"ArrowRight",
				" ",
				"Spacebar",
				"PageUp",
				"PageDown",
				"Home",
				"End",
			];
			if (keys.includes(e.key)) e.preventDefault();
		};
		window.addEventListener("keydown", blockKeys, { passive: false });

		return () => {
			window.removeEventListener("keydown", blockKeys);
		};
	}, [isOpen]);

	const filterTabs: { id: ModeFilter; label: string; count: number }[] = [
		{
			id: "all",
			label: messages.playgroundPage.totalProjects,
			count: games.length,
		},
		{
			id: "play",
			label: messages.playgroundPage.badges.playable,
			count: playable.length,
		},
		{
			id: "watch",
			label: messages.playgroundPage.badges.watchOnly,
			count: watchOnly.length,
		},
	];

	return (
		<>
			<div className="min-h-screen bg-darkBg">
				<main
					id="main-content"
					tabIndex={-1}
					className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8"
				>
						<div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-5 lg:flex-row lg:items-end lg:justify-between">
							<div className="max-w-2xl">
								<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-4xl">
									{messages.playgroundPage.title}
								</h1>
								<p className="mt-1.5 text-sm leading-6 text-zinc-400">
									{messages.playgroundPage.description}
								</p>
							</div>

							<div
								role="tablist"
								aria-label={messages.common.playground}
								className="inline-flex w-fit flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-lessDarkBg/90 p-1"
							>
								{filterTabs.map((tab) => {
									const active = modeFilter === tab.id;
									return (
										<button
											key={tab.id}
											type="button"
											role="tab"
											aria-selected={active}
											onClick={() => setModeFilter(tab.id)}
											className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
												active
													? "bg-purpleContrast/18 text-wheat ring-1 ring-inset ring-purpleContrast/45"
													: "text-zinc-400 hover:bg-greyBg/70 hover:text-wheat"
											}`}
										>
											<span>{tab.label}</span>
											<span className="tabular-nums text-zinc-500">
												{tab.count}
											</span>
										</button>
									);
								})}
							</div>
						</div>

						<div className="mt-6 space-y-10">
							{(modeFilter === "all" || modeFilter === "play") && (
								<GameShelf
									title={messages.playgroundPage.playableTitle}
									description={messages.playgroundPage.playableDescription}
									games={playable}
									onOpen={openGame}
									tiltEnabled={isCardTiltEnabled}
								/>
							)}
							{(modeFilter === "all" || modeFilter === "watch") &&
								watchOnly.length > 0 && (
									<GameShelf
										title={messages.playgroundPage.watchOnlyTitle}
										description={messages.playgroundPage.watchOnlyDescription}
										games={watchOnly}
										onOpen={openGame}
										tiltEnabled={isCardTiltEnabled}
									/>
								)}
						</div>
				</main>
			</div>

			<ModalDialog
				isOpen={isOpen}
				onClose={closeGame}
				onRequestClose={handleDialogRequestClose}
				dismissOnBackdropClick={false}
				ariaLabelledBy="game-title"
				className="playground-modal-dialog"
			>
				{selectedGame ? (
					<div
						className="relative flex h-dvh w-full flex-col overflow-hidden rounded-none border-0 bg-lessDarkBg shadow-2xl shadow-black/60 md:h-[min(92dvh,1000px)] md:rounded-2xl md:border md:border-zinc-800"
						style={
							isMobileViewport && mobileViewportBox
								? {
										height: `${mobileViewportBox.height}px`,
										transform:
											mobileViewportBox.offsetTop > 0
												? `translate3d(0, ${mobileViewportBox.offsetTop}px, 0)`
												: undefined,
									}
								: undefined
						}
					>
						<div className="relative z-20 flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-lessDarkBg px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 md:px-5 md:py-3">
							<div className="flex min-w-0 items-center gap-2.5 md:gap-3">
								<button
									type="button"
									onClick={(e) => {
										e.currentTarget.blur();
										requestExitGame();
									}}
									aria-label={
										exitArmed
											? messages.playgroundPage.leaveConfirm
											: messages.playgroundPage.closeGame
									}
									title={
										exitArmed
											? messages.playgroundPage.leaveConfirm
											: messages.playgroundPage.closeGame
									}
									className={`inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] pointer-coarse:h-11 md:h-9 ${
										exitArmed
											? "border-rose-500/65 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
											: "border-zinc-800 bg-darkBg/80 text-zinc-200 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
									}`}
								>
									<FaArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
									<span className={exitArmed ? "inline" : "hidden sm:inline"}>
										{exitArmed
											? messages.playgroundPage.leaveConfirm
											: messages.playgroundPage.backToPlayground}
									</span>
								</button>

								<span
									aria-hidden="true"
									className="h-5 w-px shrink-0 bg-zinc-800"
								/>

								<div className="min-w-0">
									<div className="flex items-center gap-2">
										<h2
											id="game-title"
											className="truncate font-somerton text-lg uppercase tracking-[0.06em] text-wheat sm:text-xl"
											title={selectedGameText?.name}
										>
											{selectedGameText?.name}
										</h2>
										<span
											className={`hidden rounded-md px-2 py-0.5 text-[11px] font-medium sm:inline-block ${
												selectedGame.mode === "play"
													? "bg-emerald-500/15 text-emerald-300"
													: "bg-sky-500/15 text-sky-300"
											}`}
										>
											{selectedGame.mode === "play"
												? messages.playgroundPage.badges.playable
												: messages.playgroundPage.badges.watchOnly}
										</span>
									</div>
									{selectedGameText?.description &&
									selectedGameText.description.trim().toLowerCase() !==
										selectedGameText.name.trim().toLowerCase() ? (
										<p className="hidden truncate text-xs text-zinc-400 sm:block">
											{selectedGameText.description}
										</p>
									) : null}
								</div>
							</div>
						</div>

						{isMobileViewport && selectedGame.mobileSupport !== "playable" ? (
							<div className="shrink-0 border-b border-amber-300/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
								<p className="font-semibold uppercase tracking-[0.14em] text-amber-200/90">
									{messages.playgroundPage.mobileNoticeTitle}
								</p>
								<p className="mt-0.5 leading-4 text-amber-100/90">
									{messages.playgroundPage.mobileNoticeBody}
								</p>
							</div>
						) : null}

						<div
							ref={gameViewportRef}
							onPointerDownCapture={() => {
								if (exitArmed) clearExitArm();
							}}
							className="min-h-0 flex-1 overflow-hidden"
							style={{
								contain: "layout paint style",
								isolation: "isolate",
							}}
						>
							<PlaygroundDismissProvider tryDismissRef={tryDismissInGameRef}>
								{SelectedComponent && isGameMountReady ? (
									<GameErrorBoundary
										resetKey={gameComponentKey}
										loadingLabel={messages.playgroundPage.loading}
										onExhausted={() => {
											void recoverGameFromStaleBuild(selectedGame.id);
										}}
									>
										<SelectedComponent key={gameComponentKey} />
									</GameErrorBoundary>
								) : (
									<div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
										<span
											aria-hidden="true"
											className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-purpleContrast"
										/>
										<p className="text-sm text-zinc-300">
											{messages.playgroundPage.loading}
										</p>
									</div>
								)}
							</PlaygroundDismissProvider>
						</div>
					</div>
				) : null}
			</ModalDialog>
			<Footer />
		</>
	);
};

export default Playground;
