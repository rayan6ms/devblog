import { useMutation } from "@tanstack/react-query";
import {
	columnFilteringFeature,
	createColumnHelper,
	createFilteredRowModel,
	createSortedRowModel,
	FlexRender,
	globalFilteringFeature,
	rowSortingFeature,
	sortFns,
	tableFeatures,
	useTable,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import {
	FaArrowDownShortWide,
	FaArrowUpShortWide,
	FaCheck,
	FaShieldHalved,
	FaTriangleExclamation,
} from "react-icons/fa6";
import type { AdminCopy } from "@/admin/copy";
import type { AdminManagedUser } from "@/admin/types";
import { apiFetchJson } from "@/api/client";
import type { Locale } from "@/lib/i18n-shared";
import type { UserRole } from "@/profile/types";

const USER_ROLE_OPTIONS: UserRole[] = [
	"member",
	"volunteer",
	"writer",
	"vip",
	"admin",
	"owner",
];

const roleRank: Record<UserRole, number> = {
	owner: 0,
	admin: 1,
	writer: 2,
	volunteer: 3,
	vip: 4,
	member: 5,
};

const defaultRoleLabels: Record<UserRole, string> = {
	member: "Member",
	volunteer: "Volunteer",
	writer: "Writer",
	vip: "VIP",
	admin: "Admin",
	owner: "Owner",
};

const roleLabelsByLocale: Partial<Record<Locale, Record<UserRole, string>>> = {
	"pt-BR": {
		member: "Membro",
		volunteer: "Voluntário",
		writer: "Autor",
		vip: "VIP",
		admin: "Admin",
		owner: "Owner",
	},
	es: {
		member: "Miembro",
		volunteer: "Voluntario",
		writer: "Autor",
		vip: "VIP",
		admin: "Admin",
		owner: "Owner",
	},
};

function getRoleLabel(role: UserRole, locale: Locale) {
	return roleLabelsByLocale[locale]?.[role] || defaultRoleLabels[role];
}

const adminTableFeatures = tableFeatures({
	rowSortingFeature,
	columnFilteringFeature,
	globalFilteringFeature,
	sortFns,
	sortedRowModel: createSortedRowModel(),
	filteredRowModel: createFilteredRowModel(),
});

const columnHelper = createColumnHelper<
	typeof adminTableFeatures,
	AdminManagedUser
>();

export default function AdminRoleManager({
	copy,
	currentUserId,
	currentUserRole,
	initialUsers,
	locale,
}: {
	copy: AdminCopy;
	currentUserId: string;
	currentUserRole: UserRole;
	initialUsers: AdminManagedUser[];
	locale: Locale;
}) {
	const [users, setUsers] = useState<AdminManagedUser[]>(() =>
		[...initialUsers].sort(
			(a, b) =>
				roleRank[a.role] - roleRank[b.role] || a.name.localeCompare(b.name),
		),
	);
	const [globalFilter, setGlobalFilter] = useState("");
	const [draftRoles, setDraftRoles] = useState<Record<string, UserRole>>(() =>
		Object.fromEntries(initialUsers.map((user) => [user.id, user.role])),
	);
	const [messagesByUserId, setMessagesByUserId] = useState<
		Record<string, { tone: "success" | "error"; text: string }>
	>({});

	const dateFormatter = useMemo(
		() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }),
		[locale],
	);

	const canAssignOwner = currentUserRole === "owner";

	const roleMutation = useMutation({
		mutationFn: async ({
			userId,
			role,
		}: {
			userId: string;
			role: UserRole;
		}) => {
			const result = await apiFetchJson<{ user: AdminManagedUser }>(
				`/api/admin/users/${encodeURIComponent(userId)}`,
				{
					method: "PATCH",
					body: JSON.stringify({ role }),
				},
			);
			if (!result.ok || !result.data?.user) {
				throw new Error(result.error || copy.saveError);
			}
			return result.data.user;
		},
		onSuccess: (updatedUser) => {
			setUsers((current) =>
				current
					.map((u) => (u.id === updatedUser.id ? updatedUser : u))
					.sort(
					(a, b) =>
						roleRank[a.role] - roleRank[b.role] || a.name.localeCompare(b.name),
				),
			);
			setDraftRoles((current) => ({
				...current,
				[updatedUser.id]: updatedUser.role,
			}));
			setMessagesByUserId((current) => ({
				...current,
				[updatedUser.id]: { tone: "success", text: copy.saveSuccess },
			}));
		},
		onError: (err, vars) => {
			setMessagesByUserId((current) => ({
				...current,
				[vars.userId]: {
					tone: "error",
					text: err instanceof Error ? err.message : copy.saveError,
				},
			}));
		},
	});

	const columns = useMemo(
		() =>
			columnHelper.columns([
				columnHelper.accessor("name", {
				header: copy.nameLabel,
				cell: (info) => {
					const user = info.row.original;
					const isCurrent = user.id === currentUserId;
					return (
						<div className="min-w-0">
							<div className="flex flex-wrap items-center gap-2">
								<span className="font-semibold text-wheat">{user.name}</span>
								{isCurrent ? (
									<span className="rounded-full border border-purpleContrast/40 bg-purpleContrast/15 px-2.5 py-0.5 text-[11px] uppercase tracking-[0.16em] text-wheat">
										{copy.selfProtected}
									</span>
								) : null}
								{user.isOwnerEmail ? (
									<span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[11px] uppercase tracking-[0.16em] text-amber-200">
										{copy.ownerEmailBadge}
									</span>
								) : null}
							</div>
							<p className="mt-1 truncate text-xs text-zinc-400">
								{user.email || user.username || user.slug || copy.noEmail}
							</p>
						</div>
					);
				},
			}),
			columnHelper.accessor("createdAt", {
				header: copy.joinedLabel,
				cell: (info) => (
					<span className="whitespace-nowrap text-xs text-zinc-400">
						{dateFormatter.format(new Date(info.getValue()))}
					</span>
				),
			}),
			columnHelper.accessor("role", {
				header: copy.roleLabel,
				sortFn: (rowA, rowB) =>
					roleRank[rowA.original.role] - roleRank[rowB.original.role],
				cell: (info) => {
					const user = info.row.original;
					const isCurrent = user.id === currentUserId;
					const isLocked =
						isCurrent ||
						user.isOwnerEmail ||
						(!canAssignOwner &&
							(user.role === "owner" || user.role === "admin"));
					const draftRole = draftRoles[user.id] ?? user.role;
					const isDirty = draftRole !== user.role;
					const isPending =
						roleMutation.isPending && roleMutation.variables?.userId === user.id;
					const feedback = messagesByUserId[user.id];

					return (
						<div className="flex flex-col gap-2">
							<div className="flex flex-wrap items-center gap-2">
								<select
									value={draftRole}
									disabled={isLocked || isPending}
									onChange={(e) =>
										setDraftRoles((prev) => ({
											...prev,
											[user.id]: e.target.value as UserRole,
										}))
									}
									className="rounded-xl border border-zinc-700/70 bg-darkBg/80 px-3 py-2 text-xs font-medium text-zinc-100 outline-none focus:border-purpleContrast disabled:opacity-50"
								>
									{USER_ROLE_OPTIONS.filter(
										(option) =>
											canAssignOwner ||
											(option !== "owner" && option !== "admin") ||
											option === user.role,
									).map((option) => (
										<option key={option} value={option}>
											{getRoleLabel(option, locale)}
										</option>
									))}
								</select>
								<button
									type="button"
									disabled={isLocked || !isDirty || isPending}
									onClick={() => {
										setMessagesByUserId((prev) => {
											const next = { ...prev };
											delete next[user.id];
											return next;
										});
										roleMutation.mutate({ userId: user.id, role: draftRole });
									}}
									className="rounded-xl border border-purpleContrast/50 bg-purpleContrast/20 px-3.5 py-2 text-xs font-semibold text-wheat transition-colors hover:bg-purpleContrast/30 disabled:cursor-not-allowed disabled:opacity-40"
								>
									{isPending ? copy.savingRole : copy.saveRole}
								</button>
							</div>
							{isCurrent ? (
								<p className="text-xs text-zinc-500">{copy.selfProtected}</p>
							) : user.isOwnerEmail ? (
								<p className="text-xs text-amber-200/80">
									{copy.ownerEmailProtected}
								</p>
							) : null}
							{feedback ? (
								<p
									className={`inline-flex items-center gap-1.5 text-xs ${
										feedback.tone === "success"
											? "text-emerald-300"
											: "text-red-300"
									}`}
								>
									{feedback.tone === "success" ? (
										<FaCheck className="text-[10px]" />
									) : (
										<FaTriangleExclamation className="text-[10px]" />
									)}
									{feedback.text}
								</p>
							) : null}
						</div>
					);
				},
			}),
		]),
		[
			canAssignOwner,
			copy,
			currentUserId,
			dateFormatter,
			draftRoles,
			locale,
			messagesByUserId,
			roleMutation,
		],
	);

	const table = useTable<typeof adminTableFeatures, AdminManagedUser>({
		features: adminTableFeatures,
		data: users,
		columns,
		state: {
			globalFilter,
		},
		onGlobalFilterChange: setGlobalFilter,
		globalFilterFn: (row, _columnId, filterValue) => {
			const q = String(filterValue || "")
				.trim()
				.toLowerCase();
			if (!q) return true;
			const u = row.original;
			return [u.name, u.email, u.username, u.slug, u.role]
				.filter(Boolean)
				.some((field) => String(field).toLowerCase().includes(q));
		},
	});

	const rows = table.getRowModel().rows;

	return (
		<section className="rounded-[30px] border border-zinc-700/50 bg-lessDarkBg/90 p-6 shadow-xl shadow-zinc-950/20 sm:p-8">
			<div className="flex flex-col gap-4 border-b border-zinc-700/50 pb-6 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<p className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-zinc-500">
						<FaShieldHalved className="text-purpleContrast" />
						{copy.pageEyebrow}
					</p>
					<h1 className="mt-2 text-3xl font-somerton uppercase text-wheat sm:text-4xl">
						{copy.pageTitle}
					</h1>
					<p className="mt-2 max-w-2xl text-sm text-zinc-400">
						{copy.pageDescription}
					</p>
				</div>
				<div className="w-full sm:w-80">
					<input
						type="search"
						value={globalFilter}
						onChange={(e) => setGlobalFilter(e.target.value)}
						placeholder={copy.searchPlaceholder}
						className="w-full rounded-2xl border border-zinc-700/70 bg-darkBg/80 px-4 py-2.5 text-sm text-zinc-100 outline-none focus:border-purpleContrast"
					/>
					<p className="mt-1.5 text-right text-xs text-zinc-500">
						{copy.statsUsers}: {rows.length}
					</p>
				</div>
			</div>

			{rows.length === 0 ? (
				<p className="py-10 text-center text-sm text-zinc-400">
					{copy.searchEmpty}
				</p>
			) : (
				<div className="mt-6 overflow-x-auto">
					<table className="w-full min-w-[640px] border-collapse text-left">
						<thead>
							{table.getHeaderGroups().map((headerGroup) => (
								<tr
									key={headerGroup.id}
									className="border-b border-zinc-700/60 text-xs uppercase tracking-[0.18em] text-zinc-500"
								>
									{headerGroup.headers.map((header) => (
										<th key={header.id} className="px-4 py-3 font-semibold">
											<button
												type="button"
												onClick={header.column.getToggleSortingHandler()}
												className="inline-flex items-center gap-1.5 hover:text-wheat"
											>
												<FlexRender header={header} />
												{header.column.getIsSorted() === "asc" ? (
													<FaArrowUpShortWide />
												) : header.column.getIsSorted() === "desc" ? (
													<FaArrowDownShortWide />
												) : null}
											</button>
										</th>
									))}
								</tr>
							))}
						</thead>
						<tbody className="divide-y divide-zinc-800/70">
							{rows.map((row) => (
								<tr
									key={row.id}
									className="transition-colors hover:bg-greyBg/35"
								>
									{row.getAllCells().map((cell) => (
										<td key={cell.id} className="px-4 py-4 align-top">
											<FlexRender cell={cell} />
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}
