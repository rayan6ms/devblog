"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { FaXmark } from "react-icons/fa6";
import slugify from "slugify";
import Image from "@/components/AppImage";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getIntlLocale } from "@/lib/i18n-shared";
import {
	getAuthorHref,
	getPostHref,
	type IPost,
	type TagCatalog,
} from "@/lib/posts-client";
import InfiniteScroller from "./InfiniteScroller";
import Sidebar, { type TagOption } from "./Sidebar";

const MAX_SELECTED_TAGS = 5;

function normalizeTagValue(value: string) {
	return slugify(value, { lower: true, strict: true });
}

function isValidTag(tag: string, allTags: string[]) {
	const normalizedTag = normalizeTagValue(tag);
	return allTags.some(
		(validTag) => normalizeTagValue(validTag) === normalizedTag,
	);
}

function matchesTagSearch(tag: TagOption, query: string) {
	if (!query) {
		return true;
	}

	return (
		tag.slug.includes(query) ||
		tag.name.toLowerCase().includes(query.toLowerCase())
	);
}

function dedupeTagOptions(tags: TagOption[]) {
	const uniqueBySlug = new Map<string, TagOption>();

	for (const tag of tags) {
		const existing = uniqueBySlug.get(tag.slug);
		if (
			!existing ||
			tag.count > existing.count ||
			tag.name.localeCompare(existing.name) < 0
		) {
			uniqueBySlug.set(tag.slug, tag);
		}
	}

	return Array.from(uniqueBySlug.values());
}

function TagPostCard({
	post,
	onSelectTag,
}: {
	post: IPost;
	onSelectTag: (tag: string) => void;
}) {
	const { locale } = useI18n();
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
					<button
						type="button"
						className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
						onClick={() => onSelectTag(post.mainTag)}
					>
						{post.mainTag}
					</button>
					<time dateTime={post.date}>
						{dateFormatter.format(new Date(post.date))}
					</time>
				</div>

				<LocalizedLink href={postHref} className="mt-2.5 block">
					<h2 className="text-lg font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h2>
				</LocalizedLink>

				<p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">
					{post.description}
				</p>

				<div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-zinc-500">
					<LocalizedLink
						href={getAuthorHref(post)}
						className="transition-colors hover:text-wheat"
					>
						{post.author}
					</LocalizedLink>

					<div className="flex flex-wrap gap-1.5">
						{Array.from(
							new Set(post.tags.map((tag) => tag.trim()).filter(Boolean)),
						)
							.slice(0, 3)
							.map((tag) => (
								<button
									key={tag}
									type="button"
									className="capitalize rounded-lg border border-zinc-800 bg-darkBg/80 px-2 py-0.5 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-wheat"
									onClick={() => onSelectTag(tag)}
								>
									{tag}
								</button>
							))}
					</div>
				</div>
			</div>
		</article>
	);
}

export default function TagsPageClient({
	allPosts,
	tagCatalog,
}: {
	allPosts: IPost[];
	tagCatalog: TagCatalog;
}) {
	const { messages } = useI18n();
	const { localizeHref } = useLocaleNavigation();
	const [tagQuery, setTagQuery] = useState("");
	const [selectedTags, setSelectedTags] = useState<string[]>([]);
	const deferredTagQuery = useDeferredValue(tagQuery);
	const mainTags = useMemo(
		() => dedupeTagOptions(tagCatalog.mainTags),
		[tagCatalog.mainTags],
	);
	const otherTags = useMemo(
		() => dedupeTagOptions(tagCatalog.otherTags),
		[tagCatalog.otherTags],
	);
	const allTags = useMemo(
		() =>
			Array.from(new Set([...mainTags, ...otherTags].map((tag) => tag.name))),
		[mainTags, otherTags],
	);

	const parseSelectedFromSearch = useCallback(
		(search: string) => {
			const selectedParam = new URLSearchParams(search).get("selected") || "";
			const uniqueTags = new Set<string>();
			return selectedParam
				.split(",")
				.map((tag) => normalizeTagValue(tag))
				.filter((tag) => {
					if (!tag || !isValidTag(tag, allTags) || uniqueTags.has(tag)) {
						return false;
					}

					uniqueTags.add(tag);
					return true;
				})
				.slice(0, MAX_SELECTED_TAGS);
		},
		[allTags],
	);

	useEffect(() => {
		const syncFromUrl = () => {
			setSelectedTags(parseSelectedFromSearch(window.location.search));
		};

		syncFromUrl();
		window.addEventListener("popstate", syncFromUrl);
		return () => window.removeEventListener("popstate", syncFromUrl);
	}, [parseSelectedFromSearch]);

	const posts = useMemo(() => {
		if (selectedTags.length === 0) {
			return allPosts;
		}

		return allPosts.filter((post) => {
			const normalizedMainTag = normalizeTagValue(post.mainTag);
			const normalizedPostTags = post.tags.map((tag) => normalizeTagValue(tag));
			return selectedTags.some(
				(tagSlug) =>
					tagSlug === normalizedMainTag || normalizedPostTags.includes(tagSlug),
			);
		});
	}, [allPosts, selectedTags]);

	const updateSelectedTags = (nextTags: string[]) => {
		setSelectedTags(nextTags);
		const nextHref = localizeHref(
			nextTags.length > 0 ? `/tag?selected=${nextTags.join(",")}` : "/tag",
		);
		window.history.pushState(null, "", nextHref);
	};

	const handleSelectTag = (tag: string) => {
		const nextTag = normalizeTagValue(tag);

		if (!isValidTag(nextTag, allTags)) {
			return;
		}

		if (selectedTags.includes(nextTag)) {
			updateSelectedTags(selectedTags.filter((item) => item !== nextTag));
			return;
		}

		const nextSelectedTags = [...selectedTags, nextTag];
		if (nextSelectedTags.length > MAX_SELECTED_TAGS) {
			nextSelectedTags.shift();
		}

		updateSelectedTags(nextSelectedTags);
	};

	const handleRemoveTag = (tagToRemove: string) => {
		updateSelectedTags(selectedTags.filter((tag) => tag !== tagToRemove));
	};

	const normalizedTagQuery = normalizeTagValue(deferredTagQuery);
	const mainTagOptions = useMemo(
		() => mainTags.filter((tag) => matchesTagSearch(tag, normalizedTagQuery)),
		[mainTags, normalizedTagQuery],
	);
	const otherTagOptions = useMemo(
		() => otherTags.filter((tag) => matchesTagSearch(tag, normalizedTagQuery)),
		[normalizedTagQuery, otherTags],
	);
	const featuredTags = useMemo(
		() =>
			dedupeTagOptions([...mainTags, ...otherTags])
				.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
				.slice(0, 8),
		[mainTags, otherTags],
	);
	const tagLabelMap = useMemo(
		() =>
			new Map([...mainTags, ...otherTags].map((tag) => [tag.slug, tag.name])),
		[mainTags, otherTags],
	);
	const selectedTagDetails = useMemo(
		() =>
			selectedTags.map((tag) => ({
				label: tagLabelMap.get(tag) ?? tag.replaceAll("-", " "),
				slug: tag,
			})),
		[selectedTags, tagLabelMap],
	);
	const marqueeMainTags = mainTags.slice(0, 14).map((tag) => tag.name);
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
								{messages.tag.description}{" "}
								<span className="text-zinc-500">· {summaryLabel}</span>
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
									onClick={() => updateSelectedTags([])}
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
								selectedTags={selectedTags}
								onSelectTag={handleSelectTag}
							/>
						</div>
					) : null}

					<div className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-[290px_minmax(0,1fr)]">
						<Sidebar
							tagQuery={tagQuery}
							selectedTags={selectedTags}
							featuredTags={featuredTags}
							mainTags={mainTagOptions}
							otherTags={otherTagOptions}
							maxSelectedTags={MAX_SELECTED_TAGS}
							onSelectTag={handleSelectTag}
							onReset={() => updateSelectedTags([])}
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
									{posts.map((post) => (
										<TagPostCard
											key={post.id}
											post={post}
											onSelectTag={handleSelectTag}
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
