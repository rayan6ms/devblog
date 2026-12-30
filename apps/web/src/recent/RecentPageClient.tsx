"use client";

import { useEffect, useMemo, useState } from "react";
import { FaArrowLeft, FaArrowRight } from "react-icons/fa6";
import slugify from "slugify";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getIntlLocale } from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref, type IPost } from "@/lib/posts-client";

const MAX_PAGE_BUTTONS = 5;
const ITEMS_PER_PAGE = 12;

function parsePageParam(value: string | null) {
	const parsed = Number.parseInt(value || "1", 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function normalizeValue(value: string) {
	return slugify(value, { lower: true, strict: true });
}

function getPaginationRange(currentPage: number, totalPages: number) {
	const half = Math.floor(MAX_PAGE_BUTTONS / 2);
	const start = Math.max(
		1,
		Math.min(currentPage - half, totalPages - MAX_PAGE_BUTTONS + 1),
	);
	const end = Math.min(totalPages, start + MAX_PAGE_BUTTONS - 1);

	return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function PaginationControls({
	currentPage,
	totalPages,
	onPageChange,
}: {
	currentPage: number;
	totalPages: number;
	onPageChange: (page: number) => void;
}) {
	const { messages } = useI18n();
	if (totalPages <= 1) {
		return null;
	}

	const pages = getPaginationRange(currentPage, totalPages);

	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<button
				type="button"
				onClick={() => onPageChange(currentPage - 1)}
				disabled={currentPage === 1}
				className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40"
			>
				<FaArrowLeft className="h-3 w-3" />
				{messages.common.previous}
			</button>

			<div className="flex items-center gap-1">
				{pages.map((page) => (
					<button
						key={page}
						type="button"
						onClick={() => onPageChange(page)}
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
				{messages.common.next}
				<FaArrowRight className="h-3 w-3" />
			</button>
		</div>
	);
}

function RecentPostCard({ post }: { post: IPost }) {
	const { locale, messages } = useI18n();
	const postHref = getPostHref(post);
	const dateFormatter = useMemo(
		() =>
			new Intl.DateTimeFormat(getIntlLocale(locale), {
				month: "short",
				day: "numeric",
				year: "numeric",
			}),
		[locale],
	);

	return (
		<article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 transition-colors hover:border-zinc-600/80">
			<LocalizedLink
				href={postHref}
				className="relative block aspect-[16/10] overflow-hidden bg-darkBg"
			>
				<Image
					fill
					src={post.image}
					alt={post.imageAlt}
					quality={90}
					className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
					sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
				/>
			</LocalizedLink>

			<div className="flex flex-1 flex-col p-4 sm:p-5">
				<div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
					<LocalizedLink
						href={`/tag?selected=${normalizeValue(post.mainTag)}`}
						className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
					>
						{post.mainTag}
					</LocalizedLink>
					<time dateTime={post.date}>
						{dateFormatter.format(new Date(post.date))}
					</time>
				</div>

				<LocalizedLink href={postHref} className="mt-2.5 block">
					<h3 className="text-lg font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h3>
				</LocalizedLink>

				<p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">
					{post.description}
				</p>

				<div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
					<LocalizedLink
						href={getAuthorHref(post)}
						className="transition-colors hover:text-wheat"
					>
						{post.author}
					</LocalizedLink>
					<span className="h-1 w-1 rounded-full bg-zinc-700" />
					<span>{messages.recent.relatedTags(post.tags.length)}</span>
				</div>

				{post.tags.length > 0 ? (
					<div className="mt-auto flex flex-wrap gap-1.5 pt-4">
						{post.tags.slice(0, 4).map((tag) => (
							<LocalizedLink
								key={tag}
								href={`/tag?selected=${normalizeValue(tag)}`}
								className="capitalize rounded-lg border border-zinc-800 bg-darkBg/80 px-2.5 py-0.5 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-wheat"
							>
								{tag}
							</LocalizedLink>
						))}
					</div>
				) : null}
			</div>
		</article>
	);
}

export default function RecentPageClient({
	allPosts,
	recentTopics,
}: {
	allPosts: IPost[];
	recentTopics: Array<{ count: number; label: string }>;
	totalViews: number;
}) {
	const { locale, messages } = useI18n();
	const { localizeHref } = useLocaleNavigation();
	const totalPosts = allPosts.length;
	const totalPages = Math.max(1, Math.ceil(totalPosts / ITEMS_PER_PAGE));
	const [currentPage, setCurrentPage] = useState(1);

	useEffect(() => {
		const syncFromUrl = () => {
			const page = parsePageParam(
				new URLSearchParams(window.location.search).get("page"),
			);
			setCurrentPage(Math.min(page, totalPages));
		};

		syncFromUrl();
		window.addEventListener("popstate", syncFromUrl);
		return () => window.removeEventListener("popstate", syncFromUrl);
	}, [totalPages]);

	const safeCurrentPage = Math.min(currentPage, totalPages);
	const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
	const pagePosts = useMemo(
		() => allPosts.slice(startIndex, startIndex + ITEMS_PER_PAGE),
		[allPosts, startIndex],
	);
	const spotlightPost = safeCurrentPage === 1 ? (pagePosts[0] ?? null) : null;
	const gridPosts = spotlightPost ? pagePosts.slice(1) : pagePosts;
	const pageStart = totalPosts > 0 ? startIndex + 1 : 0;
	const pageEnd = startIndex + pagePosts.length;

	const dateFormatter = useMemo(
		() =>
			new Intl.DateTimeFormat(getIntlLocale(locale), {
				month: "short",
				day: "numeric",
				year: "numeric",
			}),
		[locale],
	);

	const handlePageChange = (page: number) => {
		if (page < 1 || page > totalPages || page === safeCurrentPage) {
			return;
		}

		setCurrentPage(page);
		const nextHref = localizeHref(
			page === 1 ? "/recent" : `/recent?page=${page}`,
		);
		window.history.pushState(null, "", nextHref);
		window.scrollTo({ top: 0, behavior: "smooth" });
	};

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
							onPageChange={handlePageChange}
						/>
					</div>

					{recentTopics.length > 0 ? (
						<div className="mt-4 flex flex-wrap items-center gap-2">
							<span className="mr-1 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
								{messages.recent.freshTopics}
							</span>
							{recentTopics.map((topic) => (
								<LocalizedLink
									key={topic.label}
									href={`/tag?selected=${normalizeValue(topic.label)}`}
									className="capitalize inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-lessDarkBg/90 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
								>
									<span>{topic.label}</span>
									<span className="text-zinc-500">{topic.count}</span>
								</LocalizedLink>
							))}
						</div>
					) : null}

					{spotlightPost ? (
						<article className="group mt-6 grid grid-cols-1 overflow-hidden rounded-[26px] border border-zinc-800/90 bg-lessDarkBg/90 transition-colors hover:border-zinc-600/80 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
							<LocalizedLink
								href={getPostHref(spotlightPost)}
								className="relative block aspect-[16/10] overflow-hidden bg-darkBg lg:aspect-auto lg:min-h-[320px]"
							>
								<Image
									fill
									src={spotlightPost.image}
									alt={spotlightPost.imageAlt}
									quality={90}
									className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
									sizes="(max-width: 1024px) 100vw, 60vw"
								/>
							</LocalizedLink>

							<div className="flex flex-col justify-center p-5 sm:p-7">
								<div className="flex items-center gap-3 text-xs text-zinc-500">
									<LocalizedLink
										href={`/tag?selected=${normalizeValue(spotlightPost.mainTag)}`}
										className="rounded-lg border border-purpleContrast/40 bg-purpleContrast/15 px-2.5 py-1 font-semibold uppercase tracking-[0.14em] text-wheat transition-colors hover:bg-purpleContrast/25"
									>
										{spotlightPost.mainTag}
									</LocalizedLink>
									<time dateTime={spotlightPost.date}>
										{dateFormatter.format(new Date(spotlightPost.date))}
									</time>
								</div>

								<LocalizedLink
									href={getPostHref(spotlightPost)}
									className="mt-4 block"
								>
									<h2 className="text-2xl font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100 sm:text-3xl">
										{spotlightPost.title}
									</h2>
								</LocalizedLink>

								<p className="mt-3 line-clamp-4 text-sm leading-7 text-zinc-400 sm:text-base">
									{spotlightPost.description}
								</p>

								<div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
									<LocalizedLink
										href={getAuthorHref(spotlightPost)}
										className="font-medium text-zinc-300 transition-colors hover:text-wheat"
									>
										{spotlightPost.author}
									</LocalizedLink>
									<span className="h-1 w-1 rounded-full bg-zinc-700" />
									<span>
										{messages.recent.relatedTags(spotlightPost.tags.length)}
									</span>
								</div>
							</div>
						</article>
					) : null}

					{gridPosts.length > 0 ? (
						<div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
							{gridPosts.map((post) => (
								<RecentPostCard key={post.id} post={post} />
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
