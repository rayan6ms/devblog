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
import {
	FaArrowDown,
	FaArrowTurnDown,
	FaArrowUp,
	FaBroom,
	FaPalette,
	FaRightLong,
} from "react-icons/fa6";
import {
	cloneShellState,
	createShellState,
	executeLine,
	getCommandNames,
	getPrompt,
	type ShellState,
	welcomeMessage,
} from "./commands";
import { getNodeAtPath, isDirectory, resolvePath, tokenizeInput } from "./utils";

type TranscriptEntry = {
	id: number;
	prompt?: string;
	command?: string;
	output?: string;
	isError?: boolean;
};

type TerminalTheme = {
	id: string;
	name: string;
	canvas: string;
	panel: string;
	panelAlt: string;
	border: string;
	text: string;
	muted: string;
	accent: string;
	error: string;
	shadow: string;
};

const MAX_TRANSCRIPT_ENTRIES = 80;
const THEME_STORAGE_KEY = "playground-terminal-theme";
const TERMINAL_FONT_STACK =
	'"IBM Plex Mono", "JetBrains Mono", "Fira Code", "SFMono-Regular", Consolas, monospace';

const THEMES: TerminalTheme[] = [
	{
		id: "green",
		name: "Green",
		canvas:
			"radial-gradient(circle at top right, rgba(72, 255, 125, 0.06), transparent 28%), linear-gradient(180deg, #0a0f0b 0%, #060806 100%)",
		panel: "rgba(9, 13, 10, 0.96)",
		panelAlt: "rgba(14, 19, 15, 0.98)",
		border: "rgba(115, 255, 154, 0.14)",
		text: "#eaf8ed",
		muted: "rgba(194, 221, 199, 0.62)",
		accent: "#78f08e",
		error: "#ff9da8",
		shadow: "rgba(0, 0, 0, 0.28)",
	},
	{
		id: "amber",
		name: "Amber",
		canvas:
			"radial-gradient(circle at top right, rgba(255, 184, 77, 0.06), transparent 28%), linear-gradient(180deg, #110d09 0%, #080604 100%)",
		panel: "rgba(14, 11, 8, 0.96)",
		panelAlt: "rgba(19, 15, 11, 0.98)",
		border: "rgba(255, 194, 102, 0.14)",
		text: "#fff4de",
		muted: "rgba(235, 214, 176, 0.62)",
		accent: "#ffc26b",
		error: "#ffae97",
		shadow: "rgba(0, 0, 0, 0.3)",
	},
	{
		id: "ice",
		name: "Ice",
		canvas:
			"radial-gradient(circle at top right, rgba(95, 215, 255, 0.06), transparent 28%), linear-gradient(180deg, #091017 0%, #05080d 100%)",
		panel: "rgba(9, 13, 18, 0.96)",
		panelAlt: "rgba(13, 18, 24, 0.98)",
		border: "rgba(118, 221, 255, 0.14)",
		text: "#eefaff",
		muted: "rgba(190, 217, 229, 0.62)",
		accent: "#7edfff",
		error: "#ffafba",
		shadow: "rgba(0, 0, 0, 0.3)",
	},
	{
		id: "rose",
		name: "Rose",
		canvas:
			"radial-gradient(circle at top right, rgba(255, 117, 166, 0.05), transparent 28%), linear-gradient(180deg, #130a10 0%, #080509 100%)",
		panel: "rgba(16, 10, 14, 0.96)",
		panelAlt: "rgba(21, 13, 18, 0.98)",
		border: "rgba(255, 150, 189, 0.14)",
		text: "#fff0f6",
		muted: "rgba(233, 196, 210, 0.62)",
		accent: "#ff9cc0",
		error: "#ffb692",
		shadow: "rgba(0, 0, 0, 0.3)",
	},
	{
		id: "dracula",
		name: "Dracula",
		canvas:
			"radial-gradient(circle at top right, rgba(189, 147, 249, 0.08), transparent 28%), linear-gradient(180deg, #17141f 0%, #111019 100%)",
		panel: "rgba(24, 21, 34, 0.97)",
		panelAlt: "rgba(31, 28, 43, 0.98)",
		border: "rgba(189, 147, 249, 0.17)",
		text: "#f8f8f2",
		muted: "rgba(198, 201, 255, 0.62)",
		accent: "#bd93f9",
		error: "#ff6b8a",
		shadow: "rgba(0, 0, 0, 0.34)",
	},
	{
		id: "nord",
		name: "Nord",
		canvas:
			"radial-gradient(circle at top right, rgba(136, 192, 208, 0.07), transparent 28%), linear-gradient(180deg, #0f1620 0%, #0a1017 100%)",
		panel: "rgba(15, 24, 33, 0.97)",
		panelAlt: "rgba(21, 32, 44, 0.98)",
		border: "rgba(136, 192, 208, 0.16)",
		text: "#e5eef6",
		muted: "rgba(188, 205, 219, 0.62)",
		accent: "#88c0d0",
		error: "#ef8f8f",
		shadow: "rgba(0, 0, 0, 0.33)",
	},
	{
		id: "solarized",
		name: "Solarized",
		canvas:
			"radial-gradient(circle at top right, rgba(181, 137, 0, 0.06), transparent 28%), linear-gradient(180deg, #09242c 0%, #06181e 100%)",
		panel: "rgba(8, 32, 40, 0.97)",
		panelAlt: "rgba(12, 42, 52, 0.98)",
		border: "rgba(147, 161, 161, 0.17)",
		text: "#eee8d5",
		muted: "rgba(174, 189, 189, 0.62)",
		accent: "#b58900",
		error: "#dc5b64",
		shadow: "rgba(0, 0, 0, 0.33)",
	},
];

const EXAMPLE_COMMANDS = [
	"help",
	"ls -la",
	"tree",
	"cat Workspace/client/brief.txt",
	"cd Documents",
	"cat .bashrc",
	"find . v3.txt",
	"whoami",
	"history",
	"pwd",
	"date",
	"touch demo.txt",
];

type CompletionResult = {
	matches: string[];
	nextInput: string;
	suggestion: string;
};

function createWelcomeEntry(): TranscriptEntry {
	return {
		id: 0,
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
	const nextInput =
		commonPrefix.length > fragment.length ? `${leading}${commonPrefix}` : input;

	return {
		matches,
		nextInput,
		suggestion: nextInput.startsWith(input)
			? nextInput.slice(input.length)
			: "",
	};
}

function buildPathCompletion(
	input: string,
	shellState: ShellState,
): CompletionResult {
	const { leading, fragment } = getCompletionContext(input);

	if (fragment.startsWith("-")) {
		return { matches: [], nextInput: input, suggestion: "" };
	}

	const lastSlashIndex = fragment.lastIndexOf("/");
	const baseFragment =
		lastSlashIndex >= 0 ? fragment.slice(0, lastSlashIndex + 1) : "";
	const nameFragment =
		lastSlashIndex >= 0 ? fragment.slice(lastSlashIndex + 1) : fragment;
	const resolvedBase = baseFragment.endsWith("/")
		? baseFragment.slice(0, -1)
		: baseFragment;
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

	const commonPrefix = getLongestCommonPrefix(
		matches.map((match) => match.display),
	);
	const nextInput =
		commonPrefix.length > fragment.length ? `${leading}${commonPrefix}` : input;

	return {
		matches: matches.map((match) => match.display),
		nextInput,
		suggestion: nextInput.startsWith(input)
			? nextInput.slice(input.length)
			: "",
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
		background: theme.canvas,
		boxShadow: `0 18px 48px ${theme.shadow}`,
		"--term-panel": theme.panel,
		"--term-panel-alt": theme.panelAlt,
		"--term-border": theme.border,
		"--term-text": theme.text,
		"--term-muted": theme.muted,
		"--term-accent": theme.accent,
		"--term-error": theme.error,
	} as CSSProperties;
}

export default function Terminal() {
	const [shellState, setShellState] = useState<ShellState>(() =>
		createShellState(),
	);
	const [transcript, setTranscript] = useState<TranscriptEntry[]>(() => [
		createWelcomeEntry(),
	]);
	const [input, setInput] = useState("");
	const [suggestion, setSuggestion] = useState("");
	const [historyIndex, setHistoryIndex] = useState<number | null>(null);
	const [themeIndex, setThemeIndex] = useState(0);
	const [isInputFocused, setIsInputFocused] = useState(false);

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
		if (
			typeof window !== "undefined" &&
			window.matchMedia("(pointer: fine)").matches
		) {
			inputRef.current?.focus();
		}
	}, []);

	useEffect(() => {
		try {
			const storedThemeId = window.localStorage.getItem(THEME_STORAGE_KEY);
			if (!storedThemeId) return;
			const storedIndex = THEMES.findIndex(
				(theme) => theme.id === storedThemeId,
			);
			if (storedIndex >= 0) {
				setThemeIndex(storedIndex);
			}
		} catch {
			// Ignore storage restrictions
		}
	}, []);

	useEffect(() => {
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, currentTheme.id);
		} catch {
			// Ignore storage restrictions
		}
	}, [currentTheme.id]);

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
					return [...currentTranscript, nextEntry].slice(
						-MAX_TRANSCRIPT_ENTRIES,
					);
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
			historyIndex === null
				? shellState.commandHistory.length - 1
				: Math.max(0, historyIndex - 1);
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
		setThemeIndex((currentIndex) => (currentIndex + 1) % THEMES.length);
	}

	const currentPrompt = getPrompt(shellState.cwd);

	return (
		<div className="@container flex h-full min-h-0 w-full overflow-hidden">
			<section
				style={getThemeStyle(currentTheme)}
				className="flex h-full min-h-0 w-full flex-col overflow-hidden"
			>
				{/* Compact Terminal Header + Quick Command Chips */}
				<header className="shrink-0 border-b border-[var(--term-border)] bg-[var(--term-panel-alt)] px-3 py-2 @[640px]:px-5 @[640px]:py-2.5">
					<div className="flex items-center justify-between gap-2">
						<p className="min-w-0 truncate text-xs font-medium text-[var(--term-accent)] @[640px]:text-sm">
							{currentPrompt}
						</p>

						<div className="flex shrink-0 items-center gap-1.5">
							<button
								type="button"
								onClick={() => runCommand("clear")}
								aria-label="Clear terminal"
								title="Clear screen (Ctrl+L)"
								className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] px-2.5 text-[11px] font-medium leading-none text-[var(--term-muted)] transition hover:border-[var(--term-accent)] hover:text-[var(--term-text)] pointer-coarse:h-9"
							>
								<FaBroom className="h-3 w-3" aria-hidden="true" />
								<span className="hidden @[420px]:inline">Clear</span>
							</button>

							<button
								type="button"
								onClick={cycleTheme}
								className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] px-2.5 text-[11px] font-medium leading-none text-[var(--term-text)] transition hover:border-[var(--term-accent)] hover:text-[var(--term-accent)] pointer-coarse:h-9"
							>
								<FaPalette
									className="h-3 w-3 text-[var(--term-accent)]"
									aria-hidden="true"
								/>
								<span>{currentTheme.name}</span>
							</button>
						</div>
					</div>

					<p className="mt-1.5 hidden text-[11px] text-[var(--term-muted)] @[680px]:block">
						Tab completes commands and paths (press twice to list matches) · ↑/↓
						walk history · Ctrl+L clears
					</p>

					{/* Scrollable quick-run example chips */}
					<div className="-mx-1 mt-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
						<div className="flex w-max items-center gap-1.5 px-1">
							{EXAMPLE_COMMANDS.map((command) => (
								<button
									key={command}
									type="button"
									onClick={() => runCommand(command)}
									className="inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-[var(--term-border)] bg-[var(--term-panel)] px-2.5 text-[11px] leading-none text-[var(--term-muted)] transition hover:border-[var(--term-accent)] hover:text-[var(--term-text)] pointer-coarse:h-8"
								>
									{command}
								</button>
							))}
						</div>
					</div>
				</header>

				{/* Scrollable Output Transcript */}
				<div
					ref={scrollViewportRef}
					onClick={handleTranscriptClick}
					className="min-h-0 flex-1 overflow-y-auto bg-[var(--term-panel)] px-3 py-3 @[640px]:px-5"
				>
					<div className="space-y-3.5 text-[12px] leading-5 @[420px]:text-[13.5px] @[640px]:text-[14.5px]">
						{transcript.map((entry) => (
							<div key={entry.id} className="space-y-1">
								{entry.command ? (
									<div className="flex flex-wrap items-start gap-x-2 gap-y-0.5 leading-5">
										<span className="text-[var(--term-accent)]">
											{entry.prompt}
										</span>
										<span className="break-all text-[var(--term-text)]">
											{entry.command}
										</span>
									</div>
								) : null}
								{entry.output ? (
									<pre
										className={`overflow-x-auto whitespace-pre-wrap break-words leading-5 ${
											entry.id === 0
												? "text-[11px] leading-[1.35] @[420px]:text-[13px] @[640px]:text-[14px]"
												: ""
										} ${
											entry.isError
												? "text-[var(--term-error)]"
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
				<div className="shrink-0 border-t border-[var(--term-border)] bg-[var(--term-panel-alt)] px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] @[640px]:px-5 @[640px]:py-2.5">
					{/* Termux-style Extra Keys for touch / narrow screens */}
					<div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] @[760px]:hidden">
						<button
							type="button"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								triggerTabComplete();
								focusInput();
							}}
							className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] px-2.5 text-[11px] font-semibold leading-none text-[var(--term-accent)] active:scale-95"
						>
							<FaRightLong className="h-3 w-3" aria-hidden="true" />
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
							className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] text-[var(--term-text)] active:scale-95 disabled:opacity-40"
						>
							<FaArrowUp className="h-3 w-3" />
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
							className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] text-[var(--term-text)] active:scale-95 disabled:opacity-40"
						>
							<FaArrowDown className="h-3 w-3" />
						</button>

						{(["/", "-", "|", ">"] as const).map((token) => (
							<button
								key={token}
								type="button"
								onPointerDown={(e) => e.preventDefault()}
								onClick={() => {
									syncInput(`${input}${token}`);
									focusInput();
								}}
								className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--term-border)] bg-[var(--term-panel)] text-xs font-semibold leading-none text-[var(--term-muted)] active:scale-95"
							>
								{token}
							</button>
						))}
					</div>

					<form
						onSubmit={handleSubmit}
						className="flex items-center gap-2"
					>
						<label
							className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-[var(--term-panel)] px-3 py-2 text-[16px] leading-5 transition @[640px]:text-[14.5px] ${
								isInputFocused
									? "border-[var(--term-accent)] text-[var(--term-text)]"
									: "border-[var(--term-border)] text-[var(--term-muted)]"
							}`}
						>
							<span className="shrink-0 font-semibold text-[var(--term-accent)]">
								<span className="hidden @[540px]:inline">{currentPrompt}</span>
								<span className="@[540px]:hidden">$</span>
							</span>
							<span className="grid min-w-0 flex-1 items-center">
								<span
									aria-hidden="true"
									className="col-start-1 row-start-1 truncate text-[var(--term-muted)]"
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
									onFocus={() => setIsInputFocused(true)}
									onBlur={() => setIsInputFocused(false)}
									className="col-start-1 row-start-1 w-full bg-transparent text-[var(--term-text)] outline-none placeholder:text-[var(--term-muted)]"
									autoComplete="off"
									autoCapitalize="off"
									autoCorrect="off"
									spellCheck={false}
									enterKeyHint="send"
									placeholder='Try "help" or "ls -la"'
								/>
							</span>
						</label>

						<button
							type="submit"
							aria-label="Run command"
							className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--term-accent)] bg-[var(--term-panel)] px-3.5 text-xs font-semibold leading-none text-[var(--term-accent)] transition hover:bg-[var(--term-accent)] hover:text-slate-950 active:scale-95"
						>
							<FaArrowTurnDown
								className="h-3.5 w-3.5 rotate-90"
								aria-hidden="true"
							/>
							<span className="hidden @[440px]:inline">Run</span>
						</button>
					</form>
				</div>
			</section>
		</div>
	);
}
