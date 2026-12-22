"use client";

import { FaArrowRight } from "react-icons/fa6";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import type { IPost } from "@/lib/posts-client";
import { useI18n } from "./LocaleProvider";
import RecentItem from "./RecentItem";
import TrendingItem from "./TrendingItem";

interface SecondSectionProps {
	posts: {
		popular: IPost[];
		recent: IPost[];
		trending: IPost[];
	};
}

export default function SecondSection({ posts }: SecondSectionProps) {
	const { messages } = useI18n();
	const { push } = useLocaleNavigation();

	function handleRouteButtonClick(
		e: React.MouseEvent<HTMLButtonElement, MouseEvent>,
		path: string,
	) {
		e.preventDefault();
		e.stopPropagation();
		push(path);
	}

	const sections = [
		{
			posts: posts.trending,
			title: messages.home.trendingPosts,
			path: "/trending",
			description: messages.home.trendingPostsDescription,
		},
		{
			posts: posts.recent,
			title: messages.home.recentPosts,
			path: "/recent",
			description: messages.home.recentPostsDescription,
		},
		{
			posts: posts.popular,
			title: messages.home.browseByTag,
			path: "/popular",
			description: messages.home.browseByTagDescription,
		},
	];

	const sectionFeaturedPostIds = new Set(
		[posts.recent[0]?.id, posts.popular[0]?.id].filter(
			(id): id is string => Boolean(id),
		),
	);
	const trendingSectionPosts = posts.trending.filter(
		(post) => !sectionFeaturedPostIds.has(post.id),
	);

	return (
		<section className="grid w-full gap-5 xl:grid-cols-3">
			{sections.map((section, index) => {
				const sectionPosts =
					index === 0 && trendingSectionPosts.length > 0
						? trendingSectionPosts
						: section.posts;
				const [featuredPost, ...calloutPosts] = sectionPosts;

				return (
					<div
						key={section.title}
						className="flex h-full w-full flex-col items-stretch gap-4 rounded-2xl border border-zinc-700/50 bg-greyBg/65 p-5"
					>
						<div>
							<h3 className="text-xl font-somerton uppercase text-wheat">
								{section.title}
							</h3>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{section.description}
							</p>
						</div>

						{featuredPost ? (
							<RecentItem post={featuredPost} fluid compact cardRadius="sm" />
						) : (
							<div className="rounded-xl border border-dashed border-zinc-700/60 bg-darkBg/35 px-4 py-6 text-sm leading-7 text-zinc-400">
								{messages.home.noSectionPost}
							</div>
						)}

						{calloutPosts.length > 0 ? (
							<div className="flex flex-col gap-4">
								{calloutPosts
									.slice(0, 2)
									.map((post: IPost, postIndex: number) => (
										<TrendingItem
											key={`${section.path}-${post.id}`}
											post={post}
											section
											addSeparation={postIndex > 0}
										/>
									))}
							</div>
						) : null}

						<button
							type="button"
							onClick={(e) => handleRouteButtonClick(e, section.path)}
							className="group mt-auto flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-700/60 bg-lessDarkBg px-4 py-2.5 text-sm font-semibold text-zinc-300 transition-colors hover:border-zinc-500 hover:text-wheat"
						>
							<span>{messages.home.viewSection}</span>
							<FaArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
						</button>
					</div>
				);
			})}
		</section>
	);
}
