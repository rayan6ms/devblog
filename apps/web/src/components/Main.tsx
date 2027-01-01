import { memo } from "react";
import type { HomeCompactPost, HomeRecentPost } from "@/home/types";
import { useI18n } from "./LocaleProvider";
import RecentItem from "./RecentItem";
import RecommendedItem from "./RecommendedItem";

interface MainProps {
	recentHighlights: HomeRecentPost[];
	featuredRecent: HomeRecentPost | null;
	recommendedPosts: HomeCompactPost[];
}

const Main = memo(function Main({ recentHighlights, featuredRecent, recommendedPosts }: MainProps) {
	const { messages } = useI18n();

	return (
		<div className="grid w-full items-start gap-5 lg:grid-cols-[minmax(280px,1fr)_minmax(0,1.45fr)] xl:grid-cols-[minmax(300px,1fr)_minmax(0,1.45fr)] xl:gap-6 xxl:grid-cols-[minmax(300px,1fr)_minmax(500px,1.45fr)_minmax(340px,1.1fr)]">
			{recentHighlights.length > 0 ? (
				<div className="grid gap-5 md:grid-cols-2 lg:grid-cols-1">
					{recentHighlights.map((post, index) => (
						<div key={post.id} className="w-full">
							<RecentItem post={post} fluid compact preload={index === 0} eager={index > 0} />
						</div>
					))}
				</div>
			) : null}
			{featuredRecent ? (
				<div className="w-full lg:col-start-2 lg:self-stretch xxl:self-auto">
					<RecentItem post={featuredRecent} isBig={true} fluid preload />
				</div>
			) : null}
			<div className="lg:col-span-2 xxl:col-span-1 xxl:col-start-3">
				<div className="h-fit rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 p-4 lg:p-5">
					<div className="mb-4">
						<h2 className="text-xl font-somerton uppercase text-wheat">
							{messages.home.editorPicks}
						</h2>
					</div>
					{recommendedPosts.length > 0 ? (
						<div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 xxl:flex xxl:flex-col xxl:gap-0 xxl:divide-y xxl:divide-zinc-800/80">
							{recommendedPosts.map((post) => (
								<div
									key={post.id}
									className="rounded-xl border border-zinc-800/80 bg-greyBg/50 p-3 transition-colors duration-200 hover:border-zinc-700 hover:bg-greyBg/85 xxl:rounded-none xxl:border-0 xxl:bg-transparent xxl:p-0 xxl:py-3.5 xxl:first:pt-0 xxl:last:pb-0 xxl:hover:bg-transparent"
								>
									<RecommendedItem post={post} />
								</div>
							))}
						</div>
					) : (
						<div className="rounded-xl border border-dashed border-zinc-800 bg-darkBg/40 px-4 py-6 text-sm leading-7 text-zinc-400">
							{messages.home.noRecommended}
						</div>
					)}
				</div>
			</div>
			{recentHighlights.length === 0 && !featuredRecent && recommendedPosts.length === 0 ? (
				<div className="rounded-2xl border border-dashed border-zinc-800 bg-greyBg/50 px-6 py-10 text-center text-sm leading-7 text-zinc-400 lg:col-span-2 xxl:col-span-3">
					{messages.home.noPosts}
				</div>
			) : null}
		</div>
	);
});

export default Main;
