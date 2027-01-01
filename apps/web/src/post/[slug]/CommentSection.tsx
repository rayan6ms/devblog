import { useMutation } from "@tanstack/react-query";
import { memo, useCallback, useState } from "react";
import { FaSpinner } from "react-icons/fa6";
import { apiFetchJson } from "@/api/client";
import { useI18n } from "@/components/LocaleProvider";
import { useClientAuth } from "@/lib/auth-client";
import type { PostComment } from "@/lib/comments";
import Comment from "./Comment";
import LoginModal from "./LoginModal";
import { type PostCommentItem, toPostCommentItem } from "./types";

const CommentSection = memo(function CommentSection({
	postId,
	initialComments,
}: {
	postId: string;
	initialComments: PostCommentItem[];
}) {
	const { locale, messages } = useI18n();
	const { isAuthed, profile } = useClientAuth({ includeProfile: true });
	const [isLoginOpen, setIsLoginOpen] = useState(false);
	const [hasOpenedLogin, setHasOpenedLogin] = useState(false);
	const [comments, setComments] = useState<PostCommentItem[]>(initialComments);
	const [draft, setDraft] = useState("");
	const [submitError, setSubmitError] = useState("");
	const currentUser = profile?.name || "Guest";
	const avatarLetter = currentUser.charAt(0).toUpperCase() || "G";
	const avatarSrc = profile?.profilePicture || "";

	const openLogin = useCallback(() => {
		setHasOpenedLogin(true);
		setIsLoginOpen(true);
	}, []);

	const closeLogin = useCallback(() => {
		setIsLoginOpen(false);
	}, []);

	const commentMutation = useMutation({
		mutationFn: async (text: string) => {
			const result = await apiFetchJson<PostComment>("/api/comments", {
				method: "POST",
				body: JSON.stringify({ postId, text }),
			});
			if (result.status === 401) {
				throw new Error("UNAUTHORIZED");
			}
			if (!result.ok || !result.data) {
				throw new Error(result.error || "FAILED");
			}
			return result.data;
		},
		onSuccess: (comment) => {
			setComments((current) => [toPostCommentItem(comment, locale), ...current]);
			setDraft("");
			setSubmitError("");
		},
		onError: (err) => {
			if (err instanceof Error && err.message === "UNAUTHORIZED") {
				openLogin();
				return;
			}
			setSubmitError(
				err instanceof Error && err.message !== "FAILED" ? err.message : messages.profile.loadError,
			);
		},
	});

	const handleComment = () => {
		if (!isAuthed) {
			openLogin();
			return;
		}
		const text = draft.trim();
		if (!text || commentMutation.isPending) {
			return;
		}
		setSubmitError("");
		commentMutation.mutate(text);
	};

	const isSubmitting = commentMutation.isPending;

	return (
		<section className="post-comments--deferred mt-10">
			<h2 className="text-2xl font-somerton uppercase text-wheat">
				{messages.post.commentSection}
			</h2>

			<div className="mb-12 mt-5 flex items-start gap-4">
				{avatarSrc ? (
					<img
						src={avatarSrc}
						alt={currentUser}
						width={48}
						height={48}
						loading="lazy"
						decoding="async"
						className="h-12 w-12 shrink-0 rounded-full border border-zinc-700/60 object-cover"
					/>
				) : (
					<div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-zinc-700/60 bg-greyBg/75 text-sm font-semibold text-wheat">
						{avatarLetter}
					</div>
				)}
				<div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-zinc-700/50 bg-greyBg/90 shadow-md shadow-zinc-900">
					<label htmlFor="post-comment-input" className="sr-only">
						{messages.post.commentPlaceholder}
					</label>
					<textarea
						id="post-comment-input"
						value={draft}
						className="border-b border-zinc-700/50 bg-greyBg/90 p-5 text-zinc-300 outline-none placeholder:text-zinc-500"
						name="comment"
						cols={5}
						rows={2}
						placeholder={messages.post.commentPlaceholder}
						onChange={(event) => setDraft(event.target.value)}
						onClick={() => {
							if (!isAuthed) openLogin();
						}}
					/>
					<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
						<p className="text-xs uppercase tracking-[0.16em] text-zinc-500">
							{isAuthed
								? messages.post.commentAs(currentUser)
								: messages.post.loginRequiredToComment}
						</p>
						<button
							type="button"
							onClick={handleComment}
							disabled={isSubmitting || !draft.trim()}
							className="inline-flex items-center gap-2 rounded-full bg-purpleContrast px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 disabled:cursor-not-allowed disabled:opacity-50"
						>
							{isSubmitting ? (
								<FaSpinner
									aria-hidden="true"
									className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
								/>
							) : null}
							<span>{isSubmitting ? messages.post.submitting : messages.post.comment}</span>
						</button>
					</div>
				</div>
			</div>

			{submitError ? (
				<p role="alert" className="mb-4 text-sm text-rose-300">
					{submitError}
				</p>
			) : null}

			{comments.map((comment) => (
				<Comment key={comment.id} comment={comment} />
			))}
			{comments.length === 0 ? (
				<div className="rounded-[24px] border border-dashed border-zinc-700/60 bg-greyBg/40 px-5 py-6 text-sm text-zinc-400">
					{messages.profile.noCommentsYet}
				</div>
			) : null}

			{hasOpenedLogin ? <LoginModal isOpen={isLoginOpen} onClose={closeLogin} /> : null}
		</section>
	);
});

export default CommentSection;
