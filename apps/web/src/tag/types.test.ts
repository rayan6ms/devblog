import { describe, expect, test } from "bun:test";
import {
	buildTagLookup,
	dedupeTagOptions,
	getTagsHeroImage,
	MAX_SELECTED_TAGS,
	matchesTagSearch,
	normalizeTagSearchText,
	postMatchesSelectedTags,
	resolveSelectedTags,
	type TagOption,
	type TagPostItem,
} from "./types";

const mainTags: TagOption[] = [
	{ name: "TypeScript", slug: "typescript", count: 4 },
	{ name: "Node.js", slug: "nodejs", count: 3 },
	{ name: "Web Dev", slug: "web-dev", count: 2 },
];

const otherTags: TagOption[] = [
	{ name: "Programação", slug: "programacao", count: 2 },
	{ name: "React", slug: "react", count: 2 },
	{ name: "Go", slug: "go", count: 1 },
	{ name: "Rust", slug: "rust", count: 1 },
];

function makePost(overrides: Partial<TagPostItem> & { id: string }): TagPostItem {
	return {
		title: "Post",
		description: "Desc",
		mainTag: "TypeScript",
		mainTagSlug: "typescript",
		author: "Rayan",
		date: "2026-12-01T00:00:00Z",
		formattedDate: "Dec 1, 2026",
		image: `/img/${overrides.id}.webp`,
		imageAlt: "Alt",
		postHref: `/post/${overrides.id}`,
		authorHref: "/profile/rayan",
		visibleTags: [],
		...overrides,
	};
}

describe("dedupeTagOptions", () => {
	test("keeps the highest count and breaks ties alphabetically", () => {
		const deduped = dedupeTagOptions([
			{ name: "rust", slug: "rust", count: 1 },
			{ name: "Rust", slug: "rust", count: 2 },
			{ name: "go", slug: "go", count: 3 },
			{ name: "Go", slug: "go", count: 3 },
		]);

		expect(deduped).toEqual([
			{ name: "Rust", slug: "rust", count: 2 },
			{ name: "go", slug: "go", count: 3 },
		]);
	});
});

describe("resolveSelectedTags", () => {
	const lookup = buildTagLookup(mainTags, otherTags);

	test("resolves exact slugs, display names, accents, and compact legacy slugs", () => {
		expect(
			resolveSelectedTags("typescript,Node.js,Programação,node-js,unknown,Web Dev", lookup),
		).toEqual(["typescript", "nodejs", "programacao", "web-dev"]);
	});

	test("caps selected tags at MAX_SELECTED_TAGS", () => {
		const resolved = resolveSelectedTags(
			"typescript,nodejs,web-dev,programacao,react,go,rust",
			lookup,
		);
		expect(resolved).toHaveLength(MAX_SELECTED_TAGS);
		expect(resolved).toEqual(["typescript", "nodejs", "web-dev", "programacao", "react"]);
	});
});

describe("postMatchesSelectedTags", () => {
	const post = makePost({
		id: "p1",
		mainTagSlug: "typescript",
		visibleTags: [{ label: "React", slug: "react" }],
		extraTagSlugs: ["rust"],
	});

	test("matches mainTagSlug, visibleTags, and extraTagSlugs", () => {
		expect(postMatchesSelectedTags(post, new Set())).toBe(true);
		expect(postMatchesSelectedTags(post, new Set(["typescript"]))).toBe(true);
		expect(postMatchesSelectedTags(post, new Set(["react"]))).toBe(true);
		expect(postMatchesSelectedTags(post, new Set(["rust"]))).toBe(true);
		expect(postMatchesSelectedTags(post, new Set(["go"]))).toBe(false);
	});
});

describe("matchesTagSearch", () => {
	test("matches against display names and normalized slugs", () => {
		const tag: TagOption = { name: "Programação", slug: "programacao", count: 2 };
		const q1 = "programação";
		expect(matchesTagSearch(tag, q1, normalizeTagSearchText(q1))).toBe(true);
		const q2 = "programacao";
		expect(matchesTagSearch(tag, q2, normalizeTagSearchText(q2))).toBe(true);
		const q3 = "rust";
		expect(matchesTagSearch(tag, q3, normalizeTagSearchText(q3))).toBe(false);
	});
});

describe("getTagsHeroImage", () => {
	const posts = [
		makePost({ id: "p1", mainTagSlug: "typescript", image: "/img/ts.webp" }),
		makePost({ id: "p2", mainTagSlug: "nodejs", image: "/img/node.webp" }),
		makePost({ id: "p3", mainTagSlug: "web-dev", image: "data:image/svg+xml,..." }),
	];

	test("returns the first matching post image and skips data URIs", () => {
		expect(getTagsHeroImage(posts, undefined, mainTags, otherTags)).toBe("/img/ts.webp");
		expect(getTagsHeroImage(posts, "nodejs", mainTags, otherTags)).toBe("/img/node.webp");
		expect(getTagsHeroImage(posts, "web-dev", mainTags, otherTags)).toBeNull();
		expect(getTagsHeroImage(posts, "go", mainTags, otherTags)).toBeNull();
	});
});
