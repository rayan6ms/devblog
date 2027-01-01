import { LOCALES, type Locale } from "@/lib/i18n-shared";
import { PENDING_IMAGE_PREFIX } from "@/lib/image-upload";
import type { MessageDictionary } from "@/lib/messages/en";

export const MAX_POST_TITLE = 120;
export const MAX_POST_SLUG = 140;
export const MAX_POST_CONTENT = 100_000;
export const MAX_POST_DESCRIPTION = 220;
export const MAX_POST_TAGS = 6;
export const MAX_POST_TAG_LENGTH = 24;
export const MAX_POST_THUMBNAIL_ALT = 140;

export type PostStatus = "draft" | "pending_review" | "published";

export type PostFormValues = {
	locale: Locale;
	title: string;
	slug: string;
	content: string;
	thumbnail: string;
	thumbnailAlt: string;
	description: string;
	mainTag: string;
	tags: string[];
	status: PostStatus;
};

export type PostFieldKey = keyof PostFormValues;
export type PostFieldErrors = Partial<Record<PostFieldKey, string>>;

export type TranslationFormValues = {
	title: string;
	description: string;
	thumbnailAlt: string;
	content: string;
};

export type TranslationFieldKey = keyof TranslationFormValues;
export type TranslationFieldErrors = Partial<Record<TranslationFieldKey, string>>;

const LOCALE_SET = new Set<string>(LOCALES);
const STATUS_SET = new Set<string>(["draft", "pending_review", "published"]);
const SLUG_REGEX = /^(|[a-z0-9]+(?:-[a-z0-9]+)*)$/;

function isValidImageSource(value: string) {
	return value.startsWith("/") || value.startsWith("http://") || value.startsWith("https://");
}

function setFirstError<K extends string>(
	errors: Partial<Record<K, string>>,
	key: K,
	message: string,
) {
	if (!errors[key]) {
		errors[key] = message;
	}
}

// Mirrors buildPostSchema in @/lib/validation/content without pulling the 81 KB zod bundle into editor routes.
export function validatePostDraft(
	values: Partial<PostFormValues>,
	messages: MessageDictionary["postValidation"],
): { ok: true; data: PostFormValues } | { ok: false; errors: PostFieldErrors } {
	const errors: PostFieldErrors = {};

	const rawLocale = values.locale;
	if (typeof rawLocale !== "string" || !LOCALE_SET.has(rawLocale)) {
		setFirstError(errors, "locale", messages.localeRequired);
	}

	const title = (values.title ?? "").trim();
	if (title.length > MAX_POST_TITLE) {
		setFirstError(errors, "title", messages.titleMax(MAX_POST_TITLE));
	}

	const slug = (values.slug ?? "").trim();
	if (slug.length > MAX_POST_SLUG) {
		setFirstError(errors, "slug", messages.slugMax(MAX_POST_SLUG));
	} else if (!SLUG_REGEX.test(slug)) {
		setFirstError(errors, "slug", messages.slugInvalid);
	}

	const content = (values.content ?? "").trim();
	if (content.length > MAX_POST_CONTENT) {
		setFirstError(errors, "content", messages.contentMax(MAX_POST_CONTENT));
	} else if (content.includes(PENDING_IMAGE_PREFIX)) {
		setFirstError(errors, "content", messages.imageInvalid);
	}

	const thumbnail = (values.thumbnail ?? "").trim();
	if (thumbnail && !isValidImageSource(thumbnail)) {
		setFirstError(errors, "thumbnail", messages.imageInvalid);
	}

	const thumbnailAlt = (values.thumbnailAlt ?? "").trim();
	if (thumbnailAlt.length > MAX_POST_THUMBNAIL_ALT) {
		setFirstError(errors, "thumbnailAlt", messages.thumbnailAltMax(MAX_POST_THUMBNAIL_ALT));
	}

	const mainTag = (values.mainTag ?? "").trim();

	const rawTags = values.tags ?? [];
	const trimmedTags: string[] = [];
	if (rawTags.length > MAX_POST_TAGS) {
		setFirstError(errors, "tags", messages.tagsMaxItems(MAX_POST_TAGS));
	}
	for (const rawTag of rawTags) {
		const trimmed = rawTag.trim();
		if (trimmed.length === 0) {
			setFirstError(errors, "tags", messages.tagEmpty);
		} else if (trimmed.length > MAX_POST_TAG_LENGTH) {
			setFirstError(errors, "tags", messages.tagMaxLength(MAX_POST_TAG_LENGTH));
		}
		trimmedTags.push(trimmed);
	}
	if (!errors.tags) {
		const seen = new Set<string>();
		for (const tag of trimmedTags) {
			const lower = tag.toLowerCase();
			if (seen.has(lower)) {
				setFirstError(errors, "tags", messages.tagsUnique);
				break;
			}
			seen.add(lower);
		}
	}

	const description = (values.description ?? "").trim();
	if (description.length > MAX_POST_DESCRIPTION) {
		setFirstError(errors, "description", messages.descriptionMax(MAX_POST_DESCRIPTION));
	}

	const rawStatus = values.status ?? "draft";
	const status: PostStatus = STATUS_SET.has(rawStatus) ? (rawStatus as PostStatus) : "draft";
	if (!STATUS_SET.has(rawStatus)) {
		setFirstError(errors, "status", "Invalid post status.");
	}

	if (status !== "draft") {
		if (title.length < 3) {
			setFirstError(errors, "title", messages.titleMin);
		}
		if (content.length < 30) {
			setFirstError(errors, "content", messages.contentMin);
		}
		if (!thumbnail) {
			setFirstError(errors, "thumbnail", messages.imageRequired);
		}
		if (!mainTag) {
			setFirstError(errors, "mainTag", messages.mainTagRequired);
		}
		if (trimmedTags.length === 0) {
			setFirstError(errors, "tags", messages.tagsRequired);
		}
	}

	if (Object.keys(errors).length > 0) {
		return { ok: false, errors };
	}

	return {
		ok: true,
		data: {
			locale: rawLocale as Locale,
			title,
			slug,
			content,
			thumbnail,
			thumbnailAlt,
			description,
			mainTag,
			tags: trimmedTags,
			status,
		},
	};
}

// Mirrors buildPostTranslationSchema in @/lib/validation/content without pulling zod into /post/$slug/edit.
export function validatePostTranslation(
	values: Partial<TranslationFormValues>,
	messages: MessageDictionary["postValidation"],
): { ok: true; data: TranslationFormValues } | { ok: false; errors: TranslationFieldErrors } {
	const errors: TranslationFieldErrors = {};

	const title = (values.title ?? "").trim();
	if (title.length < 3) {
		setFirstError(errors, "title", messages.titleMin);
	} else if (title.length > MAX_POST_TITLE) {
		setFirstError(errors, "title", messages.titleMax(MAX_POST_TITLE));
	}

	const content = (values.content ?? "").trim();
	if (content.length < 30) {
		setFirstError(errors, "content", messages.contentMin);
	} else if (content.length > MAX_POST_CONTENT) {
		setFirstError(errors, "content", messages.contentMax(MAX_POST_CONTENT));
	} else if (content.includes(PENDING_IMAGE_PREFIX)) {
		setFirstError(errors, "content", messages.imageInvalid);
	}

	const description = (values.description ?? "").trim();
	if (description.length > MAX_POST_DESCRIPTION) {
		setFirstError(errors, "description", messages.descriptionMax(MAX_POST_DESCRIPTION));
	}

	const thumbnailAlt = (values.thumbnailAlt ?? "").trim();
	if (thumbnailAlt.length > MAX_POST_THUMBNAIL_ALT) {
		setFirstError(errors, "thumbnailAlt", messages.thumbnailAltMax(MAX_POST_THUMBNAIL_ALT));
	}

	if (Object.keys(errors).length > 0) {
		return { ok: false, errors };
	}

	return {
		ok: true,
		data: {
			title,
			content,
			description,
			thumbnailAlt,
		},
	};
}
