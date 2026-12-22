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
		},
		{
			posts: posts.recent,
			title: messages.home.recentPosts,
			path: "/recent",
		},
		{
			posts: posts.popular,
			title: messages.home.browseByTag,
			path: "/popular",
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
						className="flex h-full w-full flex-col items-stretch gap-4 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/85 p-5"
					>
						<div className="flex items-center justify-between gap-2">
							<h3 className="text-xl font-somerton uppercase text-wheat">
								{section.title}
							</h3>
							<button
								type="button"
								onClick={(e) => handleRouteButtonClick(e, section.path)}
								className="group inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
							>
								<span>{messages.home.viewSection}</span>
								<FaArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
							</button>
						</div>

						{featuredPost ? (
							<RecentItem post={featuredPost} fluid compact cardRadius="sm" />
						) : (
							<div className="rounded-xl border border-dashed border-zinc-800 bg-darkBg/35 px-4 py-6 text-sm leading-7 text-zinc-400">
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
					</div>
				);
			})}
		</section>
	);
}
