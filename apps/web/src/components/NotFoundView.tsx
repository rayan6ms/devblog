import { lazy, memo, Suspense } from "react";
import { useI18n } from "@/components/LocaleProvider";
import LocalizedLink from "@/components/LocalizedLink";
import type { NoiseOverlayTint } from "@/components/noise-engine";

const NoiseBackground = lazy(() => import("@/components/NoiseBackground"));

// Matches `bg-darkBg/35` (#14171a at 35% alpha) baked directly into the noise LUT,
// avoiding a separate full-viewport alpha-blended overlay pass at 30fps.
const NOT_FOUND_OVERLAY_TINT: NoiseOverlayTint = {
	color: [20, 23, 26],
	alpha: 0.35,
};

const NotFound = memo(function NotFound() {
	const { messages } = useI18n();

	return (
		<main
			id="main-content"
			data-not-found-page
			className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-clip bg-darkBg px-6 py-12 text-center"
		>
			<div
				aria-hidden="true"
				className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-darkBg [contain:strict]"
			>
				<Suspense fallback={null}>
					<NoiseBackground overlayTint={NOT_FOUND_OVERLAY_TINT} />
				</Suspense>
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
					className="mt-6 inline-flex items-center justify-center rounded-full border border-purpleContrast/60 bg-purpleContrast px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-zinc-950/25 transition-colors duration-200 hover:bg-purpleContrast/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wheat sm:text-base"
				>
					{messages.notFound.backHome}
				</LocalizedLink>
			</div>
		</main>
	);
});

export default NotFound;
