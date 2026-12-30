import { useQuery } from "@tanstack/react-query";
import { FaArrowRight } from "react-icons/fa6";
import FirstSection from "@/components/FirstSection";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import Main from "@/components/Main";
import SecondSection from "@/components/SecondSection";
import { useClientAuth } from "@/lib/auth-client";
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
	const excludeIds = initialRecentPosts.map((post) => post.id).join(",");

	const personalizedQuery = useQuery({
		queryKey: ["home-personalized", locale, excludeIds],
		queryFn: async () => {
			const langQuery = encodeURIComponent(locale);
			const [recentRes, recommendedRes] = await Promise.all([
				fetch(`/api/post?sort=recent&page=1&limit=3&lang=${langQuery}`, {
					credentials: "include",
				}).then((res) =>
					res.ok ? (res.json() as Promise<{ posts?: IPost[] }>) : null,
				),
				fetch(
					`/api/post?sort=recommended&limit=5&lang=${langQuery}${excludeIds ? `&excludeIds=${encodeURIComponent(excludeIds)}` : ""}`,
					{ credentials: "include" },
				).then((res) =>
					res.ok ? (res.json() as Promise<{ posts?: IPost[] }>) : null,
				),
			]);
			return {
				recent: recentRes?.posts ?? initialRecentPosts,
				recommended: recommendedRes?.posts ?? initialRecommendedPosts,
			};
		},
		enabled: isAuthed,
		staleTime: 60_000,
	});

	const recentPosts = personalizedQuery.data?.recent ?? initialRecentPosts;
	const recommendedPosts =
		personalizedQuery.data?.recommended ?? initialRecommendedPosts;

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-6 pt-5 sm:px-6 lg:px-8">
					<div className="mb-5 flex flex-col gap-1.5 border-b border-zinc-800/80 pb-4 lg:flex-row lg:items-baseline lg:justify-between lg:gap-8">
						<h1 className="shrink-0 text-3xl font-somerton uppercase text-wheat sm:text-4xl">
							{messages.home.title}
						</h1>
						<p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
							{messages.home.description}
						</p>
					</div>

					<Main
						posts={{ recent: recentPosts, recommended: recommendedPosts }}
					/>
				</section>

				<section className="mx-auto w-full max-w-[1440px] px-4 pb-6 sm:px-6 lg:px-8">
					<div className="rounded-[26px] border border-zinc-800/85 bg-lessDarkBg/85 px-5 py-6 sm:px-7 sm:py-7">
						<div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
							<div className="max-w-2xl">
								<h2 className="text-2xl font-somerton uppercase text-wheat sm:text-3xl">
									{messages.home.trendingTitle}
								</h2>
								<p className="mt-1.5 text-sm leading-6 text-zinc-400">
									{messages.home.trendingDescription}
								</p>
							</div>
							<LocalizedLink
								href="/trending"
								className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
							>
								<span>{messages.common.trending}</span>
								<FaArrowRight className="h-3 w-3" aria-hidden="true" />
							</LocalizedLink>
						</div>
						<FirstSection posts={trendingPosts} />
					</div>
				</section>

				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 sm:px-6 lg:px-8">
					<div className="rounded-[26px] border border-zinc-800/85 bg-lessDarkBg/85 px-5 py-6 sm:px-7 sm:py-7">
						<div className="mb-5 max-w-2xl">
							<h2 className="text-2xl font-somerton uppercase text-wheat sm:text-3xl">
								{messages.home.exploreTitle}
							</h2>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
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
			</main>
			<Footer />
		</>
	);
}
