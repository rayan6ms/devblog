import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import { PENDING_IMAGE_PREFIX } from "@/lib/image-upload";
import {
	createMarkdownComponents,
	MARKDOWN_ARTICLE_CLASS,
	markdownRehypePlugins,
	markdownRemarkPlugins,
} from "@/lib/markdown";
import PostImageGallery from "@/post/[slug]/PostImageGallery";

function allowMissingUploadImageUrls(url: string) {
	if (url.startsWith(PENDING_IMAGE_PREFIX)) {
		return url;
	}

	return defaultUrlTransform(url);
}

export default function PostBody({
	markdown,
	openImageLabel,
}: {
	markdown: string;
	openImageLabel?: string;
}) {
	const components = createMarkdownComponents({
		interactiveImages: true,
		openImageLabel,
	});

	return (
		<PostImageGallery>
			<article
				className={MARKDOWN_ARTICLE_CLASS}
				data-reading-progress-root="true"
			>
				<ReactMarkdown
					remarkPlugins={markdownRemarkPlugins}
					rehypePlugins={markdownRehypePlugins}
					urlTransform={allowMissingUploadImageUrls}
					components={components}
				>
					{markdown}
				</ReactMarkdown>
			</article>
		</PostImageGallery>
	);
}
