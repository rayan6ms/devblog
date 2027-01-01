import { memo, useMemo } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import {
	createMarkdownComponents,
	MARKDOWN_ARTICLE_CLASS,
	markdownRehypePlugins,
	markdownRemarkPlugins,
} from "@/lib/markdown";

function allowPreviewImageUrls(url: string) {
	if (url.startsWith("pending-upload://") || url.startsWith("blob:")) {
		return url;
	}

	return defaultUrlTransform(url);
}

type MarkdownPreviewProps = {
	markdown: string;
	resolveImageSrc?: (src: string) => string;
};

const MarkdownPreview = memo(function MarkdownPreview({
	markdown,
	resolveImageSrc,
}: MarkdownPreviewProps) {
	const previewComponents = useMemo(
		() => createMarkdownComponents({ resolveImageSrc }),
		[resolveImageSrc],
	);

	return (
		<div className={MARKDOWN_ARTICLE_CLASS}>
			<ReactMarkdown
				remarkPlugins={markdownRemarkPlugins}
				rehypePlugins={markdownRehypePlugins}
				urlTransform={allowPreviewImageUrls}
				components={previewComponents}
			>
				{markdown}
			</ReactMarkdown>
		</div>
	);
});

export default MarkdownPreview;
