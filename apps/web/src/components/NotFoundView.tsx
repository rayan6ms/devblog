import { lazy, Suspense, useEffect, useState } from "react";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";

const PhaserBackground = lazy(() => import("@/components/PhaserBackground"));

export default function NotFound() {
	const { messages } = useI18n();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	return (
		<main
			id="main-content"
			data-not-found-page
			className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-clip bg-darkBg px-6 py-12 text-center"
		>
			<div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-darkBg">
				{mounted ? (
					<Suspense fallback={null}>
						<PhaserBackground />
					</Suspense>
				) : null}
				<div className="absolute inset-0 bg-darkBg/35" />
			</div>
			<div className="relative z-10 flex w-full max-w-xl flex-col items-center">
				<div className="relative flex flex-col items-center pb-8 sm:pb-10 md:pb-14">
					<h1 className="text-6xl font-bold leading-none text-purpleContrast [text-shadow:_0_2px_4px_var(--tw-shadow-color)] shadow-zinc-400/60 sm:text-7xl md:text-9xl">
						OOPS!
					</h1>
					<h2 className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap px-4 py-1 font-somerton text-4xl font-bold leading-none text-white [text-shadow:_0_2px_4px_var(--tw-shadow-color)] shadow-zinc-400/50 sm:text-5xl md:text-7xl">
						BlogDev?
					</h2>
				</div>
				<p className="mt-4 max-w-md text-center text-base leading-relaxed text-zinc-100 sm:text-lg md:text-xl">
					{messages.notFound.description}
				</p>
				<LocalizedLink
					href="/"
					className="mt-6 inline-flex items-center justify-center rounded-full border border-purpleContrast/60 bg-purpleContrast px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-zinc-950/25 transition-colors duration-200 hover:bg-purpleContrast/90 sm:text-base"
				>
					{messages.notFound.backHome}
				</LocalizedLink>
			</div>
		</main>
	);
}
