import { useForm, useStore } from "@tanstack/react-form";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaArrowLeft, FaFileLines, FaGlobe, FaLanguage } from "react-icons/fa6";
import type { z } from "zod";
import { apiFetchJson } from "@/api/client";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { usePendingContentImages } from "@/hooks/usePendingContentImages";
import { getLocaleLabel, type Locale, localeOptions } from "@/lib/i18n-shared";
import {
	buildPostTranslationSchema,
	MAX_POST_CONTENT,
	MAX_POST_DESCRIPTION,
	MAX_POST_THUMBNAIL_ALT,
	MAX_POST_TITLE,
} from "@/lib/validation/content";
import MarkdownEditor from "@/new_post/MarkdownEditor";

type TranslationFormData = z.input<
	ReturnType<typeof buildPostTranslationSchema>
>;
type TranslationFieldKey = keyof TranslationFormData;

type TranslationRecord = {
	locale: Locale;
	title: string;
	content: string;
	description: string;
	thumbnailAlt: string;
	updatedAt: string;
};

type Props = {
	postSlug: string;
	originalLocale: Locale;
	originalPost: {
		title: string;
		content: string;
		description: string;
		thumbnailAlt: string;
	};
	translations: TranslationRecord[];
};

type SubmitState = {
	tone: "error" | "success" | null;
	message: string;
};

function getLocaleOptions(originalLocale: Locale) {
	return localeOptions.filter((option) => option.value !== originalLocale);
}

export default function PostTranslationForm({
	postSlug,
	originalLocale,
	originalPost,
	translations,
}: Props) {
	const { messages } = useI18n();
	const schema = useMemo(
		() => buildPostTranslationSchema(messages.postValidation),
		[messages],
	);
	const availableLocales = useMemo(
		() => getLocaleOptions(originalLocale),
		[originalLocale],
	);
	const [localTranslations, setLocalTranslations] =
		useState<TranslationRecord[]>(translations);
	const initialLocale = (translations[0]?.locale ||
		availableLocales[0]?.value ||
		"en") as Locale;
	const [selectedLocale, setSelectedLocale] = useState<Locale>(initialLocale);
	const previousSelectedLocaleRef = useRef<Locale>(initialLocale);
	const [submitState, setSubmitState] = useState<SubmitState>({
		tone: null,
		message: "",
	});
	const [fieldErrors, setFieldErrors] = useState<
		Partial<Record<TranslationFieldKey, string>>
	>({});
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isResolvingUploads, setIsResolvingUploads] = useState(false);
	const submitInFlightRef = useRef(false);

	const form = useForm({
		defaultValues: {
			title: "",
			description: "",
			thumbnailAlt: "",
			content: "",
		} as TranslationFormData,
	});

	const translationsByLocale = useMemo(
		() =>
			new Map(
				localTranslations.map((translation) => [
					translation.locale,
					translation,
				]),
			),
		[localTranslations],
	);
	const activeTranslation = translationsByLocale.get(selectedLocale);
	const content = useStore(form.store, (s) => s.values.content || "");

	const translateError = useCallback(
		(message: string) => translateTranslationFieldError(message, messages),
		[messages],
	);

	const {
		queueInlineImages,
		resolveEditorImageSrc,
		resolvePendingContentUploads,
		markUploadsSaved,
	} = usePendingContentImages({
		content,
		translateError,
		fallbackUploadError: messages.newPost.imageUploadError,
	});

	useEffect(() => {
		if (previousSelectedLocaleRef.current === selectedLocale) {
			return;
		}
		previousSelectedLocaleRef.current = selectedLocale;
		setSubmitState({ tone: null, message: "" });
	}, [selectedLocale]);

	useEffect(() => {
		form.reset({
			title: activeTranslation?.title || "",
			description: activeTranslation?.description || "",
			thumbnailAlt: activeTranslation?.thumbnailAlt || "",
			content: activeTranslation?.content || "",
		});
		setFieldErrors({});
	}, [activeTranslation, form, selectedLocale]);

	function fillFromOriginal() {
		form.reset({
			title: originalPost.title,
			description: originalPost.description,
			thumbnailAlt: originalPost.thumbnailAlt,
			content: originalPost.content,
		});
		setFieldErrors({});
		setSubmitState({
			tone: "success",
			message: messages.newPost.translationCopiedFromOriginal,
		});
	}

	async function saveTranslation() {
		if (submitInFlightRef.current) {
			return;
		}

		submitInFlightRef.current = true;
		setIsSubmitting(true);
		setSubmitState({ tone: null, message: "" });
		setFieldErrors({});

		try {
			let nextContent = form.state.values.content || "";
			try {
				setIsResolvingUploads(true);
				const resolvedContent =
					await resolvePendingContentUploads(nextContent);
				if (resolvedContent !== nextContent) {
					nextContent = resolvedContent;
					form.setFieldValue("content", resolvedContent);
				}
			} catch (error) {
				setSubmitState({
					tone: "error",
					message:
						error instanceof Error
							? error.message
							: messages.newPost.imageUploadError,
				});
				return;
			} finally {
				setIsResolvingUploads(false);
			}

			const payloadToValidate: TranslationFormData = {
				...form.state.values,
				content: nextContent,
			};
			const parsed = schema.safeParse(payloadToValidate);
			if (!parsed.success) {
				const errs: Partial<Record<TranslationFieldKey, string>> = {};
				for (const issue of parsed.error.issues) {
					const key = issue.path[0] as TranslationFieldKey | undefined;
					if (key && !errs[key]) {
						errs[key] = issue.message;
					}
				}
				setFieldErrors(errs);
				return;
			}

			const res = await apiFetchJson<{ locale: string; updatedAt: string }>(
				`/api/post/${encodeURIComponent(postSlug)}/translations`,
				{
					method: "POST",
					body: JSON.stringify({
						locale: selectedLocale,
						...parsed.data,
					}),
				},
			);

			if (!res.ok) {
				setSubmitState({
					tone: "error",
					message: translateTranslationFieldError(
						res.error || messages.newPost.translationSaveError,
						messages,
					),
				});
				return;
			}

			setSubmitState({
				tone: "success",
				message: messages.newPost.translationSaveSuccess,
			});
			markUploadsSaved();
			setLocalTranslations((current) => {
				const next = current.filter(
					(translation) => translation.locale !== selectedLocale,
				);

				return [
					...next,
					{
						locale: selectedLocale,
						title: parsed.data.title.trim(),
						description: parsed.data.description?.trim() || "",
						thumbnailAlt: parsed.data.thumbnailAlt?.trim() || "",
						content: parsed.data.content.trim(),
						updatedAt: new Date().toISOString(),
					},
				].sort((left, right) => left.locale.localeCompare(right.locale));
			});
		} catch {
			setSubmitState({
				tone: "error",
				message: messages.newPost.translationSaveError,
			});
		} finally {
			setIsSubmitting(false);
			submitInFlightRef.current = false;
		}
	}

	return (
		<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-5 shadow-lg shadow-zinc-950/10 sm:p-7">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0">
					<div className="flex items-center gap-3">
						<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
							<FaLanguage />
						</div>
						<div>
							<p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
								{messages.newPost.translationEyebrow}
							</p>
							<h3 className="mt-1 text-lg font-semibold text-zinc-100">
								{messages.newPost.translationTitle}
							</h3>
						</div>
					</div>
					<p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-400">
						{messages.newPost.translationDescription}
					</p>
				</div>

				<div className="rounded-[22px] border border-zinc-700/60 bg-darkBg/45 px-4 py-3 text-right">
					<p className="text-xs uppercase tracking-[0.16em] text-zinc-500">
						{messages.newPost.language}
					</p>
					<p className="mt-1 text-lg font-semibold text-zinc-100">
						{getLocaleLabel(originalLocale)}
					</p>
					<p className="mt-1 text-sm text-zinc-500">
						{messages.newPost.translationOriginalLanguage}
					</p>
				</div>
			</div>

			{availableLocales.length === 0 ? (
				<p className="mt-5 text-sm text-zinc-400">
					{messages.newPost.translationNoLocales}
				</p>
			) : (
				<div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
					<aside className="grid min-w-0 grid-cols-1 gap-5">
						<div className="rounded-[24px] border border-zinc-700/50 bg-darkBg/45 p-4">
							<label className="block">
								<span className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
									{messages.newPost.translationLanguage}
								</span>
								<select
									value={selectedLocale}
									onChange={(event) =>
										setSelectedLocale(event.target.value as Locale)
									}
									className="mt-2 h-12 w-full rounded-2xl border border-zinc-700/50 bg-darkBg/55 px-4 text-zinc-100 outline-none transition-colors focus:border-purpleContrast/45"
								>
									{availableLocales.map((option) => (
										<option
											key={option.value}
											value={option.value}
											className="bg-greyBg text-zinc-100"
										>
											{option.label}
										</option>
									))}
								</select>
								<p className="mt-2 text-sm text-zinc-500">
									{messages.newPost.translationLanguageHelp}
								</p>
							</label>
						</div>

						<div className="rounded-[24px] border border-zinc-700/50 bg-darkBg/45 p-4">
							<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
								<FaGlobe className="text-xs text-zinc-500" />
								<span>{messages.newPost.translationExisting}</span>
							</div>
							<div className="mt-3 flex flex-wrap gap-2">
								{localTranslations.length > 0 ? (
									localTranslations.map((translation) => (
										<button
											key={translation.locale}
											type="button"
											onClick={() => setSelectedLocale(translation.locale)}
											className={`rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
												selectedLocale === translation.locale
													? "border-purpleContrast/40 bg-purpleContrast/16 text-wheat"
													: "border-zinc-700/60 bg-greyBg/70 text-zinc-300 hover:border-zinc-500/70 hover:text-wheat"
											}`}
										>
											{getLocaleLabel(translation.locale)}
										</button>
									))
								) : (
									<p className="text-sm text-zinc-500">
										{messages.newPost.translationNoneYet}
									</p>
								)}
							</div>
						</div>
					</aside>

					<div className="grid min-w-0 grid-cols-1 gap-5">
						<div className="min-w-0 rounded-[24px] border border-zinc-700/50 bg-darkBg/45 p-5">
							<div className="flex flex-wrap items-start justify-between gap-4">
								<div>
									<p className="text-xs uppercase tracking-[0.16em] text-zinc-500">
										{activeTranslation
											? messages.newPost.translationStatusExisting
											: messages.newPost.translationStatusNew}
									</p>
									<h4 className="mt-2 text-lg font-semibold text-zinc-100">
										{getLocaleLabel(selectedLocale)}
									</h4>
								</div>

								<button
									type="button"
									onClick={fillFromOriginal}
									className="rounded-full border border-zinc-700/60 bg-greyBg/70 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500/70 hover:text-wheat"
								>
									{messages.newPost.translationCopyFromOriginal}
								</button>
							</div>

							<div className="mt-5 grid min-w-0 grid-cols-1 gap-5">
								<form.Field name="title">
									{(field) => (
										<label className="block">
											<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
												<FaFileLines className="text-xs text-zinc-500" />
												<span>{messages.newPost.title}</span>
											</div>
											<input
												type="text"
												name={field.name}
												value={field.state.value || ""}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												maxLength={MAX_POST_TITLE}
												className="mt-2 h-12 w-full rounded-2xl border border-zinc-700/50 bg-darkBg/55 px-4 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
												placeholder={messages.newPost.titlePlaceholder}
											/>
											{fieldErrors.title ? (
												<p role="alert" className="mt-2 text-sm text-red-400">
													{fieldErrors.title}
												</p>
											) : null}
										</label>
									)}
								</form.Field>

								<form.Field name="description">
									{(field) => (
										<label className="block">
											<span className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
												{messages.newPost.description}
											</span>
											<textarea
												name={field.name}
												value={field.state.value || ""}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												maxLength={MAX_POST_DESCRIPTION}
												rows={3}
												className="mt-2 w-full rounded-[24px] border border-zinc-700/50 bg-darkBg/55 px-4 py-3 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
												placeholder={messages.newPost.descriptionPlaceholder}
											/>
											{fieldErrors.description ? (
												<p role="alert" className="mt-2 text-sm text-red-400">
													{fieldErrors.description}
												</p>
											) : null}
										</label>
									)}
								</form.Field>

								<form.Field name="thumbnailAlt">
									{(field) => (
										<label className="block">
											<span className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
												{messages.newPost.thumbnailAlt}
											</span>
											<textarea
												name={field.name}
												value={field.state.value || ""}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												maxLength={MAX_POST_THUMBNAIL_ALT}
												rows={3}
												className="mt-2 w-full rounded-[24px] border border-zinc-700/50 bg-darkBg/55 px-4 py-3 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
												placeholder={messages.newPost.thumbnailAltPlaceholder}
											/>
											{fieldErrors.thumbnailAlt ? (
												<p role="alert" className="mt-2 text-sm text-red-400">
													{fieldErrors.thumbnailAlt}
												</p>
											) : null}
										</label>
									)}
								</form.Field>

								<div>
									<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
										<FaFileLines className="text-xs text-zinc-500" />
										<span>{messages.newPost.bodyTitle}</span>
									</div>
									<p className="mt-2 text-sm leading-6 text-zinc-500">
										{messages.newPost.translationBodyDescription}
									</p>
									<div className="mt-4">
										<form.Field name="content">
											{(field) => (
												<MarkdownEditor
													value={field.state.value || ""}
													onChange={(next) => field.handleChange(next)}
													maxLength={MAX_POST_CONTENT}
													disabled={isSubmitting || isResolvingUploads}
													onInsertImages={queueInlineImages}
													resolveImageSrc={resolveEditorImageSrc}
												/>
											)}
										</form.Field>
									</div>
									{fieldErrors.content ? (
										<p role="alert" className="mt-2 text-sm text-red-400">
											{fieldErrors.content}
										</p>
									) : null}
								</div>
							</div>
						</div>

						{submitState.message ? (
							<div
								role={submitState.tone === "error" ? "alert" : "status"}
								className={`rounded-[22px] border px-4 py-3 text-sm ${
									submitState.tone === "error"
										? "border-red-500/25 bg-red-500/10 text-red-200"
										: "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
								}`}
							>
								{submitState.message}
							</div>
						) : null}

						<div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
							<LocalizedLink
								href={`/post/${postSlug}`}
								className="inline-flex items-center justify-center gap-2 rounded-full border border-zinc-700/60 bg-darkBg/55 px-5 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500/70 hover:text-wheat"
							>
								<FaArrowLeft className="text-xs" />
								{messages.newPost.translationBackToPost}
							</LocalizedLink>
							<button
								type="button"
								onClick={() => void saveTranslation()}
								disabled={isSubmitting || isResolvingUploads}
								className="rounded-full border border-purpleContrast/40 bg-purpleContrast/16 px-5 py-3 text-sm font-semibold text-wheat transition-colors hover:bg-purpleContrast/24 disabled:cursor-not-allowed disabled:opacity-50"
							>
								{isSubmitting || isResolvingUploads
									? messages.newPost.translationSaving
									: messages.newPost.translationSave}
							</button>
						</div>
					</div>
				</div>
			)}
		</section>
	);
}

function translateTranslationFieldError(
	message: string,
	messages: ReturnType<typeof useI18n>["messages"],
) {
	switch (message) {
		case "Post language is required.":
			return messages.postValidation.localeRequired;
		case "Please correct the translation fields.":
		case "Unable to save the translation right now.":
			return messages.newPost.translationSaveError;
		case "Unable to upload image.":
		case "Unable to upload image right now.":
		case "BLOB_READ_WRITE_TOKEN is not configured.":
		case "Image file is required.":
		case "Only JPG, PNG, WEBP, and GIF files are supported.":
		case "Images must be 4MB or smaller.":
		case "Unauthorized":
		case "You do not have permission to upload images.":
			return messages.newPost.imageUploadError;
		case "Translations must use a different language from the original post.":
			return messages.newPost.translationMustDiffer;
		default:
			return message;
	}
}
