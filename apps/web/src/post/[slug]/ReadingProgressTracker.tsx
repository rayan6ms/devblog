import { useDebouncedCallback } from "@tanstack/react-pacer";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { useClientAuth } from "@/lib/auth-client";
import {
	clampReadingProgress,
	shouldClearReadingProgress,
	shouldPersistReadingProgress,
} from "@/lib/reading-progress";

const AUTOSAVE_DELAY_MS = 4000;
const ARTICLE_SELECTOR = '[data-reading-progress-root="true"]';
const VIEWED_POSTS_STORAGE_PREFIX = "devblog:tracked-post-views:";

function getArticleElement() {
	return document.querySelector<HTMLElement>(ARTICLE_SELECTOR);
}

function getReadingProgress(article: HTMLElement) {
	const rect = article.getBoundingClientRect();
	const articleTop = window.scrollY + rect.top;
	const articleHeight = Math.max(article.scrollHeight, article.offsetHeight, rect.height, 1);
	const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

	if (articleHeight <= viewportHeight) {
		const articleBottom = articleTop + articleHeight;
		const viewportBottom = window.scrollY + viewportHeight;
		if (viewportBottom >= articleBottom) return 100;
		if (viewportBottom <= articleTop) return 0;
		return clampReadingProgress(((viewportBottom - articleTop) / Math.max(articleHeight, 1)) * 100);
	}

	const rawProgress =
		((window.scrollY - articleTop) / Math.max(articleHeight - viewportHeight, 1)) * 100;

	return clampReadingProgress(rawProgress);
}

export default function ReadingProgressTracker({
	postId,
	postSlug,
}: {
	postId: string;
	postSlug: string;
}) {
	const { isAuthed, isLoading, user } = useClientAuth();
	const router = useRouter();
	const maxProgressRef = useRef(0);
	const lastSyncedRef = useRef<number | null>(null);
	const frameRef = useRef<number | null>(null);

	const syncProgress = useCallback(
		(progress: number, preferBeacon = false) => {
			const nextProgress = clampReadingProgress(progress);
			const shouldSync =
				shouldPersistReadingProgress(nextProgress) || shouldClearReadingProgress(nextProgress);

			if (!shouldSync || lastSyncedRef.current === nextProgress) {
				return;
			}

			const body = JSON.stringify({
				post: postId,
				percentageRead: nextProgress,
			});

			if (preferBeacon && typeof navigator.sendBeacon === "function") {
				const accepted = navigator.sendBeacon(
					"/api/progress",
					new Blob([body], { type: "application/json" }),
				);
				if (accepted) {
					lastSyncedRef.current = nextProgress;
					void router.invalidate({ filter: (match) => match.routeId === "/" });
				}
				return;
			}

			void fetch("/api/progress", {
				method: "POST",
				body,
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				keepalive: preferBeacon,
			})
				.then((response) => {
					if (response.ok) {
						lastSyncedRef.current = nextProgress;
						void router.invalidate({ filter: (match) => match.routeId === "/" });
					}
				})
				.catch(() => {});
		},
		[postId, router],
	);

	const debouncedSync = useDebouncedCallback(
		(progress: number) => {
			syncProgress(progress, false);
		},
		{ wait: AUTOSAVE_DELAY_MS },
	);

	useEffect(() => {
		if (isLoading) {
			return;
		}

		const viewerKey = user?.id || "anon";
		const storageKey = `${VIEWED_POSTS_STORAGE_PREFIX}${viewerKey}`;

		try {
			const storedIds = new Set<string>(
				JSON.parse(localStorage.getItem(storageKey) || "[]") as string[],
			);
			if (storedIds.has(postId)) {
				return;
			}

			void fetch(`/api/post/${encodeURIComponent(postSlug)}/view`, {
				method: "POST",
				credentials: "include",
			})
				.then((response) => {
					if (!response.ok) return;
					storedIds.add(postId);
					localStorage.setItem(storageKey, JSON.stringify(Array.from(storedIds)));
				})
				.catch(() => {});
		} catch {}
	}, [isLoading, postId, postSlug, user?.id]);

	useEffect(() => {
		if (!isAuthed || !user?.id) {
			return;
		}

		const article = getArticleElement();
		if (!article) {
			return;
		}

		const progressUrl = `/api/progress?postId=${encodeURIComponent(postId)}`;
		const abortController = new AbortController();

		const updateProgress = () => {
			const nextProgress = getReadingProgress(article);
			if (nextProgress <= maxProgressRef.current) {
				return;
			}
			maxProgressRef.current = nextProgress;
			if (shouldPersistReadingProgress(nextProgress) || shouldClearReadingProgress(nextProgress)) {
				debouncedSync(nextProgress);
			}
		};

		const flushProgress = () => {
			if (frameRef.current) {
				cancelAnimationFrame(frameRef.current);
				frameRef.current = null;
			}
			syncProgress(maxProgressRef.current, true);
		};

		const scheduleProgressUpdate = () => {
			if (frameRef.current) return;
			frameRef.current = window.requestAnimationFrame(() => {
				frameRef.current = null;
				updateProgress();
			});
		};

		const handleVisibilityChange = () => {
			if (document.visibilityState === "hidden") {
				flushProgress();
			}
		};

		void fetch(progressUrl, {
			credentials: "include",
			signal: abortController.signal,
		})
			.then(async (response) =>
				response.ok ? ((await response.json()) as { percentageRead?: number }) : null,
			)
			.then((result) => {
				const savedProgress = clampReadingProgress(result?.percentageRead ?? 0);
				if (savedProgress > 0) {
					maxProgressRef.current = savedProgress;
					lastSyncedRef.current = savedProgress;
				}
			})
			.catch(() => {})
			.finally(() => {
				scheduleProgressUpdate();
			});

		const resizeObserver =
			typeof ResizeObserver === "function"
				? new ResizeObserver(() => scheduleProgressUpdate())
				: null;

		resizeObserver?.observe(article);
		article.addEventListener("load", scheduleProgressUpdate, true);
		window.addEventListener("resize", scheduleProgressUpdate, { passive: true });
		updateProgress();
		window.addEventListener("scroll", scheduleProgressUpdate, { passive: true });
		window.addEventListener("pagehide", flushProgress);
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			abortController.abort();
			window.removeEventListener("scroll", scheduleProgressUpdate);
			window.removeEventListener("resize", scheduleProgressUpdate);
			window.removeEventListener("pagehide", flushProgress);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			article.removeEventListener("load", scheduleProgressUpdate, true);
			resizeObserver?.disconnect();
			flushProgress();
		};
	}, [debouncedSync, isAuthed, postId, syncProgress, user?.id]);

	return null;
}
