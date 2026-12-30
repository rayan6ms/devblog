import { client } from "@/api/generated/client.gen";

const DEFAULT_SERVER_API_URL = "http://localhost:8080";

export function getServerApiBaseUrl() {
	if (process.env.API_INTERNAL_URL) {
		return process.env.API_INTERNAL_URL.replace(/\/$/, "");
	}
	if (process.env.VITE_API_URL) {
		return process.env.VITE_API_URL.replace(/\/$/, "");
	}
	if (process.env.VERCEL_URL) {
		const raw = process.env.VERCEL_URL.trim();
		const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
		return withScheme.replace(/\/$/, "");
	}
	return DEFAULT_SERVER_API_URL;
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
	init?: RequestInit & { cookieHeader?: string; baseUrl?: string },
): Promise<{
	ok: boolean;
	status: number;
	data: T | null;
	error?: string;
	setCookieHeaders?: string[];
}> {
	const { cookieHeader, baseUrl, headers: initHeaders, ...fetchInit } = init ?? {};
	const base =
		typeof window === "undefined"
			? (baseUrl ?? getServerApiBaseUrl()).replace(/\/$/, "")
			: "";
	const headers = new Headers(initHeaders);
	if (cookieHeader) {
		headers.set("cookie", cookieHeader);
	}
	if (fetchInit.body && !(fetchInit.body instanceof FormData) && !headers.has("content-type")) {
		headers.set("content-type", "application/json");
	}

	const response = await fetch(`${base}${path}`, {
		...fetchInit,
		headers,
		credentials: typeof window === "undefined" ? undefined : "include",
	});

	let setCookieHeaders: string[] | undefined;
	if (typeof window === "undefined") {
		if (typeof response.headers.getSetCookie === "function") {
			const cookies = response.headers.getSetCookie();
			if (cookies.length > 0) {
				setCookieHeaders = cookies;
			}
		} else {
			const single = response.headers.get("set-cookie");
			if (single) {
				setCookieHeaders = [single];
			}
		}
	}

	const raw = (await response.json().catch(() => null)) as
		| (T & { detail?: string; error?: string; title?: string })
		| null;

	if (!response.ok) {
		const message =
			raw?.detail || raw?.error || raw?.title || `Request failed (${response.status})`;
		return {
			ok: false,
			status: response.status,
			data: null,
			error: message,
			setCookieHeaders,
		};
	}

	return {
		ok: true,
		status: response.status,
		data: raw as T,
		setCookieHeaders,
	};
}
