import React from "react";
import Image from "@/components/AppImage";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale } from "@/lib/i18n-shared";
import { slugifyPostValue } from "@/lib/post-shared";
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

	return parts.map((part, index) => {
		const key = `${offset}-${part}`;
		offset += part.length;

		return index % 2 === 1 ? (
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

	const formattedDate = (date: string) =>
		new Date(date).toLocaleDateString(getIntlLocale(locale), {
			day: "2-digit",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		});

	const fullFormattedDate = (date: string) =>
		new Date(date).toLocaleDateString(getIntlLocale(locale), {
			weekday: "long",
			day: "2-digit",
			month: "long",
			year: "numeric",
			timeZone: "UTC",
		});

	return (
		<>
			{heading ? (
				<h1 className="mb-5 border-b border-zinc-800/80 pb-4 text-3xl font-somerton uppercase text-wheat sm:text-4xl">
					{heading}
				</h1>
			) : null}

			<div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{posts.map((post) => {
					const tagHref = `/tag?selected=${slugifyPostValue(post.mainTag)}`;

					return (
						<article
							key={post.id}
							className="group relative flex flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 transition-colors duration-200 hover:border-zinc-600/80 focus-within:ring-2 focus-within:ring-purpleContrast/60"
						>
							<div className="relative aspect-[16/10] w-full overflow-hidden bg-darkBg">
								<Image
									src={post.image}
									alt={post.imageAlt}
									fill
									className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
									sizes="(max-width: 1024px) 100vw, 25vw"
								/>
							</div>

							<div className="flex flex-1 flex-col p-4">
								<div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
									<LocalizedLink
										href={tagHref}
										className="relative z-10 font-semibold uppercase tracking-[0.14em] text-zinc-400 transition-colors hover:text-wheat"
									>
										{highlight(post.mainTag, highlightTerm)}
									</LocalizedLink>
									<time
										title={fullFormattedDate(post.date)}
										dateTime={post.date}
									>
										{formattedDate(post.date)}
									</time>
								</div>

								<h2 className="mt-2 line-clamp-2 text-base font-semibold leading-snug text-wheat transition-colors group-hover:text-zinc-100">
									<LocalizedLink
										href={getPostHref(post)}
										className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
									>
										{highlight(post.title, highlightTerm)}
									</LocalizedLink>
								</h2>

								<p className="mt-2 line-clamp-2 text-sm leading-relaxed text-zinc-400">
									{highlight(post.description, highlightTerm)}
								</p>

								<div className="mt-auto pt-3 text-xs text-zinc-500">
									<LocalizedLink
										href={getAuthorHref(post)}
										className="relative z-10 transition-colors hover:text-wheat"
									>
										{highlight(post.author, highlightTerm)}
									</LocalizedLink>
								</div>
							</div>
						</article>
					);
				})}
			</div>
		</>
	);
}
