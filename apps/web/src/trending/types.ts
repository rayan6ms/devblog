export type TrendingPostItem = {
	id: string;
	title: string;
	description: string;
	mainTag: string;
	tagSlug: string;
	author: string;
	date: string;
	image: string;
	imageAlt: string;
	postHref: string;
	authorHref: string;
	formattedViews: string;
	formattedDate: string;
	shortDate?: string;
};

export type TrendingTopic = {
	label: string;
	slug: string;
	count: number;
};

export type TrendingPageData = {
	posts: TrendingPostItem[];
	topTopics: TrendingTopic[];
};
