/* eslint-disable @next/next/no-img-element */
import {
	Children,
	isValidElement,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { FaCheck, FaCopy, FaMagnifyingGlassPlus } from "react-icons/fa6";
import type { Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import type { PluggableList } from "unified";
import { PENDING_IMAGE_PREFIX } from "@/lib/image-upload";

export const MARKDOWN_ARTICLE_CLASS =
	"markdown-article min-w-0 w-full max-w-full break-words text-zinc-300 [&_a]:break-words [&_a]:text-wheat [&_a]:underline [&_a]:underline-offset-4 [&_blockquote]:my-6 [&_blockquote]:border-l-2 [&_blockquote]:border-purpleContrast/50 [&_blockquote]:bg-darkBg/35 [&_blockquote]:px-5 [&_blockquote]:py-3 [&_blockquote]:text-zinc-300 [&_h1]:mt-10 [&_h1]:text-3xl [&_h1]:font-somerton [&_h1]:uppercase [&_h1]:text-wheat [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-wheat [&_h3]:mt-8 [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:text-zinc-100 [&_hr]:my-10 [&_hr]:border-zinc-700/60 [&_li]:my-2 [&_ol]:my-6 [&_ol]:pl-6 [&_p]:my-5 [&_p]:text-base [&_p]:leading-8 [&_strong]:text-zinc-100 [&_table]:min-w-full [&_table]:border-collapse [&_tbody_tr]:border-b [&_tbody_tr]:border-zinc-800 [&_td]:border [&_td]:border-zinc-700/50 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:border [&_th]:border-zinc-700/50 [&_th]:bg-darkBg/65 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:align-top [&_ul]:my-6 [&_ul]:list-disc [&_ul]:pl-6";

type MarkdownComponentOptions = {
	resolveImageSrc?: (src: string) => string;
	interactiveImages?: boolean;
	openImageLabel?: string;
};

type MarkdownNode = {
	type?: string;
	tagName?: string;
	value?: string;
	properties?: Record<string, unknown>;
	children?: MarkdownNode[];
};

function markLinkedImages() {
	return (tree: MarkdownNode) => {
		const walk = (node: MarkdownNode, insideLink: boolean) => {
			const nextInsideLink =
				insideLink || (node.type === "element" && node.tagName === "a");
			if (node.type === "element" && node.tagName === "img" && insideLink) {
				node.properties = {
					...node.properties,
					dataGalleryLinked: "true",
				};
			}
			for (const child of node.children || []) {
				walk(child, nextInsideLink);
			}
		};
		walk(tree, false);
	};
}

export const markdownRemarkPlugins: PluggableList = [remarkGfm];

export const markdownRehypePlugins: PluggableList = [
	[rehypeHighlight, { detect: true }],
	markLinkedImages,
];

function getCodeLanguage(children: ReactNode) {
	for (const child of Children.toArray(children)) {
		if (!isValidElement<{ className?: string }>(child)) {
			continue;
		}

		const className = child.props.className;
		if (typeof className !== "string") {
			continue;
		}

		const match = className.match(/(?:lang|language)-([a-z0-9-]+)/i);
		if (match) {
			return match[1].toLowerCase();
		}
	}

	return null;
}

function isWhitespaceTextNode(node: MarkdownNode) {
	return node.type === "text" && !(node.value || "").trim();
}

function isImageContentNode(node: MarkdownNode): boolean {
	if (node.type !== "element") {
		return false;
	}

	if (node.tagName === "img") {
		return true;
	}

	if (node.tagName === "a" || node.tagName === "picture") {
		const children = node.children || [];
		return children.length > 0 && children.every(isImageContentNode);
	}

	return false;
}

function isImageOnlyParagraphNode(node?: MarkdownNode) {
	if (node?.type !== "element" || node.tagName !== "p") {
		return false;
	}

	const meaningfulChildren = (node.children || []).filter(
		(child) => !isWhitespaceTextNode(child),
	);

	if (meaningfulChildren.length === 0) {
		return false;
	}

	return meaningfulChildren.every(isImageContentNode);
}

function extractTextContent(node: ReactNode): string {
	if (typeof node === "string" || typeof node === "number") {
		return String(node);
	}
	if (Array.isArray(node)) {
		return node.map(extractTextContent).join("");
	}
	if (isValidElement<{ children?: ReactNode }>(node)) {
		return extractTextContent(node.props.children);
	}
	return "";
}

function CodeBlockCopyButton({ codeText }: { codeText: string }) {
	const [copied, setCopied] = useState(false);
	const timerRef = useRef<number | null>(null);

	useEffect(() => {
		return () => {
			if (timerRef.current) {
				window.clearTimeout(timerRef.current);
			}
		};
	}, []);

	async function handleCopy() {
		if (!codeText || !navigator.clipboard?.writeText) return;
		try {
			await navigator.clipboard.writeText(codeText);
			setCopied(true);
			if (timerRef.current) {
				window.clearTimeout(timerRef.current);
			}
			timerRef.current = window.setTimeout(() => setCopied(false), 1600);
		} catch {}
	}

	return (
		<button
			type="button"
			onClick={() => void handleCopy()}
			data-copied={copied ? "true" : undefined}
			className="code-block__copy"
			aria-label={copied ? "Copied" : "Copy code"}
		>
			{copied ? <FaCheck aria-hidden="true" /> : <FaCopy aria-hidden="true" />}
			<span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
		</button>
	);
}

export function createMarkdownComponents({
	resolveImageSrc,
	interactiveImages = false,
	openImageLabel = "Open image in gallery",
}: MarkdownComponentOptions = {}): Components {
	return {
		a({ node: _node, ...props }) {
			return <a {...props} target="_blank" rel="noreferrer" />;
		},
		p({ node, children, ...props }) {
			if (isImageOnlyParagraphNode(node as MarkdownNode | undefined)) {
				return <>{children}</>;
			}

			return <p {...props}>{children}</p>;
		},
		pre({ node: _node, children, ...props }) {
			const language = getCodeLanguage(children);
			const codeText = extractTextContent(children);
			return (
				<div className="code-block" data-language={language || undefined}>
					<div className="code-block__header">
						<span className="code-block__language">{language || "code"}</span>
						<CodeBlockCopyButton codeText={codeText} />
					</div>
					<pre {...props} spellCheck="false">
						{children}
					</pre>
				</div>
			);
		},
		table({ node: _node, children, ...props }) {
			return (
				<div className="markdown-table-wrap my-6 w-full max-w-full overflow-x-auto">
					<table {...props}>{children}</table>
				</div>
			);
		},
		img({ node, alt, src }) {
			if (typeof src !== "string" || !src) {
				return null;
			}

			const resolvedSrc = resolveImageSrc?.(src) || src;
			if (resolvedSrc.startsWith(PENDING_IMAGE_PREFIX)) {
				return (
					<figure className="my-8 flex min-w-0 max-w-full flex-col items-center gap-3">
						<div className="w-full max-w-3xl rounded-[24px] border border-red-500/30 bg-red-500/10 px-5 py-6 text-center shadow-lg shadow-zinc-950/15">
							<p className="text-sm font-semibold text-red-100">
								Image upload missing
							</p>
							{alt ? (
								<p className="mt-2 break-words text-sm text-red-200/80">
									{alt}
								</p>
							) : null}
							<code className="mt-3 block break-all rounded-2xl border border-red-500/20 bg-darkBg/60 px-3 py-2 text-xs text-red-100/80">
								{resolvedSrc}
							</code>
						</div>
					</figure>
				);
			}

			const nodeProperties = (node as MarkdownNode | undefined)?.properties;
			const isInsideLink =
				nodeProperties?.dataGalleryLinked === "true" ||
				nodeProperties?.["data-gallery-linked"] === "true";

			if (interactiveImages && !isInsideLink) {
				return (
					<figure className="my-8 flex min-w-0 max-w-full flex-col items-center gap-3">
						<button
							type="button"
							data-post-gallery-trigger="true"
							aria-label={alt ? `${openImageLabel}: ${alt}` : openImageLabel}
							className="group relative inline-flex max-w-full cursor-zoom-in overflow-hidden rounded-[24px] border border-zinc-700/50 bg-darkBg/45 shadow-lg shadow-zinc-950/15 transition-colors hover:border-purpleContrast/60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purpleContrast"
						>
							<img
								src={resolvedSrc}
								alt={alt || ""}
								loading="lazy"
								decoding="async"
								className="max-h-[32rem] w-auto max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.015]"
							/>
							<span
								aria-hidden="true"
								className="pointer-events-none absolute bottom-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-500/40 bg-darkBg/80 text-wheat opacity-0 shadow-md backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
							>
								<FaMagnifyingGlassPlus className="h-4 w-4" />
							</span>
						</button>
						{alt ? (
							<figcaption className="max-w-full break-words text-center text-sm text-zinc-500">
								{alt}
							</figcaption>
						) : null}
					</figure>
				);
			}

			return (
				<figure className="my-8 flex min-w-0 max-w-full flex-col items-center gap-3">
					<img
						src={resolvedSrc}
						alt={alt || ""}
						loading="lazy"
						decoding="async"
						className="max-h-[32rem] w-auto max-w-full rounded-[24px] border border-zinc-700/50 bg-darkBg/45 object-contain shadow-lg shadow-zinc-950/15"
					/>
					{alt ? (
						<figcaption className="max-w-full break-words text-center text-sm text-zinc-500">
							{alt}
						</figcaption>
					) : null}
				</figure>
			);
		},
	};
}

export const markdownComponents = createMarkdownComponents();
