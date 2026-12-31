import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

let cachedDisplayTransitionSupport: boolean | undefined;

function canTransitionDisplay(): boolean {
	if (cachedDisplayTransitionSupport !== undefined) {
		return cachedDisplayTransitionSupport;
	}
	if (
		typeof window === "undefined" ||
		!window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
		!document.body
	) {
		return false;
	}
	const probe = document.createElement("div");
	probe.style.cssText =
		"transition: display 1s allow-discrete !important; display: block;";
	document.body.appendChild(probe);
	void getComputedStyle(probe).display;
	probe.style.display = "none";
	cachedDisplayTransitionSupport = getComputedStyle(probe).display === "block";
	probe.remove();
	return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit(): boolean {
	return Boolean(
		typeof window !== "undefined" &&
			window.CSS?.supports?.("overlay", "auto") &&
			canTransitionDisplay(),
	);
}

type ModalDialogProps = {
	isOpen: boolean;
	onClose: () => void;
	onRequestClose?: () => void;
	dismissOnBackdropClick?: boolean;
	ariaLabelledBy?: string;
	ariaLabel?: string;
	className?: string;
	children: ReactNode;
};

export default function ModalDialog({
	isOpen,
	onClose,
	onRequestClose,
	dismissOnBackdropClick = true,
	ariaLabelledBy,
	ariaLabel,
	className = "",
	children,
}: ModalDialogProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const isOpenRef = useRef(isOpen);
	isOpenRef.current = isOpen;
	const [rendered, setRendered] = useState(isOpen);

	const handleDismissAttempt = useCallback(() => {
		if (onRequestClose) {
			onRequestClose();
		} else {
			onClose();
		}
	}, [onClose, onRequestClose]);

	const closeWithTransition = useCallback(async () => {
		const dialog = dialogRef.current;
		if (!dialog || !dialog.open) {
			setRendered(false);
			return;
		}

		if (!supportsTopLayerExit()) {
			dialog.setAttribute("data-closing", "");
			const animations = dialog.getAnimations({ subtree: true });
			if (animations.length > 0) {
				await Promise.race([
					Promise.allSettled(animations.map((a) => a.finished)),
					new Promise((resolve) => setTimeout(resolve, 350)),
				]);
			}
			if (!dialog.hasAttribute("data-closing")) {
				return;
			}
			dialog.removeAttribute("data-closing");
		}

		if (dialog.open) {
			dialog.close();
		}
	}, []);

	useEffect(() => {
		if (isOpen) {
			setRendered(true);
		}
	}, [isOpen]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		if (isOpen) {
			dialog.removeAttribute("data-closing");
			if (!dialog.open) {
				dialog.showModal();
			}
			return;
		}

		if (dialog.open) {
			void closeWithTransition();
		} else {
			setRendered(false);
		}
	}, [closeWithTransition, isOpen]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		const handleCancel = (event: Event) => {
			if (event.cancelable) {
				event.preventDefault();
				handleDismissAttempt();
			} else {
				onClose();
			}
		};

		const handleNativeClose = () => {
			if (dialog.open) {
				return;
			}
			dialog.removeAttribute("data-closing");
			setRendered(false);
			// Only notify parent when closed externally while controlled prop still thinks it's open.
			if (isOpenRef.current) {
				onClose();
			}
		};

		const isOutside = (event: PointerEvent) => {
			if (event.target !== dialog) {
				return false;
			}
			const rect = dialog.getBoundingClientRect();
			return (
				event.clientX < rect.left ||
				event.clientX > rect.right ||
				event.clientY < rect.top ||
				event.clientY > rect.bottom
			);
		};

		let pressedOutside = false;
		const onPointerDown = (event: PointerEvent) => {
			if (!dismissOnBackdropClick) return;
			pressedOutside = isOutside(event);
		};
		const onPointerUp = (event: PointerEvent) => {
			if (
				dismissOnBackdropClick &&
				pressedOutside &&
				isOutside(event) &&
				dialog.open
			) {
				handleDismissAttempt();
			}
			pressedOutside = false;
		};

		dialog.addEventListener("cancel", handleCancel);
		dialog.addEventListener("close", handleNativeClose);
		dialog.addEventListener("pointerdown", onPointerDown);
		dialog.addEventListener("pointerup", onPointerUp);
		return () => {
			dialog.removeEventListener("cancel", handleCancel);
			dialog.removeEventListener("close", handleNativeClose);
			dialog.removeEventListener("pointerdown", onPointerDown);
			dialog.removeEventListener("pointerup", onPointerUp);
		};
	}, [dismissOnBackdropClick, handleDismissAttempt, onClose]);

	return (
		<dialog
			ref={dialogRef}
			aria-labelledby={ariaLabelledBy}
			aria-label={ariaLabel}
			className={`site-modal-dialog ${className}`.trim()}
		>
			{isOpen || rendered ? children : null}
		</dialog>
	);
}
