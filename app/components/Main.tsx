"use client";

import { FaAnglesDown } from "react-icons/fa6";
import type { IPost } from "@/lib/posts-client";
import { useI18n } from "./LocaleProvider";
import RecentItem from "./RecentItem";
import RecommendedItem from "./RecommendedItem";

interface MainProps {
	posts: {
		recent: IPost[];
		recommended: IPost[];
	};
}

export default function Main({ posts }: MainProps) {
	const { messages } = useI18n();
	const recentHighlights = posts.recent.slice(0, 2);
	const featuredRecent = posts.recent[2];
	const recommendedPosts = posts.recommended.slice(0, 5);

	function handleScrollDown() {
		const section = document.getElementById("home-trending");
		if (!section) return;

		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		section.scrollIntoView({
			behavior: reducedMotion ? "auto" : "smooth",
			block: "start",
		});
	}

	return (
		<>
			<main className="grid w-full items-start gap-6 lg:grid-cols-[minmax(280px,1fr)_minmax(0,1.45fr)] xl:grid-cols-[minmax(300px,1fr)_minmax(0,1.45fr)] xl:gap-7 xxl:grid-cols-[minmax(300px,1fr)_minmax(500px,1.45fr)_minmax(340px,1.1fr)]">
				{recentHighlights.length > 0 ? (
					<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-1">
						{recentHighlights.map((post: IPost, index: number) => (
							<div key={post.id} className="w-full">
								<RecentItem post={post} fluid compact preload={index === 0} />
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
					<div className="h-fit rounded-[26px] border border-zinc-700/50 bg-greyBg/70 p-4 shadow-lg shadow-zinc-950/10 lg:p-5">
						<div className="mb-5">
							<h2 className="text-2xl font-somerton uppercase text-wheat">
								{messages.home.editorPicks}
							</h2>
						</div>
						{recommendedPosts.length > 0 ? (
							<div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 xxl:flex xxl:flex-col xxl:gap-0 xxl:divide-y xxl:divide-zinc-700/60">
								{recommendedPosts.map((post: IPost) => (
									<div
										key={post.id}
										className="rounded-2xl border border-zinc-700/45 bg-darkBg/35 p-3 transition-colors duration-300 hover:border-zinc-600/70 hover:bg-[#1d2026] xxl:rounded-none xxl:border-0 xxl:bg-transparent xxl:p-0 xxl:py-3.5 xxl:first:pt-0 xxl:last:pb-0 xxl:hover:bg-transparent"
									>
										<RecommendedItem post={post} />
									</div>
								))}
							</div>
						) : (
							<div className="rounded-[22px] border border-dashed border-zinc-700/60 bg-darkBg/40 px-4 py-6 text-sm leading-7 text-zinc-400">
								{messages.home.noRecommended}
							</div>
						)}
					</div>
				</div>
				{recentHighlights.length === 0 &&
				!featuredRecent &&
				recommendedPosts.length === 0 ? (
					<div className="rounded-[26px] border border-dashed border-zinc-700/60 bg-greyBg/60 px-6 py-10 text-center text-sm leading-7 text-zinc-400 lg:col-span-2 xxl:col-span-3">
						{messages.home.noPosts}
					</div>
				) : null}
			</main>
			<div className="mt-7 hidden w-full items-center justify-center xxl:flex">
				<div className="bg-zinc-500/60 w-44 h-0.5 mr-2 rounded-lg" />
				<button
					type="button"
					onClick={handleScrollDown}
					aria-label={messages.home.scrollToTrending}
				>
					<FaAnglesDown className="animate-bounce w-6 h-6 mx-4 text-zinc-300/80" />
				</button>
				<div className="bg-zinc-500/60 w-44 h-0.5 ml-2 rounded-lg" />
			</div>
		</>
	);
}
