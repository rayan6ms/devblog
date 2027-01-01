import { describe, expect, test } from "bun:test";
import { withLocaleQuery } from "./i18n-shared";

describe("withLocaleQuery", () => {
	test("keeps clean paths unchanged for default locale", () => {
		expect(withLocaleQuery("/post/hello", "en")).toBe("/post/hello");
		expect(withLocaleQuery("/tag?selected=react", "en")).toBe("/tag?selected=react");
		expect(withLocaleQuery("/post/hello#top", "en")).toBe("/post/hello#top");
	});

	test("strips lang param for default locale", () => {
		expect(withLocaleQuery("/post/hello?lang=es", "en")).toBe("/post/hello");
		expect(withLocaleQuery("/tag?selected=react&lang=pt-BR", "en")).toBe("/tag?selected=react");
		expect(withLocaleQuery("/post/hello?lang=fr#intro", "en")).toBe("/post/hello#intro");
		expect(withLocaleQuery("/post/hello?", "en")).toBe("/post/hello");
		expect(withLocaleQuery("/post/hello?#top", "en")).toBe("/post/hello#top");
	});

	test("adds or replaces lang param for non-default locales", () => {
		expect(withLocaleQuery("/post/hello", "pt-BR")).toBe("/post/hello?lang=pt-BR");
		expect(withLocaleQuery("/tag?selected=react", "es")).toBe("/tag?selected=react&lang=es");
		expect(withLocaleQuery("/tag?selected=react&lang=fr", "de")).toBe(
			"/tag?selected=react&lang=de",
		);
		expect(withLocaleQuery("/post/hello#top", "ja")).toBe("/post/hello?lang=ja#top");
	});

	test("passes through empty and external URLs", () => {
		expect(withLocaleQuery("", "es")).toBe("");
		expect(withLocaleQuery("https://example.com/test", "es")).toBe("https://example.com/test");
		expect(withLocaleQuery("mailto:test@example.com", "es")).toBe("mailto:test@example.com");
	});
});
