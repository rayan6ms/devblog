import { describe, expect, it } from "bun:test";
import { DraftStore } from "./draft-store";

describe("DraftStore", () => {
	it("only notifies subscribers of changed fields", () => {
		const store = new DraftStore({
			title: "",
			slug: "",
			content: "",
		});

		let titleCalls = 0;
		let contentCalls = 0;
		let allCalls = 0;

		const unsubTitle = store.subscribeField("title", () => {
			titleCalls += 1;
		});
		const unsubContent = store.subscribeField("content", () => {
			contentCalls += 1;
		});
		const unsubAll = store.subscribe(() => {
			allCalls += 1;
		});

		store.setField("content", "Hello");
		expect(titleCalls).toBe(0);
		expect(contentCalls).toBe(1);
		expect(allCalls).toBe(1);

		// No-op update does not notify
		store.setField("content", "Hello");
		expect(contentCalls).toBe(1);
		expect(allCalls).toBe(1);

		// Batched update notifies only changed fields once and global listeners once
		store.setFields({ title: "My Post", slug: "my-post" });
		expect(titleCalls).toBe(1);
		expect(contentCalls).toBe(1);
		expect(allCalls).toBe(2);
		expect(store.getValues()).toEqual({
			title: "My Post",
			slug: "my-post",
			content: "Hello",
		});

		unsubTitle();
		unsubContent();
		unsubAll();
	});

	it("resets values and notifies changed keys", () => {
		const store = new DraftStore({
			title: "Initial",
			content: "Body",
		});

		let titleCalls = 0;
		let contentCalls = 0;
		store.subscribeField("title", () => {
			titleCalls += 1;
		});
		store.subscribeField("content", () => {
			contentCalls += 1;
		});

		store.reset({ title: "Initial", content: "Updated" });
		expect(titleCalls).toBe(0);
		expect(contentCalls).toBe(1);
		expect(store.getField("content")).toBe("Updated");
	});
});
