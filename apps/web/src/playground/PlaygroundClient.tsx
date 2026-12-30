"use client";

import type React from "react";
import {
	memo,
	startTransition,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { FaEye, FaGamepad, FaPlay, FaXmark } from "react-icons/fa6";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";

type Importer = () => Promise<{ default: React.ComponentType<any> }>;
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

type GameBase = {
	id: GameId;
	img: string;
	importer: Importer;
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
		importer: () => import("./chess/ChessPhaser"),
	},
	{
		id: "snakeGame",
		img: "playground/snake.png",
		mode: "play",
		importer: () => import("./snake-game/SnakePhaser"),
	},
	{
		id: "minesweeper",
		img: "playground/mine-sweeper.png",
		mode: "play",
		importer: () => import("./minesweeper/MineSweeper"),
	},
	{
		id: "antSimulator",
		img: "playground/ant-simulator.png",
		mode: "watch",
		importer: () => import("./ant-simulator/AntSimulator"),
	},
	{
		id: "solarSystem",
		img: "playground/solar-system.png",
		mode: "watch",
		importer: () => import("./solar-system/SolarSystem"),
	},
	{
		id: "terminal",
		img: "playground/terminal.png",
		mode: "play",
		importer: () => import("./terminal/Terminal"),
	},
	{
		id: "tankShooter",
		img: "playground/tank-shooter.png",
		mode: "play",
		importer: () => import("./tank-shooter/TankShooter"),
	},
	{
		id: "fallingSand",
		img: "playground/falling-sand.png",
		mode: "play",
		importer: () => import("./falling-sand/FallingSand"),
	},
	{
		id: "movingMountains",
		img: "playground/moving-mountains.png",
		mode: "watch",
		importer: () => import("./moving-mountains/MovinMountains"),
	},
	{
		id: "survivalShooter",
		img: "playground/survival-shooter.png",
		mode: "play",
		importer: () => import("./survival-shooter/SurvivalShooter"),
	},
	{
		id: "tetris",
		img: "playground/tetris.png",
		mode: "play",
		importer: () => import("./tetris/Tetris"),
	},
	{
		id: "binaryPong",
		img: "playground/binary-pong.png",
		mode: "watch",
		importer: () => import("./binary-pong/BinaryPong"),
	},
	{
		id: "sineWaves",
		img: "playground/sine-waves.png",
		mode: "play",
		importer: () => import("./sine-waves/SineWaves"),
	},
	{
		id: "voronoiWall",
		img: "playground/voronoi-wall.png",
		mode: "watch",
		importer: () => import("./voronoi-wall/VoronoiWall"),
	},
	{
		id: "2048",
		img: "playground/2048.png",
		mode: "play",
		importer: () => import("./2048/2048"),
	},
	{
		id: "pacman",
		img: "playground/pacman.png",
		mode: "play",
		importer: () => import("./pacman/Pacman"),
	},
	{
		id: "newtonCannon",
		img: "playground/newton-cannon.png",
		mode: "play",
		importer: () => import("./newton-cannon/NewtonCannon"),
	},
	{
		id: "flappyBird",
		img: "playground/flappy-bird.png",
		mode: "play",
		importer: () => import("./flappy-bird/FlappyBird"),
	},
	{
		id: "labyrinthExplorer",
		img: "playground/labyrinth-explorer.png",
		mode: "play",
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

	return (
		<button
			ref={containerRef}
			type="button"
			className="group block w-full cursor-pointer select-none text-left focus-visible:outline-none"
			style={{ perspective: "1000px" }}
			onPointerEnter={tiltEnabled ? handlePointerEnter : undefined}
			onPointerMove={tiltEnabled ? handlePointerMove : undefined}
			onPointerLeave={tiltEnabled ? handlePointerLeave : undefined}
			onPointerCancel={tiltEnabled ? handlePointerLeave : undefined}
			onClick={() => onClick(game)}
		>
			<div
				ref={innerRef}
				className={`flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 shadow-lg shadow-black/20 transition-[transform,border-color,box-shadow] duration-200 ease-out transform-gpu group-hover:border-purpleContrast/55 group-hover:shadow-xl group-hover:shadow-black/35 group-focus-visible:border-purpleContrast group-focus-visible:ring-2 group-focus-visible:ring-purpleContrast/40 ${tiltEnabled ? "will-change-transform" : ""}`}
			>
				<div className="relative aspect-[4/3] w-full overflow-hidden bg-darkBg">
					<Image
						src={`/${game.img}`}
						alt={gameText.name}
						fill
						loading="lazy"
						unoptimized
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
	const contentRef = useRef<HTMLDivElement | null>(null);
	const gameViewportRef = useRef<HTMLDivElement | null>(null);
	const backdropMouseDownRef = useRef(false);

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

	useEffect(() => {
		if (!selectedGame) {
			setSelectedComponent(null);
			return;
		}

		let cancelled = false;
		setSelectedComponent(null);

		void selectedGame.importer().then((module) => {
			if (!cancelled) {
				setSelectedComponent(() => module.default);
			}
		});

		return () => {
			cancelled = true;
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

	const openGame = useCallback((g: Game) => {
		startTransition(() => setSelectedGame(g));
	}, []);
	const closeGame = useCallback(() => {
		startTransition(() => {
			setSelectedGame(null);
			setSelectedComponent(null);
		});
	}, []);
	const selectedGameText = selectedGame
		? messages.playgroundPage.games[selectedGame.id]
		: null;

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape" && selectedGame) closeGame();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [selectedGame, closeGame]);

	const isOpen = !!selectedGame;
	const gameComponentKey = selectedGame
		? `${selectedGame.id}-${gameMountVersion}`
		: "playground-game";

	useEffect(() => {
		if (!isOpen) {
			setIsGameMountReady(false);
			return;
		}

		let cancelled = false;
		let ready = false;
		let rafId = 0;
		let observer: ResizeObserver | null = null;
		let observedNode: HTMLDivElement | null = null;
		let stableSince = 0;
		let lastSignature = "";
		let attempts = 0;
		const MIN_VIEWPORT_WIDTH = 320;
		const MIN_VIEWPORT_HEIGHT = 240;
		const STABLE_FOR_MS = 160;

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
			stopObserving();
			setIsGameMountReady(true);
			setGameMountVersion((version) => version + 1);
		};

		const scheduleCheck = () => {
			window.cancelAnimationFrame(rafId);
			rafId = window.requestAnimationFrame(waitForStableViewport);
		};

		const waitForStableViewport = () => {
			if (cancelled || ready) {
				return;
			}

			const viewport = gameViewportRef.current;
			if (!viewport) {
				scheduleCheck();
				return;
			}

			if (observedNode !== viewport) {
				stopObserving();
				observer = new ResizeObserver(() => {
					if (ready || cancelled) return;
					attempts = 0;
					scheduleCheck();
				});
				observer.observe(viewport);
				observedNode = viewport;
			}

			const rect = viewport.getBoundingClientRect();
			const width = Math.round(rect.width);
			const height = Math.round(rect.height);
			const hasUsableSize =
				width >= MIN_VIEWPORT_WIDTH && height >= MIN_VIEWPORT_HEIGHT;

			if (!hasUsableSize) {
				stableSince = 0;
				lastSignature = "";
			} else {
				const nextSignature = `${width}x${height}`;
				const now = performance.now();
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

			attempts += 1;
			if (attempts >= 90 && hasUsableSize) {
				markReady();
				return;
			}

			scheduleCheck();
		};

		setIsGameMountReady(false);
		scheduleCheck();

		return () => {
			cancelled = true;
			stopObserving();
			window.cancelAnimationFrame(rafId);
		};
	}, [isOpen, selectedGame?.id, isMobileViewport]);

	useEffect(() => {
		if (!isOpen) {
			document.body.classList.remove("overflow-hidden");
			if (contentRef.current) {
				contentRef.current.removeAttribute("inert");
				contentRef.current.removeAttribute("aria-hidden");
				contentRef.current.classList.remove("pointer-events-none");
			}
			return;
		}

		document.body.classList.add("overflow-hidden");
		if (contentRef.current) {
			contentRef.current.setAttribute("inert", "");
			contentRef.current.setAttribute("aria-hidden", "true");
			contentRef.current.classList.add("pointer-events-none");
		}

		const isEditableTarget = (target: EventTarget | null) => {
			if (!(target instanceof HTMLElement)) {
				return false;
			}

			if (target.isContentEditable) {
				return true;
			}

			return Boolean(
				target.closest("input, textarea, select, [contenteditable='true']"),
			);
		};

		const blockKeys = (e: KeyboardEvent) => {
			if (isEditableTarget(e.target)) {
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
			{!isOpen && (
				<div className="min-h-screen bg-darkBg">
					<main
						id="main-content"
						ref={contentRef}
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
			)}

			{isOpen && (
				<>
					<div
						className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm"
						onMouseDown={(e) => {
							if (e.currentTarget === e.target)
								backdropMouseDownRef.current = true;
						}}
						onMouseUp={(e) => {
							if (
								backdropMouseDownRef.current &&
								e.currentTarget === e.target
							) {
								closeGame();
							}
							backdropMouseDownRef.current = false;
						}}
					/>

					<div
						className="fixed inset-0 z-[80] overflow-y-auto p-2 md:flex md:items-center md:justify-center md:p-4"
						role="dialog"
						aria-modal="true"
						aria-labelledby="game-title"
						onMouseDown={() => {
							backdropMouseDownRef.current = false;
						}}
					>
						<div className="flex min-h-full items-start justify-center md:min-h-0">
							<div
								className={`relative flex flex-col overflow-hidden border border-zinc-800 bg-lessDarkBg shadow-2xl shadow-black/60 ${
									isMobileViewport
										? "h-[min(96dvh,1000px)] w-full max-w-[1600px] rounded-2xl"
										: "h-[min(92vh,1000px)] w-[min(96vw,1560px)] rounded-2xl"
								}`}
								onClick={(e) => e.stopPropagation()}
							>
								<div className="relative z-20 flex items-center justify-between gap-4 border-b border-zinc-800 bg-lessDarkBg px-4 py-3 md:px-5">
									<div className="flex min-w-0 items-center gap-3">
										<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-darkBg/80 text-purpleContrast">
											<FaGamepad className="h-4 w-4" aria-hidden="true" />
										</span>
										<div className="min-w-0">
											<div className="flex items-center gap-2">
												<h2
													id="game-title"
													className="truncate font-somerton text-xl uppercase tracking-[0.06em] text-wheat"
													title={selectedGameText?.name}
												>
													{selectedGameText?.name}
												</h2>
												<span
													className={`hidden rounded-md px-2 py-0.5 text-[11px] font-medium sm:inline-block ${
														selectedGame?.mode === "play"
															? "bg-emerald-500/15 text-emerald-300"
															: "bg-sky-500/15 text-sky-300"
													}`}
												>
													{selectedGame?.mode === "play"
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

									<button
										type="button"
										onClick={closeGame}
										aria-label={messages.playgroundPage.closeGame}
										className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-darkBg/80 text-zinc-300 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
									>
										<FaXmark className="h-4 w-4" aria-hidden="true" />
									</button>
								</div>

								{isMobileViewport ? (
									<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
										<div className="flex min-h-full flex-col">
											<div className="border-b border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100 md:px-5">
												<p className="font-semibold uppercase tracking-[0.16em] text-amber-200/90">
													{messages.playgroundPage.mobileNoticeTitle}
												</p>
												<p className="mt-1 max-w-4xl text-amber-100/90">
													{messages.playgroundPage.mobileNoticeBody}
												</p>
											</div>

											<div
												ref={gameViewportRef}
												className="min-h-0 flex-1 overflow-hidden"
												style={{
													contain: "strict",
													isolation: "isolate",
												}}
											>
												{SelectedComponent && isGameMountReady ? (
													<SelectedComponent key={gameComponentKey} />
												) : (
													<p className="p-6 text-zinc-200">
														{messages.playgroundPage.loading}
													</p>
												)}
											</div>
										</div>
									</div>
								) : (
									<div
										ref={gameViewportRef}
										className="min-h-0 flex-1 overflow-hidden"
										style={{
											contain: "strict",
											isolation: "isolate",
										}}
									>
										{SelectedComponent && isGameMountReady ? (
											<SelectedComponent key={gameComponentKey} />
										) : (
											<p className="p-6 text-zinc-200">
												{messages.playgroundPage.loading}
											</p>
										)}
									</div>
								)}
							</div>
						</div>
					</div>
				</>
			)}
			{!isOpen && <Footer />}
		</>
	);
};

export default Playground;
