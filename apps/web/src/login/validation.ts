import type { MessageDictionary } from "@/lib/messages/en";

export const MAX_LOGIN_PASSWORD_LENGTH = 128;

// Matches Zod v4's default z.string().email() regex without pulling the 81 KB zod bundle into /login.
const EMAIL_REGEX =
	/^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

export type LoginFieldErrors = {
	email?: string;
	password?: string;
};

export function validateLoginCredentials(
	values: { email: string; password: string },
	messages: MessageDictionary["authValidation"],
): {
	valid: boolean;
	email: string;
	password: string;
	errors: LoginFieldErrors;
} {
	const trimmedEmail = values.email.trim();
	const errors: LoginFieldErrors = {};

	if (trimmedEmail.length === 0) {
		errors.email = messages.emailRequired;
	} else if (!EMAIL_REGEX.test(trimmedEmail)) {
		errors.email = messages.emailInvalid;
	}

	if (values.password.length === 0) {
		errors.password = messages.passwordRequired;
	} else if (values.password.length > MAX_LOGIN_PASSWORD_LENGTH) {
		errors.password = messages.passwordTooLong(MAX_LOGIN_PASSWORD_LENGTH);
	}

	return {
		valid: !errors.email && !errors.password,
		email: trimmedEmail,
		password: values.password,
		errors,
	};
}

export function resolveOAuthErrorMessage(
	code: string | undefined,
	loginMessages: MessageDictionary["login"],
): string {
	if (!code) return "";
	switch (code) {
		case "OAuthNotConfigured":
			return loginMessages.oauthNotConfigured;
		case "OAuthCallback":
			return loginMessages.oauthCallbackFailed;
		case "OAuthExchange":
			return loginMessages.oauthExchangeFailed;
		case "OAuthAccountConflict":
			return loginMessages.oauthAccountConflict;
		case "OAuthAccount":
		case "SessionError":
			return loginMessages.oauthAccountFailed;
		default:
			return loginMessages.unableToLogin;
	}
}
