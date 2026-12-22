"use client";

import Image from "@/components/AppImage";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import slugify from "slugify";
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
import SelectedTags from "./SelectedTags";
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
		<article className="group flex h-full flex-col overflow-hidden rounded-[26px] border border-zinc-700/50 bg-greyBg/90 shadow-lg shadow-zinc-950/20 transition-colors hover:border-zinc-500/70">
			<LocalizedLink
				href={postHref}
				className="relative block aspect-[16/10] overflow-hidden"
			>
				<Image
					fill
					src={post.image}
					alt={post.imageAlt}
					quality={90}
					className="object-cover transition-transform duration-700 group-hover:scale-105"
					sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
				/>
			</LocalizedLink>

			<div className="flex flex-1 flex-col p-5">
				<div className="flex items-start">
					<button
						type="button"
						className="rounded-full border border-zinc-700/60 bg-darkBg px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-wheat"
						onClick={() => onSelectTag(post.mainTag)}
					>
						{post.mainTag}
					</button>
				</div>

				<LocalizedLink href={postHref} className="mt-4 block">
					<h3 className="text-xl font-semibold leading-8 text-wheat transition-colors group-hover:text-zinc-100">
						{post.title}
					</h3>
				</LocalizedLink>

				<p className="mt-3 line-clamp-3 text-sm leading-6 text-zinc-400">
					{post.description}
				</p>

				<div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
					<LocalizedLink
						href={getAuthorHref(post)}
						className="transition-colors hover:text-wheat"
					>
						{post.author}
					</LocalizedLink>
					<span className="h-1 w-1 rounded-full bg-zinc-700" />
					<time dateTime={post.date}>
						{dateFormatter.format(new Date(post.date))}
					</time>
				</div>

				<div className="mt-5 flex flex-wrap gap-2">
					{Array.from(
						new Set(post.tags.map((tag) => tag.trim()).filter(Boolean)),
					)
						.slice(0, 4)
						.map((tag) => (
							<button
								key={tag}
								type="button"
								className="capitalize rounded-full border border-zinc-700/60 bg-darkBg px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-500 hover:text-wheat"
								onClick={() => onSelectTag(tag)}
							>
								{tag}
							</button>
						))}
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
			const selectedParam =
				new URLSearchParams(search).get("selected") || "";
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

		if (!isValidTag(nextTag, allTags) || selectedTags.includes(nextTag)) {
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
	const marqueeMainTags =
		mainTags.length > 0
			? mainTags.slice(0, 10).map((tag) => tag.name)
			: mainTags.map((tag) => tag.name);
	const marqueeOtherTags =
		otherTags.length > 0
			? otherTags.slice(0, 14).map((tag) => tag.name)
			: otherTags.map((tag) => tag.name);
	const hasCatalogData = mainTags.length > 0 || otherTags.length > 0;

	return (
		<>
			<div className="min-h-screen bg-darkBg text-gray">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-4 pt-8 sm:px-6 lg:px-8">
					<div className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 shadow-xl shadow-zinc-950/20">
						<div className="border-b border-zinc-700/50 px-6 py-8 sm:px-8">
							<div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
								<div className="max-w-3xl">
									<h1 className="text-4xl font-somerton uppercase text-wheat sm:text-5xl">
										{messages.tag.title}
									</h1>
									<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
										{messages.tag.description}
									</p>
								</div>

								<div className="grid gap-3 sm:grid-cols-3">
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.tag.totalTags}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{allTags.length}
										</p>
									</div>
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.tag.selected}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{selectedTags.length}
										</p>
									</div>
									<div className="rounded-2xl border border-zinc-700/50 bg-greyBg/75 px-4 py-4">
										<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
											{messages.tag.visiblePosts}
										</p>
										<p className="mt-2 text-3xl font-semibold text-wheat">
											{posts.length}
										</p>
									</div>
								</div>
							</div>
						</div>

						<div className="space-y-4 px-4 py-5 sm:px-6">
							<InfiniteScroller
								tags={marqueeMainTags}
								direction="left"
								label={messages.tag.mainTopics}
								description={messages.tag.mainTopicsDescription}
								selectedTags={selectedTags}
								onSelectTag={handleSelectTag}
							/>
							<InfiniteScroller
								tags={marqueeOtherTags}
								direction="right"
								label={messages.tag.supportingTags}
								description={messages.tag.supportingTagsDescription}
								selectedTags={selectedTags}
								onSelectTag={handleSelectTag}
							/>
						</div>
					</div>
				</section>

				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 sm:px-6 lg:px-8">
					<div className="grid grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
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

						<div className="min-w-0 space-y-6">
							<SelectedTags
								tags={selectedTagDetails}
								resultsCount={posts.length}
								onRemoveTag={handleRemoveTag}
								onReset={() => updateSelectedTags([])}
							/>

							{!hasCatalogData ? (
								<div className="rounded-[26px] border border-dashed border-zinc-700/60 bg-lessDarkBg/80 px-6 py-10 text-center shadow-lg shadow-zinc-950/10">
									<h2 className="text-3xl font-somerton uppercase text-wheat">
										{messages.tag.unlockAfterFirstPost}
									</h2>
									<p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-zinc-400">
										{messages.tag.tagBrowsingDescription}
									</p>
								</div>
							) : posts.length > 0 ? (
								<div className="grid gap-4 md:grid-cols-2 xxl:grid-cols-3">
									{posts.map((post) => (
										<TagPostCard
											key={post.id}
											post={post}
											onSelectTag={handleSelectTag}
										/>
									))}
								</div>
							) : (
								<div className="rounded-[26px] border border-dashed border-zinc-700/60 bg-lessDarkBg/80 px-6 py-10 text-center shadow-lg shadow-zinc-950/10">
									<h2 className="text-3xl font-somerton uppercase text-wheat">
										{messages.tag.noPostsFit}
									</h2>
									<p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-zinc-400">
										{messages.tag.noPostsFitDescription}
									</p>
								</div>
							)}
						</div>
					</div>
				</section>
			</div>
			<Footer />
		</>
	);
}
