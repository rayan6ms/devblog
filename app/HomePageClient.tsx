"use client";

import { useEffect, useState } from "react";
import FirstSection from "@/components/FirstSection";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import Main from "@/components/Main";
import SecondSection from "@/components/SecondSection";
import { useClientAuth } from "@/components/useClientAuth";
import type { IPost } from "@/lib/posts-client";

export default function HomePageClient({
	popularPosts,
	recentPosts: initialRecentPosts,
	recommendedPosts: initialRecommendedPosts,
	trendingPosts,
}: {
	popularPosts: IPost[];
	recentPosts: IPost[];
	recommendedPosts: IPost[];
	trendingPosts: IPost[];
}) {
	const { locale, messages } = useI18n();
	const { isAuthed } = useClientAuth();
	const [recentPosts, setRecentPosts] = useState(initialRecentPosts);
	const [recommendedPosts, setRecommendedPosts] = useState(
		initialRecommendedPosts,
	);

	useEffect(() => {
		setRecentPosts(initialRecentPosts);
	}, [initialRecentPosts]);

	useEffect(() => {
		setRecommendedPosts(initialRecommendedPosts);
	}, [initialRecommendedPosts]);

	useEffect(() => {
		if (!isAuthed) {
			return;
		}

		let cancelled = false;
		const excludeIds = initialRecentPosts.map((post) => post.id).join(",");
		const langQuery = encodeURIComponent(locale);

		void Promise.all([
			fetch(`/api/post?sort=recent&page=1&limit=3&lang=${langQuery}`, {
				cache: "no-store",
			}).then((res) =>
				res.ok ? (res.json() as Promise<{ posts?: IPost[] }>) : null,
			),
			fetch(
				`/api/post?sort=recommended&limit=5&lang=${langQuery}${excludeIds ? `&excludeIds=${encodeURIComponent(excludeIds)}` : ""}`,
				{
					cache: "no-store",
				},
			).then((res) =>
				res.ok ? (res.json() as Promise<{ posts?: IPost[] }>) : null,
			),
		])
			.then(([recentData, recommendedData]) => {
				if (cancelled) {
					return;
				}
				if (recentData?.posts) {
					setRecentPosts(recentData.posts);
				}
				if (recommendedData?.posts) {
					setRecommendedPosts(recommendedData.posts);
				}
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [initialRecentPosts, isAuthed, locale]);

	return (
		<>
			<div className="min-h-screen bg-darkBg text-gray">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-4 pt-8 sm:px-6 lg:px-8">
					<div className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 shadow-xl shadow-zinc-950/20">
						<div className="border-b border-zinc-700/50 px-6 py-8 sm:px-8">
							<div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
								<div className="max-w-3xl">
									<h1 className="text-4xl font-somerton uppercase text-wheat sm:text-5xl">
										{messages.home.title}
									</h1>
									<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
										{messages.home.description}
									</p>
								</div>
								<div className="grid gap-3 sm:grid-cols-3">
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.home.featuredPosts}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{Math.min(recentPosts.length, 3)}
										</p>
									</div>
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.home.trendingPicks}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{Math.min(trendingPosts.length, 4)}
										</p>
									</div>
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.home.recommended}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{Math.min(recommendedPosts.length, 5)}
										</p>
									</div>
								</div>
							</div>
						</div>
						<div className="px-6 py-6 sm:px-8">
							<Main
								posts={{ recent: recentPosts, recommended: recommendedPosts }}
							/>
						</div>
					</div>
				</section>

				<section className="mx-auto w-full max-w-[1440px] px-4 pb-4 sm:px-6 lg:px-8">
					<div className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<div className="mb-6 max-w-3xl">
							<h2 className="text-3xl font-somerton uppercase text-wheat">
								{messages.home.trendingTitle}
							</h2>
							<p className="mt-3 text-sm leading-7 text-zinc-400">
								{messages.home.trendingDescription}
							</p>
						</div>
						<FirstSection posts={trendingPosts} />
					</div>
				</section>

				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 sm:px-6 lg:px-8">
					<div className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<div className="mb-6 max-w-3xl">
							<h2 className="text-3xl font-somerton uppercase text-wheat">
								{messages.home.exploreTitle}
							</h2>
							<p className="mt-3 text-sm leading-7 text-zinc-400">
								{messages.home.exploreDescription}
							</p>
						</div>
						<SecondSection
							posts={{
								popular: popularPosts,
								recent: recentPosts,
								trending: trendingPosts,
							}}
						/>
					</div>
				</section>
			</div>
			<Footer />
		</>
	);
}
