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
			<div className="min-h-screen bg-darkBg text-gray">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-8 pt-6 sm:px-6 lg:px-8">
					<h1 className="sr-only">{messages.home.title}</h1>
					<Main
						posts={{ recent: recentPosts, recommended: recommendedPosts }}
					/>
				</section>

				<section className="mx-auto w-full max-w-[1440px] border-t border-zinc-800/80 px-4 py-8 sm:px-6 lg:px-8">
					<div className="mb-5 flex items-baseline justify-between gap-4">
						<h2 className="text-2xl font-somerton uppercase text-wheat sm:text-3xl">
							{messages.home.trendingTitle}
						</h2>
						<LocalizedLink
							href="/trending"
							className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
						>
							<span>{messages.common.trending}</span>
							<FaArrowRight className="h-3 w-3" aria-hidden="true" />
						</LocalizedLink>
					</div>
					<FirstSection posts={trendingPosts} />
				</section>

				<section className="mx-auto w-full max-w-[1440px] border-t border-zinc-800/80 px-4 pb-12 pt-8 sm:px-6 lg:px-8">
					<div className="mb-5 flex items-baseline justify-between gap-4">
						<h2 className="text-2xl font-somerton uppercase text-wheat sm:text-3xl">
							{messages.home.exploreTitle}
						</h2>
						<LocalizedLink
							href="/recent"
							className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
						>
							<span>{messages.common.recent}</span>
							<FaArrowRight className="h-3 w-3" aria-hidden="true" />
						</LocalizedLink>
					</div>
					<SecondSection
						posts={{
							popular: popularPosts,
							recent: recentPosts,
							trending: trendingPosts,
						}}
					/>
				</section>
			</div>
			<Footer />
		</>
	);
}
