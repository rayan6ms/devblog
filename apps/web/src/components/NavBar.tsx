import { useLocation } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-store";
import { useEffect, useRef, useState } from "react";
import {
	FaArrowRightFromBracket,
	FaGamepad,
	FaLightbulb,
	FaPlus,
	FaRightToBracket,
	FaShieldHalved,
	FaUser,
} from "react-icons/fa6";
import { getAdminCopy } from "@/admin/copy";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { canManageUsers } from "@/lib/admin";
import { useClientAuth } from "@/lib/auth-client";
import { normalizeAppPathname } from "@/lib/i18n-shared";
import { setMobileMenuOpen, uiStore } from "@/lib/ui-store";
import HamburgerMenu from "./HamburgerMenu";
import LanguageSwitcher from "./LanguageSwitcher";
import { useI18n } from "./LocaleProvider";
import LocalizedLink from "./LocalizedLink";
import MobileNavDrawer, { SITE_NAV_DRAWER_ID } from "./MobileNavDrawer";
import SearchBar from "./SearchBar";
import SuggestModal from "./SuggestModal";

const NAV_LINKS = [
	{ href: "/", key: "home" },
	{ href: "/recent", key: "recent" },
	{ href: "/trending", key: "trending" },
	{ href: "/tag", key: "tags" },
	{ href: "/about", key: "about" },
	{ href: "/playground", key: "playground", iconOnly: true },
];

function NavLinkItem({
	active,
	href,
	label,
	iconOnly = false,
}: {
	active: boolean;
	href: string;
	label: string;
	iconOnly?: boolean;
}) {
	return (
		<LocalizedLink
			href={href}
			aria-label={label}
			title={label}
			aria-current={active ? "page" : undefined}
			className={`inline-flex items-center justify-center rounded-xl text-[13px] font-medium transition-colors ${
				iconOnly ? "h-9 w-9" : "px-3 py-1.5 tracking-[0.04em]"
			} ${
				active
					? "bg-purpleContrast/16 text-wheat ring-1 ring-inset ring-purpleContrast/40"
					: "text-zinc-400 hover:bg-greyBg/80 hover:text-wheat"
			}`}
		>
			{iconOnly ? (
				<>
					<FaGamepad aria-hidden="true" className="h-4 w-4" />
					<span className="sr-only">{label}</span>
				</>
			) : (
				label
			)}
		</LocalizedLink>
	);
}

export default function NavBar() {
	const pathname = normalizeAppPathname(useLocation().pathname);
	const hideNav =
		pathname === "/login" ||
		pathname === "/register" ||
		pathname === "/not-found";
	const inPost = pathname.includes("/post/");
	const { activeUser, canWrite, isAuthed, logout, role } = useClientAuth();
	const { locale, messages } = useI18n();
	const { push } = useLocaleNavigation();
	const isMenuOpen = useStore(uiStore, (state) => state.mobileMenuOpen);
	const setIsMenuOpen = (next: boolean | ((prev: boolean) => boolean)) => {
		const resolved =
			typeof next === "function" ? next(uiStore.state.mobileMenuOpen) : next;
		setMobileMenuOpen(resolved);
	};
	const progressBarRef = useRef<HTMLDivElement>(null);
	const [isSuggestOpen, setIsSuggestOpen] = useState(false);
	const canManageRoles = canManageUsers(role);
	const adminCopy = getAdminCopy(locale);

	useEffect(() => {
		if (!inPost) {
			return;
		}

		// Modern browsers drive the progress bar purely via CSS scroll-driven animation.
		if (window.CSS?.supports?.("animation-timeline", "scroll()")) {
			return;
		}

		const updateProgress = () => {
			const bar = progressBarRef.current;
			if (!bar) return;
			const scrollTop = Math.max(window.scrollY, 0);
			const scrollable =
				document.documentElement.scrollHeight -
				document.documentElement.clientHeight;
			const ratio =
				scrollable > 0 ? Math.max(0, Math.min(scrollTop / scrollable, 1)) : 0;
			bar.style.transform = `scaleX(${ratio})`;
		};

		updateProgress();
		window.addEventListener("scroll", updateProgress, { passive: true });
		window.addEventListener("resize", updateProgress, { passive: true });
		return () => {
			window.removeEventListener("scroll", updateProgress);
			window.removeEventListener("resize", updateProgress);
		};
	}, [inPost, pathname]);

	if (hideNav) return null;

	const navLinks = NAV_LINKS.map((item) => ({
		...item,
		label: messages.common[item.key as keyof typeof messages.common] as string,
	}));

	const accountButtonClass =
		"hidden md:inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat";

	return (
		<>
			<header
				data-site-chrome="nav"
				className="sticky top-0 z-50 border-b border-zinc-800/80 bg-darkBg/92 backdrop-blur-xl"
			>
				<div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
					<div className="shrink-0 lg:hidden">
						<HamburgerMenu
							isMenuOpen={isMenuOpen}
							setIsMenuOpen={setIsMenuOpen}
							hideAt="lg"
							controlsId={SITE_NAV_DRAWER_ID}
						/>
					</div>

					<LocalizedLink
						href="/"
						aria-label={messages.header.homeAria}
						className="shrink-0 text-3xl leading-none font-somerton text-wheat transition-colors hover:text-zinc-100"
					>
						devblog
					</LocalizedLink>

					<nav
						aria-label={messages.nav.navigation}
						className="ml-4 hidden items-center gap-1 lg:flex"
					>
						{navLinks.map((item) => (
							<NavLinkItem
								key={item.href}
								active={pathname === item.href}
								href={item.href}
								label={item.label}
								iconOnly={item.iconOnly}
							/>
						))}
					</nav>

					<div className="ml-auto flex min-w-0 items-center gap-2">
						<div className="min-w-0 sm:w-[220px] lg:w-[240px]">
							<SearchBar
								reserveSpace
								widthClass="max-w-[200px] sm:max-w-[220px] lg:max-w-[240px]"
							/>
						</div>

						{isAuthed && activeUser ? (
							<LocalizedLink
								href={`/profile/${activeUser}`}
								className={accountButtonClass}
								aria-label={messages.common.profile}
							>
								<FaUser className="h-3 w-3 text-zinc-400" aria-hidden="true" />
								<span className="hidden xl:inline">{messages.common.profile}</span>
							</LocalizedLink>
						) : null}

						{isAuthed && canManageRoles ? (
							<LocalizedLink
								href="/admin"
								className={accountButtonClass}
								aria-label={adminCopy.navLabel}
							>
								<FaShieldHalved
									className="h-3 w-3 text-purpleContrast"
									aria-hidden="true"
								/>
								<span className="hidden xl:inline">{adminCopy.navLabel}</span>
							</LocalizedLink>
						) : null}

						{isAuthed ? (
							canWrite ? (
								<LocalizedLink
									href="/new_post"
									className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-xl border border-purpleContrast/45 bg-purpleContrast/15 px-3 text-xs font-semibold text-wheat transition-colors hover:bg-purpleContrast/25"
									aria-label={messages.common.create}
								>
									<FaPlus className="h-3 w-3" aria-hidden="true" />
									<span>{messages.common.create}</span>
								</LocalizedLink>
							) : (
								<button
									type="button"
									onClick={() => setIsSuggestOpen(true)}
									className={accountButtonClass}
									aria-label={messages.common.suggest}
									title={messages.header.suggestTitle}
								>
									<FaLightbulb
										className="h-3 w-3 text-zinc-400"
										aria-hidden="true"
									/>
									<span>{messages.common.suggest}</span>
								</button>
							)
						) : (
							<LocalizedLink
								href="/login"
								className={accountButtonClass}
								aria-label={messages.common.login}
							>
								<FaRightToBracket
									className="h-3 w-3 text-zinc-400"
									aria-hidden="true"
								/>
								<span>{messages.common.login}</span>
							</LocalizedLink>
						)}

						{isAuthed ? (
							<button
								type="button"
								onClick={() => {
									void logout().then(() => push("/"));
								}}
								className="hidden md:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-greyBg/70 text-zinc-300 transition-colors hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
								aria-label={messages.common.logout}
								title={messages.common.logout}
							>
								<FaArrowRightFromBracket className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						) : null}

						<LanguageSwitcher className="hidden shrink-0 lg:block" />
					</div>
				</div>

				{inPost ? (
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-zinc-800/70"
					>
						<div
							ref={progressBarRef}
							className="reading-progress-bar h-full w-full bg-purpleContrast"
						/>
					</div>
				) : null}
			</header>

			<MobileNavDrawer
				isOpen={isMenuOpen}
				onOpenChange={setIsMenuOpen}
				pathname={pathname}
				navLinks={navLinks}
				isAuthed={isAuthed}
				activeUser={activeUser}
				canWrite={canWrite}
				canManageRoles={canManageRoles}
				onLogout={() => {
					void logout().then(() => push("/"));
				}}
				onOpenSuggest={() => setIsSuggestOpen(true)}
			/>

			<SuggestModal
				isOpen={isSuggestOpen}
				onClose={() => setIsSuggestOpen(false)}
				authorId={activeUser || "me"}
			/>
		</>
	);
}
