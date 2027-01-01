import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { apiFetchJson } from "@/api/client";
import type { ProfileUser, SessionUser } from "@/api/generated/types.gen";

const WRITER_ROLES = new Set(["owner", "admin", "writer", "volunteer"]);

export type AuthSessionState = {
	authenticated: boolean;
	user: SessionUser | null;
	providers: string[];
	providersLoaded?: boolean;
};

export const AUTH_SESSION_QUERY_KEY = ["auth", "session"] as const;
export const CURRENT_PROFILE_QUERY_KEY = ["auth", "profile"] as const;

export function sanitizeReturnTo(raw?: string | null, fallback = "/profile/me"): string {
	const trimmed = raw?.trim() ?? "";
	if (
		!trimmed ||
		!trimmed.startsWith("/") ||
		trimmed.startsWith("//") ||
		trimmed.includes("\\") ||
		trimmed.includes("\r") ||
		trimmed.includes("\n")
	) {
		return fallback;
	}
	return trimmed;
}

export function authSessionQueryOptions() {
	return queryOptions({
		queryKey: AUTH_SESSION_QUERY_KEY,
		queryFn: async (): Promise<AuthSessionState> => {
			const res = await apiFetchJson<AuthSessionState>("/api/auth/session");
			if (!res.ok || !res.data) {
				return {
					authenticated: false,
					user: null,
					providers: [],
					providersLoaded: true,
				};
			}
			return {
				authenticated: Boolean(res.data.authenticated),
				user: res.data.user ?? null,
				providers: res.data.providers ?? [],
				providersLoaded: true,
			};
		},
		staleTime: 60_000,
	});
}

export function currentUserProfileQueryOptions(enabled: boolean) {
	return queryOptions({
		queryKey: CURRENT_PROFILE_QUERY_KEY,
		queryFn: async (): Promise<ProfileUser | null> => {
			const res = await apiFetchJson<ProfileUser>("/api/user");
			return res.ok ? res.data : null;
		},
		enabled,
		staleTime: 60_000,
	});
}

export type ClientAuthState = {
	activeUser: string | null;
	canWrite: boolean;
	isAuthed: boolean;
	isLoading: boolean;
	profile: ProfileUser | null;
	providers: string[];
	role: string;
	user: SessionUser | null;
	setSession: (next: AuthSessionState) => void;
	refreshAuth: () => Promise<void>;
	logout: () => Promise<void>;
};

export function getOAuthStartUrl(provider: "github" | "google", callbackUrl = "/") {
	return `/api/auth/oauth/${provider}?callbackUrl=${encodeURIComponent(callbackUrl)}`;
}

export function useClientAuth(options?: { includeProfile?: boolean }): ClientAuthState {
	const queryClient = useQueryClient();
	const router = useRouter();
	const includeProfile = options?.includeProfile ?? false;
	const sessionQuery = useQuery(authSessionQueryOptions());
	const isAuthed = Boolean(sessionQuery.data?.authenticated && sessionQuery.data.user?.id);
	const profileQuery = useQuery(currentUserProfileQueryOptions(includeProfile && isAuthed));

	const setSession = useCallback(
		(next: AuthSessionState) => {
			queryClient.setQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY, (prev) => ({
				authenticated: Boolean(next.authenticated),
				user: next.user ?? null,
				providers:
					next.providers && next.providers.length > 0 ? next.providers : (prev?.providers ?? []),
				providersLoaded:
					next.providersLoaded ??
					(Boolean(next.providers?.length) || prev?.providersLoaded) ??
					true,
			}));
			void queryClient.invalidateQueries({
				queryKey: CURRENT_PROFILE_QUERY_KEY,
			});
			void router.invalidate({ filter: (match) => match.routeId === "/" });
		},
		[queryClient, router],
	);

	const refreshAuth = useCallback(async () => {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY }),
			queryClient.invalidateQueries({ queryKey: CURRENT_PROFILE_QUERY_KEY }),
		]);
	}, [queryClient]);

	const logout = useCallback(async () => {
		const res = await apiFetchJson("/api/auth/logout", { method: "POST" });
		if (!res.ok) {
			return;
		}
		queryClient.setQueryData<AuthSessionState>(AUTH_SESSION_QUERY_KEY, (prev) => ({
			authenticated: false,
			user: null,
			providers: prev?.providers ?? [],
			providersLoaded: prev?.providersLoaded ?? false,
		}));
		queryClient.removeQueries({ queryKey: CURRENT_PROFILE_QUERY_KEY });
		void queryClient.invalidateQueries({ queryKey: ["search-suggestions"] });
		void router.invalidate({ filter: (match) => match.routeId === "/" });
	}, [queryClient, router]);

	const sessionUser = sessionQuery.data?.user ?? null;
	const profile = profileQuery.data ?? null;
	const role = (profile?.role || sessionUser?.role || "member").toLowerCase();
	const activeUser = profile?.slug || sessionUser?.slug || null;
	const isLoading =
		sessionQuery.isPending || (includeProfile && isAuthed && profileQuery.isPending);

	return useMemo(
		() => ({
			activeUser,
			canWrite: WRITER_ROLES.has(role),
			isAuthed,
			isLoading,
			profile,
			providers: sessionQuery.data?.providers ?? [],
			role,
			user: sessionUser,
			setSession,
			refreshAuth,
			logout,
		}),
		[
			activeUser,
			isAuthed,
			isLoading,
			logout,
			profile,
			refreshAuth,
			role,
			sessionQuery.data?.providers,
			sessionUser,
			setSession,
		],
	);
}
