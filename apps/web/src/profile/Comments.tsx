import { FaComment } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale } from "@/lib/i18n-shared";
import type { ProfileComment } from "@/profile/types";

type CommentsProps = {
	comments: ProfileComment[];
};

function formatActivityDate(value: string, locale: string) {
	return new Date(value).toLocaleDateString(locale, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

function CommentItem({ comment }: { comment: ProfileComment }) {
	const { locale, messages } = useI18n();
	return (
		<LocalizedLink
			href={`/post/${comment.postSlug}`}
			className="group flex min-h-[220px] min-w-0 flex-col justify-between rounded-[24px] border border-zinc-700/50 bg-greyBg/65 p-4 shadow-lg shadow-zinc-950/10 transition-colors duration-200 hover:border-zinc-500/80 hover:bg-greyBg/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purpleContrast/60"
		>
			<div>
				<p className="line-clamp-6 break-words text-sm leading-7 text-zinc-200">
					{comment.content}
				</p>
			</div>
			<div className="mt-5 border-t border-zinc-700/50 pt-4">
				<div className="rounded-2xl border border-zinc-700/50 bg-zinc-900/50 p-3">
					<p className="line-clamp-2 break-words text-sm font-semibold text-zinc-100 transition-colors group-hover:text-wheat">
						{comment.postTitle}
					</p>
					<p className="mt-1 text-xs text-zinc-400">
						{comment.edited
							? messages.profile.editedOn(
									formatActivityDate(
										comment.editedAt || comment.postedAt,
										getIntlLocale(locale),
									),
								)
							: formatActivityDate(comment.postedAt, getIntlLocale(locale))}
					</p>
				</div>
			</div>
		</LocalizedLink>
	);
}

export default function Comments({ comments }: CommentsProps) {
	const { messages } = useI18n();
	return (
		<section className="min-w-0 w-full rounded-[28px] border border-zinc-800/90 bg-lessDarkBg/90 p-4 shadow-xl shadow-zinc-950/20 sm:p-6">
			<div className="mb-5 flex items-center gap-3 text-wheat">
				<div className="shrink-0 rounded-full border border-zinc-700/70 bg-greyBg/80 p-2.5">
					<FaComment aria-hidden="true" className="h-4 w-4" />
				</div>
				<div className="min-w-0">
					<h2 className="font-somerton text-2xl uppercase">
						{messages.profile.comments}
					</h2>
					<p className="text-sm text-zinc-400">
						{messages.profile.recentActivity}
					</p>
				</div>
			</div>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
				{comments.map((comment) => (
					<CommentItem key={comment.id} comment={comment} />
				))}
				{comments.length === 0 ? (
					<div className="rounded-2xl border border-dashed border-zinc-700/60 bg-greyBg/45 px-4 py-6 text-sm text-zinc-400 md:col-span-2 xl:col-span-3">
						{messages.profile.noCommentsYet}
					</div>
				) : null}
			</div>
		</section>
	);
}
