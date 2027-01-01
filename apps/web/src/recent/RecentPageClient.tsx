import { useNavigate } from "@tanstack/react-router";
import { memo, useCallback, useMemo } from "react";
import { FaArrowLeft, FaArrowRight } from "react-icons/fa6";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { withLocaleQuery } from "@/lib/i18n-shared";
import {
	clampRecentPage,
	getRecentPaginationRange,
	RECENT_ITEMS_PER_PAGE,
	type RecentPostItem,
	type RecentTopic,
} from "@/recent/types";

const PaginationControls = memo(function PaginationControls({
	currentPage,
	totalPages,
	pages,
	previousLabel,
	nextLabel,
	onPageChange,
}: {
	currentPage: number;
	totalPages: number;
	pages: number[];
	previousLabel: string;
	nextLabel: string;
	onPageChange: (page: number) => void;
}) {
	if (totalPages <= 1) {
		return null;
	}

	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<button
				type="button"
				onClick={() => onPageChange(currentPage - 1)}
				disabled={currentPage === 1}
				className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40"
			>
				<FaArrowLeft className="h-3 w-3" aria-hidden="true" />
				{previousLabel}
			</button>

			<div className="flex items-center gap-1">
				{pages.map((page) => (
					<button
						key={page}
						type="button"
						onClick={() => onPageChange(page)}
						aria-current={page === currentPage ? "page" : undefined}
						className={`h-9 min-w-9 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
							page === currentPage
								? "border-purpleContrast/50 bg-purpleContrast/16 text-wheat"
								: "border-zinc-800 bg-greyBg/70 text-zinc-300 hover:border-zinc-600 hover:text-wheat"
						}`}
					>
						{page}
					</button>
				))}
			</div>

			<button
				type="button"
				onClick={() => onPageChange(currentPage + 1)}
				disabled={currentPage === totalPages}
				className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40"
			>
				{nextLabel}
				<FaArrowRight className="h-3 w-3" aria-hidden="true" />
			</button>
		</div>
	);
});

const RecentTopicsBar = memo(function RecentTopicsBar({
	topics,
	headingLabel,
}: {
	topics: RecentTopic[];
	headingLabel: string;
}) {
	if (topics.length === 0) {
		return null;
	}

	return (
		<div className="mt-4 flex flex-wrap items-center gap-2">
			<span className="mr-1 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
				{headingLabel}
			</span>
			{topics.map((topic) => (
				<LocalizedLink
					key={topic.label}
					href={`/tag?selected=${topic.slug}`}
					className="capitalize inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
				>
					<span>{topic.label}</span>
					<span className="text-zinc-500">{topic.count}</span>
				</LocalizedLink>
			))}
		</div>
	);
});

const SpotlightPostCard = memo(function SpotlightPostCard({
	post,
	relatedTagsLabel,
}: {
	post: RecentPostItem;
	relatedTagsLabel: string;
}) {
	return (
		<article className="group mt-6 grid grid-cols-1 overflow-hidden rounded-[26px] border border-zinc-800/90 bg-lessDarkBg/90 transition-colors hover:border-zinc-600/80 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
			<LocalizedLink
				href={post.postHref}
				className="relative block aspect-[16/10] overflow-hidden bg-darkBg lg:aspect-auto lg:min-h-[320px]"
			>
				<Image
					fill
					priority
					src={post.image}
					alt={post.imageAlt}
					className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
				/>
			</LocalizedLink>

			<div className="flex flex-col justify-center p-5 sm:p-7">
				<div className="flex items-center gap-3 text-xs text-zinc-500">
					<LocalizedLink
						href={`/tag?selected=${post.tagSlug}`}
						className="rounded-lg border border-purpleContrast/40 bg-purpleContrast/15 px-2.5 py-1 font-semibold uppercase tracking-[0.14em] text-wheat transition-colors hover:bg-purpleContrast/25"
					>
						{post.mainTag}
					</LocalizedLink>
					<time dateTime={post.date}>{post.formattedDate}</time>
				</div>

				<LocalizedLink href={post.postHref} className="mt-4 block">
					<h2 className="text-2xl font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100 sm:text-3xl">
						{post.title}
					</h2>
				</LocalizedLink>

				<p className="mt-3 line-clamp-4 text-sm leading-7 text-zinc-400 sm:text-base">
					{post.description}
				</p>

				<div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
					<LocalizedLink
						href={post.authorHref}
						className="font-medium text-zinc-300 transition-colors hover:text-wheat"
					>
						{post.author}
					</LocalizedLink>
					<span className="h-1 w-1 rounded-full bg-zinc-700" aria-hidden="true" />
					<span>{relatedTagsLabel}</span>
				</div>
			</div>
		</article>
	);
});

const RecentPostCard = memo(function RecentPostCard({
	post,
	relatedTagsLabel,
	priority = false,
	eager = false,
	deferBelowFold = false,
}: {
	post: RecentPostItem;
	relatedTagsLabel: string;
	priority?: boolean;
	eager?: boolean;
	deferBelowFold?: boolean;
}) {
	return (
		<article
			className={`group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 transition-colors hover:border-zinc-600/80${
				deferBelowFold ? " [content-visibility:auto] [contain-intrinsic-block-size:auto_28rem]" : ""
			}`}
		>
			<LocalizedLink
				href={post.postHref}
				className="relative block aspect-[16/10] overflow-hidden bg-darkBg"
			>
				<Image
					fill
					priority={priority}
					loading={eager && !priority ? "eager" : undefined}
					src={post.image}
					alt={post.imageAlt}
					className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
				/>
			</LocalizedLink>

			<div className="flex flex-1 flex-col p-4 sm:p-5">
				<div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
					<LocalizedLink
						href={`/tag?selected=${post.tagSlug}`}
						className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
					>
						{post.mainTag}
					</LocalizedLink>
					<time dateTime={post.date}>{post.formattedDate}</time>
				</div>

				<LocalizedLink href={post.postHref} className="mt-2.5 block">
					<h3 className="text-lg font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h3>
				</LocalizedLink>

				<p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">
					{post.description}
				</p>

				<div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
					<LocalizedLink href={post.authorHref} className="transition-colors hover:text-wheat">
						{post.author}
					</LocalizedLink>
					<span className="h-1 w-1 rounded-full bg-zinc-700" aria-hidden="true" />
					<span>{relatedTagsLabel}</span>
				</div>

				{post.tags.length > 0 ? (
					<div className="mt-auto flex flex-wrap gap-1.5 pt-4">
						{post.tags.map((tag) => (
							<LocalizedLink
								key={tag.label}
								href={`/tag?selected=${tag.slug}`}
								className="capitalize rounded-lg border border-zinc-800 bg-darkBg/80 px-2.5 py-0.5 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-wheat"
							>
								{tag.label}
							</LocalizedLink>
						))}
					</div>
				) : null}
			</div>
		</article>
	);
});

export default function RecentPageClient({
	allPosts,
	recentTopics,
	initialPage = 1,
}: {
	allPosts: RecentPostItem[];
	recentTopics: RecentTopic[];
	initialPage?: number;
}) {
	const { locale, messages } = useI18n();
	const navigate = useNavigate();
	const totalPosts = allPosts.length;
	const { safeCurrentPage, totalPages } = clampRecentPage(initialPage, totalPosts);
	const startIndex = (safeCurrentPage - 1) * RECENT_ITEMS_PER_PAGE;
	const pagePosts = useMemo(
		() => allPosts.slice(startIndex, startIndex + RECENT_ITEMS_PER_PAGE),
		[allPosts, startIndex],
	);
	const spotlightPost = safeCurrentPage === 1 ? (pagePosts[0] ?? null) : null;
	const gridPosts = useMemo(
		() => (spotlightPost ? pagePosts.slice(1) : pagePosts),
		[pagePosts, spotlightPost],
	);
	const paginationPages = useMemo(
		() => getRecentPaginationRange(safeCurrentPage, totalPages),
		[safeCurrentPage, totalPages],
	);
	const pageStart = totalPosts > 0 ? startIndex + 1 : 0;
	const pageEnd = startIndex + pagePosts.length;

	const handlePageChange = useCallback(
		(page: number) => {
			if (page < 1 || page > totalPages || page === safeCurrentPage) {
				return;
			}

			const href = withLocaleQuery(page === 1 ? "/recent" : `/recent?page=${page}`, locale);
			void navigate({ href });
			const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			window.scrollTo({
				top: 0,
				behavior: prefersReducedMotion ? "auto" : "smooth",
			});
		},
		[locale, navigate, safeCurrentPage, totalPages],
	);

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<div className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
						<div className="max-w-2xl">
							<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-4xl">
								{messages.recent.title}
							</h1>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{messages.recent.description}{" "}
								<span className="text-zinc-500">
									·{" "}
									{totalPosts > 0
										? messages.recent.visibleRange(pageStart, pageEnd, totalPosts)
										: messages.recent.noPublishedShort}
								</span>
							</p>
						</div>

						<PaginationControls
							currentPage={safeCurrentPage}
							totalPages={totalPages}
							pages={paginationPages}
							previousLabel={messages.common.previous}
							nextLabel={messages.common.next}
							onPageChange={handlePageChange}
						/>
					</div>

					<RecentTopicsBar topics={recentTopics} headingLabel={messages.recent.freshTopics} />

					{spotlightPost ? (
						<SpotlightPostCard
							post={spotlightPost}
							relatedTagsLabel={messages.recent.relatedTags(spotlightPost.tagCount)}
						/>
					) : null}

					{gridPosts.length > 0 ? (
						<div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
							{gridPosts.map((post, index) => (
								<RecentPostCard
									key={post.id}
									post={post}
									relatedTagsLabel={messages.recent.relatedTags(post.tagCount)}
									priority={!spotlightPost && index === 0}
									eager={!spotlightPost && index > 0 && index < 3}
									deferBelowFold={index >= 6}
								/>
							))}
						</div>
					) : !spotlightPost ? (
						<div className="mt-6 rounded-2xl border border-dashed border-zinc-800 bg-lessDarkBg/60 px-6 py-12 text-center text-sm text-zinc-400">
							{messages.recent.noPosts}
						</div>
					) : null}

					{totalPages > 1 ? (
						<div className="mt-8 flex justify-center">
							<PaginationControls
								currentPage={safeCurrentPage}
								totalPages={totalPages}
								pages={paginationPages}
								previousLabel={messages.common.previous}
								nextLabel={messages.common.next}
								onPageChange={handlePageChange}
							/>
						</div>
					) : null}
				</div>
			</main>
			<Footer />
		</>
	);
}
