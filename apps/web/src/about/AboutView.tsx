import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";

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
					<div className="relative overflow-hidden rounded-[34px] border border-zinc-700/60 bg-[linear-gradient(160deg,rgba(31,35,46,0.98),rgba(21,23,28,0.98)),radial-gradient(circle_at_14%_18%,rgba(103,79,248,0.14),transparent_32%),radial-gradient(circle_at_86%_12%,rgba(108,184,232,0.1),transparent_26%),radial-gradient(circle_at_72%_84%,rgba(232,116,158,0.08),transparent_24%)] shadow-[0_28px_90px_rgba(0,0,0,0.38)]">
						<div className="relative p-2 sm:p-3">
							<div className="relative overflow-hidden rounded-[30px] border border-white/6 bg-[linear-gradient(180deg,rgba(42,46,58,0.84),rgba(24,28,36,0.9))]">
								<div
									aria-hidden="true"
									className="pointer-events-none absolute inset-0 opacity-90"
								>
									<div className="absolute inset-0 opacity-75 [background-image:repeating-linear-gradient(90deg,rgba(148,144,186,0.06)_0_1px,transparent_1px_76px),repeating-linear-gradient(0deg,rgba(136,132,174,0.045)_0_1px,transparent_1px_76px),radial-gradient(rgba(144,138,186,0.1)_1px,transparent_1.2px)] [background-position:0_0,0_0,12px_12px] [background-size:76px_76px,76px_76px,24px_24px]" />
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
										{storyCards.map((card, index) => {
											const variant =
												CARD_VARIANTS[index % CARD_VARIANTS.length];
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
						</div>
					</div>
				</section>
			</main>
			<Footer />
		</>
	);
}
