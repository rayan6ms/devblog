import { createFileRoute } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import LocalizedLink from "@/components/LocalizedLink";
import { AUTH_SESSION_QUERY_KEY, type AuthSessionState } from "@/lib/auth-client";
import { getMessages } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { canWriteRole } from "@/lib/post-shared";
import { buildPageHead } from "@/lib/seo";
import { getPostMainTagsServerFn } from "@/lib/server-api";
import Form from "@/new_post/Form";

export const Route = createFileRoute("/new_post")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const session = context.queryClient.getQueryData<AuthSessionState>(
			AUTH_SESSION_QUERY_KEY,
		);
		const canWrite = Boolean(
			session?.authenticated && canWriteRole(session.user?.role),
		);
		const mainTags = canWrite ? await getPostMainTagsServerFn() : [];
		return {
			locale,
			canWrite,
			isAuthed: Boolean(session?.authenticated),
			authorName: session?.user?.name || undefined,
			mainTags,
		};
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const messages = getMessages(locale);
		return buildPageHead({
			title: messages.newPost.createPageTitle,
			description: messages.newPost.createPageDescription,
			path: "/new_post",
			locale,
			index: false,
		});
	},
	component: NewPostPage,
});

function NewPostPage() {
	const { locale, canWrite, isAuthed, authorName, mainTags } =
		Route.useLoaderData();
	const messages = getMessages(locale);

	if (!canWrite) {
		return (
			<>
				<main className="min-h-screen bg-darkBg px-4 pb-12 pt-6 text-gray sm:px-6 lg:px-8">
					<div className="mx-auto flex w-full max-w-[960px] flex-col gap-8">
						<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
							<h1 className="text-4xl font-somerton text-wheat sm:text-5xl">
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
			<main className="min-h-screen overflow-x-clip bg-darkBg px-4 pb-12 pt-6 text-gray sm:px-6 lg:px-8">
				<div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
							{messages.newPost.createPageEyebrow}
						</p>
						<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
							{messages.newPost.createPageTitle}
						</h1>
						<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
							{messages.newPost.createPageDescription}
						</p>
					</section>

					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-4 py-5 shadow-xl shadow-zinc-950/20 sm:px-6 sm:py-6">
						<Form
							mainTagsOptions={mainTags}
							initialValues={{
								locale,
								authorName: authorName || messages.newPost.defaultAuthor,
							}}
						/>
					</section>
				</div>
			</main>
			<Footer />
		</>
	);
}
