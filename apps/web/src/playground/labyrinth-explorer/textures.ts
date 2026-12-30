import { type MazeTheme, type Rgb, clamp } from "./types";

export const TEX_SIZE = 64;

export type ThemeTextures = {
	standard: HTMLCanvasElement;
	accent: HTMLCanvasElement;
};

const cache = new Map<string, ThemeTextures>();

function hash2(x: number, y: number, seed: number): number {
	let n =
		Math.imul(x, 374_761_393) +
		Math.imul(y, 668_265_263) +
		Math.imul(seed, 1_442_695_041);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

function buildWallTexture(
	base: Rgb,
	mortar: Rgb,
	accent: Rgb,
	seed: number,
	accented: boolean,
): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = TEX_SIZE;
	canvas.height = TEX_SIZE;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;

	const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
	const data = img.data;

	for (let y = 0; y < TEX_SIZE; y += 1) {
		const brickRow = Math.floor(y / 16);
		const rowOffset = (brickRow % 2) * 16;
		const localY = y % 16;
		const isTopTrim = y < 5 || y >= TEX_SIZE - 5;

		for (let x = 0; x < TEX_SIZE; x += 1) {
			const bx = (x + rowOffset) % 32;
			const brickCol = Math.floor((x + rowOffset) / 32);
			const isMortar =
				!isTopTrim && (localY === 0 || localY === 15 || bx === 0 || bx === 31);

			const grain = (hash2(x, y, seed) - 0.5) * 20;
			const brickTone = (hash2(brickCol, brickRow, seed + 77) - 0.5) * 22;

			let r: number;
			let g: number;
			let b: number;

			if (isTopTrim) {
				// Carved stone trim cornice at top & bottom of every corridor wall
				const bevel = y === 4 || y === TEX_SIZE - 5 ? 1.18 : 0.78;
				r = base.r * bevel + grain * 0.5;
				g = base.g * bevel + grain * 0.5;
				b = base.b * bevel + grain * 0.5;
			} else if (isMortar) {
				r = mortar.r + grain * 0.4;
				g = mortar.g + grain * 0.4;
				b = mortar.b + grain * 0.4;
			} else {
				// Subtle top-left bevel highlight on each stone block
				const bevel =
					localY === 1 || bx === 1 ? 1.12 : localY === 14 || bx === 30 ? 0.86 : 1.0;
				r = (base.r + brickTone) * bevel + grain;
				g = (base.g + brickTone) * bevel + grain;
				b = (base.b + brickTone) * bevel + grain;
			}

			// Accented walls feature a sleek recessed glowing rune / energy strip!
			if (accented) {
				const isStripe = y >= 28 && y <= 35;
				const isCore = y >= 30 && y <= 33;
				const isRuneGap = x % 16 < 3 || x % 16 > 12;
				if (isStripe && !isRuneGap) {
					const mix = isCore ? 0.88 : 0.42;
					r = r * (1 - mix) + accent.r * mix;
					g = g * (1 - mix) + accent.g * mix;
					b = b * (1 - mix) + accent.b * mix;
				}
			}

			// Ambient occlusion darkening near ceiling & floor seams
			const ao =
				y < 8
					? 0.78 + (y / 8) * 0.22
					: y > TEX_SIZE - 8
						? 0.74 + ((TEX_SIZE - y) / 8) * 0.26
						: 1;

			const idx = (y * TEX_SIZE + x) * 4;
			data[idx] = clamp(Math.round(r * ao), 0, 255);
			data[idx + 1] = clamp(Math.round(g * ao), 0, 255);
			data[idx + 2] = clamp(Math.round(b * ao), 0, 255);
			data[idx + 3] = 255;
		}
	}

	ctx.putImageData(img, 0, 0);
	return canvas;
}

export function getThemeTextures(theme: MazeTheme): ThemeTextures {
	const existing = cache.get(theme.id);
	if (existing) return existing;

	const seedBase =
		theme.id === "citadel"
			? 101
			: theme.id === "obsidian"
				? 202
				: theme.id === "ember"
					? 303
					: 404;

	const created: ThemeTextures = {
		standard: buildWallTexture(
			theme.wallBase,
			theme.wallMortar,
			theme.wallAccent,
			seedBase,
			false,
		),
		accent: buildWallTexture(
			theme.wallBase,
			theme.wallMortar,
			theme.wallAccent,
			seedBase + 17,
			true,
		),
	};
	cache.set(theme.id, created);
	return created;
}
