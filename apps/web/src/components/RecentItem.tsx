"use client";

import slugify from "slugify";
import Image from "@/components/AppImage";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import { getIntlLocale } from "@/lib/i18n-shared";
import { getAuthorHref, getPostHref, type IPost } from "@/lib/posts-client";
import CircleProgress from "./CircleProgress";
import Popover from "./Popover";

interface RecentItemProps {
	post: IPost;
	isBig?: boolean;
	fluid?: boolean;
	compact?: boolean;
	preload?: boolean;
	cardRadius?: "sm" | "lg";
}

export default function RecentItem({
	post,
	isBig,
	fluid = false,
	compact = false,
	preload = false,
	cardRadius,
}: RecentItemProps) {
	const { locale } = useI18n();
	const {
		image,
		imageAlt,
		mainTag,
		title,
		author,
		date,
		hasStartedReading,
		percentRead,
	} = post;

	const formattedDate = new Date(date).toLocaleDateString(
		getIntlLocale(locale),
		{
			day: "2-digit",
			month: "short",
			year: "numeric",
		},
	);
	let formattedAuthor =
		author.length > 20 ? `${author.slice(0, 20)}...` : author;
	formattedAuthor = formattedAuthor
		.toLowerCase()
		.replace(/(^|\s)\S/g, (l) => l.toUpperCase());

	const fullFormattedDate = (value: string) =>
		new Date(value).toLocaleDateString(getIntlLocale(locale), {
			weekday: "long",
			day: "2-digit",
			month: "long",
			year: "numeric",
		});

	const radius = cardRadius ?? (compact || isBig ? "lg" : "sm");
	const cardRadiusClass = radius === "lg" ? "rounded-[24px]" : "rounded-lg";
	const imageRadiusClass =
		radius === "lg" ? "rounded-t-[24px]" : "rounded-t-lg";
	const tagHref = `/tag?selected=${slugify(mainTag, { lower: true, strict: true })}`;
	const postHref = getPostHref(post);

	return (
		<article
			className={`group relative flex ${isBig && fluid ? "h-fit lg:h-full xxl:h-fit" : "h-fit"} flex-col border border-zinc-700/50 bg-greyBg/70 shadow-lg shadow-zinc-950/10 transition-colors duration-200 hover:border-zinc-600/80 hover:bg-[#1d2026] focus-within:ring-2 focus-within:ring-purpleContrast/60 ${cardRadiusClass} ${
				fluid
					? "w-full max-w-none"
					: "w-full max-w-[360px] sm:max-w-[460px] md:max-w-[360px] lg:max-w-[420px]"
			} ${
				isBig
					? fluid
						? "max-h-none"
						: "xxl:w-[600px] xxl:max-h-[720px] md:max-h-[600px] lg:max-h-[550px]"
					: fluid
						? "max-h-none"
						: "lg:max-h-[425px] xxl:w-[320px] xxl:max-h-[360px]"
			}`}
		>
			<div
				className={`relative w-full border-b border-zinc-700/50 ${imageRadiusClass} ${
					isBig
						? fluid
							? "h-[320px] lg:h-auto lg:min-h-[420px] lg:flex-1 xxl:flex-none xxl:h-[520px]"
							: "h-[280px] sm:h-[340px] lg:h-[380px] xxl:h-[550px]"
						: fluid
							? compact
								? "h-[190px] sm:h-[220px] lg:h-[205px]"
								: "h-[240px] sm:h-[280px] lg:h-[260px]"
							: "h-[220px] sm:h-[270px] xxl:h-[210px]"
				}`}
			>
				<div className={`absolute inset-0 overflow-hidden ${imageRadiusClass}`}>
					<Image
						src={image}
						alt={imageAlt}
						fill
						quality={90}
						preload={preload}
						loading={preload ? "eager" : undefined}
						className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
						sizes={
							isBig
								? "(max-width: 768px) 100vw, 960px"
								: "(max-width: 768px) 100vw, 520px"
						}
					/>
					{hasStartedReading && (
						<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
							<CircleProgress
								radius={isBig ? 55 : 45}
								stroke={isBig ? 7 : 5}
								progress={percentRead}
							/>
						</div>
					)}
				</div>
				{isBig && (
					<LocalizedLink
						href={tagHref}
						className="absolute -bottom-3 left-1/2 z-10 w-fit -translate-x-1/2 rounded-full border border-zinc-700/70 bg-lessDarkBg px-3 py-0.5 text-[13px] font-sans leading-5 tracking-[.06em] text-zinc-300 capitalize transition-colors duration-200 hover:border-purpleContrast/60 hover:bg-purpleContrast hover:text-white"
					>
						{mainTag}
					</LocalizedLink>
				)}
			</div>
			{!isBig && (
				<div className="flex items-center justify-between px-4 pt-3">
					<LocalizedLink
						href={tagHref}
						className="relative z-10 w-fit font-sans text-[13px] leading-5 tracking-[.06em] text-zinc-400 uppercase transition-colors duration-200 hover:text-wheat"
					>
						{mainTag}
					</LocalizedLink>
					<div className="relative z-20">
						<Popover post={post} iconSize="lg" />
					</div>
				</div>
			)}
			<div
				className={`flex px-4 ${isBig ? "mt-8 items-start" : "items-start"}`}
			>
				<h3
					className={`max-h-28 ${isBig ? "mx-auto w-full pl-10 pr-2 text-center text-2xl xxl:text-3xl" : "mt-2 w-fit text-xl"} line-clamp-3 font-semibold text-wheat`}
					title={title}
				>
					<LocalizedLink
						href={postHref}
						className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
					>
						{title}
					</LocalizedLink>
				</h3>
				{isBig && (
					<div className="relative z-20 shrink-0">
						<Popover post={post} iconSize="xl" />
					</div>
				)}
			</div>
			<div
				className={`flex gap-4 px-4 pb-4 pt-2 font-europa text-sm text-zinc-400 ${isBig ? "mx-auto mb-4" : ""}`}
			>
				<LocalizedLink
					href={getAuthorHref(post)}
					className="relative z-10 text-sm text-wheat transition-colors duration-200 hover:text-purpleContrast"
				>
					{formattedAuthor}
				</LocalizedLink>
				<time title={fullFormattedDate(date)} dateTime={date}>
					{formattedDate}
				</time>
			</div>
		</article>
	);
}
