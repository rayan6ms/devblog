import { CANVAS_BG_B, CANVAS_BG_G, CANVAS_BG_R } from "./types";

export const NOISE_Z1 = 83492791;
export const NOISE_Z2 = 196613;

// Detect host endianness once so Uint32Array writes map directly to [R, G, B, A] bytes
// for both WebGL2 gl.RGBA and Canvas2D ImageData with zero per-pixel byte swapping.
const IS_LITTLE_ENDIAN = (() => {
	const buf = new ArrayBuffer(4);
	new Uint32Array(buf)[0] = 0x0a0b0c0d;
	return new Uint8Array(buf)[0] === 0x0d;
})();

export function packRgba(r: number, g: number, b: number, a = 255): number {
	if (IS_LITTLE_ENDIAN) {
		return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
	}
	return ((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff);
}

export const BG_PACKED = packRgba(CANVAS_BG_R, CANVAS_BG_G, CANVAS_BG_B, 255) >>> 0;

export function wrap360(hue: number): number {
	const m = hue % 360;
	return m < 0 ? m + 360 : m;
}

export function lerpHue(a: number, b: number, t: number): number {
	const d = ((b - a + 540) % 360) - 180;
	return wrap360(a + d * t);
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
	if (!m) return { h: 0, s: 0, v: 0 };
	const r = Number.parseInt(m[1], 16) / 255;
	const g = Number.parseInt(m[2], 16) / 255;
	const b = Number.parseInt(m[3], 16) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	let h = 0;

	if (d !== 0) {
		switch (max) {
			case r:
				h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
				break;
			case g:
				h = ((b - r) / d + 2) * 60;
				break;
			case b:
				h = ((r - g) / d + 4) * 60;
				break;
		}
	}

	const s = max === 0 ? 0 : d / max;
	const v = max;
	return { h, s, v };
}

/**
 * Zero-allocation HSV -> packed RGBA uint32 converter.
 * h in [0, 360), s255 in [0, 255], v255 in [0, 255].
 */
export function hsvToPacked(h: number, s255: number, v255: number): number {
	const hue = h >= 0 && h < 360 ? h : wrap360(h);
	const s = s255 <= 0 ? 0 : s255 >= 255 ? 1 : s255 / 255;
	const v = v255 <= 0 ? 0 : v255 >= 255 ? 1 : v255 / 255;

	const c = v * s;
	const h60 = hue / 60;
	const x = c * (1 - Math.abs((h60 % 2) - 1));
	const m = v - c;

	let r1 = 0;
	let g1 = 0;
	let b1 = 0;

	if (h60 < 1) {
		r1 = c;
		g1 = x;
	} else if (h60 < 2) {
		r1 = x;
		g1 = c;
	} else if (h60 < 3) {
		g1 = c;
		b1 = x;
	} else if (h60 < 4) {
		g1 = x;
		b1 = c;
	} else if (h60 < 5) {
		r1 = x;
		b1 = c;
	} else {
		r1 = c;
		b1 = x;
	}

	const r = ((r1 + m) * 255 + 0.5) | 0;
	const g = ((g1 + m) * 255 + 0.5) | 0;
	const b = ((b1 + m) * 255 + 0.5) | 0;
	return packRgba(r, g, b, 255) >>> 0;
}

// 360-entry L1-resident LUT for full saturation/value hues (s=255, v=255).
export const FULL_SV_HUE_LUT = new Uint32Array(360);
for (let h = 0; h < 360; h++) {
	FULL_SV_HUE_LUT[h] = hsvToPacked(h, 255, 255);
}

/**
 * Pack hue (0..359 -> 9 bits) and vMul (0..1 -> 7 bits, 0..127) into a uint16.
 * Used when mono palette shimmers moving particles dynamically.
 */
export function packCellMeta(hue: number, vMul: number): number {
	const hInt = ((Math.round(wrap360(hue)) % 360) + 360) % 360;
	const v7 = Math.max(0, Math.min(127, Math.round(vMul * 127)));
	return (v7 << 9) | hInt;
}

export function unpackMetaHue(meta: number): number {
	return meta & 0x1ff;
}

export function unpackMetaVMul(meta: number): number {
	return ((meta >>> 9) & 0x7f) / 127;
}

// Pure-integer spatial hash matching the original fastNoise bit-for-bit.
export function fastNoiseU16(c: number, r: number, zHash: number): number {
	let n = (Math.imul(c, 73856093) ^ Math.imul(r, 19349663) ^ zHash) | 0;
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 8) & 0xffff;
}

export function fastNoise(c: number, r: number, z: number): number {
	return fastNoiseU16(c, r, Math.imul(z, NOISE_Z1) | 0) / 65535 - 0.5;
}

/**
 * Bit-exact integer equivalent of:
 *   const d = fastNoise(c, r, z);
 *   return Math.abs(d) > 0.02 ? (d >= 0 ? 1 : -1) : 0;
 */
export function fastNoiseDrift(c: number, r: number, zHash: number): number {
	const v16 = fastNoiseU16(c, r, zHash);
	return v16 > 34078 ? 1 : v16 < 31457 ? -1 : 0;
}

/**
 * Bit-exact integer equivalent of: fastNoise(c, r, z) >= 0 ? 1 : -1
 */
export function fastNoiseSign(c: number, r: number, zHash: number): number {
	return fastNoiseU16(c, r, zHash) >= 32768 ? 1 : -1;
}

/**
 * Trilinear value noise in [0, 1] used for mono palette modulation.
 */
export function noiseValue3D(x: number, y: number, z: number): number {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const z0 = Math.floor(z);
	const fx = x - x0;
	const fy = y - y0;
	const fz = z - z0;
	const tx = fx * fx * (3 - 2 * fx);
	const ty = fy * fy * (3 - 2 * fy);
	const tz = fz * fz * (3 - 2 * fz);

	const z0h = Math.imul(z0, NOISE_Z1) | 0;
	const z1h = Math.imul(z0 + 1, NOISE_Z1) | 0;
	const inv = 1 / 65535;

	const c000 = fastNoiseU16(x0, y0, z0h) * inv;
	const c100 = fastNoiseU16(x0 + 1, y0, z0h) * inv;
	const c010 = fastNoiseU16(x0, y0 + 1, z0h) * inv;
	const c110 = fastNoiseU16(x0 + 1, y0 + 1, z0h) * inv;
	const c001 = fastNoiseU16(x0, y0, z1h) * inv;
	const c101 = fastNoiseU16(x0 + 1, y0, z1h) * inv;
	const c011 = fastNoiseU16(x0, y0 + 1, z1h) * inv;
	const c111 = fastNoiseU16(x0 + 1, y0 + 1, z1h) * inv;

	const x00 = c000 + (c100 - c000) * tx;
	const x10 = c010 + (c110 - c010) * tx;
	const x01 = c001 + (c101 - c001) * tx;
	const x11 = c011 + (c111 - c011) * tx;
	const y0i = x00 + (x10 - x00) * ty;
	const y1i = x01 + (x11 - x01) * ty;

	const res = y0i + (y1i - y0i) * tz;
	return res <= 0 ? 0 : res >= 1 ? 1 : res;
}
