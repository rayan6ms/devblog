import { describe, expect, it } from "bun:test";
import { PENDING_IMAGE_PREFIX } from "@/lib/image-upload";
import { enMessages } from "@/lib/messages/en";
import { countMarkdownWords, stripMarkdown } from "@/lib/post-shared";
import { buildPostSchema, buildPostTranslationSchema } from "@/lib/validation/content";
import {
	MAX_POST_DESCRIPTION,
	MAX_POST_SLUG,
	MAX_POST_TAG_LENGTH,
	MAX_POST_TAGS,
	MAX_POST_THUMBNAIL_ALT,
	MAX_POST_TITLE,
	type PostFormValues,
	type TranslationFormValues,
	validatePostDraft,
	validatePostTranslation,
} from "./validation";

function collectZodErrors(schema: ReturnType<typeof buildPostSchema>, input: unknown) {
	const parsed = schema.safeParse(input);
	if (parsed.success) {
		return { ok: true as const, data: parsed.data };
	}
	const errors: Record<string, string> = {};
	for (const issue of parsed.error.issues) {
		const key = String(issue.path[0] ?? "");
		if (key && !errors[key]) {
			errors[key] = issue.message;
		}
	}
	return { ok: false as const, errors };
}

function collectTranslationZodErrors(
	schema: ReturnType<typeof buildPostTranslationSchema>,
	input: unknown,
) {
	const parsed = schema.safeParse(input);
	if (parsed.success) {
		return { ok: true as const, data: parsed.data };
	}
	const errors: Record<string, string> = {};
	for (const issue of parsed.error.issues) {
		const key = String(issue.path[0] ?? "");
		if (key && !errors[key]) {
			errors[key] = issue.message;
		}
	}
	return { ok: false as const, errors };
}

describe("validatePostDraft parity with buildPostSchema", () => {
	const schema = buildPostSchema(enMessages.postValidation);

	const cases: Array<{ name: string; input: Partial<PostFormValues> }> = [
		{
			name: "minimal empty draft is valid",
			input: {
				locale: "en",
				title: "",
				slug: "",
				content: "",
				thumbnail: "",
				thumbnailAlt: "",
				description: "",
				mainTag: "",
				tags: [],
				status: "draft",
			},
		},
		{
			name: "full published post is valid and trimmed",
			input: {
				locale: "pt-BR",
				title: "  Optimizing Draft Performance  ",
				slug: "  optimizing-draft-performance  ",
				content: "  This is a sufficiently long article body with over thirty characters.  ",
				thumbnail: " /uploads/thumb.webp ",
				thumbnailAlt: "  Draft preview cover  ",
				description: "  Short summary of the post.  ",
				mainTag: "  Performance  ",
				tags: ["  react  ", "vite"],
				status: "published",
			},
		},
		{
			name: "pending_review requires title, content, thumbnail, mainTag, tags",
			input: {
				locale: "en",
				title: "ab",
				slug: "ok-slug",
				content: "too short",
				thumbnail: "",
				thumbnailAlt: "",
				description: "",
				mainTag: "",
				tags: [],
				status: "pending_review",
			},
		},
		{
			name: "invalid slug, invalid thumbnail, pending image placeholder, duplicate tags",
			input: {
				locale: "en",
				title: "A".repeat(MAX_POST_TITLE + 1),
				slug: "Invalid Slug!",
				content: `Some text with ${PENDING_IMAGE_PREFIX}12345 embedded inside.`,
				thumbnail: "javascript:alert(1)",
				thumbnailAlt: "B".repeat(MAX_POST_THUMBNAIL_ALT + 1),
				description: "C".repeat(MAX_POST_DESCRIPTION + 1),
				mainTag: "web",
				tags: ["React", "react"],
				status: "draft",
			},
		},
		{
			name: "slug too long and tag length / count violations",
			input: {
				locale: "en",
				title: "Valid Title",
				slug: "a".repeat(MAX_POST_SLUG + 1),
				content: "This is valid body content with enough length to pass validation.",
				thumbnail: "https://example.com/cover.png",
				thumbnailAlt: "Cover",
				description: "Valid description",
				mainTag: "web",
				tags: ["a".repeat(MAX_POST_TAG_LENGTH + 1), "t2", "t3", "t4", "t5", "t6", "t7"].slice(
					0,
					MAX_POST_TAGS + 1,
				),
				status: "published",
			},
		},
		{
			name: "empty tag entry fails",
			input: {
				locale: "en",
				title: "Valid Title",
				slug: "valid-title",
				content: "This is valid body content with enough length to pass validation.",
				thumbnail: "https://example.com/cover.png",
				thumbnailAlt: "Cover",
				description: "",
				mainTag: "web",
				tags: ["   "],
				status: "published",
			},
		},
	];

	for (const testCase of cases) {
		it(testCase.name, () => {
			const zodResult = collectZodErrors(schema, testCase.input);
			const fastResult = validatePostDraft(testCase.input, enMessages.postValidation);
			expect(fastResult.ok).toBe(zodResult.ok);
			if (zodResult.ok && fastResult.ok) {
				expect(fastResult.data).toEqual(zodResult.data);
			} else if (!zodResult.ok && !fastResult.ok) {
				expect(fastResult.errors).toEqual(zodResult.errors);
			}
		});
	}
});

describe("validatePostTranslation parity with buildPostTranslationSchema", () => {
	const schema = buildPostTranslationSchema(enMessages.postValidation);

	const cases: Array<{ name: string; input: Partial<TranslationFormValues> }> = [
		{
			name: "valid translation",
			input: {
				title: "  Traducao do Post  ",
				content: "  Conteudo traduzido suficientemente longo para passar na validacao.  ",
				description: "  Resumo curto.  ",
				thumbnailAlt: "  Capa traduzida  ",
			},
		},
		{
			name: "empty fields rejected",
			input: {
				title: "hi",
				content: "short",
				description: "D".repeat(MAX_POST_DESCRIPTION + 1),
				thumbnailAlt: "E".repeat(MAX_POST_THUMBNAIL_ALT + 1),
			},
		},
		{
			name: "pending image placeholder rejected",
			input: {
				title: "Valid Title",
				content: `Translated content with ${PENDING_IMAGE_PREFIX}abc123 still pending.`,
				description: "",
				thumbnailAlt: "",
			},
		},
	];

	for (const testCase of cases) {
		it(testCase.name, () => {
			const zodResult = collectTranslationZodErrors(schema, testCase.input);
			const fastResult = validatePostTranslation(testCase.input, enMessages.postValidation);
			expect(fastResult.ok).toBe(zodResult.ok);
			if (zodResult.ok && fastResult.ok) {
				expect(fastResult.data).toEqual(zodResult.data);
			} else if (!zodResult.ok && !fastResult.ok) {
				expect(fastResult.errors).toEqual(zodResult.errors);
			}
		});
	}
});

describe("countMarkdownWords parity with stripMarkdown", () => {
	const samples = [
		"",
		"   \n\t\r  ",
		"Hello world",
		"# Heading\n\nA paragraph with **bold**, _italic_, `code`, and [a link](https://example.com).",
		"![Cover image](https://example.com/a.png)\n\n- item-one\n- item-two\n\n> quote ~tilde~",
		"```ts\nconst x = 1 + 2;\n```\n\nTrailing words... with\u00A0nbsp and\u3000ideographic space.",
	];

	for (const sample of samples) {
		it(`matches stripMarkdown word count for ${JSON.stringify(sample.slice(0, 28))}`, () => {
			const expected = stripMarkdown(sample).split(" ").filter(Boolean).length;
			expect(countMarkdownWords(sample)).toBe(expected);
		});
	}
});
