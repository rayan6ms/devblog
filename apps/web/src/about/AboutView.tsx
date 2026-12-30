import type { CSSProperties } from "react";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";

type TileStyle = CSSProperties & Record<`--${string}`, string>;

type GeometricTile = {
	id: string;
	kind: "hatched" | "wireframe" | "dots" | "solid" | "dot-center";
	position: string;
	size: string;
	surface: string;
	innerAccent?: string;
	rotate: string;
	tilt: string;
	yFrom: string;
	yTo: string;
	delay: string;
};

const GEOMETRIC_TILES: readonly GeometricTile[] = [
	{
		id: "header-hatched",
		kind: "hatched",
		position: "right-[5%] top-[8.5%] sm:right-[6%] sm:top-[5%]",
		size: "h-[60px] w-[60px] sm:h-[76px] sm:w-[76px]",
		surface:
			"rounded-2xl border border-indigo-400/28 bg-indigo-400/[0.03] [background-image:repeating-linear-gradient(135deg,rgba(129,140,248,0.18)_0_1px,transparent_1px_8px)]",
		rotate: "-6deg",
		tilt: "4deg",
		yFrom: "18px",
		yTo: "-28px",
		delay: "0.04s",
	},
	{
		id: "header-companion",
		kind: "solid",
		position: "hidden right-[14%] top-[14%] sm:block",
		size: "h-9 w-9",
		surface: "rounded-lg border border-sky-400/30 bg-sky-400/[0.07]",
		rotate: "12deg",
		tilt: "-6deg",
		yFrom: "28px",
		yTo: "-42px",
		delay: "0.1s",
	},
	{
		id: "upper-left-wireframe",
		kind: "wireframe",
		position: "hidden left-[3.5%] top-[30%] md:block",
		size: "h-14 w-14",
		surface: "rounded-xl border border-indigo-300/24 bg-indigo-300/[0.025]",
		innerAccent: "border-indigo-300/16",
		rotate: "8deg",
		tilt: "-5deg",
		yFrom: "-18px",
		yTo: "26px",
		delay: "0.14s",
	},
	{
		id: "mid-right-dots",
		kind: "dots",
		position: "right-[3%] top-[44.5%] sm:right-[3.5%] sm:top-[43%]",
		size: "h-[68px] w-[68px] sm:h-[84px] sm:w-[84px]",
		surface:
			"rounded-2xl border border-sky-400/26 bg-sky-400/[0.045] [background-image:radial-gradient(rgba(125,211,252,0.28)_1px,transparent_1px)] [background-size:12px_12px] [background-position:6px_6px]",
		rotate: "5deg",
		tilt: "5deg",
		yFrom: "24px",
		yTo: "-34px",
		delay: "0.18s",
	},
	{
		id: "mid-left-mark",
		kind: "dot-center",
		position: "left-[3%] top-[71%] sm:left-[4%] sm:top-[63%]",
		size: "h-11 w-11",
		surface: "rounded-xl border border-rose-400/28 bg-rose-400/[0.055]",
		innerAccent: "bg-rose-400/55",
		rotate: "-10deg",
		tilt: "7deg",
		yFrom: "16px",
		yTo: "-24px",
		delay: "0.22s",
	},
	{
		id: "lower-left-hatched",
		kind: "hatched",
		position: "hidden bottom-[10%] left-[5.5%] md:block",
		size: "h-[76px] w-[76px]",
		surface:
			"rounded-2xl border border-rose-400/26 bg-rose-400/[0.025] [background-image:repeating-linear-gradient(45deg,rgba(251,113,133,0.17)_0_1px,transparent_1px_8px)]",
		rotate: "-5deg",
		tilt: "-4deg",
		yFrom: "-22px",
		yTo: "30px",
		delay: "0.26s",
	},
	{
		id: "bottom-right-wireframe",
		kind: "wireframe",
		position: "bottom-[6.5%] right-[6%]",
		size: "h-12 w-12 sm:h-[54px] sm:w-[54px]",
		surface: "rounded-xl border border-indigo-400/26 bg-indigo-400/[0.025]",
		innerAccent: "border-indigo-400/16",
		rotate: "10deg",
		tilt: "-6deg",
		yFrom: "20px",
		yTo: "-26px",
		delay: "0.3s",
	},
];

const CARD_VARIANTS = [
	{
		offset: "lg:-translate-x-6",
		accentDot: "bg-[#674FF8]/90",
		border: "border-indigo-400/25",
		glow: "bg-[linear-gradient(152deg,rgba(45,49,64,0.84),rgba(24,28,36,0.94)),radial-gradient(circle_at_18%_22%,rgba(103,79,248,0.15),transparent_36%),radial-gradient(circle_at_78%_66%,rgba(108,184,232,0.09),transparent_30%)]",
	},
	{
		offset: "lg:translate-x-0",
		accentDot: "bg-sky-400/90",
		border: "border-sky-400/25",
		glow: "bg-[linear-gradient(152deg,rgba(45,49,64,0.84),rgba(24,28,36,0.94)),radial-gradient(circle_at_24%_28%,rgba(108,184,232,0.15),transparent_36%),radial-gradient(circle_at_72%_74%,rgba(232,116,158,0.09),transparent_30%)]",
	},
	{
		offset: "lg:translate-x-6",
		accentDot: "bg-rose-400/90",
		border: "border-rose-400/25",
		glow: "bg-[linear-gradient(152deg,rgba(45,49,64,0.84),rgba(24,28,36,0.94)),radial-gradient(circle_at_16%_20%,rgba(232,116,158,0.15),transparent_36%),radial-gradient(circle_at_82%_60%,rgba(103,79,248,0.09),transparent_30%)]",
	},
] as const;

export default function AboutView() {
	const { messages } = useI18n();
	const storyCards = messages.about.storyCards;

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
					<div className="about-canvas relative overflow-clip rounded-[34px] border border-zinc-700/60 bg-[radial-gradient(circle_at_14%_18%,rgba(103,79,248,0.14),transparent_32%),radial-gradient(circle_at_86%_12%,rgba(108,184,232,0.1),transparent_26%),radial-gradient(circle_at_72%_84%,rgba(232,116,158,0.08),transparent_24%),linear-gradient(180deg,rgba(42,46,58,0.88),rgba(24,28,36,0.96))] shadow-[0_28px_90px_rgba(0,0,0,0.38)]">
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 opacity-90"
						>
							<div className="absolute inset-0 opacity-75 [background-image:repeating-linear-gradient(90deg,rgba(148,144,186,0.06)_0_1px,transparent_1px_76px),repeating-linear-gradient(0deg,rgba(136,132,174,0.045)_0_1px,transparent_1px_76px),radial-gradient(rgba(144,138,186,0.1)_1px,transparent_1.2px)] [background-position:0_0,0_0,12px_12px] [background-size:76px_76px,76px_76px,24px_24px]" />
							<div className="absolute left-[6%] top-[8%] h-52 w-52 rounded-full bg-purpleContrast/10 blur-3xl" />
							<div className="absolute bottom-[8%] right-[8%] h-64 w-64 rounded-full bg-white/4 blur-3xl" />
							{GEOMETRIC_TILES.map((tile) => {
								const tileStyle: TileStyle = {
									"--tile-rotate": tile.rotate,
									"--tile-tilt": tile.tilt,
									"--tile-y-from": tile.yFrom,
									"--tile-y-to": tile.yTo,
								};
								const innerStyle: TileStyle = {
									"--tile-delay": tile.delay,
								};

								return (
									<div
										key={tile.id}
										className={`about-tile absolute opacity-55 sm:opacity-85 ${tile.position} ${tile.size}`}
										style={tileStyle}
									>
										<div
											className={`about-tile-inner relative h-full w-full ${tile.surface}`}
											style={innerStyle}
										>
											{tile.kind === "wireframe" ? (
												<span
													className={`absolute inset-2 rounded-md border ${tile.innerAccent ?? "border-white/10"}`}
												/>
											) : null}
											{tile.kind === "dot-center" ? (
												<span
													className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${tile.innerAccent ?? "bg-white/30"}`}
												/>
											) : null}
										</div>
									</div>
								);
							})}
						</div>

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
									return (
										<article
											key={card.title}
											className={`animate-slide-down relative mx-auto w-full max-w-4xl overflow-hidden rounded-[28px] border p-7 shadow-[0_24px_54px_rgba(0,0,0,0.16)] ${variant.border} ${variant.glow} ${variant.offset}`}
											style={{ animationDelay: `${0.08 + index * 0.08}s` }}
										>
											<div
												aria-hidden="true"
												className="pointer-events-none absolute inset-0 opacity-45 [background-image:linear-gradient(90deg,rgba(128,122,170,0.04)_1px,transparent_1px),linear-gradient(0deg,rgba(128,122,170,0.035)_1px,transparent_1px)] [background-size:28px_28px]"
											/>

											<h2 className="relative text-2xl font-somerton uppercase text-wheat sm:text-3xl">
												{card.title}
											</h2>

											<p className="relative mt-5 max-w-3xl text-base leading-8 text-zinc-200 sm:text-lg">
												{card.text}
											</p>

											<div
												aria-hidden="true"
												className="relative mt-6 flex items-center gap-3"
											>
												<span
													className={`h-2 w-2 rounded-full ${variant.accentDot}`}
												/>
												<span className="h-px flex-1 bg-gradient-to-r from-white/20 via-white/8 to-transparent" />
											</div>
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
}
