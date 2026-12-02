"use client";

export default function GlobalError({
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<html lang="en">
			<body className="flex min-h-screen items-center justify-center bg-[#14171a] px-6 text-[#e4e4e7]">
				<div className="max-w-md rounded-3xl border border-zinc-700/60 bg-[#1c2026] p-8 text-center">
					<h1 className="text-2xl font-semibold text-[#f5deb3]">
						Something went wrong
					</h1>
					<p className="mt-3 text-sm text-zinc-400">
						An unexpected error occurred while rendering this page.
					</p>
					<button
						type="button"
						onClick={reset}
						className="mt-6 rounded-full border border-zinc-600 bg-zinc-800 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:border-zinc-400"
					>
						Try again
					</button>
				</div>
			</body>
		</html>
	);
}
