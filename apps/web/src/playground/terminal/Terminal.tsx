import {
	type CSSProperties,
	type FormEvent,
	type KeyboardEvent,
	startTransition,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { FaArrowDown, FaArrowTurnDown, FaArrowUp, FaRightLong, FaTrashCan } from "react-icons/fa6";
import {
	ASCII_BANNER,
	cloneShellState,
	createShellState,
	executeLine,
	getCommandNames,
	getDisplayPath,
	getPrompt,
	type ShellState,
	welcomeMessage,
} from "./commands";
import { getNodeAtPath, isDirectory, resolvePath, tokenizeInput } from "./utils";

type TranscriptEntry = {
	id: number;
	banner?: string;
	prompt?: string;
	command?: string;
	output?: string;
	isError?: boolean;
};

type TerminalTheme = {
	id: string;
	name: string;
	canvas: string;
	chrome: string;
	surface: string;
	border: string;
	text: string;
	muted: string;
	accent: string;
	accentFg: string;
	error: string;
};

const MAX_TRANSCRIPT_ENTRIES = 80;
const THEME_STORAGE_KEY = "playground-terminal-theme-v2";
const TERMINAL_FONT_STACK =
	'"IBM Plex Mono", "JetBrains Mono", "Fira Code", "SFMono-Regular", Consolas, monospace';

const THEMES: TerminalTheme[] = [
	{
		id: "devblog",
		name: "DevBlog",
		canvas: "#14171a",
		chrome: "#1b1e23",
		surface: "#22252c",
		border: "#2e323a",
		text: "#ede7da",
		muted: "#a5a7ae",
		accent: "#a99bff",
		accentFg: "#14171a",
		error: "#ff808e",
	},
	{
		id: "dracula",
		name: "Dracula",
		canvas: "#1e1f29",
		chrome: "#282a36",
		surface: "#343746",
		border: "#44475a",
		text: "#f8f8f2",
		muted: "#a4aed4",
		accent: "#bd93f9",
		accentFg: "#1e1f29",
		error: "#ff7986",
	},
	{
		id: "phosphor",
		name: "Phosphor",
		canvas: "#0b0f0c",
		chrome: "#111713",
		surface: "#18211b",
		border: "#243429",
		text: "#e4f2e7",
		muted: "#8ea995",
		accent: "#6fe38b",
		accentFg: "#0b0f0c",
		error: "#ff8e9b",
	},
	{
		id: "amber",
		name: "Amber",
		canvas: "#110e0a",
		chrome: "#19140e",
		surface: "#241d14",
		border: "#362b1e",
		text: "#f7ecda",
		muted: "#b8a58c",
		accent: "#f5b95b",
		accentFg: "#110e0a",
		error: "#ff9685",
	},
];

const QUICK_COMMANDS = [
	"help",
	"ls -la",
	"tree",
	"cat .bashrc",
	"find . v3.txt",
	"whoami",
] as const;

type CompletionResult = {
	matches: string[];
	nextInput: string;
	suggestion: string;
};

function createWelcomeEntry(): TranscriptEntry {
	return {
		id: 0,
		banner: ASCII_BANNER,
		output: welcomeMessage,
	};
}

function getCompletionContext(input: string) {
	const tokens = tokenizeInput(input);
	const endsWithWhitespace = /\s$/.test(input);

	if (endsWithWhitespace) {
		return {
			tokens,
			leading: input,
			fragment: "",
			tokenIndex: tokens.length,
		};
	}

	const fragmentMatch = input.match(/(\S+)$/);
	const fragment = fragmentMatch?.[1] ?? "";

	return {
		tokens,
		leading: input.slice(0, input.length - fragment.length),
		fragment,
		tokenIndex: Math.max(tokens.length - 1, 0),
	};
}

function getCommandMatches(value: string) {
	return getCommandNames()
		.filter((command) => command.startsWith(value))
		.sort((left, right) => left.localeCompare(right));
}

function getLongestCommonPrefix(values: string[]) {
	if (values.length === 0) return "";
	let prefix = values[0] ?? "";
	for (const value of values.slice(1)) {
		while (prefix && !value.startsWith(prefix)) {
			prefix = prefix.slice(0, -1);
		}
	}
	return prefix;
}

function buildCommandCompletion(input: string): CompletionResult {
	const { leading, fragment } = getCompletionContext(input);
	const matches = getCommandMatches(fragment);

	if (matches.length === 0) {
		return { matches: [], nextInput: input, suggestion: "" };
	}

	if (matches.length === 1) {
		const nextInput = `${leading}${matches[0]} `;
		return {
			matches,
			nextInput,
			suggestion: nextInput.slice(input.length),
		};
	}

	const commonPrefix = getLongestCommonPrefix(matches);
	const nextInput = commonPrefix.length > fragment.length ? `${leading}${commonPrefix}` : input;

	return {
		matches,
		nextInput,
		suggestion: nextInput.startsWith(input) ? nextInput.slice(input.length) : "",
	};
}

function buildPathCompletion(input: string, shellState: ShellState): CompletionResult {
	const { leading, fragment } = getCompletionContext(input);

	if (fragment.startsWith("-")) {
		return { matches: [], nextInput: input, suggestion: "" };
	}

	const lastSlashIndex = fragment.lastIndexOf("/");
	const baseFragment = lastSlashIndex >= 0 ? fragment.slice(0, lastSlashIndex + 1) : "";
	const nameFragment = lastSlashIndex >= 0 ? fragment.slice(lastSlashIndex + 1) : fragment;
	const resolvedBase = baseFragment.endsWith("/") ? baseFragment.slice(0, -1) : baseFragment;
	const parentPath = resolvePath(shellState.cwd, resolvedBase || ".");
	const parentNode = getNodeAtPath(shellState.fileSystem, parentPath);

	if (!isDirectory(parentNode)) {
		return { matches: [], nextInput: input, suggestion: "" };
	}

	const showHidden = nameFragment.startsWith(".");
	const matches = Object.entries(parentNode.contents)
		.filter(([name, child]) => {
			if (!showHidden && child.hidden) return false;
			return name.startsWith(nameFragment);
		})
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([name, child]) => ({
			display: `${baseFragment}${name}${child.type === "directory" ? "/" : ""}`,
			nextInput: `${leading}${baseFragment}${name}${child.type === "directory" ? "/" : " "}`,
		}));

	if (matches.length === 0) {
		return { matches: [], nextInput: input, suggestion: "" };
	}

	if (matches.length === 1) {
		return {
			matches: matches.map((match) => match.display),
			nextInput: matches[0]?.nextInput ?? input,
			suggestion: (matches[0]?.nextInput ?? input).slice(input.length),
		};
	}

	const commonPrefix = getLongestCommonPrefix(matches.map((match) => match.display));
	const nextInput = commonPrefix.length > fragment.length ? `${leading}${commonPrefix}` : input;

	return {
		matches: matches.map((match) => match.display),
		nextInput,
		suggestion: nextInput.startsWith(input) ? nextInput.slice(input.length) : "",
	};
}

function getCompletion(input: string, shellState: ShellState): CompletionResult {
	const context = getCompletionContext(input);
	if (context.tokenIndex === 0 && context.leading.trim().length === 0) {
		return buildCommandCompletion(input);
	}
	return buildPathCompletion(input, shellState);
}

function getThemeStyle(theme: TerminalTheme): CSSProperties {
	return {
		fontFamily: TERMINAL_FONT_STACK,
		backgroundColor: theme.canvas,
		"--term-canvas": theme.canvas,
		"--term-chrome": theme.chrome,
		"--term-surface": theme.surface,
		"--term-border": theme.border,
		"--term-text": theme.text,
		"--term-muted": theme.muted,
		"--term-accent": theme.accent,
		"--term-accent-fg": theme.accentFg,
		"--term-error": theme.error,
	} as CSSProperties;
}

export default function Terminal() {
	const [shellState, setShellState] = useState<ShellState>(() => createShellState());
	const [transcript, setTranscript] = useState<TranscriptEntry[]>(() => [createWelcomeEntry()]);
	const [input, setInput] = useState("");
	const [suggestion, setSuggestion] = useState("");
	const [historyIndex, setHistoryIndex] = useState<number | null>(null);
	const [themeIndex, setThemeIndex] = useState(0);

	const entryCounterRef = useRef(1);
	const scrollViewportRef = useRef<HTMLDivElement | null>(null);
	const inputRef = useRef<HTMLInputElement | null>(null);
	const tabStateRef = useRef<{ input: string | null; listed: boolean }>({
		input: null,
		listed: false,
	});
	const currentTheme = THEMES[themeIndex] ?? THEMES[0];

	useEffect(() => {
		const viewport = scrollViewportRef.current;
		if (!viewport) return;
		viewport.scrollTop = viewport.scrollHeight;
	}, [transcript]);

	// Only auto-focus on fine-pointer (desktop) devices so phones don't pop open the soft keyboard immediately on open
	useEffect(() => {
		if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
			inputRef.current?.focus();
		}
	}, []);

	useEffect(() => {
		try {
			const storedThemeId = window.localStorage.getItem(THEME_STORAGE_KEY);
			if (!storedThemeId) return;
			const storedIndex = THEMES.findIndex((theme) => theme.id === storedThemeId);
			if (storedIndex >= 0) {
				setThemeIndex(storedIndex);
			}
		} catch {
			// Ignore storage restrictions
		}
	}, []);

	useEffect(() => {
		setSuggestion(getCompletion(input, shellState).suggestion);
	}, [input, shellState]);

	const resetTabState = useCallback(() => {
		tabStateRef.current = { input: null, listed: false };
	}, []);

	const syncInput = useCallback(
		(nextValue: string, resetCompletion = true) => {
			setInput(nextValue);
			setSuggestion(getCompletion(nextValue, shellState).suggestion);
			if (resetCompletion) {
				resetTabState();
			}
		},
		[resetTabState, shellState],
	);

	const focusInput = useCallback(() => {
		inputRef.current?.focus();
	}, []);

	const appendOutput = useCallback((output: string, isError = false) => {
		if (!output) return;
		const nextEntryId = entryCounterRef.current;
		entryCounterRef.current += 1;

		startTransition(() => {
			setTranscript((currentTranscript) =>
				[
					...currentTranscript,
					{
						id: nextEntryId,
						output,
						isError,
					},
				].slice(-MAX_TRANSCRIPT_ENTRIES),
			);
		});
	}, []);

	const runCommand = useCallback(
		(rawCommand: string, refocus = false) => {
			resetTabState();

			const commandText = rawCommand.trim();
			if (!commandText) {
				if (refocus) focusInput();
				return;
			}

			const nextState = cloneShellState(shellState);
			const prompt = getPrompt(shellState.cwd);
			const result = executeLine(commandText, nextState);
			const nextEntryId = entryCounterRef.current;
			entryCounterRef.current += 1;

			startTransition(() => {
				setShellState(nextState);
				setTranscript((currentTranscript) => {
					if (result.clear) return [];
					const nextEntry: TranscriptEntry = {
						id: nextEntryId,
						prompt,
						command: commandText,
						output: result.output,
						isError: result.error,
					};
					return [...currentTranscript, nextEntry].slice(-MAX_TRANSCRIPT_ENTRIES);
				});
			});

			setHistoryIndex(null);
			syncInput("");
			if (refocus) focusInput();
		},
		[focusInput, resetTabState, shellState, syncInput],
	);

	const triggerTabComplete = useCallback(() => {
		const completion = getCompletion(input, shellState);
		if (completion.matches.length === 0) return;

		if (completion.matches.length === 1) {
			syncInput(completion.nextInput);
			return;
		}

		if (completion.nextInput.length > input.length) {
			syncInput(completion.nextInput, false);
			tabStateRef.current = {
				input: completion.nextInput,
				listed: false,
			};
			return;
		}

		if (tabStateRef.current.input === input && !tabStateRef.current.listed) {
			appendOutput(completion.matches.join("    "));
			tabStateRef.current = { input, listed: true };
			return;
		}

		tabStateRef.current = { input, listed: false };
	}, [appendOutput, input, shellState, syncInput]);

	const walkHistoryUp = useCallback(() => {
		if (shellState.commandHistory.length === 0) return;
		const nextIndex =
			historyIndex === null ? shellState.commandHistory.length - 1 : Math.max(0, historyIndex - 1);
		setHistoryIndex(nextIndex);
		syncInput(shellState.commandHistory[nextIndex] ?? "", false);
		resetTabState();
	}, [historyIndex, resetTabState, shellState.commandHistory, syncInput]);

	const walkHistoryDown = useCallback(() => {
		if (historyIndex === null) return;
		const nextIndex = historyIndex + 1;
		if (nextIndex >= shellState.commandHistory.length) {
			setHistoryIndex(null);
			syncInput("");
			return;
		}
		setHistoryIndex(nextIndex);
		syncInput(shellState.commandHistory[nextIndex] ?? "", false);
		resetTabState();
	}, [historyIndex, resetTabState, shellState.commandHistory, syncInput]);

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		runCommand(input, true);
	}

	function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.ctrlKey && event.key.toLowerCase() === "l") {
			event.preventDefault();
			runCommand("clear", true);
			return;
		}

		if (event.key === "Tab") {
			// Preserve keyboard navigation when the input is empty to avoid a keyboard trap.
			if (input.length === 0) return;
			event.preventDefault();
			const selectionStart = event.currentTarget.selectionStart ?? input.length;
			const selectionEnd = event.currentTarget.selectionEnd ?? input.length;
			if (selectionStart === input.length && selectionEnd === input.length) {
				triggerTabComplete();
			}
			return;
		}

		if (event.key === "ArrowUp") {
			if (shellState.commandHistory.length === 0) return;
			event.preventDefault();
			walkHistoryUp();
			return;
		}

		if (event.key === "ArrowDown") {
			if (historyIndex === null) return;
			event.preventDefault();
			walkHistoryDown();
		}
	}

	function handleTranscriptClick() {
		const selection = window.getSelection();
		if (selection && selection.toString().length > 0) {
			return;
		}
		if (window.matchMedia("(pointer: fine)").matches) {
			focusInput();
		}
	}

	function cycleTheme() {
		setThemeIndex((currentIndex) => {
			const nextIndex = (currentIndex + 1) % THEMES.length;
			const nextTheme = THEMES[nextIndex] ?? THEMES[0];
			try {
				window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme.id);
			} catch {
				// Ignore storage restrictions
			}
			return nextIndex;
		});
	}

	const currentPrompt = getPrompt(shellState.cwd);
	const displayPath = getDisplayPath(shellState.cwd);
	const hasInput = input.trim().length > 0;

	return (
		<div className="@container flex h-full min-h-0 w-full overflow-hidden">
			<section
				style={getThemeStyle(currentTheme)}
				className="flex h-full min-h-0 w-full flex-col overflow-hidden text-[var(--term-text)]"
			>
				{/* Single-bar desktop toolbar; two clean rows on narrow containers */}
				<header className="shrink-0 border-b border-[var(--term-border)] bg-[var(--term-chrome)] px-3 py-1 @[640px]:px-5 @[880px]:py-2">
					<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 @[880px]:flex-nowrap">
						<div
							className="flex min-w-0 items-center gap-2 text-xs font-medium @[640px]:text-[13px]"
							title={shellState.cwd}
						>
							<span className="truncate font-semibold text-[var(--term-accent)]">
								<span className="font-normal text-[var(--term-muted)]">rayan@devblog:</span>
								{displayPath}
							</span>
							<span
								aria-hidden="true"
								className="hidden h-4 w-px shrink-0 bg-[var(--term-border)] @[880px]:inline-block"
							/>
						</div>

						{/* Quick-run commands: inline on desktop, edge-faded scroll row on narrow viewports */}
						<div
							aria-label="Quick commands"
							className="order-3 -mx-3 w-[calc(100%+1.5rem)] overflow-x-auto px-3 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-36px),transparent)] @[880px]:order-2 @[880px]:mx-0 @[880px]:w-auto @[880px]:min-w-0 @[880px]:flex-1 @[880px]:px-0 @[880px]:[mask-image:none]"
						>
							<div className="flex w-max items-center gap-1 pr-6 @[880px]:gap-1.5 @[880px]:pr-0">
								{QUICK_COMMANDS.map((command) => (
									<button
										key={command}
										type="button"
										onClick={() => runCommand(command)}
										className="group inline-flex min-h-8 shrink-0 items-center justify-center rounded-[10px] text-[11px] font-medium text-[var(--term-muted)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] pointer-coarse:min-h-11"
									>
										<span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-[var(--term-border)] bg-[var(--term-canvas)] px-2.5 leading-none transition-colors group-hover:border-[var(--term-accent)]/60 group-hover:bg-[var(--term-surface)] group-hover:text-[var(--term-text)] @[880px]:h-7">
											{command}
										</span>
									</button>
								))}
							</div>
						</div>

						<div className="order-2 flex shrink-0 items-center gap-1.5 @[880px]:order-3">
							<button
								type="button"
								onClick={() => runCommand("clear")}
								aria-label="Clear terminal"
								title="Clear screen (Ctrl+L)"
								className="inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] px-2.5 text-xs font-medium leading-none text-[var(--term-muted)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] hover:text-[var(--term-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:px-3"
							>
								<FaTrashCan className="h-3 w-3" aria-hidden="true" />
								<span>Clear</span>
							</button>

							<button
								type="button"
								onClick={cycleTheme}
								aria-label={`Theme: ${currentTheme.name}. Switch terminal theme`}
								title={`Theme: ${currentTheme.name} (click to switch)`}
								className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] px-2.5 text-xs font-medium leading-none text-[var(--term-text)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:px-3"
							>
								<span
									aria-hidden="true"
									className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
									style={{ backgroundColor: currentTheme.accent }}
								/>
								<span>{currentTheme.name}</span>
							</button>
						</div>
					</div>
				</header>

				{/* Scrollable Output Transcript */}
				<div
					ref={scrollViewportRef}
					role="log"
					aria-live="polite"
					aria-relevant="additions"
					aria-label="Terminal output"
					onClick={handleTranscriptClick}
					className="min-h-0 flex-1 overflow-y-auto scroll-pb-4 bg-[var(--term-canvas)] px-3.5 py-3.5 @[640px]:px-5 @[640px]:py-4"
				>
					<div className="space-y-3.5 text-[12.5px] leading-[1.55] tabular-nums @[420px]:text-[13.5px] @[640px]:text-[14px]">
						{transcript.map((entry) => (
							<div key={entry.id} className="space-y-1.5">
								{entry.banner ? (
									<pre
										aria-hidden="true"
										className="overflow-x-auto whitespace-pre text-[10.5px] leading-[1.2] text-[var(--term-accent)] @[420px]:text-[12px] @[640px]:text-[13px]"
									>
										{entry.banner}
									</pre>
								) : null}
								{entry.command ? (
									<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
										<span className="font-semibold text-[var(--term-accent)]">{entry.prompt}</span>
										<span className="break-all text-[var(--term-text)]">{entry.command}</span>
									</div>
								) : null}
								{entry.output ? (
									<pre
										className={`overflow-x-auto whitespace-pre-wrap break-words ${
											entry.isError
												? "text-[var(--term-error)]"
												: entry.banner
													? "text-[var(--term-muted)]"
													: "text-[var(--term-text)]"
										}`}
									>
										{entry.output}
									</pre>
								) : null}
							</div>
						))}
					</div>
				</div>

				{/* Pinned Bottom Command Bar + Mobile Extra-Keys Strip */}
				<div className="shrink-0 border-t border-[var(--term-border)] bg-[var(--term-chrome)] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] @[640px]:px-5 @[640px]:py-3">
					{/* Full-width touch extra keys on narrow containers */}
					<div className="mb-2 grid grid-cols-[1.45fr_repeat(6,minmax(0,1fr))] gap-1.5 @[760px]:hidden">
						<button
							type="button"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								triggerTabComplete();
								focusInput();
							}}
							className="inline-flex h-11 min-w-0 items-center justify-center gap-1 rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] px-2 text-xs font-semibold leading-none text-[var(--term-accent)] transition-colors active:bg-[var(--term-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
						>
							<FaRightLong className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>Tab</span>
						</button>

						<button
							type="button"
							aria-label="Previous command"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								walkHistoryUp();
								focusInput();
							}}
							disabled={shellState.commandHistory.length === 0}
							className="inline-flex h-11 min-w-0 items-center justify-center rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-text)] transition-colors active:bg-[var(--term-surface)] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
						>
							<FaArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
						</button>

						<button
							type="button"
							aria-label="Next command"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								walkHistoryDown();
								focusInput();
							}}
							disabled={historyIndex === null}
							className="inline-flex h-11 min-w-0 items-center justify-center rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-text)] transition-colors active:bg-[var(--term-surface)] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
						>
							<FaArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
						</button>

						{(["/", "-", "|", ">"] as const).map((token) => (
							<button
								key={token}
								type="button"
								aria-label={`Insert ${token}`}
								onPointerDown={(e) => e.preventDefault()}
								onClick={() => {
									syncInput(`${input}${token}`);
									focusInput();
								}}
								className="inline-flex h-11 min-w-0 items-center justify-center rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] text-sm font-semibold leading-none text-[var(--term-muted)] transition-colors active:bg-[var(--term-surface)] active:text-[var(--term-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
							>
								{token}
							</button>
						))}
					</div>

					<form onSubmit={handleSubmit} className="flex items-center gap-2">
						<label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-[var(--term-border)] bg-[var(--term-canvas)] px-3 text-[16px] leading-5 transition-colors focus-within:border-[var(--term-accent)] focus-within:ring-2 focus-within:ring-[var(--term-accent)]/20 @[640px]:text-[14px]">
							<span className="shrink-0 font-semibold text-[var(--term-accent)]">
								<span className="hidden @[560px]:inline">{currentPrompt}</span>
								<span className="@[560px]:hidden">$</span>
							</span>
							<span className="grid min-w-0 flex-1 items-center">
								<span
									aria-hidden="true"
									className="col-start-1 row-start-1 overflow-hidden whitespace-pre text-[var(--term-muted)]/70"
								>
									<span className="invisible">{input}</span>
									{suggestion}
								</span>
								<input
									ref={inputRef}
									type="text"
									value={input}
									onChange={(event) => {
										setHistoryIndex(null);
										syncInput(event.target.value);
									}}
									onKeyDown={handleKeyDown}
									aria-label="Terminal command"
									className="col-start-1 row-start-1 w-full bg-transparent text-[var(--term-text)] caret-[var(--term-accent)] outline-none placeholder:text-[var(--term-muted)]/75"
									autoComplete="off"
									autoCapitalize="off"
									autoCorrect="off"
									spellCheck={false}
									enterKeyHint="send"
									placeholder="Enter a command..."
								/>
							</span>
						</label>

						<button
							type="submit"
							aria-label="Run command"
							className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] @[480px]:px-3.5 ${
								hasInput
									? "border-[var(--term-accent)] bg-[var(--term-accent)] text-[var(--term-accent-fg)] hover:opacity-90"
									: "border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-muted)] hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] hover:text-[var(--term-text)]"
							}`}
						>
							<FaArrowTurnDown className="h-3.5 w-3.5 rotate-90" aria-hidden="true" />
							<span className="hidden @[480px]:inline">Run</span>
						</button>
					</form>
				</div>
			</section>
		</div>
	);
}
