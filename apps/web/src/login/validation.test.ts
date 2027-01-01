import { describe, expect, it } from "bun:test";
import { enMessages } from "@/lib/messages/en";
import { createLoginSchema } from "@/lib/validation/auth";
import {
	MAX_LOGIN_PASSWORD_LENGTH,
	resolveOAuthErrorMessage,
	validateLoginCredentials,
} from "./validation";

describe("login validation parity with createLoginSchema", () => {
	const zodSchema = createLoginSchema(enMessages.authValidation);

	const cases: Array<{ label: string; email: string; password: string }> = [
		{ label: "valid credentials", email: "user@example.com", password: "secret" },
		{ label: "padded valid email", email: "  user.name+tag@sub.example.co  ", password: "p" },
		{ label: "empty both", email: "", password: "" },
		{ label: "whitespace email", email: "   ", password: "password123" },
		{ label: "invalid email missing domain", email: "not-an-email", password: "password123" },
		{ label: "invalid email missing tld", email: "user@localhost", password: "password123" },
		{ label: "invalid email double dot", email: "a..b@example.com", password: "password123" },
		{
			label: "max length password",
			email: "user@example.com",
			password: "a".repeat(MAX_LOGIN_PASSWORD_LENGTH),
		},
		{
			label: "over max length password",
			email: "user@example.com",
			password: "a".repeat(MAX_LOGIN_PASSWORD_LENGTH + 1),
		},
	];

	for (const testCase of cases) {
		it(`matches Zod schema for ${testCase.label}`, () => {
			const zodResult = zodSchema.safeParse({
				email: testCase.email,
				password: testCase.password,
			});
			const fastResult = validateLoginCredentials(
				{ email: testCase.email, password: testCase.password },
				enMessages.authValidation,
			);

			expect(fastResult.valid).toBe(zodResult.success);

			if (zodResult.success) {
				expect(fastResult.email).toBe(zodResult.data.email);
				expect(fastResult.password).toBe(zodResult.data.password);
				expect(fastResult.errors).toEqual({});
			} else {
				const zodErrors: Record<string, string> = {};
				for (const issue of zodResult.error.issues) {
					const field = String(issue.path[0] ?? "");
					if (field && !zodErrors[field]) {
						zodErrors[field] = issue.message;
					}
				}
				expect(fastResult.errors).toEqual(zodErrors);
			}
		});
	}
});

describe("resolveOAuthErrorMessage", () => {
	it("maps known OAuth error codes and falls back for unknown ones", () => {
		expect(resolveOAuthErrorMessage(undefined, enMessages.login)).toBe("");
		expect(resolveOAuthErrorMessage("OAuthNotConfigured", enMessages.login)).toBe(
			enMessages.login.oauthNotConfigured,
		);
		expect(resolveOAuthErrorMessage("OAuthCallback", enMessages.login)).toBe(
			enMessages.login.oauthCallbackFailed,
		);
		expect(resolveOAuthErrorMessage("OAuthExchange", enMessages.login)).toBe(
			enMessages.login.oauthExchangeFailed,
		);
		expect(resolveOAuthErrorMessage("OAuthAccountConflict", enMessages.login)).toBe(
			enMessages.login.oauthAccountConflict,
		);
		expect(resolveOAuthErrorMessage("OAuthAccount", enMessages.login)).toBe(
			enMessages.login.oauthAccountFailed,
		);
		expect(resolveOAuthErrorMessage("SessionError", enMessages.login)).toBe(
			enMessages.login.oauthAccountFailed,
		);
		expect(resolveOAuthErrorMessage("UnknownCode", enMessages.login)).toBe(
			enMessages.login.unableToLogin,
		);
	});
});
