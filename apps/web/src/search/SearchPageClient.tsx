"use client";

import { FaArrowLeft, FaArrowRight } from "react-icons/fa6";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import PostsGrid from "@/components/PostsGrid";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import type { IPost } from "@/lib/posts-client";

const MAX_PAGE_BUTTONS = 5;

function getPaginationRange(currentPage: number, totalPages: number) {
	const half = Math.floor(MAX_PAGE_BUTTONS / 2);
	const start = Math.max(
		1,
		Math.min(currentPage - half, totalPages - MAX_PAGE_BUTTONS + 1),
	);
	const end = Math.min(totalPages, start + MAX_PAGE_BUTTONS - 1);

	return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export default function SearchPageClient({
	currentPage,
	posts,
	q,
	totalPages,
	totalResults,
}: {
	currentPage: number;
	posts: IPost[];
	q: string;
	totalPages: number;
	totalResults: number;
}) {
	const { messages } = useI18n();
	const { push } = useLocaleNavigation();
	const heading = messages.search.resultsFor(q);
	const pages = getPaginationRange(currentPage, totalPages);

	const handlePageChange = (page: number) => {
		if (page < 1 || page > totalPages || page === currentPage) {
			return;
		}

		const params = new URLSearchParams();
		params.set("q", q);
		params.set("page", String(page));
		push(`/search?${params.toString()}`);
	};

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<div className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="flex flex-col gap-2 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
						<div className="max-w-2xl">
							<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-4xl">
								{heading}
							</h1>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{messages.search.description}{" "}
								<span className="text-zinc-500">
									· {totalResults} {messages.search.matches.toLowerCase()}
									{totalPages > 1
										? ` · ${messages.common.page} ${currentPage}/${totalPages}`
										: ""}
								</span>
							</p>
						</div>
					</div>

					<div className="mt-6">
						{posts.length === 0 ? (
							<div className="rounded-2xl border border-dashed border-zinc-800 bg-lessDarkBg/60 px-6 py-12 text-center">
								<h2 className="text-2xl font-somerton text-wheat">
									{messages.search.nothingFound(q)}
								</h2>
								<p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-zinc-400">
									{messages.search.noMatchDescription}
								</p>
								<LocalizedLink
									href="/recent"
									className="mt-5 inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-greyBg/80 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500 hover:text-wheat"
								>
									{messages.search.seeRecentPosts}
								</LocalizedLink>
							</div>
						) : (
							<PostsGrid posts={posts} highlightTerm={q} />
						)}

						{posts.length > 0 && totalPages > 1 ? (
							<div className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
								<button
									type="button"
									onClick={() => handlePageChange(currentPage - 1)}
									disabled={currentPage === 1}
									className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-600 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40"
								>
									<FaArrowLeft className="h-3 w-3" />
									{messages.common.previous}
								</button>

								{pages.map((page) => {
									const active = page === currentPage;

									return (
										<button
											key={page}
											type="button"
											onClick={() => handlePageChange(page)}
											className={`inline-flex h-9 min-w-9 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors ${
												active
													? "border-purpleContrast/50 bg-purpleContrast/18 text-wheat"
													: "border-zinc-800 bg-greyBg/70 text-zinc-200 hover:border-zinc-600 hover:text-wheat"
											}`}
										>
											{page}
										</button>
									);
								})}

								<button
									type="button"
									onClick={() => handlePageChange(currentPage + 1)}
									disabled={currentPage === totalPages}
									className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-greyBg/70 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-600 hover:text-wheat disabled:cursor-not-allowed disabled:opacity-40"
								>
									{messages.common.next}
									<FaArrowRight className="h-3 w-3" />
								</button>
							</div>
						) : null}
					</div>
				</div>
			</main>
			<Footer />
		</>
	);
}
