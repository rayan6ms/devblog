const TAU = Math.PI * 2;

export type CelestialSprites = {
	earth: HTMLCanvasElement;
	clouds: HTMLCanvasElement;
	moon: HTMLCanvasElement;
};

let cachedSprites: CelestialSprites | null = null;

function hash2(ix: number, iy: number, seed: number): number {
	let n =
		Math.imul(ix, 374_761_393) +
		Math.imul(iy, 668_265_263) +
		Math.imul(seed, 1_442_695_041);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);

	const a = hash2(ix, iy, seed);
	const b = hash2(ix + 1, iy, seed);
	const c = hash2(ix, iy + 1, seed);
	const d = hash2(ix + 1, iy + 1, seed);

	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 5): number {
	let value = 0;
	let amp = 0.5;
	let freq = 1;
	let norm = 0;
	for (let i = 0; i < octaves; i += 1) {
		value += amp * valueNoise2D(x * freq, y * freq, seed + i * 31);
		norm += amp;
		amp *= 0.5;
		freq *= 2.04;
	}
	return value / norm;
}

function clamp01(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function buildEarthCanvas(size: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;

	const img = ctx.createImageData(size, size);
	const data = img.data;
	const half = size * 0.5;
	const invR = 1 / (half - 1);

	// Directional sun from upper-left-front
	const lx = -0.58;
	const ly = -0.44;
	const lz = 0.685;

	for (let py = 0; py < size; py += 1) {
		const ny = (py + 0.5 - half) * invR;
		for (let px = 0; px < size; px += 1) {
			const nx = (px + 0.5 - half) * invR;
			const r2 = nx * nx + ny * ny;
			if (r2 > 1) continue;

			const nz = Math.sqrt(Math.max(0, 1 - r2));
			const r = Math.sqrt(r2);
			// Smooth anti-aliased edge alpha
			const edgeAlpha = clamp01((1 - r) * half * 0.85);

			// Spherical coordinates mapped smoothly onto globe
			const lon = Math.atan2(nx, nz);
			const lat = Math.asin(clamp01(Math.abs(ny)) * Math.sign(ny));
			const u = lon * 1.45 + 3.1;
			const v = lat * 1.55 + 2.2;

			// Continent elevation via warped fBM
			const warpX = fbm(u * 0.9 + 5.2, v * 0.9 + 1.3, 19, 3) * 0.7;
			const warpY = fbm(u * 0.9 + 9.4, v * 0.9 + 6.7, 43, 3) * 0.7;
			const elev = fbm(u + warpX, v + warpY, 101, 5);
			const detail = fbm(u * 3.2, v * 3.2, 211, 3);
			const absLat = Math.abs(ny);

			const iceThreshold = 0.87 - detail * 0.09;
			const seaLevel = 0.505;

			let cr: number;
			let cg: number;
			let cb: number;
			let isLand = false;

			if (absLat > iceThreshold) {
				// Polar ice sheets
				cr = 226;
				cg = 240;
				cb = 250;
			} else if (elev < seaLevel) {
				// Ocean bathymetry: deep abyss -> mid ocean -> turquoise coastal shelf
				const depth = clamp01((seaLevel - elev) / 0.28);
				const shelf = clamp01(1 - depth * 3.2);
				cr = mix(8, 22, 1 - depth) + shelf * 14;
				cg = mix(28, 84, 1 - depth) + shelf * 46;
				cb = mix(68, 148, 1 - depth) + shelf * 36;

				// Specular sun glint on water
				const hx = lx;
				const hy = ly;
				const hz = lz + 1;
				const hLen = Math.hypot(hx, hy, hz) || 1;
				const ndh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
				const spec = Math.pow(ndh, 28) * 0.42;
				cr += spec * 170;
				cg += spec * 205;
				cb += spec * 235;
			} else {
				isLand = true;
				const landH = clamp01((elev - seaLevel) / 0.28);
				const moisture = fbm(u * 1.4 + 12.1, v * 1.4 - 4.7, 307, 4);
				const aridity = clamp01(1 - Math.abs(absLat - 0.34) * 2.7) * clamp01(1.15 - moisture);

				// Coastal lowlands -> forest -> savanna/desert -> rocky highlands -> snow peaks
				let lr = mix(42, 74, landH);
				let lg = mix(128, 108, landH);
				let lb = mix(72, 62, landH);

				// Blend warm ochre desert zones
				lr = mix(lr, 186, aridity * 0.72);
				lg = mix(lg, 152, aridity * 0.65);
				lb = mix(lb, 98, aridity * 0.55);

				// Mountain ridges & high snow
				if (landH > 0.62) {
					const m = clamp01((landH - 0.62) / 0.35);
					lr = mix(lr, 156, m * 0.75);
					lg = mix(lg, 150, m * 0.75);
					lb = mix(lb, 144, m * 0.75);
					if (landH > 0.8) {
						const s = clamp01((landH - 0.8) / 0.18);
						lr = mix(lr, 232, s);
						lg = mix(lg, 238, s);
						lb = mix(lb, 245, s);
					}
				}

				const micro = (detail - 0.5) * 24;
				cr = lr + micro;
				cg = lg + micro;
				cb = lb + micro * 0.8;
			}

			// Directional lighting + smooth twilight terminator
			const ndl = nx * lx + ny * ly + nz * lz;
			const dayFactor = clamp01((ndl + 0.12) / 0.92);
			const light = 0.085 + 0.96 * Math.pow(dayFactor, 0.85);

			cr *= light;
			cg *= light;
			cb *= light;

			// Warm golden twilight scatter right along the terminator band
			const twilight = Math.exp(-Math.pow((ndl + 0.02) / 0.12, 2));
			cr += twilight * 24;
			cg += twilight * 10;
			cb += twilight * 4;

			// Night-side golden city lights on temperate land masses
			if (isLand && ndl < -0.05 && absLat < 0.7) {
				const nightStrength = clamp01((-ndl - 0.05) / 0.25);
				const cityCluster = fbm(u * 5.5, v * 5.5, 509, 3);
				const sparkle = hash2(Math.floor(px * 0.75), Math.floor(py * 0.75), 719);
				if (cityCluster > 0.57 && sparkle > 0.78) {
					const glow = nightStrength * ((cityCluster - 0.57) / 0.43) * 1.4;
					cr += 255 * glow;
					cg += 196 * glow;
					cb += 92 * glow;
				}
			}

			// Atmospheric Rayleigh Fresnel blue rim scattering
			const fresnel = Math.pow(1 - nz, 2.7);
			const rimSun = clamp01(0.32 + Math.max(0, ndl) * 0.95);
			cr = mix(cr, 96, fresnel * 0.52 * rimSun);
			cg = mix(cg, 186, fresnel * 0.62 * rimSun);
			cb = mix(cb, 255, fresnel * 0.82 * rimSun);

			const idx = (py * size + px) * 4;
			data[idx] = Math.max(0, Math.min(255, Math.round(cr)));
			data[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
			data[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
			data[idx + 3] = Math.round(edgeAlpha * 255);
		}
	}

	ctx.putImageData(img, 0, 0);
	return canvas;
}

function buildCloudsCanvas(size: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;

	const img = ctx.createImageData(size, size);
	const data = img.data;
	const half = size * 0.5;
	const invR = 1 / (half - 1);

	for (let py = 0; py < size; py += 1) {
		const ny = (py + 0.5 - half) * invR;
		for (let px = 0; px < size; px += 1) {
			const nx = (px + 0.5 - half) * invR;
			const r2 = nx * nx + ny * ny;
			if (r2 > 1) continue;

			const nz = Math.sqrt(Math.max(0, 1 - r2));
			const lon = Math.atan2(nx, nz);
			const lat = Math.asin(clamp01(Math.abs(ny)) * Math.sign(ny));
			// Streaky zonal cloud bands
			const u = lon * 1.9 + Math.sin(lat * 4.5) * 0.35 + 7.1;
			const v = lat * 2.8 + 4.3;

			const n = fbm(u, v, 881, 4);
			const cloud = clamp01((n - 0.54) / 0.24);
			if (cloud <= 0.01) continue;

			const edgeFade = clamp01((1 - Math.sqrt(r2)) * half * 0.7);
			const alpha = cloud * 0.52 * edgeFade;

			const idx = (py * size + px) * 4;
			data[idx] = 240;
			data[idx + 1] = 248;
			data[idx + 2] = 255;
			data[idx + 3] = Math.round(alpha * 255);
		}
	}

	ctx.putImageData(img, 0, 0);
	return canvas;
}

function buildMoonCanvas(size: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;

	const img = ctx.createImageData(size, size);
	const data = img.data;
	const half = size * 0.5;
	const invR = 1 / (half - 1);

	const lx = -0.58;
	const ly = -0.44;
	const lz = 0.685;

	// Deterministic craters
	const craters: Array<{ x: number; y: number; r: number; depth: number }> = [];
	for (let i = 0; i < 26; i += 1) {
		const a = hash2(i, 1, 919) * TAU;
		const d = Math.sqrt(hash2(i, 2, 919)) * 0.82;
		const cr = 0.045 + Math.pow(hash2(i, 3, 919), 2.1) * 0.19;
		craters.push({
			x: Math.cos(a) * d,
			y: Math.sin(a) * d,
			r: cr,
			depth: 0.4 + hash2(i, 4, 919) * 0.6,
		});
	}

	for (let py = 0; py < size; py += 1) {
		const ny = (py + 0.5 - half) * invR;
		for (let px = 0; px < size; px += 1) {
			const nx = (px + 0.5 - half) * invR;
			const r2 = nx * nx + ny * ny;
			if (r2 > 1) continue;

			const nz = Math.sqrt(Math.max(0, 1 - r2));
			const edgeAlpha = clamp01((1 - Math.sqrt(r2)) * half * 0.85);

			const mare = fbm(nx * 2.2 + 4.1, ny * 2.2 + 2.7, 613, 4);
			const regolith = fbm(nx * 8.5 + 1.2, ny * 8.5 + 8.3, 641, 3);
			// Dark basaltic plains (maria) vs brighter highlands
			let albedo = mare < 0.47 ? mix(108, 152, mare / 0.47) : mix(156, 206, (mare - 0.47) / 0.53);
			albedo += (regolith - 0.5) * 28;

			// Perturb surface normal subtly for craters
			let pnx = nx;
			let pny = ny;
			for (const c of craters) {
				const dx = nx - c.x;
				const dy = ny - c.y;
				const dist = Math.hypot(dx, dy);
				if (dist < c.r * 1.18) {
					const t = dist / c.r;
					if (t < 0.84) {
						// Bowl interior
						albedo -= (1 - t / 0.84) * 22 * c.depth;
						pnx -= (dx / (c.r || 1)) * 0.35 * c.depth;
						pny -= (dy / (c.r || 1)) * 0.35 * c.depth;
					} else {
						// Bright raised rim
						const rim = 1 - Math.abs(t - 0.96) / 0.22;
						if (rim > 0) {
							albedo += rim * 24 * c.depth;
							pnx += (dx / (c.r || 1)) * 0.25 * rim * c.depth;
							pny += (dy / (c.r || 1)) * 0.25 * rim * c.depth;
						}
					}
				}
			}

			const pLen = Math.hypot(pnx, pny, nz) || 1;
			const ndl = (pnx * lx + pny * ly + nz * lz) / pLen;
			const light = 0.08 + 0.96 * Math.pow(clamp01((ndl + 0.08) / 0.95), 0.9);

			const base = albedo * light;
			const idx = (py * size + px) * 4;
			data[idx] = Math.max(0, Math.min(255, Math.round(base * 0.98)));
			data[idx + 1] = Math.max(0, Math.min(255, Math.round(base * 0.99)));
			data[idx + 2] = Math.max(0, Math.min(255, Math.round(base * 1.04)));
			data[idx + 3] = Math.round(edgeAlpha * 255);
		}
	}

	ctx.putImageData(img, 0, 0);
	return canvas;
}

export function getCelestialSprites(): CelestialSprites {
	if (!cachedSprites) {
		cachedSprites = {
			earth: buildEarthCanvas(420),
			clouds: buildCloudsCanvas(380),
			moon: buildMoonCanvas(224),
		};
	}
	return cachedSprites;
}
