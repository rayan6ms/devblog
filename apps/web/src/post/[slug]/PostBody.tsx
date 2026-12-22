import { MARKDOWN_ARTICLE_CLASS } from "@/lib/markdown";
import PostImageGallery from "@/post/[slug]/PostImageGallery";

export default function PostBody({ html }: { html: string }) {
	return (
		<PostImageGallery>
			<article
				className={MARKDOWN_ARTICLE_CLASS}
				data-reading-progress-root="true"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: server-rendered markdown HTML with syntax highlighting
				dangerouslySetInnerHTML={{ __html: html }}
			/>
		</PostImageGallery>
	);
}
