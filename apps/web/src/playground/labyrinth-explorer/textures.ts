import { type MazeTheme, type Rgb, clamp } from "./types";

export const TEX_SIZE = 64;
export const TEX_MASK = TEX_SIZE - 1;

export type TextureBuffer = {
	rgba: Uint8ClampedArray; // 64 * 64 * 4
	emissive: Uint8Array; // 64 * 64 (0..255 glow immunity from darkness/fog)
};

export type ThemeTextures = {
	standard: TextureBuffer;
	accent: TextureBuffer;
	sconceFrames: readonly [TextureBuffer, TextureBuffer, TextureBuffer];
	floor: TextureBuffer;
	ceiling: TextureBuffer;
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

// Smooth tileable value noise for coherent stone mottling (no TV-static speckle!)
function tileNoise(x: number, y: number, period: number, seed: number): number {
	const fx = (x / TEX_SIZE) * period;
	const fy = (y / TEX_SIZE) * period;
	const x0 = Math.floor(fx);
	const y0 = Math.floor(fy);
	const tx = fx - x0;
	const ty = fy - y0;
	const sx = tx * tx * (3 - 2 * tx);
	const sy = ty * ty * (3 - 2 * ty);
	const x1 = (x0 + 1) % period;
	const y1 = (y0 + 1) % period;
	const a = hash2(x0 % period, y0 % period, seed);
	const b = hash2(x1, y0 % period, seed);
	const c = hash2(x0 % period, y1, seed);
	const d = hash2(x1, y1, seed);
	return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function stoneMottle(x: number, y: number, seed: number): number {
	const coarse = tileNoise(x, y, 8, seed) - 0.5;
	const med = tileNoise(x, y, 16, seed + 31) - 0.5;
	const fine = hash2(x >> 1, y >> 1, seed + 73) - 0.5;
	return coarse * 20 + med * 12 + fine * 7;
}

function createBuffer(): TextureBuffer {
	return {
		rgba: new Uint8ClampedArray(TEX_SIZE * TEX_SIZE * 4),
		emissive: new Uint8Array(TEX_SIZE * TEX_SIZE),
	};
}

function setPx(
	buf: TextureBuffer,
	x: number,
	y: number,
	r: number,
	g: number,
	b: number,
	emissive = 0,
): void {
	if (x < 0 || x >= TEX_SIZE || y < 0 || y >= TEX_SIZE) return;
	const p = y * TEX_SIZE + x;
	const i = p * 4;
	buf.rgba[i] = clamp(Math.round(r), 0, 255);
	buf.rgba[i + 1] = clamp(Math.round(g), 0, 255);
	buf.rgba[i + 2] = clamp(Math.round(b), 0, 255);
	buf.rgba[i + 3] = 255;
	buf.emissive[p] = clamp(Math.round(emissive), 0, 255);
}

// Compute base carved ashlar masonry pixel (shared foundation for standard & sconce walls)
function sampleAshlarWall(
	x: number,
	y: number,
	base: Rgb,
	mortar: Rgb,
	themeId: MazeTheme["id"],
	seed: number,
): { r: number; g: number; b: number } {
	const mottle = stoneMottle(x, y, seed);

	// Top carved cornice frieze (y: 0..6)
	if (y <= 6) {
		const isGroove = y === 0 || y === 5 || y === 6;
		const isLip = y === 2 || y === 4;
		const dentil = y === 3 && x % 8 < 4;
		const shade = isGroove ? 0.58 : isLip ? 1.18 : dentil ? 1.06 : 0.78;
		return {
			r: base.r * shade + mottle * 0.45,
			g: base.g * shade + mottle * 0.45,
			b: base.b * shade + mottle * 0.45,
		};
	}

	// Bottom heavy stone baseboard plinth (y: 57..63)
	if (y >= 57) {
		const isTopEdge = y === 57;
		const isBevel = y === 58;
		const isSeam = x % 32 === 0 && y > 58;
		const shade = isTopEdge ? 0.55 : isBevel ? 1.15 : isSeam ? 0.62 : 0.74 - (y - 58) * 0.035;
		return {
			r: base.r * shade + mottle * 0.4,
			g: base.g * shade + mottle * 0.4,
			b: base.b * shade + mottle * 0.4,
		};
	}

	// 4 staggered ashlar courses (y: 7..56 -> 50px split into 12, 13, 12, 13)
	const relY = y - 7;
	const rowBreaks = [0, 12, 25, 37, 50];
	let row = 0;
	while (row < 3 && relY >= rowBreaks[row + 1]) row += 1;
	const rowH = rowBreaks[row + 1] - rowBreaks[row];
	const ly = relY - rowBreaks[row];

	// Varying block widths per row so walls feel hand-laid rather than rigid bricks
	const rowOffset = [0, 18, 9, 27][row];
	const blockW = row % 2 === 0 ? 32 : 24;
	const sx = (x + rowOffset) % TEX_SIZE;
	const col = Math.floor(sx / blockW);
	const lx = sx % blockW;
	const curBlockW = Math.min(blockW, TEX_SIZE - col * blockW);

	const isMortar = ly === 0 || lx === 0;
	const isTopBevel = ly === 1 && lx > 0;
	const isLeftBevel = lx === 1 && ly > 0;
	const isBotShadow = ly === rowH - 1;
	const isRightShadow = lx === curBlockW - 1;

	let r: number;
	let g: number;
	let b: number;

	if (isMortar) {
		r = mortar.r + mottle * 0.25;
		g = mortar.g + mottle * 0.25;
		b = mortar.b + mottle * 0.25;
	} else {
		const blockVar = (hash2(col * 5 + 3, row * 7 + 11, seed + 51) - 0.5) * 24;
		const tint = (hash2(col, row, seed + 99) - 0.5) * 10;
		let bevel = 1.0;
		if (isTopBevel || isLeftBevel) bevel = 1.15;
		else if (isBotShadow || isRightShadow) bevel = 0.82;

		// Subtle organic stone surface pitting (never repetitive geometric marks)
		const pit = hash2(x >> 1, y >> 1, seed + 131);
		if (pit > 0.965 && ly > 2 && ly < rowH - 2 && lx > 2 && lx < curBlockW - 2) {
			bevel = 0.78;
		} else if (
			ly === 1 &&
			hash2(x, row * 13 + 5, seed + 149) > 0.91
		) {
			// Rare subtle chipped mortar edge
			bevel = 0.74;
		}

		r = (base.r + blockVar + tint * 0.5) * bevel + mottle;
		g = (base.g + blockVar) * bevel + mottle;
		b = (base.b + blockVar - tint * 0.5) * bevel + mottle;
	}

	// Subtle biome weathering near base (moss in Citadel, frost in Glacial, soot in Ember)
	if (y > 46) {
		const damp = ((y - 46) / 11) * tileNoise(x, y, 12, seed + 177);
		if (themeId === "citadel" && damp > 0.28) {
			const m = clamp((damp - 0.28) * 1.4, 0, 0.55);
			r = r * (1 - m) + 34 * m;
			g = g * (1 - m) + 64 * m;
			b = b * (1 - m) + 46 * m;
		} else if (themeId === "frost" && damp > 0.25) {
			const m = clamp((damp - 0.25) * 1.3, 0, 0.45);
			r = r * (1 - m) + 150 * m;
			g = g * (1 - m) + 210 * m;
			b = b * (1 - m) + 235 * m;
		} else if (themeId === "ember" && damp > 0.25) {
			const m = clamp((damp - 0.25) * 1.2, 0, 0.5);
			r *= 1 - m * 0.65;
			g *= 1 - m * 0.72;
			b *= 1 - m * 0.75;
		}
	}

	// Ambient occlusion near ceiling & plinth seams
	const ao =
		y < 11
			? 0.8 + ((y - 7) / 4) * 0.2
			: y > 52
				? 0.78 + ((57 - y) / 5) * 0.22
				: 1;

	return { r: r * ao, g: g * ao, b: b * ao };
}

function buildStandardWall(theme: MazeTheme, seed: number): TextureBuffer {
	const buf = createBuffer();
	for (let y = 0; y < TEX_SIZE; y += 1) {
		for (let x = 0; x < TEX_SIZE; x += 1) {
			const p = sampleAshlarWall(x, y, theme.wallBase, theme.wallMortar, theme.id, seed);
			setPx(buf, x, y, p.r, p.g, p.b, 0);
		}
	}
	return buf;
}

// Wall Type 2: Carved gothic arched pilaster housing a luminous etched arcane rune obelisk
function buildRunePillarWall(theme: MazeTheme, seed: number): TextureBuffer {
	const buf = createBuffer();
	const { wallBase: base, wallMortar: mortar, wallAccent: acc } = theme;

	for (let y = 0; y < TEX_SIZE; y += 1) {
		for (let x = 0; x < TEX_SIZE; x += 1) {
			const mottle = stoneMottle(x, y, seed + 23);
			const dx = Math.abs(x - 31.5);

			// Top cornice & bottom plinth tie seamlessly into standard walls
			if (y <= 6 || y >= 57) {
				const p = sampleAshlarWall(x, y, base, mortar, theme.id, seed);
				setPx(buf, x, y, p.r, p.g, p.b, 0);
				continue;
			}

			// Fluted side pilasters (dx >= 20)
			if (dx >= 20) {
				const flute = Math.sin(((x % 6) / 6) * Math.PI);
				const band = y === 12 || y === 51 || y === 13 || y === 50;
				const shade = band ? 1.16 : 0.72 + flute * 0.36;
				setPx(
					buf,
					x,
					y,
					base.r * shade + mottle * 0.4,
					base.g * shade + mottle * 0.4,
					base.b * shade + mottle * 0.4,
					0,
				);
				continue;
			}

			// Carved gothic frame molding (dx: 16..19)
			if (dx >= 16) {
				const trim = dx < 17.5 ? 0.56 : 1.12;
				setPx(
					buf,
					x,
					y,
					base.r * trim + mottle * 0.3,
					base.g * trim + mottle * 0.3,
					base.b * trim + mottle * 0.3,
					0,
				);
				continue;
			}

			// Pointed gothic arch top inside niche
			const archApex = 9 + dx * 0.65;
			if (y < archApex) {
				const isArchEdge = y >= archApex - 2.2;
				const shade = isArchEdge ? 1.12 : 0.78;
				setPx(
					buf,
					x,
					y,
					base.r * shade + mottle * 0.35,
					base.g * shade + mottle * 0.35,
					base.b * shade + mottle * 0.35,
					0,
				);
				continue;
			}

			// Deep recessed obsidian niche interior
			let r = mortar.r * 0.68 + mottle * 0.2;
			let g = mortar.g * 0.68 + mottle * 0.2;
			let b = mortar.b * 0.68 + mottle * 0.2;
			let em = 0;

			// Geometric arcane rune glyph etched down center
			const inVerticalSpine = dx < 2.2 && y >= 15 && y <= 50;
			const diamondA = Math.abs(dx + Math.abs(y - 25) - 7) < 1.35 && dx <= 7.5;
			const diamondB = Math.abs(dx + Math.abs(y - 39) - 7) < 1.35 && dx <= 7.5;
			const crossBar = Math.abs(y - 32) < 1.2 && dx <= 10.5;
			const cornerNodes =
				(Math.abs(y - 18) < 1.3 || Math.abs(y - 46) < 1.3) &&
				dx >= 4.5 &&
				dx <= 8.5;

			const isGlyph =
				inVerticalSpine || diamondA || diamondB || crossBar || cornerNodes;
			const isHotCore = dx < 1.1 && y >= 17 && y <= 48;

			// Soft ambient rune glow spilling onto recessed niche walls
			const distCenter = Math.hypot(dx * 1.15, (y - 32) * 0.52);
			const glow = clamp(1 - distCenter / 17, 0, 1);
			if (glow > 0) {
				const gm = glow * glow * 0.52;
				r = r * (1 - gm) + acc.r * gm;
				g = g * (1 - gm) + acc.g * gm;
				b = b * (1 - gm) + acc.b * gm;
				em = Math.max(em, glow * glow * 110);
			}

			if (isGlyph) {
				const coreBoost = isHotCore ? 0.52 : 0.16;
				r = acc.r + (255 - acc.r) * coreBoost;
				g = acc.g + (255 - acc.g) * coreBoost;
				b = acc.b + (255 - acc.b) * coreBoost;
				em = isHotCore ? 245 : 210;
			}

			setPx(buf, x, y, r, g, b, em);
		}
	}
	return buf;
}

// Wall Type 3: Carved stone wall with wrought-iron brazier sconce + 3-frame animated flame!
function buildTorchSconceWall(
	theme: MazeTheme,
	seed: number,
	frameIdx: number,
): TextureBuffer {
	const buf = createBuffer();
	const torch = theme.torchRgb;
	const sway = frameIdx === 0 ? -1.1 : frameIdx === 1 ? 0.2 : 1.2;
	const flameH = frameIdx === 0 ? 11 : frameIdx === 1 ? 13 : 10;

	for (let y = 0; y < TEX_SIZE; y += 1) {
		for (let x = 0; x < TEX_SIZE; x += 1) {
			const basePx = sampleAshlarWall(
				x,
				y,
				theme.wallBase,
				theme.wallMortar,
				theme.id,
				seed,
			);
			let { r, g, b } = basePx;
			let em = 0;

			// Warm flickering torchlight pool painted smoothly onto surrounding masonry
			const lightDx = x - (31.5 + sway * 0.35);
			const lightDy = y - 24;
			const lightDist = Math.hypot(lightDx, lightDy);
			if (lightDist < 30) {
				const falloff = Math.pow(1 - lightDist / 30, 1.9);
				const boost = falloff * (frameIdx === 1 ? 0.68 : 0.58);
				r += torch.r * boost;
				g += torch.g * boost;
				b += torch.b * boost;
				em = Math.max(em, falloff * 135);
			}

			const dx = x - 31.5;
			const adx = Math.abs(dx);

			// Soft feathered soot darkening softly rising above the flame (no hard circle edge!)
			if (y >= 8 && y <= 24 && adx < 7) {
				const sx = 1 - adx / 7;
				const sy = 1 - Math.abs(y - 16) / 9;
				const soot = sx * sx * sy * 0.28;
				if (soot > 0) {
					r *= 1 - soot;
					g *= 1 - soot;
					b *= 1 - soot;
				}
			}

			// Wrought-iron sconce wall mount, riveted backplate, tapered stem & fluted brazier cup
			const isBackplate =
				adx <= 4.2 - Math.abs(y - 41) * 0.25 && y >= 36 && y <= 46;
			const isStem = adx <= 1.8 && y >= 30 && y <= 40;
			const isCupBody = y >= 27 && y <= 31 && adx <= 6.2 - (y - 27) * 1.05;
			const isCupRim = y === 26 && adx <= 7.0;
			const isRivet =
				(y === 38 || y === 44) && Math.abs(adx - 2.0) < 0.85;

			if (isBackplate || isStem || isCupBody || isCupRim) {
				const ironOutline =
					(isBackplate && (y === 36 || y === 46 || adx >= 3.4 - Math.abs(y - 41) * 0.25)) ||
					(isCupRim && adx > 6.1) ||
					(isStem && adx > 1.2);
				if (ironOutline) {
					r = 14;
					g = 15;
					b = 20;
					em = 0;
				} else if (isRivet) {
					r = 155;
					g = 122;
					b = 64;
					em = 15;
				} else {
					const ironHi = isCupRim
						? 1.7
						: isCupBody && y === 27
							? 1.3
							: dx < -0.5
								? 1.15
								: 0.68;
					r = 34 * ironHi + (isCupRim ? torch.r * 0.32 : 0);
					g = 38 * ironHi + (isCupRim ? torch.g * 0.22 : 0);
					b = 46 * ironHi + (isCupRim ? torch.b * 0.14 : 0);
					em = isCupRim ? 65 : 0;
				}
			}

			// Animated flickering pixel-art flame above cup (y: 25 - flameH .. 25)
			if (y <= 25 && y >= 25 - flameH) {
				const t = (25 - y) / flameH; // 0 at base, 1 at tip
				const centerX = 31.5 + sway * t * t;
				const halfW = (1 - t * 0.86) * 4.5;
				const fdx = Math.abs(x - centerX);
				if (fdx <= halfW) {
					const inner = 1 - fdx / Math.max(0.5, halfW);
					if (t < 0.45 && inner > 0.4) {
						r = 255;
						g = 248;
						b = 212;
						em = 255;
					} else if (t < 0.78 && inner > 0.2) {
						r = Math.min(255, torch.r * 1.15);
						g = Math.min(255, torch.g * 1.12);
						b = Math.min(255, torch.b * 0.88);
						em = 245;
					} else {
						r = torch.r * 0.92;
						g = torch.g * 0.56;
						b = torch.b * 0.36;
						em = 215;
					}
				}
			}

			// Tiny rising ember pixel
			const emberY = 12 - frameIdx * 2;
			const emberX = 31 + (frameIdx === 2 ? 2 : frameIdx === 0 ? -2 : 0);
			if (x === emberX && y === emberY) {
				r = 255;
				g = 224;
				b = 128;
				em = 240;
			}

			setPx(buf, x, y, r, g, b, em);
		}
	}

	return buf;
}

// Floor Texture: Inlaid dungeon flagstones with beveled joints & carved center diamond medallion
function buildFloorTexture(theme: MazeTheme, seed: number): TextureBuffer {
	const buf = createBuffer();
	const { floorBase: base, floorAccent: acc, wallMortar: mortar } = theme;

	for (let y = 0; y < TEX_SIZE; y += 1) {
		for (let x = 0; x < TEX_SIZE; x += 1) {
			const mottle = stoneMottle(x, y, seed + 401) * 0.72;

			// Large 32x32 primary flagstones with crisp beveled seams
			const tx = x % 32;
			const ty = y % 32;
			const cellX = x >> 5;
			const cellY = y >> 5;

			// Center diamond inlay at tile intersection (32, 32)
			const ddx = Math.abs(x - 31.5);
			const ddy = Math.abs(y - 31.5);
			const manhattan = ddx + ddy;
			const isDiamond = manhattan <= 9.5;
			const isDiamondBorder = manhattan > 8.2 && manhattan <= 10.2;

			let r: number;
			let g: number;
			let b: number;

			if (isDiamondBorder) {
				r = mortar.r * 0.85;
				g = mortar.g * 0.85;
				b = mortar.b * 0.85;
			} else if (isDiamond) {
				const hi = manhattan < 4.5 ? 1.15 : 0.94;
				r = acc.r * hi + mottle * 0.45;
				g = acc.g * hi + mottle * 0.45;
				b = acc.b * hi + mottle * 0.45;
			} else if (tx === 0 || ty === 0) {
				// Deep mortar grout line
				r = mortar.r * 0.78 + mottle * 0.2;
				g = mortar.g * 0.78 + mottle * 0.2;
				b = mortar.b * 0.78 + mottle * 0.2;
			} else {
				const slabVar = (hash2(cellX + 3, cellY + 9, seed + 511) - 0.5) * 14;
				let bevel = 1.0;
				if (tx === 1 || ty === 1) bevel = 1.14;
				else if (tx === 31 || ty === 31) bevel = 0.82;
				else if (tx === 16 || ty === 16) bevel = 0.93; // subtle carved secondary score line

				r = (base.r + slabVar) * bevel + mottle;
				g = (base.g + slabVar) * bevel + mottle;
				b = (base.b + slabVar) * bevel + mottle;
			}

			setPx(buf, x, y, r, g, b, 0);
		}
	}
	return buf;
}

// Ceiling Texture: Deep vaulted coffered stone ceiling with crossed beams & iron bosses
function buildCeilingTexture(theme: MazeTheme, seed: number): TextureBuffer {
	const buf = createBuffer();
	const { ceilBase: base, wallMortar: mortar } = theme;

	for (let y = 0; y < TEX_SIZE; y += 1) {
		for (let x = 0; x < TEX_SIZE; x += 1) {
			const mottle = stoneMottle(x, y, seed + 701) * 0.55;
			const edgeX = Math.min(x, TEX_SIZE - 1 - x);
			const edgeY = Math.min(y, TEX_SIZE - 1 - y);
			const edgeMin = Math.min(edgeX, edgeY);

			const isOuterRib = edgeMin <= 5;
			const isInnerStep = edgeMin >= 6 && edgeMin <= 9;
			const isCenterBoss =
				Math.abs(x - 31.5) <= 4.5 && Math.abs(y - 31.5) <= 4.5;
			const isCrossGroove =
				(Math.abs(x - 31.5) <= 1.5 || Math.abs(y - 31.5) <= 1.5) &&
				edgeMin > 9;

			let shade = 0.68;
			if (isOuterRib) {
				shade = edgeMin === 0 ? 0.55 : edgeMin === 5 ? 1.2 : 0.98;
			} else if (isInnerStep) {
				shade = edgeMin === 6 ? 0.58 : edgeMin === 9 ? 1.05 : 0.82;
			} else if (isCenterBoss) {
				const bossEdge =
					Math.max(Math.abs(x - 31.5), Math.abs(y - 31.5)) > 3.2;
				shade = bossEdge ? 0.6 : 1.18;
			} else if (isCrossGroove) {
				shade = 0.86;
			}

			const r = (base.r * shade + mortar.r * 0.15) + mottle;
			const g = (base.g * shade + mortar.g * 0.15) + mottle;
			const b = (base.b * shade + mortar.b * 0.15) + mottle;
			setPx(buf, x, y, r, g, b, 0);
		}
	}
	return buf;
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
		standard: buildStandardWall(theme, seedBase),
		accent: buildRunePillarWall(theme, seedBase + 17),
		sconceFrames: [
			buildTorchSconceWall(theme, seedBase + 31, 0),
			buildTorchSconceWall(theme, seedBase + 31, 1),
			buildTorchSconceWall(theme, seedBase + 31, 2),
		],
		floor: buildFloorTexture(theme, seedBase + 53),
		ceiling: buildCeilingTexture(theme, seedBase + 71),
	};
	cache.set(theme.id, created);
	return created;
}
