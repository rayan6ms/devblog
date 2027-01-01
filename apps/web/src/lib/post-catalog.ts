import { FALLBACK_POST_IMAGE } from "@/lib/post-fallback";
import { slugifyPostValue } from "@/lib/post-shared";

export { FALLBACK_POST_IMAGE };

export type PostListItem = {
	id: string;
	slug: string;
	image: string;
	imageAlt: string;
	locale: string;
	originalLocale: string;
	isTranslated: boolean;
	mainTag: string;
	tags: string[];
	title: string;
	author: string;
	authorSlug: string;
	date: string;
	updatedAt: string;
	views: number;
	bookmarks: number;
	isBookmarked: boolean;
	hasStartedReading: boolean;
	percentRead: number;
	description: string;
};

export type PostCatalogResponse = {
	posts: PostListItem[];
	total: number;
};

export type PostTagOption = {
	count: number;
	name: string;
	slug: string;
};

export type PostTagCatalogResponse = {
	mainTags: PostTagOption[];
	otherTags: PostTagOption[];
};

export function getPostSlug(value: string) {
	return slugifyPostValue(value);
}

export function getPostHref(post: Pick<PostListItem, "slug" | "title">) {
	return `/post/${post.slug || getPostSlug(post.title)}`;
}

export function getAuthorHref(post: Pick<PostListItem, "author" | "authorSlug">) {
	return `/profile/${post.authorSlug || getPostSlug(post.author)}`;
}
