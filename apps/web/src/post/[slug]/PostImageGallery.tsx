import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { GalleryImage } from "./PostImageGalleryModal";

const loadGalleryModal = () => import("./PostImageGalleryModal");
const PostImageGalleryModal = lazy(loadGalleryModal);

let galleryModalPreloaded = false;
function preloadGalleryModal() {
	if (galleryModalPreloaded) {
		return;
	}
	galleryModalPreloaded = true;
	void loadGalleryModal();
}

type ViewerState = {
	images: GalleryImage[];
	index: number;
	open: boolean;
	session: number;
};

export default function PostImageGallery({ children }: { children: ReactNode }) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [viewerState, setViewerState] = useState<ViewerState | null>(null);

	const handleClose = useCallback(() => {
		setViewerState((prev) => (prev ? { ...prev, open: false } : prev));
	}, []);

	// Delegate clicks (and pointer/focus preloads) from server-rendered gallery image buttons
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const handleIntent = (event: Event) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest("[data-post-gallery-trigger='true']")) {
				preloadGalleryModal();
			}
		};

		const handleClick = (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			const trigger = target?.closest<HTMLButtonElement>("[data-post-gallery-trigger='true']");
			if (!trigger) {
				return;
			}

			const triggers = Array.from(
				container.querySelectorAll<HTMLButtonElement>("[data-post-gallery-trigger='true']"),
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

			preloadGalleryModal();
			setViewerState((prev) => ({
				images: collected,
				index: clickedIndex,
				open: true,
				session: (prev?.session ?? 0) + 1,
			}));
		};

		container.addEventListener("pointerover", handleIntent, { passive: true });
		container.addEventListener("focusin", handleIntent, { passive: true });
		container.addEventListener("click", handleClick);
		return () => {
			container.removeEventListener("pointerover", handleIntent);
			container.removeEventListener("focusin", handleIntent);
			container.removeEventListener("click", handleClick);
		};
	}, []);

	return (
		<>
			<div ref={containerRef}>{children}</div>
			{viewerState ? (
				<Suspense fallback={null}>
					<PostImageGalleryModal
						images={viewerState.images}
						initialIndex={viewerState.index}
						open={viewerState.open}
						session={viewerState.session}
						onClose={handleClose}
					/>
				</Suspense>
			) : null}
		</>
	);
}
