import { createSiteOgImage } from "@/lib/og-image";
import { SITE_NAME } from "@/lib/seo";

export const alt = `${SITE_NAME} open graph image`;
export const size = {
	width: 1200,
	height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage() {
	return createSiteOgImage();
}
