"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FaBookmark, FaCheck, FaShareNodes } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import {
	CURRENT_PROFILE_QUERY_KEY,
	useClientAuth,
} from "@/lib/auth-client";
import LoginModal from "./LoginModal";

function formatCount(value: number) {
	return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${value}`;
}

export default function PostActions({
	postId,
	slug,
	title,
	initialBookmarks,
}: {
	postId: string;
	slug: string;
	title: string;
	initialBookmarks: number;
}) {
	const { messages } = useI18n();
	const { isAuthed, profile } = useClientAuth({ includeProfile: true });
	const queryClient = useQueryClient();
	const [isLoginOpen, setIsLoginOpen] = useState(false);
	const [copied, setCopied] = useState(false);
	const [bookmarkOverride, setBookmarkOverride] = useState<boolean | null>(
		null,
	);
	const copyTimerRef = useRef<number | null>(null);

	const profileBookmarked = Boolean(
		isAuthed &&
			profile?.bookmarks?.some(
				(item) => item.id === postId || item.slug === slug,
			),
	);
	const isBookmarked = bookmarkOverride ?? profileBookmarked;
	const bookmarkDelta =
		bookmarkOverride === null
			? 0
			: Number(bookmarkOverride) - Number(profileBookmarked);
	const bookmarkCount = Math.max(0, initialBookmarks + bookmarkDelta);

	useEffect(() => {
		return () => {
			if (copyTimerRef.current) {
				window.clearTimeout(copyTimerRef.current);
			}
		};
	}, []);

	const bookmarkMutation = useMutation({
		mutationFn: async () => {
			const response = await fetch(
				`/api/post/${encodeURIComponent(slug)}/bookmark`,
				{
					method: "POST",
					credentials: "include",
				},
			);
			if (response.status === 401) {
				throw new Error("UNAUTHORIZED");
			}
			if (!response.ok) {
				throw new Error("FAILED");
			}
			return (await response.json()) as { bookmarked?: boolean };
		},
		onMutate: () => {
			const previous = bookmarkOverride;
			setBookmarkOverride(!isBookmarked);
			return { previous };
		},
		onSuccess: (result) => {
			setBookmarkOverride(Boolean(result.bookmarked));
			void queryClient.invalidateQueries({
				queryKey: CURRENT_PROFILE_QUERY_KEY,
			});
		},
		onError: (err, _vars, ctx) => {
			setBookmarkOverride(ctx?.previous ?? null);
			if (err instanceof Error && err.message === "UNAUTHORIZED") {
				setIsLoginOpen(true);
			}
		},
	});

	function handleBookmark() {
		if (!isAuthed) {
			setIsLoginOpen(true);
			return;
		}
		if (bookmarkMutation.isPending) return;
		bookmarkMutation.mutate();
	}

	async function handleShare() {
		const shareUrl = window.location.href;
		try {
			if (navigator.share) {
				await navigator.share({ title, url: shareUrl });
				return;
			}
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(shareUrl);
				setCopied(true);
				if (copyTimerRef.current) {
					window.clearTimeout(copyTimerRef.current);
				}
				copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
			}
		} catch {}
	}

	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={handleBookmark}
					aria-pressed={isBookmarked}
					aria-label={
						isBookmarked ? messages.popover.saved : messages.popover.save
					}
					title={isBookmarked ? messages.popover.saved : messages.popover.save}
					className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
						isBookmarked
							? "border-purpleContrast/55 bg-purpleContrast/18 text-wheat hover:bg-purpleContrast/25"
							: "border-zinc-700/70 bg-darkBg/65 text-zinc-200 hover:border-zinc-500/80 hover:text-wheat"
					}`}
				>
					<FaBookmark
						aria-hidden="true"
						className={`h-3.5 w-3.5 ${isBookmarked ? "text-purpleContrast" : "text-zinc-400"}`}
					/>
					<span className="tabular-nums">{formatCount(bookmarkCount)}</span>
				</button>

				<button
					type="button"
					onClick={() => void handleShare()}
					aria-label={copied ? messages.popover.linkCopied : messages.popover.share}
					title={copied ? messages.popover.linkCopied : messages.popover.share}
					className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
						copied
							? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
							: "border-zinc-700/70 bg-darkBg/65 text-zinc-200 hover:border-zinc-500/80 hover:text-wheat"
					}`}
				>
					{copied ? (
						<FaCheck aria-hidden="true" className="h-3.5 w-3.5" />
					) : (
						<FaShareNodes
							aria-hidden="true"
							className="h-3.5 w-3.5 text-zinc-400"
						/>
					)}
					<span aria-live="polite">
						{copied ? messages.popover.linkCopied : messages.popover.share}
					</span>
				</button>
			</div>

			<LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
		</>
	);
}
