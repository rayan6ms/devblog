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
	webpImg: string;
	importer: Importer;
	mobileSupport?: MobileSupport;
	heavy?: boolean;
	usesPhaser?: boolean;
};

type PlayableGame = GameBase & { mode: "play" };
type WatchGame = GameBase & { mode: "watch" };
type Game = PlayableGame | WatchGame;
type ModeFilter = "all" | "play" | "watch";

const THUMB_WIDTH = 640;
const THUMB_HEIGHT = 480;
const EAGER_CARD_COUNT = 5;

const BLOCKED_GAME_KEYS = new Set([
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
]);

function withWebp<T extends { img: string }>(entry: T): T & { webpImg: string } {
	return {
		...entry,
		webpImg: entry.img.replace(/\.png$/, ".webp"),
	};
}

const games: Game[] = [
	withWebp({
		id: "chess" as const,
		img: "playground/chess.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		usesPhaser: true,
		importer: () => import("./chess/ChessPhaser"),
	}),
	withWebp({
		id: "snakeGame" as const,
		img: "playground/snake.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		usesPhaser: true,
		importer: () => import("./snake-game/SnakePhaser"),
	}),
	withWebp({
		id: "minesweeper" as const,
		img: "playground/mine-sweeper.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		usesPhaser: true,
		importer: () => import("./minesweeper/MineSweeper"),
	}),
	withWebp({
		id: "antSimulator" as const,
		img: "playground/ant-simulator.png",
		mode: "watch" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./ant-simulator/AntSimulator"),
	}),
	withWebp({
		id: "solarSystem" as const,
		img: "playground/solar-system.png",
		mode: "watch" as const,
		mobileSupport: "playable" as const,
		heavy: true,
		importer: () => import("./solar-system/SolarSystem"),
	}),
	withWebp({
		id: "terminal" as const,
		img: "playground/terminal.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./terminal/Terminal"),
	}),
	withWebp({
		id: "tankShooter" as const,
		img: "playground/tank-shooter.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./tank-shooter/TankShooter"),
	}),
	withWebp({
		id: "fallingSand" as const,
		img: "playground/falling-sand.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./falling-sand/FallingSand"),
	}),
	withWebp({
		id: "movingMountains" as const,
		img: "playground/moving-mountains.png",
		mode: "watch" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./moving-mountains/MovinMountains"),
	}),
	withWebp({
		id: "survivalShooter" as const,
		img: "playground/survival-shooter.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./survival-shooter/SurvivalShooter"),
	}),
	withWebp({
		id: "tetris" as const,
		img: "playground/tetris.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		usesPhaser: true,
		importer: () => import("./tetris/Tetris"),
	}),
	withWebp({
		id: "binaryPong" as const,
		img: "playground/binary-pong.png",
		mode: "watch" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./binary-pong/BinaryPong"),
	}),
	withWebp({
		id: "sineWaves" as const,
		img: "playground/sine-waves.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./sine-waves/SineWaves"),
	}),
	withWebp({
		id: "voronoiWall" as const,
		img: "playground/voronoi-wall.png",
		mode: "watch" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./voronoi-wall/VoronoiWall"),
	}),
	withWebp({
		id: "2048" as const,
		img: "playground/2048.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		usesPhaser: true,
		importer: () => import("./2048/2048"),
	}),
	withWebp({
		id: "pacman" as const,
		img: "playground/pacman.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./pacman/Pacman"),
	}),
	withWebp({
		id: "newtonCannon" as const,
		img: "playground/newton-cannon.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./newton-cannon/NewtonCannon"),
	}),
	withWebp({
		id: "flappyBird" as const,
		img: "playground/flappy-bird.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./flappy-bird/FlappyBird"),
	}),
	withWebp({
		id: "labyrinthExplorer" as const,
		img: "playground/labyrinth-explorer.png",
		mode: "play" as const,
		mobileSupport: "playable" as const,
		importer: () => import("./labyrinth-explorer/LabyrinthExplorer"),
	}),
];

const PLAYABLE_GAMES = games.filter((g) => g.mode === "play");
const WATCH_ONLY_GAMES = games.filter((g) => g.mode === "watch");
const GAMES_BY_ID = new Map<GameId, Game>(games.map((g) => [g.id, g]));

const MemoFooter = memo(Footer);

function useCardTilt(maxTiltDeg = 9, hoverScale = 1.025) {
	const containerRef = useRef<HTMLButtonElement | null>(null);
	const innerRef = useRef<HTMLDivElement | null>(null);
	const boundsRef = useRef<DOMRect | null>(null);
	const rafRef = useRef<number | null>(null);

	const handlePointerEnter = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
		if (e.pointerType === "touch") return;
		boundsRef.current = containerRef.current?.getBoundingClientRect() ?? null;
		const el = innerRef.current;
		if (el) {
			el.dataset.tilting = "true";
		}
	}, []);

	const handlePointerMove = useCallback(
		(e: React.PointerEvent<HTMLButtonElement>) => {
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

			if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
			rafRef.current = requestAnimationFrame(() => {
				rafRef.current = null;
				const el = innerRef.current;
				if (!el) return;
				el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) scale(${hoverScale})`;
			});
		},
		[hoverScale, maxTiltDeg],
	);

	const handlePointerLeave = useCallback(() => {
		if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
		boundsRef.current = null;
		rafRef.current = requestAnimationFrame(() => {
			rafRef.current = null;
			const el = innerRef.current;
			if (!el) return;
			el.style.transform = "";
			delete el.dataset.tilting;
		});
	}, []);

	useEffect(
		() => () => {
			if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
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

class GameErrorBoundary extends React.Component<GameErrorBoundaryProps, GameErrorBoundaryState> {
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

		return <React.Fragment key={this.state.retryCount}>{this.props.children}</React.Fragment>;
	}
}

const GameCard = memo(function GameCard({
	game,
	name,
	description,
	onClick,
	tiltEnabled,
	priority,
	eager,
}: {
	game: Game;
	name: string;
	description: string;
	onClick: (g: Game) => void;
	tiltEnabled: boolean;
	priority: boolean;
	eager: boolean;
}) {
	const { containerRef, innerRef, handlePointerEnter, handlePointerMove, handlePointerLeave } =
		useCardTilt(9, 1.025);

	const warmGame = useCallback(() => {
		preloadGameModule(game);
	}, [game]);

	const handleEnter = useCallback(
		(e: React.PointerEvent<HTMLButtonElement>) => {
			warmGame();
			if (tiltEnabled) handlePointerEnter(e);
		},
		[handlePointerEnter, tiltEnabled, warmGame],
	);

	const handleClick = useCallback(() => {
		onClick(game);
	}, [game, onClick]);

	return (
		<button
			ref={containerRef}
			type="button"
			className="group block w-full cursor-pointer select-none text-left focus-visible:outline-none"
			style={{ perspective: "1000px" }}
			onPointerEnter={handleEnter}
			onPointerDown={warmGame}
			onTouchStart={warmGame}
			onFocus={warmGame}
			onPointerMove={tiltEnabled ? handlePointerMove : undefined}
			onPointerLeave={tiltEnabled ? handlePointerLeave : undefined}
			onPointerCancel={tiltEnabled ? handlePointerLeave : undefined}
			onClick={handleClick}
		>
			<div
				ref={innerRef}
				className="playground-card__inner flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 shadow-lg shadow-black/20 transition-[transform,border-color,box-shadow] duration-200 ease-out group-hover:border-purpleContrast/55 group-hover:shadow-xl group-hover:shadow-black/35 group-focus-visible:border-purpleContrast group-focus-visible:ring-2 group-focus-visible:ring-purpleContrast/40"
			>
				<div className="relative aspect-[4/3] w-full overflow-hidden bg-darkBg">
					<picture>
						<source srcSet={`/${game.webpImg}`} type="image/webp" />
						<img
							src={`/${game.img}`}
							alt={name}
							width={THUMB_WIDTH}
							height={THUMB_HEIGHT}
							loading={eager ? "eager" : "lazy"}
							fetchPriority={priority ? "high" : undefined}
							decoding="async"
							className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
							draggable={false}
						/>
					</picture>
					<div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
					<span
						aria-hidden="true"
						className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-darkBg/80 text-wheat opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-hover:backdrop-blur-sm group-focus-visible:opacity-100 group-focus-visible:backdrop-blur-sm"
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
							{name}
						</h3>
						<span
							aria-hidden="true"
							className={`h-2 w-2 shrink-0 rounded-full ${
								game.mode === "play" ? "bg-emerald-400/80" : "bg-sky-400/80"
							}`}
						/>
					</div>
					<p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-400">{description}</p>
				</div>
			</div>
		</button>
	);
});

type GameTextMap = Record<GameId, { name: string; description: string }>;

const GameShelf = memo(function GameShelf({
	title,
	description,
	games: shelfGames,
	gameTexts,
	onOpen,
	tiltEnabled,
	isTopShelf,
	deferRender,
}: {
	title: string;
	description: string;
	games: Game[];
	gameTexts: GameTextMap;
	onOpen: (g: Game) => void;
	tiltEnabled: boolean;
	isTopShelf: boolean;
	deferRender: boolean;
}) {
	return (
		<section
			className={
				deferRender
					? "playground-shelf--deferred -mx-4 px-4 -my-3 py-3 sm:-mx-6 sm:px-6"
					: undefined
			}
		>
			<div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
				<div className="flex items-baseline gap-2.5">
					<h2 className="text-2xl font-somerton uppercase text-wheat">{title}</h2>
					<span className="text-xs font-medium tabular-nums text-zinc-500">
						{shelfGames.length}
					</span>
				</div>
				<p className="text-sm text-zinc-400">{description}</p>
			</div>

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
				{shelfGames.map((game, index) => {
					const gameText = gameTexts[game.id];
					return (
						<GameCard
							key={game.id}
							game={game}
							name={gameText.name}
							description={gameText.description}
							onClick={onOpen}
							tiltEnabled={tiltEnabled}
							priority={isTopShelf && index === 0}
							eager={isTopShelf && index < EAGER_CARD_COUNT}
						/>
					);
				})}
			</div>
		</section>
	);
});

const PlaygroundGameModal = memo(function PlaygroundGameModal({
	selectedGame,
	onClose,
}: {
	selectedGame: Game | null;
	onClose: () => void;
}) {
	const { messages } = useI18n();
	const [SelectedComponent, setSelectedComponent] = useState<React.ComponentType | null>(() =>
		selectedGame ? getCachedGameComponent(selectedGame.id) : null,
	);
	const [isMobileViewport, setIsMobileViewport] = useState(false);
	const [isGameMountReady, setIsGameMountReady] = useState(false);
	const [exitArmed, setExitArmed] = useState(false);
	const [mobileViewportBox, setMobileViewportBox] = useState<{
		height: number;
		offsetTop: number;
	} | null>(null);

	const gameViewportRef = useRef<HTMLDivElement | null>(null);
	const tryDismissInGameRef = useRef<() => boolean>(() => false);
	const gameOpenedAtRef = useRef(0);
	const exitArmTimerRef = useRef<number | null>(null);

	const isOpen = selectedGame !== null;

	const clearExitArm = useCallback(() => {
		if (exitArmTimerRef.current !== null) {
			window.clearTimeout(exitArmTimerRef.current);
			exitArmTimerRef.current = null;
		}
		setExitArmed(false);
	}, []);

	useEffect(() => clearExitArm, [clearExitArm]);

	useEffect(() => {
		if (!isOpen || typeof window === "undefined") {
			return;
		}

		const mediaQuery = window.matchMedia("(max-width: 767px)");
		const syncViewport = () => setIsMobileViewport(mediaQuery.matches);

		syncViewport();
		mediaQuery.addEventListener("change", syncViewport);

		return () => {
			mediaQuery.removeEventListener("change", syncViewport);
		};
	}, [isOpen]);

	useEffect(() => {
		clearExitArm();
		if (!selectedGame) {
			setSelectedComponent(null);
			return;
		}

		gameOpenedAtRef.current = performance.now();

		const cached = getCachedGameComponent(selectedGame.id);
		if (cached) {
			setSelectedComponent((prev: React.ComponentType | null) => (prev === cached ? prev : cached));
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
	}, [clearExitArm, selectedGame]);

	const closeGame = useCallback(() => {
		clearExitArm();
		onClose();
	}, [clearExitArm, onClose]);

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
				const keyboardOrShiftActive = Math.abs(window.innerHeight - h) > 24 || top > 0;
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
		// .playground-modal-dialog sets transform: none on both mobile and desktop,
		// so its layout box reaches its final size immediately without a scale transition.
		const STABLE_FOR_MS = 32;
		const MAX_WAIT_MS = 140;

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

			let width = viewport.clientWidth;
			let height = viewport.clientHeight;
			if (width === 0 || height === 0) {
				const rect = viewport.getBoundingClientRect();
				width = Math.round(width || rect.width);
				height = Math.round(height || rect.height);
			}
			const hasAnySize = width > 0 && height > 0;
			const hasUsableSize = width >= MIN_VIEWPORT_WIDTH && height >= MIN_VIEWPORT_HEIGHT;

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
	}, [isOpen, selectedGame?.id]);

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
				target.closest("input, textarea, select, button, a, [contenteditable='true']"),
			);
		};

		const blockKeys = (e: KeyboardEvent) => {
			if (!BLOCKED_GAME_KEYS.has(e.key)) {
				return;
			}
			if (isInteractiveTarget(e.target)) {
				return;
			}
			e.preventDefault();
		};
		window.addEventListener("keydown", blockKeys, { passive: false });

		return () => {
			window.removeEventListener("keydown", blockKeys);
		};
	}, [isOpen]);

	const selectedGameText = selectedGame ? messages.playgroundPage.games[selectedGame.id] : null;
	const gameComponentKey = selectedGame ? selectedGame.id : "playground-game";

	return (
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

							<span aria-hidden="true" className="h-5 w-px shrink-0 bg-zinc-800" />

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
									<p className="text-sm text-zinc-300">{messages.playgroundPage.loading}</p>
								</div>
							)}
						</PlaygroundDismissProvider>
					</div>
				</div>
			) : null}
		</ModalDialog>
	);
});

const Playground: React.FC = () => {
	const { messages } = useI18n();
	const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
	const [selectedGame, setSelectedGame] = useState<Game | null>(null);
	const [isCardTiltEnabled, setIsCardTiltEnabled] = useState(false);
	const isModalOpenRef = useRef(false);
	isModalOpenRef.current = selectedGame !== null;

	// Automatically restore a game if a stale deployment triggered a seamless reload.
	useEffect(() => {
		const pendingId = consumePendingGameId();
		if (pendingId) {
			const match = GAMES_BY_ID.get(pendingId as GameId);
			if (match) {
				preloadGameModule(match);
				setSelectedGame(match);
			}
		}
		return scheduleIdleGamePreloads(games, {
			isPaused: () => isModalOpenRef.current,
		});
	}, []);

	useEffect(() => {
		if (typeof window === "undefined") {
			return;
		}

		const tiltQuery = window.matchMedia(
			"(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)",
		);
		const syncTilt = () => setIsCardTiltEnabled(tiltQuery.matches);

		syncTilt();
		tiltQuery.addEventListener("change", syncTilt);

		return () => {
			tiltQuery.removeEventListener("change", syncTilt);
		};
	}, []);

	const openGame = useCallback((g: Game) => {
		preloadGameModule(g);
		startTransition(() => {
			setSelectedGame(g);
		});
	}, []);

	const closeGame = useCallback(() => {
		startTransition(() => {
			setSelectedGame(null);
		});
	}, []);

	const playgroundMessages = messages.playgroundPage;
	const filterTabs = useMemo<{ id: ModeFilter; label: string; count: number }[]>(
		() => [
			{
				id: "all",
				label: playgroundMessages.totalProjects,
				count: games.length,
			},
			{
				id: "play",
				label: playgroundMessages.badges.playable,
				count: PLAYABLE_GAMES.length,
			},
			{
				id: "watch",
				label: playgroundMessages.badges.watchOnly,
				count: WATCH_ONLY_GAMES.length,
			},
		],
		[
			playgroundMessages.badges.playable,
			playgroundMessages.badges.watchOnly,
			playgroundMessages.totalProjects,
		],
	);

	const showPlayable = modeFilter === "all" || modeFilter === "play";
	const showWatch = (modeFilter === "all" || modeFilter === "watch") && WATCH_ONLY_GAMES.length > 0;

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
								{playgroundMessages.title}
							</h1>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{playgroundMessages.description}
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
										<span className="tabular-nums text-zinc-500">{tab.count}</span>
									</button>
								);
							})}
						</div>
					</div>

					<div className="mt-6 space-y-10">
						{showPlayable && (
							<GameShelf
								title={playgroundMessages.playableTitle}
								description={playgroundMessages.playableDescription}
								games={PLAYABLE_GAMES}
								gameTexts={playgroundMessages.games}
								onOpen={openGame}
								tiltEnabled={isCardTiltEnabled}
								isTopShelf
								deferRender={false}
							/>
						)}
						{showWatch && (
							<GameShelf
								title={playgroundMessages.watchOnlyTitle}
								description={playgroundMessages.watchOnlyDescription}
								games={WATCH_ONLY_GAMES}
								gameTexts={playgroundMessages.games}
								onOpen={openGame}
								tiltEnabled={isCardTiltEnabled}
								isTopShelf={!showPlayable}
								deferRender={showPlayable}
							/>
						)}
					</div>
				</main>
			</div>

			<PlaygroundGameModal selectedGame={selectedGame} onClose={closeGame} />
			<MemoFooter />
		</>
	);
};

export default Playground;
