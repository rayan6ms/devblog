"use client";

import React from "react";
import slugify from "slugify";
import Image from "@/components/AppImage";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { getIntlLocale } from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref, type IPost } from "@/lib/posts-client";

type Props = {
	posts: IPost[];
	heading?: string;
	highlightTerm?: string;
};

function escapeRegExp(s: string) {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlight(text: string, term?: string) {
	const q = term?.trim();
	if (!q) return text;

	const tokens = q.split(/\s+/).filter(Boolean).map(escapeRegExp);
	if (tokens.length === 0) return text;
	const re = new RegExp(`(${tokens.join("|")})`, "ig");

	const parts = text.split(re);
	let offset = 0;

	return parts.map((part) => {
		const key = `${offset}-${part}`;
		offset += part.length;

		return re.test(part) ? (
			<mark
				key={key}
				className="rounded-sm bg-purpleContrast/35 px-0.5 text-inherit"
			>
				{part}
			</mark>
		) : (
			<React.Fragment key={key}>{part}</React.Fragment>
		);
	});
}

export default function PostsGrid({ posts, heading, highlightTerm }: Props) {
	const { locale } = useI18n();
	const { push } = useLocaleNavigation();

	const formattedDate = (date: string) =>
		new Date(date).toLocaleDateString(getIntlLocale(locale), {
			day: "2-digit",
			month: "short",
			year: "numeric",
		});

	const fullFormattedDate = (date: string) =>
		new Date(date).toLocaleDateString(getIntlLocale(locale), {
			weekday: "long",
			day: "2-digit",
			month: "long",
			year: "numeric",
		});

	const pushTo = (
		type: "author" | "tag",
		value: string,
		e: React.MouseEvent,
		post?: IPost,
	) => {
		e.preventDefault();
		const url =
			type === "author"
				? getAuthorHref(post || { author: value, authorSlug: "" })
				: `/tag?selected=${slugify(value, { lower: true, strict: true })}`;
		push(url);
	};

	return (
		<>
			{heading ? (
				<h1 className="mb-5 border-b border-zinc-800/80 pb-4 text-3xl font-somerton uppercase text-wheat sm:text-4xl">
					{heading}
				</h1>
			) : null}

			<div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{posts.map((post) => (
					<LocalizedLink
						key={post.id}
						className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 transition-colors hover:border-zinc-600/80"
						href={getPostHref(post)}
					>
						<div className="relative aspect-[16/10] w-full overflow-hidden bg-darkBg">
							<Image
								src={post.image}
								alt={post.imageAlt}
								fill
								className="object-cover transition-transform duration-500 group-hover:scale-105"
								sizes="(max-width: 1024px) 100vw, 25vw"
							/>
						</div>

						<div className="flex flex-1 flex-col p-4">
							<div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
								<button
									type="button"
									onClick={(e) => pushTo("tag", post.mainTag, e)}
									className="font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
								>
									{highlight(post.mainTag, highlightTerm)}
								</button>
								<time
									title={fullFormattedDate(post.date)}
									dateTime={post.date}
								>
									{formattedDate(post.date)}
								</time>
							</div>

							<h2 className="mt-2 line-clamp-2 text-base font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
								{highlight(post.title, highlightTerm)}
							</h2>

							<p className="mt-2 line-clamp-2 text-sm leading-relaxed text-zinc-400">
								{highlight(post.description, highlightTerm)}
							</p>

							<div className="mt-auto pt-3 text-xs text-zinc-500">
								<button
									type="button"
									onClick={(e) => pushTo("author", post.author, e, post)}
									className="transition-colors hover:text-wheat"
								>
									{highlight(post.author, highlightTerm)}
								</button>
							</div>
						</div>
					</LocalizedLink>
				))}
			</div>
		</>
	);
}
