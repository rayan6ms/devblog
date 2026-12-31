import {
	type CSSProperties,
	type FormEvent,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	FaArrowDown,
	FaArrowTurnDown,
	FaArrowUp,
	FaRightLong,
	FaTerminal,
	FaTrashCan,
} from "react-icons/fa6";
import { useRegisterPlaygroundDismiss } from "../dismissContext";
import {
	ASCII_BANNER,
	type OutputKind,
	type ShellState,
	cloneShellState,
	commandDescriptions,
	createShellState,
	executeLine,
	getCommandNames,
	getDisplayPath,
	getPrompt,
} from "./commands";
import { getNodeAtPath, isDirectory, resolvePath, tokenizeInput } from "./utils";

type TranscriptEntry = {
	id: number;
	welcome?: boolean;
	promptUser?: string;
	promptPath?: string;
	command?: string;
	output?: string;
	kind?: OutputKind;
	isError?: boolean;
	cancelled?: boolean;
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
	dir: string;
	flag: string;
	promptUser: string;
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
		canvas: "#111418",
		chrome: "#181c22",
		surface: "#222730",
		border: "#2c323d",
		text: "#ede7da",
		muted: "#8f96a3",
		accent: "#a99bff",
		accentFg: "#111418",
		dir: "#7dd3fc",
		flag: "#fbbf24",
		promptUser: "#6ee7b7",
		error: "#fb7185",
	},
	{
		id: "dracula",
		name: "Dracula",
		canvas: "#1b1c26",
		chrome: "#242634",
		surface: "#303345",
		border: "#41455c",
		text: "#f8f8f2",
		muted: "#95a0c9",
		accent: "#bd93f9",
		accentFg: "#1b1c26",
		dir: "#8be9fd",
		flag: "#f1fa8c",
		promptUser: "#50fa7b",
		error: "#ff6e7f",
	},
	{
		id: "phosphor",
		name: "Phosphor",
		canvas: "#0a0e0b",
		chrome: "#101712",
		surface: "#18231b",
		border: "#243629",
		text: "#e2f3e6",
		muted: "#7c9b84",
		accent: "#6fe38b",
		accentFg: "#0a0e0b",
		dir: "#86efac",
		flag: "#fde047",
		promptUser: "#4ade80",
		error: "#fb7185",
	},
	{
		id: "amber",
		name: "Amber",
		canvas: "#120e0a",
		chrome: "#1a140e",
		surface: "#261d14",
		border: "#382b1d",
		text: "#f7ecda",
		muted: "#a9967c",
		accent: "#f5b95b",
		accentFg: "#120e0a",
		dir: "#fcd34d",
		flag: "#fb923c",
		promptUser: "#eab308",
		error: "#ff8c7a",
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

const ZERO_ARG_COMMANDS = new Set([
	"help",
	"clear",
	"ls",
	"pwd",
	"date",
	"whoami",
	"hostname",
	"history",
	"tree",
]);

type CompletionResult = {
	matches: string[];
	nextInput: string;
	suggestion: string;
};

function createWelcomeEntry(): TranscriptEntry {
	return {
		id: 0,
		welcome: true,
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
		backgroundColor: theme.canvas,
		"--term-canvas": theme.canvas,
		"--term-chrome": theme.chrome,
		"--term-surface": theme.surface,
		"--term-border": theme.border,
		"--term-text": theme.text,
		"--term-muted": theme.muted,
		"--term-accent": theme.accent,
		"--term-accent-fg": theme.accentFg,
		"--term-dir": theme.dir,
		"--term-flag": theme.flag,
		"--term-user": theme.promptUser,
		"--term-error": theme.error,
	} as CSSProperties;
}

function renderHighlightedCommand(command: string): ReactNode {
	const parts = command.split(/(\s+)/);
	let seenVerb = false;
	return parts.map((part, idx) => {
		if (/^\s+$/.test(part)) return part;
		if (part === "|" || part === "&&" || part === "||" || part === ">" || part === ">>" || part === "<") {
			seenVerb = false;
			return (
				<span key={idx} className="font-semibold text-[var(--term-accent)]">
					{part}
				</span>
			);
		}
		if (!seenVerb) {
			seenVerb = true;
			return (
				<span key={idx} className="font-semibold text-[var(--term-text)]">
					{part}
				</span>
			);
		}
		if (part.startsWith("-")) {
			return (
				<span key={idx} className="text-[var(--term-flag)]">
					{part}
				</span>
			);
		}
		return (
			<span key={idx} className="text-[var(--term-text)]/90">
				{part}
			</span>
		);
	});
}

function renderStructuredOutput(
	entry: TranscriptEntry,
	onQuickRun: (cmd: string) => void,
	onInsertCommand: (prefix: string) => void,
): ReactNode {
	if (!entry.output) return null;

	if (entry.isError) {
		return (
			<div className="border-l-2 border-[var(--term-error)]/70 pl-2.5 text-[var(--term-error)]">
				<pre className="whitespace-pre-wrap break-words font-inherit">
					{entry.output}
				</pre>
			</div>
		);
	}

	if (entry.kind === "help") {
		return (
			<div className="grid grid-cols-1 gap-y-1.5 pt-0.5 @[520px]:grid-cols-2 @[520px]:gap-x-6">
				{Object.entries(commandDescriptions).map(([name, desc]) => (
					<div
						key={name}
						className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-baseline gap-2"
					>
						<button
							type="button"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								if (ZERO_ARG_COMMANDS.has(name)) {
									onQuickRun(name);
								} else {
									onInsertCommand(`${name} `);
								}
							}}
							className="w-fit cursor-pointer text-left font-semibold text-[var(--term-accent)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
						>
							{name}
						</button>
						<span className="text-[var(--term-muted)]">{desc}</span>
					</div>
				))}
			</div>
		);
	}

	if (entry.kind === "ls") {
		const items = entry.output.split("  ").filter(Boolean);
		return (
			<div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
				{items.map((item, idx) => {
					const isDir = item.includes("/");
					const isHidden = item.startsWith(".");
					return (
						<span
							key={`${item}-${idx}`}
							className={
								isDir
									? "font-semibold text-[var(--term-dir)]"
									: isHidden
										? "text-[var(--term-muted)]"
										: "text-[var(--term-text)]"
							}
						>
							{item}
						</span>
					);
				})}
			</div>
		);
	}

	if (entry.kind === "ls-long") {
		const lines = entry.output.split("\n");
		return (
			<div className="space-y-0.5 overflow-x-auto pt-0.5">
				{lines.map((line, idx) => {
					const match = line.match(/^([rwx-]{3})\s+([d-])\s+(\S+(?:\s+[KMGB]+)?)\s+(.+)$/);
					if (!match) {
						return (
							<div key={idx} className="whitespace-pre text-[var(--term-text)]">
								{line}
							</div>
						);
					}
					const [, perms, kindChar, size, name] = match;
					const isDir = kindChar === "d";
					const isHidden = name.startsWith(".");
					return (
						<div
							key={`${name}-${idx}`}
							className="grid w-max min-w-full grid-cols-[2.4rem_1rem_4.75rem_minmax(0,1fr)] items-baseline gap-2.5 whitespace-nowrap"
						>
							<span className="text-[var(--term-muted)]/80">{perms}</span>
							<span className={isDir ? "font-semibold text-[var(--term-dir)]" : "text-[var(--term-muted)]"}>
								{kindChar}
							</span>
							<span className="text-right tabular-nums text-[var(--term-muted)]">
								{size}
							</span>
							<span
								className={
									isDir
										? "font-semibold text-[var(--term-dir)]"
										: isHidden
											? "text-[var(--term-muted)]"
											: "text-[var(--term-text)]"
								}
							>
								{name}
							</span>
						</div>
					);
				})}
			</div>
		);
	}

	if (entry.kind === "tree") {
		const lines = entry.output.split("\n");
		return (
			<div className="overflow-x-auto pt-0.5">
				{lines.map((line, idx) => {
					const match = line.match(/^([│\s├└─]*)(.*)$/);
					const prefix = match?.[1] ?? "";
					const label = match?.[2] ?? line;
					const isDir = label.endsWith("/") || label === ".";
					return (
						<div key={idx} className="whitespace-pre">
							{prefix ? (
								<span className="text-[var(--term-muted)]/55">{prefix}</span>
							) : null}
							<span
								className={
									isDir
										? "font-semibold text-[var(--term-dir)]"
										: "text-[var(--term-text)]"
								}
							>
								{label}
							</span>
						</div>
					);
				})}
			</div>
		);
	}

	return (
		<pre className="overflow-x-auto whitespace-pre-wrap break-words font-inherit text-[var(--term-text)]/95">
			{entry.output}
		</pre>
	);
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
	const [showMobileCmds, setShowMobileCmds] = useState(false);
	useRegisterPlaygroundDismiss(showMobileCmds, () => setShowMobileCmds(false));

	const entryCounterRef = useRef(1);
	const draftBeforeHistoryRef = useRef("");
	const scrollViewportRef = useRef<HTMLDivElement | null>(null);
	const inputRef = useRef<HTMLInputElement | null>(null);
	const tabStateRef = useRef<{ input: string | null; listed: boolean }>({
		input: null,
		listed: false,
	});
	const currentTheme = THEMES[themeIndex] ?? THEMES[0];

	// Scroll synchronously before paint whenever transcript grows -> zero visual jump/flicker!
	useLayoutEffect(() => {
		const viewport = scrollViewportRef.current;
		if (!viewport) return;
		viewport.scrollTop = viewport.scrollHeight;
	}, [transcript]);

	// Only auto-focus on fine-pointer (desktop) devices so phones don't immediately open the keyboard
	useEffect(() => {
		if (
			typeof window !== "undefined" &&
			window.matchMedia("(pointer: fine)").matches
		) {
			inputRef.current?.focus({ preventScroll: true });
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
		const el = inputRef.current;
		if (!el) return;
		if (document.activeElement !== el) {
			el.focus({ preventScroll: true });
		}
	}, []);

	const appendOutput = useCallback((output: string, isError = false) => {
		if (!output) return;
		const nextEntryId = entryCounterRef.current;
		entryCounterRef.current += 1;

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
			const promptPath = getDisplayPath(shellState.cwd);
			const result = executeLine(commandText, nextState);
			const nextEntryId = entryCounterRef.current;
			entryCounterRef.current += 1;

			// Single synchronous React batch (no startTransition!) so input, prompt, and transcript update atomically in 1 frame
			setShellState(nextState);
			setTranscript((currentTranscript) => {
				if (result.clear) return [];
				const nextEntry: TranscriptEntry = {
					id: nextEntryId,
					promptUser: "rayan@devblog",
					promptPath,
					command: commandText,
					output: result.output,
					kind: result.kind,
					isError: result.error,
				};
				return [...currentTranscript, nextEntry].slice(-MAX_TRANSCRIPT_ENTRIES);
			});
			setHistoryIndex(null);
			draftBeforeHistoryRef.current = "";
			setInput("");
			setSuggestion("");
			setShowMobileCmds(false);

			if (refocus) focusInput();
		},
		[focusInput, resetTabState, shellState],
	);

	const cancelCurrentLine = useCallback(() => {
		resetTabState();
		const promptPath = getDisplayPath(shellState.cwd);
		const nextEntryId = entryCounterRef.current;
		entryCounterRef.current += 1;

		setTranscript((current) =>
			[
				...current,
				{
					id: nextEntryId,
					promptUser: "rayan@devblog",
					promptPath,
					command: input ? `${input}^C` : "^C",
					cancelled: true,
				},
			].slice(-MAX_TRANSCRIPT_ENTRIES),
		);
		setHistoryIndex(null);
		draftBeforeHistoryRef.current = "";
		setInput("");
		setSuggestion("");
	}, [input, resetTabState, shellState.cwd]);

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
			appendOutput(completion.matches.join("  "));
			tabStateRef.current = { input, listed: true };
			return;
		}

		tabStateRef.current = { input, listed: false };
	}, [appendOutput, input, shellState, syncInput]);

	const walkHistoryUp = useCallback(() => {
		if (shellState.commandHistory.length === 0) return;
		if (historyIndex === null) {
			draftBeforeHistoryRef.current = input;
		}
		const nextIndex =
			historyIndex === null
				? shellState.commandHistory.length - 1
				: Math.max(0, historyIndex - 1);
		setHistoryIndex(nextIndex);
		syncInput(shellState.commandHistory[nextIndex] ?? "", false);
		resetTabState();
	}, [historyIndex, input, resetTabState, shellState.commandHistory, syncInput]);

	const walkHistoryDown = useCallback(() => {
		if (historyIndex === null) return;
		const nextIndex = historyIndex + 1;
		if (nextIndex >= shellState.commandHistory.length) {
			setHistoryIndex(null);
			syncInput(draftBeforeHistoryRef.current);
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

		if (event.ctrlKey && event.key.toLowerCase() === "c") {
			event.preventDefault();
			cancelCurrentLine();
			return;
		}

		if (event.ctrlKey && event.key.toLowerCase() === "u") {
			event.preventDefault();
			syncInput("");
			return;
		}

		if (event.key === "ArrowRight" && suggestion) {
			const pos = event.currentTarget.selectionStart ?? input.length;
			const end = event.currentTarget.selectionEnd ?? input.length;
			if (pos === input.length && end === input.length) {
				event.preventDefault();
				syncInput(`${input}${suggestion}`);
				return;
			}
		}

		if (event.key === "Tab") {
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
	const shortDir =
		displayPath === "~" ? "~" : (displayPath.split("/").at(-1) ?? displayPath);
	const hasInput = input.trim().length > 0;
	const hasSuggestion = suggestion.length > 0;

	return (
		<div className="@container flex h-full min-h-0 w-full overflow-hidden">
			<section
				style={getThemeStyle(currentTheme)}
				className="flex h-full min-h-0 w-full flex-col overflow-hidden text-[var(--term-text)]"
			>
				{/* Sleek single-row status & controls bar (zero wasted vertical height on mobile) */}
				<header className="shrink-0 border-b border-[var(--term-border)] bg-[var(--term-chrome)] px-3 py-1.5 @[640px]:px-4 @[640px]:py-2">
					<div className="flex items-center justify-between gap-2">
						<div
							className="flex min-w-0 items-center gap-2 text-xs @[640px]:text-[13px]"
							title={shellState.cwd}
						>
							<span
								aria-hidden="true"
								className="h-2 w-2 shrink-0 rounded-full"
								style={{ backgroundColor: currentTheme.promptUser }}
							/>
							<span className="truncate font-semibold text-[var(--term-dir)]">
								<span className="hidden font-normal text-[var(--term-muted)] @[420px]:inline">
									rayan@devblog:
								</span>
								{displayPath}
							</span>
						</div>

						{/* Desktop inline quick-run commands */}
						<div
							aria-label="Quick commands"
							className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-2 [scrollbar-width:none] @[880px]:flex"
						>
							<span
								aria-hidden="true"
								className="mr-1 h-3.5 w-px shrink-0 bg-[var(--term-border)]"
							/>
							{QUICK_COMMANDS.map((command) => (
								<button
									key={command}
									type="button"
									onPointerDown={(e) => e.preventDefault()}
									onClick={() => runCommand(command, true)}
									className="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-[var(--term-border)] bg-[var(--term-canvas)] px-2 text-[11px] font-medium leading-none text-[var(--term-muted)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] hover:text-[var(--term-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
								>
									{command}
								</button>
							))}
						</div>

						<div className="flex shrink-0 items-center gap-1.5">
							<button
								type="button"
								onPointerDown={(e) => e.preventDefault()}
								onClick={() => setShowMobileCmds((open) => !open)}
								aria-expanded={showMobileCmds}
								aria-label="Toggle quick commands"
								className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] @[880px]:hidden ${
									showMobileCmds
										? "border-[var(--term-accent)]/70 bg-[var(--term-surface)] text-[var(--term-text)]"
										: "border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-muted)] hover:text-[var(--term-text)]"
								}`}
							>
								<FaTerminal className="h-3 w-3" aria-hidden="true" />
								<span>Cmds</span>
							</button>

							<button
								type="button"
								onPointerDown={(e) => e.preventDefault()}
								onClick={() => runCommand("clear", true)}
								aria-label="Clear terminal"
								title="Clear screen (Ctrl+L)"
								className="inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--term-border)] bg-[var(--term-canvas)] px-2 text-[11px] font-medium leading-none text-[var(--term-muted)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] hover:text-[var(--term-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] @[420px]:px-2.5"
							>
								<FaTrashCan className="h-3 w-3" aria-hidden="true" />
								<span className="hidden @[420px]:inline">Clear</span>
							</button>

							<button
								type="button"
								onPointerDown={(e) => e.preventDefault()}
								onClick={cycleTheme}
								aria-label={`Theme: ${currentTheme.name}. Switch terminal theme`}
								title={`Theme: ${currentTheme.name} (click to switch)`}
								className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--term-border)] bg-[var(--term-canvas)] px-2.5 text-[11px] font-medium leading-none text-[var(--term-text)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)]"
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

					{/* Collapsible quick-command drawer on mobile/tablet */}
					{showMobileCmds ? (
						<div
							aria-label="Quick commands"
							className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--term-border)]/70 pt-2 @[880px]:hidden"
						>
							{QUICK_COMMANDS.map((command) => (
								<button
									key={command}
									type="button"
									onPointerDown={(e) => e.preventDefault()}
									onClick={() => runCommand(command, true)}
									className="inline-flex h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[var(--term-border)] bg-[var(--term-canvas)] px-2.5 text-[11px] font-medium leading-none text-[var(--term-text)] active:bg-[var(--term-surface)]"
								>
									{command}
								</button>
							))}
						</div>
					) : null}
				</header>

				{/* Scrollable Output Transcript (overflow-anchor: none prevents scroll jumps on submit) */}
				<div
					ref={scrollViewportRef}
					role="log"
					aria-live="polite"
					aria-relevant="additions"
					aria-label="Terminal output"
					onClick={handleTranscriptClick}
					style={{
						overflowAnchor: "none",
						overscrollBehavior: "contain",
					}}
					className="min-h-0 flex-1 overflow-y-auto bg-[var(--term-canvas)] px-3.5 py-3 @[640px]:px-5 @[640px]:py-4"
				>
					<div className="space-y-3 text-[12.5px] leading-[1.55] tabular-nums @[480px]:text-[13.5px] @[640px]:text-[14px]">
						{transcript.map((entry, idx) => (
							<div
								key={entry.id}
								className={
									idx > 0 && entry.command
										? "space-y-1.5 border-t border-[var(--term-border)]/45 pt-2.5"
										: "space-y-1.5"
								}
							>
								{entry.welcome ? (
									<div className="space-y-2.5">
										<pre
											aria-hidden="true"
											className="hidden overflow-x-auto whitespace-pre text-[11.5px] leading-[1.18] text-[var(--term-accent)] @[500px]:block @[640px]:text-[12.5px]"
										>
											{ASCII_BANNER}
										</pre>
										<div className="flex items-center gap-2 @[500px]:hidden">
											<span className="inline-flex h-5 items-center rounded bg-[var(--term-accent)]/15 px-1.5 text-[11px] font-bold tracking-wide text-[var(--term-accent)]">
												DEVBLOG-SH
											</span>
											<span className="text-[11px] text-[var(--term-muted)]">
												Interactive Sandbox
											</span>
										</div>
										<p className="text-[var(--term-muted)]">
											Type{" "}
											<button
												type="button"
												onPointerDown={(e) => e.preventDefault()}
												onClick={() => runCommand("help", true)}
												className="cursor-pointer font-semibold text-[var(--term-accent)] underline-offset-2 hover:underline"
											>
												help
											</button>{" "}
											for commands, or try a starter:
										</p>
										<div className="flex flex-wrap gap-1.5 pt-0.5">
											{(["help", "ls -la", "tree", "cat .bashrc"] as const).map(
												(cmd) => (
													<button
														key={cmd}
														type="button"
														onPointerDown={(e) => e.preventDefault()}
														onClick={() => runCommand(cmd, true)}
														className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-[var(--term-border)] bg-[var(--term-chrome)] px-2.5 text-[11px] font-medium leading-none text-[var(--term-text)] transition-colors hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)]"
													>
														{cmd}
													</button>
												),
											)}
										</div>
									</div>
								) : null}

								{entry.command ? (
									<div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
										<span className="shrink-0 select-none">
											<span className="font-semibold text-[var(--term-user)]">
												{entry.promptUser ?? "rayan@devblog"}
											</span>
											<span className="text-[var(--term-muted)]">:</span>
											<span className="font-semibold text-[var(--term-dir)]">
												{entry.promptPath ?? "~"}
											</span>
											<span className="ml-0.5 font-semibold text-[var(--term-accent)]">
												$
											</span>
										</span>
										<span
											className={`break-all ${
												entry.cancelled ? "text-[var(--term-muted)]" : ""
											}`}
										>
											{entry.cancelled
												? entry.command
												: renderHighlightedCommand(entry.command)}
										</span>
									</div>
								) : null}

								{renderStructuredOutput(
									entry,
									(cmd) => runCommand(cmd, true),
									(prefix) => {
										syncInput(prefix);
										focusInput();
									},
								)}
							</div>
						))}
					</div>
				</div>

				{/* Pinned Zero-Shift Bottom Command Dock */}
				<div className="shrink-0 border-t border-[var(--term-border)] bg-[var(--term-chrome)]">
					{/* Sleek compact mobile keyboard accessory strip (keeps keyboard open on tap!) */}
					<div className="grid grid-cols-[1.45fr_repeat(7,minmax(0,1fr))] gap-1 border-b border-[var(--term-border)]/70 px-2.5 py-1.5 @[760px]:hidden">
						<button
							type="button"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								triggerTabComplete();
								focusInput();
							}}
							className={`inline-flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-md border px-1.5 text-[11px] font-semibold leading-none transition-colors active:bg-[var(--term-surface)] ${
								hasSuggestion
									? "border-[var(--term-accent)]/75 bg-[var(--term-accent)]/15 text-[var(--term-accent)]"
									: "border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-accent)]"
							}`}
						>
							<FaRightLong className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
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
							className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center rounded-md border border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-text)] transition-colors active:bg-[var(--term-surface)] disabled:opacity-35"
						>
							<FaArrowUp className="h-3 w-3" aria-hidden="true" />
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
							className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center rounded-md border border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-text)] transition-colors active:bg-[var(--term-surface)] disabled:opacity-35"
						>
							<FaArrowDown className="h-3 w-3" aria-hidden="true" />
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
								className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center rounded-md border border-[var(--term-border)] bg-[var(--term-canvas)] text-xs font-semibold leading-none text-[var(--term-muted)] transition-colors active:bg-[var(--term-surface)] active:text-[var(--term-text)]"
							>
								{token}
							</button>
						))}

						<button
							type="button"
							aria-label="Cancel current line"
							onPointerDown={(e) => e.preventDefault()}
							onClick={() => {
								cancelCurrentLine();
								focusInput();
							}}
							className="inline-flex h-9 min-w-0 cursor-pointer items-center justify-center rounded-md border border-[var(--term-border)] bg-[var(--term-canvas)] text-[10px] font-semibold leading-none text-[var(--term-muted)] transition-colors active:bg-[var(--term-surface)] active:text-[var(--term-error)]"
						>
							^C
						</button>
					</div>

					{/* Command Input Bar */}
					<form
						onSubmit={handleSubmit}
						autoComplete="off"
						className="flex items-center gap-2 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @[640px]:px-4 @[640px]:py-2.5"
					>
						<label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--term-border)] bg-[var(--term-canvas)] px-3 text-[16px] leading-5 transition-colors focus-within:border-[var(--term-accent)] @[640px]:h-10 @[640px]:text-[14px]">
							<span className="shrink-0 select-none font-semibold">
								<span className="hidden @[560px]:inline">
									<span className="text-[var(--term-user)]">rayan@devblog</span>
									<span className="text-[var(--term-muted)]">:</span>
									<span className="text-[var(--term-dir)]">{displayPath}</span>
									<span className="ml-0.5 text-[var(--term-accent)]">$</span>
								</span>
								<span className="inline-flex items-center gap-0.5 text-[13px] @[560px]:hidden">
									<span className="max-w-16 truncate text-[var(--term-dir)]">
										{shortDir}
									</span>
									<span className="text-[var(--term-accent)]">$</span>
								</span>
							</span>

							<span className="grid min-w-0 flex-1 items-center">
								<span
									aria-hidden="true"
									className="pointer-events-none col-start-1 row-start-1 overflow-hidden whitespace-pre text-[var(--term-muted)]/60"
								>
									<span className="invisible">{input}</span>
									{suggestion}
								</span>
								<input
									ref={inputRef}
									name="shell_command_line"
									type="text"
									inputMode="text"
									value={input}
									onChange={(event) => {
										setHistoryIndex(null);
										syncInput(event.target.value);
									}}
									onKeyDown={handleKeyDown}
									aria-label="Terminal command"
									aria-autocomplete="inline"
									className="col-start-1 row-start-1 w-full bg-transparent text-[var(--term-text)] caret-[var(--term-accent)] outline-none placeholder:text-[var(--term-muted)]/65"
									autoComplete="off"
									autoCapitalize="off"
									autoCorrect="off"
									spellCheck={false}
									data-form-type="other"
									data-1p-ignore="true"
									data-lpignore="true"
									data-bwignore="true"
									enterKeyHint="send"
									placeholder="Type a command..."
								/>
							</span>
						</label>

						<button
							type="submit"
							aria-label="Run command"
							onPointerDown={(e) => e.preventDefault()}
							className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--term-accent)] @[480px]:w-auto @[480px]:px-3.5 ${
								hasInput
									? "border-[var(--term-accent)] bg-[var(--term-accent)] text-[var(--term-accent-fg)]"
									: "border-[var(--term-border)] bg-[var(--term-canvas)] text-[var(--term-muted)] hover:border-[var(--term-accent)]/60 hover:bg-[var(--term-surface)] hover:text-[var(--term-text)]"
							}`}
						>
							<FaArrowTurnDown
								className="h-3.5 w-3.5 rotate-90"
								aria-hidden="true"
							/>
							<span className="hidden @[480px]:inline">Run</span>
						</button>
					</form>

					{/* Quiet desktop shortcut legend */}
					<div className="hidden items-center justify-between border-t border-[var(--term-border)]/50 px-4 py-1 text-[11px] text-[var(--term-muted)]/75 @[760px]:flex">
						<span>
							Tab / → complete · ↑↓ history · Ctrl+C cancel · Ctrl+L clear
						</span>
						<span className="truncate font-mono text-[10.5px]">
							{currentPrompt}
						</span>
					</div>
				</div>
			</section>
		</div>
	);
}
