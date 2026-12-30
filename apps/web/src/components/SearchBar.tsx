import { useHotkey } from "@tanstack/react-hotkeys";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getSearchSuggestions } from "@/lib/posts-client";
import { useI18n } from "./LocaleProvider";

const SEARCH_DEBOUNCE_MS = 250;

export default function SearchBar({
	tabIndex,
	reserveSpace = false,
	forceExpanded = false,
	autoFocus,
	variant = "default",
	onNavigate,
	widthClass,
}: {
	tabIndex?: number;
	reserveSpace?: boolean;
	forceExpanded?: boolean;
	autoFocus?: boolean;
	variant?: "default" | "drawer";
	onNavigate?: () => void;
	widthClass?: string;
}) {
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(-1);
	const [dismissedSuggestions, setDismissedSuggestions] = useState(false);
	const [shortcutHint, setShortcutHint] = useState("Ctrl K");

	useEffect(() => {
		const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || "");
		if (isApple) {
			setShortcutHint("⌘K");
		}
	}, []);

	const searchInput = useRef<HTMLInputElement>(null);
	const containerRef = useRef<HTMLFormElement>(null);
	const listboxId = useId();
	const { locale, messages } = useI18n();
	const { push } = useLocaleNavigation();

	const trimmedQuery = query.trim();
	const [debouncedQuery] = useDebouncedValue(trimmedQuery, {
		wait: SEARCH_DEBOUNCE_MS,
	});
	const shouldQuery = debouncedQuery.length >= 2 && !dismissedSuggestions;

	const suggestionsQuery = useQuery({
		queryKey: ["search-suggestions", locale, debouncedQuery.toLowerCase()],
		queryFn: ({ signal }) => getSearchSuggestions(debouncedQuery, locale, signal),
		enabled: shouldQuery,
		staleTime: 60_000,
	});

	const visibleSuggestions =
		trimmedQuery.length >= 2 && !dismissedSuggestions
			? (suggestionsQuery.data ?? [])
			: [];
	const hasSuggestions = visibleSuggestions.length > 0;
	const activeOptionId =
		hasSuggestions && activeIndex >= 0
			? `${listboxId}-option-${activeIndex}`
			: undefined;
	const searchExpanded = forceExpanded || isSearchOpen;

	const clearSuggestions = useCallback(() => {
		setDismissedSuggestions(true);
		setActiveIndex(-1);
	}, []);

	const goToResults = useCallback(
		(nextQuery: string) => {
			const queryString = encodeURIComponent(nextQuery.trim());
			if (!queryString) return;
			clearSuggestions();
			setIsSearchOpen(false);
			onNavigate?.();
			push(`/search?q=${queryString}&page=1`);
		},
		[clearSuggestions, onNavigate, push],
	);

	const closeSearch = useCallback(() => {
		clearSuggestions();
		if (forceExpanded) {
			return;
		}
		setIsSearchOpen(false);
	}, [clearSuggestions, forceExpanded]);

	useHotkey(
		"Mod+K",
		() => {
			if (!forceExpanded) {
				setIsSearchOpen(true);
			}
			requestAnimationFrame(() => searchInput.current?.focus());
		},
		{ enabled: !forceExpanded && tabIndex !== -1 },
	);

	// Never steal focus when rendered permanently expanded (e.g. inside mobile drawer)
	const shouldAutoFocusOnExpand = autoFocus ?? !forceExpanded;

	useEffect(() => {
		if (isSearchOpen && shouldAutoFocusOnExpand) {
			requestAnimationFrame(() => searchInput.current?.focus());
		}
	}, [isSearchOpen, shouldAutoFocusOnExpand]);

	useEffect(() => {
		const handleMouseDown = (event: MouseEvent) => {
			if (!containerRef.current?.contains(event.target as Node)) {
				if (!trimmedQuery) {
					closeSearch();
				} else {
					clearSuggestions();
				}
			}
		};

		document.addEventListener("mousedown", handleMouseDown);

		return () => document.removeEventListener("mousedown", handleMouseDown);
	}, [clearSuggestions, closeSearch, trimmedQuery]);

	const handleSearch = (event: React.FormEvent) => {
		event.preventDefault();
		if (trimmedQuery) goToResults(query);
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Escape") {
			if (visibleSuggestions.length > 0) {
				event.preventDefault();
				event.stopPropagation();
				clearSuggestions();
				return;
			}
			if (trimmedQuery) {
				event.preventDefault();
				event.stopPropagation();
				setQuery("");
				clearSuggestions();
			} else if (!forceExpanded) {
				closeSearch();
			}
			return;
		}

		if (visibleSuggestions.length === 0) {
			if (event.key === "Enter" && trimmedQuery) {
				event.preventDefault();
				goToResults(query);
			}
			return;
		}

		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActiveIndex((index) => (index + 1) % visibleSuggestions.length);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActiveIndex(
				(index) =>
					(index - 1 + visibleSuggestions.length) % visibleSuggestions.length,
			);
		} else if (event.key === "Enter") {
			event.preventDefault();
			const chosen =
				activeIndex >= 0 ? visibleSuggestions[activeIndex].title : query;
			goToResults(chosen);
		}
	};

	const handleButtonClick = () => {
		if (!searchExpanded) {
			if (forceExpanded) {
				searchInput.current?.focus();
				return;
			}
			setIsSearchOpen(true);
			return;
		}

		if (trimmedQuery) {
			goToResults(query);
			return;
		}

		closeSearch();
	};

	if (variant === "drawer") {
		return (
			<form ref={containerRef} onSubmit={handleSearch} className="relative w-full">
				<div className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-zinc-800 bg-darkBg/80 px-3 transition-colors focus-within:border-purpleContrast/60 hover:border-zinc-700">
					<FaMagnifyingGlass
						aria-hidden="true"
						className="h-3.5 w-3.5 shrink-0 text-zinc-500"
					/>
					<input
						ref={searchInput}
						tabIndex={tabIndex}
						type="search"
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={hasSuggestions}
						aria-controls={hasSuggestions ? listboxId : undefined}
						aria-activedescendant={activeOptionId}
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActiveIndex(-1);
							setDismissedSuggestions(false);
						}}
						onKeyDown={handleKeyDown}
						placeholder={messages.searchBar.placeholder}
						className="h-full min-w-0 flex-1 bg-transparent text-sm text-zinc-100 outline-none placeholder:text-zinc-500"
						aria-label={messages.searchBar.ariaLabel}
					/>
					{trimmedQuery ? (
						<button
							type="submit"
							className="rounded-lg bg-purpleContrast/20 px-2.5 py-1 text-xs font-semibold text-wheat transition-colors hover:bg-purpleContrast/30"
						>
							{messages.common.search}
						</button>
					) : null}
				</div>

				{hasSuggestions ? (
					<div className="animate-menu-in absolute inset-x-0 top-[calc(100%+0.5rem)] z-20 overflow-hidden rounded-2xl border border-zinc-700/70 bg-lessDarkBg shadow-2xl shadow-black/50">
						<ul
							id={listboxId}
							role="listbox"
							aria-label={messages.searchBar.searchSuggestions}
						>
							{visibleSuggestions.map((suggestion, index) => {
								const isActive = index === activeIndex;

								return (
									<li
										key={suggestion.id}
										id={`${listboxId}-option-${index}`}
										role="option"
										aria-selected={isActive}
									>
										<button
											type="button"
											tabIndex={-1}
											onMouseDown={(event) => {
												event.preventDefault();
												setQuery(suggestion.title);
												goToResults(suggestion.title);
											}}
											className={`w-full px-3.5 py-2.5 text-left text-sm leading-snug text-zinc-200 transition-colors ${
												isActive ? "bg-purpleContrast/18" : "hover:bg-greyBg/85"
											}`}
										>
											{suggestion.title}
										</button>
									</li>
								);
							})}
						</ul>

						<div className="border-t border-zinc-800 px-3.5 py-2.5 text-right">
							<button
								type="button"
								onMouseDown={(event) => {
									event.preventDefault();
									goToResults(query);
								}}
								className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
							>
								{messages.searchBar.viewAllResults}
							</button>
						</div>
					</div>
				) : null}
			</form>
		);
	}

	return (
		<form
			ref={containerRef}
			onSubmit={handleSearch}
			className={`relative ml-auto h-9 ${
				reserveSpace
					? `w-full min-w-[36px] ${widthClass || "max-w-[260px]"}`
					: "w-full"
			}`}
		>
			<div
				className={`absolute right-0 top-0 flex h-9 overflow-hidden rounded-xl border border-zinc-800 bg-greyBg/70 transition-[width,border-color,background-color] duration-250 focus-within:border-purpleContrast/55 focus-within:bg-lessDarkBg hover:border-zinc-600 ${
					searchExpanded ? "w-full" : "w-9"
				}`}
			>
				<div className="flex min-w-0 flex-1 items-center overflow-hidden">
					<input
						ref={searchInput}
						tabIndex={tabIndex}
						type="text"
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={hasSuggestions}
						aria-controls={hasSuggestions ? listboxId : undefined}
						aria-activedescendant={activeOptionId}
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActiveIndex(-1);
							setDismissedSuggestions(false);
						}}
						onKeyDown={handleKeyDown}
						placeholder={messages.searchBar.placeholder}
						className={`h-full w-full bg-transparent text-sm text-zinc-100 outline-none transition-[opacity,padding,width] duration-200 motion-reduce:transition-none placeholder:text-zinc-500 ${
							searchExpanded
								? "pl-3 pr-2 opacity-100"
								: "pointer-events-none w-0 px-0 opacity-0"
						}`}
						aria-label={messages.searchBar.ariaLabel}
					/>
					{searchExpanded && !trimmedQuery ? (
						<kbd className="mr-1 hidden shrink-0 rounded-md border border-zinc-700/80 bg-darkBg/75 px-1.5 py-0.5 font-sans text-[10px] font-medium text-zinc-400 sm:inline-block">
							{shortcutHint}
						</kbd>
					) : null}
				</div>
				<div className="flex h-full w-9 shrink-0 items-center justify-center">
					<button
						type="button"
						onClick={handleButtonClick}
						tabIndex={tabIndex}
						title={
							searchExpanded
								? messages.common.search
								: `${messages.searchBar.openSearch} (${shortcutHint})`
						}
						className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:text-wheat"
						aria-label={
							searchExpanded
								? messages.common.search
								: messages.searchBar.openSearch
						}
					>
						<FaMagnifyingGlass aria-hidden="true" className="h-3.5 w-3.5" />
					</button>
				</div>
			</div>

			{hasSuggestions ? (
				<div className="animate-menu-in absolute right-0 top-[calc(100%+0.75rem)] z-[90] w-full origin-top-right overflow-hidden rounded-[22px] border border-zinc-700/60 bg-lessDarkBg/98 shadow-2xl shadow-zinc-950/40">
					<ul
						id={listboxId}
						role="listbox"
						aria-label={messages.searchBar.searchSuggestions}
					>
						{visibleSuggestions.map((suggestion, index) => {
							const isActive = index === activeIndex;

							return (
								<li
									key={suggestion.id}
									id={`${listboxId}-option-${index}`}
									role="option"
									aria-selected={isActive}
								>
									<button
										type="button"
										tabIndex={-1}
										onMouseDown={(event) => {
											event.preventDefault();
											setQuery(suggestion.title);
											goToResults(suggestion.title);
										}}
										className={`w-full px-4 py-3 text-left text-sm leading-6 text-zinc-200 transition-colors ${
											isActive ? "bg-purpleContrast/18" : "hover:bg-greyBg/80"
										}`}
									>
										{suggestion.title}
									</button>
								</li>
							);
						})}
					</ul>

					<div className="border-t border-zinc-700/60 px-4 py-3 text-right">
						<button
							type="button"
							onMouseDown={(event) => {
								event.preventDefault();
								goToResults(query);
							}}
							className="text-xs uppercase tracking-[0.16em] text-zinc-400 transition-colors hover:text-wheat"
						>
							{messages.searchBar.viewAllResults}
						</button>
					</div>
				</div>
			) : null}
		</form>
	);
}
