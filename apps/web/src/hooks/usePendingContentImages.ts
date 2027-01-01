import { useCallback, useEffect, useRef, useState } from "react";
import {
	createPendingImageUrl,
	deleteUploadedImageUrls,
	type ImageUploadResponse,
	PENDING_IMAGE_PREFIX,
	uploadImageFile,
	validateImageFile,
} from "@/lib/image-upload";

export type PendingContentImage = {
	file: File;
	name: string;
	placeholderUrl: string;
	previewUrl: string;
	uploadedUrl?: string;
};

type UsePendingContentImagesOptions = {
	content?: string;
	translateError: (message: string) => string;
	fallbackUploadError: string;
};

export function usePendingContentImages({
	content,
	translateError,
	fallbackUploadError,
}: UsePendingContentImagesOptions) {
	const [pendingContentImages, setPendingContentImages] = useState<
		Record<string, PendingContentImage>
	>({});
	const pendingRef = useRef<Record<string, PendingContentImage>>({});
	const pendingCountRef = useRef(0);
	const previousPendingRef = useRef<Record<string, PendingContentImage>>({});
	const unsavedUrlsRef = useRef<Set<string>>(new Set());

	const updatePending = useCallback(
		(
			updater: (
				current: Record<string, PendingContentImage>,
			) => Record<string, PendingContentImage>,
		) => {
			const next = updater(pendingRef.current);
			if (next === pendingRef.current) {
				return;
			}
			pendingRef.current = next;
			pendingCountRef.current = Object.keys(next).length;
			setPendingContentImages(next);
		},
		[],
	);

	// Revoke object URLs removed from pending map
	useEffect(() => {
		const previous = previousPendingRef.current;
		for (const [placeholderUrl, upload] of Object.entries(previous)) {
			if (!pendingContentImages[placeholderUrl]) {
				URL.revokeObjectURL(upload.previewUrl);
			}
		}
		previousPendingRef.current = pendingContentImages;
	}, [pendingContentImages]);

	// Cleanup object URLs and delete orphaned server uploads on unmount
	useEffect(
		() => () => {
			for (const upload of Object.values(previousPendingRef.current)) {
				URL.revokeObjectURL(upload.previewUrl);
			}
			if (unsavedUrlsRef.current.size > 0) {
				void deleteUploadedImageUrls([...unsavedUrlsRef.current]);
			}
		},
		[],
	);

	// Drop pending entries and delete uploaded images that were deleted from markdown text
	const pruneRemovedImages = useCallback(
		(nextContent: string) => {
			if (pendingCountRef.current === 0 && unsavedUrlsRef.current.size === 0) {
				return;
			}

			if (pendingCountRef.current > 0) {
				updatePending((current) => {
					let changed = false;
					const next = { ...current };
					for (const placeholderUrl of Object.keys(current)) {
						if (!nextContent.includes(placeholderUrl)) {
							delete next[placeholderUrl];
							changed = true;
						}
					}
					return changed ? next : current;
				});
			}

			if (unsavedUrlsRef.current.size > 0) {
				const unusedUploadedUrls = Array.from(unsavedUrlsRef.current).filter(
					(url) =>
						!nextContent.includes(url) &&
						!Object.values(pendingRef.current).some((upload) => upload.uploadedUrl === url),
				);
				if (unusedUploadedUrls.length > 0) {
					for (const url of unusedUploadedUrls) {
						unsavedUrlsRef.current.delete(url);
					}
					void deleteUploadedImageUrls(unusedUploadedUrls);
				}
			}
		},
		[updatePending],
	);

	useEffect(() => {
		if (content === undefined) {
			return;
		}
		pruneRemovedImages(content);
	}, [content, pruneRemovedImages]);

	const uploadImage = useCallback(
		async (file: File): Promise<ImageUploadResponse> => {
			try {
				return await uploadImageFile(file);
			} catch (error) {
				const message =
					error instanceof Error ? translateError(error.message) : fallbackUploadError;
				throw new Error(message);
			}
		},
		[fallbackUploadError, translateError],
	);

	const queueInlineImages = useCallback(
		(files: File[]) => {
			for (const file of files) {
				const validationError = validateImageFile(file);
				if (validationError) {
					throw new Error(translateError(validationError));
				}
			}

			const queuedUploads = files.map((file) => {
				const placeholderUrl = createPendingImageUrl(crypto.randomUUID());
				return {
					file,
					name: file.name,
					placeholderUrl,
					previewUrl: URL.createObjectURL(file),
				};
			});

			updatePending((current) => {
				const next = { ...current };
				for (const upload of queuedUploads) {
					next[upload.placeholderUrl] = upload;
				}
				return next;
			});

			return queuedUploads.map((upload) => ({
				name: upload.name,
				url: upload.placeholderUrl,
			}));
		},
		[translateError, updatePending],
	);

	const resolveEditorImageSrc = useCallback(
		(src: string) => pendingRef.current[src]?.previewUrl || src,
		[],
	);

	const resolvePendingContentUploads = useCallback(
		async (currentContent: string): Promise<string> => {
			let nextContent = currentContent;
			const activeUploads = Object.values(pendingRef.current).filter((upload) =>
				nextContent.includes(upload.placeholderUrl),
			);

			const resolvedUploads: Array<{ placeholderUrl: string; url: string }> = [];
			for (const upload of activeUploads) {
				if (upload.uploadedUrl) {
					resolvedUploads.push({
						placeholderUrl: upload.placeholderUrl,
						url: upload.uploadedUrl,
					});
					continue;
				}

				const resolved = await uploadImage(upload.file);
				unsavedUrlsRef.current.add(resolved.url);
				updatePending((current) => ({
					...current,
					[upload.placeholderUrl]: {
						...upload,
						uploadedUrl: resolved.url,
					},
				}));
				resolvedUploads.push({
					placeholderUrl: upload.placeholderUrl,
					url: resolved.url,
				});
			}

			for (const upload of resolvedUploads) {
				nextContent = nextContent.split(upload.placeholderUrl).join(upload.url);
			}

			if (nextContent.includes(PENDING_IMAGE_PREFIX)) {
				throw new Error(fallbackUploadError);
			}

			if (resolvedUploads.length > 0) {
				updatePending((current) => {
					const next = { ...current };
					for (const upload of resolvedUploads) {
						delete next[upload.placeholderUrl];
					}
					return next;
				});
			}

			return nextContent;
		},
		[fallbackUploadError, updatePending, uploadImage],
	);

	const markUploadsSaved = useCallback(() => {
		unsavedUrlsRef.current.clear();
	}, []);

	const resetPendingUploads = useCallback(() => {
		if (unsavedUrlsRef.current.size > 0) {
			void deleteUploadedImageUrls([...unsavedUrlsRef.current]);
			unsavedUrlsRef.current.clear();
		}
		pendingRef.current = {};
		pendingCountRef.current = 0;
		setPendingContentImages({});
	}, []);

	return {
		uploadImage,
		queueInlineImages,
		resolveEditorImageSrc,
		resolvePendingContentUploads,
		pruneRemovedImages,
		markUploadsSaved,
		resetPendingUploads,
	};
}
