import { memo } from "react";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import type { TagOption } from "@/tag/types";

export type { TagOption };

interface SidebarProps {
	tagQuery: string;
	selectedCount: number;
	selectedTagSet: ReadonlySet<string>;
	featuredTags: TagOption[];
	mainTags: TagOption[];
	otherTags: TagOption[];
	maxSelectedTags: number;
	onSelectTag: (tagSlug: string) => void;
	onReset: () => void;
	onTagQueryChange: (value: string) => void;
}

interface TagGroupProps {
	title: string;
	description: string;
	emptyLabel: string;
	tags: TagOption[];
	selectedTagSet: ReadonlySet<string>;
	onSelectTag: (tagSlug: string) => void;
}

const TagGroup = memo(function TagGroup({
	title,
	description,
	emptyLabel,
	tags,
	selectedTagSet,
	onSelectTag,
}: TagGroupProps) {
	return (
		<section>
			<div className="mb-2">
				<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">{title}</h3>
				<p className="mt-0.5 text-xs text-zinc-500">{description}</p>
			</div>
			{tags.length > 0 ? (
				<div className="max-h-56 space-y-1 overflow-y-auto pr-1 [contain:layout_style]">
					{tags.map((tag) => {
						const isSelected = selectedTagSet.has(tag.slug);

						return (
							<button
								key={tag.slug}
								type="button"
								className={`capitalize flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors ${
									isSelected
										? "bg-purpleContrast/16 font-medium text-wheat ring-1 ring-inset ring-purpleContrast/40"
										: "text-zinc-300 hover:bg-greyBg/85 hover:text-wheat"
								}`}
								onClick={() => onSelectTag(tag.slug)}
							>
								<span className="truncate">{tag.name}</span>
								<span className="ml-2 text-xs tabular-nums text-zinc-500">{tag.count}</span>
							</button>
						);
					})}
				</div>
			) : (
				<p className="rounded-xl border border-dashed border-zinc-800 px-3 py-3 text-xs text-zinc-500">
					{emptyLabel}
				</p>
			)}
		</section>
	);
});

const Sidebar = memo(function Sidebar({
	tagQuery,
	selectedCount,
	selectedTagSet,
	featuredTags,
	mainTags,
	otherTags,
	maxSelectedTags,
	onSelectTag,
	onReset,
	onTagQueryChange,
}: SidebarProps) {
	const { messages } = useI18n();

	return (
		<aside className="self-start rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 p-4 xl:sticky xl:top-20">
			<div className="flex items-center justify-between gap-2">
				<h2 className="text-xl font-somerton uppercase text-wheat">{messages.tag.findTopic}</h2>
				<span className="text-xs tabular-nums text-zinc-500">
					{selectedCount}/{maxSelectedTags}
				</span>
			</div>
			<p className="mt-1 text-xs leading-5 text-zinc-400">
				{messages.tag.filterDescription(maxSelectedTags)}
			</p>

			<label className="mt-3 flex h-10 items-center gap-2.5 rounded-xl border border-zinc-800 bg-darkBg/80 px-3 text-zinc-500 focus-within:border-purpleContrast/55 focus-within:text-zinc-300">
				<FaMagnifyingGlass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
				<input
					type="text"
					value={tagQuery}
					onChange={(event) => onTagQueryChange(event.target.value)}
					placeholder={messages.tag.searchTags}
					className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
				/>
			</label>

			{selectedCount > 0 ? (
				<button
					type="button"
					className="mt-2.5 w-full rounded-xl border border-zinc-800 bg-greyBg/60 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-wheat"
					onClick={onReset}
				>
					{messages.tag.clearFilters}
				</button>
			) : null}

			<div className="mt-4 space-y-5">
				{featuredTags.length > 0 && !tagQuery ? (
					<section>
						<div className="mb-2">
							<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">
								{messages.tag.quickPicks}
							</h3>
							<p className="mt-0.5 text-xs text-zinc-500">{messages.tag.quickPicksDescription}</p>
						</div>
						<div className="flex flex-wrap gap-1.5">
							{featuredTags.map((tag) => {
								const isSelected = selectedTagSet.has(tag.slug);

								return (
									<button
										key={tag.slug}
										type="button"
										className={`capitalize rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
											isSelected
												? "border-purpleContrast/50 bg-purpleContrast/16 text-wheat"
												: "border-zinc-800 bg-darkBg/70 text-zinc-300 hover:border-zinc-600 hover:text-wheat"
										}`}
										onClick={() => onSelectTag(tag.slug)}
									>
										{tag.name}
									</button>
								);
							})}
						</div>
					</section>
				) : null}

				<TagGroup
					title={messages.tag.mainTopics}
					description={messages.tag.tagGroupMainDescription}
					emptyLabel={messages.tag.noTagsMatch}
					tags={mainTags}
					selectedTagSet={selectedTagSet}
					onSelectTag={onSelectTag}
				/>

				<TagGroup
					title={messages.tag.supportingTags}
					description={messages.tag.tagGroupOtherDescription}
					emptyLabel={messages.tag.noTagsMatch}
					tags={otherTags}
					selectedTagSet={selectedTagSet}
					onSelectTag={onSelectTag}
				/>
			</div>
		</aside>
	);
});

export default Sidebar;
