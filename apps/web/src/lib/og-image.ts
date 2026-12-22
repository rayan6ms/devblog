import { readFile } from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { ReactNode } from "react";
import satori from "satori";
import { enMessages } from "@/lib/messages/en";
import { getSiteUrl } from "@/lib/seo";

export const OG_IMAGE_SIZE = {
	width: 1200,
	height: 630,
} as const;

const TAG_PILLS = [
	{ label: "Articles", active: true },
	{ label: "Experiments", active: false },
	{ label: "Playground", active: false },
] as const;

let fontsPromise: Promise<[Buffer, Buffer, Buffer]> | null = null;

async function readOgFont(filename: string, request?: Request): Promise<Buffer> {
	const diskCandidates = [
		path.join(process.cwd(), "public", "fonts", filename),
		path.join(process.cwd(), ".output", "public", "fonts", filename),
	];
	for (const filePath of diskCandidates) {
		try {
			return await readFile(filePath);
		} catch {
			// Try next candidate or remote static asset on serverless deployments.
		}
	}

	const origin = request ? new URL(request.url).origin : getSiteUrl();
	const headers = new Headers();
	const cookie = request?.headers.get("cookie");
	if (cookie) {
		headers.set("cookie", cookie);
	}
	const bypass = request?.headers.get("x-vercel-protection-bypass");
	if (bypass) {
		headers.set("x-vercel-protection-bypass", bypass);
	}

	const response = await fetch(`${origin}/fonts/${filename}`, { headers });
	if (!response.ok) {
		throw new Error(`Failed to fetch OG font ${filename} (${response.status})`);
	}
	return Buffer.from(await response.arrayBuffer());
}

function loadOgFonts(request?: Request) {
	if (!fontsPromise) {
		fontsPromise = Promise.all([
			readOgFont("SomertonDense-Regular.otf", request),
			readOgFont("IBMPlexSans-Regular.woff", request),
			readOgFont("IBMPlexSans-SemiBold.woff", request),
		]).catch((err) => {
			fontsPromise = null;
			throw err;
		});
	}
	return fontsPromise;
}

export async function createSiteOgImageResponse(
	request?: Request,
): Promise<Response> {
	const [somerton, plexRegular, plexSemiBold] = await loadOgFonts(request);

	const element = {
		type: "div",
		props: {
			style: {
				display: "flex",
				width: "100%",
				height: "100%",
				backgroundColor: "#14171A",
				padding: "44px",
				fontFamily: '"IBM Plex Sans"',
			},
			children: {
				type: "div",
				props: {
					style: {
						display: "flex",
						flexDirection: "column",
						width: "100%",
						height: "100%",
						borderRadius: "30px",
						border: "1px solid rgba(63, 63, 70, 0.55)",
						backgroundColor: "#1B1E23",
						overflow: "hidden",
					},
					children: [
						{
							type: "div",
							props: {
								style: {
									display: "flex",
									flex: 1,
									flexDirection: "column",
									justifyContent: "center",
									padding: "56px 76px",
									gap: "28px",
								},
								children: [
									{
										type: "div",
										props: {
											style: {
												display: "flex",
												fontFamily: '"Somerton Dense"',
												fontSize: 148,
												lineHeight: 0.92,
												color: "#EDE7DA",
											},
											children: "devblog",
										},
									},
									{
										type: "div",
										props: {
											style: {
												display: "flex",
												maxWidth: 920,
												fontSize: 31,
												fontWeight: 400,
												lineHeight: 1.4,
												color: "#A1A1AA",
											},
											children: enMessages.header.description,
										},
									},
								],
							},
						},
						{
							type: "div",
							props: {
								style: {
									display: "flex",
									alignItems: "center",
									gap: "12px",
									padding: "26px 76px",
									backgroundColor: "#22252C",
									borderTop: "1px solid rgba(63, 63, 70, 0.5)",
								},
								children: TAG_PILLS.map((pill) => ({
									type: "div",
									key: pill.label,
									props: {
										style: {
											display: "flex",
											alignItems: "center",
											borderRadius: "999px",
											border: pill.active
												? "1px solid rgba(103, 79, 248, 0.55)"
												: "1px solid rgba(82, 82, 91, 0.55)",
											backgroundColor: pill.active
												? "rgba(103, 79, 248, 0.16)"
												: "rgba(27, 30, 35, 0.55)",
											padding: "10px 22px",
											fontSize: 16,
											fontWeight: 600,
											letterSpacing: "0.16em",
											textTransform: "uppercase",
											color: pill.active ? "#EDE7DA" : "#D4D4D8",
										},
										children: pill.label,
									},
								})),
							},
						},
					],
				},
			},
		},
	} as unknown as ReactNode;

	const svg = await satori(element, {
		...OG_IMAGE_SIZE,
		fonts: [
			{ name: "Somerton Dense", data: somerton, style: "normal", weight: 400 },
			{ name: "IBM Plex Sans", data: plexRegular, style: "normal", weight: 400 },
			{
				name: "IBM Plex Sans",
				data: plexSemiBold,
				style: "normal",
				weight: 600,
			},
		],
	});

	const resvg = new Resvg(svg, {
		fitTo: { mode: "width", value: OG_IMAGE_SIZE.width },
	});
	const png = resvg.render().asPng();

	return new Response(new Uint8Array(png), {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "public, max-age=86400, s-maxage=86400",
		},
	});
}
