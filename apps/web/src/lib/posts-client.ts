import {
	FALLBACK_POST_IMAGE,
	getAuthorHref,
	getPostHref,
	getPostSlug,
	type PostListItem,
	type PostTagCatalogResponse,
} from "@/lib/post-catalog";
import { getSearchSuggestions } from "@/lib/search-suggestions";

export type IPost = PostListItem;
export type TagCatalog = PostTagCatalogResponse;

export { FALLBACK_POST_IMAGE, getAuthorHref, getPostHref, getPostSlug, getSearchSuggestions };
