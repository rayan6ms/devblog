"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useI18n } from "@/components/LocaleProvider";
import ModalDialog from "@/components/ModalDialog";
import { buildLetterAvatar } from "@/lib/avatar";
import {
	hostOkFor,
	SOCIAL_PROVIDERS,
	type SocialProvider,
} from "@/lib/social-links";
import {
	getPasswordUpdateErrors,
	type PasswordUpdateValues,
} from "@/lib/validation/auth";
import {
	getHandleError,
	getProfileUploadError,
	normalizeHandle,
	PROFILE_UPLOAD_ACCEPT,
	PROFILE_UPLOAD_MAX_BYTES,
} from "@/lib/validation/profile";
import type { ProfileAvatarMode, ProfileUser } from "@/profile/types";

type ProfileUpdatePayload = {
	name: string;
	handle: string;
	description: string;
	avatarMode: ProfileAvatarMode;
	profilePicture: string;
	socialLinks: ProfileUser["socialLinks"];
	password: PasswordUpdateValues;
};

type Props = {
	isOpen: boolean;
	onClose: () => void;
	initialUser: ProfileUser;
	onSave: (payload: ProfileUpdatePayload) => Promise<void> | void;
};

const MAX_NAME = 60;
const MAX_DESC = 300;

export default function ProfileEditModal({
	isOpen,
	onClose,
	initialUser,
	onSave,
}: Props) {
	const titleId = useId();
	const [isDirty, setIsDirty] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);

	useEffect(() => {
		if (!isOpen) {
			setConfirmDiscard(false);
			setIsDirty(false);
		}
	}, [isOpen]);

	const handleRequestClose = useCallback(() => {
		if (isDirty) {
			setConfirmDiscard(true);
			return;
		}
		setConfirmDiscard(false);
		onClose();
	}, [isDirty, onClose]);

	const handleForceClose = useCallback(() => {
		setConfirmDiscard(false);
		setIsDirty(false);
		onClose();
	}, [onClose]);

	return (
		<ModalDialog
			isOpen={isOpen}
			onClose={handleForceClose}
			onRequestClose={handleRequestClose}
			ariaLabelledBy={titleId}
			className="max-w-4xl"
		>
			<ProfileEditModalBody
				titleId={titleId}
				initialUser={initialUser}
				confirmDiscard={confirmDiscard}
				onCancelDiscard={() => setConfirmDiscard(false)}
				onDirtyChange={setIsDirty}
				onRequestClose={handleRequestClose}
				onForceClose={handleForceClose}
				onSave={onSave}
			/>
		</ModalDialog>
	);
}

function ProfileEditModalBody({
	titleId,
	initialUser,
	confirmDiscard,
	onCancelDiscard,
	onDirtyChange,
	onRequestClose,
	onForceClose,
	onSave,
}: {
	titleId: string;
	initialUser: ProfileUser;
	confirmDiscard: boolean;
	onCancelDiscard: () => void;
	onDirtyChange: (dirty: boolean) => void;
	onRequestClose: () => void;
	onForceClose: () => void;
	onSave: Props["onSave"];
}) {
	const { messages } = useI18n();
	const [name, setName] = useState(initialUser.name);
	const [handle, setHandle] = useState(initialUser.slug);
	const [description, setDescription] = useState(initialUser.description);
	const [links, setLinks] = useState(initialUser.socialLinks);
	const [avatarMode, setAvatarMode] = useState<ProfileAvatarMode>(
		initialUser.avatarMode,
	);
	const [uploadedAvatarData, setUploadedAvatarData] = useState(
		initialUser.avatarMode === "custom" &&
			initialUser.profilePicture.startsWith("data:image/")
			? initialUser.profilePicture
			: "",
	);
	const [uploadedAvatarName, setUploadedAvatarName] = useState(
		initialUser.avatarMode === "custom" &&
			initialUser.profilePicture.startsWith("data:image/")
			? messages.profileEdit.uploadedImageLabel
			: "",
	);
	const [saving, setSaving] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");

	const generatedAvatar = useMemo(
		() => buildLetterAvatar(name || initialUser.name || "User"),
		[name, initialUser.name],
	);
	const normalizedHandle = useMemo(() => normalizeHandle(handle), [handle]);
	const customAvatarValue = uploadedAvatarData;

	const avatarPreview =
		avatarMode === "provider"
			? initialUser.providerPicture || generatedAvatar
			: avatarMode === "generated"
				? generatedAvatar
				: customAvatarValue || initialUser.profilePicture || generatedAvatar;

	const dirty = useMemo(
		() =>
			name !== initialUser.name ||
			handle !== initialUser.slug ||
			description !== initialUser.description ||
			avatarMode !== initialUser.avatarMode ||
			customAvatarValue !==
				(initialUser.avatarMode === "custom" &&
				initialUser.profilePicture.startsWith("data:image/")
					? initialUser.profilePicture
					: "") ||
			SOCIAL_PROVIDERS.some(
				(provider) => links[provider] !== initialUser.socialLinks[provider],
			) ||
			currentPassword.length > 0 ||
			newPassword.length > 0 ||
			confirmPassword.length > 0,
		[
			avatarMode,
			confirmPassword,
			currentPassword,
			customAvatarValue,
			description,
			handle,
			initialUser,
			links,
			name,
			newPassword,
		],
	);

	useEffect(() => {
		onDirtyChange(dirty);
	}, [dirty, onDirtyChange]);

	function validate() {
		const nextErrors: Record<string, string> = {};

		if (!name.trim()) {
			nextErrors.name = messages.profileValidation.nameRequired;
		} else if (name.trim().length > MAX_NAME) {
			nextErrors.name = messages.profileValidation.maxChars(MAX_NAME);
		}

		const handleError = getHandleError(handle, messages.profileValidation);
		if (handleError) {
			nextErrors.handle = handleError;
		}

		if (description.trim().length > MAX_DESC) {
			nextErrors.description = messages.profileValidation.maxChars(MAX_DESC);
		}

		if (avatarMode === "custom" && uploadedAvatarData) {
			const uploadError = getProfileUploadError(
				uploadedAvatarData,
				messages.profileValidation,
			);
			if (uploadError) {
				nextErrors.profilePicture = uploadError;
			}
		} else if (avatarMode === "custom") {
			nextErrors.profilePicture = messages.profileValidation.uploadRequired;
		}

		for (const provider of SOCIAL_PROVIDERS) {
			const value = links[provider];
			if (value && !hostOkFor(provider, value)) {
				nextErrors[provider] = messages.profileValidation.invalidProviderUrl(
					getProviderLabel(provider),
				);
			}
		}

		Object.assign(
			nextErrors,
			getPasswordUpdateErrors(
				{
					currentPassword,
					newPassword,
					confirmPassword,
				},
				{
					requireCurrentPassword: initialUser.hasPassword,
				},
				messages.authValidation,
			),
		);

		setErrors(nextErrors);
		return Object.keys(nextErrors).length === 0;
	}

	function handleAvatarUpload(event: React.ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		if (!file) {
			return;
		}

		if (
			!PROFILE_UPLOAD_ACCEPT.includes(
				file.type as (typeof PROFILE_UPLOAD_ACCEPT)[number],
			)
		) {
			setErrors((current) => ({
				...current,
				profilePicture: messages.profileValidation.uploadAllowed,
			}));
			return;
		}

		if (file.size > PROFILE_UPLOAD_MAX_BYTES) {
			setErrors((current) => ({
				...current,
				profilePicture: messages.profileValidation.uploadMaxSize,
			}));
			return;
		}

		const reader = new FileReader();
		reader.onload = () => {
			const result = typeof reader.result === "string" ? reader.result : "";
			setAvatarMode("custom");
			setUploadedAvatarData(result);
			setUploadedAvatarName(file.name);
			setErrors((current) => {
				const nextErrors = { ...current };
				delete nextErrors.profilePicture;
				return nextErrors;
			});
		};
		reader.readAsDataURL(file);
		event.target.value = "";
	}

	async function handleSave() {
		if (!validate()) {
			return;
		}

		setSaving(true);

		try {
			setSubmitError(null);
			await onSave({
				name: name.trim(),
				handle: normalizedHandle,
				description: description.trim(),
				avatarMode,
				profilePicture: customAvatarValue.trim(),
				socialLinks: {
					linkedin: links.linkedin.trim(),
					github: links.github.trim(),
					youtube: links.youtube.trim(),
					twitter: links.twitter.trim(),
				},
				password: {
					currentPassword,
					newPassword,
					confirmPassword,
				},
			});
			onForceClose();
		} catch (error) {
			const fieldErrors =
				typeof error === "object" &&
				error !== null &&
				"fieldErrors" in error &&
				typeof error.fieldErrors === "object" &&
				error.fieldErrors !== null
					? (error.fieldErrors as Record<string, string>)
					: null;
			if (fieldErrors) {
				setErrors((current) => ({
					...current,
					...Object.fromEntries(
						Object.entries(fieldErrors).map(([field, message]) => [
							field,
							translateProfileFieldError(message, messages),
						]),
					),
				}));
			}
			setSubmitError(
				error instanceof Error
					? translateProfileFieldError(error.message, messages)
					: messages.profileValidation.unableToSave,
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[30px] border border-zinc-700/60 bg-lessDarkBg/98 shadow-[0_32px_120px_rgba(0,0,0,0.55)] sm:max-h-[calc(100dvh-2rem)]">
			<div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(103,79,248,0.34),transparent_42%),linear-gradient(180deg,rgba(103,79,248,0.14),rgba(20,23,26,0.02)_28%,rgba(20,23,26,0.78)_100%)]" />
			<div className="relative flex items-center justify-between gap-3 border-b border-zinc-700/50 px-4 py-4 sm:px-8 sm:py-5">
				<div className="min-w-0">
					<h2
						id={titleId}
						className="text-2xl font-somerton uppercase text-wheat sm:text-3xl"
					>
						{messages.profileEdit.title}
					</h2>
				</div>
				<button
					type="button"
					className="shrink-0 rounded-full border border-zinc-600/50 bg-greyBg/70 px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500/70 hover:text-wheat"
					onClick={onRequestClose}
					aria-label={messages.profileEdit.closeModal}
				>
					{messages.common.close}
				</button>
			</div>

					<div className="relative grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6 xl:grid-cols-[320px_minmax(0,1fr)]">
						<div className="min-w-0 rounded-[28px] border border-zinc-700/50 bg-greyBg/70 p-4 shadow-xl shadow-zinc-950/20 sm:p-5">
							<p className="text-xs uppercase tracking-[0.24em] text-zinc-500">
								{messages.profileEdit.preview}
							</p>
							<div className="mt-5 mx-auto h-36 w-36 overflow-hidden rounded-[28px] border border-zinc-200/70 shadow-xl shadow-zinc-950/30">
								<img
									src={avatarPreview}
									alt={messages.profileEdit.previewAlt}
									className="h-full w-full object-cover"
								/>
							</div>

							<p className="mt-4 text-center text-sm text-zinc-300">
								{normalizedHandle ? `@${normalizedHandle}` : "@handle"}
							</p>
							<p className="mt-1 text-center text-xs uppercase tracking-[0.18em] text-zinc-500">
								{initialUser.providerPicture
									? messages.profileEdit.providerAvailable
									: messages.profileEdit.providerMissing}
							</p>

							<div className="mt-6 grid gap-2">
								{initialUser.providerPicture ? (
									<AvatarOption
										label={messages.profileEdit.providerPhoto}
										active={avatarMode === "provider"}
										onClick={() => setAvatarMode("provider")}
									/>
								) : null}
								<AvatarOption
									label={messages.profileEdit.generatedAvatar}
									active={avatarMode === "generated"}
									onClick={() => setAvatarMode("generated")}
								/>
								<AvatarOption
									label={messages.profileEdit.uploadPhoto}
									active={avatarMode === "custom"}
									onClick={() => setAvatarMode("custom")}
								/>
							</div>

							{avatarMode === "custom" ? (
								<div className="mt-5 space-y-3">
									<label className="inline-flex cursor-pointer items-center justify-center rounded-full border border-zinc-600/60 bg-greyBg/75 px-4 py-2 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500/70 hover:text-wheat">
										{messages.profileEdit.uploadPhoto}
										<input
											type="file"
											accept={PROFILE_UPLOAD_ACCEPT.join(",")}
											className="hidden"
											onChange={handleAvatarUpload}
										/>
									</label>
									<p className="text-xs leading-5 text-zinc-400">
										{messages.profileEdit.uploadHint}
									</p>
									{uploadedAvatarName ? (
										<p className="rounded-2xl border border-zinc-700/50 bg-zinc-900/50 px-3 py-2 text-sm text-zinc-200">
											{messages.profileEdit.uploaded(uploadedAvatarName)}
										</p>
									) : null}
									{errors.profilePicture ? (
										<p role="alert" className="mt-1 text-xs text-red-400">
											{errors.profilePicture}
										</p>
									) : null}
								</div>
							) : null}
						</div>

						<div className="grid min-w-0 grid-cols-1 gap-5">
							{submitError ? (
								<p
									role="alert"
									className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300"
								>
									{submitError}
								</p>
							) : null}

							<div className="grid gap-5 lg:grid-cols-2">
								<div>
									<label
										htmlFor="profile-name"
										className="mb-2 block text-sm text-zinc-300"
									>
										{messages.profileEdit.displayName}
									</label>
									<input
										id="profile-name"
										value={name}
										onChange={(event) => setName(event.target.value)}
										maxLength={MAX_NAME}
										aria-invalid={errors.name ? "true" : "false"}
										className="w-full rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
									/>
									<div className="flex justify-between">
										{errors.name ? (
											<p role="alert" className="mt-1 text-xs text-red-400">
												{errors.name}
											</p>
										) : null}
										<span className="ml-auto mt-1 text-xs tabular-nums text-zinc-400">
											{name.length}/{MAX_NAME}
										</span>
									</div>
								</div>

								<div>
									<label
										htmlFor="profile-handle"
										className="mb-2 block text-sm text-zinc-300"
									>
										{messages.profile.handle}
									</label>
									<div className="rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 transition-colors focus-within:border-purpleContrast">
										<div className="flex items-center gap-2">
											<span className="text-zinc-500">@</span>
											<input
												id="profile-handle"
												value={handle}
												onChange={(event) => setHandle(event.target.value)}
												aria-invalid={errors.handle ? "true" : "false"}
												className="w-full bg-transparent text-zinc-100 outline-none"
												autoCapitalize="none"
												autoCorrect="off"
												spellCheck={false}
											/>
										</div>
									</div>
									<div className="flex justify-between gap-3">
										{errors.handle ? (
											<p role="alert" className="mt-1 text-xs text-red-400">
												{errors.handle}
											</p>
										) : (
											<p className="mt-1 text-xs text-zinc-500">
												{messages.profileEdit.profileUrl(
													normalizedHandle || "handle",
												)}
											</p>
										)}
									</div>
								</div>
							</div>

							<div>
								<label
									htmlFor="profile-description"
									className="mb-2 block text-sm text-zinc-300"
								>
									{messages.profileEdit.description}
								</label>
								<textarea
									id="profile-description"
									value={description}
									onChange={(event) => setDescription(event.target.value)}
									maxLength={MAX_DESC}
									rows={4}
									aria-invalid={errors.description ? "true" : "false"}
									className="w-full rounded-[24px] border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
								/>
								<div className="flex justify-between">
									{errors.description ? (
										<p role="alert" className="mt-1 text-xs text-red-400">
											{errors.description}
										</p>
									) : null}
									<span className="ml-auto mt-1 text-xs tabular-nums text-zinc-400">
										{description.length}/{MAX_DESC}
									</span>
								</div>
							</div>

							<div className="grid gap-4 sm:grid-cols-2">
								{SOCIAL_PROVIDERS.map((provider) => (
									<div key={provider}>
										<label
											htmlFor={`profile-social-${provider}`}
											className="mb-2 block text-sm capitalize text-zinc-300"
										>
											{getProviderLabel(provider)}
										</label>
										<input
											id={`profile-social-${provider}`}
											type="url"
											placeholder={`https://${hostForPlaceholder(provider)}/username`}
											aria-invalid={errors[provider] ? "true" : "false"}
											className="w-full rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
											value={links[provider]}
											onChange={(event) =>
												setLinks((current) => ({
													...current,
													[provider]: event.target.value,
												}))
											}
										/>
										{errors[provider] ? (
											<p role="alert" className="mt-1 text-xs text-red-400">
												{errors[provider]}
											</p>
										) : null}
									</div>
								))}
							</div>

							<div className="rounded-[28px] border border-zinc-700/50 bg-greyBg/70 px-5 py-5">
								<div className="flex items-start justify-between gap-4">
									<div>
										<h4 className="text-sm font-semibold text-zinc-100">
											{initialUser.hasPassword
												? messages.profileEdit.changePassword
												: messages.profileEdit.createPassword}
										</h4>
										<p className="mt-1 text-xs leading-5 text-zinc-400">
											{initialUser.hasPassword
												? messages.profileEdit.changePasswordDescription
												: messages.profileEdit.createPasswordDescription}
										</p>
									</div>
									<span className="rounded-full border border-zinc-600/50 bg-zinc-800/70 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-zinc-300">
										{initialUser.hasPassword
											? messages.profile.configured
											: messages.profileEdit.optional}
									</span>
								</div>

								<div className="mt-4 grid gap-4 sm:grid-cols-2">
									{initialUser.hasPassword ? (
										<div className="sm:col-span-2">
											<label
												htmlFor="profile-current-password"
												className="mb-1 block text-sm text-zinc-300"
											>
												{messages.profileEdit.currentPassword}
											</label>
											<input
												id="profile-current-password"
												type="password"
												value={currentPassword}
												onChange={(event) =>
													setCurrentPassword(event.target.value)
												}
												aria-invalid={errors.currentPassword ? "true" : "false"}
												className="w-full rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
											/>
											{errors.currentPassword ? (
												<p role="alert" className="mt-1 text-xs text-red-400">
													{errors.currentPassword}
												</p>
											) : null}
										</div>
									) : null}

									<div>
										<label
											htmlFor="profile-new-password"
											className="mb-1 block text-sm text-zinc-300"
										>
											{messages.profileEdit.newPassword}
										</label>
										<input
											id="profile-new-password"
											type="password"
											value={newPassword}
											onChange={(event) => setNewPassword(event.target.value)}
											aria-invalid={errors.newPassword ? "true" : "false"}
											className="w-full rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
										/>
										{errors.newPassword ? (
											<p role="alert" className="mt-1 text-xs text-red-400">
												{errors.newPassword}
											</p>
										) : null}
									</div>

									<div>
										<label
											htmlFor="profile-confirm-password"
											className="mb-1 block text-sm text-zinc-300"
										>
											{messages.profileEdit.confirmNewPassword}
										</label>
										<input
											id="profile-confirm-password"
											type="password"
											value={confirmPassword}
											onChange={(event) =>
												setConfirmPassword(event.target.value)
											}
											aria-invalid={errors.confirmPassword ? "true" : "false"}
											className="w-full rounded-2xl border border-zinc-600/60 bg-zinc-900/60 px-4 py-3 text-zinc-100 outline-none transition-colors focus:border-purpleContrast"
										/>
										{errors.confirmPassword ? (
											<p role="alert" className="mt-1 text-xs text-red-400">
												{errors.confirmPassword}
											</p>
										) : null}
									</div>
								</div>
							</div>
						</div>
					</div>

			<div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-zinc-700/50 px-4 pb-5 pt-4 sm:px-8 sm:pb-6 sm:pt-5">
				{confirmDiscard ? (
					<div
						role="alert"
						className="flex flex-1 flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-2.5"
					>
						<p className="text-sm font-medium text-amber-100">
							{messages.profileEdit.discardTitle}
						</p>
						<div className="flex items-center gap-2">
							<button
								type="button"
								onClick={onCancelDiscard}
								className="rounded-xl border border-zinc-600/60 bg-darkBg/70 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:text-wheat"
							>
								{messages.profileEdit.keepEditing}
							</button>
							<button
								type="button"
								onClick={onForceClose}
								className="rounded-xl border border-red-400/40 bg-red-500/20 px-3.5 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:bg-red-500/30"
							>
								{messages.profileEdit.discardChanges}
							</button>
						</div>
					</div>
				) : (
					<div className="ml-auto flex flex-wrap items-center justify-end gap-3">
						<button
							type="button"
							className="rounded-full border border-zinc-600/50 bg-greyBg/75 px-5 py-3 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-500/70 hover:text-wheat"
							onClick={onRequestClose}
							disabled={saving}
						>
							{messages.common.cancel}
						</button>
						<button
							type="button"
							className="rounded-full border border-purpleContrast/50 bg-purpleContrast/85 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-purpleContrast/20 transition-colors hover:bg-purpleContrast disabled:cursor-not-allowed disabled:opacity-50"
							onClick={handleSave}
							disabled={saving || !dirty}
						>
							{saving ? messages.profileEdit.saving : messages.profileEdit.save}
						</button>
					</div>
				)}
			</div>
		</div>
	);
}

function AvatarOption({
	label,
	active,
	onClick,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={`rounded-full border px-3 py-2 text-sm font-semibold transition-colors ${
				active
					? "border-purpleContrast/60 bg-purpleContrast/20 text-wheat"
					: "border-zinc-600/50 bg-zinc-800/70 text-zinc-200 hover:border-zinc-500/70"
			}`}
		>
			{label}
		</button>
	);
}

function hostForPlaceholder(provider: SocialProvider) {
	if (provider === "youtube") {
		return "youtube.com";
	}

	if (provider === "twitter") {
		return "x.com";
	}

	return `${provider}.com`;
}

function getProviderLabel(provider: SocialProvider) {
	if (provider === "github") {
		return "GitHub";
	}

	if (provider === "linkedin") {
		return "LinkedIn";
	}

	if (provider === "youtube") {
		return "YouTube";
	}

	if (provider === "twitter") {
		return "X";
	}

	return provider;
}

function translateProfileFieldError(
	message: string,
	messages: ReturnType<typeof useI18n>["messages"],
) {
	switch (message) {
		case "Handle is required.":
			return messages.profileValidation.handleRequired;
		case "Use letters and numbers only.":
			return messages.profileValidation.handleLettersNumbersOnly;
		case "Current password is incorrect.":
			return messages.profileValidation.currentPasswordIncorrect;
		case "That handle is already taken.":
			return messages.profileValidation.handleTaken;
		case "Unable to save profile.":
		case "Unable to change password.":
		case "Unable to set password.":
			return messages.profileValidation.unableToSave;
		case "Upload a JPG, PNG, or WEBP image.":
			return messages.profileValidation.uploadRequired;
		case "Only JPG, PNG, or WEBP images are allowed.":
			return messages.profileValidation.uploadAllowed;
		case "Max image size is 2MB.":
			return messages.profileValidation.uploadMaxSize;
		default: {
			const handleMin = message.match(
				/^Handle must be at least (\d+) characters\.$/,
			);
			if (handleMin) {
				return messages.profileValidation.handleMin(Number(handleMin[1]));
			}

			const handleMax = message.match(
				/^Handle must be (\d+) characters or fewer\.$/,
			);
			if (handleMax) {
				return messages.profileValidation.handleMax(Number(handleMax[1]));
			}

			const invalidProviderUrl = message.match(/^Invalid (.+) URL\.$/);
			if (invalidProviderUrl) {
				return messages.profileValidation.invalidProviderUrl(
					invalidProviderUrl[1],
				);
			}

			return message;
		}
	}
}
