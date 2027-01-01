import type React from "react";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	FaArrowsRotate,
	FaCircleCheck,
	FaClock,
	FaFileLines,
	FaImage,
	FaLink,
	FaPaperPlane,
	FaPenNib,
	FaTags,
} from "react-icons/fa6";
import { apiFetchJson } from "@/api/client";
import { useI18n } from "@/components/LocaleProvider";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { usePendingContentImages } from "@/hooks/usePendingContentImages";
import { localeOptions } from "@/lib/i18n-shared";
import {
	ACCEPTED_IMAGE_TYPES,
	deleteUploadedImageUrls,
	validateImageFile,
} from "@/lib/image-upload";
import { countMarkdownWords, generatePostDescription, slugifyPostValue } from "@/lib/post-shared";
import CircleProgress from "./CircleProgress";
import { type DraftStore, useDraftField, useDraftSelector, useDraftStore } from "./draft-store";
import MainTagInput from "./MainTagInput";
import MarkdownEditor from "./MarkdownEditor";
import TagsInput from "./TagsInput";
import {
	MAX_POST_CONTENT,
	MAX_POST_DESCRIPTION,
	MAX_POST_SLUG,
	MAX_POST_THUMBNAIL_ALT,
	MAX_POST_TITLE,
	type PostFieldErrors,
	type PostFieldKey,
	type PostFormValues,
	type PostStatus,
	validatePostDraft,
} from "./validation";

type Mode = "create" | "edit";

type FormProps = {
	mainTagsOptions: string[];
	mode?: Mode;
	initialValues?: Partial<PostFormValues> & {
		authorName?: string;
	};
	existingSlug?: string;
};

type PendingThumbnailImage = {
	file: File;
	previewUrl: string;
};

type SubmitState = {
	tone: "error" | "success" | null;
	message: string;
};

type ReadinessSnapshot = {
	hasTitle: boolean;
	hasThumbnail: boolean;
	hasMainTag: boolean;
	hasTags: boolean;
	hasDescription: boolean;
	hasBody: boolean;
	tagCount: number;
	postLocale: PostFormValues["locale"];
	status: PostStatus;
};

function readinessSnapshotsEqual(a: ReadinessSnapshot, b: ReadinessSnapshot) {
	return (
		a.hasTitle === b.hasTitle &&
		a.hasThumbnail === b.hasThumbnail &&
		a.hasMainTag === b.hasMainTag &&
		a.hasTags === b.hasTags &&
		a.hasDescription === b.hasDescription &&
		a.hasBody === b.hasBody &&
		a.tagCount === b.tagCount &&
		a.postLocale === b.postLocale &&
		a.status === b.status
	);
}

const LocaleField = memo(function LocaleField({
	store,
	error,
}: {
	store: DraftStore<PostFormValues>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "locale");

	return (
		<label className="block">
			<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
				<FaLink className="text-xs text-zinc-500" />
				<span>{messages.newPost.language}</span>
			</div>
			<select
				name="locale"
				value={value}
				onChange={(e) => store.setField("locale", e.target.value as PostFormValues["locale"])}
				className="mt-2 h-12 w-full rounded-2xl border border-zinc-700/50 bg-darkBg/55 px-4 text-zinc-100 outline-none transition-colors focus:border-purpleContrast/45"
			>
				{localeOptions.map((option) => (
					<option key={option.value} value={option.value} className="bg-greyBg text-zinc-100">
						{option.label}
					</option>
				))}
			</select>
			<p className="mt-2 text-sm text-zinc-500">{messages.newPost.languageHelp}</p>
			{error ? (
				<p role="alert" className="mt-1 text-sm text-red-400">
					{error}
				</p>
			) : null}
		</label>
	);
});

const TitleField = memo(function TitleField({
	store,
	slugTouchedRef,
	error,
}: {
	store: DraftStore<PostFormValues>;
	slugTouchedRef: React.RefObject<boolean>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "title");
	const len = value.length;

	return (
		<label className="block">
			<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
				<FaPenNib className="text-xs text-zinc-500" />
				<span>{messages.newPost.title}</span>
			</div>
			<input
				type="text"
				name="title"
				value={value}
				onChange={(e) => {
					const nextTitle = e.target.value;
					if (slugTouchedRef.current) {
						store.setField("title", nextTitle);
					} else {
						store.setFields({
							title: nextTitle,
							slug: slugifyPostValue(nextTitle).slice(0, MAX_POST_SLUG),
						});
					}
				}}
				maxLength={MAX_POST_TITLE}
				className="mt-2 h-12 w-full rounded-2xl border border-zinc-700/50 bg-darkBg/55 px-4 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
				placeholder={messages.newPost.titlePlaceholder}
			/>
			<div className="mt-2 flex items-center justify-between">
				<p className="text-sm text-red-400">{error}</p>
				<CircleProgress
					size={26}
					progress={(MAX_POST_TITLE - len) / MAX_POST_TITLE}
					remaining={MAX_POST_TITLE - len}
				/>
			</div>
		</label>
	);
});

const SlugField = memo(function SlugField({
	store,
	slugTouchedRef,
	error,
}: {
	store: DraftStore<PostFormValues>;
	slugTouchedRef: React.RefObject<boolean>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "slug");

	return (
		<label className="block">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
					<FaLink className="text-xs text-zinc-500" />
					<span>{messages.newPost.slug}</span>
				</div>
				<button
					type="button"
					onClick={() => {
						slugTouchedRef.current = false;
						store.setField(
							"slug",
							slugifyPostValue(store.getField("title")).slice(0, MAX_POST_SLUG),
						);
					}}
					className="inline-flex items-center gap-2 text-sm text-zinc-500 transition-colors hover:text-wheat"
				>
					<FaArrowsRotate className="text-xs" />
					{messages.newPost.regenerate}
				</button>
			</div>
			<input
				type="text"
				name="slug"
				value={value}
				onChange={(e) => {
					slugTouchedRef.current = true;
					store.setField("slug", e.target.value);
				}}
				maxLength={MAX_POST_SLUG}
				className="mt-2 h-12 w-full rounded-2xl border border-zinc-700/50 bg-darkBg/55 px-4 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
				placeholder={messages.newPost.slugPlaceholder}
			/>
			<p className="mt-2 text-sm text-zinc-500">
				{messages.newPost.finalUrl(value || messages.newPost.slugPlaceholder)}
			</p>
			{error ? (
				<p role="alert" className="mt-1 text-sm text-red-400">
					{error}
				</p>
			) : null}
		</label>
	);
});

const DescriptionField = memo(function DescriptionField({
	store,
	error,
}: {
	store: DraftStore<PostFormValues>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "description");

	return (
		<label className="block">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
					<FaFileLines className="text-xs text-zinc-500" />
					<span>{messages.newPost.description}</span>
				</div>
				<button
					type="button"
					onClick={() => {
						const generated = generatePostDescription(
							store.getField("content"),
							MAX_POST_DESCRIPTION,
						);
						store.setField("description", generated);
					}}
					className="inline-flex items-center gap-2 text-sm text-zinc-500 transition-colors hover:text-wheat"
				>
					<FaArrowsRotate className="text-xs" />
					{messages.newPost.generateFromContent}
				</button>
			</div>
			<textarea
				name="description"
				value={value}
				onChange={(e) => store.setField("description", e.target.value)}
				maxLength={MAX_POST_DESCRIPTION}
				rows={3}
				className="mt-2 w-full rounded-[24px] border border-zinc-700/50 bg-darkBg/55 px-4 py-3 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
				placeholder={messages.newPost.descriptionPlaceholder}
			/>
			<div className="mt-2 flex items-center justify-between">
				<p className="text-sm text-red-400">{error}</p>
				<span className="text-sm text-zinc-500">
					{value.length}/{MAX_POST_DESCRIPTION}
				</span>
			</div>
		</label>
	);
});

const ThumbnailPreviewField = memo(function ThumbnailPreviewField({
	store,
	pendingPreviewUrl,
	onThumbnailSelected,
	error,
}: {
	store: DraftStore<PostFormValues>;
	pendingPreviewUrl?: string;
	onThumbnailSelected: (event: React.ChangeEvent<HTMLInputElement>) => void;
	error?: string;
}) {
	const { messages } = useI18n();
	const thumbnail = useDraftField(store, "thumbnail");
	const thumbnailAlt = useDraftField(store, "thumbnailAlt");
	const thumbnailPreview = pendingPreviewUrl || thumbnail;

	return (
		<div>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
						<FaImage className="text-xs text-zinc-500" />
						<span>{messages.newPost.thumbnail}</span>
					</p>
					<p className="mt-2 text-sm leading-6 text-zinc-500">
						{messages.newPost.thumbnailDescription}
					</p>
				</div>

				<label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-purpleContrast/35 bg-purpleContrast/18 px-4 py-2 text-sm font-semibold text-wheat transition-colors hover:bg-purpleContrast/26 focus-within:ring-2 focus-within:ring-purpleContrast sm:shrink-0">
					<input
						type="file"
						accept={ACCEPTED_IMAGE_TYPES.join(",")}
						className="sr-only"
						onChange={onThumbnailSelected}
					/>
					<FaImage className="text-sm" />
					{messages.newPost.upload}
				</label>
			</div>

			{thumbnailPreview ? (
				<div className="mt-4 overflow-hidden rounded-[24px] border border-zinc-700/50 bg-darkBg/45">
					<img
						src={thumbnailPreview}
						alt={thumbnailAlt || messages.newPost.thumbnailPreviewAlt}
						width={800}
						height={500}
						decoding="async"
						className="aspect-[16/10] w-full object-cover"
					/>
				</div>
			) : (
				<div className="mt-4 flex aspect-[16/10] items-center justify-center rounded-[24px] border border-dashed border-zinc-700/60 bg-darkBg/30 text-center text-zinc-500">
					{messages.newPost.thumbnailEmpty}
				</div>
			)}
			{error ? (
				<p role="alert" className="mt-3 text-sm text-red-400">
					{error}
				</p>
			) : null}
		</div>
	);
});

const ThumbnailAltField = memo(function ThumbnailAltField({
	store,
	error,
}: {
	store: DraftStore<PostFormValues>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "thumbnailAlt");

	return (
		<label className="block">
			<div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
				<FaLink className="text-xs text-zinc-500" />
				<span>{messages.newPost.thumbnailAlt}</span>
			</div>
			<textarea
				name="thumbnailAlt"
				value={value}
				onChange={(e) => store.setField("thumbnailAlt", e.target.value)}
				maxLength={MAX_POST_THUMBNAIL_ALT}
				rows={5}
				className="mt-2 w-full rounded-[24px] border border-zinc-700/50 bg-darkBg/55 px-4 py-3 text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast/45"
				placeholder={messages.newPost.thumbnailAltPlaceholder}
			/>
			<div className="mt-2 flex items-center justify-between">
				<p className="text-sm text-red-400">{error}</p>
				<span className="text-sm text-zinc-500">
					{value.length}/{MAX_POST_THUMBNAIL_ALT}
				</span>
			</div>
		</label>
	);
});

const ReadTimeBadge = memo(function ReadTimeBadge({
	store,
}: {
	store: DraftStore<PostFormValues>;
}) {
	const { messages } = useI18n();
	const content = useDraftField(store, "content");
	const deferredContent = useDeferredValue(content);
	const readingTime = useMemo(
		() => Math.max(1, Math.round(countMarkdownWords(deferredContent) / 220)),
		[deferredContent],
	);

	return (
		<div className="rounded-[22px] border border-zinc-700/60 bg-darkBg/45 px-4 py-3 text-right sm:shrink-0">
			<p className="text-xs uppercase tracking-[0.16em] text-zinc-500">
				<FaClock className="mr-2 inline text-xs" />
				{messages.newPost.readTime}
			</p>
			<p className="mt-1 text-lg font-semibold text-zinc-100">
				{messages.newPost.editorReadTime(readingTime)}
			</p>
		</div>
	);
});

const DeferredWordCount = memo(function DeferredWordCount({
	store,
}: {
	store: DraftStore<PostFormValues>;
}) {
	const { messages } = useI18n();
	const content = useDraftField(store, "content");
	const deferredContent = useDeferredValue(content);
	const wordCount = useMemo(() => countMarkdownWords(deferredContent), [deferredContent]);

	return <p>{messages.newPost.wordCount(wordCount)}</p>;
});

const ContentEditorField = memo(function ContentEditorField({
	store,
	disabled,
	onInsertImages,
	resolveImageSrc,
	pruneRemovedImages,
	toolbarPortal,
	error,
}: {
	store: DraftStore<PostFormValues>;
	disabled: boolean;
	onInsertImages: (files: File[]) => Array<{ name: string; url: string }>;
	resolveImageSrc: (src: string) => string;
	pruneRemovedImages: (nextContent: string) => void;
	toolbarPortal: HTMLDivElement | null;
	error?: string;
}) {
	const content = useDraftField(store, "content");
	const handleChange = useCallback(
		(next: string) => {
			store.setField("content", next);
			pruneRemovedImages(next);
		},
		[pruneRemovedImages, store],
	);

	return (
		<>
			<MarkdownEditor
				value={content}
				onChange={handleChange}
				maxLength={MAX_POST_CONTENT}
				disabled={disabled}
				onInsertImages={onInsertImages}
				resolveImageSrc={resolveImageSrc}
				toolbarPortal={toolbarPortal}
			/>
			<div className="mt-3 flex items-center justify-between">
				<p className="text-sm text-red-400">{error}</p>
				<CircleProgress
					size={26}
					progress={(MAX_POST_CONTENT - Math.max(0, content.length)) / MAX_POST_CONTENT}
					remaining={MAX_POST_CONTENT - content.length}
				/>
			</div>
		</>
	);
});

const MainTagField = memo(function MainTagField({
	store,
	suggestions,
	error,
}: {
	store: DraftStore<PostFormValues>;
	suggestions: string[];
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "mainTag");
	const handleChange = useCallback((next: string) => store.setField("mainTag", next), [store]);

	return (
		<div>
			<span className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
				{messages.newPost.mainTag}
			</span>
			<div className="mt-2">
				<MainTagInput suggestions={suggestions} value={value} onChange={handleChange} />
			</div>
			{error ? (
				<p role="alert" className="mt-2 text-sm text-red-400">
					{error}
				</p>
			) : null}
		</div>
	);
});

const TagsField = memo(function TagsField({
	store,
	error,
}: {
	store: DraftStore<PostFormValues>;
	error?: string;
}) {
	const { messages } = useI18n();
	const value = useDraftField(store, "tags");
	const handleChange = useCallback((next: string[]) => store.setField("tags", next), [store]);

	return (
		<div>
			<span className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
				{messages.newPost.tags}
			</span>
			<div className="mt-2">
				<TagsInput value={value} onChange={handleChange} />
			</div>
			{error ? (
				<p role="alert" className="mt-2 text-sm text-red-400">
					{error}
				</p>
			) : null}
		</div>
	);
});

const ReadinessSidebarCard = memo(function ReadinessSidebarCard({
	store,
	hasPendingThumbnail,
	statusDetails,
}: {
	store: DraftStore<PostFormValues>;
	hasPendingThumbnail: boolean;
	statusDetails: Record<PostStatus, { label: string; description: string }>;
}) {
	const { messages } = useI18n();
	const selectReadiness = useCallback(
		(vals: PostFormValues): ReadinessSnapshot => ({
			hasTitle: vals.title.trim().length >= 3,
			hasThumbnail: Boolean(vals.thumbnail),
			hasMainTag: Boolean(vals.mainTag.trim()),
			hasTags: vals.tags.length > 0,
			hasDescription: vals.description.trim().length >= 20,
			hasBody: vals.content.trim().length >= 120,
			tagCount: vals.tags.length,
			postLocale: vals.locale,
			status: vals.status || "draft",
		}),
		[],
	);
	const readiness = useDraftSelector(store, selectReadiness, readinessSnapshotsEqual);

	const checklist = [
		{
			label: messages.newPost.checklistTitleSet,
			done: readiness.hasTitle,
		},
		{
			label: messages.newPost.checklistThumbnailUploaded,
			done: hasPendingThumbnail || readiness.hasThumbnail,
		},
		{
			label: messages.newPost.checklistMainTagChosen,
			done: readiness.hasMainTag,
		},
		{
			label: messages.newPost.checklistSupportingTagsAdded,
			done: readiness.hasTags,
		},
		{
			label: messages.newPost.checklistDescriptionReady,
			done: readiness.hasDescription,
		},
		{
			label: messages.newPost.checklistBodyHasSubstance,
			done: readiness.hasBody,
		},
	];

	return (
		<section className="rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-6 shadow-lg shadow-zinc-950/10">
			<div className="flex items-center gap-3">
				<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
					<FaCircleCheck />
				</div>
				<div>
					<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
						{messages.newPost.readinessEyebrow}
					</p>
					<h3 className="mt-1 text-lg font-semibold text-zinc-100">
						{messages.newPost.readinessTitle}
					</h3>
				</div>
			</div>
			<div className="mt-5 grid gap-3">
				{checklist.map((item) => (
					<div
						key={item.label}
						className="flex items-center justify-between rounded-[18px] border border-zinc-700/50 bg-darkBg/45 px-4 py-3 text-sm"
					>
						<span className="text-zinc-300">{item.label}</span>
						<span className={item.done ? "text-emerald-400" : "text-zinc-500"}>
							{item.done ? messages.newPost.ready : messages.newPost.missing}
						</span>
					</div>
				))}
			</div>

			<div className="mt-5 rounded-[22px] border border-zinc-700/50 bg-darkBg/45 p-4 text-sm text-zinc-400">
				<DeferredWordCount store={store} />
				<p className="mt-2">{messages.newPost.tagCount(readiness.tagCount)}</p>
				<p className="mt-2 capitalize">
					{messages.newPost.currentTarget(statusDetails[readiness.status].label)}
				</p>
				<p className="mt-2">
					{messages.newPost.currentLanguage(
						localeOptions.find((option) => option.value === readiness.postLocale)?.label ||
							readiness.postLocale ||
							"en",
					)}
				</p>
			</div>
		</section>
	);
});

const PublishStatusButtons = memo(function PublishStatusButtons({
	store,
	statusDetails,
	isSubmitting,
	isResolvingUploads,
	onSubmitStatus,
}: {
	store: DraftStore<PostFormValues>;
	statusDetails: Record<PostStatus, { label: string; description: string }>;
	isSubmitting: boolean;
	isResolvingUploads: boolean;
	onSubmitStatus: (nextStatus: PostStatus) => void;
}) {
	const { messages } = useI18n();
	const status = useDraftField(store, "status");

	return (
		<div className="mt-5 grid gap-3">
			{(
				Object.entries(statusDetails) as Array<[PostStatus, (typeof statusDetails)[PostStatus]]>
			).map(([nextStatus, details]) => (
				<button
					key={nextStatus}
					type="button"
					onClick={() => onSubmitStatus(nextStatus)}
					disabled={isSubmitting || isResolvingUploads}
					className={`rounded-[22px] border px-4 py-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
						status === nextStatus
							? "border-purpleContrast/40 bg-purpleContrast/16"
							: "border-zinc-700/50 bg-darkBg/45 hover:border-zinc-500/60"
					}`}
				>
					<p className="text-sm font-semibold text-zinc-100">
						{(isSubmitting && status === nextStatus) || isResolvingUploads
							? messages.newPost.saving
							: details.label}
					</p>
					<p className="mt-1 text-sm leading-6 text-zinc-400">{details.description}</p>
				</button>
			))}
		</div>
	);
});

export default function Form({
	mainTagsOptions,
	mode = "create",
	initialValues,
	existingSlug,
}: FormProps) {
	const { locale, messages } = useI18n();
	const { push } = useLocaleNavigation();
	const [submitState, setSubmitState] = useState<SubmitState>({
		tone: null,
		message: "",
	});
	const [fieldErrors, setFieldErrors] = useState<PostFieldErrors>({});
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isResolvingUploads, setIsResolvingUploads] = useState(false);
	const slugTouchedRef = useRef(Boolean(initialValues?.slug?.trim()));
	const [pendingThumbnail, setPendingThumbnail] = useState<PendingThumbnailImage | null>(null);
	const unsavedThumbnailUrlRef = useRef<string | null>(null);
	const previousPendingThumbnailRef = useRef<PendingThumbnailImage | null>(null);
	const submitInFlightRef = useRef(false);
	const [markdownToolbarPortal, setMarkdownToolbarPortal] = useState<HTMLDivElement | null>(null);

	const defaultValues = useMemo<PostFormValues>(() => {
		const initialTitle = initialValues?.title ?? "";
		const initialSlug = initialValues?.slug ?? "";
		const resolvedSlug =
			initialSlug || (initialTitle ? slugifyPostValue(initialTitle).slice(0, MAX_POST_SLUG) : "");
		return {
			locale: initialValues?.locale ?? locale,
			title: initialTitle,
			slug: resolvedSlug,
			content: initialValues?.content ?? "",
			thumbnail: initialValues?.thumbnail ?? "",
			thumbnailAlt: initialValues?.thumbnailAlt ?? "",
			description: initialValues?.description ?? "",
			mainTag: initialValues?.mainTag ?? "",
			tags: initialValues?.tags ?? [],
			status: initialValues?.status ?? "draft",
		};
	}, [initialValues, locale]);

	const store = useDraftStore<PostFormValues>(defaultValues);

	const translateError = useCallback(
		(message: string) => translatePostFieldError(message, messages),
		[messages],
	);

	const {
		uploadImage,
		queueInlineImages,
		resolveEditorImageSrc,
		resolvePendingContentUploads,
		pruneRemovedImages,
		markUploadsSaved,
		resetPendingUploads,
	} = usePendingContentImages({
		translateError,
		fallbackUploadError: messages.newPost.imageUploadError,
	});

	const statusDetails = useMemo<Record<PostStatus, { label: string; description: string }>>(
		() => ({
			draft: {
				label: messages.newPost.statusDraftLabel,
				description: messages.newPost.statusDraftDescription,
			},
			pending_review: {
				label: messages.newPost.statusPendingReviewLabel,
				description: messages.newPost.statusPendingReviewDescription,
			},
			published: {
				label: messages.newPost.statusPublishedLabel,
				description: messages.newPost.statusPublishedDescription,
			},
		}),
		[
			messages.newPost.statusDraftDescription,
			messages.newPost.statusDraftLabel,
			messages.newPost.statusPendingReviewDescription,
			messages.newPost.statusPendingReviewLabel,
			messages.newPost.statusPublishedDescription,
			messages.newPost.statusPublishedLabel,
		],
	);

	useEffect(() => {
		const previous = previousPendingThumbnailRef.current;
		if (previous && previous !== pendingThumbnail) {
			URL.revokeObjectURL(previous.previewUrl);
		}
		previousPendingThumbnailRef.current = pendingThumbnail;
	}, [pendingThumbnail]);

	useEffect(
		() => () => {
			if (previousPendingThumbnailRef.current) {
				URL.revokeObjectURL(previousPendingThumbnailRef.current.previewUrl);
			}
			if (unsavedThumbnailUrlRef.current) {
				void deleteUploadedImageUrls([unsavedThumbnailUrlRef.current]);
			}
		},
		[],
	);

	const handleThumbnailSelected = useCallback(
		(event: React.ChangeEvent<HTMLInputElement>) => {
			const file = event.target.files?.[0];
			if (!file) {
				return;
			}

			try {
				const validationError = validateImageFile(file);
				if (validationError) {
					throw new Error(validationError);
				}

				if (unsavedThumbnailUrlRef.current) {
					void deleteUploadedImageUrls([unsavedThumbnailUrlRef.current]);
					unsavedThumbnailUrlRef.current = null;
				}
				setFieldErrors((prev) => ({ ...prev, thumbnail: undefined }));
				setPendingThumbnail({
					file,
					previewUrl: URL.createObjectURL(file),
				});
				if (!store.getField("thumbnailAlt").trim()) {
					store.setFields({
						thumbnail: "",
						thumbnailAlt: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
					});
				} else {
					store.setField("thumbnail", "");
				}
			} catch (error) {
				setFieldErrors((prev) => ({
					...prev,
					thumbnail:
						error instanceof Error
							? translatePostFieldError(error.message, messages)
							: messages.newPost.thumbnailUploadError,
				}));
			}

			event.target.value = "";
		},
		[messages, store],
	);

	const submitPost = useCallback(
		async (nextStatus: PostStatus) => {
			if (submitInFlightRef.current) {
				return;
			}

			submitInFlightRef.current = true;
			setIsSubmitting(true);
			setSubmitState({ tone: null, message: "" });
			setFieldErrors({});
			store.setField("status", nextStatus);

			try {
				let nextThumbnail = store.getField("thumbnail");
				let nextContent = store.getField("content");

				try {
					setIsResolvingUploads(true);
					if (pendingThumbnail) {
						const upload = await uploadImage(pendingThumbnail.file);
						unsavedThumbnailUrlRef.current = upload.url;
						nextThumbnail = upload.url;
						store.setField("thumbnail", upload.url);
						setPendingThumbnail(null);
					}
					const resolvedContent = await resolvePendingContentUploads(nextContent);
					if (resolvedContent !== nextContent) {
						nextContent = resolvedContent;
						store.setField("content", resolvedContent);
					}
				} catch (error) {
					setSubmitState({
						tone: "error",
						message: error instanceof Error ? error.message : messages.newPost.imageUploadError,
					});
					return;
				} finally {
					setIsResolvingUploads(false);
				}

				const payloadToValidate: PostFormValues = {
					...store.getValues(),
					status: nextStatus,
					content: nextContent,
					thumbnail: nextThumbnail,
				};
				const parsed = validatePostDraft(payloadToValidate, messages.postValidation);
				if (!parsed.ok) {
					setFieldErrors(parsed.errors);
					return;
				}

				const endpoint =
					mode === "edit" && existingSlug
						? `/api/post/${encodeURIComponent(existingSlug)}`
						: "/api/post";

				const res = await apiFetchJson<{
					slug?: string;
					status?: PostStatus;
					fields?: Partial<Record<PostFieldKey, string[] | undefined>>;
				}>(endpoint, {
					method: mode === "edit" ? "PATCH" : "POST",
					body: JSON.stringify({
						...parsed.data,
						status: nextStatus,
					}),
				});

				if (!res.ok) {
					setSubmitState({
						tone: "error",
						message: translatePostFieldError(res.error || messages.newPost.submitError, messages),
					});
					return;
				}

				setSubmitState({
					tone: "success",
					message:
						nextStatus === "published"
							? messages.newPost.submitSuccessPublished
							: nextStatus === "pending_review"
								? messages.newPost.submitSuccessReview
								: messages.newPost.submitSuccessDraft,
				});

				if (res.data?.slug) {
					markUploadsSaved();
					unsavedThumbnailUrlRef.current = null;
					push(
						res.data.status === "published"
							? `/post/${res.data.slug}`
							: `/post/${res.data.slug}/edit`,
					);
				}
			} catch {
				setSubmitState({
					tone: "error",
					message: messages.newPost.submitError,
				});
			} finally {
				setIsSubmitting(false);
				submitInFlightRef.current = false;
			}
		},
		[
			existingSlug,
			markUploadsSaved,
			messages,
			mode,
			pendingThumbnail,
			push,
			resolvePendingContentUploads,
			store,
			uploadImage,
		],
	);

	const handleSubmitStatus = useCallback(
		(nextStatus: PostStatus) => {
			void submitPost(nextStatus);
		},
		[submitPost],
	);

	function renderSubmitFeedback() {
		if (!submitState.message) {
			return null;
		}

		return (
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
		);
	}

	return (
		<form className="w-full min-w-0" onSubmit={(event) => event.preventDefault()}>
			<div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
				<div className="grid min-w-0 grid-cols-1 gap-6">
					<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-5 shadow-lg shadow-zinc-950/10 sm:p-7">
						<div className="flex flex-wrap items-start justify-between gap-4">
							<div className="min-w-0">
								<div className="flex items-center gap-3">
									<div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
										<FaPenNib />
									</div>
									<div>
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{mode === "edit"
												? messages.newPost.editorEyebrowEdit
												: messages.newPost.editorEyebrowCreate}
										</p>
										<h2 className="mt-2 text-3xl font-somerton text-wheat">
											{mode === "edit"
												? messages.newPost.editorTitleEdit
												: messages.newPost.editorTitleCreate}
										</h2>
									</div>
								</div>
								<p className="mt-3 max-w-2xl text-sm leading-7 text-zinc-400">
									{messages.newPost.editorDescription}
								</p>
							</div>

							<div className="rounded-[24px] border border-zinc-700/60 bg-darkBg/45 px-4 py-3 text-right">
								<p className="text-xs uppercase tracking-[0.16em] text-zinc-500">
									{messages.newPost.mode}
								</p>
								<p className="mt-1 text-lg font-semibold text-zinc-100">
									{mode === "edit" ? messages.newPost.modeEditing : messages.newPost.modeCreating}
								</p>
								<p className="mt-1 text-sm text-zinc-500">
									{initialValues?.authorName || messages.newPost.defaultAuthor}
								</p>
							</div>
						</div>
					</section>

					<section className="rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-6 shadow-lg shadow-zinc-950/10 [contain:layout_style] sm:p-7">
						<div className="mb-5 flex items-center gap-3">
							<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
								<FaFileLines />
							</div>
							<div>
								<p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
									{messages.newPost.storySetupEyebrow}
								</p>
								<h3 className="mt-1 text-lg font-semibold text-zinc-100">
									{messages.newPost.storySetupTitle}
								</h3>
							</div>
						</div>
						<div className="grid gap-5">
							<LocaleField store={store} error={fieldErrors.locale} />
							<TitleField store={store} slugTouchedRef={slugTouchedRef} error={fieldErrors.title} />
							<SlugField store={store} slugTouchedRef={slugTouchedRef} error={fieldErrors.slug} />
							<DescriptionField store={store} error={fieldErrors.description} />
						</div>
					</section>

					<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-5 shadow-lg shadow-zinc-950/10 [contain:layout_style] sm:p-7">
						<div className="mb-5 flex items-center gap-3">
							<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
								<FaImage />
							</div>
							<div>
								<p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
									{messages.newPost.visualsEyebrow}
								</p>
								<h3 className="mt-1 text-lg font-semibold text-zinc-100">
									{messages.newPost.visualsTitle}
								</h3>
							</div>
						</div>
						<div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
							<ThumbnailPreviewField
								store={store}
								pendingPreviewUrl={pendingThumbnail?.previewUrl}
								onThumbnailSelected={handleThumbnailSelected}
								error={fieldErrors.thumbnail}
							/>
							<ThumbnailAltField store={store} error={fieldErrors.thumbnailAlt} />
						</div>
					</section>

					<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-5 shadow-lg shadow-zinc-950/10 [contain:layout_style] sm:p-7">
						<div className="mb-5 flex flex-wrap items-center justify-between gap-4">
							<div className="min-w-0">
								<div className="flex items-center gap-3">
									<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
										<FaPenNib />
									</div>
									<div>
										<p className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-300">
											{messages.newPost.bodyEyebrow}
										</p>
										<h3 className="mt-1 text-lg font-semibold text-zinc-100">
											{messages.newPost.bodyTitle}
										</h3>
									</div>
								</div>
								<p className="mt-2 text-sm leading-6 text-zinc-500">
									{messages.newPost.bodyDescription}
								</p>
							</div>
							<ReadTimeBadge store={store} />
						</div>

						<ContentEditorField
							store={store}
							disabled={isSubmitting || isResolvingUploads}
							onInsertImages={queueInlineImages}
							resolveImageSrc={resolveEditorImageSrc}
							pruneRemovedImages={pruneRemovedImages}
							toolbarPortal={markdownToolbarPortal}
							error={fieldErrors.content}
						/>
						{submitState.message ? <div className="mt-4">{renderSubmitFeedback()}</div> : null}
					</section>
				</div>

				<aside className="grid min-w-0 grid-cols-1 gap-6 xl:sticky xl:top-24 xl:self-start">
					<section className="rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-6 shadow-lg shadow-zinc-950/10">
						<div className="flex items-center gap-3">
							<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
								<FaTags />
							</div>
							<div>
								<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
									{messages.newPost.taxonomyEyebrow}
								</p>
								<h3 className="mt-1 text-lg font-semibold text-zinc-100">
									{messages.newPost.taxonomyTitle}
								</h3>
							</div>
						</div>

						<div className="mt-5 grid gap-5">
							<MainTagField
								store={store}
								suggestions={mainTagsOptions}
								error={fieldErrors.mainTag}
							/>
							<TagsField store={store} error={fieldErrors.tags} />
						</div>
					</section>

					<ReadinessSidebarCard
						store={store}
						hasPendingThumbnail={Boolean(pendingThumbnail?.previewUrl)}
						statusDetails={statusDetails}
					/>

					<section className="rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-6 shadow-lg shadow-zinc-950/10">
						<div className="mb-5 flex items-center gap-3">
							<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
								<FaPenNib />
							</div>
							<div>
								<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
									{messages.newPost.editorControlsEyebrow}
								</p>
								<h3 className="mt-1 text-lg font-semibold text-zinc-100">
									{messages.newPost.editorControlsTitle}
								</h3>
							</div>
						</div>
						<div ref={setMarkdownToolbarPortal} />
					</section>

					<section className="rounded-[28px] border border-zinc-700/50 bg-greyBg/80 p-6 shadow-lg shadow-zinc-950/10">
						<div className="flex items-center gap-3">
							<div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-zinc-700/60 bg-darkBg/45 text-wheat">
								<FaPaperPlane />
							</div>
							<div>
								<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
									{messages.newPost.publishEyebrow}
								</p>
								<h3 className="mt-1 text-lg font-semibold text-zinc-100">
									{messages.newPost.publishTitle}
								</h3>
							</div>
						</div>
						<PublishStatusButtons
							store={store}
							statusDetails={statusDetails}
							isSubmitting={isSubmitting}
							isResolvingUploads={isResolvingUploads}
							onSubmitStatus={handleSubmitStatus}
						/>
						{submitState.message ? <div className="mt-4">{renderSubmitFeedback()}</div> : null}

						{mode === "create" ? (
							<button
								type="button"
								onClick={() => {
									store.reset(defaultValues);
									setFieldErrors({});
									slugTouchedRef.current = false;
									setSubmitState({ tone: null, message: "" });
									resetPendingUploads();
									if (unsavedThumbnailUrlRef.current) {
										void deleteUploadedImageUrls([unsavedThumbnailUrlRef.current]);
										unsavedThumbnailUrlRef.current = null;
									}
									setPendingThumbnail(null);
								}}
								className="mt-4 w-full rounded-full border border-zinc-700/60 bg-darkBg/55 px-4 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500/70 hover:text-wheat"
							>
								{messages.newPost.clearForm}
							</button>
						) : null}
					</section>
				</aside>
			</div>
		</form>
	);
}

function translatePostFieldError(
	message: string,
	messages: ReturnType<typeof useI18n>["messages"],
) {
	switch (message) {
		case "Image is required.":
			return messages.postValidation.imageRequired;
		case "Post language is required.":
			return messages.postValidation.localeRequired;
		case "Image must be an uploaded file path or a valid URL.":
			return messages.postValidation.imageInvalid;
		case "Tags cannot be empty.":
			return messages.postValidation.tagEmpty;
		case "Title must be at least 3 characters.":
			return messages.postValidation.titleMin;
		case "Slug can only contain lowercase letters, numbers, and hyphens.":
			return messages.postValidation.slugInvalid;
		case "Content must be at least 30 characters.":
			return messages.postValidation.contentMin;
		case "Main tag is required.":
			return messages.postValidation.mainTagRequired;
		case "At least one tag is required.":
			return messages.postValidation.tagsRequired;
		case "Tags must be unique.":
			return messages.postValidation.tagsUnique;
		case "Please correct the post fields.":
		case "Unable to save the post right now. Please try again.":
		case "Unable to create post right now.":
		case "Unable to update post right now.":
			return messages.newPost.submitError;
		case "Unable to upload thumbnail.":
			return messages.newPost.thumbnailUploadError;
		case "Unable to upload image.":
		case "Unable to upload image right now.":
		case "BLOB_READ_WRITE_TOKEN is not configured.":
		case "Image file is required.":
		case "Only JPG, PNG, WEBP, and GIF files are supported.":
		case "Images must be 4MB or smaller.":
		case "Unauthorized":
		case "You do not have permission to upload images.":
			return messages.newPost.imageUploadError;
		default: {
			const titleMax = message.match(/^Title must be (\d+) characters or fewer\.$/);
			if (titleMax) {
				return messages.postValidation.titleMax(Number(titleMax[1]));
			}
			const slugMax = message.match(/^Slug must be (\d+) characters or fewer\.$/);
			if (slugMax) {
				return messages.postValidation.slugMax(Number(slugMax[1]));
			}
			const contentMax = message.match(/^Content must be (\d+) characters or fewer\.$/);
			if (contentMax) {
				return messages.postValidation.contentMax(Number(contentMax[1]));
			}
			const tagMax = message.match(/^Tags must be (\d+) characters or fewer\.$/);
			if (tagMax) {
				return messages.postValidation.tagMaxLength(Number(tagMax[1]));
			}
			const thumbAltMax = message.match(/^Thumbnail alt text must be (\d+) characters or fewer\.$/);
			if (thumbAltMax) {
				return messages.postValidation.thumbnailAltMax(Number(thumbAltMax[1]));
			}
			const tagsMaxItems = message.match(/^Tags must contain (\d+) items or fewer\.$/);
			if (tagsMaxItems) {
				return messages.postValidation.tagsMaxItems(Number(tagsMaxItems[1]));
			}
			const descriptionMax = message.match(/^Description must be (\d+) characters or fewer\.$/);
			if (descriptionMax) {
				return messages.postValidation.descriptionMax(Number(descriptionMax[1]));
			}
			return message;
		}
	}
}
