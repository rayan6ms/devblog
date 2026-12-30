import { FaPenToSquare } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useClientAuth } from "@/lib/auth-client";
import { canEditPost } from "@/lib/post-shared";

export default function PostEditButton({
	slug,
	authorId,
}: {
	slug: string;
	authorId?: string;
}) {
	const { messages } = useI18n();
	const { isAuthed, user } = useClientAuth();

	if (authorId) {
		if (!isAuthed || !canEditPost({ authorId }, user)) {
			return null;
		}
	}

	return (
		<LocalizedLink
			href={`/post/${slug}/edit`}
			aria-label={messages.post.editPost}
			title={messages.post.editPost}
			className="inline-flex items-center gap-2 rounded-full border border-zinc-700/60 bg-darkBg/65 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-100 transition-colors hover:border-zinc-500/70 hover:text-wheat"
		>
			<FaPenToSquare aria-hidden="true" className="text-sm text-zinc-100" />
			<span>{messages.post.edit}</span>
		</LocalizedLink>
	);
}
