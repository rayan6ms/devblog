import { describe, expect, test } from "bun:test";
import { clampRecentPage, getRecentPaginationRange, RECENT_ITEMS_PER_PAGE } from "./types";

describe("clampRecentPage", () => {
	test("clamps empty catalogs to page 1 of 1", () => {
		expect(clampRecentPage(undefined, 0)).toEqual({ safeCurrentPage: 1, totalPages: 1 });
		expect(clampRecentPage(3, 0)).toEqual({ safeCurrentPage: 1, totalPages: 1 });
	});

	test("clamps out-of-range pages to valid bounds", () => {
		expect(clampRecentPage(0, RECENT_ITEMS_PER_PAGE * 3)).toEqual({
			safeCurrentPage: 1,
			totalPages: 3,
		});
		expect(clampRecentPage(99, RECENT_ITEMS_PER_PAGE * 3)).toEqual({
			safeCurrentPage: 3,
			totalPages: 3,
		});
		expect(clampRecentPage(2, RECENT_ITEMS_PER_PAGE * 3)).toEqual({
			safeCurrentPage: 2,
			totalPages: 3,
		});
	});
});

describe("getRecentPaginationRange", () => {
	test("returns sliding window up to 5 pages", () => {
		expect(getRecentPaginationRange(1, 3)).toEqual([1, 2, 3]);
		expect(getRecentPaginationRange(1, 8)).toEqual([1, 2, 3, 4, 5]);
		expect(getRecentPaginationRange(4, 8)).toEqual([2, 3, 4, 5, 6]);
		expect(getRecentPaginationRange(8, 8)).toEqual([4, 5, 6, 7, 8]);
	});
});
