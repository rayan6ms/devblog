export type HomePopoverPost = {
	slug: string;
	title: string;
	postHref: string;
	isBookmarked: boolean;
};

export type HomeCompactPost = HomePopoverPost & {
	id: string;
	image: string;
	imageAlt: string;
	mainTag: string;
	tagSlug: string;
};

export type HomeRecentPost = HomeCompactPost & {
	formattedAuthor: string;
	authorHref: string;
	date: string;
	formattedDate: string;
	fullFormattedDate: string;
	hasStartedReading: boolean;
	percentRead: number;
};

export type HomeExploreColumnKey = "trending" | "recent" | "popular";

export type HomeExploreColumn = {
	key: HomeExploreColumnKey;
	path: string;
	featuredPost: HomeRecentPost | null;
	calloutPosts: HomeCompactPost[];
};

export type HomePageData = {
	recentHighlights: HomeRecentPost[];
	featuredRecent: HomeRecentPost | null;
	recommendedPosts: HomeCompactPost[];
	trendingHighlights: HomeCompactPost[];
	exploreColumns: HomeExploreColumn[];
};

export type HomeHeroPreload = {
	href: string;
	media?: string;
};

export function formatHomeAuthor(author: string) {
	const truncated = author.length > 20 ? `${author.slice(0, 20)}...` : author;
	return truncated.toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export function selectHomeExploreSources<T extends { id: string }>(shelves: {
	trending: T[];
	recent: T[];
	popular: T[];
}): Array<{ key: HomeExploreColumnKey; path: string; posts: T[] }> {
	const sectionFeaturedPostIds = new Set(
		[shelves.recent[0]?.id, shelves.popular[0]?.id].filter((id): id is string => Boolean(id)),
	);
	const trendingSectionPosts = shelves.trending.filter(
		(post) => !sectionFeaturedPostIds.has(post.id),
	);

	return [
		{
			key: "trending",
			path: "/trending",
			posts: trendingSectionPosts.length > 0 ? trendingSectionPosts : shelves.trending,
		},
		{
			key: "recent",
			path: "/recent",
			posts: shelves.recent,
		},
		{
			key: "popular",
			path: "/popular",
			posts: shelves.popular,
		},
	];
}

function isPreloadableImage(src?: string | null): src is string {
	return Boolean(src && !src.startsWith("data:"));
}

export function getHomeHeroPreloads(
	data: Pick<HomePageData, "featuredRecent" | "recentHighlights"> | undefined,
): HomeHeroPreload[] {
	const desktopImage = data?.featuredRecent?.image;
	const mobileImage = data?.recentHighlights[0]?.image;
	const hasDesktop = isPreloadableImage(desktopImage);
	const hasMobile = isPreloadableImage(mobileImage);

	if (hasDesktop && hasMobile) {
		if (desktopImage === mobileImage) {
			return [{ href: desktopImage }];
		}
		return [
			{ href: desktopImage, media: "(min-width: 1024px)" },
			{ href: mobileImage, media: "(max-width: 1023px)" },
		];
	}

	if (hasDesktop) {
		return [{ href: desktopImage }];
	}

	if (hasMobile) {
		return [{ href: mobileImage }];
	}

	return [];
}
