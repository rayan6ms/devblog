import { useMemo } from "react";
import { FaEye } from "react-icons/fa6";
import slugify from "slugify";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale } from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref, type IPost } from "@/lib/posts-client";
import Accordion from "@/trending/Accordion";

function formatViews(views: number) {
	return views >= 1000 ? `${(views / 1000).toFixed(1)}k` : `${views}`;
}

function normalizeTag(tag: string) {
	return slugify(tag, { lower: true, strict: true });
}

function RankedPostRow({
	post,
	index,
	formattedDate,
}: {
	post: IPost;
	index: number;
	formattedDate: string;
}) {
	const postHref = getPostHref(post);

	return (
		<article className="group grid gap-4 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 p-4 [content-visibility:auto] [contain-intrinsic-size:auto_280px] transition-colors hover:border-zinc-600/80 sm:grid-cols-[auto_124px_1fr] sm:items-center sm:[contain-intrinsic-size:auto_132px]">
			<div className="flex items-center justify-between gap-3 sm:block">
				<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purpleContrast/35 bg-purpleContrast/15 text-sm font-semibold tabular-nums text-wheat">
					{index + 1}
				</span>
				<span className="flex items-center gap-1 text-xs text-zinc-400 sm:hidden">
					<FaEye className="h-3 w-3" />
					{formatViews(post.views)}
				</span>
			</div>

			<LocalizedLink
				href={postHref}
				className="relative block aspect-[16/10] overflow-hidden rounded-xl bg-darkBg sm:aspect-[7/5]"
			>
				<Image
					fill
					src={post.image}
					alt={post.imageAlt}
					className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
				/>
			</LocalizedLink>

			<div className="min-w-0">
				<div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
					<LocalizedLink
						href={`/tag?selected=${normalizeTag(post.mainTag)}`}
						className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
					>
						{post.mainTag}
					</LocalizedLink>
					<span className="hidden items-center gap-1 text-zinc-400 sm:inline-flex">
						<FaEye className="h-3 w-3" />
						{formatViews(post.views)}
					</span>
				</div>

				<LocalizedLink href={postHref} className="mt-1.5 block">
					<h3 className="line-clamp-2 text-base font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h3>
				</LocalizedLink>

				<p className="mt-1.5 line-clamp-2 text-sm leading-6 text-zinc-400">
					{post.description}
				</p>

				<div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
					<LocalizedLink
						href={getAuthorHref(post)}
						className="transition-colors hover:text-wheat"
					>
						{post.author}
					</LocalizedLink>
					<span className="h-1 w-1 rounded-full bg-zinc-700" />
					<time dateTime={post.date}>{formattedDate}</time>
				</div>
			</div>
		</article>
	);
}

export default function TrendingPageClient({ posts }: { posts: IPost[] }) {
	const { locale, messages } = useI18n();
	const accordionPosts = useMemo(() => posts.slice(0, 5), [posts]);
	const formattedDates = useMemo(() => {
		const formatter = new Intl.DateTimeFormat(getIntlLocale(locale), {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
		return posts.map((post) => formatter.format(new Date(post.date)));
	}, [locale, posts]);
	const topTopics = useMemo(() => {
		const counts = new Map<string, number>();

		posts.forEach((post) => {
			counts.set(post.mainTag, (counts.get(post.mainTag) ?? 0) + 1);
		});

		return [...counts.entries()]
			.map(([label, count]) => ({ count, label }))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
			.slice(0, 6);
	}, [posts]);

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<div className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
						<div className="max-w-2xl">
							<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-4xl">
								{messages.trending.title}
							</h1>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{messages.trending.description}
							</p>
						</div>

						{topTopics.length > 0 ? (
							<div className="flex flex-wrap items-center gap-1.5">
								{topTopics.map((topic) => (
									<LocalizedLink
										key={topic.label}
										href={`/tag?selected=${normalizeTag(topic.label)}`}
										className="capitalize inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
									>
										<span>{topic.label}</span>
										<span className="text-zinc-500">{topic.count}</span>
									</LocalizedLink>
								))}
							</div>
						) : null}
					</div>

					{accordionPosts.length > 0 ? (
						<div className="mt-6">
							<Accordion posts={accordionPosts} />
						</div>
					) : null}

					<section className="mt-8">
						<div className="mb-4 max-w-2xl">
							<h2 className="text-2xl font-somerton uppercase text-wheat">
								{messages.trending.topMomentum}
							</h2>
							<p className="mt-1 text-sm leading-6 text-zinc-400">
								{messages.trending.topMomentumDescription}
							</p>
						</div>

						{posts.length > 0 ? (
							<div className="grid gap-4 lg:grid-cols-2">
								{posts.map((post, index) => (
									<RankedPostRow
										key={post.id}
										post={post}
										index={index}
										formattedDate={formattedDates[index] ?? ""}
									/>
								))}
							</div>
						) : (
							<div className="rounded-2xl border border-dashed border-zinc-800 bg-lessDarkBg/60 px-6 py-12 text-center text-sm text-zinc-400">
								{messages.trending.noTrending}
							</div>
						)}
					</section>
				</div>
			</main>
			<Footer />
		</>
	);
}
