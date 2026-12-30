"use client";

import { useI18n } from "./LocaleProvider";

interface HamburgerMenuProps {
	isMenuOpen: boolean;
	setIsMenuOpen: (isMenuOpen: boolean) => void;
	hideAt?: "md" | "lg" | "xl";
	controlsId?: string;
}

export default function HamburgerMenu({
	isMenuOpen,
	setIsMenuOpen,
	hideAt = "lg",
	controlsId,
}: HamburgerMenuProps) {
	const { messages } = useI18n();
	const hideClass = {
		md: "md:hidden",
		lg: "lg:hidden",
		xl: "xl:hidden",
	}[hideAt];

	return (
		<button
			type="button"
			onClick={() => setIsMenuOpen(!isMenuOpen)}
			className={`flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-greyBg/70 text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg ${isMenuOpen ? "" : hideClass}`}
			aria-label={isMenuOpen ? messages.nav.closeMenu : messages.nav.openMenu}
			aria-expanded={isMenuOpen}
			aria-controls={controlsId}
		>
			<span
				aria-hidden="true"
				className="relative flex h-3.5 w-4 flex-col justify-between"
			>
				<span
					className={`block h-[2px] w-full origin-center rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none ${
						isMenuOpen ? "translate-y-[6px] rotate-45" : ""
					}`}
				/>
				<span
					className={`block h-[2px] w-full origin-center rounded-full bg-current transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
						isMenuOpen ? "scale-x-0 opacity-0" : "scale-x-100 opacity-100"
					}`}
				/>
				<span
					className={`block h-[2px] w-full origin-center rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none ${
						isMenuOpen ? "-translate-y-[6px] -rotate-45" : ""
					}`}
				/>
			</span>
		</button>
	);
}
