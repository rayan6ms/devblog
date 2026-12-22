"use client";

import type { IPost } from "@/lib/posts-client";
import { useI18n } from "./LocaleProvider";
import TrendingItem from "./TrendingItem";

interface FirstSectionProps {
	posts: IPost[];
}

export default function FirstSection({ posts }: FirstSectionProps) {
	const { messages } = useI18n();
	return (
		<section id="home-trending">
			{posts.length > 0 ? (
				<div className="grid w-full grid-cols-1 gap-5 py-2 md:grid-cols-2 xxl:grid-cols-4">
					{posts.slice(0, 4).map((post: IPost) => (
						<TrendingItem key={post.id} post={post} />
					))}
				</div>
			) : (
				<div className="rounded-[26px] border border-dashed border-zinc-700/60 bg-greyBg/60 px-6 py-10 text-center text-sm leading-7 text-zinc-400">
					{messages.home.noTrending}
				</div>
			)}
		</section>
	);
}
