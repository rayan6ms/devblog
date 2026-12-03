import { createSiteOgImage } from "@/lib/og-image";
import { SITE_NAME } from "@/lib/seo";

export const alt = `${SITE_NAME} social image`;
export const size = {
	width: 1200,
	height: 630,
};
export const contentType = "image/png";

export default async function TwitterImage() {
	return createSiteOgImage();
}
