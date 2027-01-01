import { memo } from "react";
import { FaArrowTrendUp } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { PostCommentItem } from "./types";

const Comment = memo(function Comment({ comment }: { comment: PostCommentItem }) {
	const { messages } = useI18n();
	const { author, score, text, formattedDate, fullFormattedDate, formattedAuthor, authorInitials } =
		comment;

	return (
		<article className="mt-7 min-w-0 rounded-[24px] border border-zinc-700/50 bg-greyBg/55 p-5">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<LocalizedLink href={`/profile/${author.slug}`} className="flex min-w-0 items-center gap-3">
					{author.profilePicture ? (
						<img
							className="h-11 w-11 shrink-0 rounded-full border border-zinc-700/60 object-cover"
							src={author.profilePicture}
							alt={author.name}
							title={author.name}
							width={44}
							height={44}
							loading="lazy"
							decoding="async"
						/>
					) : (
						<div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-zinc-700/60 bg-darkBg/75 text-sm font-semibold text-wheat">
							{authorInitials}
						</div>
					)}
					<div className="min-w-0">
						<p className="break-words text-lg font-semibold text-zinc-100 transition-colors hover:text-purpleContrast">
							{formattedAuthor}
						</p>
						<p className="flex gap-1 text-sm text-zinc-400">
							<span title={fullFormattedDate}>{messages.post.postedOn(formattedDate)}</span>
						</p>
					</div>
				</LocalizedLink>
				<div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-zinc-700/60 bg-darkBg/55 px-3 py-1.5 text-sm text-zinc-300">
					<FaArrowTrendUp className={score > 0 ? "text-purpleContrast" : ""} />
					<span>{score}</span>
				</div>
			</div>

			<p className="mt-4 break-words text-zinc-300">{text}</p>
		</article>
	);
});

export default Comment;
