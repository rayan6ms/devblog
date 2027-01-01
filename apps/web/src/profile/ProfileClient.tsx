import { lazy, memo, type ReactNode, Suspense, useCallback, useEffect, useState } from "react";
import { apiFetchJson } from "@/api/client";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { useClientAuth } from "@/lib/auth-client";
import {
	type ProfileUpdatePayload,
	type ProfileUser,
	type ProfileUserView,
	toProfileUserView,
} from "@/profile/types";
import Comments from "./Comments";
import Header from "./Header";
import Slider from "./Slider";

const loadProfileEditModal = () => import("./ProfileEditModal");
const ProfileEditModal = lazy(loadProfileEditModal);

let editModalPreloaded = false;
function preloadProfileEditModal() {
	if (editModalPreloaded) {
		return;
	}
	editModalPreloaded = true;
	void loadProfileEditModal();
}

const MetaCard = memo(function MetaCard({
	label,
	value,
	children,
}: {
	label: string;
	value?: string | null;
	children?: ReactNode;
}) {
	return (
		<div className="min-w-0 rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 px-4 py-4">
			<p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{label}</p>
			{value ? (
				<p className="mt-2 break-words text-sm font-semibold text-zinc-100">{value}</p>
			) : (
				children
			)}
		</div>
	);
});

function resolveStatusError(
	status: number | undefined,
	messages: ReturnType<typeof useI18n>["messages"],
): string | null {
	if (!status || (status >= 200 && status < 300)) {
		return null;
	}
	if (status === 401) {
		return messages.profile.loadLoginRequired;
	}
	if (status === 404) {
		return messages.profile.loadNotFound;
	}
	return messages.profile.loadError;
}

function collectExistingTagSlugs(user: ProfileUserView | null): Map<string, string> {
	const slugs = new Map<string, string>();
	if (!user) {
		return slugs;
	}
	for (const list of [user.bookmarks, user.viewedPosts, user.draftPosts]) {
		for (const item of list) {
			if (item.mainTag && item.mainTagSlug) {
				slugs.set(item.mainTag, item.mainTagSlug);
			}
		}
	}
	return slugs;
}

export default function Profile({
	profileId,
	initialStatus,
	initialUser = null,
}: {
	profileId: string;
	initialStatus?: number;
	initialUser?: ProfileUserView | null;
}) {
	const { locale, messages } = useI18n();
	const { refreshAuth } = useClientAuth();
	const hasResolvedInitial = Boolean(initialUser) || initialStatus !== undefined;
	const [user, setUser] = useState<ProfileUserView | null>(initialUser);
	const [isEditOpen, setIsEditOpen] = useState(false);
	const [hasOpenedEdit, setHasOpenedEdit] = useState(false);
	const [isLoading, setIsLoading] = useState(!hasResolvedInitial);
	const [error, setError] = useState<string | null>(() =>
		initialUser ? null : resolveStatusError(initialStatus, messages),
	);
	const [statusCode, setStatusCode] = useState<number | undefined>(initialStatus);
	const { replace } = useLocaleNavigation();
	const showDraftPosts = Boolean(user?.isCurrentUser);

	useEffect(() => {
		if (initialUser) {
			setUser(initialUser);
			setError(null);
			setStatusCode(200);
			setIsLoading(false);
			setIsEditOpen(false);
			setHasOpenedEdit(false);
			return;
		}

		if (initialStatus !== undefined) {
			setUser(null);
			setStatusCode(initialStatus);
			setError(resolveStatusError(initialStatus, messages));
			setIsLoading(false);
			setIsEditOpen(false);
			setHasOpenedEdit(false);
			return;
		}

		let cancelled = false;

		const fetchProfile = async () => {
			setIsLoading(true);
			setError(null);

			try {
				const langQuery = `?lang=${encodeURIComponent(locale)}`;
				const endpoint =
					profileId === "me"
						? `/api/user${langQuery}`
						: `/api/user/${encodeURIComponent(profileId)}${langQuery}`;
				const result = await apiFetchJson<ProfileUser>(endpoint, {
					cache: "no-store",
				});

				if (cancelled) return;

				setStatusCode(result.status);
				if (!result.ok || !result.data) {
					setError(resolveStatusError(result.status, messages));
					setUser(null);
					return;
				}

				setUser(toProfileUserView(result.data, locale));
			} catch {
				if (!cancelled) {
					setError(messages.profile.loadError);
					setUser(null);
				}
			} finally {
				if (!cancelled) {
					setIsLoading(false);
				}
			}
		};

		void fetchProfile();

		return () => {
			cancelled = true;
		};
	}, [initialStatus, initialUser, locale, messages, profileId]);

	const handleOpenEdit = useCallback(() => {
		preloadProfileEditModal();
		setHasOpenedEdit(true);
		setIsEditOpen(true);
	}, []);

	const handleCloseEdit = useCallback(() => {
		setIsEditOpen(false);
	}, []);

	const handleSaveProfile = useCallback(
		async (updated: ProfileUpdatePayload) => {
			const result = await apiFetchJson<ProfileUser>(
				`/api/user?lang=${encodeURIComponent(locale)}`,
				{
					method: "PATCH",
					body: JSON.stringify(updated),
				},
			);

			if (!result.ok || !result.data) {
				throw new Error(result.error || messages.profile.saveError);
			}

			const nextUser = toProfileUserView(result.data, locale, {
				existingTagSlugs: collectExistingTagSlugs(user),
			});
			setUser(nextUser);
			await refreshAuth();

			if (profileId !== "me" && profileId !== nextUser.slug) {
				replace(`/profile/${nextUser.slug}`);
			}
		},
		[locale, messages.profile.saveError, profileId, refreshAuth, replace, user],
	);

	const showLoginCta = profileId === "me" || statusCode === 401;
	const bookmarksHaveLcp = Boolean(user && user.bookmarks.length > 0);
	const viewedPostsHaveLcp = Boolean(
		user && user.bookmarks.length === 0 && user.viewedPosts.length > 0,
	);

	return (
		<>
			<main id="main-content" className="min-h-screen overflow-x-clip bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
					{isLoading ? (
						<div className="rounded-[28px] border border-zinc-800/90 bg-lessDarkBg/90 px-4 py-16 text-center shadow-xl shadow-zinc-950/20 sm:px-8">
							<h1 className="text-3xl font-somerton uppercase text-wheat">
								{messages.common.preparingPage}
							</h1>
						</div>
					) : error || !user ? (
						<div className="rounded-[28px] border border-zinc-800/90 bg-lessDarkBg/90 px-4 py-16 text-center shadow-xl shadow-zinc-950/20 sm:px-8">
							<h1 className="text-3xl font-somerton uppercase text-wheat">
								{error || messages.profile.loadError}
							</h1>
							{showLoginCta ? (
								<LocalizedLink
									href="/login?returnTo=%2Fprofile%2Fme"
									className="mt-6 inline-flex rounded-xl bg-purpleContrast px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90"
								>
									{messages.profile.goToLogin}
								</LocalizedLink>
							) : null}
						</div>
					) : (
						<div className="grid grid-cols-1 gap-6">
							<Header
								user={user}
								onEdit={user.isCurrentUser ? handleOpenEdit : undefined}
								onEditIntent={user.isCurrentUser ? preloadProfileEditModal : undefined}
							/>

							{user.isCurrentUser ? (
								<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
									<MetaCard label={messages.profile.handle} value={`@${user.slug}`} />
									<MetaCard
										label={messages.profile.email}
										value={user.email || messages.profile.notSet}
									/>
									<MetaCard
										label={messages.profile.passwordLogin}
										value={user.hasPassword ? messages.profile.configured : messages.profile.notSet}
									/>
									<MetaCard label={messages.profile.connectedAccounts}>
										<div className="mt-2 flex flex-wrap gap-2">
											{user.connectedAccounts.length > 0 ? (
												user.connectedAccounts.map((account) => (
													<span
														key={account.provider}
														className="rounded-full border border-zinc-700/70 bg-darkBg/70 px-3 py-1 text-xs uppercase tracking-[0.14em] text-zinc-200"
													>
														{account.provider}
													</span>
												))
											) : (
												<p className="mt-1 text-sm text-zinc-400">
													{messages.profile.credentialsOnly}
												</p>
											)}
										</div>
									</MetaCard>
								</div>
							) : null}

							<div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
								<Slider
									title={messages.profile.bookmarks}
									iconKey="bookmarks"
									items={user.bookmarks}
									aboveFold
									priorityFirstImage={bookmarksHaveLcp}
								/>
								<Slider
									title={messages.profile.viewedPosts}
									iconKey="viewedPosts"
									items={user.viewedPosts}
									aboveFold
									priorityFirstImage={viewedPostsHaveLcp}
								/>
							</div>

							{showDraftPosts ? (
								<Slider
									title={messages.post.statusDraft}
									iconKey="drafts"
									items={user.draftPosts}
								/>
							) : null}

							<Comments comments={user.comments} />
						</div>
					)}
				</section>
			</main>
			{user?.isCurrentUser && hasOpenedEdit ? (
				<Suspense fallback={null}>
					<ProfileEditModal
						isOpen={isEditOpen}
						onClose={handleCloseEdit}
						initialUser={user}
						onSave={handleSaveProfile}
					/>
				</Suspense>
			) : null}
			<Footer />
		</>
	);
}
