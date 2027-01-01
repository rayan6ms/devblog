import { useDebouncedCallback } from "@tanstack/react-pacer";
import { useRouter } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useRef } from "react";
import { useClientAuth } from "@/lib/auth-client";
import {
	clampReadingProgress,
	shouldClearReadingProgress,
	shouldPersistReadingProgress,
} from "@/lib/reading-progress";

const AUTOSAVE_DELAY_MS = 4000;
const ARTICLE_SELECTOR = '[data-reading-progress-root="true"]';
const VIEWED_POSTS_STORAGE_PREFIX = "devblog:tracked-post-views:";

type ArticleMetrics = {
	articleTop: number;
	articleHeight: number;
	viewportHeight: number;
};

function getArticleElement() {
	return document.querySelector<HTMLElement>(ARTICLE_SELECTOR);
}

function measureArticleMetrics(article: HTMLElement): ArticleMetrics {
	const rect = article.getBoundingClientRect();
	const articleTop = window.scrollY + rect.top;
	const articleHeight = Math.max(article.scrollHeight, rect.height, 1);
	const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
	return { articleTop, articleHeight, viewportHeight };
}

function computeReadingProgress(metrics: ArticleMetrics, scrollY: number) {
	const { articleTop, articleHeight, viewportHeight } = metrics;

	if (articleHeight <= viewportHeight) {
		const articleBottom = articleTop + articleHeight;
		const viewportBottom = scrollY + viewportHeight;
		if (viewportBottom >= articleBottom) return 100;
		if (viewportBottom <= articleTop) return 0;
		return clampReadingProgress(((viewportBottom - articleTop) / Math.max(articleHeight, 1)) * 100);
	}

	const rawProgress = ((scrollY - articleTop) / Math.max(articleHeight - viewportHeight, 1)) * 100;

	return clampReadingProgress(rawProgress);
}

const ReadingProgressTracker = memo(function ReadingProgressTracker({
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
		let cancelled = false;

		const trackView = () => {
			if (cancelled) return;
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
		};

		if (typeof window.requestIdleCallback === "function") {
			const idleId = window.requestIdleCallback(trackView, { timeout: 1500 });
			return () => {
				cancelled = true;
				window.cancelIdleCallback(idleId);
			};
		}

		const timerId = window.setTimeout(trackView, 250);
		return () => {
			cancelled = true;
			window.clearTimeout(timerId);
		};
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
		let metrics: ArticleMetrics | null = null;
		let needsMeasure = true;

		const updateProgress = () => {
			if (needsMeasure || !metrics) {
				metrics = measureArticleMetrics(article);
				needsMeasure = false;
			}
			const nextProgress = computeReadingProgress(metrics, window.scrollY);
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
			if (maxProgressRef.current >= 100 && lastSyncedRef.current === 100) {
				return;
			}
			if (frameRef.current) return;
			frameRef.current = window.requestAnimationFrame(() => {
				frameRef.current = null;
				updateProgress();
			});
		};

		const handleLayoutChange = () => {
			needsMeasure = true;
			scheduleProgressUpdate();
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
				handleLayoutChange();
			});

		const resizeObserver =
			typeof ResizeObserver === "function" ? new ResizeObserver(() => handleLayoutChange()) : null;

		resizeObserver?.observe(article);
		if (document.documentElement) {
			resizeObserver?.observe(document.documentElement);
		}
		article.addEventListener("load", handleLayoutChange, true);
		window.addEventListener("resize", handleLayoutChange, { passive: true });
		updateProgress();
		window.addEventListener("scroll", scheduleProgressUpdate, { passive: true });
		window.addEventListener("pagehide", flushProgress);
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			abortController.abort();
			window.removeEventListener("scroll", scheduleProgressUpdate);
			window.removeEventListener("resize", handleLayoutChange);
			window.removeEventListener("pagehide", flushProgress);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			article.removeEventListener("load", handleLayoutChange, true);
			resizeObserver?.disconnect();
			flushProgress();
		};
	}, [debouncedSync, isAuthed, postId, syncProgress, user?.id]);

	return null;
});

export default ReadingProgressTracker;
