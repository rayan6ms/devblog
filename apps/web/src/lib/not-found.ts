export type RouteMatchLike = {
	status?: string;
	_notFound?: boolean;
};

/**
 * Returns true when any active router match is in a not-found state
 * (either an unmatched global 404 via `_notFound` or a loader-thrown `notFound()`).
 */
export function isNotFoundMatches(
	matches: ReadonlyArray<RouteMatchLike> | null | undefined,
): boolean {
	if (!matches || matches.length === 0) {
		return false;
	}
	return matches.some((match) => match.status === "notFound" || Boolean(match._notFound));
}
