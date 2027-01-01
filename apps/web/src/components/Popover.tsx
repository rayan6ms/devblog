import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { memo, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { FaBookmark, FaCheck, FaEllipsisVertical, FaShareNodes } from "react-icons/fa6";
import { apiFetchJson } from "@/api/client";
import type { HomePopoverPost } from "@/home/types";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { CURRENT_PROFILE_QUERY_KEY, useClientAuth } from "@/lib/auth-client";
import { useI18n } from "./LocaleProvider";

type PopoverProps = {
	post: HomePopoverPost;
	iconSize?: "lg" | "xl" | number;
	hoverBg?: string;
};

type PopoverMenuControllerProps = {
	post: HomePopoverPost;
	menuId: string;
	isOpen: boolean;
	containerRef: RefObject<HTMLDivElement | null>;
	onClose: () => void;
};

function PopoverMenuController({
	post,
	menuId,
	isOpen,
	containerRef,
	onClose,
}: PopoverMenuControllerProps) {
	const { messages } = useI18n();
	const { isAuthed } = useClientAuth();
	const { push } = useLocaleNavigation();
	const queryClient = useQueryClient();
	const router = useRouter();
	const [isBookmarked, setIsBookmarked] = useState(Boolean(post.isBookmarked));
	const [copied, setCopied] = useState(false);
	const copyTimerRef = useRef<number | null>(null);

	useEffect(() => {
		setIsBookmarked(Boolean(post.isBookmarked));
	}, [post.isBookmarked]);

	const bookmarkMutation = useMutation({
		mutationFn: async () => {
			const res = await apiFetchJson<{ bookmarked?: boolean }>(
				`/api/post/${encodeURIComponent(post.slug)}/bookmark`,
				{ method: "POST" },
			);
			if (res.status === 401) {
				throw new Error("UNAUTHORIZED");
			}
			if (!res.ok || !res.data) {
				throw new Error("FAILED");
			}
			return res.data;
		},
		onMutate: () => {
			const previous = isBookmarked;
			setIsBookmarked(!previous);
			return { previous };
		},
		onSuccess: (result) => {
			setIsBookmarked(Boolean(result.bookmarked));
			void queryClient.invalidateQueries({ queryKey: CURRENT_PROFILE_QUERY_KEY });
			void router.invalidate({ filter: (match) => match.routeId === "/" });
		},
		onError: (err, _vars, ctx) => {
			if (ctx) {
				setIsBookmarked(ctx.previous);
			}
			if (err instanceof Error && err.message === "UNAUTHORIZED") {
				push("/login");
			}
		},
	});

	useEffect(() => {
		return () => {
			if (copyTimerRef.current) {
				window.clearTimeout(copyTimerRef.current);
			}
		};
	}, []);

	useEffect(() => {
		if (!isOpen) {
			return;
		}

		const handleClickOutside = (e: MouseEvent) => {
			if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
				onClose();
			}
		};

		const handleEscape = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				onClose();
			}
		};

		document.addEventListener("mousedown", handleClickOutside);
		document.addEventListener("keydown", handleEscape);
		return () => {
			document.removeEventListener("mousedown", handleClickOutside);
			document.removeEventListener("keydown", handleEscape);
		};
	}, [containerRef, isOpen, onClose]);

	function handleBookmark(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
		e.preventDefault();
		e.stopPropagation();

		if (!isAuthed) {
			onClose();
			push("/login");
			return;
		}

		bookmarkMutation.mutate();
		onClose();
	}

	async function handleShare(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
		e.preventDefault();
		e.stopPropagation();

		const shareUrl = new URL(post.postHref, window.location.origin).toString();

		try {
			if (navigator.share) {
				await navigator.share({
					title: post.title,
					url: shareUrl,
				});
				onClose();
				return;
			}
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(shareUrl);
				setCopied(true);
				if (copyTimerRef.current) {
					window.clearTimeout(copyTimerRef.current);
				}
				copyTimerRef.current = window.setTimeout(() => {
					setCopied(false);
					onClose();
				}, 1100);
				return;
			}
		} catch {}

		onClose();
	}

	if (!isOpen) {
		return null;
	}

	return (
		<div
			id={menuId}
			className="animate-menu-in absolute right-0 z-20 mt-2 w-[15.5rem] origin-top-right overflow-hidden rounded-[20px] border border-zinc-700/70 bg-lessDarkBg/95 shadow-2xl shadow-black/35 backdrop-blur-xl"
			role="menu"
			aria-orientation="vertical"
			aria-label={messages.popover.aria}
		>
			<div className="pointer-events-none absolute inset-0 overflow-hidden">
				<div className="absolute -right-10 top-0 h-28 w-28 rounded-full bg-purpleContrast/12 blur-3xl" />
				<div className="absolute left-0 top-16 h-24 w-24 rounded-full bg-wheat/5 blur-3xl" />
			</div>
			<div className="relative space-y-1 p-2">
				<button
					type="button"
					role="menuitemcheckbox"
					aria-checked={isBookmarked}
					onClick={handleBookmark}
					className="flex w-full items-center gap-2 rounded-2xl border border-transparent px-2.5 py-2 text-left transition-colors duration-200 hover:border-zinc-600/70 hover:bg-greyBg/85 focus-visible:border-zinc-500/80 focus-visible:bg-greyBg/85 focus-visible:outline-none"
				>
					<span
						className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-700/70 bg-darkBg/80 text-zinc-200 ${
							isBookmarked ? "border-purpleContrast/60 text-purpleContrast" : ""
						}`}
					>
						<FaBookmark aria-hidden="true" className="shrink-0" />
					</span>
					<span className="min-w-0 text-sm font-medium text-wheat">
						{isBookmarked ? messages.popover.saved : messages.popover.save}
					</span>
				</button>

				<button
					type="button"
					role="menuitem"
					onClick={handleShare}
					className="flex w-full items-center gap-2 rounded-2xl border border-transparent px-2.5 py-2 text-left transition-colors duration-200 hover:border-zinc-600/70 hover:bg-greyBg/85 focus-visible:border-zinc-500/80 focus-visible:bg-greyBg/85 focus-visible:outline-none"
				>
					<span
						className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-700/70 bg-darkBg/80 ${
							copied ? "border-emerald-400/50 text-emerald-300" : "text-zinc-200"
						}`}
					>
						{copied ? (
							<FaCheck aria-hidden="true" className="shrink-0" />
						) : (
							<FaShareNodes aria-hidden="true" className="shrink-0" />
						)}
					</span>
					<span aria-live="polite" className="min-w-0 text-sm font-medium text-wheat">
						{copied ? messages.popover.linkCopied : messages.popover.share}
					</span>
				</button>
			</div>
		</div>
	);
}

const Popover = memo(function Popover({ post, iconSize, hoverBg = "greyBg" }: PopoverProps) {
	const { messages } = useI18n();
	const [isOpen, setIsOpen] = useState(false);
	const [hasOpened, setHasOpened] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const menuId = useId();
	const hoverClass =
		hoverBg === "[#34373d]"
			? "hover:bg-[#34373d]/95"
			: hoverBg === "greyBg"
				? "hover:bg-greyBg/95"
				: "";
	const baseBgClass = hoverBg === "[#34373d]" ? "bg-[#34373d]/80" : "bg-lessDarkBg/85";

	const handleClose = useCallback(() => {
		setIsOpen(false);
	}, []);

	function handleMenuClick(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
		e.preventDefault();
		e.stopPropagation();
		setHasOpened(true);
		setIsOpen((prev) => !prev);
	}

	return (
		<div className="relative" ref={ref}>
			<button
				type="button"
				onClick={handleMenuClick}
				aria-label={messages.popover.aria}
				title={messages.popover.aria}
				className={`z-10 flex h-9 w-9 items-center justify-center rounded-2xl border border-zinc-700/70 text-wheat shadow-lg shadow-zinc-950/20 transition-colors duration-200 ease-in-out xxl:opacity-0 group-hover:opacity-100 focus:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purpleContrast/70 ${baseBgClass} ${hoverClass} ${isOpen ? "border-zinc-500/80 bg-greyBg/95 text-wheat opacity-100" : ""}`}
				aria-expanded={isOpen}
				aria-haspopup="menu"
				aria-controls={menuId}
			>
				<FaEllipsisVertical
					aria-hidden="true"
					size={
						typeof iconSize === "number"
							? iconSize
							: iconSize === "xl"
								? 24
								: iconSize === "lg"
									? 20
									: 18
					}
				/>
			</button>
			{hasOpened ? (
				<PopoverMenuController
					post={post}
					menuId={menuId}
					isOpen={isOpen}
					containerRef={ref}
					onClose={handleClose}
				/>
			) : null}
		</div>
	);
});

export default Popover;
