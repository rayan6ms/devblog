import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { FaArrowRight, FaEye, FaEyeSlash, FaSpinner } from "react-icons/fa6";
import { apiFetchJson } from "@/api/client";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import NoiseBackground from "@/components/NoiseBackground";
import { type AuthSessionState, sanitizeReturnTo, useClientAuth } from "@/lib/auth-client";
import { withLocaleQuery } from "@/lib/i18n-shared";
import { SOCIAL_AUTH_OPTIONS } from "./auth-shared";
import SocialAuthButton from "./SocialAuthButton";
import {
	type LoginFieldErrors,
	resolveOAuthErrorMessage,
	validateLoginCredentials,
} from "./validation";

type LoginFormProps = {
	oauthError?: string;
	returnTo?: string;
};

export default function LoginForm({ oauthError, returnTo }: LoginFormProps) {
	const { locale, messages } = useI18n();
	const navigate = useNavigate();
	const headingId = useId();
	const emailErrorId = useId();
	const passwordErrorId = useId();

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
	const [showPassword, setShowPassword] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [submissionError, setSubmissionError] = useState("");

	const redirectedRef = useRef(false);
	const submittingRef = useRef(false);
	const emailInputRef = useRef<HTMLInputElement>(null);
	const passwordInputRef = useRef<HTMLInputElement>(null);

	const { isAuthed, providers, setSession } = useClientAuth();
	const safeReturnTo = useMemo(() => sanitizeReturnTo(returnTo, "/profile/me"), [returnTo]);
	const localizedReturnTo = useMemo(
		() => withLocaleQuery(safeReturnTo, locale),
		[safeReturnTo, locale],
	);
	const oauthErrorMessage = useMemo(
		() => resolveOAuthErrorMessage(oauthError, messages.login),
		[messages.login, oauthError],
	);

	useEffect(() => {
		if (isAuthed && !redirectedRef.current) {
			redirectedRef.current = true;
			void navigate({ href: localizedReturnTo, replace: true });
		}
	}, [isAuthed, localizedReturnTo, navigate]);

	const enabledSocialProviders = useMemo(
		() => SOCIAL_AUTH_OPTIONS.filter((option) => providers.includes(option.provider)),
		[providers],
	);

	const handleSubmit = useCallback(
		async (event: FormEvent<HTMLFormElement>) => {
			event.preventDefault();
			event.stopPropagation();

			if (submittingRef.current) {
				return;
			}

			const validation = validateLoginCredentials({ email, password }, messages.authValidation);
			if (!validation.valid) {
				setFieldErrors(validation.errors);
				if (validation.errors.email) {
					emailInputRef.current?.focus();
				} else if (validation.errors.password) {
					passwordInputRef.current?.focus();
				}
				return;
			}

			setFieldErrors({});
			setSubmissionError("");
			submittingRef.current = true;
			setIsSubmitting(true);

			try {
				const result = await apiFetchJson<AuthSessionState>("/api/auth/login", {
					method: "POST",
					body: JSON.stringify({
						email: validation.email,
						password: validation.password,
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
				void navigate({ href: localizedReturnTo, replace: true });
			} catch {
				setSubmissionError(messages.login.unableToLogin);
			} finally {
				submittingRef.current = false;
				setIsSubmitting(false);
			}
		},
		[
			email,
			password,
			messages.authValidation,
			messages.login,
			providers,
			setSession,
			navigate,
			localizedReturnTo,
		],
	);

	const displayedError = submissionError || oauthErrorMessage;
	const registerHref =
		safeReturnTo !== "/profile/me"
			? `/register?returnTo=${encodeURIComponent(safeReturnTo)}`
			: "/register";

	return (
		<main id="main-content" className="relative min-h-screen overflow-hidden bg-darkBg">
			<div className="pointer-events-none absolute inset-0 overflow-hidden [contain:strict]">
				<NoiseBackground />
			</div>
			<div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(20,23,26,0.22),rgba(20,23,26,0.58))]" />
			<div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
				<form
					method="post"
					aria-labelledby={headingId}
					onSubmit={handleSubmit}
					className="w-full max-w-[420px] rounded-[28px] border border-zinc-200/15 bg-darkBg/58 p-6 shadow-2xl shadow-zinc-950/30 backdrop-blur-md sm:p-7"
					noValidate
				>
					<div className="mb-6 text-center">
						<h1 id={headingId} className="text-3xl font-somerton uppercase text-wheat">
							{messages.login.title}
						</h1>
					</div>

					<div className="space-y-4">
						<div>
							<label htmlFor="email" className="mb-2 block text-sm text-zinc-300">
								{messages.login.email}
							</label>
							<input
								ref={emailInputRef}
								type="email"
								id="email"
								name="email"
								autoComplete="username"
								autoCapitalize="none"
								autoCorrect="off"
								spellCheck={false}
								enterKeyHint="next"
								required
								value={email}
								onChange={(e) => {
									setEmail(e.target.value);
									if (fieldErrors.email) {
										setFieldErrors((prev) => ({ ...prev, email: undefined }));
									}
									if (submissionError) {
										setSubmissionError("");
									}
								}}
								className="w-full rounded-xl border border-zinc-500/45 bg-darkBg/75 px-4 py-3 text-zinc-200 outline-none transition-colors focus:border-purpleContrast"
								aria-invalid={fieldErrors.email ? "true" : "false"}
								aria-describedby={fieldErrors.email ? emailErrorId : undefined}
							/>
							{fieldErrors.email ? (
								<p id={emailErrorId} role="alert" className="mt-2 text-sm text-red-400">
									{fieldErrors.email}
								</p>
							) : null}
						</div>

						<div>
							<label htmlFor="password" className="mb-2 block text-sm text-zinc-300">
								{messages.login.password}
							</label>
							<div className="relative flex items-center rounded-xl border border-zinc-500/45 bg-darkBg/75 transition-colors focus-within:border-purpleContrast">
								<input
									ref={passwordInputRef}
									type={showPassword ? "text" : "password"}
									id="password"
									name="password"
									autoComplete="current-password"
									enterKeyHint="done"
									required
									value={password}
									onChange={(e) => {
										setPassword(e.target.value);
										if (fieldErrors.password) {
											setFieldErrors((prev) => ({ ...prev, password: undefined }));
										}
										if (submissionError) {
											setSubmissionError("");
										}
									}}
									className="w-full bg-transparent px-4 py-3 pr-12 text-zinc-200 outline-none"
									aria-invalid={fieldErrors.password ? "true" : "false"}
									aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
								/>
								<button
									type="button"
									onClick={() => setShowPassword((value) => !value)}
									aria-pressed={showPassword}
									className="absolute right-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:text-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purpleContrast"
									aria-label={
										showPassword ? messages.login.hidePassword : messages.login.showPassword
									}
								>
									{showPassword ? <FaEye aria-hidden="true" /> : <FaEyeSlash aria-hidden="true" />}
								</button>
							</div>
							{fieldErrors.password ? (
								<p id={passwordErrorId} role="alert" className="mt-2 text-sm text-red-400">
									{fieldErrors.password}
								</p>
							) : null}
						</div>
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
						<button
							type="submit"
							aria-busy={isSubmitting || undefined}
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
