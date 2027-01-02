import { describe, expect, test } from "bun:test";
import {
	buildPageHead,
	DEFAULT_OG_IMAGE,
	DEFAULT_OG_IMAGE_ALT,
	DEFAULT_OG_IMAGE_HEIGHT,
	DEFAULT_OG_IMAGE_TYPE,
	DEFAULT_OG_IMAGE_WIDTH,
} from "./seo";

describe("buildPageHead Open Graph metadata", () => {
	test("emits explicit 1200x630 PNG metadata for default OG image", () => {
		const { meta } = buildPageHead({
			title: "Playground",
			description: "Interactive experiments",
			path: "/playground",
			locale: "en",
		});

		const byProp = new Map(
			meta
				.filter((m): m is { property: string; content: string } => "property" in m)
				.map((m) => [m.property, m.content]),
		);

		expect(byProp.get("og:image")).toEndWith(DEFAULT_OG_IMAGE);
		expect(byProp.get("og:image:type")).toBe(DEFAULT_OG_IMAGE_TYPE);
		expect(byProp.get("og:image:width")).toBe(DEFAULT_OG_IMAGE_WIDTH);
		expect(byProp.get("og:image:height")).toBe(DEFAULT_OG_IMAGE_HEIGHT);
		expect(byProp.get("og:image:alt")).toBe(DEFAULT_OG_IMAGE_ALT);
	});

	test("omits default 1200x630 dimensions when a custom post thumbnail is provided", () => {
		const { meta } = buildPageHead({
			title: "Custom Post",
			description: "Post summary",
			path: "/post/custom-post",
			locale: "en",
			type: "article",
			image: "https://cdn.example.com/posts/cover.jpg",
		});

		const byProp = new Map(
			meta
				.filter((m): m is { property: string; content: string } => "property" in m)
				.map((m) => [m.property, m.content]),
		);

		expect(byProp.get("og:image")).toBe("https://cdn.example.com/posts/cover.jpg");
		expect(byProp.get("og:image:secure_url")).toBe("https://cdn.example.com/posts/cover.jpg");
		expect(byProp.get("og:image:alt")).toBe("Custom Post");
		expect(byProp.has("og:image:width")).toBe(false);
		expect(byProp.has("og:image:height")).toBe(false);
		expect(byProp.has("og:image:type")).toBe(false);
	});
});
