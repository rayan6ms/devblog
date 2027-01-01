import { createFileRoute, notFound } from "@tanstack/react-router";
import { lazy, Suspense, useMemo } from "react";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE, type Locale, resolveLocale } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostEditBundleServerFn } from "@/lib/server-api";

const Form = lazy(() => import("@/new_post/Form"));
const PostTranslationForm = lazy(() => import("@/post/[slug]/PostTranslationForm"));

export const Route = createFileRoute("/post/$slug/edit")({
	loader: async ({ context, params }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const res = await getPostEditBundleServerFn({
			data: { slug: params.slug },
		});
		if (res.status === 404) {
			throw notFound();
		}
		return {
			locale,
			slug: params.slug,
			denied: res.status === 401 || res.status === 403 || !res.bundle,
			bundle: res.bundle,
		};
	},
	headers: () => ({
		"Cache-Control": "private, no-cache",
	}),
	head: ({ loaderData, params }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.newPost.editPageTitle ?? "Edit post",
			description: messages?.newPost.editPageDescription ?? "Edit post",
			path: `/post/${params.slug}/edit`,
			locale,
			index: false,
		});
	},
	component: EditPostPage,
});

function EditPostPage() {
	const { slug, denied, bundle } = Route.useLoaderData();
	const { messages } = useI18n();

	const editorData = useMemo(() => {
		if (denied || !bundle) {
			return null;
		}
		const { post, translations, mainTags } = bundle;
		const originalLocale = resolveLocale(post.locale) || DEFAULT_LOCALE;
		const mappedTranslations = (translations ?? []).flatMap((tr) => {
			const trLocale = resolveLocale(tr.locale);
			if (!trLocale) return [];
			return [
				{
					locale: trLocale as Locale,
					title: tr.title,
					content: tr.content,
					description: tr.description || "",
					thumbnailAlt: tr.thumbnailAlt || "",
					updatedAt: tr.updatedAt,
				},
			];
		});
		return {
			mainTags: mainTags ?? [],
			originalLocale,
			mappedTranslations,
			initialValues: {
				locale: originalLocale,
				title: post.title,
				slug: post.slug,
				content: post.content,
				thumbnail: post.thumbnail || "",
				thumbnailAlt: post.thumbnailAlt || "",
				description: post.description || "",
				tags: post.tags ?? [],
				mainTag: post.mainTag,
				status: post.status as "draft" | "pending_review" | "published",
				authorName: post.author.name || messages.newPost.defaultAuthor,
			},
			originalPost: {
				title: post.title,
				content: post.content,
				description: post.description || "",
				thumbnailAlt: post.thumbnailAlt || post.title,
			},
		};
	}, [bundle, denied, messages.newPost.defaultAuthor]);

	if (!editorData) {
		return (
			<>
				<main id="main-content" className="min-h-screen bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="mx-auto flex w-full max-w-[960px] flex-col gap-8">
						<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
							<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
								{messages.newPost.editPageEyebrow}
							</p>
							<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
								{messages.newPost.editAccessDeniedTitle}
							</h1>
							<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
								{messages.newPost.editAccessDeniedDescription}
							</p>
						</section>
					</div>
				</main>
				<Footer />
			</>
		);
	}

	return (
		<>
			<main
				id="main-content"
				className="min-h-screen overflow-x-clip bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8"
			>
				<div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
							{messages.newPost.editPageEyebrow}
						</p>
						<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
							{messages.newPost.editPageTitle}
						</h1>
						<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
							{messages.newPost.editPageDescription}
						</p>
					</section>

					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-5 shadow-xl shadow-zinc-950/20 sm:px-6 sm:py-6">
						<Suspense fallback={<div className="min-h-[640px]" aria-hidden="true" />}>
							<Form
								mainTagsOptions={editorData.mainTags}
								mode="edit"
								existingSlug={slug}
								initialValues={editorData.initialValues}
							/>
						</Suspense>
					</section>

					<div className="[content-visibility:auto] [contain-intrinsic-size:auto_760px]">
						<Suspense fallback={<div className="min-h-[420px]" aria-hidden="true" />}>
							<PostTranslationForm
								postSlug={slug}
								originalLocale={editorData.originalLocale}
								originalPost={editorData.originalPost}
								translations={editorData.mappedTranslations}
							/>
						</Suspense>
					</div>
				</div>
			</main>
			<Footer />
		</>
	);
}
