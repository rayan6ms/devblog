import {
	COIN_RADIUS,
	GROUND_HEIGHT,
	GROUND_STRIPE_PERIOD,
	PIPE_CAP_HEIGHT,
	PIPE_CAP_OVERHANG,
	PIPE_WIDTH,
	PLAY_HEIGHT,
	WORLD_HEIGHT,
	clamp,
	wrapOffset,
} from "./engine";
import { BIRD_SKINS, type SkyPalette, sampleSkyPalette } from "./palettes";
import type { CollectibleState, Layout, PipeState, RuntimeState, WindCurrentState } from "./types";

const UI_FONT_FAMILY = '"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, sans-serif';

function hash01(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
	return x - Math.floor(x);
}

function drawRoundedRectPath(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
): void {
	const radius = Math.min(r, w * 0.5, h * 0.5);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.lineTo(x + w - radius, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
	ctx.lineTo(x + w, y + h - radius);
	ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
	ctx.lineTo(x + radius, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
	ctx.lineTo(x, y + radius);
	ctx.quadraticCurveTo(x, y, x + radius, y);
	ctx.closePath();
}

function drawSkyAndCelestial(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	palette: SkyPalette,
	state: RuntimeState,
): void {
	const skyGrad = ctx.createLinearGradient(0, 0, 0, PLAY_HEIGHT);
	skyGrad.addColorStop(0, palette.skyStops[0]);
	skyGrad.addColorStop(0.38, palette.skyStops[1]);
	skyGrad.addColorStop(0.76, palette.skyStops[2]);
	skyGrad.addColorStop(1, palette.skyStops[3]);
	ctx.fillStyle = skyGrad;
	ctx.fillRect(0, 0, viewWidth, PLAY_HEIGHT + 2);

	// Soft horizon atmospheric haze right above the distant ridges
	const hazeGrad = ctx.createLinearGradient(0, PLAY_HEIGHT - 220, 0, PLAY_HEIGHT);
	hazeGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
	hazeGrad.addColorStop(0.68, palette.horizonHaze);
	hazeGrad.addColorStop(1, palette.horizonHaze);
	ctx.save();
	ctx.globalAlpha = 0.22;
	ctx.fillStyle = hazeGrad;
	ctx.fillRect(0, PLAY_HEIGHT - 220, viewWidth, 222);
	ctx.restore();

	// Twinkling stars at dusk & night (seamlessly tiled across arbitrary viewport width)
	if (palette.starAlpha > 0.02) {
		const tileW = 360;
		const tiles = Math.ceil(viewWidth / tileW) + 1;
		ctx.save();
		for (let t = 0; t < tiles; t += 1) {
			const baseX = t * tileW;
			for (let i = 0; i < 18; i += 1) {
				const seed = t * 53 + i * 17 + 7;
				const sx = baseX + hash01(seed) * tileW;
				if (sx > viewWidth + 4) continue;
				const sy = 16 + hash01(seed + 1) * (PLAY_HEIGHT * 0.52);
				const twinkle =
					0.52 + 0.48 * Math.sin(state.floatTime * (1.7 + hash01(seed + 2) * 2.3) + seed);
				const fadeByHeight = clamp(1 - sy / (PLAY_HEIGHT * 0.56), 0.12, 1);
				const alpha = palette.starAlpha * twinkle * fadeByHeight;
				const size = 0.95 + hash01(seed + 3) * 1.45;

				ctx.globalAlpha = alpha;
				ctx.fillStyle = i % 5 === 0 ? "#fef3c7" : "#f8fafc";
				ctx.beginPath();
				ctx.arc(sx, sy, size, 0, Math.PI * 2);
				ctx.fill();

				if (i % 7 === 0 && size > 1.7) {
					ctx.globalAlpha = alpha * 0.6;
					ctx.beginPath();
					ctx.moveTo(sx - size * 2.5, sy);
					ctx.lineTo(sx + size * 2.5, sy);
					ctx.moveTo(sx, sy - size * 2.5);
					ctx.lineTo(sx, sy + size * 2.5);
					ctx.strokeStyle = "#ffffff";
					ctx.lineWidth = 0.85;
					ctx.stroke();
				}
			}
		}
		ctx.restore();
	}

	// Celestial Sun / Crescent Moon — clean warm-white atmospheric glow (zero greenish bleed!)
	const cx = clamp(viewWidth * 0.83, viewWidth - 150, viewWidth - 76);
	const phaseWave = Math.sin(((state.skyCycle % 5) / 5) * Math.PI * 2) * 16;
	const cy = 94 + phaseWave;
	const radius = palette.moonFactor > 0.5 ? 23 : 27;

	const glowRadius = radius * 3.1;
	const glow = ctx.createRadialGradient(cx, cy, radius * 0.75, cx, cy, glowRadius);
	glow.addColorStop(0, palette.celestialHalo);
	glow.addColorStop(0.35, palette.celestialHalo);
	glow.addColorStop(1, "rgba(255, 255, 255, 0)");
	ctx.save();
	ctx.globalAlpha = palette.moonFactor > 0.5 ? 0.2 : 0.28;
	ctx.fillStyle = glow;
	ctx.beginPath();
	ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	ctx.save();
	if (palette.moonFactor > 0.45) {
		// True geometric crescent path (zero dark cutout circle over the glow halo!)
		const cresStrength = clamp((palette.moonFactor - 0.45) / 0.45, 0.2, 1);
		const rOuter = radius;
		// Rotate slightly so crescent tips tilt naturally toward upper-right
		ctx.translate(cx, cy);
		ctx.rotate(-0.35);

		const moonGrad = ctx.createLinearGradient(-rOuter, -rOuter, rOuter, rOuter);
		moonGrad.addColorStop(0, "#ffffff");
		moonGrad.addColorStop(0.65, palette.celestialCore);
		moonGrad.addColorStop(1, palette.celestialEdge);
		ctx.fillStyle = moonGrad;

		// Graceful pointed crescent moon: 230° outer limb arc + concave inner terminator
		const spanAngle = Math.PI * 0.36;
		const tipX = Math.cos(spanAngle) * rOuter;
		const tipY = Math.sin(spanAngle) * rOuter;
		const innerPull = rOuter * (0.18 - cresStrength * 0.72);
		ctx.beginPath();
		ctx.arc(0, 0, rOuter, -spanAngle, spanAngle, true);
		ctx.bezierCurveTo(innerPull, tipY * 0.55, innerPull, -tipY * 0.55, tipX, -tipY);
		ctx.closePath();
		ctx.fill();
	} else {
		const sunGrad = ctx.createRadialGradient(
			cx - radius * 0.22,
			cy - radius * 0.22,
			radius * 0.12,
			cx,
			cy,
			radius,
		);
		sunGrad.addColorStop(0, palette.celestialCore);
		sunGrad.addColorStop(0.7, palette.celestialEdge);
		sunGrad.addColorStop(1, palette.celestialEdge);
		ctx.fillStyle = sunGrad;
		ctx.beginPath();
		ctx.arc(cx, cy, radius, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
}

function traceCloudSilhouette(
	ctx: CanvasRenderingContext2D,
	variant: number,
): { halfW: number; topY: number; baseY: number } {
	const baseY = 14;
	ctx.beginPath();
	if (variant === 0) {
		// Classic wide storybook cumulus
		ctx.moveTo(-48, baseY);
		ctx.bezierCurveTo(-60, baseY, -62, 1, -46, -2);
		ctx.bezierCurveTo(-48, -16, -28, -22, -18, -12);
		ctx.bezierCurveTo(-12, -33, 16, -34, 24, -12);
		ctx.bezierCurveTo(38, -18, 56, -6, 52, 5);
		ctx.bezierCurveTo(56, baseY, 46, baseY, 40, baseY);
		ctx.closePath();
		return { halfW: 60, topY: -33, baseY };
	}
	if (variant === 1) {
		// Sleek elongated trade-wind cloud
		ctx.moveTo(-58, baseY);
		ctx.bezierCurveTo(-68, baseY, -68, 4, -50, 3);
		ctx.bezierCurveTo(-44, -10, -24, -12, -12, -4);
		ctx.bezierCurveTo(-4, -20, 22, -20, 32, -5);
		ctx.bezierCurveTo(46, -7, 64, 2, 60, 10);
		ctx.bezierCurveTo(60, baseY, 52, baseY, 46, baseY);
		ctx.closePath();
		return { halfW: 66, topY: -20, baseY };
	}
	if (variant === 2) {
		// Twin-peak billowing cloud
		ctx.moveTo(-50, baseY);
		ctx.bezierCurveTo(-60, baseY, -60, 0, -44, -3);
		ctx.bezierCurveTo(-42, -24, -16, -27, -6, -11);
		ctx.bezierCurveTo(4, -29, 32, -27, 36, -6);
		ctx.bezierCurveTo(52, -7, 58, 5, 52, 11);
		ctx.bezierCurveTo(52, baseY, 44, baseY, 38, baseY);
		ctx.closePath();
		return { halfW: 58, topY: -28, baseY };
	}
	// Delicate compact soft wisp
	ctx.moveTo(-34, baseY);
	ctx.bezierCurveTo(-42, baseY, -42, 4, -28, 2);
	ctx.bezierCurveTo(-22, -14, 4, -16, 14, -3);
	ctx.bezierCurveTo(26, -6, 40, 2, 36, 10);
	ctx.bezierCurveTo(36, baseY, 30, baseY, 24, baseY);
	ctx.closePath();
	return { halfW: 42, topY: -16, baseY };
}

function drawIllustratedCloud(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	scale: number,
	palette: SkyPalette,
	alpha: number,
	variant: number,
): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(scale, scale);
	ctx.globalAlpha = alpha;

	const metrics = traceCloudSilhouette(ctx, variant);
	const grad = ctx.createLinearGradient(0, metrics.topY, 0, metrics.baseY);
	grad.addColorStop(0, palette.cloudTop);
	grad.addColorStop(0.62, palette.cloudMid);
	grad.addColorStop(1, palette.cloudShadow);
	ctx.fillStyle = grad;
	ctx.fill();

	// Soft curved underside ambient shadow clipped inside silhouette (no flat box edge)
	ctx.save();
	ctx.clip();
	const underGrad = ctx.createRadialGradient(
		0,
		metrics.baseY + 28,
		10,
		0,
		metrics.baseY + 28,
		metrics.halfW * 1.15,
	);
	underGrad.addColorStop(0, palette.cloudShadow);
	underGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
	ctx.globalAlpha = alpha * 0.52;
	ctx.fillStyle = underGrad;
	ctx.fillRect(
		-metrics.halfW - 4,
		metrics.topY,
		metrics.halfW * 2 + 8,
		metrics.baseY - metrics.topY + 4,
	);
	ctx.restore();

	ctx.restore();
}

function drawClouds(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	palette: SkyPalette,
	scrollDistance: number,
): void {
	const farSpan = Math.max(viewWidth + 280, 820);
	const farCount = Math.max(4, Math.ceil(farSpan / 235));
	for (let i = 0; i < farCount; i += 1) {
		const rawX = i * (farSpan / farCount) + hash01(i * 31 + 3) * 85;
		const x = wrapOffset(rawX - scrollDistance * 0.042, farSpan) - 130;
		const y = 74 + hash01(i * 19 + 5) * 118;
		const scale = 0.58 + hash01(i * 11 + 9) * 0.28;
		drawIllustratedCloud(ctx, x, y, scale, palette, 0.52, (i * 3 + 1) % 4);
	}

	const nearSpan = Math.max(viewWidth + 320, 900);
	const nearCount = Math.max(3, Math.ceil(nearSpan / 295));
	for (let i = 0; i < nearCount; i += 1) {
		const rawX = i * (nearSpan / nearCount) + 65 + hash01(i * 41 + 11) * 90;
		const x = wrapOffset(rawX - scrollDistance * 0.088, nearSpan) - 140;
		const y = 132 + hash01(i * 23 + 13) * 112;
		const scale = 0.82 + hash01(i * 13 + 7) * 0.34;
		drawIllustratedCloud(ctx, x, y, scale, palette, 0.86, i % 3);
	}
}

function sampleDistantPeakY(wx: number, seed: number): number {
	// Crisp polygonal-ish alpine silhouettes built from periodic triangle waves
	const period = 310;
	const idx = Math.floor((wx + seed * 3) / period);
	const local = (((wx + seed * 3) % period) + period) % period;
	const t = local / period;
	const peakX = 0.32 + hash01(idx * 17 + seed) * 0.38;
	const peakH = 85 + hash01(idx * 29 + 3) * 72;
	const shoulder = Math.sin(t * Math.PI * 2) * 10;
	const rise = t < peakX ? t / Math.max(0.01, peakX) : (1 - t) / Math.max(0.01, 1 - peakX);
	const smoothed = Math.pow(clamp(rise, 0, 1), 0.86);
	return PLAY_HEIGHT - 122 - smoothed * peakH - shoulder;
}

function sampleMidHillY(wx: number, seed: number): number {
	const s = seed * 0.019;
	return (
		PLAY_HEIGHT -
		94 -
		Math.sin(wx * 0.006 + s) * 25 -
		Math.sin(wx * 0.0132 + s * 1.3 + 0.8) * 12 -
		Math.cos(wx * 0.0034 + 2.1) * 13
	);
}

function sampleNearMeadowY(wx: number, seed: number): number {
	const s = seed * 0.023;
	return (
		PLAY_HEIGHT -
		44 -
		Math.sin(wx * 0.0112 + s) * 12 -
		Math.sin(wx * 0.025 + 1.4) * 5.5 -
		Math.cos(wx * 0.0068 + 0.4) * 7.5
	);
}

function drawLayeredMountains(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	palette: SkyPalette,
	scrollDistance: number,
	seed: number,
): void {
	// 1. Far pale misty ridge
	const farOffset = scrollDistance * 0.048;
	const step = 12;
	ctx.beginPath();
	ctx.moveTo(-step, PLAY_HEIGHT);
	for (let sx = -step; sx <= viewWidth + step * 2; sx += step) {
		const y = sampleDistantPeakY(sx + farOffset + 140, seed + 41) - 18;
		ctx.lineTo(sx, y);
	}
	ctx.lineTo(viewWidth + step * 2, PLAY_HEIGHT);
	ctx.closePath();

	const farGrad = ctx.createLinearGradient(0, PLAY_HEIGHT - 275, 0, PLAY_HEIGHT - 60);
	farGrad.addColorStop(0, palette.distantRange);
	farGrad.addColorStop(1, palette.horizonHaze);
	ctx.save();
	ctx.globalAlpha = 0.56;
	ctx.fillStyle = farGrad;
	ctx.fill();
	ctx.restore();

	// 2. Sculpted closer alpine range with subtle sunlit right-slope facets
	const midOffset = scrollDistance * 0.085;
	const period = 310;
	const firstIdx = Math.floor((midOffset - 40 + seed * 3) / period) - 1;
	const lastIdx = Math.ceil((midOffset + viewWidth + 40 + seed * 3) / period) + 1;

	ctx.beginPath();
	ctx.moveTo(-step, PLAY_HEIGHT);
	for (let sx = -step; sx <= viewWidth + step * 2; sx += step) {
		ctx.lineTo(sx, sampleDistantPeakY(sx + midOffset, seed));
	}
	ctx.lineTo(viewWidth + step * 2, PLAY_HEIGHT);
	ctx.closePath();

	const mGrad = ctx.createLinearGradient(0, PLAY_HEIGHT - 245, 0, PLAY_HEIGHT - 40);
	mGrad.addColorStop(0, palette.farMountain);
	mGrad.addColorStop(1, palette.horizonHaze);
	ctx.save();
	ctx.globalAlpha = 0.8;
	ctx.fillStyle = mGrad;
	ctx.fill();

	// Sunlit right-facing mountain slope facet clipped cleanly to the mountain silhouette
	ctx.clip();
	const facetGrad = ctx.createLinearGradient(0, PLAY_HEIGHT - 245, 0, PLAY_HEIGHT - 50);
	facetGrad.addColorStop(0, palette.farMountainLit);
	facetGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
	ctx.fillStyle = facetGrad;
	ctx.globalAlpha = 0.42;
	for (let idx = firstIdx; idx <= lastIdx; idx += 1) {
		const baseWx = idx * period - seed * 3;
		const peakFrac = 0.32 + hash01(idx * 17 + seed) * 0.38;
		const peakWx = baseWx + peakFrac * period;
		const peakSx = peakWx - midOffset;
		const peakY = sampleDistantPeakY(peakWx, seed);
		const rightBaseSx = baseWx + period - midOffset;

		ctx.beginPath();
		ctx.moveTo(peakSx, peakY - 2);
		ctx.lineTo(rightBaseSx + 24, PLAY_HEIGHT);
		ctx.lineTo(peakSx + (rightBaseSx - peakSx) * 0.22, PLAY_HEIGHT);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();
}

function drawPineCluster(
	ctx: CanvasRenderingContext2D,
	x: number,
	baseY: number,
	scale: number,
	color: string,
): void {
	const trees = [
		{ dx: -16, h: 27, w: 12 },
		{ dx: -3, h: 37, w: 15 },
		{ dx: 11, h: 23, w: 11 },
	];
	ctx.fillStyle = color;
	for (const t of trees) {
		const tx = x + t.dx * scale;
		const th = t.h * scale;
		const tw = t.w * scale;
		ctx.beginPath();
		ctx.moveTo(tx, baseY - th);
		ctx.lineTo(tx - tw * 0.55, baseY - th * 0.42);
		ctx.lineTo(tx - tw * 0.28, baseY - th * 0.46);
		ctx.lineTo(tx - tw * 0.75, baseY + 5);
		ctx.lineTo(tx + tw * 0.75, baseY + 5);
		ctx.lineTo(tx + tw * 0.28, baseY - th * 0.46);
		ctx.lineTo(tx + tw * 0.55, baseY - th * 0.42);
		ctx.closePath();
		ctx.fill();
	}
}

function drawWindmill(
	ctx: CanvasRenderingContext2D,
	x: number,
	baseY: number,
	scale: number,
	color: string,
	windowAlpha: number,
	time: number,
): void {
	ctx.save();
	ctx.translate(x, baseY);
	ctx.scale(scale, scale);

	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(-10, 6);
	ctx.lineTo(-6, -34);
	ctx.quadraticCurveTo(0, -42, 6, -34);
	ctx.lineTo(10, 6);
	ctx.closePath();
	ctx.fill();

	if (windowAlpha > 0.05) {
		ctx.fillStyle = `rgba(254, 215, 118, ${windowAlpha.toFixed(3)})`;
		ctx.fillRect(-2, -18, 4, 6);
	}

	ctx.translate(0, -31);
	ctx.rotate(time * 0.55);
	ctx.strokeStyle = color;
	ctx.lineWidth = 2.1;
	ctx.lineCap = "round";
	for (let i = 0; i < 4; i += 1) {
		ctx.rotate(Math.PI * 0.5);
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(0, -22);
		ctx.stroke();

		ctx.fillStyle = color;
		ctx.globalAlpha = 0.85;
		ctx.fillRect(1.5, -20, 4.5, 13);
		ctx.globalAlpha = 1;
	}
	ctx.restore();
}

function drawVillageSilhouette(
	ctx: CanvasRenderingContext2D,
	x: number,
	baseY: number,
	scale: number,
	color: string,
	windowAlpha: number,
): void {
	ctx.save();
	ctx.translate(x, baseY);
	ctx.scale(scale, scale);
	ctx.fillStyle = color;

	const houses = [
		{ x: -28, w: 18, h: 16, roof: 10 },
		{ x: -8, w: 22, h: 22, roof: 13 },
		{ x: 16, w: 16, h: 14, roof: 9 },
	];

	for (const h of houses) {
		ctx.fillRect(h.x, -h.h, h.w, h.h + 8);
		ctx.beginPath();
		ctx.moveTo(h.x - 2, -h.h);
		ctx.lineTo(h.x + h.w * 0.5, -h.h - h.roof);
		ctx.lineTo(h.x + h.w + 2, -h.h);
		ctx.closePath();
		ctx.fill();
	}

	if (windowAlpha > 0.05) {
		ctx.fillStyle = `rgba(254, 215, 118, ${(windowAlpha * 0.94).toFixed(3)})`;
		ctx.fillRect(-23, -11, 3.5, 4.5);
		ctx.fillRect(-16, -11, 3.5, 4.5);
		ctx.fillRect(-2, -16, 4, 5);
		ctx.fillRect(6, -16, 4, 5);
		ctx.fillRect(21, -9, 3.5, 4);
	}
	ctx.restore();
}

function drawLighthouse(
	ctx: CanvasRenderingContext2D,
	x: number,
	baseY: number,
	scale: number,
	color: string,
	windowAlpha: number,
	time: number,
): void {
	ctx.save();
	ctx.translate(x, baseY);
	ctx.scale(scale, scale);

	if (windowAlpha > 0.15) {
		const sweep = Math.sin(time * 0.95);
		const beamLen = 105;
		const beamDir = sweep >= 0 ? 1 : -1;
		const beamStrength = Math.abs(sweep) * windowAlpha * 0.24;
		const grad = ctx.createLinearGradient(0, -40, beamDir * beamLen, -52);
		grad.addColorStop(0, `rgba(254, 240, 170, ${(beamStrength * 1.45).toFixed(3)})`);
		grad.addColorStop(1, "rgba(254, 240, 170, 0)");
		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.moveTo(0, -40);
		ctx.lineTo(beamDir * beamLen, -64);
		ctx.lineTo(beamDir * beamLen, -32);
		ctx.closePath();
		ctx.fill();
	}

	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(-8, 6);
	ctx.lineTo(-5, -38);
	ctx.lineTo(5, -38);
	ctx.lineTo(8, 6);
	ctx.closePath();
	ctx.fill();

	ctx.fillRect(-6.5, -40, 13, 2.5);
	ctx.beginPath();
	ctx.arc(0, -45, 5, Math.PI, 0);
	ctx.fill();

	ctx.fillStyle =
		windowAlpha > 0.1
			? `rgba(254, 240, 150, ${(0.35 + windowAlpha * 0.65).toFixed(3)})`
			: "rgba(255, 250, 220, 0.4)";
	ctx.fillRect(-3.5, -45, 7, 5);

	ctx.restore();
}

function drawMidHillsAndLandmarks(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	palette: SkyPalette,
	scrollDistance: number,
	floatTime: number,
	seed: number,
): void {
	const offset = scrollDistance * 0.18;
	const slotWidth = 225;
	const firstSlot = Math.floor((offset - 80) / slotWidth);
	const lastSlot = Math.ceil((offset + viewWidth + 80) / slotWidth);

	for (let slot = firstSlot; slot <= lastSlot; slot += 1) {
		const r = hash01(slot * 71 + seed * 3);
		const wx = slot * slotWidth + 32 + r * (slotWidth - 64);
		const sx = wx - offset;
		const ridgeY = sampleMidHillY(wx, seed) + 3;
		const kind = Math.abs(slot + Math.floor(seed / 17)) % 5;

		if (kind === 0 || kind === 3) {
			drawPineCluster(ctx, sx, ridgeY, 0.82 + hash01(slot * 19) * 0.34, palette.landmarkSilhouette);
		} else if (kind === 1) {
			drawWindmill(
				ctx,
				sx,
				ridgeY,
				0.92,
				palette.landmarkSilhouette,
				palette.windowGlowAlpha,
				floatTime + slot,
			);
		} else if (kind === 2) {
			drawVillageSilhouette(
				ctx,
				sx,
				ridgeY,
				0.95,
				palette.landmarkSilhouette,
				palette.windowGlowAlpha,
			);
		} else if (kind === 4 && r > 0.36) {
			drawLighthouse(
				ctx,
				sx,
				ridgeY,
				0.9,
				palette.landmarkSilhouette,
				palette.windowGlowAlpha,
				floatTime + slot * 0.7,
			);
		}
	}

	const step = 12;
	ctx.beginPath();
	ctx.moveTo(-step, PLAY_HEIGHT);
	for (let sx = -step; sx <= viewWidth + step * 2; sx += step) {
		ctx.lineTo(sx, sampleMidHillY(sx + offset, seed));
	}
	ctx.lineTo(viewWidth + step * 2, PLAY_HEIGHT);
	ctx.closePath();

	const grad = ctx.createLinearGradient(0, PLAY_HEIGHT - 160, 0, PLAY_HEIGHT);
	grad.addColorStop(0, palette.midHillHighlight);
	grad.addColorStop(0.55, palette.midHill);
	grad.addColorStop(1, palette.nearFoliage);
	ctx.fillStyle = grad;
	ctx.fill();
}

function drawNearMeadowAndFireflies(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	palette: SkyPalette,
	scrollDistance: number,
	floatTime: number,
	seed: number,
): void {
	const offset = scrollDistance * 0.34;
	const step = 10;

	ctx.beginPath();
	ctx.moveTo(-step, PLAY_HEIGHT);
	for (let sx = -step; sx <= viewWidth + step * 2; sx += step) {
		ctx.lineTo(sx, sampleNearMeadowY(sx + offset, seed));
	}
	ctx.lineTo(viewWidth + step * 2, PLAY_HEIGHT);
	ctx.closePath();

	const grad = ctx.createLinearGradient(0, PLAY_HEIGHT - 74, 0, PLAY_HEIGHT);
	grad.addColorStop(0, palette.nearFoliageHighlight);
	grad.addColorStop(1, palette.nearFoliage);
	ctx.fillStyle = grad;
	ctx.fill();

	// Soft sunlit crest line along near meadow
	ctx.beginPath();
	for (let sx = -step; sx <= viewWidth + step * 2; sx += step) {
		const y = sampleNearMeadowY(sx + offset, seed);
		if (sx === -step) ctx.moveTo(sx, y);
		else ctx.lineTo(sx, y);
	}
	ctx.strokeStyle = palette.nearFoliageHighlight;
	ctx.lineWidth = 1.8;
	ctx.globalAlpha = 0.5;
	ctx.stroke();
	ctx.globalAlpha = 1;

	// Warm drifting fireflies at dusk & starlight
	if (palette.fireflyAlpha > 0.05) {
		const span = Math.max(viewWidth + 120, 640);
		const count = Math.max(6, Math.floor(span / 85));
		ctx.save();
		for (let i = 0; i < count; i += 1) {
			const baseX = i * (span / count) + hash01(i * 43) * 55;
			const fx =
				wrapOffset(baseX - scrollDistance * 0.42, span) -
				40 +
				Math.sin(floatTime * 1.4 + i * 2.1) * 14;
			const fy =
				PLAY_HEIGHT - 22 - hash01(i * 29 + 3) * 86 + Math.cos(floatTime * 1.9 + i * 1.7) * 9;
			const pulse = 0.35 + 0.65 * Math.sin(floatTime * 3.1 + i * 2.7);
			const alpha = palette.fireflyAlpha * pulse * 0.85;

			ctx.globalAlpha = alpha * 0.42;
			ctx.fillStyle = "#fde047";
			ctx.beginPath();
			ctx.arc(fx, fy, 5.2, 0, Math.PI * 2);
			ctx.fill();

			ctx.globalAlpha = alpha;
			ctx.fillStyle = "#fef9c3";
			ctx.beginPath();
			ctx.arc(fx, fy, 1.9, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}
}

function drawWindCurrent(ctx: CanvasRenderingContext2D, wind: WindCurrentState): void {
	const halfW = wind.width * 0.5;
	ctx.save();

	// Very subtle airy column tint
	const colGrad = ctx.createLinearGradient(wind.x - halfW, 0, wind.x + halfW, 0);
	colGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
	colGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.08)");
	colGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
	ctx.fillStyle = colGrad;
	ctx.fillRect(wind.x - halfW, 40, wind.width, PLAY_HEIGHT - 40);

	// Graceful rising translucent breeze ribbons
	ctx.lineCap = "round";
	for (let s = 0; s < 3; s += 1) {
		const laneX = wind.x + (s - 1) * (wind.width * 0.28);
		const cycle = wrapOffset(wind.phase * 0.32 + s * 0.37, 1);
		const bottomY = PLAY_HEIGHT - 24 - cycle * (PLAY_HEIGHT - 120);
		const ribbonH = 92;
		const fade = Math.sin(cycle * Math.PI);

		ctx.strokeStyle = `rgba(255, 255, 255, ${(fade * 0.42).toFixed(3)})`;
		ctx.lineWidth = 2.2;
		ctx.beginPath();
		ctx.moveTo(laneX, bottomY);
		ctx.bezierCurveTo(
			laneX - 10,
			bottomY - ribbonH * 0.35,
			laneX + 10,
			bottomY - ribbonH * 0.7,
			laneX,
			bottomY - ribbonH,
		);
		ctx.stroke();

		// Tiny upward chevron tip
		ctx.beginPath();
		ctx.moveTo(laneX - 4, bottomY - ribbonH + 5);
		ctx.lineTo(laneX, bottomY - ribbonH);
		ctx.lineTo(laneX + 4, bottomY - ribbonH + 5);
		ctx.stroke();
	}

	ctx.restore();
}

function drawPipeSegment(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	isCap: boolean,
	isMoving: boolean,
	palette: SkyPalette,
	shadowAtTop: boolean,
	shadowAtBottom: boolean,
): void {
	if (h <= 0.5) return;

	const grad = ctx.createLinearGradient(x, 0, x + w, 0);
	if (isMoving) {
		if (isCap) {
			grad.addColorStop(0, "#7c4716");
			grad.addColorStop(0.18, "#c27828");
			grad.addColorStop(0.36, "#f7c768");
			grad.addColorStop(0.56, "#d4882a");
			grad.addColorStop(0.84, "#8a5019");
			grad.addColorStop(1, "#5c330e");
		} else {
			grad.addColorStop(0, "#145348");
			grad.addColorStop(0.18, "#218470");
			grad.addColorStop(0.34, "#58ceaf");
			grad.addColorStop(0.55, "#25927b");
			grad.addColorStop(0.84, "#156051");
			grad.addColorStop(1, "#0f4239");
		}
	} else {
		grad.addColorStop(0, "#185c2f");
		grad.addColorStop(0.17, "#2c994a");
		grad.addColorStop(0.33, "#7ee580");
		grad.addColorStop(0.47, "#44bc5d");
		grad.addColorStop(0.82, "#217d3d");
		grad.addColorStop(1, "#134a24");
	}

	ctx.save();
	if (isCap) {
		drawRoundedRectPath(ctx, x, y, w, h, 7);
	} else {
		ctx.beginPath();
		ctx.rect(x, y, w, h);
	}
	ctx.fillStyle = grad;
	ctx.fill();

	ctx.save();
	ctx.clip();
	// Crisp inner specular stripe
	ctx.fillStyle = isMoving && isCap ? "rgba(255, 248, 220, 0.42)" : "rgba(235, 255, 228, 0.34)";
	ctx.fillRect(x + w * 0.24, y, Math.max(4, w * 0.085), h);

	// Subtle cool rim highlight on the far right curve
	ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
	ctx.fillRect(x + w * 0.89, y, Math.max(2, w * 0.04), h);

	// Cast shadow directly beneath/above pipe cap onto shaft
	if (shadowAtTop) {
		const sGrad = ctx.createLinearGradient(0, y, 0, y + 12);
		sGrad.addColorStop(0, "rgba(8, 24, 14, 0.46)");
		sGrad.addColorStop(1, "rgba(8, 24, 14, 0)");
		ctx.fillStyle = sGrad;
		ctx.fillRect(x, y, w, 12);
	}
	if (shadowAtBottom) {
		const sGrad = ctx.createLinearGradient(0, y + h - 12, 0, y + h);
		sGrad.addColorStop(0, "rgba(8, 24, 14, 0)");
		sGrad.addColorStop(1, "rgba(8, 24, 14, 0.46)");
		ctx.fillStyle = sGrad;
		ctx.fillRect(x, y + h - 12, w, 12);
	}

	if (isCap) {
		ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
		ctx.fillRect(x + 3, y + 2.5, w - 6, 3);
		ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
		ctx.fillRect(x + 3, y + h - 4.5, w - 6, 3);
	}

	if (palette.pipeTintAlpha > 0.01) {
		ctx.fillStyle = palette.pipeTintColor;
		ctx.globalAlpha = palette.pipeTintAlpha;
		ctx.fillRect(x, y, w, h);
	}
	ctx.restore();

	// Crisp dark ink outline
	ctx.strokeStyle = isMoving && isCap ? "#3d2208" : "#0e2f19";
	ctx.lineWidth = 2.35;
	ctx.lineJoin = "round";
	if (isCap) {
		drawRoundedRectPath(ctx, x, y, w, h, 7);
		ctx.stroke();
	} else {
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x, y + h);
		ctx.moveTo(x + w, y);
		ctx.lineTo(x + w, y + h);
		ctx.stroke();
	}

	if (isMoving && isCap) {
		const midX = x + w * 0.5;
		const midY = y + h * 0.5;
		ctx.fillStyle = "#4d2a0b";
		ctx.beginPath();
		ctx.arc(x + 11, midY, 2.2, 0, Math.PI * 2);
		ctx.arc(x + w - 11, midY, 2.2, 0, Math.PI * 2);
		ctx.fill();

		ctx.strokeStyle = "rgba(255, 248, 224, 0.88)";
		ctx.lineWidth = 2;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		ctx.moveTo(midX - 5, midY - 2);
		ctx.lineTo(midX, midY - 6);
		ctx.lineTo(midX + 5, midY - 2);
		ctx.moveTo(midX - 5, midY + 2);
		ctx.lineTo(midX, midY + 6);
		ctx.lineTo(midX + 5, midY + 2);
		ctx.stroke();
	}

	ctx.restore();
}

function drawPipe(ctx: CanvasRenderingContext2D, pipe: PipeState, palette: SkyPalette): void {
	const bodyX = pipe.x - PIPE_WIDTH * 0.5;
	const capW = PIPE_WIDTH + PIPE_CAP_OVERHANG * 2;
	const capX = pipe.x - capW * 0.5;
	const gapTop = pipe.gapY - pipe.gapSize * 0.5;
	const gapBottom = pipe.gapY + pipe.gapSize * 0.5;
	const isMoving = pipe.kind === "moving";

	const topShaftH = Math.max(0, gapTop - PIPE_CAP_HEIGHT + 8);
	if (topShaftH > 0) {
		drawPipeSegment(ctx, bodyX, -8, PIPE_WIDTH, topShaftH, false, isMoving, palette, false, true);
	}
	drawPipeSegment(
		ctx,
		capX,
		gapTop - PIPE_CAP_HEIGHT,
		capW,
		PIPE_CAP_HEIGHT,
		true,
		isMoving,
		palette,
		false,
		false,
	);

	const botShaftY = gapBottom + PIPE_CAP_HEIGHT;
	const botShaftH = Math.max(0, PLAY_HEIGHT - botShaftY + 2);
	if (botShaftH > 0) {
		drawPipeSegment(
			ctx,
			bodyX,
			botShaftY,
			PIPE_WIDTH,
			botShaftH,
			false,
			isMoving,
			palette,
			true,
			false,
		);
	}
	drawPipeSegment(
		ctx,
		capX,
		gapBottom,
		capW,
		PIPE_CAP_HEIGHT,
		true,
		isMoving,
		palette,
		false,
		false,
	);
}

function drawCollectible(
	ctx: CanvasRenderingContext2D,
	coin: CollectibleState,
	floatTime: number,
): void {
	if (coin.collected) return;

	const spinScaleX = 0.32 + 0.68 * Math.abs(Math.cos(floatTime * 3.1 + coin.bobPhase));
	const r = COIN_RADIUS;

	ctx.save();
	ctx.translate(coin.x, coin.y);

	// Soft subtle warm halo
	const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2);
	glow.addColorStop(0, "rgba(253, 224, 71, 0.34)");
	glow.addColorStop(1, "rgba(253, 224, 71, 0)");
	ctx.fillStyle = glow;
	ctx.beginPath();
	ctx.arc(0, 0, r * 2, 0, Math.PI * 2);
	ctx.fill();

	ctx.scale(spinScaleX, 1);

	ctx.fillStyle = "#b45309";
	ctx.beginPath();
	ctx.arc(2.1, 0, r, 0, Math.PI * 2);
	ctx.fill();

	const faceGrad = ctx.createLinearGradient(-r, -r, r, r);
	faceGrad.addColorStop(0, "#fef9c3");
	faceGrad.addColorStop(0.35, "#facc15");
	faceGrad.addColorStop(0.8, "#eab308");
	faceGrad.addColorStop(1, "#ca8a04");

	ctx.fillStyle = faceGrad;
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, Math.PI * 2);
	ctx.fill();

	ctx.strokeStyle = "rgba(180, 83, 9, 0.45)";
	ctx.lineWidth = 1.6;
	ctx.beginPath();
	ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
	ctx.stroke();

	ctx.fillStyle = "#fffbeb";
	ctx.beginPath();
	for (let i = 0; i < 8; i += 1) {
		const angle = (i * Math.PI) / 4;
		const dist = i % 2 === 0 ? r * 0.48 : r * 0.2;
		const px = Math.cos(angle) * dist;
		const py = Math.sin(angle) * dist;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	}
	ctx.closePath();
	ctx.fill();

	ctx.strokeStyle = "#713f12";
	ctx.lineWidth = 2.1;
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, Math.PI * 2);
	ctx.stroke();

	ctx.restore();
}

const PEBBLE_SLOTS = [
	{ x: 26, y: 20, rw: 7.5, rh: 3.6 },
	{ x: 84, y: 46, rw: 9.5, rh: 4.4 },
	{ x: 146, y: 24, rw: 6, rh: 3 },
	{ x: 204, y: 58, rw: 8.5, rh: 4 },
	{ x: 52, y: 66, rw: 5.5, rh: 2.8 },
	{ x: 168, y: 72, rw: 7, rh: 3.4 },
] as const;

function drawGround(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	groundOffset: number,
	scrollDistance: number,
	palette: SkyPalette,
): void {
	const turfH = 22;
	const soilY = PLAY_HEIGHT + turfH;
	const soilH = GROUND_HEIGHT - turfH + 4;

	// 1. Handcrafted layered sandstone soil (clean strata + non-overlapping solid pebbles)
	const soilGrad = ctx.createLinearGradient(0, soilY, 0, WORLD_HEIGHT);
	soilGrad.addColorStop(0, palette.soilTop);
	soilGrad.addColorStop(0.45, palette.soilMid);
	soilGrad.addColorStop(1, palette.soilDeep);
	ctx.fillStyle = soilGrad;
	ctx.fillRect(0, soilY, viewWidth, soilH);

	// Gently undulating geological earth strata (scrolling seamlessly at ground speed)
	ctx.save();
	ctx.beginPath();
	ctx.moveTo(0, WORLD_HEIGHT);
	for (let sx = 0; sx <= viewWidth + 16; sx += 16) {
		const wx = sx + scrollDistance;
		const wave = Math.sin(wx * 0.015) * 4 + Math.cos(wx * 0.007) * 3;
		ctx.lineTo(sx, soilY + 36 + wave);
	}
	ctx.lineTo(viewWidth + 16, WORLD_HEIGHT);
	ctx.closePath();
	ctx.fillStyle = palette.soilRidge;
	ctx.globalAlpha = 0.42;
	ctx.fill();

	ctx.beginPath();
	ctx.moveTo(0, WORLD_HEIGHT);
	for (let sx = 0; sx <= viewWidth + 16; sx += 16) {
		const wx = sx + scrollDistance;
		const wave = Math.sin(wx * 0.012 + 1.8) * 3.5;
		ctx.lineTo(sx, soilY + 66 + wave);
	}
	ctx.lineTo(viewWidth + 16, WORLD_HEIGHT);
	ctx.closePath();
	ctx.fillStyle = palette.soilDeep;
	ctx.globalAlpha = 0.48;
	ctx.fill();
	ctx.restore();

	// Crisp, non-overlapping stylized pebbles with soft bottom shadow crescent
	const tileW = 240;
	const firstTile = Math.floor((scrollDistance - 40) / tileW);
	const lastTile = Math.ceil((scrollDistance + viewWidth + 40) / tileW);
	for (let tile = firstTile; tile <= lastTile; tile += 1) {
		const baseX = tile * tileW - scrollDistance;
		for (let i = 0; i < PEBBLE_SLOTS.length; i += 1) {
			const slot = PEBBLE_SLOTS[i]!;
			const jitterX = (hash01(tile * 29 + i * 11) - 0.5) * 14;
			const jitterY = (hash01(tile * 37 + i * 13) - 0.5) * 6;
			const px = baseX + slot.x + jitterX;
			const py = soilY + slot.y + jitterY;

			// Soft underside shadow
			ctx.fillStyle = palette.soilPebbleShadow;
			ctx.globalAlpha = 0.34;
			ctx.beginPath();
			ctx.ellipse(px, py + 1.6, slot.rw, slot.rh, 0, 0, Math.PI * 2);
			ctx.fill();

			// Clean solid stone body
			ctx.fillStyle = palette.soilPebble;
			ctx.globalAlpha = 0.72;
			ctx.beginPath();
			ctx.ellipse(px, py, slot.rw, slot.rh, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	ctx.globalAlpha = 1;

	// Overhanging shadow cast by the turf lip onto the soil
	const overhangGrad = ctx.createLinearGradient(0, soilY, 0, soilY + 11);
	overhangGrad.addColorStop(0, "rgba(24, 16, 6, 0.38)");
	overhangGrad.addColorStop(1, "rgba(24, 16, 6, 0)");
	ctx.fillStyle = overhangGrad;
	ctx.fillRect(0, soilY, viewWidth, 11);

	// 2. Iconic tactile diagonal-striped grass turf band
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, PLAY_HEIGHT, viewWidth, turfH);
	ctx.clip();

	ctx.fillStyle = palette.grassStripeA;
	ctx.fillRect(0, PLAY_HEIGHT, viewWidth, turfH);

	ctx.fillStyle = palette.grassStripeB;
	const skew = 14;
	for (
		let x = -GROUND_STRIPE_PERIOD * 2 - groundOffset;
		x < viewWidth + GROUND_STRIPE_PERIOD * 2;
		x += GROUND_STRIPE_PERIOD
	) {
		ctx.beginPath();
		ctx.moveTo(x, PLAY_HEIGHT + turfH);
		ctx.lineTo(x + skew, PLAY_HEIGHT);
		ctx.lineTo(x + skew + GROUND_STRIPE_PERIOD * 0.48, PLAY_HEIGHT);
		ctx.lineTo(x + GROUND_STRIPE_PERIOD * 0.48, PLAY_HEIGHT + turfH);
		ctx.closePath();
		ctx.fill();
	}

	ctx.fillStyle = palette.grassTop;
	ctx.fillRect(0, PLAY_HEIGHT, viewWidth, 4.5);
	ctx.restore();

	// Cohesive clustered meadow grass tufts + occasional crisp tiny bloom
	const tuftSpan = 128;
	const firstTuft = Math.floor((scrollDistance - 24) / tuftSpan);
	const lastTuft = Math.ceil((scrollDistance + viewWidth + 24) / tuftSpan);
	for (let t = firstTuft; t <= lastTuft; t += 1) {
		const r = hash01(t * 29 + 5);
		const tx = t * tuftSpan + 16 + r * 86 - scrollDistance;

		// 3-blade tapered meadow grass cluster
		ctx.fillStyle = palette.grassStripeA;
		ctx.beginPath();
		ctx.moveTo(tx - 6, PLAY_HEIGHT + 1);
		ctx.quadraticCurveTo(tx - 9, PLAY_HEIGHT - 7, tx - 12, PLAY_HEIGHT - 9);
		ctx.quadraticCurveTo(tx - 5, PLAY_HEIGHT - 5, tx - 2, PLAY_HEIGHT + 1);
		ctx.moveTo(tx - 2, PLAY_HEIGHT + 1);
		ctx.quadraticCurveTo(tx - 1, PLAY_HEIGHT - 9, tx + 1, PLAY_HEIGHT - 11);
		ctx.quadraticCurveTo(tx + 3, PLAY_HEIGHT - 6, tx + 3, PLAY_HEIGHT + 1);
		ctx.moveTo(tx + 2, PLAY_HEIGHT + 1);
		ctx.quadraticCurveTo(tx + 6, PLAY_HEIGHT - 6, tx + 10, PLAY_HEIGHT - 7);
		ctx.quadraticCurveTo(tx + 7, PLAY_HEIGHT - 2, tx + 5, PLAY_HEIGHT + 1);
		ctx.fill();

		// Occasional tiny 4-petal meadow flower on a delicate stem
		if (r > 0.68) {
			const fx = tx + 15;
			const fy = PLAY_HEIGHT - 7;
			ctx.strokeStyle = palette.grassOutline;
			ctx.lineWidth = 1.3;
			ctx.beginPath();
			ctx.moveTo(fx, PLAY_HEIGHT);
			ctx.lineTo(fx, fy);
			ctx.stroke();

			ctx.fillStyle = r > 0.84 ? "#fef3c7" : "#ffffff";
			for (let p = 0; p < 4; p += 1) {
				const ang = (p * Math.PI) / 2;
				ctx.beginPath();
				ctx.arc(fx + Math.cos(ang) * 2.1, fy + Math.sin(ang) * 2.1, 1.5, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.fillStyle = "#f59e0b";
			ctx.beginPath();
			ctx.arc(fx, fy, 1.3, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	// Clean crisp ink lines framing the turf lip
	ctx.strokeStyle = palette.grassOutline;
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.moveTo(0, PLAY_HEIGHT);
	ctx.lineTo(viewWidth, PLAY_HEIGHT);
	ctx.moveTo(0, soilY);
	ctx.lineTo(viewWidth, soilY);
	ctx.stroke();
}

function drawBird(ctx: CanvasRenderingContext2D, state: RuntimeState): void {
	const skin = BIRD_SKINS[state.skin];
	const isDead = state.phase === "gameOver";
	const flapWave = isDead ? -0.25 : Math.sin(state.wingTime * 11);
	const wingAngle = flapWave * 0.62 - 0.12;
	const tailFlick = clamp(state.birdVelocity / 700, -0.35, 0.35);

	ctx.save();
	ctx.translate(state.birdX, state.birdY);
	ctx.rotate(state.birdRotation);
	ctx.scale(state.birdSquashX, state.birdSquashY);

	// Subtle crisp slipstream wisps while climbing or in a 3+ clean-pass flow streak
	if (
		state.phase === "running" &&
		(state.birdVelocity < -60 || state.cleanStreak >= 3 || state.inUpdraft)
	) {
		const isFlow = state.cleanStreak >= 3;
		const alpha = isFlow ? 0.6 : clamp((-state.birdVelocity - 60) / 360, 0.18, 0.5);
		ctx.strokeStyle = isFlow
			? `rgba(254, 240, 138, ${alpha.toFixed(3)})`
			: `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
		ctx.lineWidth = 2;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(-26, -3);
		ctx.quadraticCurveTo(-36, -2, -45, -5);
		ctx.moveTo(-24, 5);
		ctx.quadraticCurveTo(-33, 6, -40, 4);
		ctx.stroke();
	}

	// Forked tail feathers
	ctx.save();
	ctx.translate(-16, 1);
	ctx.rotate(-tailFlick);
	ctx.fillStyle = skin.tail;
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.3;
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(2, -4);
	ctx.lineTo(-10, -8);
	ctx.lineTo(-5, 0);
	ctx.lineTo(-11, 7);
	ctx.lineTo(2, 4);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.restore();

	// Charming little head crest tuft
	ctx.fillStyle = skin.bodyMid;
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.2;
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(-3, -13);
	ctx.quadraticCurveTo(-7, -21, 1, -18);
	ctx.quadraticCurveTo(3, -22, 7, -14);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	// Plump illustrated bird body
	const bodyPath = () => {
		ctx.beginPath();
		ctx.ellipse(0, 0, 19.5, 15.5, 0, 0, Math.PI * 2);
	};

	bodyPath();
	const bodyGrad = ctx.createRadialGradient(-4, -7, 2, 0, 2, 22);
	bodyGrad.addColorStop(0, skin.bodyTop);
	bodyGrad.addColorStop(0.58, skin.bodyMid);
	bodyGrad.addColorStop(1, skin.bodyShade);
	ctx.fillStyle = bodyGrad;
	ctx.fill();

	ctx.save();
	bodyPath();
	ctx.clip();

	ctx.fillStyle = skin.belly;
	ctx.beginPath();
	ctx.ellipse(2, 11.5, 17, 10, -0.08, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
	ctx.beginPath();
	ctx.ellipse(-2, -10.5, 12, 4.5, -0.1, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = skin.cheek;
	ctx.beginPath();
	ctx.ellipse(8.5, 3.8, 4.2, 2.7, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	bodyPath();
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.4;
	ctx.stroke();

	// Two-part sculpted beak
	ctx.lineJoin = "round";
	ctx.fillStyle = skin.beakBottom;
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.15;
	ctx.beginPath();
	ctx.moveTo(14, 1.5);
	ctx.quadraticCurveTo(22, 2, 25.5, 3.5);
	ctx.quadraticCurveTo(21, 8.5, 13.5, 7);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	ctx.fillStyle = skin.beakTop;
	ctx.beginPath();
	ctx.moveTo(13.5, -4.5);
	ctx.quadraticCurveTo(23.5, -3.5, 28, 1.8);
	ctx.quadraticCurveTo(21, 3.5, 13.5, 2.2);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();

	ctx.strokeStyle = "rgba(255, 255, 255, 0.48)";
	ctx.lineWidth = 1.4;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(16.5, -2.5);
	ctx.quadraticCurveTo(21, -2, 24, 0.2);
	ctx.stroke();

	// Large expressive eye
	ctx.fillStyle = "#ffffff";
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.2;
	ctx.beginPath();
	ctx.ellipse(7.5, -5.2, 6.2, 6.6, -0.1, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();

	if (isDead) {
		ctx.strokeStyle = skin.outline;
		ctx.lineWidth = 2.2;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(5.2, -7.4);
		ctx.lineTo(10.2, -2.8);
		ctx.moveTo(10.2, -7.4);
		ctx.lineTo(5.2, -2.8);
		ctx.stroke();
	} else {
		ctx.fillStyle = "#14171a";
		ctx.beginPath();
		ctx.arc(9.4, -4.9, 2.85, 0, Math.PI * 2);
		ctx.fill();

		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(10.4, -6.1, 1.15, 0, Math.PI * 2);
		ctx.fill();
	}

	// Articulated sculpted wing
	ctx.save();
	ctx.translate(-3.5, 2);
	ctx.rotate(wingAngle);

	const wingGrad = ctx.createLinearGradient(0, -6, 0, 8);
	wingGrad.addColorStop(0, skin.wingTop);
	wingGrad.addColorStop(1, skin.wingShade);
	ctx.fillStyle = wingGrad;
	ctx.strokeStyle = skin.outline;
	ctx.lineWidth = 2.25;
	ctx.lineJoin = "round";

	ctx.beginPath();
	ctx.moveTo(6, -2.5);
	ctx.bezierCurveTo(3, -8.5, -10.5, -7, -12.5, 0.5);
	ctx.bezierCurveTo(-13.5, 6.5, -4, 8.5, 3, 5.5);
	ctx.quadraticCurveTo(7.5, 3.5, 6, -2.5);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.restore();

	ctx.restore();
}

function drawParticlesAndLabels(ctx: CanvasRenderingContext2D, state: RuntimeState): void {
	for (const p of state.particles) {
		const t = clamp(p.life / p.maxLife, 0, 1);
		ctx.save();
		ctx.globalAlpha = t;
		ctx.translate(p.x, p.y);
		ctx.rotate(p.rotation);

		if (p.kind === "puff") {
			// Soft airy wing puff (no heavy outline!)
			ctx.fillStyle = p.color;
			ctx.globalAlpha = t * 0.65;
			ctx.beginPath();
			ctx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2);
			ctx.fill();
		} else if (p.kind === "feather") {
			// Delicate tapered feather plume (no dark pill outline!)
			ctx.fillStyle = p.color;
			ctx.globalAlpha = t * 0.9;
			ctx.beginPath();
			ctx.moveTo(-p.size, 0);
			ctx.quadraticCurveTo(0, -p.size * 0.52, p.size, 0);
			ctx.quadraticCurveTo(0, p.size * 0.45, -p.size, 0);
			ctx.closePath();
			ctx.fill();
		} else if (p.kind === "sparkle") {
			ctx.fillStyle = p.color;
			const s = p.size * (0.45 + 0.55 * t);
			ctx.beginPath();
			for (let i = 0; i < 8; i += 1) {
				const ang = (i * Math.PI) / 4;
				const dist = i % 2 === 0 ? s * 1.45 : s * 0.45;
				const px = Math.cos(ang) * dist;
				const py = Math.sin(ang) * dist;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
			ctx.fill();
		} else if (p.kind === "ring") {
			ctx.strokeStyle = p.color;
			ctx.lineWidth = 2.4 * t;
			ctx.beginPath();
			ctx.arc(0, 0, p.size, 0, Math.PI * 2);
			ctx.stroke();
		} else {
			ctx.fillStyle = p.color;
			ctx.globalAlpha = t * 0.75;
			ctx.beginPath();
			ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}

	for (const label of state.floatingLabels) {
		const t = clamp(label.life / label.maxLife, 0, 1);
		const pop = 1 + Math.sin(Math.min(1, (1 - t) * 4) * Math.PI) * 0.16;
		ctx.save();
		ctx.globalAlpha = clamp(t * 1.4, 0, 1);
		ctx.translate(label.x, label.y);
		ctx.scale(label.scale * pop, label.scale * pop);
		ctx.font = `700 16px ${UI_FONT_FAMILY}`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.lineJoin = "round";
		ctx.lineWidth = 4;
		ctx.strokeStyle = "rgba(20, 23, 26, 0.84)";
		ctx.strokeText(label.text, 0, 0);
		ctx.fillStyle = label.color;
		ctx.fillText(label.text, 0, 0);
		ctx.restore();
	}
}

function drawLiveScore(
	ctx: CanvasRenderingContext2D,
	viewWidth: number,
	state: RuntimeState,
): void {
	if (state.phase !== "running" || state.paused) return;

	const popScale = 1 + Math.sin(state.scorePop * Math.PI) * 0.2;
	ctx.save();
	ctx.translate(viewWidth * 0.5, 58);
	ctx.scale(popScale, popScale);
	ctx.font = `800 46px ${UI_FONT_FAMILY}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";

	// Grounded drop shadow + clean ink outline + crisp bright numeral
	ctx.fillStyle = "rgba(12, 18, 28, 0.36)";
	ctx.fillText(String(state.score), 0, 4);

	ctx.lineWidth = 6.5;
	ctx.strokeStyle = "#171d26";
	ctx.strokeText(String(state.score), 0, 0);

	ctx.fillStyle = "#fcfaf2";
	ctx.fillText(String(state.score), 0, 0);
	ctx.restore();
}

export function renderFlappyWorld(
	ctx: CanvasRenderingContext2D,
	layout: Layout,
	state: RuntimeState,
): void {
	const palette = sampleSkyPalette(state.skyCycle);
	const totalScale = layout.scale * layout.dpr;

	ctx.save();
	ctx.setTransform(totalScale, 0, 0, totalScale, 0, 0);

	if (state.shakeTime > 0) {
		const decay = state.shakeTime / 0.24;
		const mag = state.shakeIntensity * decay;
		const sx = (Math.random() - 0.5) * 2 * mag;
		const sy = (Math.random() - 0.5) * 2 * mag;
		ctx.translate(sx, sy);
	}

	// 1. Sky, stars, sun/moon
	drawSkyAndCelestial(ctx, layout.viewWidth, palette, state);

	// 2. Layered clouds
	drawClouds(ctx, layout.viewWidth, palette, state.scrollDistance);

	// 3. Two-layer sculpted alpine mountain ranges
	drawLayeredMountains(ctx, layout.viewWidth, palette, state.scrollDistance, state.landmarkSeed);

	// 4. Mid hills & charming horizon silhouettes
	drawMidHillsAndLandmarks(
		ctx,
		layout.viewWidth,
		palette,
		state.scrollDistance,
		state.floatTime,
		state.landmarkSeed,
	);

	// 5. Near meadow contour & fireflies
	drawNearMeadowAndFireflies(
		ctx,
		layout.viewWidth,
		palette,
		state.scrollDistance,
		state.floatTime,
		state.landmarkSeed,
	);

	// 6. Thermal updraft wind currents
	for (const wind of state.windCurrents) {
		drawWindCurrent(ctx, wind);
	}

	// 7. Pipes
	for (const pipe of state.pipes) {
		drawPipe(ctx, pipe, palette);
	}

	// 8. Spinning Sun-Coin collectibles
	for (const coin of state.collectibles) {
		drawCollectible(ctx, coin, state.floatTime);
	}

	// 9. Tactile grass turf & stratified ground
	drawGround(ctx, layout.viewWidth, state.groundOffset, state.scrollDistance, palette);

	// 10. Particles & floating score labels
	drawParticlesAndLabels(ctx, state);

	// 11. Expressive illustrated bird
	drawBird(ctx, state);

	// 12. Subtle crash impact flash
	if (state.flashAlpha > 0.01) {
		ctx.fillStyle = `rgba(255, 250, 240, ${(state.flashAlpha * 0.4).toFixed(3)})`;
		ctx.fillRect(-20, -20, layout.viewWidth + 40, WORLD_HEIGHT + 40);
	}

	// 13. Crisp live score numeral
	drawLiveScore(ctx, layout.viewWidth, state);

	ctx.restore();
}
