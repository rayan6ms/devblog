import { type CSSProperties, memo, useEffect, useMemo, useRef } from "react";
import { buildAboutTiles, DEFAULT_ABOUT_SEED } from "@/about/tiles";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";

const CARD_VARIANTS = [
	{
		offset: "lg:-translate-x-6",
		border: "border-indigo-200/[0.11]",
		toneClass: "about-card--indigo",
		style: { animationDelay: "0.08s" } satisfies CSSProperties,
	},
	{
		offset: "lg:translate-x-0",
		border: "border-sky-200/[0.11]",
		toneClass: "about-card--sky",
		style: { animationDelay: "0.16s" } satisfies CSSProperties,
	},
	{
		offset: "lg:translate-x-6",
		border: "border-rose-200/[0.11]",
		toneClass: "about-card--rose",
		style: { animationDelay: "0.24s" } satisfies CSSProperties,
	},
] as const;

const AboutBackdropTiles = memo(function AboutBackdropTiles({ seed }: { seed: number }) {
	const tiles = useMemo(() => buildAboutTiles(seed), [seed]);
	const containerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const container = containerRef.current;
		if (!container || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			return;
		}

		const syncVisibility = () => {
			if (document.hidden) {
				container.dataset.paused = "true";
			} else {
				delete container.dataset.paused;
			}
		};

		syncVisibility();
		document.addEventListener("visibilitychange", syncVisibility);

		const tileNodes = Array.from(container.querySelectorAll<HTMLElement>(".about-tile"));
		let observer: IntersectionObserver | null = null;
		if (typeof IntersectionObserver !== "undefined" && tileNodes.length > 0) {
			observer = new IntersectionObserver(
				(entries) => {
					for (const entry of entries) {
						const target = entry.target as HTMLElement;
						if (entry.isIntersecting) {
							delete target.dataset.offscreen;
						} else {
							target.dataset.offscreen = "true";
						}
					}
				},
				{ rootMargin: "120px 0px" },
			);
			for (const node of tileNodes) {
				observer.observe(node);
			}
		}

		return () => {
			document.removeEventListener("visibilitychange", syncVisibility);
			delete container.dataset.paused;
			observer?.disconnect();
			for (const node of tileNodes) {
				delete node.dataset.offscreen;
			}
		};
	}, [tiles]);

	return (
		<div
			ref={containerRef}
			aria-hidden="true"
			className="about-tiles-layer pointer-events-none absolute inset-0"
		>
			{tiles.map((tile) => (
				<div
					key={tile.id}
					className={`about-tile absolute ${tile.visibility} ${tile.surfaceClass}`}
					style={tile.style}
				>
					{tile.kind === "wireframe" ? (
						<span className={`absolute inset-2 rounded-md border ${tile.innerAccentClass}`} />
					) : null}
					{tile.kind === "framed" ? (
						<span
							className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ${tile.innerAccentClass}`}
						/>
					) : null}
				</div>
			))}
		</div>
	);
});

const AboutView = memo(function AboutView({ seed = DEFAULT_ABOUT_SEED }: { seed?: number }) {
	const { messages } = useI18n();
	const storyCards = messages.about.storyCards;

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
					<div className="about-canvas relative overflow-clip rounded-[34px] border border-zinc-700/60 shadow-[0_28px_90px_rgba(0,0,0,0.38)]">
						<AboutBackdropTiles seed={seed} />

						<div className="relative border-b border-zinc-700/50 px-6 py-10 sm:px-8">
							<div className="max-w-3xl">
								<h1 className="text-4xl font-somerton uppercase text-wheat sm:text-5xl">
									{messages.about.title}
								</h1>
								<p className="mt-4 text-sm leading-7 text-zinc-400 sm:text-base">
									{messages.about.description}
								</p>
							</div>
						</div>

						<div className="relative px-6 py-8 sm:px-8">
							<div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-zinc-600/50 to-transparent" />
							<div className="grid gap-6">
								{storyCards.map((card, index) => {
									const variant = CARD_VARIANTS[index % CARD_VARIANTS.length];
									const cardStyle =
										index < CARD_VARIANTS.length
											? variant.style
											: { animationDelay: `${(0.08 + index * 0.08).toFixed(2)}s` };
									return (
										<article
											key={card.title}
											className={`about-card animate-slide-down relative mx-auto w-full max-w-4xl overflow-clip rounded-[26px] border p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_20px_48px_rgba(0,0,0,0.2)] sm:p-8 ${variant.border} ${variant.toneClass} ${variant.offset}`}
											style={cardStyle}
										>
											<h2 className="relative text-2xl font-somerton uppercase text-wheat sm:text-3xl">
												{card.title}
											</h2>

											<p className="relative mt-4 max-w-3xl text-base leading-8 text-zinc-200 sm:text-lg">
												{card.text}
											</p>

											<div
												aria-hidden="true"
												className="about-card__rule relative mt-6 h-px w-full"
											/>
										</article>
									);
								})}
							</div>
						</div>
					</div>
				</section>
			</main>
			<Footer />
		</>
	);
});

export default AboutView;
