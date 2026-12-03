import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { enMessages } from "@/lib/messages/en";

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

function loadOgFonts() {
	if (!fontsPromise) {
		const appDir = join(process.cwd(), "app");
		fontsPromise = Promise.all([
			readFile(join(appDir, "SomertonDense-Regular.otf")),
			readFile(join(appDir, "fonts", "IBMPlexSans-Regular.woff")),
			readFile(join(appDir, "fonts", "IBMPlexSans-SemiBold.woff")),
		]);
	}

	return fontsPromise;
}

export async function createSiteOgImage() {
	const [somerton, plexRegular, plexSemiBold] = await loadOgFonts();

	return new ImageResponse(
		<div
			style={{
				display: "flex",
				width: "100%",
				height: "100%",
				backgroundColor: "#14171A",
				padding: "44px",
				fontFamily: '"IBM Plex Sans"',
			}}
		>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					width: "100%",
					height: "100%",
					borderRadius: "30px",
					border: "1px solid rgba(63, 63, 70, 0.55)",
					backgroundColor: "#1B1E23",
					overflow: "hidden",
				}}
			>
				<div
					style={{
						display: "flex",
						flex: 1,
						flexDirection: "column",
						justifyContent: "center",
						padding: "56px 76px",
						gap: "28px",
					}}
				>
					<div
						style={{
							display: "flex",
							fontFamily: '"Somerton Dense"',
							fontSize: 148,
							lineHeight: 0.92,
							color: "#EDE7DA",
						}}
					>
						devblog
					</div>
					<div
						style={{
							display: "flex",
							maxWidth: 920,
							fontSize: 31,
							fontWeight: 400,
							lineHeight: 1.4,
							color: "#A1A1AA",
						}}
					>
						{enMessages.header.description}
					</div>
				</div>

				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: "12px",
						padding: "26px 76px",
						backgroundColor: "#22252C",
						borderTop: "1px solid rgba(63, 63, 70, 0.5)",
					}}
				>
					{TAG_PILLS.map((pill) => (
						<div
							key={pill.label}
							style={{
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
							}}
						>
							{pill.label}
						</div>
					))}
				</div>
			</div>
		</div>,
		{
			...OG_IMAGE_SIZE,
			fonts: [
				{
					name: "Somerton Dense",
					data: somerton,
					style: "normal",
					weight: 400,
				},
				{
					name: "IBM Plex Sans",
					data: plexRegular,
					style: "normal",
					weight: 400,
				},
				{
					name: "IBM Plex Sans",
					data: plexSemiBold,
					style: "normal",
					weight: 600,
				},
			],
		},
	);
}
