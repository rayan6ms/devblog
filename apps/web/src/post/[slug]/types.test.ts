import { describe, expect, test } from "bun:test";
import {
	formatCommentAuthor,
	formatPostFullDate,
	formatPostShortDate,
	getNameInitials,
	getPostHeroPreloadImage,
	toPostCommentItem,
} from "./types";

describe("post page types & formatters", () => {
	test("getPostHeroPreloadImage returns preloadable URLs and skips empty or data URIs", () => {
		expect(getPostHeroPreloadImage("https://cdn.example.com/hero.webp")).toBe(
			"https://cdn.example.com/hero.webp",
		);
		expect(getPostHeroPreloadImage("  /assets/hero.webp  ")).toBe("/assets/hero.webp");
		expect(getPostHeroPreloadImage("data:image/png;base64,abc")).toBeNull();
		expect(getPostHeroPreloadImage("")).toBeNull();
		expect(getPostHeroPreloadImage(null)).toBeNull();
	});

	test("formatCommentAuthor title-cases names and truncates above 20 chars", () => {
		expect(formatCommentAuthor("rayan medeiros")).toBe("Rayan Medeiros");
		expect(formatCommentAuthor("a very long author display name here")).toBe(
			"A Very Long Author D...",
		);
	});

	test("getNameInitials uses up to the first two space-separated words", () => {
		expect(getNameInitials("Rayan Medeiros Souza")).toBe("RM");
		expect(getNameInitials("Rayan")).toBe("R");
	});

	test("toPostCommentItem precomputes deterministic UTC dates and author display fields", () => {
		const item = toPostCommentItem(
			{
				id: "c1",
				text: "Great post!",
				postedAt: "2026-12-10T15:30:00Z",
				updatedAt: "2026-12-10T15:30:00Z",
				edited: false,
				score: 3,
				author: {
					id: "u1",
					name: "ada lovelace",
					slug: "ada",
					profilePicture: "",
				},
			},
			"en",
		);

		expect(item.formattedDate).toBe(formatPostShortDate("2026-12-10T15:30:00Z", "en"));
		expect(item.fullFormattedDate).toBe(formatPostFullDate("2026-12-10T15:30:00Z", "en"));
		expect(item.formattedAuthor).toBe("Ada Lovelace");
		expect(item.authorInitials).toBe("AL");
	});
});
