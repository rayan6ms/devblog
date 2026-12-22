import { createFileRoute } from "@tanstack/react-router";
import AdminRoleManager from "@/admin/AdminRoleManager";
import { getAdminCopy } from "@/admin/copy";
import type { AdminManagedUser } from "@/admin/types";
import type { AuthSessionState } from "@/lib/auth-client";
import Footer from "@/components/Footer";
import LocalizedLink from "@/components/LocalizedLink";
import { canManageUsers } from "@/lib/admin";
import { AUTH_SESSION_QUERY_KEY } from "@/lib/auth-client";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getAdminUsersServerFn } from "@/lib/server-api";
import type { UserRole } from "@/profile/types";

export const Route = createFileRoute("/admin")({
	loader: async ({ context }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const session = context.queryClient.getQueryData<AuthSessionState>(
			AUTH_SESSION_QUERY_KEY,
		);
		const isAllowed = Boolean(
			session?.authenticated &&
				session.user?.id &&
				canManageUsers(session.user.role),
		);
		if (!isAllowed) {
			return {
				locale,
				isAllowed: false,
				currentUserId: "",
				currentUserRole: "member" as UserRole,
				users: [] as AdminManagedUser[],
			};
		}
		const { users } = await getAdminUsersServerFn();
		return {
			locale,
			isAllowed: true,
			currentUserId: session!.user!.id,
			currentUserRole: (session!.user!.role || "member") as UserRole,
			users: users as AdminManagedUser[],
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
	const { locale, isAllowed, currentUserId, currentUserRole, users } =
		Route.useLoaderData();
	const copy = getAdminCopy(locale);

	return (
		<>
			<main className="min-h-screen bg-darkBg px-4 pb-12 pt-6 text-gray sm:px-6 lg:px-8">
				<div className="mx-auto w-full max-w-[1440px]">
					{isAllowed ? (
						<AdminRoleManager
							copy={copy}
							currentUserId={currentUserId}
							currentUserRole={currentUserRole}
							initialUsers={users}
							locale={locale}
						/>
					) : (
						<section className="mx-auto max-w-[960px] rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 px-6 py-8 shadow-xl shadow-zinc-950/20 sm:px-8">
							<h1 className="text-4xl font-somerton text-wheat sm:text-5xl">
								{copy.accessTitle}
							</h1>
							<p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
								{copy.accessDescription}
							</p>
							<LocalizedLink
								href="/"
								className="mt-6 inline-flex rounded-full border border-zinc-600/60 bg-greyBg/75 px-5 py-2.5 text-sm font-semibold text-zinc-100 hover:text-wheat"
							>
								← Back home
							</LocalizedLink>
						</section>
					)}
				</div>
			</main>
			<Footer />
		</>
	);
}
