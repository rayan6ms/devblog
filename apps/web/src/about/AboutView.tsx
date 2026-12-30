import { type CSSProperties, useMemo } from "react";
import Footer from "@/components/Footer";
import { useI18n } from "@/components/LocaleProvider";

type TileStyle = CSSProperties & Record<`--${string}`, string>;

type TileKind = "hatched" | "wireframe" | "dots" | "framed";
type TileHue = "indigo" | "sky" | "rose";

type TileZone = {
	id: string;
	visibility: string;
	anchorX: "left" | "right";
	anchorY: "top" | "bottom";
	xRange: readonly [number, number];
	yRange: readonly [number, number];
	sizeRange: readonly [number, number];
	preferredKinds?: readonly TileKind[];
};

type GeneratedTile = {
	id: string;
	kind: TileKind;
	hue: TileHue;
	visibility: string;
	positionStyle: TileStyle;
	innerStyle: TileStyle;
	surfaceClass: string;
	innerAccentClass: string;
};

const TILE_ZONES: readonly TileZone[] = [
	{
		id: "header-primary",
		visibility: "block",
		anchorX: "right",
		anchorY: "top",
		xRange: [4, 9],
		yRange: [6.5, 9.5],
		sizeRange: [56, 78],
		preferredKinds: ["hatched", "dots", "wireframe"],
	},
	{
		id: "header-companion",
		visibility: "hidden sm:block",
		anchorX: "right",
		anchorY: "top",
		xRange: [15.5, 22],
		yRange: [11, 17],
		sizeRange: [32, 44],
		preferredKinds: ["framed", "wireframe"],
	},
	{
		id: "upper-left-gutter",
		visibility: "hidden md:block",
		anchorX: "left",
		anchorY: "top",
		xRange: [2.5, 6.5],
		yRange: [26, 35],
		sizeRange: [48, 68],
	},
	{
		id: "upper-right-gutter",
		visibility: "hidden lg:block",
		anchorX: "right",
		anchorY: "top",
		xRange: [3, 8],
		yRange: [28, 36],
		sizeRange: [34, 48],
		preferredKinds: ["framed", "wireframe"],
	},
	{
		id: "mid-right-gutter",
		visibility: "block",
		anchorX: "right",
		anchorY: "top",
		xRange: [2.5, 6],
		yRange: [41, 48],
		sizeRange: [60, 84],
	},
	{
		id: "mid-left-gutter",
		visibility: "block",
		anchorX: "left",
		anchorY: "top",
		xRange: [2.5, 6],
		yRange: [62, 72],
		sizeRange: [40, 56],
	},
	{
		id: "lower-left-gutter",
		visibility: "hidden md:block",
		anchorX: "left",
		anchorY: "bottom",
		xRange: [3.5, 8],
		yRange: [8, 15],
		sizeRange: [58, 80],
	},
	{
		id: "bottom-right-corner",
		visibility: "block",
		anchorX: "right",
		anchorY: "bottom",
		xRange: [4, 9],
		yRange: [5, 11],
		sizeRange: [44, 62],
	},
];

const TILE_HUES: readonly TileHue[] = ["indigo", "sky", "rose"];
const ALL_TILE_KINDS: readonly TileKind[] = [
	"hatched",
	"wireframe",
	"dots",
	"framed",
];

const SURFACE_STYLES: Record<TileKind, Record<TileHue, string>> = {
	hatched: {
		indigo:
			"rounded-2xl border border-indigo-400/28 bg-indigo-400/[0.03] [background-image:repeating-linear-gradient(135deg,rgba(129,140,248,0.18)_0_1px,transparent_1px_8px)]",
		sky: "rounded-2xl border border-sky-400/28 bg-sky-400/[0.03] [background-image:repeating-linear-gradient(135deg,rgba(125,211,252,0.18)_0_1px,transparent_1px_8px)]",
		rose: "rounded-2xl border border-rose-400/28 bg-rose-400/[0.03] [background-image:repeating-linear-gradient(45deg,rgba(251,113,133,0.17)_0_1px,transparent_1px_8px)]",
	},
	wireframe: {
		indigo: "rounded-xl border border-indigo-300/26 bg-indigo-300/[0.025]",
		sky: "rounded-xl border border-sky-300/26 bg-sky-300/[0.025]",
		rose: "rounded-xl border border-rose-300/26 bg-rose-300/[0.025]",
	},
	dots: {
		indigo:
			"rounded-2xl border border-indigo-400/26 bg-indigo-400/[0.04] [background-image:radial-gradient(rgba(165,180,252,0.28)_1px,transparent_1px)] [background-size:12px_12px] [background-position:6px_6px]",
		sky: "rounded-2xl border border-sky-400/26 bg-sky-400/[0.045] [background-image:radial-gradient(rgba(125,211,252,0.28)_1px,transparent_1px)] [background-size:12px_12px] [background-position:6px_6px]",
		rose: "rounded-2xl border border-rose-400/26 bg-rose-400/[0.04] [background-image:radial-gradient(rgba(253,164,175,0.26)_1px,transparent_1px)] [background-size:12px_12px] [background-position:6px_6px]",
	},
	framed: {
		indigo: "rounded-xl border border-indigo-400/28 bg-indigo-400/[0.055]",
		sky: "rounded-xl border border-sky-400/28 bg-sky-400/[0.055]",
		rose: "rounded-xl border border-rose-400/28 bg-rose-400/[0.055]",
	},
};

const INNER_ACCENT_STYLES: Record<TileHue, { border: string; mark: string }> = {
	indigo: { border: "border-indigo-300/16", mark: "bg-indigo-300/50" },
	sky: { border: "border-sky-300/16", mark: "bg-sky-300/50" },
	rose: { border: "border-rose-300/16", mark: "bg-rose-300/50" },
};

function createSeededRandom(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function buildTiles(seed: number): GeneratedTile[] {
	const rand = createSeededRandom(seed);
	const between = (min: number, max: number) => min + rand() * (max - min);
	const sign = () => (rand() < 0.5 ? -1 : 1);
	const hueOffset = Math.floor(rand() * TILE_HUES.length);

	return TILE_ZONES.map((zone, index) => {
		const kinds = zone.preferredKinds ?? ALL_TILE_KINDS;
		const kind = kinds[Math.floor(rand() * kinds.length)];
		const hue = TILE_HUES[(index + hueOffset) % TILE_HUES.length];
		const size = Math.round(between(zone.sizeRange[0], zone.sizeRange[1]));
		const x = `${between(zone.xRange[0], zone.xRange[1]).toFixed(1)}%`;
		const y = `${between(zone.yRange[0], zone.yRange[1]).toFixed(1)}%`;
		const rotate = `${between(-16, 16).toFixed(1)}deg`;
		const duration = between(9.5, 15.5);
		const phase = -between(0, duration);
		const dxA = sign() * between(14, 28);
		const dyA = sign() * between(14, 28);
		const dxB = -dxA * between(0.45, 0.95) + sign() * between(4, 10);
		const dyB = -dyA * between(0.45, 0.95) + sign() * between(4, 10);
		const spinA = sign() * between(7, 15);
		const spinB = -spinA * between(0.55, 1.05);

		const positionStyle: TileStyle = {
			[zone.anchorX]: x,
			[zone.anchorY]: y,
			width: `${size}px`,
			height: `${size}px`,
			"--tile-rotate": rotate,
			"--tile-dx-a": `${dxA.toFixed(1)}px`,
			"--tile-dy-a": `${dyA.toFixed(1)}px`,
			"--tile-dx-b": `${dxB.toFixed(1)}px`,
			"--tile-dy-b": `${dyB.toFixed(1)}px`,
			"--tile-spin-a": `${spinA.toFixed(1)}deg`,
			"--tile-spin-b": `${spinB.toFixed(1)}deg`,
			"--tile-duration": `${duration.toFixed(1)}s`,
			"--tile-phase": `${phase.toFixed(1)}s`,
		};

		const innerStyle: TileStyle = {
			"--tile-delay": `${(0.04 + index * 0.04).toFixed(2)}s`,
		};

		return {
			id: zone.id,
			kind,
			hue,
			visibility: zone.visibility,
			positionStyle,
			innerStyle,
			surfaceClass: SURFACE_STYLES[kind][hue],
			innerAccentClass:
				kind === "wireframe"
					? INNER_ACCENT_STYLES[hue].border
					: INNER_ACCENT_STYLES[hue].mark,
		};
	});
}

const CARD_VARIANTS = [
	{
		offset: "lg:-translate-x-6",
		border: "border-indigo-200/[0.11]",
		surface:
			"bg-[radial-gradient(circle_at_12%_16%,rgba(103,79,248,0.07),transparent_42%),linear-gradient(156deg,rgba(40,44,57,0.86),rgba(23,26,34,0.94))]",
		rule: "bg-[linear-gradient(90deg,rgba(129,140,248,0.55)_0%,rgba(255,255,255,0.14)_18%,rgba(255,255,255,0.05)_55%,transparent_100%)]",
	},
	{
		offset: "lg:translate-x-0",
		border: "border-sky-200/[0.11]",
		surface:
			"bg-[radial-gradient(circle_at_16%_18%,rgba(108,184,232,0.065),transparent_42%),linear-gradient(156deg,rgba(40,44,57,0.86),rgba(23,26,34,0.94))]",
		rule: "bg-[linear-gradient(90deg,rgba(125,211,252,0.52)_0%,rgba(255,255,255,0.14)_18%,rgba(255,255,255,0.05)_55%,transparent_100%)]",
	},
	{
		offset: "lg:translate-x-6",
		border: "border-rose-200/[0.11]",
		surface:
			"bg-[radial-gradient(circle_at_14%_16%,rgba(232,116,158,0.065),transparent_42%),linear-gradient(156deg,rgba(40,44,57,0.86),rgba(23,26,34,0.94))]",
		rule: "bg-[linear-gradient(90deg,rgba(251,113,133,0.52)_0%,rgba(255,255,255,0.14)_18%,rgba(255,255,255,0.05)_55%,transparent_100%)]",
	},
] as const;

export default function AboutView({ seed = 4242 }: { seed?: number }) {
	const { messages } = useI18n();
	const storyCards = messages.about.storyCards;
	const tiles = useMemo(() => buildTiles(seed), [seed]);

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
							{tiles.map((tile) => (
								<div
									key={tile.id}
									className={`about-tile absolute opacity-55 sm:opacity-85 ${tile.visibility}`}
									style={tile.positionStyle}
								>
									<div
										className={`about-tile-inner relative h-full w-full ${tile.surfaceClass}`}
										style={tile.innerStyle}
									>
										{tile.kind === "wireframe" ? (
											<span
												className={`absolute inset-2 rounded-md border ${tile.innerAccentClass}`}
											/>
										) : null}
										{tile.kind === "framed" ? (
											<span
												className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ${tile.innerAccentClass}`}
											/>
										) : null}
									</div>
								</div>
							))}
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
											className={`animate-slide-down relative mx-auto w-full max-w-4xl overflow-hidden rounded-[26px] border p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_20px_48px_rgba(0,0,0,0.2)] sm:p-8 ${variant.border} ${variant.surface} ${variant.offset}`}
											style={{ animationDelay: `${0.08 + index * 0.08}s` }}
										>
											<div
												aria-hidden="true"
												className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(90deg,rgba(128,122,170,0.04)_1px,transparent_1px),linear-gradient(0deg,rgba(128,122,170,0.035)_1px,transparent_1px)] [background-size:28px_28px]"
											/>

											<h2 className="relative text-2xl font-somerton uppercase text-wheat sm:text-3xl">
												{card.title}
											</h2>

											<p className="relative mt-4 max-w-3xl text-base leading-8 text-zinc-200 sm:text-lg">
												{card.text}
											</p>

											<div
												aria-hidden="true"
												className={`relative mt-6 h-px w-full ${variant.rule}`}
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
}
