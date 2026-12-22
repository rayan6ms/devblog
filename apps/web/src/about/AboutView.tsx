import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";
import type { Locale } from "@/lib/i18n-shared";

export default function AboutView({ locale: _locale }: { locale?: Locale }) {
	const { messages } = useI18n();
	const storyCards = messages.about.storyCards;

	return (
		<>
			<main className="min-h-screen bg-darkBg text-gray">
				<div className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
					<div className="border-b border-zinc-800/80 pb-6">
						<div className="max-w-3xl">
							<h1 className="text-3xl font-somerton uppercase text-wheat sm:text-5xl">
								{messages.about.title}
							</h1>
							<p className="mt-3 text-base leading-7 text-zinc-400">
								{messages.about.description}
							</p>
						</div>
					</div>

					<div className="mt-8 grid gap-5 lg:grid-cols-3">
						{storyCards.map((card) => (
							<article
								key={card.title}
								className="flex flex-col rounded-2xl border border-zinc-800/90 bg-lessDarkBg/90 p-6"
							>
								<h2 className="text-2xl font-somerton uppercase text-wheat">
									{card.title}
								</h2>
								<p className="mt-4 text-[15px] leading-7 text-zinc-300">
									{card.text}
								</p>
							</article>
						))}
					</div>
				</div>
			</main>
			<Footer />
		</>
	);
}
