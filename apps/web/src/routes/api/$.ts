import { createFileRoute } from "@tanstack/react-router";
import { getServerApiBaseUrl } from "@/api/client";

async function proxyToGoApi(request: Request): Promise<Response> {
	const incomingUrl = new URL(request.url);
	const apiBase = getServerApiBaseUrl();
	if (new URL(apiBase).origin === incomingUrl.origin) {
		return Response.json(
			{ error: "API upstream is not configured." },
			{ status: 502 },
		);
	}

	const targetUrl = `${apiBase}${incomingUrl.pathname}${incomingUrl.search}`;

	const headers = new Headers(request.headers);
	headers.delete("host");
	headers.delete("connection");

	const hasBody =
		request.method !== "GET" &&
		request.method !== "HEAD" &&
		request.body != null;

	let upstream: Response;
	try {
		upstream = await fetch(targetUrl, {
			method: request.method,
			headers,
			body: hasBody ? request.body : undefined,
			redirect: "manual",
			...(hasBody ? { duplex: "half" as const } : {}),
		} as RequestInit);
	} catch {
		return Response.json(
			{ error: "Upstream API unavailable." },
			{ status: 502 },
		);
	}

	const outHeaders = new Headers(upstream.headers);
	outHeaders.delete("transfer-encoding");
	outHeaders.delete("content-encoding");
	outHeaders.delete("content-length");

	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: outHeaders,
	});
}

export const Route = createFileRoute("/api/$")({
	server: {
		handlers: {
			GET: ({ request }) => proxyToGoApi(request),
			HEAD: ({ request }) => proxyToGoApi(request),
			POST: ({ request }) => proxyToGoApi(request),
			PATCH: ({ request }) => proxyToGoApi(request),
			PUT: ({ request }) => proxyToGoApi(request),
			DELETE: ({ request }) => proxyToGoApi(request),
			OPTIONS: ({ request }) => proxyToGoApi(request),
		},
	},
});
