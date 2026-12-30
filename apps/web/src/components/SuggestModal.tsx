"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FaCheck, FaXmark } from "react-icons/fa6";
import { useI18n } from "./LocaleProvider";
import ModalDialog from "./ModalDialog";

type SuggestModalProps = {
	isOpen: boolean;
	onClose: () => void;
	authorId?: string;
};

const MAX_TITLE = 80;
const MAX_DETAILS = 600;
const MIN_TITLE = 5;

type StoredSuggestion = {
	id: string;
	title: string;
	details: string;
	authorId: string;
	createdAt: string;
	status: "pending";
};

export default function SuggestModal({
	isOpen,
	onClose,
	authorId = "me",
}: SuggestModalProps) {
	const titleId = useId();

	return (
		<ModalDialog
			isOpen={isOpen}
			onClose={onClose}
			ariaLabelledBy={titleId}
			className="max-w-xl"
		>
			<SuggestModalBody
				titleId={titleId}
				authorId={authorId}
				onClose={onClose}
			/>
		</ModalDialog>
	);
}

function SuggestModalBody({
	titleId,
	onClose,
	authorId,
}: {
	titleId: string;
	onClose: () => void;
	authorId: string;
}) {
	const { messages } = useI18n();
	const [title, setTitle] = useState("");
	const [details, setDetails] = useState("");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [saving, setSaving] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const closeTimerRef = useRef<number | null>(null);

	useEffect(() => {
		return () => {
			if (closeTimerRef.current) {
				window.clearTimeout(closeTimerRef.current);
			}
		};
	}, []);

	const dirty = useMemo(
		() => title.trim().length > 0 || details.trim().length > 0,
		[title, details],
	);

	function validate() {
		const e: Record<string, string> = {};
		if (title.trim().length < MIN_TITLE)
			e.title = messages.suggestModal.titleTooShort(MIN_TITLE);
		if (title.trim().length > MAX_TITLE)
			e.title = messages.suggestModal.maxChars(MAX_TITLE);
		if (details.trim().length > MAX_DETAILS)
			e.details = messages.suggestModal.maxChars(MAX_DETAILS);
		setErrors(e);
		return Object.keys(e).length === 0;
	}

	function saveSuggestion() {
		const suggestion = {
			id: `${Date.now()}`,
			title: title.trim(),
			details: details.trim(),
			authorId,
			createdAt: new Date().toISOString(),
			status: "pending" as const,
		};
		try {
			const raw = localStorage.getItem("postSuggestions");
			const arr: StoredSuggestion[] = raw ? JSON.parse(raw) : [];
			arr.unshift(suggestion);
			localStorage.setItem("postSuggestions", JSON.stringify(arr));
		} catch {
			// Ignore storage quota / private mode failures
		}
	}

	function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		if (!validate()) return;
		setSaving(true);
		saveSuggestion();
		setSaving(false);
		setSubmitted(true);
		closeTimerRef.current = window.setTimeout(() => {
			onClose();
		}, 900);
	}

	return (
		<form
			onSubmit={handleSubmit}
			className="relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-[24px] border border-zinc-700/60 bg-lessDarkBg/98 shadow-2xl shadow-black/50"
		>
			<div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4">
				<h2
					id={titleId}
					className="text-xl font-somerton uppercase text-wheat"
				>
					{messages.suggestModal.title}
				</h2>
				<button
					type="button"
					onClick={onClose}
					aria-label={messages.suggestModal.close}
					className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-700/60 bg-darkBg/60 text-zinc-300 transition-colors hover:border-zinc-500/80 hover:bg-greyBg hover:text-wheat"
				>
					<FaXmark className="h-4 w-4" aria-hidden="true" />
				</button>
			</div>

			<div className="space-y-4 overflow-y-auto px-5 py-5">
				<div>
					<label
						htmlFor="suggest-post-title"
						className="mb-1.5 block text-sm font-medium text-zinc-300"
					>
						{messages.suggestModal.fieldTitle}
					</label>
					<input
						id="suggest-post-title"
						value={title}
						onChange={(e) => setTitle(e.target.value)}
						maxLength={MAX_TITLE}
						placeholder={messages.suggestModal.titlePlaceholder}
						aria-invalid={errors.title ? "true" : "false"}
						className="w-full rounded-xl border border-zinc-700/70 bg-darkBg/80 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast"
					/>
					<div className="mt-1 flex justify-between gap-2">
						{errors.title ? (
							<p role="alert" className="text-xs text-red-400">
								{errors.title}
							</p>
						) : null}
						<span className="ml-auto text-xs tabular-nums text-zinc-500">
							{title.length}/{MAX_TITLE}
						</span>
					</div>
				</div>

				<div>
					<label
						htmlFor="suggest-post-details"
						className="mb-1.5 block text-sm font-medium text-zinc-300"
					>
						{messages.suggestModal.fieldIdea}
					</label>
					<textarea
						id="suggest-post-details"
						value={details}
						onChange={(e) => setDetails(e.target.value)}
						maxLength={MAX_DETAILS}
						rows={5}
						placeholder={messages.suggestModal.ideaPlaceholder}
						aria-invalid={errors.details ? "true" : "false"}
						className="w-full rounded-xl border border-zinc-700/70 bg-darkBg/80 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-purpleContrast"
					/>
					<div className="mt-1 flex justify-between gap-2">
						{errors.details ? (
							<p role="alert" className="text-xs text-red-400">
								{errors.details}
							</p>
						) : null}
						<span className="ml-auto text-xs tabular-nums text-zinc-500">
							{details.length}/{MAX_DETAILS}
						</span>
					</div>
				</div>

				<p className="text-xs leading-5 text-zinc-400">
					{messages.suggestModal.reviewNote}
				</p>
			</div>

			<div className="flex items-center justify-end gap-3 border-t border-zinc-800 px-5 py-4">
				<button
					type="button"
					className="rounded-xl border border-zinc-700/70 bg-greyBg/70 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500/80 hover:text-wheat disabled:opacity-50"
					onClick={onClose}
					disabled={saving}
				>
					{messages.common.cancel}
				</button>
				<button
					type="submit"
					className="inline-flex items-center gap-2 rounded-xl bg-purpleContrast px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-purpleContrast/90 disabled:cursor-not-allowed disabled:opacity-50"
					disabled={saving || submitted || !dirty}
				>
					{submitted ? <FaCheck className="h-3.5 w-3.5" aria-hidden="true" /> : null}
					<span>
						{submitted
							? messages.suggestModal.submitted
							: saving
								? messages.suggestModal.submitting
								: messages.suggestModal.submit}
					</span>
				</button>
			</div>
		</form>
	);
}
