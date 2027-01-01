import { beforeEach, describe, expect, test } from "bun:test";
import {
	clearRenderedArticleCacheForTests,
	getRenderedArticleCacheSizeForTests,
	renderArticleMarkdownHtml,
} from "./render-markdown.server";

describe("renderArticleMarkdownHtml", () => {
	beforeEach(() => {
		clearRenderedArticleCacheForTests();
	});

	test("renders code blocks, gallery images, tables, and safe external links", async () => {
		const md = [
			"# Heading",
			"",
			"```ts",
			"const answer = 42;",
			"```",
			"",
			"![Diagram](/images/diagram.webp)",
			"",
			"[Docs](https://example.com) and [Bad](javascript:alert(1))",
			"",
			"| Col A | Col B |",
			"| --- | --- |",
			"| 1 | 2 |",
		].join("\n");

		const html = await renderArticleMarkdownHtml(md, "Open image", "Copy code");

		expect(html).toContain('class="code-block"');
		expect(html).toContain('data-language="ts"');
		expect(html).toContain('aria-label="Copy code"');
		expect(html).toContain('data-post-gallery-trigger="true"');
		expect(html).toContain('aria-label="Open image: Diagram"');
		expect(html).toContain('loading="lazy"');
		expect(html).toContain('decoding="async"');
		expect(html).toContain('class="markdown-table-wrap');
		expect(html).toContain('target="_blank"');
		expect(html).toContain('href="#"');
	});

	test("caches rendered HTML by content and labels and deduplicates concurrent renders", async () => {
		const md = "Hello **world** with `code`.";

		const [first, second] = await Promise.all([
			renderArticleMarkdownHtml(md, "Open", "Copy"),
			renderArticleMarkdownHtml(md, "Open", "Copy"),
		]);
		expect(first).toBe(second);
		expect(getRenderedArticleCacheSizeForTests()).toBe(1);

		const third = await renderArticleMarkdownHtml(md, "Abrir", "Copiar");
		expect(third).toBe(first);
		expect(getRenderedArticleCacheSizeForTests()).toBe(2);

		const fourth = await renderArticleMarkdownHtml(`${md}\n\nUpdated.`, "Open", "Copy");
		expect(fourth).not.toBe(first);
		expect(getRenderedArticleCacheSizeForTests()).toBe(3);
	});
});
