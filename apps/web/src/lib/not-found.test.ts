import { describe, expect, it } from "bun:test";
import { isNotFoundMatches } from "./not-found";

describe("isNotFoundMatches", () => {
	it("returns false for empty or normal success matches", () => {
		expect(isNotFoundMatches(null)).toBe(false);
		expect(isNotFoundMatches(undefined)).toBe(false);
		expect(isNotFoundMatches([])).toBe(false);
		expect(isNotFoundMatches([{ status: "success" }, { status: "success" }])).toBe(false);
		expect(isNotFoundMatches([{ status: "pending" }])).toBe(false);
	});

	it("detects global unmatched 404 routes via _notFound", () => {
		expect(isNotFoundMatches([{ status: "success", _notFound: true }])).toBe(true);
	});

	it("detects loader-thrown notFound() matches via status", () => {
		expect(isNotFoundMatches([{ status: "success" }, { status: "notFound" }])).toBe(true);
	});
});
