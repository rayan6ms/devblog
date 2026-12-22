import { client } from "@/api/generated/client.gen";

const DEFAULT_SERVER_API_URL = "http://localhost:8080";

export function getServerApiBaseUrl() {
	return (
		process.env.API_INTERNAL_URL ||
		process.env.VITE_API_URL ||
		DEFAULT_SERVER_API_URL
	).replace(/\/$/, "");
}

export function configureBrowserApiClient() {
	if (typeof window !== "undefined") {
		client.setConfig({
			baseUrl: "",
			credentials: "include",
		});
	} else {
		client.setConfig({
			baseUrl: getServerApiBaseUrl(),
		});
	}
}

configureBrowserApiClient();

export { client };

export async function apiFetchJson<T>(
	path: string,
	init?: RequestInit & { cookieHeader?: string },
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
	const base = typeof window === "undefined" ? getServerApiBaseUrl() : "";
	const headers = new Headers(init?.headers);
	if (init?.cookieHeader) {
		headers.set("cookie", init.cookieHeader);
	}
	if (init?.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
		headers.set("content-type", "application/json");
	}

	const response = await fetch(`${base}${path}`, {
		...init,
		headers,
		credentials: typeof window === "undefined" ? undefined : "include",
	});

	const raw = (await response.json().catch(() => null)) as
		| (T & { detail?: string; error?: string; title?: string })
		| null;

	if (!response.ok) {
		const message =
			raw?.detail || raw?.error || raw?.title || `Request failed (${response.status})`;
		return { ok: false, status: response.status, data: null, error: message };
	}

	return { ok: true, status: response.status, data: raw as T };
}
