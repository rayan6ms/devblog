import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo } from "react";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { AUTH_SESSION_QUERY_KEY, type AuthSessionState } from "@/lib/auth-client";
import { getLoadedMessages } from "@/lib/i18n-loader";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { canWriteRole } from "@/lib/post-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostMainTagsServerFn } from "@/lib/server-api";

const Form = lazy(() => import("@/new_post/Form"));

export const Route = createFileRoute("/new_post")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const session = context.queryClient.getQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY);
		const role = (session?.user?.role || "member").toLowerCase();
		const canWrite = Boolean(session?.authenticated && canWriteRole(role));
		const mainTags = canWrite ? await getPostMainTagsServerFn() : [];
		return {
			locale,
			role,
			canWrite,
			isAuthed: Boolean(session?.authenticated),
			authorName: session?.user?.name || session?.user?.slug || undefined,
			mainTags,
		};
	},
	headers: () => ({
		"Cache-Control": "private, no-cache",
	}),
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getLoadedMessages(locale);
		return buildPageHead({
			title: messages?.newPost.createPageTitle ?? "Create a post",
			description: messages?.newPost.createPageDescription ?? "Write a post",
			path: "/new_post",
			locale,
			index: false,
		});
	},
	component: NewPostPage,
});

function NewPostPage() {
	const { locale, role, canWrite, isAuthed, authorName, mainTags } = Route.useLoaderData();
	const { messages } = useI18n();
	const resolvedAuthor = authorName || messages.newPost.defaultAuthor;
	const initialValues = useMemo(
		() => ({
			locale,
			authorName: resolvedAuthor,
		}),
		[locale, resolvedAuthor],
	);

	if (!canWrite) {
		return (
			<>
				<main id="main-content" className="min-h-screen bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
						<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
							<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
								{messages.newPost.createPageEyebrow}
							</p>
							<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
								{messages.newPost.accessRequiredTitle}
							</h1>
							<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
								{messages.newPost.accessRequiredDescription}
							</p>
							{!isAuthed ? (
								<LocalizedLink
									href="/login"
									className="mt-6 inline-flex rounded-full border border-purpleContrast/50 bg-purpleContrast/20 px-5 py-2.5 text-sm font-semibold text-wheat"
								>
									{messages.common.login}
								</LocalizedLink>
							) : null}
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
					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 shadow-xl shadow-zinc-950/20">
						<div className="grid grid-cols-1 gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[minmax(0,1.2fr)_auto] lg:items-end">
							<div>
								<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
									{messages.newPost.createPageEyebrow}
								</p>
								<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
									{messages.newPost.createPageTitle}
								</h1>
								<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
									{messages.newPost.createPageDescription}
								</p>
							</div>

							<div className="flex flex-wrap gap-3 lg:justify-end">
								<div className="rounded-2xl border border-zinc-700/60 bg-greyBg/70 px-4 py-3">
									<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">
										{messages.newPost.role}
									</p>
									<p className="mt-1 text-lg font-semibold capitalize text-zinc-100">{role}</p>
								</div>
								<div className="rounded-2xl border border-zinc-700/60 bg-greyBg/70 px-4 py-3">
									<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">
										{messages.newPost.author}
									</p>
									<p className="mt-1 text-lg font-semibold text-zinc-100">{resolvedAuthor}</p>
								</div>
							</div>
						</div>
					</section>

					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-5 shadow-xl shadow-zinc-950/20 sm:px-6 sm:py-6">
						<Suspense fallback={<div className="min-h-[640px]" aria-hidden="true" />}>
							<Form mainTagsOptions={mainTags} initialValues={initialValues} />
						</Suspense>
					</section>
				</div>
			</main>
			<Footer />
		</>
	);
}
