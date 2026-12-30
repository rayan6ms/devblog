"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { MARKDOWN_ARTICLE_CLASS } from "@/lib/markdown";
import PostImageGallery from "@/post/[slug]/PostImageGallery";

export default function PostBody({ html }: { html: string }) {
	const { messages } = useI18n();
	const articleRef = useRef<HTMLElement>(null);

	useEffect(() => {
		const article = articleRef.current;
		if (!article) return;

		// Localize server-rendered copy button labels
		const copyButtons = article.querySelectorAll<HTMLButtonElement>(
			"[data-code-copy='true']",
		);
		for (const button of copyButtons) {
			const label = button.querySelector<HTMLElement>("[data-code-copy-label]");
			if (label && button.dataset.copied !== "true") {
				label.textContent = messages.common.copyCode;
			}
			button.setAttribute("aria-label", messages.common.copyCode);
		}

		const timers = new Map<HTMLButtonElement, number>();

		const handleClick = async (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			const button = target?.closest<HTMLButtonElement>(
				"[data-code-copy='true']",
			);
			if (!button) return;

			const codeBlock = button.closest(".code-block");
			const codeText = codeBlock?.querySelector("pre code")?.textContent ?? "";
			if (!codeText || !navigator.clipboard?.writeText) return;

			try {
				await navigator.clipboard.writeText(codeText);
				const label = button.querySelector<HTMLElement>(
					"[data-code-copy-label]",
				);
				button.dataset.copied = "true";
				button.setAttribute("aria-label", messages.common.copied);
				if (label) {
					label.textContent = messages.common.copied;
				}

				const prevTimer = timers.get(button);
				if (prevTimer) window.clearTimeout(prevTimer);

				const nextTimer = window.setTimeout(() => {
					delete button.dataset.copied;
					button.setAttribute("aria-label", messages.common.copyCode);
					if (label) {
						label.textContent = messages.common.copyCode;
					}
					timers.delete(button);
				}, 1600);
				timers.set(button, nextTimer);
			} catch {}
		};

		article.addEventListener("click", handleClick);
		return () => {
			article.removeEventListener("click", handleClick);
			for (const timer of timers.values()) {
				window.clearTimeout(timer);
			}
			timers.clear();
		};
	}, [html, messages.common.copied, messages.common.copyCode]);

	return (
		<PostImageGallery>
			<article
				ref={articleRef}
				className={MARKDOWN_ARTICLE_CLASS}
				data-reading-progress-root="true"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: server-rendered markdown HTML with syntax highlighting
				dangerouslySetInnerHTML={{ __html: html }}
			/>
		</PostImageGallery>
	);
}
