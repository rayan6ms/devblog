import { memo, useCallback } from "react";
import type { IconType } from "react-icons";
import {
	FaArrowRightFromBracket,
	FaBolt,
	FaBookmark,
	FaComment,
	FaCrown,
	FaEye,
	FaHandHoldingHeart,
	FaPenNib,
	FaPenToSquare,
	FaStar,
	FaUser,
} from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";
import { useClientAuth } from "@/lib/auth-client";
import { getLocalizedRoleLabel } from "@/lib/roles";
import type { ProfileUserView } from "@/profile/types";
import SocialLinks from "./SocialLinks";

const roleStyles: Record<string, { color: string; icon: IconType }> = {
	member: { color: "bg-emerald-500/90", icon: FaUser },
	volunteer: { color: "bg-blue-500/90", icon: FaHandHoldingHeart },
	writer: { color: "bg-cyan-500/90", icon: FaPenNib },
	vip: { color: "bg-pink-600/90", icon: FaStar },
	admin: { color: "bg-red-700", icon: FaCrown },
	owner: { color: "bg-indigo-600", icon: FaBolt },
};

const Header = memo(function Header({
	user,
	onEdit,
	onEditIntent,
}: {
	user: ProfileUserView;
	onEdit?: () => void;
	onEditIntent?: () => void;
}) {
	const { locale, messages } = useI18n();
	const { push } = useLocaleNavigation();
	const { logout } = useClientAuth();
	const role = (user.role || "member").toLowerCase();
	const { color, icon: RoleIcon } = roleStyles[role] || roleStyles.member;
	const roleLabel = getLocalizedRoleLabel(role, locale);

	const handleLogout = useCallback(() => {
		void logout().then(() => push("/"));
	}, [logout, push]);

	const stats = [
		{
			label: messages.profile.bookmarks,
			value: user.stats.bookmarks,
			icon: FaBookmark,
		},
		{
			label: messages.profile.viewedPosts,
			value: user.stats.views,
			icon: FaEye,
		},
		{
			label: messages.profile.comments,
			value: user.stats.comments,
			icon: FaComment,
		},
	];

	return (
		<section className="relative min-w-0 overflow-hidden rounded-[28px] border border-zinc-800/90 bg-lessDarkBg/90 shadow-xl shadow-zinc-950/20">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 bg-[radial-gradient(145%_145%_at_8%_10%,rgba(103,79,248,0.42)_0%,rgba(103,79,248,0.22)_30%,rgba(51,47,108,0.12)_60%,rgba(34,37,44,0)_100%),linear-gradient(135deg,rgba(34,37,44,0.16),rgba(20,23,26,0.58))]"
			/>
			<div className="relative px-5 py-6 sm:px-8 sm:py-8">
				<div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start">
					<div className="mx-auto h-28 w-28 shrink-0 overflow-hidden rounded-[26px] border-2 border-zinc-200/70 shadow-xl shadow-zinc-950/30 sm:h-32 sm:w-32 lg:mx-0">
						<img
							className="h-full w-full object-cover"
							src={user.profilePicture}
							alt={messages.profile.profileAlt(user.name)}
							width={128}
							height={128}
							loading="eager"
							fetchPriority="high"
							decoding="async"
						/>
					</div>

					<div className="flex min-w-0 flex-col gap-5">
						<div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
							<div className="min-w-0">
								<div className="flex flex-wrap items-center justify-center gap-3 lg:justify-start">
									<h1 className="break-words text-center font-somerton text-3xl uppercase text-wheat sm:text-4xl lg:text-left">
										{user.name}
									</h1>
									<span
										className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white ${color}`}
									>
										<RoleIcon aria-hidden="true" className="text-[11px]" />
										<span className={role === "vip" ? "uppercase" : "capitalize"}>{roleLabel}</span>
									</span>
								</div>

								<p className="mt-1.5 text-center text-sm text-zinc-400 lg:text-left">
									@{user.slug}
								</p>

								<p className="mx-auto mt-3.5 max-w-3xl break-words text-center text-sm leading-7 text-zinc-300 sm:text-base lg:mx-0 lg:text-left">
									{user.description || messages.common.noDescriptionYet}
								</p>
							</div>

							{user.isCurrentUser ? (
								<div className="flex shrink-0 flex-wrap items-center justify-center gap-2 lg:justify-end">
									<button
										type="button"
										onClick={onEdit}
										onPointerEnter={onEditIntent}
										onFocus={onEditIntent}
										className="inline-flex h-9 items-center gap-2 rounded-xl border border-purpleContrast/50 bg-purpleContrast/18 px-3.5 text-xs font-semibold text-wheat transition-colors hover:bg-purpleContrast/28"
									>
										<FaPenToSquare aria-hidden="true" className="h-3.5 w-3.5" />
										<span>{messages.profile.editProfile}</span>
									</button>
									<button
										type="button"
										onClick={handleLogout}
										className="inline-flex h-9 items-center gap-2 rounded-xl border border-zinc-700/70 bg-darkBg/65 px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500/80 hover:text-wheat"
									>
										<FaArrowRightFromBracket aria-hidden="true" className="h-3.5 w-3.5" />
										<span>{messages.profile.logout}</span>
									</button>
								</div>
							) : null}
						</div>

						<div className="flex flex-col gap-4 border-t border-zinc-700/45 pt-4 lg:flex-row lg:items-center lg:justify-between">
							<dl className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 lg:justify-start">
								{stats.map(({ label, value, icon: Icon }) => (
									<div
										key={label}
										className="inline-flex items-center gap-2 rounded-xl border border-zinc-700/60 bg-darkBg/55 px-3 py-2 text-xs"
									>
										<Icon aria-hidden="true" className="h-3.5 w-3.5 text-zinc-400" />
										<dt className="text-zinc-400">{label}</dt>
										<dd className="font-semibold tabular-nums text-wheat">{value}</dd>
									</div>
								))}
							</dl>

							<div className="min-w-0 lg:max-w-[420px]">
								<SocialLinks links={user.socialLinks} />
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
});

export default Header;
