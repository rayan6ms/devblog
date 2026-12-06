import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import { auth } from "@/lib/auth";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE, resolveLocale } from "@/lib/i18n-shared";
import { canEditPost, canViewPost } from "@/lib/post-shared";
import {
	getLocalizedPostBySlugWithAuthor,
	mapPostForPage,
} from "@/lib/posts";
import { buildPageMetadata } from "@/lib/seo";
import PostBody from "@/post/[slug]/PostBody";
import PostEditButton from "@/post/[slug]/PostEditButton";
import PostFooter from "@/post/[slug]/PostFooter";
import PostHeader from "@/post/[slug]/PostHeader";

export const dynamic = "force-dynamic";

type PreviewPostPageProps = {
	params: Promise<{ locale: string; slug: string }>;
};

export async function generateMetadata({
	params,
}: PreviewPostPageProps): Promise<Metadata> {
	const { locale: rawLocale, slug } = await params;
	const locale = resolveLocale(rawLocale) || DEFAULT_LOCALE;

	return buildPageMetadata({
		title: "Post preview",
		description: "Private post preview.",
		path: `/post/${slug}/preview`,
		locale,
		index: false,
	});
}

export default async function PreviewPostPage({
	params,
}: PreviewPostPageProps) {
	const { locale: rawLocale, slug } = await params;
	const locale = resolveLocale(rawLocale);
	if (!locale) {
		notFound();
	}

	const [session, postRecord] = await Promise.all([
		auth(),
		getLocalizedPostBySlugWithAuthor(slug, locale),
	]);

	if (!postRecord || !canViewPost(postRecord, session?.user)) {
		notFound();
	}

	const messages = getMessages(locale);
	const post = mapPostForPage(postRecord, locale);
	const canEditCurrentPost = canEditPost(postRecord, session?.user);

	return (
		<>
			<div className="min-h-screen overflow-x-clip bg-darkBg text-gray">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 sm:pt-6 lg:px-8">
					<div className="grid grid-cols-1 gap-6">
						<PostHeader
							post={post}
							locale={locale}
							editAction={
								canEditCurrentPost ? <PostEditButton slug={slug} /> : null
							}
						/>

						<div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
							<div className="min-w-0 w-full max-w-full rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-6 shadow-xl shadow-zinc-950/20 sm:px-7 sm:py-7">
								<PostBody
									markdown={post.content}
									openImageLabel={messages.post.galleryOpenImage}
								/>
							</div>

							<aside className="grid min-w-0 grid-cols-1 gap-6 xl:sticky xl:top-28 xl:self-start">
								<PostFooter post={post} locale={locale} />
							</aside>
						</div>
					</div>
				</section>
			</div>
			<Footer />
		</>
	);
}
