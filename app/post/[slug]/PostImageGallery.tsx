"use client";

import {
	type PointerEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	FaArrowUpRightFromSquare,
	FaChevronLeft,
	FaChevronRight,
	FaMagnifyingGlassMinus,
	FaMagnifyingGlassPlus,
	FaRotateLeft,
	FaXmark,
} from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

type GalleryImage = {
	id: string;
	src: string;
	alt: string;
};

type DragState = {
	pointerId: number;
	startX: number;
	startY: number;
	scrollLeft: number;
	scrollTop: number;
};

export default function PostImageGallery({
	children,
}: {
	children: ReactNode;
}) {
	const { messages } = useI18n();
	const titleId = useId();
	const containerRef = useRef<HTMLDivElement>(null);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const stageRef = useRef<HTMLDivElement>(null);
	const imageRef = useRef<HTMLImageElement>(null);
	const thumbRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
	const dragRef = useRef<DragState | null>(null);

	const [images, setImages] = useState<GalleryImage[]>([]);
	const [open, setOpen] = useState(false);
	const [activeIndex, setActiveIndex] = useState(0);
	const [zoom, setZoom] = useState(1);
	const [isDragging, setIsDragging] = useState(false);
	const [naturalSize, setNaturalSize] = useState<{
		width: number;
		height: number;
	} | null>(null);
	const [stageSize, setStageSize] = useState<{
		width: number;
		height: number;
	} | null>(null);

	const total = images.length;
	const hasImages = total > 0;
	const safeIndex = hasImages ? Math.min(activeIndex, total - 1) : 0;
	const currentImage = hasImages ? (images[safeIndex] ?? images[0]) : null;

	const resetViewState = useCallback(() => {
		setZoom(1);
		setNaturalSize(null);
		setIsDragging(false);
		dragRef.current = null;
		if (stageRef.current) {
			stageRef.current.scrollLeft = 0;
			stageRef.current.scrollTop = 0;
		}
	}, []);

	const closeViewer = useCallback(() => {
		const dialog = dialogRef.current;
		if (dialog?.open) {
			dialog.close();
		} else {
			setOpen(false);
			resetViewState();
		}
	}, [resetViewState]);

	const handleDialogClose = useCallback(() => {
		setOpen(false);
		resetViewState();
	}, [resetViewState]);

	const selectImage = useCallback(
		(nextIndex: number) => {
			if (!hasImages) return;
			const normalized = ((nextIndex % total) + total) % total;
			setActiveIndex(normalized);
			resetViewState();
		},
		[hasImages, resetViewState, total],
	);

	const goToNext = useCallback(() => {
		if (total <= 1) return;
		setActiveIndex((prev) => ((((prev % total) + total) % total) + 1) % total);
		resetViewState();
	}, [resetViewState, total]);

	const goToPrev = useCallback(() => {
		if (total <= 1) return;
		setActiveIndex(
			(prev) => ((((prev % total) + total) % total) - 1 + total) % total,
		);
		resetViewState();
	}, [resetViewState, total]);

	const updateZoom = useCallback(
		(
			getNextZoom: (prev: number) => number,
			focal?: { clientX: number; clientY: number },
		) => {
			const stage = stageRef.current;
			setZoom((prev) => {
				const next = clamp(
					Number(getNextZoom(prev).toFixed(2)),
					MIN_ZOOM,
					MAX_ZOOM,
				);
				if (next === prev || !stage) {
					return next;
				}

				if (next === MIN_ZOOM) {
					requestAnimationFrame(() => {
						stage.scrollLeft = 0;
						stage.scrollTop = 0;
					});
					return next;
				}

				const ratio = next / prev;
				const rect = stage.getBoundingClientRect();
				const focusX = focal
					? focal.clientX - rect.left
					: stage.clientWidth / 2;
				const focusY = focal
					? focal.clientY - rect.top
					: stage.clientHeight / 2;
				const contentX = stage.scrollLeft + focusX;
				const contentY = stage.scrollTop + focusY;

				requestAnimationFrame(() => {
					stage.scrollLeft = Math.max(0, contentX * ratio - focusX);
					stage.scrollTop = Math.max(0, contentY * ratio - focusY);
				});

				return next;
			});
		},
		[],
	);

	const zoomInAction = useCallback(() => {
		updateZoom((prev) => prev + 0.25);
	}, [updateZoom]);

	const zoomOutAction = useCallback(() => {
		updateZoom((prev) => prev - 0.25);
	}, [updateZoom]);

	const resetZoomAction = useCallback(() => {
		updateZoom(() => MIN_ZOOM);
	}, [updateZoom]);

	const openImageInNewTab = useCallback(() => {
		if (!currentImage?.src) return;
		window.open(currentImage.src, "_blank", "noopener,noreferrer");
	}, [currentImage]);

	// Delegate clicks from server-rendered gallery image buttons inside the article
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const handleClick = (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			const trigger = target?.closest<HTMLButtonElement>(
				"[data-post-gallery-trigger='true']",
			);
			if (!trigger) {
				return;
			}

			const triggers = Array.from(
				container.querySelectorAll<HTMLButtonElement>(
					"[data-post-gallery-trigger='true']",
				),
			);
			const collected: GalleryImage[] = [];
			const seenCount = new Map<string, number>();
			let clickedIndex = 0;

			for (const candidate of triggers) {
				const img = candidate.querySelector("img");
				const src = img?.currentSrc || img?.getAttribute("src") || "";
				if (!src) continue;
				const occurrence = (seenCount.get(src) ?? 0) + 1;
				seenCount.set(src, occurrence);
				if (candidate === trigger) {
					clickedIndex = collected.length;
				}
				collected.push({
					id: `${src}#${occurrence}`,
					src,
					alt: img?.alt || "",
				});
			}

			if (collected.length === 0) {
				return;
			}

			setImages(collected);
			setActiveIndex(clickedIndex);
			resetViewState();
			setOpen(true);
		};

		container.addEventListener("click", handleClick);
		return () => container.removeEventListener("click", handleClick);
	}, [resetViewState]);

	// Sync native modal dialog with open state
	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		if (open) {
			if (!dialog.open) {
				dialog.showModal();
			}
		} else if (dialog.open) {
			dialog.close();
		}
	}, [open]);

	// Progressive-enhancement fallback for browsers without native closedby="any" (e.g. Safari)
	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog || "closedBy" in HTMLDialogElement.prototype) {
			return;
		}

		const isOutside = (event: globalThis.PointerEvent) => {
			const rect = dialog.getBoundingClientRect();
			return (
				event.clientX < rect.left ||
				event.clientX > rect.right ||
				event.clientY < rect.top ||
				event.clientY > rect.bottom
			);
		};

		let pressedOutside = false;
		const onPointerDown = (event: globalThis.PointerEvent) => {
			pressedOutside = isOutside(event);
		};
		const onPointerUp = (event: globalThis.PointerEvent) => {
			if (pressedOutside && isOutside(event) && dialog.open) {
				dialog.close();
			}
			pressedOutside = false;
		};

		dialog.addEventListener("pointerdown", onPointerDown);
		dialog.addEventListener("pointerup", onPointerUp);
		return () => {
			dialog.removeEventListener("pointerdown", onPointerDown);
			dialog.removeEventListener("pointerup", onPointerUp);
		};
	}, []);

	// Keyboard navigation & zoom shortcuts while open (Esc is handled natively by <dialog>)
	useEffect(() => {
		if (!open || !hasImages) return;

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowRight") {
				event.preventDefault();
				goToNext();
			} else if (event.key === "ArrowLeft") {
				event.preventDefault();
				goToPrev();
			} else if (event.key === "+" || event.key === "=") {
				event.preventDefault();
				zoomInAction();
			} else if (event.key === "-" || event.key === "_") {
				event.preventDefault();
				zoomOutAction();
			} else if (event.key === "0") {
				event.preventDefault();
				resetZoomAction();
			}
		};

		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [
		goToNext,
		goToPrev,
		hasImages,
		open,
		resetZoomAction,
		zoomInAction,
		zoomOutAction,
	]);

	// Measure stage dimensions so 1x fit always matches the visible stage cleanly
	useEffect(() => {
		if (!open) return;
		const stage = stageRef.current;
		if (!stage) return;

		const measure = () => {
			setStageSize({
				width: stage.clientWidth,
				height: stage.clientHeight,
			});
		};

		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(stage);
		return () => observer.disconnect();
	}, [open]);

	// Capture dimensions for cached images whose load event may already have completed
	useEffect(() => {
		if (!open || !currentImage?.src) return;
		const img = imageRef.current;
		if (img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
			setNaturalSize({
				width: img.naturalWidth,
				height: img.naturalHeight,
			});
		}
	}, [currentImage?.src, open]);

	// Non-passive Ctrl+Wheel / trackpad pinch zoom and double-click zoom toggle inside stage
	useEffect(() => {
		if (!open || !hasImages) return;
		const stage = stageRef.current;
		if (!stage) return;

		const handleWheel = (event: WheelEvent) => {
			if (!event.ctrlKey) return;
			event.preventDefault();
			const delta = event.deltaY < 0 ? 0.15 : -0.15;
			updateZoom((prev) => prev + delta, {
				clientX: event.clientX,
				clientY: event.clientY,
			});
		};

		const handleDoubleClick = (event: MouseEvent) => {
			updateZoom((prev) => (prev > MIN_ZOOM ? MIN_ZOOM : 2), {
				clientX: event.clientX,
				clientY: event.clientY,
			});
		};

		stage.addEventListener("wheel", handleWheel, { passive: false });
		stage.addEventListener("dblclick", handleDoubleClick);
		return () => {
			stage.removeEventListener("wheel", handleWheel);
			stage.removeEventListener("dblclick", handleDoubleClick);
		};
	}, [hasImages, open, updateZoom]);

	// Keep the active thumbnail centered in the filmstrip
	useEffect(() => {
		if (!open || total <= 1) return;
		const activeThumb = thumbRefs.current.get(safeIndex);
		if (!activeThumb) return;

		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		activeThumb.scrollIntoView({
			behavior: reducedMotion ? "auto" : "smooth",
			inline: "center",
			block: "nearest",
		});
	}, [open, safeIndex, total]);

	const baseSize = useMemo(() => {
		if (
			!naturalSize ||
			!stageSize ||
			stageSize.width <= 0 ||
			stageSize.height <= 0
		) {
			return null;
		}

		const availableWidth = Math.max(160, stageSize.width - 24);
		const availableHeight = Math.max(160, stageSize.height - 24);
		const rawScale = Math.min(
			availableWidth / naturalSize.width,
			availableHeight / naturalSize.height,
		);
		const maxBaseScale = stageSize.width >= 768 ? 1.5 : 1;
		const scale = Math.min(rawScale, maxBaseScale);

		return {
			width: Math.round(naturalSize.width * scale),
			height: Math.round(naturalSize.height * scale),
		};
	}, [naturalSize, stageSize]);

	const displayWidth = baseSize ? Math.round(baseSize.width * zoom) : undefined;
	const displayHeight = baseSize
		? Math.round(baseSize.height * zoom)
		: undefined;
	const canZoomOut = zoom > MIN_ZOOM;
	const canZoomIn = zoom < MAX_ZOOM;
	const zoomPercent = Math.round(zoom * 100);

	const handleStagePointerDown = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			if (event.pointerType !== "mouse" || event.button !== 0 || zoom <= 1) {
				return;
			}
			const stage = stageRef.current;
			if (!stage) return;

			event.preventDefault();
			stage.setPointerCapture(event.pointerId);
			dragRef.current = {
				pointerId: event.pointerId,
				startX: event.clientX,
				startY: event.clientY,
				scrollLeft: stage.scrollLeft,
				scrollTop: stage.scrollTop,
			};
			setIsDragging(true);
		},
		[zoom],
	);

	const handleStagePointerMove = useCallback(
		(event: PointerEvent<HTMLDivElement>) => {
			const drag = dragRef.current;
			const stage = stageRef.current;
			if (!drag || !stage || drag.pointerId !== event.pointerId) {
				return;
			}

			stage.scrollLeft = drag.scrollLeft - (event.clientX - drag.startX);
			stage.scrollTop = drag.scrollTop - (event.clientY - drag.startY);
		},
		[],
	);

	const endDrag = useCallback((event: PointerEvent<HTMLDivElement>) => {
		const drag = dragRef.current;
		const stage = stageRef.current;
		if (!drag || drag.pointerId !== event.pointerId) {
			return;
		}
		if (stage?.hasPointerCapture(event.pointerId)) {
			stage.releasePointerCapture(event.pointerId);
		}
		dragRef.current = null;
		setIsDragging(false);
	}, []);

	const closedByAttr = { closedby: "any" } as Record<string, string>;

	return (
		<>
			<div ref={containerRef}>{children}</div>

			<dialog
				ref={dialogRef}
				{...closedByAttr}
				aria-labelledby={titleId}
				onClose={handleDialogClose}
				className="post-gallery-dialog rounded-[28px] border border-zinc-700/60 bg-lessDarkBg/95 text-gray shadow-2xl shadow-zinc-950/60 backdrop-blur-md"
			>
				{open && currentImage ? (
					<div className="flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-y-auto sm:max-h-[calc(100dvh-3rem)]">
						<div className="border-b border-zinc-700/60 px-4 py-3.5 sm:px-6 sm:py-4">
							<div className="flex flex-wrap items-center justify-between gap-3">
								<div className="min-w-0">
									<p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
										{messages.post.galleryLabel}
									</p>
									<h1
										id={titleId}
										className="mt-0.5 text-lg font-somerton uppercase tracking-wide text-wheat sm:text-xl"
									>
										{messages.post.galleryImageCounter(safeIndex + 1, total)}
									</h1>
								</div>

								<div className="flex flex-wrap items-center gap-2">
									<button
										type="button"
										onClick={zoomOutAction}
										disabled={!canZoomOut}
										title={messages.post.galleryZoomOut}
										className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/70 bg-darkBg/60 text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
									>
										<FaMagnifyingGlassMinus
											className="h-4 w-4"
											aria-hidden="true"
										/>
										<span className="sr-only">
											{messages.post.galleryZoomOut}
										</span>
									</button>

									<span
										aria-live="polite"
										className="min-w-[3.5rem] rounded-full border border-zinc-700/60 bg-darkBg/50 px-2.5 py-1.5 text-center text-xs font-semibold tabular-nums text-wheat"
									>
										{zoomPercent}%
									</span>

									<button
										type="button"
										onClick={zoomInAction}
										disabled={!canZoomIn}
										title={messages.post.galleryZoomIn}
										className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/70 bg-darkBg/60 text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
									>
										<FaMagnifyingGlassPlus
											className="h-4 w-4"
											aria-hidden="true"
										/>
										<span className="sr-only">
											{messages.post.galleryZoomIn}
										</span>
									</button>

									<button
										type="button"
										onClick={resetZoomAction}
										disabled={zoom === MIN_ZOOM}
										title={messages.post.galleryResetZoom}
										className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-zinc-700/70 bg-darkBg/60 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40 sm:h-10"
									>
										<FaRotateLeft className="h-3.5 w-3.5" aria-hidden="true" />
										<span className="hidden xs:inline">
											{messages.post.galleryResetZoom}
										</span>
									</button>

									<button
										type="button"
										onClick={openImageInNewTab}
										title={messages.post.galleryOpenNewTab}
										className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/70 bg-darkBg/60 text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat sm:h-10 sm:w-10"
									>
										<FaArrowUpRightFromSquare
											className="h-3.5 w-3.5"
											aria-hidden="true"
										/>
										<span className="sr-only">
											{messages.post.galleryOpenNewTab}
										</span>
									</button>

									<button
										type="button"
										onClick={closeViewer}
										// biome-ignore lint/a11y/noAutofocus: native modal dialog initial focus on primary dismiss control
										autoFocus
										title={messages.common.close}
										className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700/70 bg-darkBg/60 text-zinc-200 transition-colors hover:border-purpleContrast/70 hover:text-wheat sm:h-10 sm:w-10"
									>
										<FaXmark className="h-4 w-4" aria-hidden="true" />
										<span className="sr-only">{messages.common.close}</span>
									</button>
								</div>
							</div>
						</div>

						<div className="bg-greyBg/35 px-3 py-3 sm:px-6 sm:py-5">
							<div
								ref={stageRef}
								onPointerDown={handleStagePointerDown}
								onPointerMove={handleStagePointerMove}
								onPointerUp={endDrag}
								onPointerCancel={endDrag}
								className={`h-[52dvh] w-full overflow-auto rounded-2xl border border-zinc-700/50 bg-darkBg/80 sm:h-[60dvh] lg:h-[62dvh] ${
									zoom > 1
										? isDragging
											? "cursor-grabbing select-none"
											: "cursor-grab select-none"
										: "cursor-zoom-in"
								}`}
							>
								<div className="flex min-h-full min-w-full p-3">
									<img
										key={currentImage.id}
										ref={imageRef}
										src={currentImage.src}
										alt={currentImage.alt}
										draggable={false}
										onLoad={(event) => {
											const img = event.currentTarget;
											if (img.naturalWidth > 0 && img.naturalHeight > 0) {
												setNaturalSize({
													width: img.naturalWidth,
													height: img.naturalHeight,
												});
											}
										}}
										className={
											baseSize
												? "m-auto block max-w-none max-h-none rounded-xl object-contain"
												: "m-auto block max-h-full max-w-full rounded-xl object-contain"
										}
										style={
											baseSize
												? {
														width: `${displayWidth}px`,
														height: `${displayHeight}px`,
													}
												: undefined
										}
									/>
								</div>
							</div>

							{currentImage.alt ? (
								<p className="mx-auto mt-3 max-w-4xl break-words text-center text-sm leading-6 text-zinc-300">
									{currentImage.alt}
								</p>
							) : null}

							{total > 1 ? (
								<div className="mt-4 flex items-center justify-between gap-3 sm:justify-around">
									<button
										type="button"
										onClick={goToPrev}
										className="inline-flex items-center gap-2 rounded-full border border-zinc-600/70 bg-darkBg/65 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-purpleContrast/70 hover:text-wheat"
									>
										<FaChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
										<span>{messages.common.previous}</span>
									</button>

									<p className="text-xs font-medium text-zinc-400">
										{messages.post.galleryImageCounter(safeIndex + 1, total)}
									</p>

									<button
										type="button"
										onClick={goToNext}
										className="inline-flex items-center gap-2 rounded-full border border-zinc-600/70 bg-darkBg/65 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-purpleContrast/70 hover:text-wheat"
									>
										<span>{messages.common.next}</span>
										<FaChevronRight
											className="h-3.5 w-3.5"
											aria-hidden="true"
										/>
									</button>
								</div>
							) : null}
						</div>

						{total > 1 ? (
							<div className="border-t border-zinc-700/60 bg-lessDarkBg/90 px-4 py-3 sm:px-6">
								<div className="flex gap-2.5 overflow-x-auto pb-1">
									{images.map((image, index) => {
										const isActive = index === safeIndex;
										return (
											<button
												key={image.id}
												type="button"
												ref={(node) => {
													if (node) {
														thumbRefs.current.set(index, node);
													} else {
														thumbRefs.current.delete(index);
													}
												}}
												onClick={() => selectImage(index)}
												aria-current={isActive ? "true" : undefined}
												className={`relative h-16 w-24 flex-none overflow-hidden rounded-xl border bg-darkBg/70 transition ${
													isActive
														? "border-purpleContrast ring-2 ring-purpleContrast/45 opacity-100"
														: "border-zinc-700/60 opacity-65 hover:border-zinc-500 hover:opacity-100"
												}`}
											>
												<img
													src={image.src}
													alt=""
													loading="lazy"
													decoding="async"
													className="h-full w-full object-cover"
												/>
												<span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-darkBg/80 px-1.5 text-[10px] font-semibold text-wheat">
													{index + 1}
												</span>
												<span className="sr-only">
													{messages.post.galleryThumbnail(index + 1)}
												</span>
											</button>
										);
									})}
								</div>
							</div>
						) : null}
					</div>
				) : null}
			</dialog>
		</>
	);
}
