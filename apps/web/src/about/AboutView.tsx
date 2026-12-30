import type { CSSProperties } from "react";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import type { Locale } from "@/lib/i18n-shared";

type Tone = {
	hue: number;
	saturation: number;
	lightness: number;
};

type Palette = {
	shell: Tone;
	surface: Tone;
	line: Tone;
	accents: Tone[];
};

const horizontalVariants = [
	"lg:-translate-x-6",
	"lg:translate-x-0",
	"lg:translate-x-6",
];

const defaultPalette: Palette = {
	shell: { hue: 224, saturation: 20, lightness: 11 },
	surface: { hue: 230, saturation: 18, lightness: 17 },
	line: { hue: 248, saturation: 28, lightness: 72 },
	accents: [
		{ hue: 249, saturation: 85, lightness: 66 },
		{ hue: 202, saturation: 72, lightness: 68 },
		{ hue: 338, saturation: 70, lightness: 70 },
	],
};

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function wrapHue(value: number) {
	return ((value % 360) + 360) % 360;
}

function shiftTone(
	tone: Tone,
	adjustments: Partial<{ hue: number; saturation: number; lightness: number }>,
): Tone {
	return {
		hue: wrapHue(tone.hue + (adjustments.hue ?? 0)),
		saturation: clamp(tone.saturation + (adjustments.saturation ?? 0), 0, 100),
		lightness: clamp(tone.lightness + (adjustments.lightness ?? 0), 0, 100),
	};
}

function color(tone: Tone, alpha = 1) {
	return `hsl(${tone.hue} ${tone.saturation}% ${tone.lightness}% / ${alpha})`;
}

function buildFrameStyle(palette: Palette): CSSProperties {
	const [accentA, accentB, accentC] = palette.accents;

	return {
		backgroundImage: [
			`linear-gradient(160deg, ${color(shiftTone(palette.shell, { lightness: 4 }), 0.98)}, ${color(shiftTone(palette.shell, { hue: 12, lightness: -2 }), 0.98)})`,
			`radial-gradient(circle at 14% 18%, ${color(accentA, 0.14)}, transparent 32%)`,
			`radial-gradient(circle at 86% 12%, ${color(accentB, 0.1)}, transparent 26%)`,
			`radial-gradient(circle at 72% 84%, ${color(accentC, 0.08)}, transparent 24%)`,
		].join(", "),
	};
}

function buildPanelStyle(palette: Palette): CSSProperties {
	return {
		backgroundImage: `linear-gradient(180deg, ${color(shiftTone(palette.surface, { lightness: 3 }), 0.84)}, ${color(shiftTone(palette.shell, { lightness: 1 }), 0.9)})`,
	};
}

function buildPatternStyle(palette: Palette): CSSProperties {
	return {
		backgroundImage: [
			`repeating-linear-gradient(90deg, ${color(shiftTone(palette.line, { saturation: -10, lightness: -10 }), 0.06)} 0 1px, transparent 1px 76px)`,
			`repeating-linear-gradient(0deg, ${color(shiftTone(palette.line, { saturation: -12, lightness: -14 }), 0.045)} 0 1px, transparent 1px 76px)`,
			`radial-gradient(${color(shiftTone(palette.line, { saturation: -6, lightness: -12 }), 0.1)} 1px, transparent 1.2px)`,
		].join(", "),
		backgroundSize: "76px 76px, 76px 76px, 24px 24px",
		backgroundPosition: "0 0, 0 0, 12px 12px",
	};
}

const cardOrigins = [
	{ a: [18, 22], b: [78, 66] },
	{ a: [24, 28], b: [72, 74] },
	{ a: [16, 20], b: [82, 60] },
] as const;

function buildCardStyles(palette: Palette): CSSProperties[] {
	return cardOrigins.map((origin, index) => {
		const accent = palette.accents[index % palette.accents.length];
		const contrast = palette.accents[(index + 1) % palette.accents.length];

		return {
			backgroundImage: [
				`linear-gradient(152deg, ${color(shiftTone(palette.surface, { lightness: 8 }), 0.84)}, ${color(shiftTone(palette.shell, { lightness: 2 }), 0.94)})`,
				`radial-gradient(circle at ${origin.a[0]}% ${origin.a[1]}%, ${color(accent, 0.15)}, transparent 36%)`,
				`radial-gradient(circle at ${origin.b[0]}% ${origin.b[1]}%, ${color(contrast, 0.09)}, transparent 30%)`,
			].join(", "),
			borderColor: color(
				shiftTone(accent, { saturation: -38, lightness: 8 }),
				0.26,
			),
			boxShadow: `0 24px 54px ${color({ hue: 0, saturation: 0, lightness: 0 }, 0.16)}`,
		};
	});
}

const staticFrameStyle = buildFrameStyle(defaultPalette);
const staticPanelStyle = buildPanelStyle(defaultPalette);
const staticPatternStyle = buildPatternStyle(defaultPalette);
const staticCardStyles = buildCardStyles(defaultPalette);

export default function AboutView({ locale: _locale }: { locale?: Locale }) {
	const { messages } = useI18n();
	const storyCards = messages.about.storyCards;

	return (
		<>
			<main id="main-content" className="min-h-screen bg-darkBg">
				<section className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
					<div
						className="relative overflow-hidden rounded-[34px] border border-zinc-700/60 shadow-[0_28px_90px_rgba(0,0,0,0.38)]"
						style={staticFrameStyle}
					>
						<div className="relative p-2 sm:p-3">
							<div
								className="relative overflow-hidden rounded-[30px] border border-white/6"
								style={staticPanelStyle}
							>
								<div
									aria-hidden="true"
									className="pointer-events-none absolute inset-0 opacity-90"
								>
									<div
										className="absolute inset-0 opacity-75"
										style={staticPatternStyle}
									/>
									<div className="absolute left-[6%] top-[8%] h-52 w-52 rounded-full bg-purpleContrast/10 blur-3xl" />
									<div className="absolute bottom-[8%] right-[8%] h-64 w-64 rounded-full bg-white/4 blur-3xl" />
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
										{storyCards.map((card, index) => (
											<article
												key={card.title}
												className={`relative mx-auto w-full max-w-4xl overflow-hidden rounded-[28px] border p-7 ${horizontalVariants[index % horizontalVariants.length]} animate-slide-down`}
												style={{
													animationDelay: `${0.08 + index * 0.08}s`,
													...staticCardStyles[index % staticCardStyles.length],
												}}
											>
												<div
													aria-hidden="true"
													className="pointer-events-none absolute inset-0 opacity-45"
													style={{
														backgroundImage: [
															`linear-gradient(90deg, ${color(shiftTone(defaultPalette.line, { lightness: -22 }), 0.04)} 1px, transparent 1px)`,
															`linear-gradient(0deg, ${color(shiftTone(defaultPalette.line, { lightness: -22 }), 0.035)} 1px, transparent 1px)`,
														].join(", "),
														backgroundSize: "28px 28px",
													}}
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
														className="h-2 w-2 rounded-full"
														style={{
															backgroundColor: color(
																defaultPalette.accents[
																	index % defaultPalette.accents.length
																],
																0.9,
															),
														}}
													/>
													<span className="h-px flex-1 bg-gradient-to-r from-white/20 via-white/8 to-transparent" />
												</div>
											</article>
										))}
									</div>
								</div>
							</div>
						</div>
					</div>
				</section>
			</main>
			<Footer />
		</>
	);
}
