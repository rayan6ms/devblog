import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	FaArrowsRotate,
	FaBan,
	FaCrown,
	FaForwardStep,
	FaHeart,
	FaPause,
	FaPlay,
	FaRotateRight,
	FaSkull,
	FaVolumeHigh,
	FaVolumeXmark,
} from "react-icons/fa6";
import {
	playAuraPulseSound,
	playBanishSound,
	playBoltSound,
	playBossHornSound,
	playChestJackpotSound,
	playChestSlotLockSound,
	playChestSound,
	playChestSpinTick,
	playCrossSound,
	playDaggerSound,
	playDodgeSound,
	playEliteAlertSound,
	playEnemyDeathSound,
	playEnemyHitSound,
	playEvolutionSound,
	playExplosionSound,
	playFireballSound,
	playFlaskShatterSound,
	playGameOverSound,
	playGemSound,
	playHealSound,
	playHurtSound,
	playLevelUpSound,
	playLightningSound,
	playMagnetSound,
	playNovaSound,
	playPauseSound,
	playRavenSound,
	playRelicSound,
	playRerollSound,
	playRicochetSound,
	playSelectSkillSound,
	playSkipSound,
	playStartRunSound,
	playThrowSound,
	playVictorySound,
	playWhipSound,
} from "./audio";
import { MAX_DT, type SimCallbacks, SurvivalSimEngine } from "./engine";
import { type RenderWorldInput, type TouchStickVisual, renderSurvivalWorld } from "./renderer";
import {
	ALL_SKILL_IDS,
	HP_PER_LEVEL,
	MAX_PASSIVE_SLOTS,
	MAX_WEAPON_SLOTS,
	MIGHT_PCT_PER_LEVEL,
	PASSIVE_IDS,
	SKILL_DEFS,
	WEAPON_IDS,
	canEvolveWeapon,
	getLevelDraftMilestone,
	getPlayerLevelBonuses,
} from "./skills";
import { getSkillIconCanvas } from "./skillIcons";
import { getSurvivalAtlas } from "./sprites";
import {
	BEST_SCORE_KEY,
	type ChestReveal,
	type DraftChoice,
	type HudSnapshot,
	type PassiveId,
	type SkillId,
	type Vec2,
	type WeaponId,
	clamp,
} from "./types";

function loadBestScore(): number {
	if (typeof window === "undefined") return 0;
	try {
		const raw = window.localStorage.getItem(BEST_SCORE_KEY);
		const n = raw ? Number.parseInt(raw, 10) : 0;
		return Number.isFinite(n) && n > 0 ? n : 0;
	} catch {
		return 0;
	}
}

function saveBestScore(score: number): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
	} catch {
		// Ignore storage errors
	}
}

function formatTimer(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${s.toString().padStart(2, "0")}`;
}

const GoldGemPixelSprite = memo(function GoldGemPixelSprite({
	className = "h-7 w-7",
}: {
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useLayoutEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const sprite = getSurvivalAtlas().gem4;
		ctx.clearRect(0, 0, c.width, c.height);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(sprite, 0, 0, c.width, c.height);
	}, []);
	return (
		<canvas
			ref={ref}
			width={20}
			height={20}
			aria-hidden="true"
			className={`shrink-0 [image-rendering:pixelated] ${className}`}
		/>
	);
});

/**
 * 60fps Pixel-Art Vampire Survivors–style Chest Jackpot Stage:
 * Spoiler-free golden mystery buildup -> lid-burst flash into chestOpen ->
 * escalating bursts, sunburst rays, and coin fountain driven strictly by revealed items!
 */
function ChestJackpotStage({
	opened,
	revealedCount,
	revealedEvolution,
	buildupProgress,
}: {
	opened: boolean;
	revealedCount: number;
	revealedEvolution: boolean;
	buildupProgress: number;
}) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const stateRef = useRef({ opened, revealedCount, revealedEvolution, buildupProgress });
	stateRef.current = { opened, revealedCount, revealedEvolution, buildupProgress };

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		type Coin = {
			x: number;
			y: number;
			vx: number;
			vy: number;
			size: number;
			color: string;
			shine: string;
			phase: number;
			life: number;
			maxLife: number;
		};

		const W = 280;
		const H = 104;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = W * dpr;
		canvas.height = H * dpr;

		const atlas = getSurvivalAtlas();
		const coins: Coin[] = [];
		let prevRevealed = 0;
		let flashAlpha = 0;
		let shockRadius = 0;
		let coinAcc = 0;
		let rafId = 0;
		let lastNow = performance.now();
		let t = 0;

		const cx = W * 0.5;
		const cy = H * 0.62;

		const spawnCoin = (bigBurst: boolean, countNow: number, hasEvoNow: boolean) => {
			const spreadAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * (bigBurst ? 1.5 : 1.05);
			const spd = (bigBurst ? 130 : 95) + Math.random() * (countNow >= 4 ? 145 : 95);
			const isPrismatic = (countNow >= 4 || hasEvoNow) && Math.random() < 0.38;
			const palette: ReadonlyArray<readonly [string, string]> = isPrismatic
				? [
						["#e879f9", "#fdf4ff"],
						["#38bdf8", "#e0f2fe"],
						["#f43f8e", "#ffe4e6"],
						["#fde047", "#ffffff"],
					]
				: [
						["#f59e0b", "#fef08a"],
						["#fbbf24", "#ffffff"],
						["#fde047", "#fffbeb"],
					];
			const pick = palette[Math.floor(Math.random() * palette.length)];
			coins.push({
				x: cx + (Math.random() - 0.5) * 20,
				y: cy - 8,
				vx: Math.cos(spreadAngle) * spd,
				vy: Math.sin(spreadAngle) * spd - 20,
				size: Math.random() < 0.4 ? 5 : 4,
				color: pick[0],
				shine: pick[1],
				phase: Math.random() * Math.PI * 2,
				life: 1.3 + Math.random() * 0.7,
				maxLife: 2.0,
			});
		};

		const drawFrame = (now: number) => {
			const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;
			t += dt;

			const {
				opened: isOpen,
				revealedCount: revCount,
				revealedEvolution: hasEvoNow,
				buildupProgress: bp,
			} = stateRef.current;

			// Trigger an escalating burst each time a new item pops out (or a full burst on Skip!)
			if (isOpen && revCount > prevRevealed) {
				const jumped = revCount - prevRevealed;
				prevRevealed = revCount;
				flashAlpha =
					revCount >= 5 || hasEvoNow ? 0.92 : revCount >= 3 ? 0.68 : revCount === 1 ? 0.72 : 0.48;
				shockRadius = 8;
				const burstCoins =
					jumped >= 4
						? 56
						: jumped >= 2
							? 34
							: revCount >= 5
								? 32
								: revCount >= 4
									? 24
									: revCount >= 2
										? 16
										: 18;
				for (let i = 0; i < burstCoins; i += 1) {
					if (coins.length < 110) spawnCoin(true, revCount, hasEvoNow);
				}
			}

			// Continuous celebratory fountain scaled strictly to what has popped so far
			if (isOpen && revCount > 0) {
				const rate = revCount >= 4 ? 32 : revCount >= 2 || hasEvoNow ? 16 : 6;
				coinAcc += dt * rate;
				while (coinAcc >= 1) {
					coinAcc -= 1;
					if (coins.length < 95) spawnCoin(false, revCount, hasEvoNow);
				}
			}

			if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.4);
			if (shockRadius > 0 && shockRadius < 170) shockRadius += dt * 360;

			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, W, H);

			// 1. Rotating Vampire Survivors–style sunburst light beams (uniform gold before open!)
			const rayCount = !isOpen ? 10 : revCount >= 4 || hasEvoNow ? 14 : revCount >= 2 ? 10 : 8;
			const rayIntensity = isOpen
				? revCount >= 4
					? 0.32
					: revCount >= 2
						? 0.25
						: 0.2
				: 0.08 + bp * 0.16;
			const spinSpeed = isOpen
				? revCount >= 4
					? 1.15
					: revCount >= 2
						? 0.78
						: 0.56
				: 0.45 + bp * 1.35;
			ctx.save();
			ctx.translate(cx, cy - 4);
			ctx.rotate(t * spinSpeed);
			for (let i = 0; i < rayCount; i += 1) {
				const a0 = (i / rayCount) * Math.PI * 2;
				const a1 = a0 + Math.PI / rayCount;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				ctx.arc(0, 0, 175, a0, a1);
				ctx.closePath();
				if (isOpen && hasEvoNow && i % 2 === 0) {
					ctx.fillStyle = `rgba(232, 121, 249, ${(rayIntensity * 0.85).toFixed(3)})`;
				} else if (isOpen && revCount >= 4 && i % 3 === 1) {
					ctx.fillStyle = `rgba(56, 189, 248, ${(rayIntensity * 0.72).toFixed(3)})`;
				} else if (isOpen && revCount >= 2 && i % 2 === 1) {
					ctx.fillStyle = `rgba(74, 222, 128, ${(rayIntensity * 0.55).toFixed(3)})`;
				} else {
					ctx.fillStyle = `rgba(250, 204, 21, ${rayIntensity.toFixed(3)})`;
				}
				ctx.fill();
			}
			ctx.restore();

			// Warm central radial glow behind chest
			const glowR = isOpen ? (revCount >= 4 ? 72 : revCount >= 2 ? 60 : 52) : 34 + bp * 24;
			const grad = ctx.createRadialGradient(cx, cy - 4, 4, cx, cy - 4, glowR);
			grad.addColorStop(
				0,
				hasEvoNow && isOpen ? "rgba(254, 240, 138, 0.72)" : "rgba(253, 224, 71, 0.58)",
			);
			grad.addColorStop(
				0.55,
				hasEvoNow && isOpen ? "rgba(192, 132, 252, 0.28)" : "rgba(245, 158, 11, 0.22)",
			);
			grad.addColorStop(1, "rgba(0, 0, 0, 0)");
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, W, H);

			// 2. Anticipation energy motes pulling INWARD while unopened (always gold — zero spoilers!)
			if (!isOpen) {
				for (let i = 0; i < 8; i += 1) {
					const ph = (t * (1.4 + bp * 1.6) + i * 0.125) % 1;
					const dist = (1 - ph) * 62;
					const ang = i * ((Math.PI * 2) / 8) + t * 2.2;
					const px = Math.round(cx + Math.cos(ang) * dist);
					const py = Math.round(cy - 4 + Math.sin(ang) * dist * 0.7);
					ctx.fillStyle = "#fde047";
					ctx.globalAlpha = ph * 0.9;
					ctx.fillRect(px - 1, py - 1, 3, 3);
				}
				ctx.globalAlpha = 1;
			}

			// 3. Expanding pixel shockwave ring on burst
			if (isOpen && shockRadius > 0 && shockRadius < 165) {
				const sAlpha = Math.max(0, 1 - shockRadius / 165);
				ctx.save();
				ctx.globalAlpha = sAlpha;
				ctx.fillStyle = hasEvoNow ? "#e879f9" : revCount >= 4 ? "#38bdf8" : "#fef08a";
				const steps = 32;
				for (let i = 0; i < steps; i += 1) {
					const a = (i / steps) * Math.PI * 2;
					const sx = Math.round(cx + Math.cos(a) * shockRadius);
					const sy = Math.round(cy - 4 + Math.sin(a) * shockRadius * 0.65);
					ctx.fillRect(sx - 2, sy - 2, 4, 4);
				}
				ctx.restore();
			}

			// 4. Crisp Pixel-Art Golden Chest (trembles during buildup -> pops open & bounces on each reward!)
			const sprite = isOpen ? atlas.chestOpen : atlas.chest;
			const jitterAmp = isOpen ? 0 : 1 + bp * 4.2;
			const jx = isOpen ? 0 : Math.sin(t * 58) * jitterAmp;
			const jy = isOpen ? Math.sin(t * 5) * 1.5 : -Math.abs(Math.sin(t * 16)) * (2 + bp * 5);
			const baseScale = isOpen ? 3.8 : 3.4 + bp * 0.45;
			const popBounce = isOpen && flashAlpha > 0 ? 1 + flashAlpha * 0.25 : 1;
			const dw = Math.round(sprite.width * baseScale * popBounce);
			const dh = Math.round(sprite.height * baseScale * popBounce);

			// Contact shadow
			ctx.fillStyle = "rgba(8, 6, 12, 0.55)";
			ctx.beginPath();
			ctx.ellipse(cx, cy + 19, 26, 7, 0, 0, Math.PI * 2);
			ctx.fill();

			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(
				sprite,
				Math.round(cx + jx - dw * 0.5),
				Math.round(cy + jy - dh * 0.55),
				dw,
				dh,
			);

			// 5. Fountain of tumbling pixel-art gold coins & sparkles
			let write = 0;
			for (let i = 0; i < coins.length; i += 1) {
				const c = coins[i];
				c.vy += 310 * dt;
				c.x += c.vx * dt;
				c.y += c.vy * dt;
				c.life -= dt;
				if (c.life <= 0 || c.y > H + 12) continue;

				const spinW = Math.max(
					2,
					Math.round(c.size * (0.45 + 0.55 * Math.abs(Math.cos(t * 12 + c.phase)))),
				);
				const cxp = Math.round(c.x - spinW * 0.5);
				const cyp = Math.round(c.y - c.size * 0.5);
				ctx.globalAlpha = Math.min(1, c.life * 2);
				ctx.fillStyle = "#160c05";
				ctx.fillRect(cxp - 1, cyp - 1, spinW + 2, c.size + 2);
				ctx.fillStyle = c.color;
				ctx.fillRect(cxp, cyp, spinW, c.size);
				ctx.fillStyle = c.shine;
				ctx.fillRect(cxp, cyp, Math.max(1, spinW - 1), 1);

				coins[write++] = c;
			}
			coins.length = write;
			ctx.globalAlpha = 1;

			// 6. Lid-burst golden flash overlay
			if (flashAlpha > 0.01) {
				ctx.fillStyle = `rgba(255, 250, 220, ${(flashAlpha * 0.52).toFixed(3)})`;
				ctx.fillRect(0, 0, W, H);
			}

			rafId = window.requestAnimationFrame(drawFrame);
		};

		rafId = window.requestAnimationFrame(drawFrame);
		return () => window.cancelAnimationFrame(rafId);
	}, []);

	return (
		<canvas
			ref={canvasRef}
			aria-hidden="true"
			className="mx-auto block h-[92px] w-full max-w-[280px] rounded-xl [image-rendering:pixelated] @[560px]:h-[104px] [@media(max-height:460px)]:h-[64px]"
		/>
	);
}

function ChestGambleModal({
	reveal,
	ownedPool,
	soundEnabled,
	onCollect,
}: {
	reveal: ChestReveal;
	ownedPool: readonly SkillId[];
	soundEnabled: boolean;
	onCollect: () => void;
}) {
	const totalItems = reveal.items.length;
	const [spinTick, setSpinTick] = useState(0);
	const [opened, setOpened] = useState(false);
	const [revealedCount, setRevealedCount] = useState(0);
	const finished = opened && revealedCount >= totalItems;
	const fanfarePlayedRef = useRef(false);

	const revealedItems = reveal.items.slice(0, revealedCount);
	const revealedEvolution = revealedItems.some((item) => item.kind === "evolution");

	// Roulette pool cycles through owned build skills (plus fallback weapons) for authentic VS slot tension
	const spinPool = ownedPool.length >= 3 ? ownedPool : ALL_SKILL_IDS;
	// Uniform buildup duration & sound across 1x / 3x / 5x / Evolution so nothing spoils the reward count!
	const buildupTicks = 9;
	const buildupProgress = opened ? 1 : Math.min(1, spinTick / buildupTicks);

	const skipOrCollect = useCallback(() => {
		if (!finished) {
			setOpened(true);
			setRevealedCount(totalItems);
			if (!fanfarePlayedRef.current) {
				fanfarePlayedRef.current = true;
				playChestJackpotSound(soundEnabled, reveal.tier, reveal.hasEvolution);
			}
		} else {
			onCollect();
		}
	}, [finished, onCollect, reveal.hasEvolution, reveal.tier, soundEnabled, totalItems]);

	// Spoiler-free Vampire Survivors reveal:
	// Stage 1: Identical golden drumroll & single roulette spinner (zero count/tier/evo spoilers!)
	// Stage 2: Chest bursts open with item #1; multi-item chests keep popping #2, #3... #4, #5 in surprise bursts!
	useEffect(() => {
		if (finished) return;
		let cancelled = false;
		let tick = 0;
		let nextIdx = 0;
		let timerId = 0;

		const stepReveal = () => {
			if (cancelled) return;
			tick += 1;
			setSpinTick(tick);

			if (tick < buildupTicks) {
				playChestSpinTick(soundEnabled, tick, 1);
				const p = tick / buildupTicks;
				const delay = Math.round(92 - p * 34);
				timerId = window.setTimeout(stepReveal, delay);
				return;
			}

			if (tick === buildupTicks) {
				setOpened(true);
				nextIdx = 1;
				setRevealedCount(1);
				const firstItem = reveal.items[0];
				if (firstItem) {
					playChestSlotLockSound(soundEnabled, 0, firstItem.kind === "evolution");
				}
				if (totalItems <= 1) {
					if (!fanfarePlayedRef.current) {
						fanfarePlayedRef.current = true;
						playChestJackpotSound(soundEnabled, reveal.tier, reveal.hasEvolution);
					}
					return;
				}
				timerId = window.setTimeout(stepReveal, 340);
				return;
			}

			const idx = nextIdx;
			nextIdx += 1;
			const popped = Math.min(totalItems, nextIdx);
			setRevealedCount(popped);
			const item = reveal.items[idx];
			if (item) {
				playChestSlotLockSound(soundEnabled, idx, item.kind === "evolution");
			}
			if (popped >= totalItems) {
				if (!fanfarePlayedRef.current) {
					fanfarePlayedRef.current = true;
					playChestJackpotSound(soundEnabled, reveal.tier, reveal.hasEvolution);
				}
				return;
			}

			// Slightly longer dramatic pause right after #3 before a surprise 5x jackpot keeps going!
			const nextDelay = popped === 3 ? 400 : 280;
			timerId = window.setTimeout(stepReveal, nextDelay);
		};

		timerId = window.setTimeout(stepReveal, 70);
		return () => {
			cancelled = true;
			window.clearTimeout(timerId);
		};
	}, [finished, reveal.hasEvolution, reveal.items, reveal.tier, soundEnabled, totalItems]);

	// Keyboard Space / Enter skips straight to full reveal, then collects on second press
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.code === "Space" || event.code === "Enter") {
				event.preventDefault();
				skipOrCollect();
			}
		};
		window.addEventListener("keydown", onKeyDown, { passive: false });
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [skipOrCollect]);

	const heading = !opened
		? "Opening Treasure..."
		: !finished
			? revealedEvolution
				? "Weapon Evolved!"
				: revealedCount >= 4
					? "Grand Jackpot!"
					: revealedCount >= 2
						? "Multi-Treasure!"
						: "Treasure Chest"
			: reveal.hasEvolution
				? reveal.tier === 5
					? "Mythic 5× Evolution Jackpot!"
					: reveal.tier === 3
						? "Triple Evolution Treasure!"
						: "Weapon Evolved!"
				: reveal.tier === 5
					? "5× Grand Jackpot!"
					: reveal.tier === 3
						? "3× Treasure Jackpot!"
						: "Treasure Chest";

	const useTwoColGrid = opened && revealedCount >= 4;
	const spinId = spinPool[spinTick % spinPool.length];

	return (
		<div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-2.5 backdrop-blur-[3px] @[560px]:p-4">
			<div
				className={`flex max-h-full w-full max-w-[27rem] flex-col overflow-y-auto rounded-2xl bg-[#12111b]/96 px-4 py-3 text-center shadow-[0_24px_80px_rgba(0,0,0,0.9)] ring-1 ring-inset transition-colors duration-300 ${
					revealedEvolution && opened
						? "ring-fuchsia-400/45"
						: revealedCount >= 4 && opened
							? "ring-amber-300/50"
							: "ring-amber-400/18"
				} @[560px]:px-5 @[560px]:py-3.5 [@media(max-height:460px)]:py-2`}
			>
				{/* Live 60fps Pixel-Art Sunburst & Coin Fountain Stage */}
				<div className="cursor-pointer" onClick={() => !finished && skipOrCollect()}>
					<ChestJackpotStage
						opened={opened}
						revealedCount={revealedCount}
						revealedEvolution={revealedEvolution}
						buildupProgress={buildupProgress}
					/>
				</div>

				{/* Header & Spoiler-Free Stars (only light up as rewards pop out!) */}
				<div className="mt-1 flex flex-col items-center">
					<h3
						className={`font-somerton text-lg uppercase tracking-[0.07em] @[560px]:text-xl [@media(max-height:460px)]:text-base ${
							opened && (revealedEvolution || revealedCount >= 4)
								? "text-amber-200"
								: "text-[#f5e7c4]"
						}`}
					>
						{heading}
					</h3>

					<div className="mt-0.5 flex min-h-[16px] flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-mono text-[11px]">
						{opened && revealedCount > 0 ? (
							<span className="tracking-widest text-amber-300">{"★".repeat(revealedCount)}</span>
						) : null}
						{finished ? (
							<span className="text-zinc-400">
								{reveal.healed > 0 ? `+${reveal.healed} HP · ` : ""}+{reveal.bonusScore} Score
								{reveal.bonusRerolls > 0 ? (
									<span className="ml-1.5 font-semibold text-amber-300">
										· +{reveal.bonusRerolls} Reroll
									</span>
								) : null}
							</span>
						) : (
							<span className="text-zinc-500">
								{opened ? "Tap or Space to skip" : "Unsealing treasure..."}
							</span>
						)}
					</div>
				</div>

				{/* Single Mystery Roulette while unopened -> Pop-In Rewards as they burst out! */}
				<div
					className={`mt-2.5 ${
						useTwoColGrid ? "grid grid-cols-2 gap-2" : "flex flex-col gap-2"
					} [@media(max-height:460px)]:mt-1.5 [@media(max-height:460px)]:gap-1.5`}
				>
					{!opened ? (
						<div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2 text-left ring-1 ring-inset ring-white/[0.05]">
							<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/30">
								<SkillPixelIcon id={spinId} className="h-6.5 w-6.5 opacity-85" />
							</div>
							<div className="min-w-0 flex-1">
								<span className="block truncate text-[13px] font-bold leading-tight text-zinc-400">
									{SKILL_DEFS[spinId].name}
								</span>
								<p className="mt-0.5 truncate font-mono text-[11px] leading-tight text-zinc-600">
									Rolling...
								</p>
							</div>
						</div>
					) : (
						revealedItems.map((item, idx) => {
							const isEvo = item.kind === "evolution";
							const isGold = item.kind === "gold";
							const spanFull = useTwoColGrid && idx === 0;

							return (
								<div
									key={`chest-slot-${idx}`}
									className={`animate-chest-pop flex items-center gap-2.5 rounded-xl px-3 py-2 text-left ${
										spanFull ? "col-span-2" : ""
									} ${
										isEvo
											? "bg-[#261129] ring-1 ring-inset ring-amber-300/55"
											: isGold
												? "bg-[#20190f] ring-1 ring-inset ring-amber-400/20"
												: "bg-[#181b28] ring-1 ring-inset ring-amber-300/12"
									}`}
								>
									<div
										className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/30"
										style={{
											backgroundImage: `radial-gradient(circle, ${item.accent}36 0%, transparent 72%)`,
										}}
									>
										{isGold || !item.skillId ? (
											<GoldGemPixelSprite className="h-6.5 w-6.5" />
										) : (
											<SkillPixelIcon
												id={item.skillId}
												evolved={Boolean(item.isEvolved)}
												className="h-6.5 w-6.5"
											/>
										)}
									</div>

									<div className="min-w-0 flex-1">
										<div className="flex items-center justify-between gap-2">
											<span
												className={`truncate text-[13px] font-bold leading-tight ${
													isEvo ? "text-amber-200" : "text-[#f5efe2]"
												}`}
											>
												{item.title}
											</span>
											{isEvo ? (
												<span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-fuchsia-300">
													EVOLVED
												</span>
											) : null}
										</div>
										<p
											className={`mt-0.5 truncate font-mono text-[11px] leading-tight ${
												isEvo ? "text-amber-300/90" : isGold ? "text-amber-300" : "text-emerald-300"
											}`}
										>
											{item.subtitle}
										</p>
									</div>
								</div>
							);
						})
					)}
				</div>

				{/* Skip / Collect Action Button */}
				<div className="mt-3 [@media(max-height:460px)]:mt-2">
					<button
						type="button"
						onClick={(e) => {
							e.currentTarget.blur();
							skipOrCollect();
						}}
						className={`inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] px-5 text-sm font-semibold leading-none transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] [@media(max-height:460px)]:h-8.5 ${
							finished
								? "bg-amber-400 text-[#16100a] hover:bg-amber-300"
								: "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]"
						}`}
					>
						<span>{finished ? "Collect" : "Skip Animation"}</span>
					</button>
				</div>
			</div>
		</div>
	);
}

function HeroEmblem() {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const atlas = getSurvivalAtlas();
		const sprite = atlas.hero.frames[0];
		ctx.clearRect(0, 0, c.width, c.height);
		ctx.imageSmoothingEnabled = false;
		const scale = 2;
		const dw = sprite.width * scale;
		const dh = sprite.height * scale;
		ctx.drawImage(
			sprite,
			Math.round((c.width - dw) * 0.5),
			Math.round((c.height - dh) * 0.5),
			dw,
			dh,
		);
	}, []);
	return (
		<div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-white/[0.04] [@media(max-height:460px)]:hidden">
			<canvas
				ref={ref}
				width={44}
				height={48}
				className="h-12 w-11 [image-rendering:pixelated]"
				aria-hidden="true"
			/>
		</div>
	);
}

function CategoryIcon({
	category,
	className = "h-3.5 w-3.5",
}: {
	category: "weapon" | "passive";
	className?: string;
}) {
	if (category === "weapon") {
		return (
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
				className={`shrink-0 ${className}`}
			>
				<path d="M9.5 17.5 21 6V3h-3L6.5 14.5" />
				<path d="M11 19 5 13" />
				<path d="m8 16-4 4" />
				<path d="m3 19 2 2" />
			</svg>
		);
	}
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={`shrink-0 ${className}`}
		>
			<path d="M12 21s7-3.5 7-9V5.5L12 3 5 5.5V12c0 5.5 7 9 7 9Z" />
		</svg>
	);
}

const SkillPixelIcon = memo(function SkillPixelIcon({
	id,
	evolved = false,
	className = "h-8 w-8",
}: {
	id: SkillId;
	evolved?: boolean;
	className?: string;
}) {
	const ref = useRef<HTMLCanvasElement | null>(null);
	useLayoutEffect(() => {
		const c = ref.current;
		if (!c) return;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const src = getSkillIconCanvas(id, evolved);
		ctx.clearRect(0, 0, c.width, c.height);
		if (!src) return;
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(src, 0, 0, c.width, c.height);
	}, [id, evolved]);
	return (
		<canvas
			ref={ref}
			width={16}
			height={16}
			aria-hidden="true"
			className={`shrink-0 [image-rendering:pixelated] ${className}`}
		/>
	);
});

export default function SurvivalShooter({ className = "" }: { className?: string }) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	const initialBest = useRef(loadBestScore());
	const engineRef = useRef<SurvivalSimEngine>(new SurvivalSimEngine(initialBest.current, "intro"));
	const viewportRef = useRef({ width: 640, height: 420, dpr: 1 });
	const soundRef = useRef(true);
	const keysRef = useRef<Set<string>>(new Set());
	const stickRef = useRef<TouchStickVisual & { pointerId: number }>({
		active: false,
		mode: "touch",
		pointerId: -1,
		originX: 0,
		originY: 0,
		curX: 0,
		curY: 0,
		maxRadius: 42,
	});

	const [soundOn, setSoundOn] = useState(true);
	const [hoveredChoiceId, setHoveredChoiceId] = useState<SkillId | null>(null);
	const [banishMode, setBanishMode] = useState(false);
	const [hud, setHud] = useState<HudSnapshot>(() => engineRef.current.snapshotHud());

	const syncHud = useCallback(() => {
		setHud(engineRef.current.snapshotHud());
	}, []);

	const callbacksRef = useRef<SimCallbacks>({});
	callbacksRef.current = {
		onAuraPulseSound: (evolved) => playAuraPulseSound(soundRef.current, evolved),
		onBanishSound: () => playBanishSound(soundRef.current),
		onBestScore: saveBestScore,
		onBoltSound: () => playBoltSound(soundRef.current),
		onBossHornSound: () => playBossHornSound(soundRef.current),
		onChestSound: () => playChestSound(soundRef.current),
		onCrossSound: (evolved) => playCrossSound(soundRef.current, evolved),
		onDaggerSound: (evolved) => playDaggerSound(soundRef.current, evolved),
		onDodgeSound: () => playDodgeSound(soundRef.current),
		onEliteAlertSound: () => playEliteAlertSound(soundRef.current),
		onEnemyDeathSound: (tier) => playEnemyDeathSound(soundRef.current, tier),
		onEnemyHitSound: (crit) => playEnemyHitSound(soundRef.current, crit),
		onEvolutionSound: () => playEvolutionSound(soundRef.current),
		onExplosionSound: (heavy) => playExplosionSound(soundRef.current, heavy),
		onFireballSound: () => playFireballSound(soundRef.current),
		onFlaskShatterSound: (evolved) => playFlaskShatterSound(soundRef.current, evolved),
		onGameOverSound: () => playGameOverSound(soundRef.current),
		onGemSound: (tier) => playGemSound(soundRef.current, tier),
		onHealSound: () => playHealSound(soundRef.current),
		onHurtSound: () => playHurtSound(soundRef.current),
		onLevelUpSound: () => playLevelUpSound(soundRef.current),
		onLightningSound: () => playLightningSound(soundRef.current),
		onMagnetSound: () => playMagnetSound(soundRef.current),
		onNovaSound: () => playNovaSound(soundRef.current),
		onRavenSound: (evolved) => playRavenSound(soundRef.current, evolved),
		onRelicSound: () => playRelicSound(soundRef.current),
		onRerollSound: () => playRerollSound(soundRef.current),
		onRicochetSound: () => playRicochetSound(soundRef.current),
		onSelectSkillSound: () => playSelectSkillSound(soundRef.current),
		onSkipSound: () => playSkipSound(soundRef.current),
		onThrowSound: () => playThrowSound(soundRef.current),
		onVictorySound: () => playVictorySound(soundRef.current),
		onWhipSound: () => playWhipSound(soundRef.current),
		onPhaseChange: () => {
			if (engineRef.current.state.phase === "gameover") {
				stickRef.current.active = false;
			}
			if (engineRef.current.state.phase !== "levelUp") {
				setBanishMode(false);
			}
			syncHud();
		},
	};

	const selectDraftChoice = useCallback((choice: DraftChoice) => {
		setHoveredChoiceId(null);
		setBanishMode(false);
		engineRef.current.selectDraftChoice(choice, callbacksRef.current);
	}, []);

	const banishDraftChoice = useCallback((choice: DraftChoice) => {
		if (choice.isEvolution) return;
		setHoveredChoiceId(null);
		setBanishMode(false);
		engineRef.current.banishDraftChoice(choice, callbacksRef.current);
	}, []);

	const rerollDraft = useCallback(() => {
		setHoveredChoiceId(null);
		setBanishMode(false);
		engineRef.current.rerollDraft(callbacksRef.current);
	}, []);

	const skipDraft = useCallback(() => {
		setHoveredChoiceId(null);
		setBanishMode(false);
		engineRef.current.skipDraft(callbacksRef.current);
	}, []);

	const collectChestReveal = useCallback(() => {
		engineRef.current.collectChestReveal(callbacksRef.current);
	}, []);

	const startNewRun = useCallback(() => {
		setBanishMode(false);
		setHoveredChoiceId(null);
		engineRef.current.startNewRun(viewportRef.current);
		stickRef.current.active = false;
		stickRef.current.pointerId = -1;
		playStartRunSound(soundRef.current);
		syncHud();
	}, [syncHud]);

	const resumeOrStart = useCallback(() => {
		const eng = engineRef.current;
		const s = eng.state;
		if (s.phase === "intro") {
			startNewRun();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			playPauseSound(soundRef.current, false);
			syncHud();
		} else if (s.phase === "victory") {
			s.endless = true;
			s.phase = "playing";
			playStartRunSound(soundRef.current);
			eng.showBanner("Endless Mode Engaged!", 2.2);
			syncHud();
		} else if (s.phase === "gameover") {
			startNewRun();
		}
	}, [startNewRun, syncHud]);

	const togglePause = useCallback(() => {
		const s = engineRef.current.state;
		if (s.phase === "playing") {
			s.phase = "paused";
			playPauseSound(soundRef.current, true);
			syncHud();
		} else if (s.phase === "paused") {
			s.phase = "playing";
			playPauseSound(soundRef.current, false);
			syncHud();
		}
	}, [syncHud]);

	const toggleSound = () => {
		soundRef.current = !soundRef.current;
		setSoundOn(soundRef.current);
	};

	// Sync high-DPI canvas buffer to stage
	useLayoutEffect(() => {
		const stage = stageRef.current;
		const canvas = canvasRef.current;
		if (!stage || !canvas) return;

		const syncSize = () => {
			const rect = stage.getBoundingClientRect();
			const cssW = Math.max(1, Math.floor(stage.clientWidth || rect.width));
			const cssH = Math.max(1, Math.floor(stage.clientHeight || rect.height));
			if (cssW < 2 || cssH < 2) return;

			const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
			const bufW = Math.round(cssW * dpr);
			const bufH = Math.round(cssH * dpr);
			if (canvas.width !== bufW || canvas.height !== bufH) {
				canvas.width = bufW;
				canvas.height = bufH;
			}
			canvas.style.width = "100%";
			canvas.style.height = "100%";
			viewportRef.current = { width: cssW, height: cssH, dpr };

			// Keep camera centered cleanly on player across resizes
			const s = engineRef.current.state;
			s.camX = s.player.x - cssW * 0.5;
			s.camY = s.player.y - cssH * 0.5;
		};

		syncSize();
		const rafId = window.requestAnimationFrame(syncSize);
		const t1 = window.setTimeout(syncSize, 90);
		const t2 = window.setTimeout(syncSize, 260);
		const observer = new ResizeObserver(syncSize);
		observer.observe(stage);
		window.addEventListener("resize", syncSize);
		window.addEventListener("orientationchange", syncSize);
		window.visualViewport?.addEventListener("resize", syncSize);

		return () => {
			window.cancelAnimationFrame(rafId);
			window.clearTimeout(t1);
			window.clearTimeout(t2);
			observer.disconnect();
			window.removeEventListener("resize", syncSize);
			window.removeEventListener("orientationchange", syncSize);
			window.visualViewport?.removeEventListener("resize", syncSize);
		};
	}, []);

	// Keyboard listeners (WASD / Arrows, 1/2/3 for Level-Up Draft, P/Esc Pause)
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(target.isContentEditable || target.closest("input, textarea, select, button, a"))
			) {
				return;
			}
			const code = event.code;
			const key = event.key.toLowerCase();
			keysRef.current.add(code);

			if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
				event.preventDefault();
			}

			const s = engineRef.current.state;
			if (s.phase === "levelUp") {
				if (code === "Escape" && banishMode) {
					setBanishMode(false);
					return;
				}
				if (key === "r") {
					rerollDraft();
					return;
				}
				if (key === "s") {
					skipDraft();
					return;
				}
				if (key === "b") {
					const hasBanishable = s.draftChoices.some((c) => !c.isEvolution);
					if (s.banishes > 0 && hasBanishable) {
						setBanishMode((prev) => !prev);
					}
					return;
				}
				const idx = key === "1" ? 0 : key === "2" ? 1 : key === "3" ? 2 : -1;
				if (idx >= 0 && s.draftChoices[idx]) {
					if (banishMode) {
						banishDraftChoice(s.draftChoices[idx]);
					} else {
						selectDraftChoice(s.draftChoices[idx]);
					}
				}
				return;
			}

			if (code === "Space" || code === "Enter") {
				if (s.phase === "intro" || s.phase === "gameover" || s.phase === "paused") {
					resumeOrStart();
				}
				return;
			}

			if (key === "p") {
				togglePause();
			}
		};

		const onKeyUp = (event: KeyboardEvent) => {
			keysRef.current.delete(event.code);
		};

		const onBlur = () => {
			keysRef.current.clear();
			stickRef.current.active = false;
			stickRef.current.pointerId = -1;
		};

		window.addEventListener("keydown", onKeyDown, { passive: false });
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, [
		banishDraftChoice,
		banishMode,
		rerollDraft,
		resumeOrStart,
		selectDraftChoice,
		skipDraft,
		togglePause,
	]);

	// Main 60fps Vampire-Survivors simulation & render loop
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d", { alpha: false });
		if (!ctx) return;

		let rafId = 0;
		let lastNow = performance.now();
		let lastHudPush = 0;
		let lastHudElapsed = -1;
		let lastHudHp = -1;
		let lastHudMaxHp = -1;
		let lastHudXp = -1;
		let lastHudXpNext = -1;
		let lastHudLevel = -1;
		let lastHudKills = -1;
		let lastHudScore = -1;
		let lastHudBossHp = -1;
		let lastHudBossMaxHp = -1;
		let lastHudBanner: string | null = null;
		let lastHudBuildVer = -1;
		let lastFrozenKey = "";

		const inputVec = { moveX: 0, moveY: 0 };
		const initEng = engineRef.current;
		const initState = initEng.state;
		const renderInput: RenderWorldInput = {
			ctx,
			width: viewportRef.current.width,
			height: viewportRef.current.height,
			dpr: viewportRef.current.dpr,
			clock: initState.clock,
			camX: initState.camX,
			camY: initState.camY,
			shakeX: 0,
			shakeY: 0,
			player: initState.player,
			magnetRadius: initEng.getMagnetRadius(),
			aura: initEng.getAuraVisualInfo(),
			enemies: initState.enemies,
			projectiles: initState.projectiles,
			whipSlashes: initState.whipSlashes,
			pools: initState.pools,
			hazards: initState.hazards,
			lightnings: initState.lightnings,
			novas: initState.novas,
			gems: initState.gems,
			pickups: initState.pickups,
			particles: initState.particles,
			scorches: initState.scorches,
			texts: initState.texts,
			blades: initEng.blades,
			ravens: initEng.ravens,
			stick: stickRef.current,
			activeBoss: initEng.spatial.activeBoss,
		};

		const renderLoop = (now: number) => {
			const dt = Math.min(MAX_DT, Math.max(0.001, (now - lastNow) / 1000));
			lastNow = now;

			const eng = engineRef.current;
			const s = eng.state;
			const vp = viewportRef.current;

			// When paused or inside a modal (levelUp / chest / victory / gameover), paint once and sleep
			// until resized or resumed — avoids burning 60fps GPU/CPU behind static overlays!
			const isAnimatedPhase = s.phase === "playing" || s.phase === "intro";
			if (!isAnimatedPhase) {
				const frozenKey = `${s.phase}|${vp.width}x${vp.height}@${vp.dpr}|${s.clock.toFixed(2)}`;
				if (frozenKey === lastFrozenKey) {
					rafId = window.requestAnimationFrame(renderLoop);
					return;
				}
				lastFrozenKey = frozenKey;
			} else {
				lastFrozenKey = "";
			}

			// Read keyboard + mouse/touch steering into reusable input vector
			if (s.phase === "playing") {
				const keys = keysRef.current;
				let moveX =
					(keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
					(keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
				let moveY =
					(keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
					(keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);

				const st = stickRef.current;
				if (st.active && moveX === 0 && moveY === 0) {
					if (st.mode === "mouse") {
						const heroScreenX = s.player.x - s.camX;
						const heroScreenY = s.player.y - s.camY;
						const dx = st.curX - heroScreenX;
						const dy = st.curY - heroScreenY;
						const d = Math.sqrt(dx * dx + dy * dy);
						if (d > 12) {
							const scale = clamp((d - 12) / 30, 0.25, 1);
							moveX = (dx / d) * scale;
							moveY = (dy / d) * scale;
						}
					} else {
						const dx = st.curX - st.originX;
						const dy = st.curY - st.originY;
						const d = Math.sqrt(dx * dx + dy * dy);
						if (d > 3) {
							const scale = Math.min(1, d / st.maxRadius);
							moveX = (dx / d) * scale;
							moveY = (dy / d) * scale;
						}
					}
				}

				inputVec.moveX = moveX;
				inputVec.moveY = moveY;
				eng.step(dt, inputVec, vp, callbacksRef.current);
			} else if (s.phase === "intro") {
				inputVec.moveX = 0;
				inputVec.moveY = 0;
				eng.step(dt, inputVec, vp, callbacksRef.current);
			}

			const curS = eng.state;
			const shakeX = curS.shakeTime > 0 ? (Math.random() - 0.5) * 2 * curS.shakeMag : 0;
			const shakeY = curS.shakeTime > 0 ? (Math.random() - 0.5) * 2 * curS.shakeMag : 0;

			renderInput.width = vp.width;
			renderInput.height = vp.height;
			renderInput.dpr = vp.dpr;
			renderInput.clock = curS.clock;
			renderInput.camX = curS.camX;
			renderInput.camY = curS.camY;
			renderInput.shakeX = shakeX;
			renderInput.shakeY = shakeY;
			renderInput.player = curS.player;
			renderInput.magnetRadius = eng.getMagnetRadius();
			renderInput.aura = eng.getAuraVisualInfo();
			renderInput.enemies = curS.enemies;
			renderInput.projectiles = curS.projectiles;
			renderInput.whipSlashes = curS.whipSlashes;
			renderInput.pools = curS.pools;
			renderInput.hazards = curS.hazards;
			renderInput.lightnings = curS.lightnings;
			renderInput.novas = curS.novas;
			renderInput.gems = curS.gems;
			renderInput.pickups = curS.pickups;
			renderInput.particles = curS.particles;
			renderInput.scorches = curS.scorches;
			renderInput.texts = curS.texts;
			renderInput.blades = eng.blades;
			renderInput.ravens = eng.ravens;
			renderInput.stick = stickRef.current;
			renderInput.activeBoss = eng.spatial.activeBoss;

			renderSurvivalWorld(renderInput);

			// Dirty-checked HUD sync ONLY during active gameplay (phase transitions sync immediately via onPhaseChange)
			if (curS.phase === "playing" && now - lastHudPush > 100) {
				lastHudPush = now;
				const p = curS.player;
				const boss = eng.spatial.activeBoss;
				const elSec = Math.floor(curS.elapsed);
				const hpCeil = Math.ceil(p.hp);
				const xpFloor = Math.floor(p.xp);
				const bossHp = boss && boss.hp > 0 ? Math.ceil(boss.hp) : 0;
				const bossMaxHp = boss && boss.hp > 0 ? boss.maxHp : 0;

				if (
					elSec !== lastHudElapsed ||
					hpCeil !== lastHudHp ||
					p.maxHp !== lastHudMaxHp ||
					xpFloor !== lastHudXp ||
					p.xpToNext !== lastHudXpNext ||
					p.level !== lastHudLevel ||
					p.kills !== lastHudKills ||
					p.score !== lastHudScore ||
					bossHp !== lastHudBossHp ||
					bossMaxHp !== lastHudBossMaxHp ||
					curS.banner !== lastHudBanner ||
					eng.hudBuildVersion !== lastHudBuildVer
				) {
					lastHudElapsed = elSec;
					lastHudHp = hpCeil;
					lastHudMaxHp = p.maxHp;
					lastHudXp = xpFloor;
					lastHudXpNext = p.xpToNext;
					lastHudLevel = p.level;
					lastHudKills = p.kills;
					lastHudScore = p.score;
					lastHudBossHp = bossHp;
					lastHudBossMaxHp = bossMaxHp;
					lastHudBanner = curS.banner;
					lastHudBuildVer = eng.hudBuildVersion;
					syncHud();
				}
			}

			rafId = window.requestAnimationFrame(renderLoop);
		};

		rafId = window.requestAnimationFrame(renderLoop);
		return () => window.cancelAnimationFrame(rafId);
	}, [syncHud]);

	// Responsive pointer movement:
	// - Mouse: hold left-click anywhere to steer smoothly toward the cursor
	// - Touch/Pen: floating virtual thumbstick that re-centers when pulled far so turning is instant
	const toLocal = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
		const rect = event.currentTarget.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (engineRef.current.state.phase !== "playing") return;
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const pos = toLocal(event);
		stickRef.current = {
			active: true,
			mode: event.pointerType === "mouse" ? "mouse" : "touch",
			pointerId: event.pointerId,
			originX: pos.x,
			originY: pos.y,
			curX: pos.x,
			curY: pos.y,
			maxRadius: 42,
		};
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const st = stickRef.current;
		if (!st.active || st.pointerId !== event.pointerId) return;
		const pos = toLocal(event);
		st.curX = pos.x;
		st.curY = pos.y;

		// Floating follow-stick for touch so reversing direction never lags behind an old origin
		if (st.mode === "touch") {
			const dx = st.curX - st.originX;
			const dy = st.curY - st.originY;
			const d = Math.sqrt(dx * dx + dy * dy);
			if (d > st.maxRadius) {
				st.originX = st.curX - (dx / d) * st.maxRadius;
				st.originY = st.curY - (dy / d) * st.maxRadius;
			}
		}
	};

	const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (stickRef.current.pointerId === event.pointerId) {
			stickRef.current.active = false;
			stickRef.current.pointerId = -1;
		}
	};

	const xpPct = clamp((hud.xp / Math.max(1, hud.xpToNext)) * 100, 0, 100);
	const hpLow = hud.maxHp > 0 && hud.hp / hud.maxHp <= 0.35;
	const ownedWeapons = WEAPON_IDS.filter((id) => (hud.skills[id] ?? 0) > 0);
	const ownedPassives = PASSIVE_IDS.filter((id) => (hud.skills[id] ?? 0) > 0);
	const ownedSkillEntries: Array<[SkillId, number]> = [
		...ownedWeapons.map((id): [SkillId, number] => [id, hud.skills[id] ?? 0]),
		...ownedPassives.map((id): [SkillId, number] => [id, hud.skills[id] ?? 0]),
	];
	const hoveredChoice = hoveredChoiceId
		? (hud.draftChoices.find((c) => c.id === hoveredChoiceId) ?? null)
		: null;
	const hoveredCategory = hoveredChoice ? SKILL_DEFS[hoveredChoice.id].category : null;
	const hasBanishableChoice = hud.draftChoices.some((c) => !c.isEvolution);
	const canBanish = hud.banishes > 0 && hasBanishableChoice;
	const levelMilestone = getLevelDraftMilestone(hud.level);
	const isRunActive = hud.phase !== "intro";
	const showModal =
		hud.phase === "intro" ||
		hud.phase === "paused" ||
		hud.phase === "victory" ||
		hud.phase === "gameover";

	const hudBtnClass =
		"inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] bg-white/[0.05] text-zinc-200 transition-colors hover:bg-white/[0.1] hover:text-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[640px]:h-9 @[640px]:w-9";

	return (
		<div
			className={`@container relative flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg text-wheat ${className}`}
		>
			{/* Full-width XP Progress Bar */}
			<div className="relative h-1.5 w-full shrink-0 overflow-hidden bg-darkBg">
				<div
					className="h-full bg-[#a99bff] transition-[width] duration-150"
					style={{ width: `${xpPct}%` }}
				/>
			</div>

			{/* Compact DevBlog Top HUD */}
			<div className="shrink-0 border-b border-white/[0.06] bg-lessDarkBg px-3 py-1.5 @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-2">
					{/* Left stats + inline owned skills on wide screens */}
					<div className="flex min-w-0 items-center gap-2.5 text-xs @[640px]:gap-3.5">
						<span className="inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-purpleContrast/20 px-2 font-mono text-[11px] font-semibold leading-none tabular-nums text-[#c8c0ff]">
							Lv {hud.level}
						</span>

						<span
							className={`inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums ${
								hpLow ? "text-rose-400" : "text-wheat"
							}`}
							title="Health"
						>
							<FaHeart
								className={`h-3 w-3 ${hpLow ? "text-rose-400" : "text-emerald-400"}`}
								aria-hidden="true"
							/>
							<span>
								{hud.hp}
								<span className="hidden text-zinc-500 @[420px]:inline">/{hud.maxHp}</span>
							</span>
						</span>

						<span className="shrink-0 font-mono text-xs font-medium tabular-nums text-wheat">
							{formatTimer(hud.elapsed)}
						</span>

						<span
							className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums text-zinc-300"
							title="Enemies defeated"
						>
							<FaSkull className="h-3 w-3 text-zinc-400" aria-hidden="true" />
							<span>{hud.kills}</span>
						</span>

						<span className="hidden shrink-0 items-baseline gap-1 text-xs text-zinc-400 @[520px]:inline-flex">
							<span>Score</span>
							<strong className="font-mono font-semibold tabular-nums text-wheat">
								{hud.score}
							</strong>
						</span>

						{isRunActive && ownedSkillEntries.length > 0 ? (
							<>
								<span
									aria-hidden="true"
									className="hidden h-4 w-px shrink-0 bg-zinc-800 @[780px]:inline-block"
								/>
								<div className="hidden min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] @[780px]:flex">
									{ownedSkillEntries.map(([id, lv]) => {
										const def = SKILL_DEFS[id];
										const isWeapon = def.category === "weapon";
										const isEvolved = isWeapon && Boolean(hud.evolved[id as WeaponId]);
										const label = isEvolved && def.evolution ? def.evolution.name : def.name;
										return (
											<span
												key={id}
												title={
													isEvolved
														? `${label} (Evolved)`
														: `${label} (${isWeapon ? "Weapon" : "Passive"}) Lv ${lv}`
												}
												className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat ${
													isEvolved
														? "bg-[#2a131c] ring-1 ring-inset ring-rose-400/55"
														: isWeapon
															? "bg-amber-500/[0.09]"
															: "bg-sky-400/[0.08]"
												}`}
											>
												<SkillPixelIcon id={id} evolved={isEvolved} className="h-4 w-4" />
												<span
													className={
														isEvolved
															? "text-rose-200"
															: lv >= def.maxLevel
																? "text-amber-300"
																: "text-wheat"
													}
												>
													{isEvolved ? "★" : lv}
												</span>
											</span>
										);
									})}
								</div>
							</>
						) : null}
					</div>

					{/* Right action controls */}
					<div className="flex shrink-0 items-center gap-1.5">
						<button
							type="button"
							onClick={(e) => {
								e.currentTarget.blur();
								toggleSound();
							}}
							aria-label={soundOn ? "Mute sound" : "Enable sound"}
							className={hudBtnClass}
						>
							{soundOn ? (
								<FaVolumeHigh className="h-3.5 w-3.5" aria-hidden="true" />
							) : (
								<FaVolumeXmark className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
							)}
						</button>

						{isRunActive ? (
							<>
								<button
									type="button"
									onClick={(e) => {
										e.currentTarget.blur();
										togglePause();
									}}
									disabled={
										hud.phase === "gameover" || hud.phase === "levelUp" || hud.phase === "chest"
									}
									aria-label={hud.phase === "paused" ? "Resume game" : "Pause game"}
									className={`${hudBtnClass} disabled:opacity-40`}
								>
									{hud.phase === "paused" ? (
										<FaPlay className="h-3 w-3" aria-hidden="true" />
									) : (
										<FaPause className="h-3 w-3" aria-hidden="true" />
									)}
								</button>

								<button
									type="button"
									onClick={(e) => {
										e.currentTarget.blur();
										startNewRun();
									}}
									aria-label="Restart run"
									className={hudBtnClass}
								>
									<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
								</button>
							</>
						) : null}
					</div>
				</div>
			</div>

			{/* Main Infinite Arena Stage */}
			<div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
				<canvas
					ref={canvasRef}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerEnd}
					onPointerCancel={handlePointerEnd}
					aria-label="Survival Shooter arena"
					className="block h-full w-full cursor-default touch-none"
				/>

				{/* Dedicated Slim Boss HP Bar (solid dark backing avoids per-frame GPU backdrop-blur over 60fps canvas) */}
				{hud.bossName && hud.bossMaxHp > 0 && hud.phase === "playing" ? (
					<div className="pointer-events-none absolute inset-x-4 top-2.5 flex justify-center">
						<div className="w-full max-w-sm rounded-xl bg-[#11121a]/95 px-3 py-1.5 shadow-xl ring-1 ring-inset ring-rose-500/35">
							<div className="mb-1 flex items-center justify-between text-xs font-semibold text-wheat">
								<span className="inline-flex items-center gap-1.5">
									<FaCrown className="h-3 w-3 text-rose-400" aria-hidden="true" />
									<span>{hud.bossName}</span>
								</span>
								<span className="font-mono text-[11px] tabular-nums text-zinc-300">
									{hud.bossHp}/{hud.bossMaxHp}
								</span>
							</div>
							<div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
								<div
									className="h-full bg-rose-500 transition-[width] duration-100"
									style={{
										width: `${clamp((hud.bossHp / hud.bossMaxHp) * 100, 0, 100)}%`,
									}}
								/>
							</div>
						</div>
					</div>
				) : null}

				{/* Event Banner */}
				{hud.banner && hud.phase === "playing" ? (
					<div
						className={`pointer-events-none absolute inset-x-4 flex justify-center ${
							hud.bossName ? "top-16" : "top-3"
						}`}
					>
						<span className="inline-flex min-h-7 items-center justify-center rounded-lg bg-[#11121a]/94 px-3 py-1 text-center text-xs font-medium leading-none text-wheat shadow-lg ring-1 ring-inset ring-white/[0.08]">
							{hud.banner}
						</span>
					</div>
				) : null}

				{/* Streamlined Level-Up Draft Screen (Zero Scroll on Mobile & Desktop, Tonal Hierarchy) */}
				{hud.phase === "levelUp" && hud.draftChoices.length > 0 ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-black/74 p-2 backdrop-blur-[3px] @[560px]:p-4">
						<div className="flex max-h-full w-full max-w-[35rem] flex-col overflow-y-auto rounded-2xl bg-[#12131b]/96 px-3 py-3 shadow-[0_24px_70px_rgba(0,0,0,0.85)] ring-1 ring-inset ring-white/[0.07] @[560px]:px-5 @[560px]:py-4 [@media(max-height:460px)]:px-2.5 [@media(max-height:460px)]:py-2">
							{/* Header */}
							<div className="flex items-baseline justify-between gap-2 pb-2 [@media(max-height:460px)]:pb-1">
								<div className="flex min-w-0 items-baseline gap-2.5">
									<h3
										className={`font-somerton text-lg uppercase tracking-[0.07em] @[560px]:text-xl [@media(max-height:460px)]:text-base ${
											banishMode ? "text-rose-300" : "text-[#f5e7c4]"
										}`}
									>
										{banishMode ? "Banish Skill" : "Level Up"}
									</h3>
									<span className="font-mono text-xs font-bold tabular-nums text-amber-300">
										Lv {hud.level}
									</span>
									{banishMode ? (
										<span className="truncate text-[11px] text-rose-300/90">
											Pick a card to remove for this run
										</span>
									) : levelMilestone ? (
										<span
											className={`font-mono text-[11px] font-semibold ${
												levelMilestone === "reroll"
													? "text-amber-300"
													: levelMilestone === "banish"
														? "text-rose-300"
														: "text-sky-300"
											}`}
										>
											+1{" "}
											{levelMilestone === "reroll"
												? "Reroll"
												: levelMilestone === "banish"
													? "Banish"
													: "Skip"}{" "}
											earned!
										</span>
									) : hud.level > 1 ? (
										<span
											title={`Innate Level Bonus: +${getPlayerLevelBonuses(hud.level).bonusMaxHp} Max HP, +${getPlayerLevelBonuses(hud.level).mightBonusPct}% Might`}
											className="hidden font-mono text-[11px] text-emerald-300/80 @[460px]:inline"
										>
											+{HP_PER_LEVEL} HP · +{hud.level <= 30 ? MIGHT_PCT_PER_LEVEL : 0.75}% Might
										</span>
									) : null}
								</div>
								<span className="hidden shrink-0 text-[11px] text-zinc-500 @[560px]:inline">
									{banishMode ? "1–3 banish · Esc cancel" : "1–3 pick · R / B / S"}
								</span>
							</div>

							{/* Loadout Bar (Minimal Sword & Shield Category Glyphs + 5 Weapon & 5+ Passive Slots) */}
							<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-y border-white/[0.06] py-2 [@media(max-height:460px)]:hidden">
								{/* Weapons slot strip */}
								<div className="flex items-center gap-1.5 @[520px]:gap-2">
									<span title="Weapons" className="inline-flex items-center text-amber-300/75">
										<CategoryIcon category="weapon" className="h-3.5 w-3.5" />
									</span>
									<div className="flex items-center gap-1">
										{Array.from(
											{ length: Math.max(MAX_WEAPON_SLOTS, ownedWeapons.length) },
											(_, slotIdx) => {
												const skillId = ownedWeapons[slotIdx];
												const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
												const isEvolved = skillId ? Boolean(hud.evolved[skillId]) : false;
												const readyToEvolve =
													skillId != null && canEvolveWeapon(skillId, hud.skills, hud.evolved);
												const isMatchedOwned = skillId != null && hoveredChoice?.id === skillId;
												const isSynergyMatch =
													skillId != null && hoveredChoice?.synergyId === skillId;
												const isNextOpenSlot =
													skillId == null &&
													hoveredChoice?.isNew &&
													hoveredCategory === "weapon" &&
													slotIdx === ownedWeapons.length;
												return (
													<div
														key={`w-slot-${slotIdx}`}
														title={
															skillId
																? isEvolved && SKILL_DEFS[skillId].evolution
																	? `${SKILL_DEFS[skillId].evolution.name} (Evolved)`
																	: readyToEvolve
																		? `${SKILL_DEFS[skillId].name} Lv ${lv} · Open a Treasure Chest to Evolve!`
																		: `${SKILL_DEFS[skillId].name} Lv ${lv}`
																: "Empty weapon slot"
														}
														className={`relative flex h-6.5 w-6.5 items-center justify-center rounded-md transition-all @[560px]:h-7.5 @[560px]:w-7.5 ${
															skillId
																? isMatchedOwned
																	? "bg-amber-400/20 ring-1 ring-amber-300/80"
																	: isSynergyMatch
																		? "bg-emerald-400/18 ring-1 ring-emerald-300/75"
																		: isEvolved
																			? "bg-rose-500/20 ring-1 ring-rose-400/55"
																			: readyToEvolve
																				? "bg-amber-400/18 ring-1 ring-amber-300/70"
																				: "bg-amber-500/[0.11]"
																: isNextOpenSlot
																	? "bg-amber-500/12 ring-1 ring-dashed ring-amber-400/60"
																	: "bg-white/[0.035]"
														}`}
													>
														{skillId ? (
															<>
																<SkillPixelIcon
																	id={skillId}
																	evolved={isEvolved}
																	className="h-4.5 w-4.5 @[560px]:h-5 @[560px]:w-5"
																/>
																<span
																	className={`absolute -right-0.5 -bottom-0.5 inline-flex h-3 min-w-3 items-center justify-center rounded-[3px] px-0.5 font-mono text-[8px] font-bold leading-none ${
																		isEvolved
																			? "bg-rose-400 text-[#18070c]"
																			: lv >= 5
																				? "bg-amber-400 text-[#14100a]"
																				: "bg-[#0d0e15] text-amber-200"
																	}`}
																>
																	{isEvolved ? "★" : lv}
																</span>
															</>
														) : null}
													</div>
												);
											},
										)}
									</div>
								</div>

								{/* Passives slot strip (expands automatically beyond base limit when claiming floating map relics) */}
								<div className="flex items-center gap-1.5 @[520px]:gap-2">
									<span title="Passives" className="inline-flex items-center text-sky-300/75">
										<CategoryIcon category="passive" className="h-3.5 w-3.5" />
									</span>
									<div className="flex flex-wrap items-center gap-1">
										{Array.from(
											{ length: Math.max(MAX_PASSIVE_SLOTS, ownedPassives.length) },
											(_, slotIdx) => {
												const skillId = ownedPassives[slotIdx];
												const lv = skillId ? (hud.skills[skillId] ?? 0) : 0;
												const isBonusSlot = slotIdx >= MAX_PASSIVE_SLOTS;
												const isMatchedOwned = skillId != null && hoveredChoice?.id === skillId;
												const isSynergyMatch =
													skillId != null && hoveredChoice?.synergyId === skillId;
												const isNextOpenSlot =
													skillId == null &&
													hoveredChoice?.isNew &&
													hoveredCategory === "passive" &&
													slotIdx === ownedPassives.length;
												return (
													<div
														key={`p-slot-${slotIdx}`}
														title={
															skillId
																? isBonusSlot
																	? `${SKILL_DEFS[skillId].name} Lv ${lv} (Bonus Map Relic)`
																	: `${SKILL_DEFS[skillId].name} Lv ${lv}`
																: "Empty passive slot"
														}
														className={`relative flex h-6.5 w-6.5 items-center justify-center rounded-md transition-all @[560px]:h-7.5 @[560px]:w-7.5 ${
															skillId
																? isMatchedOwned
																	? "bg-sky-400/20 ring-1 ring-sky-300/80"
																	: isSynergyMatch
																		? "bg-emerald-400/18 ring-1 ring-emerald-300/75"
																		: isBonusSlot
																			? "bg-emerald-400/[0.13] ring-1 ring-emerald-300/35"
																			: "bg-sky-400/[0.11]"
																: isNextOpenSlot
																	? "bg-sky-400/12 ring-1 ring-dashed ring-sky-400/60"
																	: "bg-white/[0.035]"
														}`}
													>
														{skillId ? (
															<>
																<SkillPixelIcon
																	id={skillId}
																	className="h-4.5 w-4.5 @[560px]:h-5 @[560px]:w-5"
																/>
																<span
																	className={`absolute -right-0.5 -bottom-0.5 inline-flex h-3 min-w-3 items-center justify-center rounded-[3px] px-0.5 font-mono text-[8px] font-bold leading-none ${
																		lv >= 5
																			? "bg-amber-400 text-[#14100a]"
																			: "bg-[#0d0e15] text-sky-200"
																	}`}
																>
																	{lv}
																</span>
															</>
														) : null}
													</div>
												);
											},
										)}
									</div>
								</div>
							</div>

							{/* 3 Clean Tonal Upgrade Rows — Zero Pill-Soup, Zero Awkward Wrapping */}
							<div className="mt-2.5 flex flex-col gap-2 @[560px]:mt-3 @[560px]:gap-2.5 [@media(max-height:460px)]:mt-1.5 [@media(max-height:460px)]:gap-1.5">
								{hud.draftChoices.map((choice, idx) => {
									const def = SKILL_DEFS[choice.id];
									const synergyDef = SKILL_DEFS[choice.synergyId];
									const isWeapon = def.category === "weapon";
									const isEvo = choice.isEvolution;
									const isBanishTarget = banishMode && !isEvo;
									const isBanishBlocked = banishMode && isEvo;
									const levelText = isBanishTarget
										? "BANISH"
										: isEvo
											? "EVOLVE"
											: choice.isNew
												? "NEW"
												: choice.isMax
													? `${choice.currentLevel}→MAX`
													: `${choice.currentLevel}→${choice.nextLevel}`;
									const glowColor = isEvo && def.evolution ? def.evolution.color : def.color;

									// 3-state smart evolution synergy visibility:
									// 1. Owned partner -> high-emphasis emerald highlight!
									// 2. Partner still obtainable (slot open & not banished, OR floating as a map relic!) -> quiet hint
									// 3. Partner locked out (slots full without it and not on map, or banished) -> hidden!
									const partnerSlotsFull =
										synergyDef.category === "weapon"
											? ownedWeapons.length >= MAX_WEAPON_SLOTS
											: ownedPassives.length >= MAX_PASSIVE_SLOTS;
									const partnerOnMap =
										synergyDef.category === "passive" &&
										hud.mapPassives.includes(choice.synergyId as PassiveId);
									const partnerBanned = Boolean(hud.banned[choice.synergyId]);
									const showSynergy =
										!isEvo &&
										(choice.synergyOwned || partnerOnMap || (!partnerSlotsFull && !partnerBanned));

									return (
										<button
											key={`${choice.id}-${isEvo ? "evo" : choice.nextLevel}`}
											type="button"
											data-draft-card="true"
											disabled={isBanishBlocked}
											onClick={() =>
												banishMode ? banishDraftChoice(choice) : selectDraftChoice(choice)
											}
											onPointerEnter={(e) => {
												if (e.pointerType !== "touch") {
													setHoveredChoiceId(choice.id);
												}
											}}
											onPointerLeave={(e) => {
												if (e.pointerType !== "touch") {
													setHoveredChoiceId((cur) => (cur === choice.id ? null : cur));
												}
											}}
											onFocus={() => setHoveredChoiceId(choice.id)}
											onBlur={() => setHoveredChoiceId((cur) => (cur === choice.id ? null : cur))}
											className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] @[560px]:gap-3.5 @[560px]:px-3.5 @[560px]:py-3 [@media(max-height:460px)]:gap-2.5 [@media(max-height:460px)]:py-2 ${
												isBanishBlocked
													? "cursor-not-allowed bg-[#1b1218] opacity-45 ring-1 ring-inset ring-white/[0.04]"
													: isBanishTarget
														? "cursor-pointer bg-[#261119] ring-1 ring-inset ring-rose-400/35 hover:bg-[#331621] hover:ring-rose-400/60 active:scale-[0.99]"
														: isEvo
															? "cursor-pointer bg-[#26121c] ring-1 ring-inset ring-rose-400/40 hover:bg-[#321725] hover:ring-amber-300/65 active:scale-[0.99]"
															: isWeapon
																? "cursor-pointer bg-[#1b1712] ring-1 ring-inset ring-amber-300/[0.08] hover:bg-[#251f17] hover:ring-amber-300/[0.22] active:scale-[0.99]"
																: "cursor-pointer bg-[#121824] ring-1 ring-inset ring-sky-300/[0.09] hover:bg-[#172133] hover:ring-sky-300/[0.24] active:scale-[0.99]"
											}`}
										>
											{/* Left Column: Pixel Icon Tile + Progression Flair Underneath */}
											<div className="relative flex shrink-0 flex-col items-center gap-1">
												<div
													className={`flex h-11 w-11 items-center justify-center rounded-lg @[560px]:h-12 @[560px]:w-12 [@media(max-height:460px)]:h-9 [@media(max-height:460px)]:w-9 ${
														isEvo ? "bg-[#1a0b14]" : "bg-black/30"
													}`}
													style={{
														backgroundImage: `radial-gradient(circle at 50% 45%, ${glowColor}32 0%, transparent 72%)`,
													}}
												>
													<SkillPixelIcon
														id={choice.id}
														evolved={isEvo}
														className="h-8 w-8 @[560px]:h-9 @[560px]:w-9 [@media(max-height:460px)]:h-6.5 [@media(max-height:460px)]:w-6.5"
													/>
												</div>
												<span className="absolute -top-1.5 -left-1.5 hidden h-4.5 w-4.5 items-center justify-center rounded bg-[#0c0d14] font-mono text-[10px] font-bold text-zinc-400 ring-1 ring-white/10 @[560px]:inline-flex">
													{idx + 1}
												</span>
												<span
													className={`whitespace-nowrap font-mono text-[10px] font-bold leading-none ${
														isBanishTarget
															? "text-rose-300"
															: isEvo
																? "text-amber-200"
																: choice.isNew
																	? "text-amber-300"
																	: choice.isMax
																		? "text-amber-200"
																		: "text-[#c8c0ff]"
													}`}
												>
													{levelText}
												</span>
												{!isEvo && !choice.isNew ? (
													<div
														aria-label={`Level ${choice.nextLevel} of ${def.maxLevel}`}
														className="flex items-center gap-0.5 [@media(max-height:460px)]:hidden"
													>
														{Array.from({ length: def.maxLevel }, (_, pIdx) => {
															const step = pIdx + 1;
															const isOwned = step <= choice.currentLevel;
															const isNext = step === choice.nextLevel;
															return (
																<span
																	key={step}
																	className={`h-1 w-1.5 rounded-[1px] ${
																		isOwned
																			? isWeapon
																				? "bg-amber-400"
																				: "bg-sky-400"
																			: isNext
																				? "bg-emerald-300"
																				: "bg-white/12"
																	}`}
																/>
															);
														})}
													</div>
												) : null}
											</div>

											{/* Clean 3-Line Content Block (Uniform Height — Stats Never Collide With Synergy) */}
											<div className="min-w-0 flex-1">
												{/* Row 1: Title on left, Smart 3-State Evolution Synergy on top-right */}
												<div className="flex items-center justify-between gap-2">
													<div className="flex min-w-0 items-baseline gap-2">
														<span
															className={`truncate text-[14px] font-bold leading-tight @[560px]:text-[15px] ${
																isEvo ? "text-amber-200" : "text-[#f5efe2]"
															}`}
														>
															{choice.title}
														</span>
														<span
															className={`hidden shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] @[520px]:inline ${
																isEvo
																	? "text-rose-300"
																	: isWeapon
																		? "text-amber-300/80"
																		: "text-sky-300/80"
															}`}
														>
															{isEvo ? "Evolution" : isWeapon ? "Weapon" : "Passive"}
														</span>
													</div>

													{isEvo ? (
														<span className="shrink-0 font-mono text-[10px] text-rose-300/85">
															from {def.name}
														</span>
													) : showSynergy ? (
														<span
															title={
																choice.synergyOwned
																	? `Pairs with your owned ${synergyDef.name} to evolve via Treasure Chest`
																	: `Pairs with ${synergyDef.name} to evolve via Treasure Chest`
															}
															className={`inline-flex shrink-0 items-center gap-1 rounded-md text-[10px] leading-none ${
																choice.synergyOwned
																	? "bg-emerald-400/[0.14] px-1.5 py-1 font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/28"
																	: "text-zinc-500"
															}`}
														>
															<SkillPixelIcon id={choice.synergyId} className="h-3.5 w-3.5" />
															<span className="max-w-[96px] truncate @[420px]:max-w-none">
																{synergyDef.name}
															</span>
															{choice.synergyOwned ? (
																<span className="text-amber-300" aria-hidden="true">
																	★
																</span>
															) : null}
														</span>
													) : null}
												</div>

												{/* Row 2: Concise Summary */}
												<p className="mt-1 line-clamp-2 text-[12px] leading-snug text-zinc-400 [@media(max-height:460px)]:hidden">
													{choice.summary}
												</p>

												{/* Row 3: Dedicated Clean Inline Stat Deltas */}
												<div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight [@media(max-height:460px)]:mt-1">
													{choice.stats.map((st, sIdx) => (
														<span
															key={`${st.label}-${st.value}`}
															className="inline-flex items-center gap-1"
														>
															{sIdx > 0 ? (
																<span aria-hidden="true" className="mr-0.5 text-zinc-600">
																	·
																</span>
															) : null}
															<span className="text-zinc-400">{st.label}</span>
															{st.before ? (
																<>
																	<span className="font-mono text-zinc-500">{st.before}</span>
																	<span aria-hidden="true" className="text-zinc-600">
																		→
																	</span>
																</>
															) : null}
															<span
																className={`font-mono font-semibold ${
																	isEvo ? "text-amber-200" : "text-emerald-300"
																}`}
															>
																{st.value}
															</span>
														</span>
													))}
												</div>
											</div>
										</button>
									);
								})}
							</div>

							{/* Compact Draft Control Strip (Reroll · Banish · Skip) */}
							<div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5 @[560px]:mt-3 @[560px]:pt-3 [@media(max-height:460px)]:mt-1.5 [@media(max-height:460px)]:pt-1.5">
								<button
									type="button"
									disabled={!hud.canReroll}
									onClick={(e) => {
										e.currentTarget.blur();
										rerollDraft();
									}}
									title={
										hud.rerolls <= 0
											? "No rerolls left (defeat a Boss for +1)"
											: !hud.canReroll
												? "No other upgrades available to reroll"
												: "Draw fresh choices (R)"
									}
									className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/[0.045] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-amber-400/[0.14] hover:text-amber-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white/[0.045] disabled:hover:text-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] [@media(max-height:460px)]:h-7.5"
								>
									<FaArrowsRotate
										className="h-3 w-3 shrink-0 text-amber-300/90"
										aria-hidden="true"
									/>
									<span>Reroll</span>
									<span className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
										{hud.rerolls}
									</span>
								</button>

								<button
									type="button"
									disabled={!canBanish && !banishMode}
									aria-pressed={banishMode}
									onClick={(e) => {
										e.currentTarget.blur();
										setBanishMode((prev) => !prev);
									}}
									title={
										banishMode
											? "Cancel banish mode (Esc)"
											: hud.banishes <= 0
												? "No banishes left"
												: !hasBanishableChoice
													? "Evolutions cannot be banished"
													: "Permanently remove a skill from this run (B)"
									}
									className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] [@media(max-height:460px)]:h-7.5 ${
										banishMode
											? "bg-rose-500/24 text-rose-200 ring-1 ring-inset ring-rose-400/60 hover:bg-rose-500/32"
											: "bg-white/[0.045] text-zinc-200 hover:bg-rose-500/[0.15] hover:text-rose-200 disabled:hover:bg-white/[0.045] disabled:hover:text-zinc-200"
									}`}
								>
									<FaBan className="h-3 w-3 shrink-0 text-rose-400" aria-hidden="true" />
									<span>{banishMode ? "Cancel" : "Banish"}</span>
									<span className="font-mono text-[11px] font-bold tabular-nums text-rose-300">
										{hud.banishes}
									</span>
								</button>

								<button
									type="button"
									disabled={hud.skips <= 0}
									onClick={(e) => {
										e.currentTarget.blur();
										skipDraft();
									}}
									title={
										hud.skips <= 0
											? "No skips left"
											: "Skip this draft for +20% next-level XP & +8 HP (S)"
									}
									className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/[0.045] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-sky-400/[0.14] hover:text-sky-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white/[0.045] disabled:hover:text-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff] [@media(max-height:460px)]:h-7.5"
								>
									<FaForwardStep className="h-3 w-3 shrink-0 text-sky-300/90" aria-hidden="true" />
									<span>Skip</span>
									<span className="font-mono text-[11px] font-bold tabular-nums text-sky-300">
										{hud.skips}
									</span>
								</button>
							</div>
						</div>
					</div>
				) : null}

				{/* Vampire Survivors–Style Treasure Chest Gamble / Evolution Reveal Modal */}
				{hud.phase === "chest" && hud.chestReveal ? (
					<ChestGambleModal
						key={hud.chestReveal.id}
						reveal={hud.chestReveal}
						ownedPool={ownedSkillEntries.map(([id]) => id)}
						soundEnabled={soundOn}
						onCollect={collectChestReveal}
					/>
				) : null}

				{/* Start / Pause / Victory / Game Over Modal */}
				{showModal ? (
					<div className="absolute inset-0 z-30 flex items-center justify-center bg-darkBg/68 p-3 backdrop-blur-[2px]">
						<div className="flex max-h-full w-full max-w-sm flex-col overflow-y-auto rounded-2xl bg-[#14151e]/96 p-5 text-center shadow-2xl shadow-black/75 ring-1 ring-inset ring-white/[0.07] [@media(max-height:460px)]:max-w-md [@media(max-height:460px)]:p-3.5">
							{hud.phase === "intro" ? <HeroEmblem /> : null}

							<h3 className="font-somerton text-2xl uppercase tracking-[0.06em] text-wheat [@media(max-height:460px)]:text-lg">
								{hud.phase === "intro"
									? "Survival Shooter"
									: hud.phase === "paused"
										? "Paused"
										: hud.phase === "victory"
											? "Sanctuary Cleared"
											: "Game Over"}
							</h3>

							{hud.phase === "intro" ? (
								<>
									<p className="mt-2 text-xs leading-relaxed text-zinc-400 [@media(max-height:460px)]:hidden">
										Start each run with a random weapon. Weapons fire automatically — dodge incoming
										waves, evolve your build, and defeat the Dread Warden.
									</p>
									{hud.bestScore > 0 ? (
										<p className="mt-2.5 font-mono text-xs tabular-nums text-[#a99bff]">
											Best score {hud.bestScore}
										</p>
									) : null}
								</>
							) : (
								<>
									<div className="mt-3.5 grid grid-cols-3 gap-2">
										<div className="rounded-[10px] bg-white/[0.04] px-2 py-2">
											<div className="text-[11px] text-zinc-400">Score</div>
											<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
												{hud.score}
											</div>
										</div>
										<div className="rounded-[10px] bg-white/[0.04] px-2 py-2">
											<div className="text-[11px] text-zinc-400">Time</div>
											<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
												{formatTimer(hud.elapsed)}
											</div>
										</div>
										<div className="rounded-[10px] bg-white/[0.04] px-2 py-2">
											<div className="text-[11px] text-zinc-400">Kills</div>
											<div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-wheat">
												{hud.kills}
											</div>
										</div>
									</div>

									{ownedSkillEntries.length > 0 ? (
										<div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 [@media(max-height:460px)]:hidden">
											{ownedSkillEntries.map(([id, lv]) => {
												const def = SKILL_DEFS[id];
												const isWeapon = def.category === "weapon";
												const isEvolved = isWeapon && Boolean(hud.evolved[id as WeaponId]);
												const label = isEvolved && def.evolution ? def.evolution.name : def.name;
												return (
													<span
														key={id}
														title={isEvolved ? `${label} (Evolved)` : `${label} Lv ${lv}`}
														className={`inline-flex h-7 items-center gap-1 rounded-lg px-1.5 font-mono text-[11px] font-semibold leading-none text-wheat ${
															isEvolved
																? "bg-[#2a131c] ring-1 ring-inset ring-rose-400/55"
																: isWeapon
																	? "bg-amber-500/[0.11]"
																	: "bg-sky-400/[0.1]"
														}`}
													>
														<SkillPixelIcon id={id} evolved={isEvolved} className="h-4 w-4" />
														<span
															className={
																isEvolved
																	? "text-rose-200"
																	: lv >= def.maxLevel
																		? "text-amber-300"
																		: "text-wheat"
															}
														>
															{isEvolved ? "★" : lv}
														</span>
													</span>
												);
											})}
										</div>
									) : null}
								</>
							)}

							<div className="mt-4 flex items-center justify-center gap-2 [@media(max-height:460px)]:mt-3">
								<button
									type="button"
									onClick={resumeOrStart}
									className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-purpleContrast px-5 text-sm font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
								>
									<FaPlay className="h-3.5 w-3.5" aria-hidden="true" />
									<span>
										{hud.phase === "intro"
											? "Start Run"
											: hud.phase === "paused"
												? "Resume"
												: hud.phase === "victory"
													? "Continue Endless"
													: "Play Again"}
									</span>
								</button>

								{hud.phase === "paused" || hud.phase === "victory" ? (
									<button
										type="button"
										onClick={startNewRun}
										className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-white/[0.06] px-4 text-sm font-medium leading-none text-wheat transition-colors hover:bg-white/[0.11] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]"
									>
										<FaRotateRight className="h-3.5 w-3.5" aria-hidden="true" />
										<span>New Run</span>
									</button>
								) : null}
							</div>

							<p className="mt-3 text-[11px] leading-snug text-zinc-500 [@media(max-height:460px)]:hidden">
								<span className="hidden @[760px]:inline">
									<span className="font-mono text-zinc-400">WASD / Arrows</span> or hold click to
									steer · <span className="font-mono text-zinc-400">1–3</span> choose upgrade
								</span>
								<span className="@[760px]:hidden">Touch &amp; slide anywhere to move</span>
							</p>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}
