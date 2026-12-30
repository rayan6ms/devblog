import { useForm } from "@tanstack/react-form";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
	FaArrowRight,
	FaEye,
	FaEyeSlash,
	FaGithub,
	FaGoogle,
	FaSpinner,
} from "react-icons/fa6";
import { apiFetchJson } from "@/api/client";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import {
	type AuthSessionState,
	sanitizeReturnTo,
	useClientAuth,
} from "@/lib/auth-client";
import type { MessageDictionary } from "@/lib/messages/en";
import { createLoginSchema } from "@/lib/validation/auth";
import SocialAuthButton from "./SocialAuthButton";

const PhaserBackground = lazy(() => import("@/components/PhaserBackground"));

const SOCIAL_AUTH_OPTIONS = [
	{
		provider: "google",
		icon: FaGoogle,
		bgColor: "bg-slate-700",
		hoverBgColor: "hover:bg-slate-800/60 border border-gray-600/60",
	},
	{
		provider: "github",
		icon: FaGithub,
		bgColor: "bg-gray-800",
		hoverBgColor: "hover:bg-gray-900 border border-gray-700",
	},
] as const;

type LoginFormProps = {
	oauthError?: string;
	returnTo?: string;
};

function firstErrorMessage(errors: unknown[]): string | null {
	for (const err of errors) {
		if (typeof err === "string" && err) return err;
		if (err && typeof err === "object" && "message" in err) {
			const msg = (err as { message?: unknown }).message;
			if (typeof msg === "string" && msg) return msg;
		}
	}
	return null;
}

function resolveOAuthErrorMessage(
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

export default function LoginForm({ oauthError, returnTo }: LoginFormProps) {
	const { messages } = useI18n();
	const [mounted, setMounted] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [submissionError, setSubmissionError] = useState("");
	const redirectedRef = useRef(false);
	const { replace } = useLocaleNavigation();
	const { isAuthed, providers, setSession } = useClientAuth();
	const safeReturnTo = useMemo(
		() => sanitizeReturnTo(returnTo, "/profile/me"),
		[returnTo],
	);
	const oauthErrorMessage = useMemo(
		() => resolveOAuthErrorMessage(oauthError, messages.login),
		[messages.login, oauthError],
	);

	const loginSchema = useMemo(
		() => createLoginSchema(messages.authValidation),
		[messages.authValidation],
	);

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (isAuthed && !redirectedRef.current) {
			redirectedRef.current = true;
			replace(safeReturnTo);
		}
	}, [isAuthed, replace, safeReturnTo]);

	const enabledSocialProviders = useMemo(
		() =>
			SOCIAL_AUTH_OPTIONS.filter((option) =>
				providers.includes(option.provider),
			),
		[providers],
	);

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		validators: {
			onSubmit: loginSchema,
		},
		onSubmit: async ({ value }) => {
			setSubmissionError("");
			const result = await apiFetchJson<AuthSessionState>("/api/auth/login", {
				method: "POST",
				body: JSON.stringify({
					email: value.email,
					password: value.password,
				}),
			});
			if (!result.ok || !result.data) {
				if (result.status === 401) {
					setSubmissionError(messages.login.invalidCredentials);
				} else if (result.status === 429) {
					setSubmissionError(result.error || messages.login.tooManyAttempts);
				} else {
					setSubmissionError(result.error || messages.login.unableToLogin);
				}
				return;
			}
			redirectedRef.current = true;
			setSession({
				authenticated: Boolean(result.data.authenticated),
				user: result.data.user ?? null,
				providers: result.data.providers ?? providers,
				providersLoaded: true,
			});
			replace(safeReturnTo);
		},
	});

	const displayedError = submissionError || oauthErrorMessage;
	const registerHref =
		safeReturnTo !== "/profile/me"
			? `/register?returnTo=${encodeURIComponent(safeReturnTo)}`
			: "/register";

	return (
		<main id="main-content" className="relative min-h-screen overflow-hidden bg-darkBg">
			<div className="absolute inset-0">
				{mounted ? (
					<Suspense fallback={null}>
						<PhaserBackground />
					</Suspense>
				) : null}
			</div>
			<div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(20,23,26,0.22),rgba(20,23,26,0.58))]" />
			<div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
				<form
					onSubmit={(event) => {
						event.preventDefault();
						event.stopPropagation();
						void form.handleSubmit();
					}}
					className="w-full max-w-[420px] rounded-[28px] border border-zinc-200/15 bg-darkBg/58 p-6 shadow-2xl shadow-zinc-950/30 backdrop-blur-md sm:p-7"
					noValidate
				>
					<div className="mb-6 text-center">
						<h1 className="text-3xl font-somerton uppercase text-wheat">
							{messages.login.title}
						</h1>
					</div>

					<div className="space-y-4">
						<form.Field name="email">
							{(field) => {
								const errorMessage = firstErrorMessage(field.state.meta.errors);
								return (
									<div>
										<label
											htmlFor="email"
											className="mb-2 block text-sm text-zinc-300"
										>
											{messages.login.email}
										</label>
										<input
											type="email"
											id="email"
											name={field.name}
											autoComplete="username"
											spellCheck={false}
											enterKeyHint="next"
											required
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={(e) => field.handleChange(e.target.value)}
											className="w-full rounded-xl border border-zinc-500/45 bg-darkBg/75 px-4 py-3 text-zinc-200 outline-none transition-colors focus:border-purpleContrast"
											aria-invalid={errorMessage ? "true" : "false"}
										/>
										{errorMessage ? (
											<p className="mt-2 text-sm text-red-400">
												{errorMessage}
											</p>
										) : null}
									</div>
								);
							}}
						</form.Field>

						<form.Field name="password">
							{(field) => {
								const errorMessage = firstErrorMessage(field.state.meta.errors);
								return (
									<div>
										<label
											htmlFor="password"
											className="mb-2 block text-sm text-zinc-300"
										>
											{messages.login.password}
										</label>
										<div className="relative flex items-center rounded-xl border border-zinc-500/45 bg-darkBg/75">
											<input
												type={showPassword ? "text" : "password"}
												id="password"
												name={field.name}
												autoComplete="current-password"
												enterKeyHint="done"
												required
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												className="w-full bg-transparent px-4 py-3 pr-12 text-zinc-200 outline-none"
												aria-invalid={errorMessage ? "true" : "false"}
											/>
											<button
												type="button"
												onClick={() => setShowPassword((value) => !value)}
												className="absolute right-3 text-zinc-400 transition-colors hover:text-zinc-200"
												aria-label={
													showPassword
														? messages.login.hidePassword
														: messages.login.showPassword
												}
											>
												{showPassword ? <FaEye /> : <FaEyeSlash />}
											</button>
										</div>
										{errorMessage ? (
											<p className="mt-2 text-sm text-red-400">
												{errorMessage}
											</p>
										) : null}
									</div>
								);
							}}
						</form.Field>
					</div>

					{displayedError ? (
						<p role="alert" className="mt-3 text-sm text-red-400">
							{displayedError}
						</p>
					) : null}

					{enabledSocialProviders.length > 0 ? (
						<div className="mt-6 grid grid-cols-2 gap-3">
							{enabledSocialProviders.map((option) => (
								<SocialAuthButton
									key={option.provider}
									provider={option.provider}
									icon={option.icon}
									bgColor={option.bgColor}
									hoverBgColor={option.hoverBgColor}
									callbackUrl={safeReturnTo}
								/>
							))}
						</div>
					) : null}

					<div className="mt-8 flex flex-col gap-4">
						<form.Subscribe selector={(state) => state.isSubmitting}>
							{(isSubmitting) => (
								<button
									type="submit"
									className="flex w-full items-center justify-center gap-3 rounded-2xl border border-zinc-600/70 bg-purpleContrast px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/85 disabled:cursor-not-allowed disabled:bg-zinc-700/70 disabled:text-zinc-400"
									disabled={isSubmitting}
								>
									{isSubmitting ? (
										<FaSpinner
											aria-hidden="true"
											className="animate-spin text-lg motion-reduce:animate-none"
										/>
									) : (
										<FaArrowRight aria-hidden="true" className="text-lg" />
									)}
									{messages.login.title}
								</button>
							)}
						</form.Subscribe>
						<p className="text-center text-sm text-zinc-300">
							{messages.login.noAccount}
							<LocalizedLink
								href={registerHref}
								className="ml-1 underline underline-offset-4 transition-colors hover:text-wheat"
							>
								{messages.login.register}
							</LocalizedLink>
						</p>
					</div>
				</form>
			</div>
		</main>
	);
}
