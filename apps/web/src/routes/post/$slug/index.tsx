import { createFileRoute, notFound } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n-shared";
import { type PostPageData, slugifyPostValue } from "@/lib/post-shared";
import {
	buildLocalizedUrl,
	buildPageHead,
	resolveAbsoluteSeoImage,
	SITE_NAME,
	serializeJsonLd,
} from "@/lib/seo";
import { getPostBundleServerFn } from "@/lib/server-api";
import CommentSection from "@/post/[slug]/CommentSection";
import PostBody from "@/post/[slug]/PostBody";
import PostEditButton from "@/post/[slug]/PostEditButton";
import PostFooter from "@/post/[slug]/PostFooter";
import PostHeader from "@/post/[slug]/PostHeader";
import ReadingProgressTracker from "@/post/[slug]/ReadingProgressTracker";

export const Route = createFileRoute("/post/$slug/")({
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context, params }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const bundle = await getPostBundleServerFn({
			data: { slug: params.slug, lang: locale },
		});
		if (!bundle) {
			throw notFound();
		}
		return { locale, slug: params.slug, bundle };
	},
	head: ({ loaderData, params }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const post = loaderData?.bundle.post;
		if (!post) {
			return buildPageHead({
				title: "Post unavailable",
				description: "This post is not available for indexing.",
				path: `/post/${params.slug}`,
				locale,
				index: false,
			});
		}
		return buildPageHead({
			title: post.title,
			description: post.description,
			path: `/post/${post.slug}`,
			locale,
			type: "article",
			image: post.thumbnail,
			keywords: [post.mainTag, ...(post.tags ?? [])],
		});
	},
	component: PostPage,
});

function PostPage() {
	const { locale, slug, bundle } = Route.useLoaderData();
	const { messages } = useI18n();
	const post = bundle.post as unknown as PostPageData;
	const postTags = post.tags ?? [];
	const relatedPosts = bundle.relatedPosts ?? [];
	const comments = bundle.comments ?? [];

	const articleJsonLd = {
		"@context": "https://schema.org",
		"@type": "BlogPosting",
		headline: post.title,
		description: post.description,
		datePublished: post.postedAt,
		dateModified: post.lastEditedAt || bundle.post.updatedAt,
		inLanguage: post.locale,
		mainEntityOfPage: buildLocalizedUrl(`/post/${post.slug}`, locale),
		url: buildLocalizedUrl(`/post/${post.slug}`, locale),
		articleSection: post.mainTag,
		keywords: [post.mainTag, ...postTags],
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
			<main id="main-content" className="min-h-screen overflow-x-clip bg-darkBg">
				<script
					type="application/ld+json"
					dangerouslySetInnerHTML={{
						__html: serializeJsonLd(articleJsonLd),
					}}
				/>
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 sm:pt-6 lg:px-8">
					<div className="grid grid-cols-1 gap-6">
						<PostHeader
							key={post.id}
							post={post}
							locale={locale as Locale}
							editAction={
								<PostEditButton slug={slug} authorId={post.authorId} />
							}
						/>

						<div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
							<div className="min-w-0 w-full max-w-full rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-6 shadow-xl shadow-zinc-950/20 sm:px-7 sm:py-7">
								<ReadingProgressTracker
									key={`progress-${post.id}`}
									postId={post.id}
									postSlug={post.slug}
								/>
								<PostBody key={`body-${post.id}`} html={bundle.renderedHtml} />
								<CommentSection
									key={`comments-${post.id}`}
									postId={post.id}
									initialComments={comments}
								/>
							</div>

							<aside className="grid min-w-0 grid-cols-1 gap-6 xl:self-start">
								<PostFooter post={post} locale={locale as Locale} />

								{relatedPosts.length > 0 ? (
									<section className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/85 p-5 shadow-lg shadow-zinc-950/10">
										<h2 className="text-2xl font-somerton uppercase text-wheat">
											{messages.post.moreFromThisLane}
										</h2>

										<div className="mt-5 grid grid-cols-1 gap-4">
											{relatedPosts.map((item) => (
												<article
													key={item.id}
													className="group min-w-0 overflow-hidden rounded-[24px] border border-zinc-700/50 bg-darkBg/45 transition-colors hover:border-zinc-600/80"
												>
													<LocalizedLink
														href={`/post/${item.slug}`}
														className="block overflow-hidden"
													>
														{item.thumbnail ? (
															<img
																src={item.thumbnail}
																alt={item.thumbnailAlt}
																loading="lazy"
																decoding="async"
																className="aspect-[16/10] w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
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
			</main>
			<Footer />
		</>
	);
}
