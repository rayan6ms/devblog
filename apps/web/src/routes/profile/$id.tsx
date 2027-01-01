import { createFileRoute } from "@tanstack/react-router";
import { DEFAULT_LOCALE } from "@/lib/i18n-shared";
import { buildPageHead } from "@/lib/seo";
import { getUserProfileServerFn } from "@/lib/server-api";
import ProfileClient from "@/profile/ProfileClient";
import { getProfilePreloadImages } from "@/profile/types";

export const Route = createFileRoute("/profile/$id")({
	preloadStaleTime: 30_000,
	loaderDeps: ({ search }) => ({
		lang: typeof search.lang === "string" ? search.lang : undefined,
	}),
	loader: async ({ context, params }) => {
		const locale = context.locale ?? DEFAULT_LOCALE;
		const { status, user } = await getUserProfileServerFn({
			data: { slug: params.id, lang: locale },
		});
		return {
			locale,
			profileId: params.id,
			initialStatus: status,
			user,
		};
	},
	head: ({ loaderData, params }) => {
		const locale = loaderData?.locale ?? DEFAULT_LOCALE;
		const user = loaderData?.user;
		const pageHead = buildPageHead({
			title: user ? user.name : "Profile",
			description: user?.description || "DevBlog member profile",
			path: `/profile/${params.id}`,
			locale,
			type: "profile",
			index: Boolean(user && params.id !== "me"),
		});
		for (const href of getProfilePreloadImages(user)) {
			pageHead.links.push({
				rel: "preload",
				as: "image",
				href,
				fetchPriority: "high",
			} as (typeof pageHead.links)[number]);
		}
		return pageHead;
	},
	component: ProfilePage,
});

function ProfilePage() {
	const { profileId, initialStatus, user } = Route.useLoaderData();
	return <ProfileClient profileId={profileId} initialStatus={initialStatus} initialUser={user} />;
}
