import { createFileRoute, notFound } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n-shared";
import type { PostPageData } from "@/lib/post-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostBundleServerFn } from "@/lib/server-api";
import PostBody from "@/post/[slug]/PostBody";
import PostEditButton from "@/post/[slug]/PostEditButton";
import PostFooter from "@/post/[slug]/PostFooter";
import PostHeader from "@/post/[slug]/PostHeader";

export const Route = createFileRoute("/post/$slug/preview")({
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
		return buildPageHead({
			title: post ? `Preview: ${post.title}` : "Post preview",
			description: post?.description || "Draft preview",
			path: `/post/${params.slug}/preview`,
			locale,
			index: false,
		});
	},
	component: PostPreviewPage,
});

function PostPreviewPage() {
	const { locale, slug, bundle } = Route.useLoaderData();
	const post = bundle.post as unknown as PostPageData;

	return (
		<>
			<main id="main-content" className="min-h-screen overflow-x-clip bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 sm:pt-6 lg:px-8">
					<div className="grid grid-cols-1 gap-6">
						<PostHeader
							post={post}
							locale={locale as Locale}
							editAction={
								<PostEditButton slug={slug} authorId={post.authorId} />
							}
						/>
						<div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
							<div className="min-w-0 w-full max-w-full rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-6 shadow-xl shadow-zinc-950/20 sm:px-7 sm:py-7">
								<PostBody html={bundle.renderedHtml} />
							</div>
							<aside className="grid min-w-0 grid-cols-1 gap-6 xl:sticky xl:top-28 xl:self-start">
								<PostFooter post={post} locale={locale as Locale} />
							</aside>
						</div>
					</div>
				</section>
			</main>
			<Footer />
		</>
	);
}
