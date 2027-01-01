import { createHash } from "node:crypto";
import type { Element, ElementContent, Root, RootContent } from "hast";
import rehypeHighlight from "rehype-highlight";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { isExternalHref } from "@/lib/i18n-shared";
import { PENDING_IMAGE_PREFIX } from "@/lib/image-upload";

const COPY_ICON_SVG: Element = {
	type: "element",
	tagName: "svg",
	properties: {
		viewBox: "0 0 448 512",
		fill: "currentColor",
		"aria-hidden": "true",
	},
	children: [
		{
			type: "element",
			tagName: "path",
			properties: {
				d: "M384 336H192c-8.8 0-16-7.2-16-16V64c0-8.8 7.2-16 16-16l140.1 0L400 115.9V320c0 8.8-7.2 16-16 16zM192 384H384c35.3 0 64-28.7 64-64V115.9c0-12.7-5.1-24.9-14.1-33.9L366.1 14.1c-9-9-21.2-14.1-33.9-14.1H192c-35.3 0-64 28.7-64 64V320c0 35.3 28.7 64 64 64zM64 128c-35.3 0-64 28.7-64 64V448c0 35.3 28.7 64 64 64H256c35.3 0 64-28.7 64-64V416H272v32c0 8.8-7.2 16-16 16H64c-8.8 0-16-7.2-16-16V192c0-8.8 7.2-16 16-16H96V128H64z",
			},
			children: [],
		},
	],
};

const ZOOM_ICON_SVG: Element = {
	type: "element",
	tagName: "svg",
	properties: {
		viewBox: "0 0 512 512",
		fill: "currentColor",
		className: ["h-4", "w-4"],
		"aria-hidden": "true",
	},
	children: [
		{
			type: "element",
			tagName: "path",
			properties: {
				d: "M416 208c0 45.9-14.9 88.3-40 122.7L502.6 457.4c12.5 12.5 12.5 32.8 0 45.3s-32.8 12.5-45.3 0L330.7 376c-34.4 25.2-76.8 40-122.7 40C93.1 416 0 322.9 0 208S93.1 0 208 0S416 93.1 416 208zM184 296c0 13.3 10.7 24 24 24s24-10.7 24-24V232h64c13.3 0 24-10.7 24-24s-10.7-24-24-24H232V120c0-13.3-10.7-24-24-24s-24 10.7-24 24v64H120c-13.3 0-24 10.7-24 24s10.7 24 24 24h64v64z",
			},
			children: [],
		},
	],
};

function extractCodeLanguage(preNode: Element): string | null {
	for (const child of preNode.children) {
		if (child.type !== "element" || child.tagName !== "code") continue;
		const classes = child.properties?.className;
		const list = Array.isArray(classes)
			? classes.map(String)
			: typeof classes === "string"
				? classes.split(/\s+/)
				: [];
		for (const cls of list) {
			const match = cls.match(/(?:lang|language)-([a-z0-9-]+)/i);
			if (match?.[1]) {
				return match[1].toLowerCase();
			}
		}
	}
	return null;
}

function isWhitespaceText(node: ElementContent) {
	return node.type === "text" && !node.value.trim();
}

function isImageContentNode(node: ElementContent): boolean {
	if (node.type !== "element") return false;
	if (node.tagName === "img") return true;
	if (node.tagName === "a" || node.tagName === "picture") {
		return node.children.length > 0 && node.children.every(isImageContentNode);
	}
	return false;
}

function isSafeHref(url: string) {
	const trimmed = url.trim();
	return !/^(?:javascript|vbscript|data):/i.test(trimmed);
}

function buildImageFigure(imgNode: Element, insideLink: boolean, openImageLabel: string): Element {
	const src = typeof imgNode.properties?.src === "string" ? imgNode.properties.src : "";
	const alt = typeof imgNode.properties?.alt === "string" ? imgNode.properties.alt : "";

	if (src.startsWith(PENDING_IMAGE_PREFIX)) {
		return {
			type: "element",
			tagName: "figure",
			properties: {
				className: ["my-8", "flex", "min-w-0", "max-w-full", "flex-col", "items-center", "gap-3"],
			},
			children: [
				{
					type: "element",
					tagName: "div",
					properties: {
						className: [
							"w-full",
							"max-w-3xl",
							"rounded-[24px]",
							"border",
							"border-red-500/30",
							"bg-red-500/10",
							"px-5",
							"py-6",
							"text-center",
							"shadow-lg",
							"shadow-zinc-950/15",
						],
					},
					children: [
						{
							type: "element",
							tagName: "p",
							properties: { className: ["text-sm", "font-semibold", "text-red-100"] },
							children: [{ type: "text", value: "Image upload missing" }],
						},
						...(alt
							? [
									{
										type: "element" as const,
										tagName: "p",
										properties: {
											className: ["mt-2", "break-words", "text-sm", "text-red-200/80"],
										},
										children: [{ type: "text" as const, value: alt }],
									},
								]
							: []),
						{
							type: "element",
							tagName: "code",
							properties: {
								className: [
									"mt-3",
									"block",
									"break-all",
									"rounded-2xl",
									"border",
									"border-red-500/20",
									"bg-darkBg/60",
									"px-3",
									"py-2",
									"text-xs",
									"text-red-100/80",
								],
							},
							children: [{ type: "text", value: src }],
						},
					],
				},
			],
		};
	}

	const captionNodes: ElementContent[] = alt
		? [
				{
					type: "element",
					tagName: "figcaption",
					properties: {
						className: ["max-w-full", "break-words", "text-center", "text-sm", "text-zinc-500"],
					},
					children: [{ type: "text", value: alt }],
				},
			]
		: [];

	if (!insideLink) {
		return {
			type: "element",
			tagName: "figure",
			properties: {
				className: ["my-8", "flex", "min-w-0", "max-w-full", "flex-col", "items-center", "gap-3"],
			},
			children: [
				{
					type: "element",
					tagName: "button",
					properties: {
						type: "button",
						"data-post-gallery-trigger": "true",
						"aria-label": alt ? `${openImageLabel}: ${alt}` : openImageLabel,
						className: [
							"group",
							"relative",
							"inline-flex",
							"max-w-full",
							"cursor-zoom-in",
							"overflow-hidden",
							"rounded-[24px]",
							"border",
							"border-zinc-700/50",
							"bg-darkBg/45",
							"shadow-lg",
							"shadow-zinc-950/15",
							"transition-colors",
							"hover:border-purpleContrast/60",
							"focus-visible:outline-2",
							"focus-visible:outline-offset-4",
							"focus-visible:outline-purpleContrast",
						],
					},
					children: [
						{
							type: "element",
							tagName: "img",
							properties: {
								src,
								alt,
								loading: "lazy",
								decoding: "async",
								className: [
									"max-h-[32rem]",
									"w-auto",
									"max-w-full",
									"object-contain",
									"transition-transform",
									"duration-300",
									"group-hover:scale-[1.015]",
								],
							},
							children: [],
						},
						{
							type: "element",
							tagName: "span",
							properties: {
								"aria-hidden": "true",
								className: [
									"pointer-events-none",
									"absolute",
									"bottom-3",
									"right-3",
									"inline-flex",
									"h-9",
									"w-9",
									"items-center",
									"justify-center",
									"rounded-full",
									"border",
									"border-zinc-500/40",
									"bg-darkBg/80",
									"text-wheat",
									"opacity-0",
									"shadow-md",
									"backdrop-blur-sm",
									"transition-opacity",
									"duration-200",
									"group-hover:opacity-100",
									"group-focus-visible:opacity-100",
								],
							},
							children: [ZOOM_ICON_SVG],
						},
					],
				},
				...captionNodes,
			],
		};
	}

	return {
		type: "element",
		tagName: "figure",
		properties: {
			className: ["my-8", "flex", "min-w-0", "max-w-full", "flex-col", "items-center", "gap-3"],
		},
		children: [
			{
				type: "element",
				tagName: "img",
				properties: {
					src,
					alt,
					loading: "lazy",
					decoding: "async",
					className: [
						"max-h-[32rem]",
						"w-auto",
						"max-w-full",
						"rounded-[24px]",
						"border",
						"border-zinc-700/50",
						"bg-darkBg/45",
						"object-contain",
						"shadow-lg",
						"shadow-zinc-950/15",
					],
				},
				children: [],
			},
			...captionNodes,
		],
	};
}

function rehypeDevblogArticle(openImageLabel: string, copyCodeLabel: string) {
	return (tree: Root) => {
		// 1. Mark images inside <a>
		const markLinks = (node: Root | RootContent, insideLink: boolean) => {
			if (node.type !== "root" && node.type !== "element") return;
			const nextInside = insideLink || (node.type === "element" && node.tagName === "a");
			if (node.type === "element" && node.tagName === "img" && insideLink) {
				node.properties = { ...node.properties, "data-gallery-linked": "true" };
			}
			for (const child of node.children) {
				markLinks(child, nextInside);
			}
		};
		markLinks(tree, false);

		// 2. Transform links, tables, code blocks, image-only paragraphs, and images
		visit(tree, "element", (node: Element, index, parent) => {
			if (node.tagName === "a") {
				const href = typeof node.properties?.href === "string" ? node.properties.href : "";
				if (!isSafeHref(href)) {
					node.properties = { ...node.properties, href: "#" };
				} else if (isExternalHref(href)) {
					node.properties = {
						...node.properties,
						target: "_blank",
						rel: "noreferrer",
					};
				}
				return;
			}

			if (!parent || typeof index !== "number") return;

			if (node.tagName === "p") {
				const meaningful = node.children.filter((child) => !isWhitespaceText(child));
				if (meaningful.length > 0 && meaningful.every(isImageContentNode)) {
					parent.children.splice(index, 1, ...meaningful);
					return index;
				}
				return;
			}

			if (node.tagName === "pre") {
				if (
					parent.type === "element" &&
					Array.isArray(parent.properties?.className) &&
					parent.properties.className.includes("code-block")
				) {
					return;
				}
				const language = extractCodeLanguage(node);
				node.properties = { ...node.properties, spellCheck: "false" };
				const wrapper: Element = {
					type: "element",
					tagName: "div",
					properties: {
						className: ["code-block"],
						...(language ? { "data-language": language } : {}),
					},
					children: [
						{
							type: "element",
							tagName: "div",
							properties: { className: ["code-block__header"] },
							children: [
								{
									type: "element",
									tagName: "span",
									properties: { className: ["code-block__language"] },
									children: [{ type: "text", value: language || "code" }],
								},
								{
									type: "element",
									tagName: "button",
									properties: {
										type: "button",
										className: ["code-block__copy"],
										"data-code-copy": "true",
										"aria-label": copyCodeLabel,
									},
									children: [
										COPY_ICON_SVG,
										{
											type: "element",
											tagName: "span",
											properties: { "data-code-copy-label": "true" },
											children: [{ type: "text", value: copyCodeLabel }],
										},
									],
								},
							],
						},
						node,
					],
				};
				parent.children[index] = wrapper;
				return index + 1;
			}

			if (node.tagName === "table") {
				if (
					parent.type === "element" &&
					Array.isArray(parent.properties?.className) &&
					parent.properties.className.includes("markdown-table-wrap")
				) {
					return;
				}
				const wrapper: Element = {
					type: "element",
					tagName: "div",
					properties: {
						className: ["markdown-table-wrap", "my-6", "w-full", "max-w-full", "overflow-x-auto"],
					},
					children: [node],
				};
				parent.children[index] = wrapper;
				return index + 1;
			}

			if (node.tagName === "img") {
				if (
					parent.type === "element" &&
					(parent.tagName === "button" ||
						parent.tagName === "figure" ||
						(Array.isArray(parent.properties?.className) &&
							parent.properties.className.includes("code-block__header")))
				) {
					return;
				}
				const insideLink = node.properties?.["data-gallery-linked"] === "true";
				parent.children[index] = buildImageFigure(node, insideLink, openImageLabel);
				return index + 1;
			}
		});
	};
}

const MAX_PROCESSOR_CACHE = 24;
const MAX_RENDERED_HTML_CACHE = 128;

const processorCache = new Map<string, ReturnType<typeof createArticleProcessor>>();
const renderedHtmlCache = new Map<string, string>();
const inFlightRenders = new Map<string, Promise<string>>();

function createArticleProcessor(openImageLabel: string, copyCodeLabel: string) {
	return unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(remarkRehype)
		.use(rehypeHighlight, { detect: true })
		.use(() => rehypeDevblogArticle(openImageLabel, copyCodeLabel))
		.use(rehypeStringify)
		.freeze();
}

function getArticleProcessor(openImageLabel: string, copyCodeLabel: string) {
	const key = `${openImageLabel}\0${copyCodeLabel}`;
	const cached = processorCache.get(key);
	if (cached) {
		return cached;
	}
	const processor = createArticleProcessor(openImageLabel, copyCodeLabel);
	if (processorCache.size >= MAX_PROCESSOR_CACHE) {
		const oldestKey = processorCache.keys().next().value;
		if (oldestKey !== undefined) {
			processorCache.delete(oldestKey);
		}
	}
	processorCache.set(key, processor);
	return processor;
}

function buildHtmlCacheKey(markdown: string, openImageLabel: string, copyCodeLabel: string) {
	return createHash("sha256")
		.update(openImageLabel)
		.update("\0")
		.update(copyCodeLabel)
		.update("\0")
		.update(String(markdown.length))
		.update("\0")
		.update(markdown)
		.digest("base64url");
}

function setCachedHtml(key: string, html: string) {
	renderedHtmlCache.delete(key);
	renderedHtmlCache.set(key, html);
	if (renderedHtmlCache.size > MAX_RENDERED_HTML_CACHE) {
		const oldestKey = renderedHtmlCache.keys().next().value;
		if (oldestKey !== undefined) {
			renderedHtmlCache.delete(oldestKey);
		}
	}
}

export function clearRenderedArticleCacheForTests() {
	renderedHtmlCache.clear();
	inFlightRenders.clear();
}

export function getRenderedArticleCacheSizeForTests() {
	return renderedHtmlCache.size;
}

export async function renderArticleMarkdownHtml(
	markdown: string,
	openImageLabel = "Open image in gallery",
	copyCodeLabel = "Copy",
): Promise<string> {
	const cacheKey = buildHtmlCacheKey(markdown, openImageLabel, copyCodeLabel);
	const cached = renderedHtmlCache.get(cacheKey);
	if (cached !== undefined) {
		// Promote recently used article in LRU order.
		renderedHtmlCache.delete(cacheKey);
		renderedHtmlCache.set(cacheKey, cached);
		return cached;
	}

	const pending = inFlightRenders.get(cacheKey);
	if (pending) {
		return pending;
	}

	const renderPromise = getArticleProcessor(openImageLabel, copyCodeLabel)
		.process(markdown)
		.then((file) => {
			const html = String(file);
			setCachedHtml(cacheKey, html);
			return html;
		})
		.finally(() => {
			inFlightRenders.delete(cacheKey);
		});

	inFlightRenders.set(cacheKey, renderPromise);
	return renderPromise;
}
