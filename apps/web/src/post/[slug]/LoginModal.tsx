"use client";

import { useId } from "react";
import { FaXmark } from "react-icons/fa6";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import ModalDialog from "@/components/ModalDialog";
import { useLocaleNavigation } from "@/hooks/useLocaleNavigation";

interface LoginModalProps {
	isOpen: boolean;
	onClose: () => void;
}

function LoginModal({ isOpen, onClose }: LoginModalProps) {
	const { messages } = useI18n();
	const { pathname } = useLocaleNavigation();
	const titleId = useId();

	const returnQuery =
		pathname && pathname !== "/login" && pathname !== "/register"
			? `?returnTo=${encodeURIComponent(pathname)}`
			: "";

	return (
		<ModalDialog
			isOpen={isOpen}
			onClose={onClose}
			ariaLabelledBy={titleId}
			className="max-w-md"
		>
			<div className="relative flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto rounded-[24px] border border-zinc-700/60 bg-lessDarkBg/98 p-6 shadow-2xl shadow-black/50 sm:p-7">
				<div className="flex items-start justify-between gap-4">
					<div>
						<p className="font-somerton text-3xl leading-none text-wheat">
							devblog
						</p>
						<h2
							id={titleId}
							className="mt-3 text-lg font-semibold text-zinc-100"
						>
							{messages.post.loginModalTitle}
						</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						// biome-ignore lint/a11y/noAutofocus: native modal dialog initial focus on dismiss control
						autoFocus
						aria-label={messages.common.close}
						className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-700/60 bg-darkBg/60 text-zinc-300 transition-colors hover:border-zinc-500/80 hover:bg-greyBg hover:text-wheat"
					>
						<FaXmark className="h-4 w-4" aria-hidden="true" />
					</button>
				</div>

				<p className="mt-2 text-sm leading-6 text-zinc-400">
					{messages.post.loginModalDescription}
				</p>

				<div className="mt-6 flex flex-col gap-3">
					<LocalizedLink
						href={`/login${returnQuery}`}
						onClick={onClose}
						className="inline-flex w-full items-center justify-center rounded-xl bg-purpleContrast px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90"
					>
						{messages.common.login}
					</LocalizedLink>
					<LocalizedLink
						href={`/register${returnQuery}`}
						onClick={onClose}
						className="inline-flex w-full items-center justify-center rounded-xl border border-zinc-700/70 bg-greyBg/80 px-4 py-2.5 text-sm font-semibold text-wheat transition-colors hover:border-zinc-500/80 hover:bg-greyBg"
					>
						{messages.register.title}
					</LocalizedLink>
				</div>
			</div>
		</ModalDialog>
	);
}

export default LoginModal;
