import { describe, expect, test } from "bun:test";
import { formatHomeAuthor, getHomeHeroPreloads, selectHomeExploreSources } from "@/home/types";

describe("formatHomeAuthor", () => {
	test("title-cases normal author names", () => {
		expect(formatHomeAuthor("rayan medeiros")).toBe("Rayan Medeiros");
		expect(formatHomeAuthor("RAYAN")).toBe("Rayan");
	});

	test("truncates authors longer than 20 characters with ellipsis", () => {
		expect(formatHomeAuthor("a very long author display name")).toBe("A Very Long Author D...");
	});
});

describe("selectHomeExploreSources", () => {
	test("deduplicates trending column against recent and popular featured cards", () => {
		const sources = selectHomeExploreSources({
			trending: [{ id: "r1" }, { id: "p1" }, { id: "t3" }, { id: "t4" }],
			recent: [{ id: "r1" }, { id: "r2" }],
			popular: [{ id: "p1" }, { id: "p2" }],
		});

		expect(sources[0].key).toBe("trending");
		expect(sources[0].posts.map((post) => post.id)).toEqual(["t3", "t4"]);
		expect(sources[1].posts.map((post) => post.id)).toEqual(["r1", "r2"]);
		expect(sources[2].posts.map((post) => post.id)).toEqual(["p1", "p2"]);
	});

	test("falls back to full trending list when all trending items overlap", () => {
		const sources = selectHomeExploreSources({
			trending: [{ id: "r1" }, { id: "p1" }],
			recent: [{ id: "r1" }],
			popular: [{ id: "p1" }],
		});

		expect(sources[0].posts.map((post) => post.id)).toEqual(["r1", "p1"]);
	});
});

describe("getHomeHeroPreloads", () => {
	test("emits viewport-matched preloads when desktop hero and mobile top card differ", () => {
		const preloads = getHomeHeroPreloads({
			featuredRecent: { image: "/img/hero.webp" } as never,
			recentHighlights: [{ image: "/img/first.webp" } as never],
		});

		expect(preloads).toEqual([
			{ href: "/img/hero.webp", media: "(min-width: 1024px)" },
			{ href: "/img/first.webp", media: "(max-width: 1023px)" },
		]);
	});

	test("skips data URIs and falls back to single preload when only one image is preloadable", () => {
		expect(
			getHomeHeroPreloads({
				featuredRecent: { image: "data:image/svg+xml,..." } as never,
				recentHighlights: [{ image: "/img/first.webp" } as never],
			}),
		).toEqual([{ href: "/img/first.webp" }]);

		expect(
			getHomeHeroPreloads({
				featuredRecent: null,
				recentHighlights: [{ image: "data:image/svg+xml,..." } as never],
			}),
		).toEqual([]);
	});
});
