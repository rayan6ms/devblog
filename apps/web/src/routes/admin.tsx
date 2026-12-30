import { createFileRoute } from "@tanstack/react-router";
import AdminRoleManager from "@/admin/AdminRoleManager";
import { getAdminCopy } from "@/admin/copy";
import type { AdminManagedUser } from "@/admin/types";
import type { AdminPendingPost } from "@/api/generated/types.gen";
import Footer from "@/components/Footer";
import LocalizedLink from "@/components/LocalizedLink";
import { canManageUsers } from "@/lib/admin";
import {
	AUTH_SESSION_QUERY_KEY,
	type AuthSessionState,
} from "@/lib/auth-client";
import { DEFAULT_LOCALE, getIntlLocale } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getAdminUsersServerFn } from "@/lib/server-api";
import type { UserRole } from "@/profile/types";

export const Route = createFileRoute("/admin")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const session = context.queryClient.getQueryData<AuthSessionState>(
			AUTH_SESSION_QUERY_KEY,
		);
		const isAuthenticated = Boolean(session?.authenticated && session.user?.id);
		const isAllowed = Boolean(
			isAuthenticated && canManageUsers(session?.user?.role),
		);
		if (!isAllowed) {
			return {
				locale,
				isAuthenticated,
				isAllowed: false,
				currentUserId: "",
				currentUserRole: "member" as UserRole,
				users: [] as AdminManagedUser[],
				pendingReviewPosts: [] as AdminPendingPost[],
			};
		}
		const { users, pendingReviewPosts } = await getAdminUsersServerFn();
		return {
			locale,
			isAuthenticated: true,
			isAllowed: true,
			currentUserId: session!.user!.id,
			currentUserRole: (session!.user!.role || "member") as UserRole,
			users: users as AdminManagedUser[],
			pendingReviewPosts,
		};
	},
	head: ({ loaderData }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const copy = getAdminCopy(locale);
		return buildPageHead({
			title: copy.pageTitle,
			description: copy.pageDescription,
			path: "/admin",
			locale,
			index: false,
		});
	},
	component: AdminPage,
});

function AdminPage() {
	const {
		locale,
		isAuthenticated,
		isAllowed,
		currentUserId,
		currentUserRole,
		users,
		pendingReviewPosts,
	} = Route.useLoaderData();
	const copy = getAdminCopy(locale);
	const dateFormatter = new Intl.DateTimeFormat(getIntlLocale(locale), {
		dateStyle: "medium",
	});

	if (!isAllowed) {
		return (
			<>
				<main
				id="main-content"
				className="min-h-screen bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8"
			>
					<div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
						<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-10 shadow-xl shadow-zinc-950/20 sm:px-8">
							<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
								{copy.accessEyebrow}
							</p>
							<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
								{copy.accessTitle}
							</h1>
							<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
								{copy.accessDescription}
							</p>
							{!isAuthenticated ? (
								<LocalizedLink
									href="/login"
									className="mt-6 inline-flex rounded-full border border-zinc-700/60 bg-greyBg/75 px-5 py-3 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500/70 hover:text-wheat"
								>
									{copy.loginCta}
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
				className="min-h-screen bg-darkBg px-4 pb-12 pt-6 sm:px-6 lg:px-8"
			>
				<div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_auto] lg:items-end">
							<div>
								<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
									{copy.pageEyebrow}
								</p>
								<h1 className="mt-3 text-4xl font-somerton text-wheat sm:text-5xl">
									{copy.pageTitle}
								</h1>
								<p className="mt-4 max-w-3xl text-sm leading-7 text-zinc-400 sm:text-base">
									{copy.pageDescription}
								</p>
							</div>

							<div className="grid gap-3 sm:grid-cols-2">
								<div className="rounded-2xl border border-zinc-700/60 bg-greyBg/70 px-4 py-3">
									<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">
										{copy.statsUsers}
									</p>
									<p className="mt-1 text-lg font-semibold text-zinc-100">
										{users.length}
									</p>
								</div>
								<div className="rounded-2xl border border-zinc-700/60 bg-greyBg/70 px-4 py-3">
									<p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">
										{copy.statsRole}
									</p>
									<p className="mt-1 text-lg font-semibold capitalize text-zinc-100">
										{currentUserRole}
									</p>
								</div>
							</div>
						</div>

						<div className="mt-6 rounded-2xl border border-zinc-700/60 bg-greyBg/60 px-5 py-4">
							<p className="text-xs font-semibold uppercase tracking-[0.18em] text-wheat">
								{copy.ownerTitle}
							</p>
							<p className="mt-2 text-sm leading-6 text-zinc-400">
								{copy.ownerDescription}
							</p>
						</div>
					</section>

					<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
						<div>
							<h2 className="text-3xl font-somerton uppercase text-wheat">
								{copy.reviewTitle}
							</h2>
							<p className="mt-2 text-sm text-zinc-400">
								{copy.reviewDescription}
							</p>
						</div>

						{pendingReviewPosts.length > 0 ? (
							<div className="mt-6 grid gap-4 md:grid-cols-2">
								{pendingReviewPosts.map((post) => (
									<article
										key={post.id}
										className="flex flex-col justify-between gap-4 rounded-[24px] border border-zinc-700/50 bg-greyBg/75 p-5"
									>
										<div>
											<div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-[0.16em] text-zinc-500">
												<span>{post.mainTag}</span>
												<span>
													{dateFormatter.format(new Date(post.updatedAt))}
												</span>
											</div>
											<h3 className="mt-3 text-xl font-semibold text-wheat">
												{post.title}
											</h3>
											<p className="mt-2 text-xs text-zinc-400">
												{copy.reviewBy}{" "}
												<LocalizedLink
													href={`/profile/${post.authorSlug}`}
													className="text-zinc-200 underline underline-offset-4 hover:text-wheat"
												>
													{post.authorName}
												</LocalizedLink>
											</p>
											{post.description ? (
												<p className="mt-3 line-clamp-3 text-sm leading-6 text-zinc-400">
													{post.description}
												</p>
											) : null}
										</div>
										<div className="flex flex-wrap gap-2">
											<LocalizedLink
												href={`/post/${post.slug}/edit`}
												className="rounded-full border border-purpleContrast/50 bg-purpleContrast/20 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-wheat transition-colors hover:bg-purpleContrast/30"
											>
												{copy.reviewEdit}
											</LocalizedLink>
											<LocalizedLink
												href={`/post/${post.slug}/preview`}
												className="rounded-full border border-zinc-700/60 bg-darkBg/60 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat"
											>
												{copy.reviewView}
											</LocalizedLink>
										</div>
									</article>
								))}
							</div>
						) : (
							<div className="mt-6 rounded-2xl border border-dashed border-zinc-700/60 bg-greyBg/40 px-5 py-6 text-sm text-zinc-400">
								{copy.reviewEmpty}
							</div>
						)}
					</section>

					<AdminRoleManager
						copy={copy}
						currentUserId={currentUserId}
						currentUserRole={currentUserRole}
						initialUsers={users}
						locale={locale}
					/>
				</div>
			</main>
			<Footer />
		</>
	);
}
