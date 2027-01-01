import { useNavigate } from "@tanstack/react-router";
import { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { FaXmark } from "react-icons/fa6";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { withLocaleQuery } from "@/lib/i18n-shared";
import {
	buildTagLookup,
	MAX_SELECTED_TAGS,
	matchesTagSearch,
	normalizeTagSearchText,
	postMatchesSelectedTags,
	resolveSelectedTags,
	type TagOption,
	type TagPostItem,
} from "@/tag/types";
import InfiniteScroller from "./InfiniteScroller";
import Sidebar from "./Sidebar";

const TagPostCard = memo(function TagPostCard({
	post,
	onSelectTag,
	priority = false,
	eager = false,
	deferBelowFold = false,
}: {
	post: TagPostItem;
	onSelectTag: (tagSlug: string) => void;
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
					<button
						type="button"
						className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
						onClick={() => onSelectTag(post.mainTagSlug)}
					>
						{post.mainTag}
					</button>
					<time dateTime={post.date}>{post.formattedDate}</time>
				</div>

				<LocalizedLink href={post.postHref} className="mt-2.5 block">
					<h2 className="text-lg font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h2>
				</LocalizedLink>

				<p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">
					{post.description}
				</p>

				<div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-zinc-500">
					<LocalizedLink href={post.authorHref} className="transition-colors hover:text-wheat">
						{post.author}
					</LocalizedLink>

					<div className="flex flex-wrap gap-1.5">
						{post.visibleTags.map((tag) => (
							<button
								key={tag.label}
								type="button"
								className="capitalize rounded-lg border border-zinc-800 bg-darkBg/80 px-2 py-0.5 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-wheat"
								onClick={() => onSelectTag(tag.slug)}
							>
								{tag.label}
							</button>
						))}
					</div>
				</div>
			</div>
		</article>
	);
});

export default function TagsPageClient({
	allPosts,
	mainTags,
	otherTags,
	featuredTags,
	selectedParam,
}: {
	allPosts: TagPostItem[];
	mainTags: TagOption[];
	otherTags: TagOption[];
	featuredTags: TagOption[];
	selectedParam?: string;
}) {
	const { locale, messages } = useI18n();
	const navigate = useNavigate();
	const [tagQuery, setTagQuery] = useState("");
	const deferredTagQuery = useDeferredValue(tagQuery);

	const tagLookup = useMemo(() => buildTagLookup(mainTags, otherTags), [mainTags, otherTags]);
	const selectedTags = useMemo(
		() => resolveSelectedTags(selectedParam, tagLookup),
		[selectedParam, tagLookup],
	);
	const selectedTagSet = useMemo(() => new Set(selectedTags), [selectedTags]);
	const selectedTagsRef = useRef(selectedTags);
	selectedTagsRef.current = selectedTags;

	const posts = useMemo(() => {
		if (selectedTagSet.size === 0) {
			return allPosts;
		}
		return allPosts.filter((post) => postMatchesSelectedTags(post, selectedTagSet));
	}, [allPosts, selectedTagSet]);

	const updateSelectedTags = useCallback(
		(nextTags: string[]) => {
			const href = withLocaleQuery(
				nextTags.length > 0 ? `/tag?selected=${nextTags.join(",")}` : "/tag",
				locale,
			);
			void navigate({ href });
		},
		[locale, navigate],
	);

	const handleSelectTag = useCallback(
		(tagSlug: string) => {
			if (!tagSlug || !tagLookup.validSlugs.has(tagSlug)) {
				return;
			}

			const current = selectedTagsRef.current;
			if (current.includes(tagSlug)) {
				updateSelectedTags(current.filter((item) => item !== tagSlug));
				return;
			}

			const nextSelectedTags = [...current, tagSlug];
			if (nextSelectedTags.length > MAX_SELECTED_TAGS) {
				nextSelectedTags.shift();
			}

			updateSelectedTags(nextSelectedTags);
		},
		[tagLookup, updateSelectedTags],
	);

	const handleRemoveTag = useCallback(
		(tagToRemove: string) => {
			updateSelectedTags(selectedTagsRef.current.filter((tag) => tag !== tagToRemove));
		},
		[updateSelectedTags],
	);

	const handleReset = useCallback(() => {
		updateSelectedTags([]);
	}, [updateSelectedTags]);

	const rawLowerQuery = deferredTagQuery.trim().toLowerCase();
	const normalizedTagQuery = useMemo(
		() => (rawLowerQuery ? normalizeTagSearchText(rawLowerQuery) : ""),
		[rawLowerQuery],
	);
	const mainTagOptions = useMemo(
		() =>
			rawLowerQuery
				? mainTags.filter((tag) => matchesTagSearch(tag, rawLowerQuery, normalizedTagQuery))
				: mainTags,
		[mainTags, normalizedTagQuery, rawLowerQuery],
	);
	const otherTagOptions = useMemo(
		() =>
			rawLowerQuery
				? otherTags.filter((tag) => matchesTagSearch(tag, rawLowerQuery, normalizedTagQuery))
				: otherTags,
		[normalizedTagQuery, otherTags, rawLowerQuery],
	);
	const selectedTagDetails = useMemo(
		() =>
			selectedTags.map((tag) => ({
				label: tagLookup.labelBySlug.get(tag) ?? tag.replaceAll("-", " "),
				slug: tag,
			})),
		[selectedTags, tagLookup],
	);
	const marqueeMainTags = useMemo(() => mainTags.slice(0, 14), [mainTags]);
	const hasCatalogData = mainTags.length > 0 || otherTags.length > 0;
	const summaryLabel =
		selectedTags.length > 0
			? messages.tag.resultsSummary(posts.length, selectedTags.length)
			: messages.tag.showingAll(posts.length);

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<div className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
						<div className="max-w-2xl">
							<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-4xl">
								{messages.tag.title}
							</h1>
							<p className="mt-1.5 text-sm leading-6 text-zinc-400">
								{messages.tag.description} <span className="text-zinc-500">· {summaryLabel}</span>
							</p>
						</div>

						{selectedTagDetails.length > 0 ? (
							<div className="flex flex-wrap items-center gap-2">
								{selectedTagDetails.map((tag) => (
									<span
										key={tag.slug}
										className="capitalize inline-flex items-center gap-1.5 rounded-xl border border-purpleContrast/45 bg-purpleContrast/15 px-3 py-1 text-xs font-medium text-wheat"
									>
										<span>{tag.label}</span>
										<button
											type="button"
											onClick={() => handleRemoveTag(tag.slug)}
											aria-label={messages.tag.removeTag(tag.label)}
											className="text-zinc-300 transition-colors hover:text-white"
										>
											<FaXmark className="h-3 w-3" aria-hidden="true" />
										</button>
									</span>
								))}
								<button
									type="button"
									onClick={handleReset}
									className="rounded-xl border border-zinc-800 bg-greyBg/70 px-3 py-1 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
								>
									{messages.tag.clearFilters}
								</button>
							</div>
						) : null}
					</div>

					{marqueeMainTags.length > 0 ? (
						<div className="mt-4">
							<InfiniteScroller
								tags={marqueeMainTags}
								direction="left"
								label={messages.tag.mainTopics}
								selectedTagSet={selectedTagSet}
								onSelectTag={handleSelectTag}
							/>
						</div>
					) : null}

					<div className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-[290px_minmax(0,1fr)]">
						<Sidebar
							tagQuery={tagQuery}
							selectedCount={selectedTags.length}
							selectedTagSet={selectedTagSet}
							featuredTags={featuredTags}
							mainTags={mainTagOptions}
							otherTags={otherTagOptions}
							maxSelectedTags={MAX_SELECTED_TAGS}
							onSelectTag={handleSelectTag}
							onReset={handleReset}
							onTagQueryChange={setTagQuery}
						/>

						<div className="min-w-0">
							{!hasCatalogData ? (
								<div className="rounded-2xl border border-dashed border-zinc-800 bg-lessDarkBg/60 px-6 py-12 text-center">
									<h2 className="text-2xl font-somerton uppercase text-wheat">
										{messages.tag.unlockAfterFirstPost}
									</h2>
									<p className="mx-auto mt-2 max-w-xl text-sm text-zinc-400">
										{messages.tag.tagBrowsingDescription}
									</p>
								</div>
							) : posts.length > 0 ? (
								<div className="grid gap-5 md:grid-cols-2 xxl:grid-cols-3">
									{posts.map((post, index) => (
										<TagPostCard
											key={post.id}
											post={post}
											onSelectTag={handleSelectTag}
											priority={index === 0}
											eager={index > 0 && index < 3}
											deferBelowFold={index >= 6}
										/>
									))}
								</div>
							) : (
								<div className="rounded-2xl border border-dashed border-zinc-800 bg-lessDarkBg/60 px-6 py-12 text-center">
									<h2 className="text-2xl font-somerton uppercase text-wheat">
										{messages.tag.noPostsFit}
									</h2>
									<p className="mx-auto mt-2 max-w-xl text-sm text-zinc-400">
										{messages.tag.noPostsFitDescription}
									</p>
								</div>
							)}
						</div>
					</div>
				</div>
			</main>
			<Footer />
		</>
	);
}
