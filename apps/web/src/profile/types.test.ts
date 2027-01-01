import { describe, expect, test } from "bun:test";
import { FALLBACK_POST_IMAGE } from "@/lib/post-fallback";
import {
	formatProfileActivityDate,
	getProfilePreloadImages,
	type ProfileUser,
	slugifyProfileClientValue,
	toProfileUserView,
} from "./types";

function makeRawProfile(overrides: Partial<ProfileUser> = {}): ProfileUser {
	return {
		id: "u1",
		name: "Rayan Medeiros",
		email: "rayan@example.com",
		username: "rayan6ms",
		slug: "rayan6ms",
		role: "owner",
		description: "Building fast tools.",
		profilePicture: "https://cdn.example.com/avatar.webp",
		providerPicture: "https://avatars.githubusercontent.com/u/1",
		generatedProfilePicture: "data:image/svg+xml;charset=UTF-8,%3Csvg%3E%3C/svg%3E",
		avatarMode: "provider",
		hasPassword: true,
		socialLinks: {
			linkedin: "https://linkedin.com/in/rayan6ms",
			github: "https://github.com/rayan6ms",
			youtube: "",
			twitter: "",
		},
		connectedAccounts: [{ provider: "github", type: "oauth" }],
		stats: { bookmarks: 2, views: 5, comments: 1 },
		bookmarks: [
			{
				id: "p1",
				title: "Fast Go Services",
				slug: "fast-go-services",
				thumbnail: "https://cdn.example.com/post-1.webp",
				thumbnailAlt: "  ",
				mainTag: "Go Lang",
				tags: ["go", "backend", "perf", "extra-hidden"],
				description: "Deep dive",
				authorName: "Rayan Medeiros",
				authorSlug: "rayan6ms",
			},
		],
		viewedPosts: [
			{
				id: "p2",
				title: "Untagged Post",
				slug: "untagged-post",
				thumbnail: "",
				thumbnailAlt: null,
				mainTag: "Web Dev",
				tags: ["css"],
				description: null,
				authorName: "Ada Lovelace",
				authorSlug: null,
			},
		],
		draftPosts: [
			{
				id: "d1",
				title: "Draft Article",
				slug: "draft-article",
				thumbnail: "https://cdn.example.com/draft.webp",
				thumbnailAlt: "Draft cover",
				mainTag: "Rust",
				tags: ["rust"],
				description: "WIP",
				authorName: "Rayan",
				authorSlug: "rayan6ms",
			},
		],
		comments: [
			{
				id: "c1",
				content: "Nice benchmark!",
				postTitle: "Fast Go Services",
				postSlug: "fast-go-services",
				postedAt: "2026-12-10T23:55:00Z",
				edited: true,
				editedAt: "2026-12-11T00:05:00Z",
			},
		],
		isCurrentUser: true,
		...overrides,
	};
}

describe("profile view model & helpers", () => {
	test("toProfileUserView slims public profiles and precomputes slugs, links, tags, and UTC dates", () => {
		const view = toProfileUserView(makeRawProfile({ isCurrentUser: false }), "en");

		expect("generatedProfilePicture" in view).toBe(false);
		expect(view.email).toBeNull();
		expect(view.providerPicture).toBeNull();
		expect(view.connectedAccounts).toEqual([]);
		expect(view.draftPosts).toEqual([]);

		expect(view.bookmarks[0]).toEqual({
			id: "p1",
			title: "Fast Go Services",
			slug: "fast-go-services",
			thumbnail: "https://cdn.example.com/post-1.webp",
			thumbnailAlt: "Fast Go Services",
			mainTag: "Go Lang",
			mainTagSlug: "go-lang",
			tags: ["go", "backend", "perf"],
			description: "Deep dive",
			authorName: "Rayan Medeiros",
			authorHref: "/profile/rayan6ms",
		});

		expect(view.viewedPosts[0]?.thumbnail).toBe(FALLBACK_POST_IMAGE);
		expect(view.viewedPosts[0]?.authorHref).toBe("/profile/ada-lovelace");
		expect(view.comments[0]?.formattedDate).toBe(
			formatProfileActivityDate("2026-12-11T00:05:00Z", "en"),
		);
	});

	test("toProfileUserView preserves private fields and reuses existing tag slugs for current user", () => {
		const existingTagSlugs = new Map([["Go Lang", "custom-go-slug"]]);
		const view = toProfileUserView(makeRawProfile({ isCurrentUser: true }), "en", {
			existingTagSlugs,
		});

		expect(view.email).toBe("rayan@example.com");
		expect(view.providerPicture).toBe("https://avatars.githubusercontent.com/u/1");
		expect(view.connectedAccounts).toHaveLength(1);
		expect(view.draftPosts).toHaveLength(1);
		expect(view.bookmarks[0]?.mainTagSlug).toBe("custom-go-slug");
	});

	test("slugifyProfileClientValue normalizes diacritics and punctuation", () => {
		expect(slugifyProfileClientValue("C++ & Café!")).toBe("c-cafe");
		expect(slugifyProfileClientValue("  System Design  ")).toBe("system-design");
	});

	test("getProfilePreloadImages returns up to 2 unique non-data URLs with viewedPosts fallback", () => {
		const withBookmarks = toProfileUserView(makeRawProfile(), "en");
		expect(getProfilePreloadImages(withBookmarks)).toEqual([
			"https://cdn.example.com/avatar.webp",
			"https://cdn.example.com/post-1.webp",
		]);

		const dataAvatarOnlyViewed = toProfileUserView(
			makeRawProfile({
				profilePicture: "data:image/svg+xml;charset=UTF-8,abc",
				bookmarks: [],
				viewedPosts: [
					{
						id: "p3",
						title: "Viewed Post",
						slug: "viewed-post",
						thumbnail: "https://cdn.example.com/viewed.webp",
						thumbnailAlt: "Viewed",
						mainTag: "Go",
						tags: [],
						description: null,
					},
				],
			}),
			"en",
		);
		expect(getProfilePreloadImages(dataAvatarOnlyViewed)).toEqual([
			"https://cdn.example.com/viewed.webp",
		]);

		expect(getProfilePreloadImages(null)).toEqual([]);
	});
});
