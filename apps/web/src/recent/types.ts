export const RECENT_ITEMS_PER_PAGE = 12;
export const RECENT_MAX_PAGE_BUTTONS = 5;

export type RecentPostTag = {
	label: string;
	slug: string;
};

export type RecentPostItem = {
	id: string;
	title: string;
	description: string;
	mainTag: string;
	tagSlug: string;
	author: string;
	date: string;
	formattedDate: string;
	image: string;
	imageAlt: string;
	postHref: string;
	authorHref: string;
	tagCount: number;
	tags: RecentPostTag[];
};

export type RecentTopic = {
	label: string;
	slug: string;
	count: number;
};

export type RecentPageData = {
	posts: RecentPostItem[];
	recentTopics: RecentTopic[];
};

export function clampRecentPage(requestedPage: number | undefined, totalPosts: number) {
	const totalPages = Math.max(1, Math.ceil(totalPosts / RECENT_ITEMS_PER_PAGE));
	const safeCurrentPage = Math.max(1, Math.min(requestedPage ?? 1, totalPages));
	return { safeCurrentPage, totalPages };
}

export function getRecentPaginationRange(currentPage: number, totalPages: number) {
	const half = Math.floor(RECENT_MAX_PAGE_BUTTONS / 2);
	const start = Math.max(1, Math.min(currentPage - half, totalPages - RECENT_MAX_PAGE_BUTTONS + 1));
	const end = Math.min(totalPages, start + RECENT_MAX_PAGE_BUTTONS - 1);

	return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}
