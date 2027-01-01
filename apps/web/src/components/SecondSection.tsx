import { memo } from "react";
import { FaArrowRight } from "react-icons/fa6";
import type { HomeExploreColumn, HomeExploreColumnKey } from "@/home/types";
import { useI18n } from "./LocaleProvider";
import LocalizedLink from "./LocalizedLink";
import RecentItem from "./RecentItem";
import TrendingItem from "./TrendingItem";

interface SecondSectionProps {
	columns: HomeExploreColumn[];
}

const SecondSection = memo(function SecondSection({ columns }: SecondSectionProps) {
	const { messages } = useI18n();

	const copyByKey: Record<HomeExploreColumnKey, { title: string; description: string }> = {
		trending: {
			title: messages.home.trendingPosts,
			description: messages.home.trendingPostsDescription,
		},
		recent: {
			title: messages.home.recentPosts,
			description: messages.home.recentPostsDescription,
		},
		popular: {
			title: messages.home.browseByTag,
			description: messages.home.browseByTagDescription,
		},
	};

	return (
		<section className="grid w-full gap-5 xl:grid-cols-3">
			{columns.map((column) => {
				const copy = copyByKey[column.key];

				return (
					<div
						key={column.key}
						className="flex h-full w-full flex-col items-stretch gap-4 rounded-2xl border border-zinc-700/50 bg-greyBg/65 p-5"
					>
						<div>
							<h3 className="text-xl font-somerton uppercase text-wheat">{copy.title}</h3>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">{copy.description}</p>
						</div>

						{column.featuredPost ? (
							<RecentItem post={column.featuredPost} fluid compact cardRadius="sm" />
						) : (
							<div className="rounded-xl border border-dashed border-zinc-700/60 bg-darkBg/35 px-4 py-6 text-sm leading-7 text-zinc-400">
								{messages.home.noSectionPost}
							</div>
						)}

						{column.calloutPosts.length > 0 ? (
							<div className="flex flex-col gap-4">
								{column.calloutPosts.map((post, postIndex) => (
									<TrendingItem
										key={`${column.path}-${post.id}`}
										post={post}
										section
										addSeparation={postIndex > 0}
									/>
								))}
							</div>
						) : null}

						<LocalizedLink
							href={column.path}
							className="group mt-auto flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-700/60 bg-lessDarkBg px-4 py-2.5 text-sm font-semibold text-zinc-300 transition-colors hover:border-zinc-500 hover:text-wheat"
						>
							<span>{messages.home.viewSection}</span>
							<FaArrowRight
								aria-hidden="true"
								className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
							/>
						</LocalizedLink>
					</div>
				);
			})}
		</section>
	);
});

export default SecondSection;
