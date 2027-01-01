export const MAX_SELECTED_TAGS = 5;

export interface TagOption {
	count: number;
	name: string;
	slug: string;
}

export type TagPostBadge = {
	label: string;
	slug: string;
};

export type TagPostItem = {
	id: string;
	title: string;
	description: string;
	mainTag: string;
	mainTagSlug: string;
	author: string;
	date: string;
	formattedDate: string;
	image: string;
	imageAlt: string;
	postHref: string;
	authorHref: string;
	visibleTags: TagPostBadge[];
	extraTagSlugs?: string[];
};

export type TagsPageData = {
	posts: TagPostItem[];
	mainTags: TagOption[];
	otherTags: TagOption[];
	featuredTags: TagOption[];
};

export type TagLookup = {
	validSlugs: ReadonlySet<string>;
	slugByLowerName: ReadonlyMap<string, string>;
	labelBySlug: ReadonlyMap<string, string>;
};

export function dedupeTagOptions(tags: TagOption[]): TagOption[] {
	const uniqueBySlug = new Map<string, TagOption>();

	for (const tag of tags) {
		const existing = uniqueBySlug.get(tag.slug);
		if (
			!existing ||
			tag.count > existing.count ||
			(tag.count === existing.count && tag.name.localeCompare(existing.name) < 0)
		) {
			uniqueBySlug.set(tag.slug, tag);
		}
	}

	return Array.from(uniqueBySlug.values());
}

export function sortTagOptions(tags: TagOption[]): TagOption[] {
	return [...tags].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function normalizeTagSearchText(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export function buildTagLookup(mainTags: TagOption[], otherTags: TagOption[]): TagLookup {
	const validSlugs = new Set<string>();
	const slugByLowerName = new Map<string, string>();
	const labelBySlug = new Map<string, string>();

	for (const tag of mainTags) {
		validSlugs.add(tag.slug);
		slugByLowerName.set(tag.name.toLowerCase(), tag.slug);
		labelBySlug.set(tag.slug, tag.name);
	}

	for (const tag of otherTags) {
		validSlugs.add(tag.slug);
		if (!slugByLowerName.has(tag.name.toLowerCase())) {
			slugByLowerName.set(tag.name.toLowerCase(), tag.slug);
		}
		labelBySlug.set(tag.slug, tag.name);
	}

	return { validSlugs, slugByLowerName, labelBySlug };
}

export function resolveTagSlug(rawTag: string, lookup: TagLookup): string | null {
	const trimmed = rawTag.trim();
	if (!trimmed) {
		return null;
	}

	const lower = trimmed.toLowerCase();
	if (lookup.validSlugs.has(lower)) {
		return lower;
	}

	const byName = lookup.slugByLowerName.get(lower);
	if (byName) {
		return byName;
	}

	const normalized = normalizeTagSearchText(trimmed);
	if (normalized) {
		if (lookup.validSlugs.has(normalized)) {
			return normalized;
		}
		const compact = normalized.replaceAll("-", "");
		if (compact && lookup.validSlugs.has(compact)) {
			return compact;
		}
	}

	return null;
}

export function resolveSelectedTags(
	selectedParam: string | undefined,
	lookup: TagLookup,
): string[] {
	if (!selectedParam) {
		return [];
	}

	const uniqueTags = new Set<string>();
	const resolved: string[] = [];

	for (const rawPart of selectedParam.split(",")) {
		const slug = resolveTagSlug(rawPart, lookup);
		if (!slug || uniqueTags.has(slug)) {
			continue;
		}
		uniqueTags.add(slug);
		resolved.push(slug);
		if (resolved.length >= MAX_SELECTED_TAGS) {
			break;
		}
	}

	return resolved;
}

export function postMatchesSelectedTags(
	post: Pick<TagPostItem, "mainTagSlug" | "visibleTags" | "extraTagSlugs">,
	selectedTagSet: ReadonlySet<string>,
): boolean {
	if (selectedTagSet.size === 0) {
		return true;
	}

	if (selectedTagSet.has(post.mainTagSlug)) {
		return true;
	}

	for (const tag of post.visibleTags) {
		if (selectedTagSet.has(tag.slug)) {
			return true;
		}
	}

	if (post.extraTagSlugs) {
		for (const slug of post.extraTagSlugs) {
			if (selectedTagSet.has(slug)) {
				return true;
			}
		}
	}

	return false;
}

export function matchesTagSearch(
	tag: TagOption,
	rawLowerQuery: string,
	normalizedQuery: string,
): boolean {
	if (!rawLowerQuery) {
		return true;
	}

	return (
		tag.name.toLowerCase().includes(rawLowerQuery) ||
		(normalizedQuery.length > 0 && tag.slug.includes(normalizedQuery))
	);
}

export function getTagsHeroImage(
	posts: TagPostItem[] | undefined,
	selectedParam: string | undefined,
	mainTags: TagOption[] | undefined,
	otherTags: TagOption[] | undefined,
): string | null {
	if (!posts || posts.length === 0) {
		return null;
	}

	let candidate: TagPostItem | undefined;
	if (!selectedParam) {
		candidate = posts[0];
	} else {
		const lookup = buildTagLookup(mainTags ?? [], otherTags ?? []);
		const selectedTags = resolveSelectedTags(selectedParam, lookup);
		if (selectedTags.length === 0) {
			candidate = posts[0];
		} else {
			const selectedTagSet = new Set(selectedTags);
			candidate = posts.find((post) => postMatchesSelectedTags(post, selectedTagSet));
		}
	}

	const image = candidate?.image;
	return image && !image.startsWith("data:") ? image : null;
}
