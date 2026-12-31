import {
	type Ball,
	type BinaryPongWorld,
	GRID_SIZE,
	type PowerOrb,
} from "./engine";
import type { BinaryTheme, RGB } from "./themes";

function mixRgb(a: RGB, b: RGB, t: number): string {
	const r = Math.round(a.r + (b.r - a.r) * t);
	const g = Math.round(a.g + (b.g - a.g) * t);
	const bl = Math.round(a.b + (b.b - a.b) * t);
	return `rgb(${r},${g},${bl})`;
}

function rgba(c: RGB, a: number): string {
	return `rgba(${c.r},${c.g},${c.b},${a.toFixed(3)})`;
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
	ctx.arcTo(x + w, y, x + w, y + h, radius);
	ctx.arcTo(x + w, y + h, x, y + h, radius);
	ctx.arcTo(x, y + h, x, y, radius);
	ctx.arcTo(x, y, x + w, y, radius);
	ctx.closePath();
}

function drawPowerOrb(
	ctx: CanvasRenderingContext2D,
	orb: PowerOrb,
	cellPx: number,
	theme: BinaryTheme,
	time: number,
): void {
	const cx = orb.x * cellPx;
	const cy = orb.y * cellPx;
	const fadeIn = Math.min(1, orb.age * 4);
	const fadeOut =
		orb.age > orb.maxAge - 1.5
			? Math.max(0, (orb.maxAge - orb.age) / 1.5)
			: 1;
	const alpha = fadeIn * fadeOut;
	if (alpha <= 0.02) return;

	const pulse = 0.5 + 0.5 * Math.sin(time * 5.2 + orb.id * 1.7);
	const baseR = Math.max(8, cellPx * 0.48);

	ctx.save();
	ctx.globalAlpha = alpha;

	// Outer pulsing ring
	ctx.strokeStyle = rgba(theme.accentRgb, 0.32 + pulse * 0.32);
	ctx.lineWidth = Math.max(1.2, cellPx * 0.07);
	ctx.beginPath();
	ctx.arc(cx, cy, baseR * (1.22 + pulse * 0.24), 0, Math.PI * 2);
	ctx.stroke();

	// Crisp circular pill backing
	ctx.fillStyle = theme.accent;
	ctx.beginPath();
	ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
	ctx.fill();

	// Subtle dark inner border for legibility on both light and dark tiles
	ctx.strokeStyle = "rgba(12, 16, 22, 0.45)";
	ctx.lineWidth = 1.25;
	ctx.stroke();

	// Geometric icon in crisp off-white
	ctx.fillStyle = "#faf8f4";
	ctx.strokeStyle = "#faf8f4";
	ctx.lineCap = "round";
	ctx.lineJoin = "round";

	if (orb.kind === "split") {
		// Twin orbs icon (+1 ball)
		const r = baseR * 0.24;
		ctx.beginPath();
		ctx.arc(cx - baseR * 0.26, cy, r, 0, Math.PI * 2);
		ctx.arc(cx + baseR * 0.26, cy, r, 0, Math.PI * 2);
		ctx.fill();
	} else if (orb.kind === "blast") {
		// Crisp 4-point star diamond burst
		const outer = baseR * 0.56;
		const inner = baseR * 0.2;
		ctx.beginPath();
		for (let i = 0; i < 8; i++) {
			const a = (i * Math.PI) / 4;
			const rad = i % 2 === 0 ? outer : inner;
			const px = cx + Math.cos(a) * rad;
			const py = cy + Math.sin(a) * rad;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
		ctx.fill();
	} else {
		// Pierce: double chevron »
		ctx.lineWidth = Math.max(1.5, baseR * 0.17);
		const s = baseR * 0.28;
		ctx.beginPath();
		ctx.moveTo(cx - s * 1.15, cy - s);
		ctx.lineTo(cx - s * 0.15, cy);
		ctx.lineTo(cx - s * 1.15, cy + s);
		ctx.moveTo(cx + s * 0.05, cy - s);
		ctx.lineTo(cx + s * 1.05, cy);
		ctx.lineTo(cx + s * 0.05, cy + s);
		ctx.stroke();
	}

	ctx.restore();
}

function drawBall(
	ctx: CanvasRenderingContext2D,
	ball: Ball,
	cellPx: number,
	theme: BinaryTheme,
): void {
	const teamTheme = theme.teams[ball.team];
	const isPiercing = ball.pierceLeft > 0;
	const baseR = Math.max(4.5, ball.radius * cellPx);
	const r = baseR * (1 + ball.pop * 0.18);

	// Smooth tapered ribbon trail
	if (ball.trail.length > 1) {
		ctx.save();
		for (let i = ball.trail.length - 1; i >= 1; i--) {
			const t = 1 - i / ball.trail.length;
			const pt = ball.trail[i];
			const tr = baseR * (0.28 + t * 0.56);
			ctx.fillStyle = isPiercing
				? rgba(theme.accentRgb, t * 0.34)
				: rgba(teamTheme.ballRgb, t * 0.22);
			ctx.beginPath();
			ctx.arc(pt.x * cellPx, pt.y * cellPx, tr, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}

	const bx = ball.x * cellPx;
	const by = ball.y * cellPx;

	ctx.save();

	// Subtle piercing aura ring
	if (isPiercing) {
		ctx.strokeStyle = theme.accent;
		ctx.lineWidth = Math.max(1.8, cellPx * 0.1);
		ctx.beginPath();
		ctx.arc(bx, by, r * 1.38, 0, Math.PI * 2);
		ctx.stroke();
	}

	// Crisp subtle contact shadow for tactile depth
	ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
	ctx.beginPath();
	ctx.arc(bx, by + Math.max(1, cellPx * 0.06), r * 1.04, 0, Math.PI * 2);
	ctx.fill();

	// Ball body (high contrast against own territory)
	ctx.fillStyle = teamTheme.ballHex;
	ctx.beginPath();
	ctx.arc(bx, by, r, 0, Math.PI * 2);
	ctx.fill();

	// Subtle contrasting outer rim so ball never blends if momentarily near enemy seam
	ctx.strokeStyle =
		ball.team === 0 ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.22)";
	ctx.lineWidth = Math.max(1, cellPx * 0.055);
	ctx.stroke();

	// Minimalist Bauhaus inner core dot (glows accent when charged or piercing!)
	const isCharged = ball.charge >= 0.65;
	ctx.fillStyle = isPiercing || isCharged ? theme.accent : teamTheme.ballCoreHex;
	ctx.beginPath();
	ctx.arc(bx, by, r * (isCharged ? 0.36 : 0.3), 0, Math.PI * 2);
	ctx.fill();

	ctx.restore();
}

export function renderBinaryPong(
	ctx: CanvasRenderingContext2D,
	world: BinaryPongWorld,
	theme: BinaryTheme,
	boardPx: number,
	dpr: number,
	time: number,
): void {
	if (boardPx <= 0) return;

	const cellPx = boardPx / GRID_SIZE;
	const cornerRadius = Math.max(10, Math.min(18, boardPx * 0.032));

	ctx.save();
	ctx.scale(dpr, dpr);
	ctx.clearRect(0, 0, boardPx, boardPx);

	// Clip entire board cleanly inside rounded rectangle
	drawRoundedRectPath(ctx, 0, 0, boardPx, boardPx, cornerRadius);
	ctx.clip();

	// 1. Draw territory tiles with subtle architectural weave & smooth flip transitions
	for (let r = 0; r < GRID_SIZE; r++) {
		const y = r * cellPx;
		// Snap pixel edges to avoid sub-pixel seams between adjacent tiles
		const y0 = Math.floor(y);
		const y1 = Math.ceil(y + cellPx);
		const h = y1 - y0;

		for (let c = 0; c < GRID_SIZE; c++) {
			const idx = r * GRID_SIZE + c;
			const x = c * cellPx;
			const x0 = Math.floor(x);
			const x1 = Math.ceil(x + cellPx);
			const w = x1 - x0;

			const team = world.cells[idx] as 0 | 1;
			const progress = world.flipProgress[idx];
			const checker = ((r + c) & 1) === 1;
			const targetRgb = checker
				? theme.teams[team].tileAltRgb
				: theme.teams[team].tileRgb;

			if (progress >= 0.999) {
				ctx.fillStyle = `rgb(${targetRgb.r},${targetRgb.g},${targetRgb.b})`;
				ctx.fillRect(x0, y0, w, h);
			} else {
				const prev = world.prevTeam[idx] as 0 | 1;
				const prevRgb = checker
					? theme.teams[prev].tileAltRgb
					: theme.teams[prev].tileRgb;
				// Smooth cubic ease-out
				const ease = 1 - Math.pow(1 - progress, 3);
				ctx.fillStyle = mixRgb(prevRgb, targetRgb, ease);
				ctx.fillRect(x0, y0, w, h);

				// Subtle tactile highlight pop on the newly captured tile
				const flash = Math.sin(progress * Math.PI);
				if (flash > 0.05) {
					const inset = cellPx * 0.14 * (1 - ease);
					ctx.fillStyle = rgba(theme.accentRgb, flash * 0.22);
					ctx.fillRect(
						x0 + inset,
						y0 + inset,
						Math.max(1, w - inset * 2),
						Math.max(1, h - inset * 2),
					);
				}
			}
		}
	}

	// 2. Ultra-subtle hairline architectural grid (barely there — adds crisp tactile craft)
	if (cellPx >= 11) {
		ctx.strokeStyle = "rgba(128, 128, 128, 0.075)";
		ctx.lineWidth = 0.75;
		ctx.beginPath();
		for (let i = 1; i < GRID_SIZE; i++) {
			const pos = Math.round(i * cellPx) + 0.5;
			ctx.moveTo(pos, 0);
			ctx.lineTo(pos, boardPx);
			ctx.moveTo(0, pos);
			ctx.lineTo(boardPx, pos);
		}
		ctx.stroke();
	}

	// 3. Impact & power shockwaves
	for (const w of world.waves) {
		const alpha = Math.max(0, w.life / w.maxLife);
		const colorRgb = w.isAccent
			? theme.accentRgb
			: theme.teams[w.team].ballRgb;
		ctx.strokeStyle = rgba(colorRgb, alpha * (w.isAccent ? 0.65 : 0.3));
		ctx.lineWidth = Math.max(1.2, cellPx * (w.isAccent ? 0.1 : 0.065));
		ctx.beginPath();
		ctx.arc(w.x * cellPx, w.y * cellPx, w.radius * cellPx, 0, Math.PI * 2);
		ctx.stroke();
	}

	// 4. Power orbs along the contested border
	for (const orb of world.orbs) {
		drawPowerOrb(ctx, orb, cellPx, theme, time);
	}

	// 5. Balls & comet trails (faded gently once victory settles)
	const ballAlpha =
		world.phase === "victory"
			? Math.max(0.25, Math.min(1, world.phaseTimer / 1.4))
			: 1;
	ctx.save();
	ctx.globalAlpha = ballAlpha;
	for (const ball of world.balls) {
		drawBall(ctx, ball, cellPx, theme);
	}
	ctx.restore();

	// 6. Clean matte inner frame hairline
	drawRoundedRectPath(ctx, 0.5, 0.5, boardPx - 1, boardPx - 1, cornerRadius);
	ctx.strokeStyle = theme.border;
	ctx.lineWidth = 1.5;
	ctx.stroke();

	ctx.restore();
}
