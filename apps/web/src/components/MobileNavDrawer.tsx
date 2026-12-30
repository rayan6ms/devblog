import {
	type CSSProperties,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaArrowRightFromBracket,
	FaCheck,
	FaChevronRight,
	FaChevronUp,
	FaCircleInfo,
	FaClock,
	FaFire,
	FaGamepad,
	FaGithub,
	FaGlobe,
	FaHouse,
	FaLinkedin,
	FaPlus,
	FaRightToBracket,
	FaShieldHalved,
	FaTags,
	FaTwitter,
	FaUser,
	FaXmark,
	FaYoutube,
} from "react-icons/fa6";
import { getAdminCopy } from "@/admin/copy";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { localeOptions } from "@/lib/i18n-shared";
import { useI18n } from "./LocaleProvider";
import LocalizedLink from "./LocalizedLink";
import SearchBar from "./SearchBar";

export const SITE_NAV_DRAWER_ID = "site-nav-drawer";

type NavItem = {
	href: string;
	key: string;
	label: string;
	iconOnly?: boolean;
};

type MobileNavDrawerProps = {
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
	pathname: string;
	navLinks: NavItem[];
	isAuthed: boolean;
	activeUser: string | null;
	canWrite: boolean;
	canManageRoles: boolean;
	onLogout: () => void;
};

const NAV_ICONS: Record<string, typeof FaHouse> = {
	home: FaHouse,
	recent: FaClock,
	trending: FaFire,
	tags: FaTags,
	about: FaCircleInfo,
	playground: FaGamepad,
};

const SOCIAL_LINKS = [
	{ Icon: FaTwitter, href: "https://twitter.com/rayan6ms", label: "Twitter" },
	{
		Icon: FaLinkedin,
		href: "https://www.linkedin.com/in/rayan6ms/",
		label: "LinkedIn",
	},
	{ Icon: FaYoutube, href: "https://www.youtube.com/@migole", label: "YouTube" },
	{ Icon: FaGithub, href: "https://github.com/rayan6ms", label: "GitHub" },
];

const OPEN_DURATION_MS = 220;
const CLOSE_DURATION_MS = 180;

const useIsomorphicLayoutEffect =
	typeof window !== "undefined" ? useLayoutEffect : useEffect;

export default function MobileNavDrawer({
	isOpen,
	onOpenChange,
	pathname,
	navLinks,
	isAuthed,
	activeUser,
	canWrite,
	canManageRoles,
	onLogout,
}: MobileNavDrawerProps) {
	const { locale, messages } = useI18n();
	const { replaceWithLocale } = useLocaleNavigation();
	const adminCopy = getAdminCopy(locale);

	const dialogRef = useRef<HTMLDialogElement>(null);
	const scrollerRef = useRef<HTMLDivElement>(null);
	const sheetRef = useRef<HTMLElement>(null);
	const closeBtnRef = useRef<HTMLButtonElement>(null);
	const wasOpenRef = useRef(false);
	const isClosingRef = useRef(false);
	const isAnimatingRef = useRef(false);
	const animFrameRef = useRef<number | null>(null);
	const [isLangOpen, setIsLangOpen] = useState(false);
	const langListId = useId();

	const activeLocaleOption = localeOptions.find(
		(option) => option.value === locale,
	);

	const syncBackdropFallback = useCallback(() => {
		const dialog = dialogRef.current;
		const scroller = scrollerRef.current;
		const sheet = sheetRef.current;
		if (!dialog || !scroller || !sheet) return;
		if (window.CSS?.supports?.("animation-timeline: scroll()")) return;
		const width = sheet.offsetWidth || 1;
		const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / width));
		dialog.style.setProperty("--drawer-backdrop", String(ratio));
	}, []);

	const cancelAnimation = useCallback(() => {
		if (animFrameRef.current !== null) {
			cancelAnimationFrame(animFrameRef.current);
			animFrameRef.current = null;
		}
		isAnimatingRef.current = false;
		const scroller = scrollerRef.current;
		if (scroller) {
			delete scroller.dataset.animating;
		}
	}, []);

	const animateScrollTo = useCallback(
		(targetLeft: number, durationMs: number, onComplete?: () => void) => {
			const scroller = scrollerRef.current;
			if (!scroller) {
				onComplete?.();
				return;
			}

			cancelAnimation();

			const prefersReducedMotion = window.matchMedia(
				"(prefers-reduced-motion: reduce)",
			).matches;
			const startLeft = scroller.scrollLeft;
			const distance = targetLeft - startLeft;

			if (prefersReducedMotion || Math.abs(distance) < 1 || durationMs <= 0) {
				scroller.dataset.animating = "true";
				scroller.scrollLeft = targetLeft;
				delete scroller.dataset.animating;
				isAnimatingRef.current = false;
				syncBackdropFallback();
				onComplete?.();
				return;
			}

			isAnimatingRef.current = true;
			scroller.dataset.animating = "true";

			const startedAt = performance.now();
			let firstFrameOffset: number | null = null;

			const step = (now: number) => {
				if (firstFrameOffset === null) {
					const rawElapsed = Math.max(0, now - startedAt);
					firstFrameOffset = rawElapsed > 24 ? rawElapsed - 16 : 0;
				}

				const elapsed = Math.max(0, now - startedAt - firstFrameOffset);
				const progress = Math.min(1, elapsed / durationMs);
				const eased = 1 - (1 - progress) ** 4;
				scroller.scrollLeft = startLeft + distance * eased;
				syncBackdropFallback();

				if (progress < 1) {
					animFrameRef.current = requestAnimationFrame(step);
				} else {
					animFrameRef.current = null;
					scroller.scrollLeft = targetLeft;
					delete scroller.dataset.animating;
					isAnimatingRef.current = false;
					syncBackdropFallback();
					onComplete?.();
				}
			};

			animFrameRef.current = requestAnimationFrame(step);
		},
		[cancelAnimation, syncBackdropFallback],
	);

	const closeImmediately = useCallback(() => {
		const dialog = dialogRef.current;
		cancelAnimation();
		wasOpenRef.current = false;
		isClosingRef.current = false;
		setIsLangOpen(false);
		if (dialog?.open) {
			dialog.close();
		}
		onOpenChange(false);
	}, [cancelAnimation, onOpenChange]);

	const animateClose = useCallback(() => {
		const dialog = dialogRef.current;
		const scroller = scrollerRef.current;
		if (!dialog || !scroller || !dialog.open) {
			onOpenChange(false);
			return;
		}

		const targetLeft = scroller.scrollWidth - scroller.clientWidth;
		if (targetLeft <= 0) {
			closeImmediately();
			return;
		}

		isClosingRef.current = true;
		animateScrollTo(targetLeft, CLOSE_DURATION_MS, () => {
			wasOpenRef.current = false;
			isClosingRef.current = false;
			setIsLangOpen(false);
			if (dialog.open) {
				dialog.close();
			}
			onOpenChange(false);
		});
	}, [animateScrollTo, closeImmediately, onOpenChange]);

	// Cancel programmatic scroll immediately if the user grabs/swipes the drawer
	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) return;

		const handleUserScrollIntent = () => {
			if (!isAnimatingRef.current) return;
			cancelAnimation();
			wasOpenRef.current = true;
			isClosingRef.current = false;
		};

		scroller.addEventListener("pointerdown", handleUserScrollIntent, {
			passive: true,
		});
		scroller.addEventListener("touchstart", handleUserScrollIntent, {
			passive: true,
		});
		scroller.addEventListener("wheel", handleUserScrollIntent, {
			passive: true,
		});

		return () => {
			scroller.removeEventListener("pointerdown", handleUserScrollIntent);
			scroller.removeEventListener("touchstart", handleUserScrollIntent);
			scroller.removeEventListener("wheel", handleUserScrollIntent);
		};
	}, [cancelAnimation]);

	// IntersectionObserver on the sheet drives the final close once swiped off-screen
	useEffect(() => {
		const dialog = dialogRef.current;
		const sheet = sheetRef.current;
		if (!dialog || !sheet) return;

		const visibleThreshold = 0.005;

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries.at(-1);
				if (!entry || !dialog.open || isAnimatingRef.current) return;

				if (entry.intersectionRatio < visibleThreshold) {
					if (wasOpenRef.current || isClosingRef.current) {
						wasOpenRef.current = false;
						isClosingRef.current = false;
						setIsLangOpen(false);
						dialog.close();
						onOpenChange(false);
					}
				} else if (entry.intersectionRatio >= 0.98) {
					wasOpenRef.current = true;
					isClosingRef.current = false;
				}
			},
			{ root: dialog, threshold: [visibleThreshold, 0.98] },
		);

		observer.observe(sheet);
		return () => observer.disconnect();
	}, [onOpenChange]);

	// Fallback backdrop opacity sync for browsers without CSS scroll-driven animations
	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller) return;
		if (window.CSS?.supports?.("animation-timeline: scroll()")) {
			return;
		}

		scroller.addEventListener("scroll", syncBackdropFallback, {
			passive: true,
		});
		return () => scroller.removeEventListener("scroll", syncBackdropFallback);
	}, [syncBackdropFallback]);

	// Cancel any in-flight animation frame on unmount
	useEffect(() => cancelAnimation, [cancelAnimation]);

	// Sync external isOpen state with native modal <dialog> + fast ease-out slide before paint
	useIsomorphicLayoutEffect(() => {
		const dialog = dialogRef.current;
		const scroller = scrollerRef.current;
		if (!dialog || !scroller) return;

		if (isOpen) {
			if (!dialog.open) {
				if (!window.CSS?.supports?.("animation-timeline: scroll()")) {
					dialog.style.setProperty("--drawer-backdrop", "0");
				}
				wasOpenRef.current = false;
				isClosingRef.current = false;
				dialog.showModal();
				// Focus the close button without scrolling or flashing keyboard
				closeBtnRef.current?.focus({ preventScroll: true });

				const closedLeft = scroller.scrollWidth - scroller.clientWidth;
				scroller.dataset.animating = "true";
				scroller.scrollLeft = closedLeft;
			} else if (wasOpenRef.current && !isClosingRef.current) {
				return;
			}

			isClosingRef.current = false;
			animateScrollTo(0, OPEN_DURATION_MS, () => {
				wasOpenRef.current = true;
				isClosingRef.current = false;
			});

			return () => {
				cancelAnimation();
			};
		}

		if (dialog.open && !isClosingRef.current) {
			animateClose();
		}
	}, [isOpen, animateScrollTo, animateClose, cancelAnimation]);

	// Handle Escape (`cancel`) so the drawer slides out cleanly instead of snapping away
	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		const handleCancel = (event: Event) => {
			if (event.cancelable) {
				event.preventDefault();
				animateClose();
			} else {
				cancelAnimation();
				wasOpenRef.current = false;
				isClosingRef.current = false;
				setIsLangOpen(false);
				onOpenChange(false);
			}
		};

		const handleNativeClose = () => {
			cancelAnimation();
			wasOpenRef.current = false;
			isClosingRef.current = false;
			setIsLangOpen(false);
			onOpenChange(false);
		};

		dialog.addEventListener("cancel", handleCancel);
		dialog.addEventListener("close", handleNativeClose);
		return () => {
			dialog.removeEventListener("cancel", handleCancel);
			dialog.removeEventListener("close", handleNativeClose);
		};
	}, [animateClose, cancelAnimation, onOpenChange]);

	return (
		<dialog
			ref={dialogRef}
			id={SITE_NAV_DRAWER_ID}
			data-site-chrome="nav-menu"
			aria-label={messages.nav.navigation}
			className="site-nav-drawer"
			onClick={(event) => {
				if (sheetRef.current && !sheetRef.current.contains(event.target as Node)) {
					animateClose();
				}
			}}
		>
			<div ref={scrollerRef} className="site-nav-drawer__scroller">
				<nav
					ref={sheetRef}
					aria-label={messages.nav.navigation}
					className="site-nav-drawer__sheet border-r border-zinc-800/90 bg-lessDarkBg text-wheat shadow-[24px_0_64px_rgba(0,0,0,0.55)]"
				>
					{/* Header */}
					<div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 px-5 py-4">
						<LocalizedLink
							href="/"
							onClick={closeImmediately}
							aria-label={messages.header.homeAria}
							className="text-3xl leading-none font-somerton text-wheat transition-colors hover:text-zinc-100"
						>
							devblog
						</LocalizedLink>

						<button
							ref={closeBtnRef}
							type="button"
							onClick={animateClose}
							aria-label={messages.nav.closeMenu}
							className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700/60 bg-darkBg/60 text-zinc-300 transition-colors hover:border-zinc-500/80 hover:bg-greyBg hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purpleContrast"
						>
							<FaXmark className="h-4 w-4" aria-hidden="true" />
						</button>
					</div>

					{/* Scrollable middle: quiet search + crisp navigation rows */}
					<div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
						<div className="mb-4">
							<SearchBar
								forceExpanded
								autoFocus={false}
								variant="drawer"
								onNavigate={closeImmediately}
							/>
						</div>

						<ul className="space-y-1">
							{navLinks.map((item) => {
								const isActive = pathname === item.href;
								const Icon = NAV_ICONS[item.key] ?? FaHouse;

								return (
									<li key={item.href}>
										<LocalizedLink
											href={item.href}
											onClick={closeImmediately}
											aria-current={isActive ? "page" : undefined}
											className={`group flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-[15px] font-medium transition-colors ${
												isActive
													? "bg-purpleContrast/16 text-wheat ring-1 ring-inset ring-purpleContrast/40"
													: "text-zinc-300 hover:bg-greyBg/85 hover:text-wheat"
											}`}
										>
											<span className="flex items-center gap-3.5">
												<Icon
													aria-hidden="true"
													className={`h-4 w-4 shrink-0 transition-colors ${
														isActive
															? "text-purpleContrast"
															: "text-zinc-500 group-hover:text-zinc-300"
													}`}
												/>
												<span>{item.label}</span>
											</span>
											{isActive ? (
												<span
													aria-hidden="true"
													className="h-1.5 w-1.5 rounded-full bg-purpleContrast"
												/>
											) : (
												<FaChevronRight
													aria-hidden="true"
													className="h-3 w-3 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-400"
												/>
											)}
										</LocalizedLink>
									</li>
								);
							})}
						</ul>

						{/* Account actions */}
						<div className="mt-5 border-t border-zinc-800/80 pt-4">
							{isAuthed ? (
								<div className="space-y-1">
									{activeUser ? (
										<LocalizedLink
											href={`/profile/${activeUser}`}
											onClick={closeImmediately}
											className="flex items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-greyBg/85 hover:text-wheat"
										>
											<FaUser className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
											<span>{messages.common.profile}</span>
										</LocalizedLink>
									) : null}

									{canManageRoles ? (
										<LocalizedLink
											href="/admin"
											onClick={closeImmediately}
											className="flex items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-greyBg/85 hover:text-wheat"
										>
											<FaShieldHalved
												className="h-3.5 w-3.5 text-purpleContrast"
												aria-hidden="true"
											/>
											<span>{adminCopy.navLabel}</span>
										</LocalizedLink>
									) : null}

									{canWrite ? (
										<LocalizedLink
											href="/new_post"
											onClick={closeImmediately}
											className="flex items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-wheat transition-colors hover:bg-purpleContrast/15"
										>
											<FaPlus className="h-3.5 w-3.5 text-purpleContrast" aria-hidden="true" />
											<span>{messages.common.create}</span>
										</LocalizedLink>
									) : null}

									<button
										type="button"
										onClick={() => {
											closeImmediately();
											onLogout();
										}}
										className="flex w-full items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-zinc-400 transition-colors hover:bg-greyBg/85 hover:text-wheat"
									>
										<FaArrowRightFromBracket className="h-3.5 w-3.5" aria-hidden="true" />
										<span>{messages.common.logout}</span>
									</button>
								</div>
							) : (
								<LocalizedLink
									href="/login"
									onClick={closeImmediately}
									className="flex items-center justify-center gap-2.5 rounded-xl border border-zinc-700/70 bg-greyBg/80 px-4 py-2.5 text-sm font-semibold text-wheat transition-colors hover:border-purpleContrast/60 hover:bg-greyBg"
								>
									<FaRightToBracket className="h-3.5 w-3.5" aria-hidden="true" />
									<span>{messages.common.login}</span>
								</LocalizedLink>
							)}
						</div>
					</div>

					{/* Sticky footer: upward-expanding language tray + bottom bar */}
					<div className="mt-auto border-t border-zinc-800/80 bg-darkBg/45">
						<div
							id={langListId}
							role="menu"
							aria-label={messages.language.menuTitle}
							aria-hidden={!isLangOpen || undefined}
							inert={!isLangOpen || undefined}
							data-open={isLangOpen ? "true" : undefined}
							className="drawer-lang-tray"
						>
							<div className="drawer-lang-tray__inner">
								<div className="drawer-lang-tray__content border-b border-zinc-800/80 px-4 pb-3 pt-3">
									<p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
										{messages.language.menuTitle}
									</p>
									<div className="grid grid-cols-2 gap-1 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/85 p-1.5">
										{localeOptions.map((option, index) => {
											const isActive = option.value === locale;
											return (
												<button
													key={option.value}
													type="button"
													role="menuitemradio"
													aria-checked={isActive}
													tabIndex={isLangOpen ? undefined : -1}
													style={
														{
															"--lang-delay": `${Math.min(index * 16, 96)}ms`,
														} as CSSProperties
													}
													onClick={() => {
														setIsLangOpen(false);
														const currentQuery =
															typeof window !== "undefined"
																? window.location.search.replace(/^\?/, "")
																: "";
														replaceWithLocale(
															currentQuery ? `?${currentQuery}` : "?",
															option.value,
														);
													}}
													className={`drawer-lang-tray__item flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium ${
														isActive
															? "bg-purpleContrast/18 text-wheat ring-1 ring-inset ring-purpleContrast/40"
															: "text-zinc-300 hover:bg-greyBg/85 hover:text-wheat"
													}`}
												>
													<span className="truncate">{option.label}</span>
													{isActive ? (
														<FaCheck
															className="h-3 w-3 shrink-0 text-purpleContrast"
															aria-hidden="true"
														/>
													) : null}
												</button>
											);
										})}
									</div>
								</div>
							</div>
						</div>

						<div className="flex items-center justify-between gap-2 px-4 py-3">
							<div className="flex items-center gap-1.5">
								{SOCIAL_LINKS.map(({ Icon, href, label }) => (
									<a
										key={href}
										href={href}
										target="_blank"
										rel="noreferrer"
										aria-label={label}
										title={label}
										className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-greyBg/60 text-zinc-300 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
									>
										<Icon className="h-4 w-4" aria-hidden="true" />
									</a>
								))}
							</div>

							<button
								type="button"
								onClick={() => setIsLangOpen((current) => !current)}
								aria-expanded={isLangOpen}
								aria-controls={langListId}
								aria-label={messages.language.ariaLabel}
								className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
									isLangOpen
										? "border-purpleContrast/50 bg-purpleContrast/15 text-wheat"
										: "border-zinc-800 bg-greyBg/60 text-zinc-300 hover:border-zinc-600 hover:text-wheat"
								}`}
							>
								<FaGlobe
									className={`h-3.5 w-3.5 transition-colors ${
										isLangOpen ? "text-purpleContrast" : "text-zinc-400"
									}`}
									aria-hidden="true"
								/>
								<span>{activeLocaleOption?.shortLabel ?? locale}</span>
								<FaChevronUp
									className={`h-2.5 w-2.5 text-zinc-400 transition-transform duration-250 ease-out motion-reduce:transition-none ${
										isLangOpen ? "rotate-180" : ""
									}`}
									aria-hidden="true"
								/>
							</button>
						</div>
					</div>
				</nav>
			</div>
		</dialog>
	);
}
