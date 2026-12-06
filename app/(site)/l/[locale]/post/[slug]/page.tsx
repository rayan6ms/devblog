import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import LocalizedLink from "@/components/LocalizedLink";
import { getCachedCommentsForPost } from "@/lib/comments";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import { slugifyPostValue } from "@/lib/post-shared";
import {
	getCachedPublishedPostBySlug,
	getPublishedPostSlugs,
	getRelatedPostsSummary,
} from "@/lib/posts";
import {
	buildLocalizedUrl,
	buildPageMetadata,
	resolveAbsoluteSeoImage,
	serializeJsonLd,
	SITE_NAME,
} from "@/lib/seo";
import CommentSection from "@/post/[slug]/CommentSection";
import PostBody from "@/post/[slug]/PostBody";
import PostEditButton from "@/post/[slug]/PostEditButton";
import PostFooter from "@/post/[slug]/PostFooter";
import PostHeader from "@/post/[slug]/PostHeader";
import ReadingProgressTracker from "@/post/[slug]/ReadingProgressTracker";

export const revalidate = 300;

type PostPageProps = {
	params: Promise<{ locale: string; slug: string }>;
};

export async function generateStaticParams() {
	try {
		const slugs = await getPublishedPostSlugs();
		return slugs.map((slug) => ({
			locale: DEFAULT_LOCALE,
			slug,
		}));
	} catch {
		return [];
	}
}

export async function generateMetadata({
	params,
}: PostPageProps): Promise<Metadata> {
	const { locale: rawLocale, slug } = await params;
	const locale = resolveLocale(rawLocale) || DEFAULT_LOCALE;
	const cachedPost = await getCachedPublishedPostBySlug(slug, locale);

	if (!cachedPost) {
		return buildPageMetadata({
			title: "Post unavailable",
			description: "This post is not available for indexing.",
			path: `/post/${slug}`,
			locale,
			index: false,
		});
	}

	const { post, updatedAt } = cachedPost;
	const modifiedTime = post.lastEditedAt || updatedAt;

	return buildPageMetadata({
		title: post.title,
		description: post.description,
		path: `/post/${post.slug}`,
		locale,
		type: "article",
		image: post.thumbnail,
		keywords: [post.mainTag, ...post.tags],
		authors: [post.author.name],
		publishedTime: post.postedAt,
		modifiedTime,
	});
}

export default async function Page({ params }: PostPageProps) {
	const { locale: rawLocale, slug } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const messages = getMessages(locale);
	const cachedPost = await getCachedPublishedPostBySlug(slug, locale);

	if (!cachedPost) {
		notFound();
	}

	const { post, updatedAt } = cachedPost;
	const [relatedPosts, comments] = await Promise.all([
		getRelatedPostsSummary(post, locale, 3),
		getCachedCommentsForPost(post.id),
	]);
	const articleJsonLd = {
		"@context": "https://schema.org",
		"@type": "BlogPosting",
		headline: post.title,
		description: post.description,
		datePublished: post.postedAt,
		dateModified: post.lastEditedAt || updatedAt,
		inLanguage: post.locale,
		mainEntityOfPage: buildLocalizedUrl(`/post/${post.slug}`, locale),
		url: buildLocalizedUrl(`/post/${post.slug}`, locale),
		articleSection: post.mainTag,
		keywords: [post.mainTag, ...post.tags],
		image: [resolveAbsoluteSeoImage(post.thumbnail)],
		author: {
			"@type": "Person",
			name: post.author.name,
			url: buildLocalizedUrl(`/profile/${post.author.slug}`, locale),
		},
		publisher: {
			"@type": "Organization",
			name: SITE_NAME,
		},
	};

	return (
		<>
			<div className="min-h-screen overflow-x-clip bg-darkBg text-gray">
				<script
					type="application/ld+json"
					dangerouslySetInnerHTML={{
						__html: serializeJsonLd(articleJsonLd),
					}}
				/>
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 sm:pt-6 lg:px-8">
					<div className="grid grid-cols-1 gap-6">
						<PostHeader
							post={post}
							locale={locale}
							editAction={
								<PostEditButton slug={slug} authorId={post.authorId} />
							}
						/>

						<div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
							<div className="min-w-0 w-full max-w-full rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-6 shadow-xl shadow-zinc-950/20 sm:px-7 sm:py-7">
								<ReadingProgressTracker postId={post.id} postSlug={post.slug} />
								<PostBody
									markdown={post.content}
									openImageLabel={messages.post.galleryOpenImage}
								/>
								<CommentSection postId={post.id} initialComments={comments} />
							</div>

							<aside className="grid min-w-0 grid-cols-1 gap-6 xl:sticky xl:top-28 xl:self-start">
								<PostFooter post={post} locale={locale} />

								{relatedPosts.length > 0 ? (
									<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/85 p-5 shadow-lg shadow-zinc-950/10">
										<h2 className="text-2xl font-somerton uppercase text-wheat">
											{messages.post.moreFromThisLane}
										</h2>

										<div className="mt-5 grid grid-cols-1 gap-4">
											{relatedPosts.map((item) => (
												<article
													key={item.id}
													className="min-w-0 overflow-hidden rounded-[24px] border border-zinc-700/50 bg-darkBg/45"
												>
													<LocalizedLink
														href={`/post/${item.slug}`}
														className="block overflow-hidden"
													>
														{item.thumbnail ? (
															// eslint-disable-next-line @next/next/no-img-element
															<img
																src={item.thumbnail}
																alt={item.thumbnailAlt}
																loading="lazy"
																decoding="async"
																className="aspect-[16/10] w-full object-cover transition-transform duration-700 hover:scale-105"
															/>
														) : null}
													</LocalizedLink>
													<div className="p-4">
														<LocalizedLink
															href={`/tag?selected=${slugifyPostValue(item.mainTag)}`}
															className="text-xs uppercase tracking-[0.16em] text-zinc-500 transition-colors hover:text-wheat"
														>
															{item.mainTag}
														</LocalizedLink>
														<LocalizedLink
															href={`/post/${item.slug}`}
															className="mt-3 block break-words text-lg font-semibold leading-7 text-wheat transition-colors hover:text-zinc-100"
														>
															{item.title}
														</LocalizedLink>
														<p className="mt-3 line-clamp-3 break-words text-sm leading-6 text-zinc-400">
															{item.description}
														</p>
													</div>
												</article>
											))}
										</div>
									</section>
								) : null}
							</aside>
						</div>
					</div>
				</section>
			</div>
			<Footer />
		</>
	);
}
