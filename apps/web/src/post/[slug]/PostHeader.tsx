import type { ReactNode } from "react";
import { FaClock, FaEye } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale, getLocaleLabel, type Locale } from "@/lib/i18n-shared";
import {
	getReadingTimeMinutes,
	type PostPageData,
	slugifyPostValue,
} from "@/lib/post-shared";
import PostActions from "./PostActions";

function formatViews(value: number) {
	return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${value}`;
}

function getInitials(name: string) {
	return name
		.split(" ")
		.slice(0, 2)
		.map((part) => part.charAt(0).toUpperCase())
		.join("");
}

export default function PostHeader({
	post,
	locale,
	editAction,
}: {
	post: PostPageData;
	locale: Locale;
	editAction?: ReactNode;
}) {
	const { messages } = useI18n();
	const dateFormat: Intl.DateTimeFormatOptions = {
		day: "2-digit",
		month: "short",
		year: "numeric",
	};
	const formattedDate = new Date(post.postedAt).toLocaleDateString(
		getIntlLocale(locale),
		dateFormat,
	);
	const formattedEditedDate =
		post.edited && post.lastEditedAt
			? new Date(post.lastEditedAt).toLocaleDateString(
					getIntlLocale(locale),
					dateFormat,
				)
			: null;
	const showEditedDate =
		Boolean(formattedEditedDate) && formattedEditedDate !== formattedDate;
	const statusLabel =
		post.status === "pending_review"
			? messages.post.statusPendingReview
			: post.status === "draft"
				? messages.post.statusDraft
				: null;
	const readTime = getReadingTimeMinutes(post.content);

	return (
		<section className="min-w-0 overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90">
			<div className="border-b border-zinc-800/80 p-5 sm:p-7">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex flex-wrap items-center gap-1.5">
						<LocalizedLink
							href={`/tag?selected=${slugifyPostValue(post.mainTag)}`}
							className="rounded-lg border border-purpleContrast/40 bg-purpleContrast/15 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-wheat transition-colors hover:bg-purpleContrast/25"
						>
							{post.mainTag}
						</LocalizedLink>
						{post.tags.map((tag) => (
							<LocalizedLink
								key={tag}
								href={`/tag?selected=${slugifyPostValue(tag)}`}
								className="rounded-lg border border-zinc-800 bg-darkBg/65 px-2.5 py-1 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-600 hover:text-wheat"
							>
								{tag}
							</LocalizedLink>
						))}
						{statusLabel ? (
							<span className="rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-xs font-medium uppercase tracking-[0.12em] text-amber-200">
								{statusLabel}
							</span>
						) : null}
						{post.isTranslated ? (
							<span
								className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-200"
								title={messages.post.translationFromLanguage(
									getLocaleLabel(post.originalLocale),
								)}
							>
								{messages.post.translatedToCurrentLanguage}
							</span>
						) : null}
					</div>

					{editAction ? <div className="shrink-0">{editAction}</div> : null}
				</div>

				<h1 className="mt-4 max-w-4xl break-words text-3xl font-somerton uppercase leading-tight text-wheat sm:text-5xl">
					{post.title}
				</h1>
				<p className="mt-3 max-w-3xl break-words text-base leading-7 text-zinc-300">
					{post.description}
				</p>

				<div className="mt-5 flex flex-wrap items-center justify-between gap-4">
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-400">
						<LocalizedLink
							href={`/profile/${post.author.slug}`}
							className="inline-flex items-center gap-2.5 text-zinc-200 transition-colors hover:text-wheat"
						>
							{post.author.profilePicture ? (
								<img
									src={post.author.profilePicture}
									alt={post.author.name}
									loading="lazy"
									decoding="async"
									className="h-7 w-7 rounded-full border border-zinc-700 object-cover"
								/>
							) : (
								<span className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-700 bg-greyBg text-[11px] font-semibold text-wheat">
									{getInitials(post.author.name)}
								</span>
							)}
							<span className="font-semibold">{post.author.name}</span>
						</LocalizedLink>

						<span className="h-1 w-1 rounded-full bg-zinc-700" aria-hidden="true" />
						<time dateTime={post.postedAt}>{formattedDate}</time>

						{showEditedDate && post.lastEditedAt ? (
							<>
								<span
									className="h-1 w-1 rounded-full bg-zinc-700"
									aria-hidden="true"
								/>
								<span>
									{messages.common.edited}{" "}
									<time dateTime={post.lastEditedAt}>{formattedEditedDate}</time>
								</span>
							</>
						) : null}

						<span className="h-1 w-1 rounded-full bg-zinc-700" aria-hidden="true" />
						<span className="inline-flex items-center gap-1.5 tabular-nums">
							<FaClock className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
							{readTime} {messages.common.minutesShort}
						</span>

						<span className="inline-flex items-center gap-1.5 tabular-nums">
							<FaEye className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
							{formatViews(post.views)}
						</span>
					</div>

					<PostActions
						postId={post.id}
						slug={post.slug}
						title={post.title}
						initialBookmarks={post.bookmarks}
					/>
				</div>
			</div>

			{post.thumbnail ? (
				<div className="relative h-56 overflow-hidden bg-darkBg sm:h-72 lg:h-[22rem]">
					<img
						src={post.thumbnail}
						alt={post.thumbnailAlt}
						fetchPriority="high"
						decoding="async"
						className="h-full w-full object-cover"
					/>
					<div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(20,23,26,0.04),rgba(20,23,26,0.45)_80%,rgba(20,23,26,0.68))]" />
				</div>
			) : null}
		</section>
	);
}
