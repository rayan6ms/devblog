import { type AntColonyEngine } from "./engine";
import {
	type AntEntity,
	type FallenAnt,
	type FoodPatch,
	type RockObstacle,
	type SpiderEntity,
	TAU,
	clamp,
} from "./types";

function hash2(x: number, y: number): number {
	let n = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

export class AntTerrariumRenderer {
	private terrainCanvas: HTMLCanvasElement | null = null;
	private rocksCanvas: HTMLCanvasElement | null = null;
	private terrainVersion = -1;
	private terrainW = 0;
	private terrainH = 0;

	private pheroCanvas: HTMLCanvasElement | null = null;
	private pheroCtx: CanvasRenderingContext2D | null = null;
	private pheroImg: ImageData | null = null;
	private vigGrad: CanvasGradient | null = null;
	private vigCtx: CanvasRenderingContext2D | null = null;
	private vigW = 0;
	private vigH = 0;

	private ensureTerrain(engine: AntColonyEngine): {
		soil: HTMLCanvasElement;
		rocks: HTMLCanvasElement;
	} {
		if (
			this.terrainCanvas &&
			this.rocksCanvas &&
			this.terrainVersion === engine.terrainVersion &&
			this.terrainW === engine.worldW &&
			this.terrainH === engine.worldH
		) {
			return { soil: this.terrainCanvas, rocks: this.rocksCanvas };
		}

		const c = this.terrainCanvas ?? document.createElement("canvas");
		c.width = engine.worldW;
		c.height = engine.worldH;
		this.terrainCanvas = c;

		const rc = this.rocksCanvas ?? document.createElement("canvas");
		rc.width = engine.worldW;
		rc.height = engine.worldH;
		this.rocksCanvas = rc;

		this.terrainVersion = engine.terrainVersion;
		this.terrainW = engine.worldW;
		this.terrainH = engine.worldH;

		const ctx = c.getContext("2d");
		const rCtx = rc.getContext("2d");
		if (!ctx || !rCtx) return { soil: c, rocks: rc };

		const b = engine.biome;
		const W = engine.worldW;
		const H = engine.worldH;

		// 1. Rich warm forest-floor base soil gradient
		const baseGrad = ctx.createRadialGradient(
			W * 0.48,
			H * 0.46,
			40,
			W * 0.5,
			H * 0.5,
			Math.max(W, H) * 0.78,
		);
		baseGrad.addColorStop(0, b.soilMid);
		baseGrad.addColorStop(0.65, b.soilBase);
		baseGrad.addColorStop(1, b.soilDark);
		ctx.fillStyle = baseGrad;
		ctx.fillRect(0, 0, W, H);

		// 2. Organic mottled loam & moist soil undulations
		for (let i = 0; i < 42; i += 1) {
			const hx = hash2(i * 13 + engine.biomeIdx * 7, 19);
			const hy = hash2(i * 29 + 5, engine.biomeIdx * 11 + 3);
			const hr = hash2(i * 7, 91);
			const px = hx * W;
			const py = hy * H;
			const r = 45 + hr * 120;
			const g = ctx.createRadialGradient(px, py, 6, px, py, r);
			const isLight = i % 3 === 0;
			g.addColorStop(0, isLight ? "rgba(218, 178, 128, 0.055)" : "rgba(12, 8, 5, 0.14)");
			g.addColorStop(1, "rgba(0, 0, 0, 0)");
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(px, py, r, 0, TAU);
			ctx.fill();
		}

		// 3. Soft dappled forest canopy sunlight pools
		for (let i = 0; i < 8; i += 1) {
			const px = (0.14 + hash2(i + 41, engine.biomeIdx + 2) * 0.72) * W;
			const py = (0.14 + hash2(i + 73, engine.biomeIdx + 9) * 0.72) * H;
			const r = 90 + hash2(i + 17, 55) * 140;
			const g = ctx.createRadialGradient(px, py, 10, px, py, r);
			g.addColorStop(0, b.sunDapple);
			g.addColorStop(1, "rgba(0, 0, 0, 0)");
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.arc(px, py, r, 0, TAU);
			ctx.fill();
		}

		// 4. Fine organic soil grains & tiny pebbles
		for (let i = 0; i < 650; i += 1) {
			const px = hash2(i * 3 + 1, 17) * W;
			const py = hash2(i * 5 + 9, 43) * H;
			const r = 0.7 + hash2(i, 101) * 1.6;
			ctx.fillStyle =
				i % 4 === 0
					? "rgba(245, 220, 180, 0.08)"
					: i % 3 === 0
						? "rgba(10, 7, 5, 0.24)"
						: "rgba(145, 118, 92, 0.11)";
			ctx.beginPath();
			ctx.arc(px, py, r, 0, TAU);
			ctx.fill();
		}

		// 5. Biome-specific botanical leaf litter, twigs, fern fronds & clover framing the terrarium
		const litterCount = b.id === "autumn" ? 36 : b.id === "fern" ? 32 : 28;
		for (let i = 0; i < litterCount; i += 1) {
			const edgeBias = i < Math.round(litterCount * 0.72);
			let lx = hash2(i * 19 + 3, 27 + engine.biomeIdx * 5) * W;
			let ly = hash2(i * 23 + 7, 61 + engine.biomeIdx * 7) * H;
			if (edgeBias) {
				if (i % 4 === 0) lx = 18 + hash2(i, 9) * 105;
				else if (i % 4 === 1) lx = W - 18 - hash2(i, 11) * 105;
				else if (i % 4 === 2) ly = 18 + hash2(i, 13) * 85;
				else ly = H - 18 - hash2(i, 15) * 85;
			}
			const ang = hash2(i + 5, 83) * TAU;
			const len = 14 + hash2(i + 3, 97) * 13;
			const col = b.leafColors[i % b.leafColors.length];
			if (i % 6 === 5) {
				this.drawTwig(ctx, lx, ly, len * 1.15, ang, b.id === "redclay" ? "#5e3c29" : "#4a3524");
			} else if (b.id === "fern" && i % 3 !== 2) {
				if (i % 3 === 0) {
					this.drawFernFrond(ctx, lx, ly, len * 1.25, ang, col);
				} else {
					this.drawCloverTuft(ctx, lx, ly, len * 0.55, ang, col);
				}
			} else {
				const leafKind =
					b.id === "autumn"
						? i % 3 === 0
							? "oak"
							: "maple"
						: b.id === "forest"
							? i % 2 === 0
								? "oak"
								: "elm"
							: b.id === "redclay"
								? i % 2 === 0
									? "eucalyptus"
									: "oak"
								: "elm";
				this.drawFallenLeaf(ctx, lx, ly, len, ang, col, leafKind);
			}
		}

		// 6. Sculpted Anthill Earthen Mound
		this.drawAnthillMound(ctx, engine);

		// 7. Wolf Spider Silk-Lined Crevice Den
		this.drawSpiderBurrow(ctx, engine);

		// 8. Mossy Weathered Boulders (cached on separate layer above pheromones so trails wrap cleanly around rocks!)
		rCtx.clearRect(0, 0, W, H);
		for (const rock of engine.rocks) {
			this.drawRock(rCtx, rock, b);
		}

		return { soil: c, rocks: rc };
	}

	private drawFallenLeaf(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		len: number,
		angle: number,
		color: string,
		kind: "oak" | "maple" | "elm" | "eucalyptus" = "oak",
	): void {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		ctx.globalAlpha = 0.68;

		const traceLeafPath = (ox: number, oy: number) => {
			ctx.beginPath();
			if (kind === "maple") {
				// Classic 5-lobed palmate autumn maple leaf with notched base
				const r = len * 0.56;
				ctx.moveTo(ox - r * 0.72, oy);
				ctx.lineTo(ox - r * 0.68, oy - r * 0.42);
				ctx.lineTo(ox - r * 0.34, oy - r * 0.34);
				ctx.lineTo(ox - r * 0.22, oy - r * 0.88);
				ctx.lineTo(ox + r * 0.08, oy - r * 0.54);
				ctx.lineTo(ox + r * 0.32, oy - r * 0.72);
				ctx.lineTo(ox + r * 0.36, oy - r * 0.34);
				ctx.lineTo(ox + r * 1.0, oy);
				ctx.lineTo(ox + r * 0.36, oy + r * 0.34);
				ctx.lineTo(ox + r * 0.32, oy + r * 0.72);
				ctx.lineTo(ox + r * 0.08, oy + r * 0.54);
				ctx.lineTo(ox - r * 0.22, oy + r * 0.88);
				ctx.lineTo(ox - r * 0.34, oy + r * 0.34);
				ctx.lineTo(ox - r * 0.68, oy + r * 0.42);
				ctx.closePath();
			} else if (kind === "oak") {
				// Sculpted wavy-lobed woodland oak leaf
				const r = len * 0.68;
				ctx.moveTo(ox - r, oy);
				ctx.quadraticCurveTo(ox - r * 0.62, oy - r * 0.42, ox - r * 0.36, oy - r * 0.24);
				ctx.quadraticCurveTo(ox - r * 0.1, oy - r * 0.56, ox + r * 0.18, oy - r * 0.3);
				ctx.quadraticCurveTo(ox + r * 0.48, oy - r * 0.5, ox + r * 0.72, oy - r * 0.22);
				ctx.quadraticCurveTo(ox + r * 1.04, oy, ox + r * 0.72, oy + r * 0.22);
				ctx.quadraticCurveTo(ox + r * 0.48, oy + r * 0.5, ox + r * 0.18, oy + r * 0.3);
				ctx.quadraticCurveTo(ox - r * 0.1, oy + r * 0.56, ox - r * 0.36, oy + r * 0.24);
				ctx.quadraticCurveTo(ox - r * 0.62, oy + r * 0.42, ox - r, oy);
				ctx.closePath();
			} else if (kind === "eucalyptus") {
				// Slender sickle-curved dry redclay eucalyptus leaf
				const r = len * 0.78;
				ctx.moveTo(ox - r, oy + r * 0.12);
				ctx.quadraticCurveTo(ox - r * 0.08, oy - r * 0.44, ox + r, oy - r * 0.06);
				ctx.quadraticCurveTo(ox + r * 0.02, oy + r * 0.08, ox - r, oy + r * 0.12);
				ctx.closePath();
			} else {
				// Tapered woodland elm leaf
				const r = len * 0.66;
				ctx.moveTo(ox - r, oy);
				ctx.quadraticCurveTo(ox - r * 0.15, oy - r * 0.56, ox + r, oy);
				ctx.quadraticCurveTo(ox - r * 0.15, oy + r * 0.56, ox - r, oy);
				ctx.closePath();
			}
		};

		// Soft contact shadow
		ctx.fillStyle = "rgba(8, 5, 3, 0.38)";
		traceLeafPath(1.8, 2.2);
		ctx.fill();

		// Leaf blade with subtle warm midrib fold shading
		ctx.fillStyle = color;
		ctx.strokeStyle = "rgba(18, 11, 6, 0.45)";
		ctx.lineWidth = 0.8;
		traceLeafPath(0, 0);
		ctx.fill();

		// Clipped upper-half sunlit sheen for natural botanical curvature
		ctx.save();
		ctx.clip();
		const sheen = ctx.createLinearGradient(0, -len * 0.55, 0, len * 0.45);
		sheen.addColorStop(0, "rgba(255, 245, 210, 0.2)");
		sheen.addColorStop(0.48, "rgba(255, 245, 210, 0.03)");
		sheen.addColorStop(0.52, "rgba(12, 8, 4, 0.14)");
		sheen.addColorStop(1, "rgba(12, 8, 4, 0.04)");
		ctx.fillStyle = sheen;
		ctx.fillRect(-len, -len, len * 2, len * 2);
		ctx.restore();

		traceLeafPath(0, 0);
		ctx.stroke();

		// Crisp petiole stem + anatomically contained botanical veins
		ctx.strokeStyle = "rgba(255, 240, 210, 0.28)";
		ctx.lineWidth = 0.8;
		ctx.lineCap = "round";
		ctx.beginPath();
		if (kind === "maple") {
			const r = len * 0.56;
			ctx.moveTo(-r * 1.12, 0);
			ctx.lineTo(r * 0.78, 0);
			ctx.moveTo(-r * 0.52, 0);
			ctx.lineTo(-r * 0.2, -r * 0.72);
			ctx.moveTo(-r * 0.52, 0);
			ctx.lineTo(-r * 0.2, r * 0.72);
			ctx.moveTo(-r * 0.58, 0);
			ctx.lineTo(-r * 0.62, -r * 0.34);
			ctx.moveTo(-r * 0.58, 0);
			ctx.lineTo(-r * 0.62, r * 0.34);
		} else if (kind === "eucalyptus") {
			// Single curved midrib following the sickle blade cleanly inside its silhouette
			const r = len * 0.78;
			ctx.moveTo(-r * 1.18, r * 0.18);
			ctx.quadraticCurveTo(-r * 0.05, -r * 0.16, r * 0.84, -r * 0.05);
		} else {
			const r = len * 0.62;
			ctx.moveTo(-r * 1.18, 0);
			ctx.lineTo(r * 0.8, 0);
			for (const vx of [-0.36, 0.0, 0.34]) {
				const span = vx === 0 ? 0.24 : 0.18;
				ctx.moveTo(r * vx, 0);
				ctx.lineTo(r * (vx + 0.22), -r * span);
				ctx.moveTo(r * vx, 0);
				ctx.lineTo(r * (vx + 0.22), r * span);
			}
		}
		ctx.stroke();

		ctx.restore();
	}

	private drawFernFrond(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		len: number,
		angle: number,
		color: string,
	): void {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		ctx.globalAlpha = 0.72;

		const pairs = 6;
		// Shadow under frond
		ctx.fillStyle = "rgba(6, 10, 6, 0.34)";
		ctx.beginPath();
		ctx.ellipse(2, 2.5, len * 0.62, len * 0.24, 0, 0, TAU);
		ctx.fill();

		// Paired tapered pinnae leaflets along curving stem
		ctx.fillStyle = color;
		ctx.strokeStyle = "rgba(14, 24, 12, 0.45)";
		ctx.lineWidth = 0.65;
		for (let i = 0; i < pairs; i += 1) {
			const t = i / (pairs - 1);
			const bx = -len * 0.52 + t * len * 0.96;
			const by = Math.sin(t * Math.PI) * 1.6;
			const leafLen = len * (0.34 - t * 0.2) * (0.7 + 0.3 * Math.sin(t * Math.PI));
			const leafW = Math.max(1.5, leafLen * 0.32);
			for (const side of [-1, 1]) {
				ctx.save();
				ctx.translate(bx, by);
				ctx.rotate(side * (1.12 - t * 0.32));
				ctx.beginPath();
				ctx.ellipse(leafLen * 0.5, 0, leafLen * 0.55, leafW * 0.55, 0, 0, TAU);
				ctx.fill();
				ctx.stroke();
				ctx.restore();
			}
		}

		// Central curved fern rachis stem
		ctx.strokeStyle = "rgba(182, 224, 148, 0.35)";
		ctx.lineWidth = 0.95;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(-len * 0.68, 0);
		ctx.quadraticCurveTo(0, 2.2, len * 0.52, 0);
		ctx.stroke();

		ctx.restore();
	}

	private drawCloverTuft(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		radius: number,
		angle: number,
		color: string,
	): void {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		ctx.globalAlpha = 0.72;

		ctx.fillStyle = "rgba(6, 10, 6, 0.36)";
		ctx.beginPath();
		ctx.arc(1.2, 1.8, radius * 1.05, 0, TAU);
		ctx.fill();

		for (let i = 0; i < 3; i += 1) {
			const a = (i / 3) * TAU;
			ctx.save();
			ctx.rotate(a);
			ctx.fillStyle = color;
			ctx.strokeStyle = "rgba(14, 24, 12, 0.5)";
			ctx.lineWidth = 0.7;
			ctx.beginPath();
			ctx.ellipse(radius * 0.52, 0, radius * 0.54, radius * 0.44, 0, 0, TAU);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "rgba(190, 236, 152, 0.28)";
			ctx.beginPath();
			ctx.arc(radius * 0.45, -radius * 0.08, radius * 0.18, 0, TAU);
			ctx.fill();
			ctx.restore();
		}
		ctx.restore();
	}

	private drawTwig(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		len: number,
		angle: number,
		color: string,
	): void {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		ctx.globalAlpha = 0.7;
		ctx.lineCap = "round";

		// Ground shadow
		ctx.strokeStyle = "rgba(8, 5, 3, 0.4)";
		ctx.lineWidth = 3.0;
		ctx.beginPath();
		ctx.moveTo(-len * 0.55 + 1.5, 2.0);
		ctx.quadraticCurveTo(1.5, -1.2, len * 0.55 + 1.5, 2.5);
		ctx.stroke();

		// Bark outline + main woody twig + fork
		ctx.strokeStyle = "#1c120a";
		ctx.lineWidth = 2.6;
		ctx.beginPath();
		ctx.moveTo(-len * 0.55, 0);
		ctx.quadraticCurveTo(0, -2.5, len * 0.55, 0.6);
		ctx.moveTo(len * 0.08, -1.2);
		ctx.lineTo(len * 0.36, -5.8);
		ctx.stroke();

		ctx.strokeStyle = color;
		ctx.lineWidth = 1.45;
		ctx.stroke();

		ctx.strokeStyle = "rgba(218, 186, 146, 0.22)";
		ctx.lineWidth = 0.65;
		ctx.beginPath();
		ctx.moveTo(-len * 0.48, -0.5);
		ctx.quadraticCurveTo(0, -2.8, len * 0.45, 0.1);
		ctx.stroke();

		ctx.restore();
	}

	private drawAnthillMound(ctx: CanvasRenderingContext2D, engine: AntColonyEngine): void {
		const { x, y, radius: r } = engine.antNest;
		const b = engine.biome;

		ctx.save();
		ctx.translate(x, y);

		// 1. Soft directional ambient shadow cast to bottom-right by the raised earthen cone
		const dropSh = ctx.createRadialGradient(
			r * 0.14,
			r * 0.18,
			r * 0.46,
			r * 0.14,
			r * 0.18,
			r * 1.54,
		);
		dropSh.addColorStop(0, "rgba(8, 5, 3, 0.46)");
		dropSh.addColorStop(0.65, "rgba(8, 5, 3, 0.18)");
		dropSh.addColorStop(1, "rgba(8, 5, 3, 0)");
		ctx.fillStyle = dropSh;
		ctx.beginPath();
		ctx.arc(r * 0.14, r * 0.18, r * 1.54, 0, TAU);
		ctx.fill();

		// 2. Wide feathered excavated soil skirt (softly dissolves into the biome soil — no hard cutout edge)
		const skirt = ctx.createRadialGradient(-r * 0.1, -r * 0.1, r * 0.55, 0, 0, r * 1.52);
		skirt.addColorStop(0, b.moundOuter);
		skirt.addColorStop(0.55, b.moundOuter);
		skirt.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.save();
		ctx.globalAlpha = 0.58;
		ctx.fillStyle = skirt;
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.52, 0, TAU);
		ctx.fill();
		ctx.restore();

		// Helper for organic smooth closed contour via quadratic midpoints
		const traceOrganicRing = (scale: number, seed: number, wobble: number) => {
			const pts: Array<{ x: number; y: number }> = [];
			const n = 22;
			for (let i = 0; i < n; i += 1) {
				const a = (i / n) * TAU;
				const rr =
					r *
					scale *
					(1 +
						wobble * Math.sin(a * 3 + seed) +
						wobble * 0.65 * Math.cos(a * 5 - seed * 1.4) +
						wobble * 0.35 * Math.sin(a * 7 + seed * 0.6));
				pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
			}
			ctx.beginPath();
			for (let i = 0; i < n; i += 1) {
				const curr = pts[i];
				const next = pts[(i + 1) % n];
				const mx = (curr.x + next.x) * 0.5;
				const my = (curr.y + next.y) * 0.5;
				if (i === 0) {
					const prev = pts[n - 1];
					ctx.moveTo((prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
				}
				ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
			}
			ctx.closePath();
		};

		// 3. Outer sculpted earthen slope (warm sunlit top-left, shaded lower-right, feathered rim)
		const outerGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.26, r * 0.14, 0, 0, r * 1.24);
		outerGrad.addColorStop(0, b.moundInner);
		outerGrad.addColorStop(0.5, b.moundMid);
		outerGrad.addColorStop(0.84, b.moundOuter);
		outerGrad.addColorStop(1, "rgba(18, 11, 6, 0.22)");
		ctx.fillStyle = outerGrad;
		traceOrganicRing(1.16, 1.1, 0.08);
		ctx.fill();

		// 4. Mid & inner stepped soil terraces (natural heaped earth volume, no harsh straight lines)
		const midTerrace = ctx.createRadialGradient(-r * 0.24, -r * 0.22, r * 0.08, 0, 0, r * 0.94);
		midTerrace.addColorStop(0, b.moundInner);
		midTerrace.addColorStop(0.62, b.moundMid);
		midTerrace.addColorStop(1, "rgba(24, 14, 8, 0)");
		ctx.fillStyle = midTerrace;
		traceOrganicRing(0.92, 2.7, 0.07);
		ctx.fill();

		const crestGrad = ctx.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.06, 0, 0, r * 0.68);
		crestGrad.addColorStop(0, b.moundInner);
		crestGrad.addColorStop(0.75, "rgba(240, 204, 152, 0.14)");
		crestGrad.addColorStop(1, "rgba(240, 204, 152, 0)");
		ctx.fillStyle = crestGrad;
		traceOrganicRing(0.68, 5.1, 0.055);
		ctx.fill();

		// 5. Dense excavated soil granules, heaped sand pellets & muted earthen clods
		for (let i = 0; i < 110; i += 1) {
			const a = hash2(i * 7 + 3, 19) * TAU;
			// Densest around the excavated cone shoulder (0.46r..1.05r), tapering softly onto outer skirt
			const t = hash2(i * 11 + 5, 37);
			const d = r * (0.45 + Math.pow(t, 1.15) * 0.92);
			const gx = Math.cos(a) * d;
			const gy = Math.sin(a) * d;
			const rad = (0.7 + hash2(i, 61) * 1.65) * (d > r * 1.05 ? 0.78 : 1.0);
			const isSunSide = Math.cos(a + Math.PI * 0.75) > -0.15;

			if (i % 9 === 0) {
				// Small earthy excavated grit/pebble (muted stone tone so brood eggs stay uniquely bright)
				ctx.fillStyle = "rgba(12, 8, 5, 0.38)";
				ctx.beginPath();
				ctx.arc(gx + 0.6, gy + 0.8, rad * 1.1, 0, TAU);
				ctx.fill();
				ctx.fillStyle = isSunSide ? b.rockFill : b.moundOuter;
				ctx.beginPath();
				ctx.ellipse(gx, gy, rad * 1.1, rad * 0.82, a, 0, TAU);
				ctx.fill();
			} else if (i % 3 === 0) {
				// Sunlit fine excavated clay/sand granule
				ctx.fillStyle = isSunSide ? "rgba(238, 198, 146, 0.32)" : "rgba(218, 178, 128, 0.16)";
				ctx.beginPath();
				ctx.arc(gx, gy, rad, 0, TAU);
				ctx.fill();
			} else {
				// Dark damp excavated loam crumb
				ctx.fillStyle = isSunSide ? "rgba(24, 15, 9, 0.28)" : "rgba(16, 9, 5, 0.42)";
				ctx.beginPath();
				ctx.arc(gx, gy, rad, 0, TAU);
				ctx.fill();
			}
		}

		// 6. Two delicate woodland rootlets peeking from under the outer mound edge
		ctx.lineCap = "round";
		for (const [ra, rlen] of [
			[2.25, r * 0.44],
			[-0.65, r * 0.38],
		] as const) {
			ctx.save();
			ctx.rotate(ra);
			ctx.strokeStyle = "rgba(20, 12, 7, 0.5)";
			ctx.lineWidth = 1.9;
			ctx.beginPath();
			ctx.moveTo(r * 0.86, 0);
			ctx.quadraticCurveTo(r * 1.08, 3.0, r * 0.86 + rlen, -2.0);
			ctx.stroke();
			ctx.strokeStyle = "rgba(116, 86, 54, 0.62)";
			ctx.lineWidth = 0.95;
			ctx.stroke();
			ctx.restore();
		}

		// 8. Directional sunlit crater lip (brighter on lower-right inner bevel & upper-left outer rim)
		ctx.strokeStyle = "rgba(246, 212, 160, 0.26)";
		ctx.lineWidth = 2.2;
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.49, Math.PI * 0.72, Math.PI * 1.72);
		ctx.stroke();

		// Warm light catching the lower-right interior funnel wall
		ctx.strokeStyle = "rgba(232, 188, 132, 0.22)";
		ctx.lineWidth = 1.8;
		ctx.beginPath();
		ctx.arc(0, 0, r * 0.43, -Math.PI * 0.15, Math.PI * 0.68);
		ctx.stroke();

		// 9. Sculpted organic funnel entrance descending into pitch-dark subterranean gallery
		const funnelGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.04, 0, 0, r * 0.46);
		funnelGrad.addColorStop(0, "#050302");
		funnelGrad.addColorStop(0.54, "#0d0805");
		funnelGrad.addColorStop(0.82, "#24170e");
		funnelGrad.addColorStop(1, b.moundMid);
		ctx.fillStyle = funnelGrad;
		traceOrganicRing(0.45, 4.3, 0.075);
		ctx.fill();

		// Deep recessed inner tunnel throat offset slightly toward upper-left shadow overhang
		const throatGrad = ctx.createRadialGradient(
			-r * 0.07,
			-r * 0.06,
			1,
			-r * 0.05,
			-r * 0.04,
			r * 0.28,
		);
		throatGrad.addColorStop(0, "#020101");
		throatGrad.addColorStop(0.7, "#090503");
		throatGrad.addColorStop(1, "rgba(18, 11, 6, 0)");
		ctx.fillStyle = throatGrad;
		ctx.beginPath();
		ctx.ellipse(-r * 0.05, -r * 0.04, r * 0.27, r * 0.22, -0.35, 0, TAU);
		ctx.fill();

		ctx.restore();
	}

	private drawBroodEgg(
		ctx: CanvasRenderingContext2D,
		engine: AntColonyEngine,
		egg: AntColonyEngine["brood"][number],
	): void {
		const prog = 1 - clamp(egg.timer / egg.maxTimer, 0, 1);
		// Gentle breathing nestle inside the shaded gallery rim rather than orbiting mechanically
		const sway = Math.sin(engine.clock * 1.45 + egg.angle * 2.3) * 0.045;
		const ang = egg.angle + sway;
		const pulse = 1 + Math.sin(engine.clock * 2.8 + egg.angle * 3.1) * 0.045;
		const ex = engine.antNest.x + Math.cos(ang) * egg.dist;
		const ey = engine.antNest.y + Math.sin(ang) * egg.dist;
		const rx = (2.8 + prog * 1.25) * pulse;
		const ry = (1.95 + prog * 0.8) * pulse;

		ctx.save();
		ctx.translate(ex, ey);
		ctx.rotate(ang + Math.PI * 0.5);

		// Soft contact shadow cradling the larva/egg on the dark gallery shelf
		ctx.fillStyle = "rgba(6, 4, 2, 0.55)";
		ctx.beginPath();
		ctx.ellipse(0.6, 1.0, rx * 1.05, ry * 0.98, 0, 0, TAU);
		ctx.fill();

		// Pearlescent translucent egg-to-larva radial shading (warms subtly near hatch)
		const coreLight = prog > 0.65 ? (egg.caste === "soldier" ? "#fff1d4" : "#fff7e2") : "#faf4e6";
		const midTone = prog > 0.65 ? (egg.caste === "soldier" ? "#e5be8a" : "#ead9b4") : "#dfd2b4";
		const rimTone = "#9c825d";

		const grad = ctx.createRadialGradient(-rx * 0.28, -ry * 0.3, rx * 0.1, 0, 0, rx * 1.15);
		grad.addColorStop(0, coreLight);
		grad.addColorStop(0.62, midTone);
		grad.addColorStop(1, rimTone);

		ctx.fillStyle = grad;
		ctx.strokeStyle = "rgba(66, 44, 24, 0.72)";
		ctx.lineWidth = 0.7;
		ctx.beginPath();
		ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Subtle larva body segments appear as the brood matures toward hatching
		if (prog > 0.35) {
			ctx.strokeStyle = `rgba(128, 92, 54, ${(prog - 0.35) * 0.42})`;
			ctx.lineWidth = 0.55;
			for (const sx of [-0.34, 0, 0.34]) {
				ctx.beginPath();
				ctx.moveTo(rx * sx, -ry * 0.66);
				ctx.quadraticCurveTo(rx * (sx + 0.1), 0, rx * sx, ry * 0.66);
				ctx.stroke();
			}
		}

		// Glossy pearly highlight glint
		ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
		ctx.beginPath();
		ctx.ellipse(-rx * 0.3, -ry * 0.28, rx * 0.3, ry * 0.2, -0.25, 0, TAU);
		ctx.fill();

		ctx.restore();
	}

	private drawSpiderBurrow(ctx: CanvasRenderingContext2D, engine: AntColonyEngine): void {
		const { x, y, radius: r } = engine.spiderDen;
		const b = engine.biome;
		ctx.save();
		ctx.translate(x, y);

		// 1. Soft dark sunken soil depression & earthy excavation halo
		const pitHalo = ctx.createRadialGradient(2, 3, r * 0.25, 0, 0, r * 1.55);
		pitHalo.addColorStop(0, "rgba(6, 4, 4, 0.72)");
		pitHalo.addColorStop(0.55, "rgba(18, 13, 10, 0.42)");
		pitHalo.addColorStop(1, "rgba(18, 13, 10, 0)");
		ctx.fillStyle = pitHalo;
		ctx.beginPath();
		ctx.arc(0, 0, r * 1.55, 0, TAU);
		ctx.fill();

		// 2. Silky funnel-web mat radiating organically out from the crevice lip
		const silkMat = ctx.createRadialGradient(-2, -2, r * 0.28, 0, 0, r * 1.38);
		silkMat.addColorStop(0, "rgba(218, 214, 206, 0.24)");
		silkMat.addColorStop(0.42, "rgba(204, 198, 190, 0.14)");
		silkMat.addColorStop(0.78, "rgba(186, 180, 174, 0.05)");
		silkMat.addColorStop(1, "rgba(186, 180, 174, 0)");
		ctx.fillStyle = silkMat;
		ctx.beginPath();
		for (let i = 0; i <= 20; i += 1) {
			const a = (i / 20) * TAU;
			const rr = r * (1.18 + 0.22 * Math.sin(a * 4 + 0.7) + 0.14 * Math.cos(a * 7 - 0.5));
			const px = Math.cos(a) * rr;
			const py = Math.sin(a) * rr;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
		ctx.fill();

		// 3. Delicate organic sagging catenary silk strands anchored to surrounding earth & pebbles
		const spokes = 12;
		const spokeAngles: number[] = [];
		const spokeLens: number[] = [];
		for (let i = 0; i < spokes; i += 1) {
			const a = (i / spokes) * TAU + (hash2(i, 19) - 0.5) * 0.22;
			const len = r * (1.35 + hash2(i, 29) * 0.72);
			spokeAngles.push(a);
			spokeLens.push(len);

			ctx.strokeStyle = i % 3 === 0 ? "rgba(236, 232, 224, 0.24)" : "rgba(215, 210, 202, 0.14)";
			ctx.lineWidth = i % 3 === 0 ? 0.95 : 0.65;
			ctx.beginPath();
			ctx.moveTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
			ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
			ctx.stroke();
		}

		// Sagging catenary cross-threads curving gently inward toward the tunnel (zero rigid octagon!)
		for (let ring = 0; ring < 4; ring += 1) {
			const baseFrac = 0.52 + ring * 0.28;
			ctx.strokeStyle = `rgba(226, 222, 214, ${(0.22 - ring * 0.04).toFixed(3)})`;
			ctx.lineWidth = ring === 0 ? 0.9 : 0.65;
			for (let i = 0; i < spokes; i += 1) {
				if (ring === 3 && hash2(i + 7, 63) < 0.45) continue; // Organic broken outer threads
				const ni = (i + 1) % spokes;
				const a0 = spokeAngles[i];
				const a1 = spokeAngles[ni];
				const r0 = Math.min(
					spokeLens[i] * 0.92,
					r * (baseFrac + (hash2(i, ring + 31) - 0.5) * 0.14),
				);
				const r1 = Math.min(
					spokeLens[ni] * 0.92,
					r * (baseFrac + (hash2(ni, ring + 31) - 0.5) * 0.14),
				);
				const midA = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * 0.5;
				const sagR = (r0 + r1) * 0.43; // Catenary sag inward
				ctx.beginPath();
				ctx.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
				ctx.quadraticCurveTo(
					Math.cos(midA) * sagR,
					Math.sin(midA) * sagR,
					Math.cos(a1) * r1,
					Math.sin(a1) * r1,
				);
				ctx.stroke();
			}
		}

		// 4. Sculpted irregular earthen & mossy pebble crevice collar framing the lair mouth
		const lipGrad = ctx.createRadialGradient(-3, -3, r * 0.3, 0, 0, r * 0.92);
		lipGrad.addColorStop(0, "#120d0b");
		lipGrad.addColorStop(0.55, "#2b221c");
		lipGrad.addColorStop(0.82, "#3d3128");
		lipGrad.addColorStop(1, "rgba(32, 24, 18, 0)");
		ctx.fillStyle = lipGrad;
		ctx.beginPath();
		for (let i = 0; i <= 18; i += 1) {
			const a = (i / 18) * TAU;
			const rr = r * (0.82 + 0.11 * Math.sin(a * 3 + 0.8) + 0.06 * Math.cos(a * 5));
			const px = Math.cos(a) * rr;
			const py = Math.sin(a) * rr;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
		ctx.fill();

		// 5. Small anchoring crevice stones, gnarled rootlet & tucked silk-wrapped prey cocoon on the rim
		const rimStones = [
			{ a: -2.4, d: 0.72, rx: 6.2, ry: 4.3, moss: true },
			{ a: -1.65, d: 0.76, rx: 4.6, ry: 3.4, moss: false },
			{ a: -0.45, d: 0.78, rx: 5.5, ry: 3.8, moss: true },
			{ a: 0.85, d: 0.74, rx: 5.0, ry: 3.5, moss: false },
			{ a: 2.25, d: 0.78, rx: 6.6, ry: 4.4, moss: true },
		];
		for (const st of rimStones) {
			const sx = Math.cos(st.a) * r * st.d;
			const sy = Math.sin(st.a) * r * st.d;
			ctx.save();
			ctx.translate(sx, sy);
			ctx.rotate(st.a + 0.7);

			ctx.fillStyle = "rgba(6, 4, 3, 0.52)";
			ctx.beginPath();
			ctx.ellipse(1.2, 1.6, st.rx, st.ry, 0, 0, TAU);
			ctx.fill();

			const sg = ctx.createLinearGradient(-st.rx, -st.ry, st.rx, st.ry);
			sg.addColorStop(0, b.rockHighlight);
			sg.addColorStop(0.55, b.rockFill);
			sg.addColorStop(1, b.rockShadow);
			ctx.fillStyle = sg;
			ctx.strokeStyle = "rgba(14, 10, 8, 0.78)";
			ctx.lineWidth = 0.95;
			ctx.beginPath();
			ctx.ellipse(0, 0, st.rx, st.ry, 0, 0, TAU);
			ctx.fill();
			ctx.stroke();

			if (st.moss) {
				ctx.save();
				ctx.beginPath();
				ctx.ellipse(0, 0, st.rx, st.ry, 0, 0, TAU);
				ctx.clip();
				const mx0 = -st.rx * 0.28;
				const my0 = -st.ry * 0.22;
				ctx.fillStyle = "rgba(20, 34, 15, 0.52)";
				ctx.beginPath();
				ctx.ellipse(mx0 + 0.5, my0 + 0.6, st.rx * 0.52, st.ry * 0.46, 0.25, 0, TAU);
				ctx.fill();
				for (let ms = 0; ms < 14; ms += 1) {
					const ma = hash2(ms * 7 + 1, Math.round(st.a * 100)) * TAU;
					const md = Math.sqrt(hash2(ms * 11 + 3, 19)) * st.ry * 0.62;
					const px = mx0 + Math.cos(ma) * md * 1.15;
					const py = my0 + Math.sin(ma) * md * 0.9;
					const pr = 0.7 + hash2(ms, 43) * 1.05;
					ctx.fillStyle =
						ms % 3 === 0
							? "rgba(154, 192, 96, 0.55)"
							: ms % 3 === 1
								? b.mossColor
								: "rgba(28, 48, 20, 0.72)";
					ctx.beginPath();
					ctx.arc(px, py, pr, 0, TAU);
					ctx.fill();
				}
				ctx.restore();
			}
			ctx.restore();
		}

		// Tiny pale silk-wrapped prey bundle tucked near the lower-right rim (environmental storytelling!)
		ctx.save();
		ctx.translate(r * 0.62, r * 0.42);
		ctx.rotate(-0.55);
		ctx.fillStyle = "rgba(6, 4, 3, 0.42)";
		ctx.beginPath();
		ctx.ellipse(0.8, 1.2, 4.6, 2.5, 0, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#cfc8bc";
		ctx.strokeStyle = "rgba(42, 36, 30, 0.65)";
		ctx.lineWidth = 0.7;
		ctx.beginPath();
		ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();
		ctx.strokeStyle = "rgba(255, 252, 244, 0.5)";
		ctx.lineWidth = 0.6;
		ctx.beginPath();
		ctx.moveTo(-2.0, -1.6);
		ctx.lineTo(-1.2, 1.6);
		ctx.moveTo(0.8, -1.8);
		ctx.lineTo(1.5, 1.7);
		ctx.stroke();
		ctx.restore();

		// 6. Deep recessed silk-lined funnel throat fading into pitch-black burrow abyss
		const throatGrad = ctx.createRadialGradient(-2, -1.5, r * 0.08, 0, 0, r * 0.52);
		throatGrad.addColorStop(0, "#040304");
		throatGrad.addColorStop(0.58, "#0c090a");
		throatGrad.addColorStop(0.84, "#241d1a");
		throatGrad.addColorStop(1, "rgba(218, 212, 204, 0.28)");
		ctx.fillStyle = throatGrad;
		ctx.beginPath();
		ctx.ellipse(0, 0, r * 0.52, r * 0.42, 0.25, 0, TAU);
		ctx.fill();

		// Fine pearlescent silk lip sheen curving inside the tunnel mouth
		ctx.strokeStyle = "rgba(232, 228, 220, 0.26)";
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		ctx.ellipse(0, 0, r * 0.49, r * 0.39, 0.25, -2.5, -0.4);
		ctx.stroke();

		// Crisp tiny dewdrop glints catching moonlight on 3 silk threads
		ctx.fillStyle = "rgba(248, 246, 240, 0.6)";
		for (const idx of [1, 5, 9]) {
			const a = spokeAngles[idx];
			const dd = r * 1.05;
			ctx.beginPath();
			ctx.arc(Math.cos(a) * dd, Math.sin(a) * dd, 0.9, 0, TAU);
			ctx.fill();
		}

		ctx.restore();
	}

	private drawRock(
		ctx: CanvasRenderingContext2D,
		rock: RockObstacle,
		b: AntColonyEngine["biome"],
	): void {
		const verts = rock.vertices;
		const vn = verts.length;
		if (vn < 3) return;
		const seed = Math.floor(rock.seed);

		// Trace weathered rounded boulder contour matching the physics polygon without sharp low-poly kinks
		const traceWeatheredRock = (ox = 0, oy = 0, scale = 1) => {
			ctx.beginPath();
			for (let i = 0; i < vn; i += 1) {
				const prev = verts[(i - 1 + vn) % vn];
				const curr = verts[i];
				const next = verts[(i + 1) % vn];
				// Softly chamfered corner curve (28% toward neighbors) keeps natural boulder facets without harsh corners
				const p1x = ox + (curr.x * 0.72 + prev.x * 0.28) * scale;
				const p1y = oy + (curr.y * 0.72 + prev.y * 0.28) * scale;
				const p2x = ox + (curr.x * 0.72 + next.x * 0.28) * scale;
				const p2y = oy + (curr.y * 0.72 + next.y * 0.28) * scale;
				if (i === 0) ctx.moveTo(p1x, p1y);
				else ctx.lineTo(p1x, p1y);
				ctx.quadraticCurveTo(ox + curr.x * scale, oy + curr.y * scale, p2x, p2y);
			}
			ctx.closePath();
		};

		ctx.save();
		ctx.translate(rock.x, rock.y);

		// 1. Grounded soil contact shadow + crisp directional boulder cast shadow
		const aoGrad = ctx.createRadialGradient(
			rock.radius * 0.06,
			rock.radius * 0.08,
			rock.radius * 0.58,
			rock.radius * 0.08,
			rock.radius * 0.1,
			rock.radius * 1.18,
		);
		aoGrad.addColorStop(0, "rgba(7, 5, 3, 0.42)");
		aoGrad.addColorStop(0.68, "rgba(7, 5, 3, 0.16)");
		aoGrad.addColorStop(1, "rgba(7, 5, 3, 0)");
		ctx.fillStyle = aoGrad;
		ctx.beginPath();
		ctx.arc(rock.radius * 0.08, rock.radius * 0.1, rock.radius * 1.18, 0, TAU);
		ctx.fill();

		ctx.fillStyle = "rgba(8, 6, 4, 0.46)";
		traceWeatheredRock(3.5, 4.8, 1.0);
		ctx.fill();

		// Tiny soil-embedded base pebbles & dirt clods tucking the boulder into the forest floor
		for (let p = 0; p < 5; p += 1) {
			const v = verts[(p * 2 + (seed % vn)) % vn];
			const px = v.x * 0.99;
			const py = v.y * 0.99;
			const pr = 1.5 + hash2(seed + p * 11, 23) * 1.7;
			ctx.fillStyle = "rgba(10, 7, 5, 0.42)";
			ctx.beginPath();
			ctx.ellipse(px + 0.7, py + 1.0, pr * 1.2, pr * 0.85, p * 0.9, 0, TAU);
			ctx.fill();
			ctx.fillStyle = p % 2 === 0 ? b.rockShadow : b.moundOuter;
			ctx.beginPath();
			ctx.ellipse(px, py, pr * 1.1, pr * 0.76, p * 0.9, 0, TAU);
			ctx.fill();
		}

		// 2. Sculpted stone body with 3D sunlit radial-directional volume
		const rGrad = ctx.createRadialGradient(
			-rock.radius * 0.34,
			-rock.radius * 0.34,
			rock.radius * 0.08,
			rock.radius * 0.12,
			rock.radius * 0.14,
			rock.radius * 1.24,
		);
		rGrad.addColorStop(0, b.rockHighlight);
		rGrad.addColorStop(0.55, b.rockFill);
		rGrad.addColorStop(1, b.rockShadow);

		ctx.fillStyle = rGrad;
		traceWeatheredRock(0, 0, 1.0);
		ctx.fill();

		// 3. Clipped internal geological strata, weathered crevices, mineral grain, lichen & velvet moss
		ctx.save();
		traceWeatheredRock(0, 0, 1.0);
		ctx.clip();

		// Soft organic upper-left sunlit stone dome
		const dome = ctx.createRadialGradient(
			-rock.radius * 0.38,
			-rock.radius * 0.36,
			rock.radius * 0.04,
			-rock.radius * 0.22,
			-rock.radius * 0.22,
			rock.radius * 0.92,
		);
		dome.addColorStop(0, "rgba(255, 246, 228, 0.22)");
		dome.addColorStop(0.55, "rgba(255, 246, 228, 0.04)");
		dome.addColorStop(1, "rgba(255, 246, 228, 0)");
		ctx.fillStyle = dome;
		ctx.fillRect(-rock.radius * 1.3, -rock.radius * 1.3, rock.radius * 2.6, rock.radius * 2.6);

		// Organic stratified stone shelf with cohesive weathered crevice along its seam
		const ridgeAng = (hash2(seed, 5) - 0.5) * 0.65 - 0.35;
		ctx.save();
		ctx.rotate(ridgeAng);
		ctx.fillStyle = "rgba(10, 8, 6, 0.22)";
		ctx.beginPath();
		ctx.moveTo(-rock.radius * 1.25, rock.radius * 0.16);
		ctx.quadraticCurveTo(0, -rock.radius * 0.05, rock.radius * 1.25, rock.radius * 0.12);
		ctx.lineTo(rock.radius * 1.25, rock.radius * 1.3);
		ctx.lineTo(-rock.radius * 1.25, rock.radius * 1.3);
		ctx.closePath();
		ctx.fill();

		// Sunlit upper shoulder glint just above the stratified shelf
		ctx.strokeStyle = "rgba(255, 244, 220, 0.15)";
		ctx.lineWidth = 1.5;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(-rock.radius * 0.72, rock.radius * 0.08);
		ctx.quadraticCurveTo(
			-rock.radius * 0.04,
			-rock.radius * 0.08,
			rock.radius * 0.68,
			rock.radius * 0.06,
		);
		ctx.stroke();

		// Weathered fissure following the stratified shadow seam + short spur crack
		ctx.strokeStyle = "rgba(14, 10, 8, 0.38)";
		ctx.lineWidth = 0.95;
		ctx.beginPath();
		ctx.moveTo(-rock.radius * 0.42, rock.radius * 0.04);
		ctx.quadraticCurveTo(0, -rock.radius * 0.02, rock.radius * 0.38, rock.radius * 0.06);
		ctx.moveTo(rock.radius * 0.04, 0);
		ctx.lineTo(rock.radius * 0.16, rock.radius * 0.28);
		ctx.stroke();
		ctx.restore();

		// Fine granite/sandstone mineral pitting & quartz flecks
		for (let sp = 0; sp < 20; sp += 1) {
			const sx = (hash2(sp * 7 + 2, seed) - 0.5) * rock.radius * 1.65;
			const sy = (hash2(seed + 13, sp * 11 + 4) - 0.5) * rock.radius * 1.65;
			const sr = 0.65 + hash2(sp, seed + 3) * 1.3;
			ctx.fillStyle = sp % 3 === 0 ? "rgba(255, 244, 224, 0.11)" : "rgba(12, 9, 7, 0.2)";
			ctx.beginPath();
			ctx.arc(sx, sy, sr, 0, TAU);
			ctx.fill();
		}

		// Subtle matte crustose lichen micro-clusters on the dry sunlit flank (no outlines)
		const lichenAng = rock.mossAngle + Math.PI * 0.9;
		for (let lc = 0; lc < 2; lc += 1) {
			const la = lichenAng + (lc - 0.5) * 0.72;
			const ld = rock.radius * (0.3 + lc * 0.14);
			const cx = Math.cos(la) * ld;
			const cy = Math.sin(la) * ld;
			ctx.fillStyle = "rgba(184, 194, 148, 0.22)";
			for (let dot = 0; dot < 5; dot += 1) {
				const da = (dot / 5) * TAU + hash2(seed + lc, dot * 7);
				const dr = rock.radius * (0.02 + hash2(dot, seed + lc * 11) * 0.05);
				const rad = rock.radius * (0.025 + hash2(dot * 3, seed) * 0.032);
				ctx.beginPath();
				ctx.arc(cx + Math.cos(da) * dr, cy + Math.sin(da) * dr, rad, 0, TAU);
				ctx.fill();
			}
		}

		// Subtle inner sunlit rim highlight tracing the top-left stone edge (underneath moss so moss drapes over it!)
		ctx.strokeStyle = "rgba(255, 246, 224, 0.2)";
		ctx.lineWidth = 1.8;
		traceWeatheredRock(-0.7, -0.7, 0.97);
		ctx.stroke();

		// Organic velvety woodland moss carpet creeping naturally across the damp boulder flank
		const mossDirX = Math.cos(rock.mossAngle);
		const mossDirY = Math.sin(rock.mossAngle);
		const mossTanX = -mossDirY;
		const mossTanY = mossDirX;
		const mossBaseX = mossDirX * rock.radius * 0.44;
		const mossBaseY = mossDirY * rock.radius * 0.44;

		// Helper: multi-harmonic ragged organic bryophyte silhouette (zero circular/elliptical coin shapes!)
		const traceRaggedMoss = (
			cx: number,
			cy: number,
			rx: number,
			ry: number,
			rot: number,
			mSeed: number,
			ox = 0,
			oy = 0,
		) => {
			const n = 32;
			const cosR = Math.cos(rot);
			const sinR = Math.sin(rot);
			const pts: Array<{ x: number; y: number }> = [];
			for (let i = 0; i < n; i += 1) {
				const a = (i / n) * TAU;
				const jag =
					1 +
					0.19 * Math.sin(a * 3 + mSeed * 1.3) +
					0.15 * Math.cos(a * 5 - mSeed * 2.1) +
					0.11 * Math.sin(a * 8 + mSeed * 0.7) +
					0.08 * Math.cos(a * 13 + mSeed * 3.1);
				const lx = Math.cos(a) * rx * jag;
				const ly = Math.sin(a) * ry * jag;
				pts.push({
					x: cx + ox + lx * cosR - ly * sinR,
					y: cy + oy + lx * sinR + ly * cosR,
				});
			}
			ctx.beginPath();
			for (let i = 0; i < n; i += 1) {
				const curr = pts[i];
				const next = pts[(i + 1) % n];
				const mx = (curr.x + next.x) * 0.5;
				const my = (curr.y + next.y) * 0.5;
				if (i === 0) {
					const prev = pts[n - 1];
					ctx.moveTo((prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
				}
				ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
			}
			ctx.closePath();
		};

		// 1. Subtle damp cool-olive stone stain beneath and slightly beyond the moss carpet
		const dampGrad = ctx.createRadialGradient(
			mossBaseX,
			mossBaseY,
			rock.radius * 0.08,
			mossBaseX,
			mossBaseY,
			rock.radius * 0.74,
		);
		dampGrad.addColorStop(0, "rgba(18, 30, 14, 0.5)");
		dampGrad.addColorStop(0.62, "rgba(22, 34, 16, 0.2)");
		dampGrad.addColorStop(1, "rgba(22, 34, 16, 0)");
		ctx.fillStyle = dampGrad;
		ctx.beginPath();
		ctx.arc(mossBaseX, mossBaseY, rock.radius * 0.74, 0, TAU);
		ctx.fill();

		// 2. Define 2 overlapping primary ragged moss mats + 2 smaller creeping edge colonies
		const mossPatches = [
			{
				cx: mossBaseX + mossTanX * rock.radius * 0.06 - mossDirX * rock.radius * 0.04,
				cy: mossBaseY + mossTanY * rock.radius * 0.06 - mossDirY * rock.radius * 0.04,
				rx: rock.radius * 0.34,
				ry: rock.radius * 0.52,
				rot: rock.mossAngle + 0.14,
				s: seed + 11,
				grains: 120,
			},
			{
				cx: mossBaseX - mossTanX * rock.radius * 0.26 + mossDirX * rock.radius * 0.06,
				cy: mossBaseY - mossTanY * rock.radius * 0.26 + mossDirY * rock.radius * 0.06,
				rx: rock.radius * 0.24,
				ry: rock.radius * 0.32,
				rot: rock.mossAngle - 0.32,
				s: seed + 37,
				grains: 64,
			},
			{
				cx: mossBaseX + mossTanX * rock.radius * 0.4 - mossDirX * rock.radius * 0.1,
				cy: mossBaseY + mossTanY * rock.radius * 0.4 - mossDirY * rock.radius * 0.1,
				rx: rock.radius * 0.14,
				ry: rock.radius * 0.18,
				rot: rock.mossAngle + 0.55,
				s: seed + 71,
				grains: 30,
			},
			{
				cx: mossBaseX - mossDirX * rock.radius * 0.3 + mossTanX * rock.radius * 0.16,
				cy: mossBaseY - mossDirY * rock.radius * 0.3 + mossTanY * rock.radius * 0.16,
				rx: rock.radius * 0.12,
				ry: rock.radius * 0.15,
				rot: rock.mossAngle - 0.65,
				s: seed + 97,
				grains: 24,
			},
		];

		// Soft velvet thickness contact shadow cast slightly bottom-right onto the boulder
		ctx.fillStyle = "rgba(12, 22, 9, 0.44)";
		for (const mp of mossPatches) {
			traceRaggedMoss(mp.cx, mp.cy, mp.rx * 1.03, mp.ry * 1.03, mp.rot, mp.s, 1.2, 1.6);
			ctx.fill();
		}

		// Render each continuous ragged velvet moss carpet with soft pillow topography + fine velvety bryophyte grain
		for (const mp of mossPatches) {
			ctx.save();
			traceRaggedMoss(mp.cx, mp.cy, mp.rx, mp.ry, mp.rot, mp.s);
			ctx.clip();

			// Base directional velvet moss gradient (sunlit top-left olive -> biome moss -> deep damp forest shadow)
			const span = Math.max(mp.rx, mp.ry) * 1.25;
			const baseMoss = ctx.createLinearGradient(
				mp.cx - span * 0.75,
				mp.cy - span * 0.75,
				mp.cx + span * 0.8,
				mp.cy + span * 0.8,
			);
			baseMoss.addColorStop(0, b.mossColor);
			baseMoss.addColorStop(0.6, b.mossColor);
			baseMoss.addColorStop(1, "#1e3315");
			ctx.fillStyle = baseMoss;
			ctx.fillRect(mp.cx - span * 1.4, mp.cy - span * 1.4, span * 2.8, span * 2.8);

			// Soft organic pillowy light/shadow undulations (smooth velvety depth, zero hard rings)
			for (let u = 0; u < 6; u += 1) {
				const ua = hash2(u * 13 + 2, mp.s) * TAU;
				const ud = hash2(mp.s + 7, u * 19) * Math.min(mp.rx, mp.ry) * 0.62;
				const ux = mp.cx + Math.cos(ua) * ud;
				const uy = mp.cy + Math.sin(ua) * ud;
				const ur = Math.max(mp.rx, mp.ry) * (0.36 + hash2(u, mp.s + 3) * 0.24);
				const ug = ctx.createRadialGradient(ux, uy, 0, ux, uy, ur);
				if (u % 2 === 0) {
					ug.addColorStop(0, "rgba(168, 206, 94, 0.3)");
					ug.addColorStop(1, "rgba(168, 206, 94, 0)");
				} else {
					ug.addColorStop(0, "rgba(15, 29, 11, 0.32)");
					ug.addColorStop(1, "rgba(15, 29, 11, 0)");
				}
				ctx.fillStyle = ug;
				ctx.beginPath();
				ctx.arc(ux, uy, ur, 0, TAU);
				ctx.fill();
			}

			// Fine velvety bryophyte pile texture (subtle low-contrast micro-fibers rather than noisy confetti dots!)
			for (let g = 0; g < mp.grains; g += 1) {
				const ga = hash2(g * 17 + 5, mp.s + 13) * TAU;
				const gr = Math.sqrt(hash2(mp.s + 29, g * 23 + 11));
				const cosR = Math.cos(mp.rot);
				const sinR = Math.sin(mp.rot);
				const lx = Math.cos(ga) * mp.rx * 1.06 * gr;
				const ly = Math.sin(ga) * mp.ry * 1.06 * gr;
				const gx = mp.cx + lx * cosR - ly * sinR;
				const gy = mp.cy + lx * sinR + ly * cosR;
				const sz = 0.55 + hash2(g * 7, mp.s + 41) * 0.72;
				const sunBias = (mp.cx - gx) * 0.022 + (mp.cy - gy) * 0.022;
				const pick = hash2(g * 31, mp.s + 53) + sunBias;

				if (pick > 0.78) {
					ctx.fillStyle = "rgba(192, 222, 118, 0.34)";
				} else if (pick > 0.46) {
					ctx.fillStyle = "rgba(140, 180, 80, 0.32)";
				} else if (pick > 0.2) {
					ctx.fillStyle = "rgba(26, 46, 18, 0.32)";
				} else {
					ctx.fillStyle = "rgba(16, 30, 11, 0.34)";
				}
				ctx.beginPath();
				ctx.ellipse(gx, gy, sz * 1.15, sz * 0.75, ga, 0, TAU);
				ctx.fill();
			}

			ctx.restore();
		}

		// 3. Tight feathered ragged moss fuzz hugging the mat edge (no stray detached dots far across bare rock)
		for (let f = 0; f < 30; f += 1) {
			const fa = hash2(f * 19 + 3, seed + 131) * TAU;
			const spread = 0.56 + hash2(seed + 149, f * 23) * 0.4;
			const fx =
				mossBaseX +
				mossTanX * Math.cos(fa) * rock.radius * 0.54 * spread +
				mossDirX * Math.sin(fa) * rock.radius * 0.4 * spread;
			const fy =
				mossBaseY +
				mossTanY * Math.cos(fa) * rock.radius * 0.54 * spread +
				mossDirY * Math.sin(fa) * rock.radius * 0.4 * spread;
			const fr = 0.65 + hash2(f * 7, seed + 173) * 1.05;
			ctx.fillStyle =
				f % 3 === 0
					? "rgba(140, 178, 80, 0.42)"
					: f % 3 === 1
						? b.mossColor
						: "rgba(30, 50, 20, 0.46)";
			ctx.globalAlpha = 0.62;
			ctx.beginPath();
			ctx.ellipse(fx, fy, fr * 1.2, fr * 0.8, fa, 0, TAU);
			ctx.fill();
			ctx.globalAlpha = 1;
		}

		ctx.restore();

		// Crisp dark stone contact outline (slightly softer than harsh vector ink)
		ctx.strokeStyle = "rgba(18, 14, 10, 0.72)";
		ctx.lineWidth = 1.35;
		ctx.lineJoin = "round";
		traceWeatheredRock(0, 0, 1.0);
		ctx.stroke();

		ctx.restore();
	}

	// ---- Silky Smooth Pheromone Ribbon Layer ----
	private renderPheromones(ctx: CanvasRenderingContext2D, engine: AntColonyEngine): void {
		const g = engine.pheromones;
		if (
			!this.pheroCanvas ||
			this.pheroCanvas.width !== g.cols ||
			this.pheroCanvas.height !== g.rows
		) {
			const c = document.createElement("canvas");
			c.width = g.cols;
			c.height = g.rows;
			this.pheroCanvas = c;
			this.pheroCtx = c.getContext("2d");
			this.pheroImg = this.pheroCtx ? this.pheroCtx.createImageData(g.cols, g.rows) : null;
		}
		if (!this.pheroCanvas || !this.pheroCtx || !this.pheroImg) return;

		const data = this.pheroImg.data;
		const [fr, fg, fb] = engine.biome.foodTrailRgb;
		const [hr, hg, hb] = engine.biome.homeTrailRgb;
		const [ar, ag, ab] = engine.biome.alarmTrailRgb;

		const len = g.cols * g.rows;
		for (let i = 0; i < len; i += 1) {
			const fv = g.food[i];
			const hv = g.home[i];
			const av = g.alarm[i];
			const off = i * 4;

			if (fv < 0.015 && hv < 0.025 && av < 0.02) {
				data[off + 3] = 0;
				continue;
			}

			// Asymptotic soft-shoulder tone curves prevent flat blown-out chalk plateaus on heavy highways
			const fSat = fv > 0.015 ? 1 - Math.exp(-fv * 1.1) : 0;
			const hSat = hv > 0.025 ? 1 - Math.exp(-hv * 0.95) : 0;
			const aSat = av > 0.02 ? 1 - Math.exp(-av * 1.35) : 0;

			// Smooth gossamer outer edge + restrained ceiling so soil grain, ants, and food always stay crisp
			const fA = Math.pow(fSat, 1.22) * 0.48;
			const hA = Math.pow(hSat, 1.12) * 0.24;
			const aA = Math.pow(aSat, 1.15) * 0.54;

			// Core-to-edge chromatic richness: keep blue low on food & green/blue low on alarm so screen blend stays jewel-vivid
			const fCore = fSat * fSat;
			const frC = fr * (0.9 + 0.1 * fCore) + fCore * 14;
			const fgC = fg * (0.76 + 0.24 * fCore) + fCore * 14;
			const fbC = fb * (0.42 + 0.34 * fCore);

			const aCore = aSat * aSat;
			const arC = ar * (0.92 + 0.08 * aCore) + aCore * 18;
			const agC = ag * (0.62 + 0.24 * aCore);
			const abC = ab * (0.58 + 0.2 * aCore);

			const sum = fA + hA + aA;
			const inv = sum > 0.0001 ? 1 / sum : 0;

			data[off] = Math.min(255, Math.round((frC * fA + hr * hA + arC * aA) * inv));
			data[off + 1] = Math.min(255, Math.round((fgC * fA + hg * hA + agC * aA) * inv));
			data[off + 2] = Math.min(255, Math.round((fbC * fA + hb * hA + abC * aA) * inv));

			// Screen-style alpha union combines overlapping trails gracefully without muddy darkening
			const unionA = 1 - (1 - fA) * (1 - hA * 0.9) * (1 - aA);
			data[off + 3] = Math.round(clamp(unionA, 0, 0.56) * 255);
		}

		this.pheroCtx.putImageData(this.pheroImg, 0, 0);

		ctx.save();
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";
		ctx.globalCompositeOperation = "screen";
		ctx.drawImage(this.pheroCanvas, 0, 0, engine.worldW, engine.worldH);
		ctx.restore();
	}

	// ---- Handcrafted Botanical Food Patches (Apple Wedge, Woodland Berries, Acorn & Seeds, Fallen Spider Husk) ----
	private drawFoodPatch(ctx: CanvasRenderingContext2D, patch: FoodPatch): void {
		const ratio = clamp(patch.totalAmount / Math.max(1, patch.maxAmount), 0.08, 1);
		ctx.save();
		ctx.translate(patch.x, patch.y);

		if (patch.kind === "apple") {
			ctx.rotate(patch.angle);
			const r = 25 * (0.68 + 0.32 * ratio);

			// Soft warm cider-juice moisture stain & contact shadow under the fallen wedge
			const stain = ctx.createRadialGradient(3, 4, 3, 3, 4, r * 1.32);
			stain.addColorStop(0, "rgba(12, 7, 4, 0.5)");
			stain.addColorStop(0.65, "rgba(56, 28, 12, 0.22)");
			stain.addColorStop(1, "rgba(12, 7, 4, 0)");
			ctx.fillStyle = stain;
			ctx.beginPath();
			ctx.ellipse(3, 4, r * 1.2, r * 0.95, 0, 0, TAU);
			ctx.fill();

			// Tiny curved woody apple stem peeking from the upper crown of the slice
			const topX = Math.cos(-1.26) * r * 1.04;
			const topY = Math.sin(-1.26) * r * 1.04;
			ctx.strokeStyle = "#2b160a";
			ctx.lineWidth = 2.6;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.moveTo(topX, topY);
			ctx.quadraticCurveTo(topX - 4.2, topY - 4.0, topX - 7.0, topY - 2.2);
			ctx.stroke();
			ctx.strokeStyle = "#6e4425";
			ctx.lineWidth = 1.3;
			ctx.stroke();

			// Curved Honeycrisp crimson-to-russet outer apple peel rind
			const skinGrad = ctx.createLinearGradient(0, -r, r * 1.1, r);
			skinGrad.addColorStop(0, "#d94a30");
			skinGrad.addColorStop(0.5, "#ab2920");
			skinGrad.addColorStop(1, "#6b1512");
			ctx.fillStyle = skinGrad;
			ctx.strokeStyle = "#3d0d0a";
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.arc(0, 0, r * 1.06, -1.26, 1.26);
			ctx.quadraticCurveTo(-r * 0.22, 0, Math.cos(-1.26) * r * 1.06, Math.sin(-1.26) * r * 1.06);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

			// Creamy-golden apple flesh inside the rind with organic scalloped bite edge as ants nibble it!
			const fleshBackX = r * (0.44 - (0.52 + 0.48 * ratio) * 0.68);
			const endX = Math.cos(-1.17) * r * 0.88;
			const endY = Math.sin(-1.17) * r * 0.88;
			const biteAmp = (1 - ratio) * r * 0.14;

			const fleshGrad = ctx.createRadialGradient(r * 0.24, -r * 0.18, 2, r * 0.25, 0, r * 0.92);
			fleshGrad.addColorStop(0, "#fff9e6");
			fleshGrad.addColorStop(0.58, "#f0d490");
			fleshGrad.addColorStop(1, "#cca058");

			ctx.save();
			ctx.beginPath();
			ctx.arc(0, 0, r * 0.88, -1.17, 1.17);
			// Organic scalloped inner cut/bite contour from bottom back to top
			ctx.quadraticCurveTo(fleshBackX + biteAmp, r * 0.45, fleshBackX, r * 0.18);
			ctx.quadraticCurveTo(fleshBackX + biteAmp * 1.35, 0, fleshBackX, -r * 0.2);
			ctx.quadraticCurveTo(fleshBackX + biteAmp * 0.9, -r * 0.5, endX, endY);
			ctx.closePath();
			ctx.fillStyle = fleshGrad;
			ctx.fill();
			ctx.strokeStyle = "rgba(128, 78, 32, 0.35)";
			ctx.lineWidth = 0.9;
			ctx.stroke();

			// Clip ALL interior juice/morsel texture strictly inside the apple flesh (fixes crumbs spilling into dirt!)
			ctx.clip();

			// Subtle juicy translucent core crescent along the inner cut
			ctx.strokeStyle = "rgba(176, 128, 62, 0.32)";
			ctx.lineWidth = 1.4;
			ctx.beginPath();
			ctx.arc(fleshBackX - r * 0.08, 0, r * 0.34, -1.0, 1.0);
			ctx.stroke();

			// Crisp internal morsel highlights strictly bounded within the flesh
			for (const crumb of patch.crumbs) {
				const cRatio = clamp(crumb.amount / crumb.maxAmount, 0.25, 1);
				const cx = r * 0.28 + clamp(crumb.dx * 0.38, -r * 0.35, r * 0.42);
				const cy = clamp(crumb.dy * 0.5, -r * 0.65, r * 0.65);
				ctx.fillStyle =
					crumb.shade > 0.5 ? "rgba(255, 252, 236, 0.52)" : "rgba(218, 178, 102, 0.35)";
				ctx.beginPath();
				ctx.arc(cx, cy, crumb.radius * 0.34 * cRatio, 0, TAU);
				ctx.fill();
			}

			// Two distinct glossy mahogany teardrop apple pips nestled cleanly inside the core!
			if (ratio > 0.32) {
				const pipX = Math.max(fleshBackX + 4.4, r * 0.14);
				for (const [py, tilt] of [
					[-r * 0.19, 0.45],
					[r * 0.19, -0.45],
				] as const) {
					ctx.fillStyle = "#421e0f";
					ctx.strokeStyle = "#1f0c05";
					ctx.lineWidth = 0.65;
					ctx.beginPath();
					ctx.ellipse(pipX, py, 2.5, 1.35, tilt, 0, TAU);
					ctx.fill();
					ctx.stroke();

					ctx.fillStyle = "rgba(232, 178, 134, 0.55)";
					ctx.beginPath();
					ctx.ellipse(pipX - 0.4, py - 0.35, 0.9, 0.4, tilt, 0, TAU);
					ctx.fill();
				}
			}
			ctx.restore();

			// Crisp sunlit skin gloss arc + tiny golden apple lenticel flecks along the peel
			ctx.strokeStyle = "rgba(255, 204, 168, 0.55)";
			ctx.lineWidth = 1.65;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.arc(0, 0, r * 0.97, -0.96, 0.32);
			ctx.stroke();

			ctx.fillStyle = "rgba(255, 224, 168, 0.45)";
			for (const a of [-0.7, -0.22, 0.25, 0.72]) {
				ctx.beginPath();
				ctx.arc(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97, 0.75, 0, TAU);
				ctx.fill();
			}

			ctx.restore();
			return;
		}

		if (patch.kind === "berry") {
			// Compute centroid & top anchor of remaining berries so stem/leaves NEVER float detached when harvested!
			let cx = 0;
			let cy = 0;
			let topCrumb = patch.crumbs[0];
			if (patch.crumbs.length > 0) {
				for (const cr of patch.crumbs) {
					cx += cr.dx;
					cy += cr.dy;
					if (cr.dy < topCrumb.dy) topCrumb = cr;
				}
				cx /= patch.crumbs.length;
				cy /= patch.crumbs.length;
			}

			// Translucent deep burgundy juice stain seeping organically beneath the remaining berries
			const stainR = 14 + ratio * 16;
			const stain = ctx.createRadialGradient(cx, cy + 2, 2, cx, cy + 2, stainR);
			stain.addColorStop(0, "rgba(82, 12, 30, 0.52)");
			stain.addColorStop(0.62, "rgba(56, 9, 22, 0.22)");
			stain.addColorStop(1, "rgba(56, 9, 22, 0)");
			ctx.fillStyle = stain;
			ctx.beginPath();
			ctx.arc(cx, cy + 2, stainR, 0, TAU);
			ctx.fill();

			// Anchor woody bramble twig & serrated veined woodland leaves directly behind the remaining cluster
			const anchorX = topCrumb ? (cx + topCrumb.dx) * 0.5 : 0;
			const anchorY = topCrumb ? Math.min(cy - 5, topCrumb.dy - 3) : -8;
			const leafScale = 0.72 + 0.28 * ratio;

			ctx.save();
			ctx.translate(anchorX, anchorY);
			ctx.rotate(patch.angle * 0.22);
			ctx.scale(leafScale, leafScale);

			// Two sculpted veined woodland bramble leaves fanning cleanly from the twig
			const drawBrambleLeaf = (lx: number, ly: number, la: number, lLen: number, lWid: number) => {
				ctx.save();
				ctx.translate(lx, ly);
				ctx.rotate(la);

				// Contact shadow
				ctx.fillStyle = "rgba(8, 5, 4, 0.42)";
				ctx.beginPath();
				ctx.moveTo(1.2, 1.8);
				ctx.quadraticCurveTo(lLen * 0.45 + 1.2, -lWid + 1.8, lLen + 1.2, 1.8);
				ctx.quadraticCurveTo(lLen * 0.45 + 1.2, lWid + 1.8, 1.2, 1.8);
				ctx.closePath();
				ctx.fill();

				// Pointed tapered woodland leaf blade with warm sunlit upper half
				const lg = ctx.createLinearGradient(0, -lWid, 0, lWid);
				lg.addColorStop(0, "#6e9444");
				lg.addColorStop(0.5, "#486d31");
				lg.addColorStop(1, "#2a451c");
				ctx.fillStyle = lg;
				ctx.strokeStyle = "#1a2b12";
				ctx.lineWidth = 0.85;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				ctx.quadraticCurveTo(lLen * 0.32, -lWid * 1.05, lLen * 0.65, -lWid * 0.72);
				ctx.quadraticCurveTo(lLen * 0.86, -lWid * 0.34, lLen, 0);
				ctx.quadraticCurveTo(lLen * 0.86, lWid * 0.34, lLen * 0.65, lWid * 0.72);
				ctx.quadraticCurveTo(lLen * 0.32, lWid * 1.05, 0, 0);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();

				// Crisp pale botanical midrib & lateral veins
				ctx.strokeStyle = "rgba(204, 232, 152, 0.42)";
				ctx.lineWidth = 0.65;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(0.8, 0);
				ctx.lineTo(lLen * 0.84, 0);
				ctx.moveTo(lLen * 0.32, 0);
				ctx.lineTo(lLen * 0.56, -lWid * 0.48);
				ctx.moveTo(lLen * 0.32, 0);
				ctx.lineTo(lLen * 0.56, lWid * 0.48);
				ctx.moveTo(lLen * 0.58, 0);
				ctx.lineTo(lLen * 0.76, -lWid * 0.28);
				ctx.moveTo(lLen * 0.58, 0);
				ctx.lineTo(lLen * 0.76, lWid * 0.28);
				ctx.stroke();

				ctx.restore();
			};

			drawBrambleLeaf(-3, -2, -2.42, 14.5, 4.8);
			drawBrambleLeaf(2, -3, -0.58, 13.0, 4.3);
			if (ratio > 0.42) {
				drawBrambleLeaf(-1, -4, -1.55, 10.5, 3.6);
			}

			// Curved woody bramble stem + fine berry pedicel forks tucked into the cluster
			ctx.lineCap = "round";
			ctx.strokeStyle = "#24160d";
			ctx.lineWidth = 2.6;
			ctx.beginPath();
			ctx.moveTo(-11, -5);
			ctx.quadraticCurveTo(-2, -7.5, 6, -1.5);
			ctx.stroke();

			ctx.strokeStyle = "#66482e";
			ctx.lineWidth = 1.45;
			ctx.stroke();

			ctx.strokeStyle = "#4d3822";
			ctx.lineWidth = 1.0;
			ctx.beginPath();
			ctx.moveTo(-3, -5);
			ctx.lineTo(-4, 2);
			ctx.moveTo(1, -4.5);
			ctx.lineTo(2, 3);
			ctx.stroke();
			ctx.restore();

			// Painter's-order sorted plump shaded woodland berries (back-to-front 3D overlap!)
			const sorted =
				patch.crumbs.length > 1 ? [...patch.crumbs].sort((a, b) => a.dy - b.dy) : patch.crumbs;

			for (const crumb of sorted) {
				const cRatio = clamp(crumb.amount / crumb.maxAmount, 0.22, 1);
				const r = crumb.radius * (0.48 + 0.52 * cRatio);

				// Soft grounded berry shadow
				ctx.fillStyle = "rgba(8, 4, 5, 0.48)";
				ctx.beginPath();
				ctx.arc(crumb.dx + 1.4, crumb.dy + 2.0, r * 1.02, 0, TAU);
				ctx.fill();

				// Luscious wildberry ruby-to-blackberry radial shading
				const bg = ctx.createRadialGradient(
					crumb.dx - r * 0.32,
					crumb.dy - r * 0.34,
					r * 0.1,
					crumb.dx + r * 0.08,
					crumb.dy + r * 0.1,
					r * 1.08,
				);
				bg.addColorStop(0, crumb.shade > 0.5 ? "#eb6a80" : "#cf4662");
				bg.addColorStop(0.45, crumb.shade > 0.5 ? "#a3223c" : "#871b32");
				bg.addColorStop(0.84, "#4f0c1c");
				bg.addColorStop(1, "#29050e");
				ctx.fillStyle = bg;
				ctx.strokeStyle = "rgba(24, 5, 10, 0.85)";
				ctx.lineWidth = 0.95;
				ctx.beginPath();
				ctx.arc(crumb.dx, crumb.dy, r, 0, TAU);
				ctx.fill();
				ctx.stroke();

				// Subtle lower-right bounced ruby rim light for plump translucency
				ctx.strokeStyle = "rgba(224, 88, 114, 0.28)";
				ctx.lineWidth = 0.85;
				ctx.beginPath();
				ctx.arc(crumb.dx, crumb.dy, r * 0.84, 0.25, 1.35);
				ctx.stroke();

				// Tiny dark star-shaped dried blossom calyx crown on the lower-right face of plump berries
				if (r > 3.2) {
					const calX = crumb.dx + r * 0.34 * Math.cos(crumb.shade * 2.2 + 0.5);
					const calY = crumb.dy + r * 0.34 * Math.sin(crumb.shade * 2.2 + 0.5);
					const calR = r * 0.24;
					ctx.strokeStyle = "rgba(28, 10, 12, 0.85)";
					ctx.lineWidth = 0.75;
					ctx.lineCap = "round";
					ctx.beginPath();
					for (let pt = 0; pt < 5; pt += 1) {
						const pa = (pt / 5) * TAU + crumb.shade * 3;
						ctx.moveTo(calX, calY);
						ctx.lineTo(calX + Math.cos(pa) * calR, calY + Math.sin(pa) * calR);
					}
					ctx.stroke();
					ctx.fillStyle = "#1f080c";
					ctx.beginPath();
					ctx.arc(calX, calY, calR * 0.42, 0, TAU);
					ctx.fill();
				}

				// Crisp double moist berry gloss specular
				ctx.fillStyle = "rgba(255, 224, 232, 0.72)";
				ctx.beginPath();
				ctx.ellipse(crumb.dx - r * 0.3, crumb.dy - r * 0.32, r * 0.26, r * 0.16, -0.65, 0, TAU);
				ctx.fill();

				ctx.fillStyle = "rgba(255, 250, 252, 0.82)";
				ctx.beginPath();
				ctx.arc(crumb.dx - r * 0.38, crumb.dy - r * 0.38, Math.max(0.55, r * 0.1), 0, TAU);
				ctx.fill();
			}

			ctx.restore();
			return;
		}

		if (patch.kind === "seeds") {
			// Soft feathered ground shadow beneath the cracked oak acorn & scattered woodland seeds
			const sR = 22 + ratio * 11;
			const seedShadow = ctx.createRadialGradient(1, 3, 3, 1, 3, sR);
			seedShadow.addColorStop(0, "rgba(10, 7, 4, 0.42)");
			seedShadow.addColorStop(0.65, "rgba(10, 7, 4, 0.16)");
			seedShadow.addColorStop(1, "rgba(10, 7, 4, 0)");
			ctx.fillStyle = seedShadow;
			ctx.beginPath();
			ctx.arc(1, 3, sR, 0, TAU);
			ctx.fill();

			// Sculpted cracked oak acorn (nut + cross-hatched cupule cap + exposed golden kernel)
			ctx.save();
			ctx.rotate(patch.angle);
			ctx.translate(-8.5, -4.5);
			const acornScale = 0.78 + 0.22 * ratio;
			ctx.scale(acornScale, acornScale);

			// Contact shadow under acorn
			ctx.fillStyle = "rgba(8, 5, 3, 0.44)";
			ctx.beginPath();
			ctx.ellipse(2, 3.2, 10.5, 7.6, 0.15, 0, TAU);
			ctx.fill();

			// Warm chestnut oak acorn nut body
			const nutGrad = ctx.createRadialGradient(-1, -1.5, 1, 2, 1, 10.5);
			nutGrad.addColorStop(0, "#b87a3d");
			nutGrad.addColorStop(0.55, "#7d491e");
			nutGrad.addColorStop(1, "#3d200c");
			ctx.fillStyle = nutGrad;
			ctx.strokeStyle = "#261408";
			ctx.lineWidth = 1.15;
			ctx.beginPath();
			ctx.moveTo(-2, -6.2);
			ctx.quadraticCurveTo(8.5, -5.8, 10.6, 0);
			ctx.quadraticCurveTo(8.5, 5.8, -2, 6.2);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

			// Exposed golden-cream split acorn kernel along the cracked tip (shrinks as harvested!)
			if (ratio > 0.2) {
				const kScale = 0.5 + 0.5 * ratio;
				ctx.fillStyle = "#f2dfa6";
				ctx.strokeStyle = "#5c3b18";
				ctx.lineWidth = 0.8;
				ctx.beginPath();
				ctx.ellipse(5.8, 0.6, 4.4 * kScale, 2.7 * kScale, -0.18, 0, TAU);
				ctx.fill();
				ctx.stroke();

				ctx.fillStyle = "rgba(255, 250, 232, 0.7)";
				ctx.beginPath();
				ctx.ellipse(5.1, -0.2, 2.2 * kScale, 1.0 * kScale, -0.2, 0, TAU);
				ctx.fill();
			}

			// Glossy longitudinal chestnut highlight on upper shell
			ctx.strokeStyle = "rgba(245, 205, 150, 0.34)";
			ctx.lineWidth = 1.25;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.moveTo(0.2, -3.6);
			ctx.quadraticCurveTo(4.2, -4.1, 7.2, -2.2);
			ctx.stroke();

			// Textured cross-hatched acorn cupule cap seated firmly on the nut base
			const capGrad = ctx.createRadialGradient(-4.5, -2.5, 1, -3.2, 0, 8.5);
			capGrad.addColorStop(0, "#7d5938");
			capGrad.addColorStop(0.6, "#543922");
			capGrad.addColorStop(1, "#2b1b0e");
			ctx.fillStyle = capGrad;
			ctx.strokeStyle = "#1f130a";
			ctx.lineWidth = 1.15;
			ctx.beginPath();
			ctx.arc(-1.8, 0, 7.2, Math.PI * 0.52, Math.PI * 1.48);
			ctx.quadraticCurveTo(
				0.2,
				0,
				-1.8 + Math.cos(Math.PI * 0.52) * 7.2,
				Math.sin(Math.PI * 0.52) * 7.2,
			);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();

			// Cross-hatched botanical cupule scales clipped cleanly inside the cap
			ctx.save();
			ctx.clip();
			ctx.strokeStyle = "rgba(222, 184, 134, 0.28)";
			ctx.lineWidth = 0.75;
			for (let g = -7; g <= 7; g += 2.6) {
				ctx.beginPath();
				ctx.moveTo(-9, g - 3);
				ctx.lineTo(1, g + 3);
				ctx.moveTo(-9, g + 3);
				ctx.lineTo(1, g - 3);
				ctx.stroke();
			}
			ctx.restore();

			// Curved woody acorn stem peduncle
			ctx.strokeStyle = "#2b190c";
			ctx.lineWidth = 2.4;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.moveTo(-8.8, 0);
			ctx.quadraticCurveTo(-11.8, -0.8, -13.2, -2.6);
			ctx.stroke();
			ctx.strokeStyle = "#6e4b2c";
			ctx.lineWidth = 1.25;
			ctx.stroke();
			ctx.restore();

			// Spilled striped sunflower seeds & golden honey kernels tightly clustered around the cracked acorn
			for (const crumb of patch.crumbs) {
				const cRatio = clamp(crumb.amount / crumb.maxAmount, 0.28, 1);
				const isKernel = crumb.shade > 0.62;
				const rx = crumb.radius * (isKernel ? 1.05 : 1.38) * (0.58 + 0.42 * cRatio);
				const ry = crumb.radius * (isKernel ? 0.68 : 0.66) * (0.58 + 0.42 * cRatio);
				const rot = crumb.shade * TAU;
				// Gently pull outer seeds closer to the acorn so nothing looks stranded
				const sx = crumb.dx * 0.86 + 2.2;
				const sy = crumb.dy * 0.86 + 1.4;

				ctx.save();
				ctx.translate(sx, sy);
				ctx.rotate(rot);

				ctx.fillStyle = "rgba(8, 5, 3, 0.44)";
				ctx.beginPath();
				ctx.ellipse(1.1, 1.7, rx, ry, 0, 0, TAU);
				ctx.fill();

				if (isKernel) {
					// Plump golden-amber hulled pine-nut / millet kernel
					const kg = ctx.createRadialGradient(-rx * 0.25, -ry * 0.25, 0.4, 0, 0, rx * 1.1);
					kg.addColorStop(0, "#fae7b0");
					kg.addColorStop(0.6, "#d9ae5e");
					kg.addColorStop(1, "#8c6528");
					ctx.fillStyle = kg;
					ctx.strokeStyle = "#3b280e";
					ctx.lineWidth = 0.95;
					ctx.beginPath();
					ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
					ctx.fill();
					ctx.stroke();
				} else {
					// Crisp dark-striped sunflower seed with pale pointed tip
					ctx.fillStyle = "#3e3226";
					ctx.strokeStyle = "#1c150e";
					ctx.lineWidth = 1.0;
					ctx.beginPath();
					ctx.moveTo(rx, 0);
					ctx.quadraticCurveTo(0, -ry * 1.4, -rx, 0);
					ctx.quadraticCurveTo(0, ry * 1.4, rx, 0);
					ctx.closePath();
					ctx.fill();
					ctx.stroke();

					// Signature ivory twin stripes along the hull
					ctx.strokeStyle = "#e8d8ad";
					ctx.lineWidth = 1.05;
					ctx.beginPath();
					ctx.moveTo(-rx * 0.62, -ry * 0.24);
					ctx.quadraticCurveTo(0, -ry * 0.48, rx * 0.72, 0);
					ctx.moveTo(-rx * 0.62, ry * 0.24);
					ctx.quadraticCurveTo(0, ry * 0.48, rx * 0.72, 0);
					ctx.stroke();
				}
				ctx.restore();
			}

			ctx.restore();
			return;
		}

		// CARCASS — High-contrast fallen Wolf Spider husk with curled banded legs, dorsal chevrons & harvestable protein morsels
		ctx.rotate(patch.angle);
		const sc = 0.72 + 0.28 * ratio;
		ctx.globalAlpha = 0.74 + 0.26 * ratio;
		ctx.scale(sc, sc);

		// Soft ground shadow + faint amber hemolymph soil stain
		const stain = ctx.createRadialGradient(0, 2, 2, 0, 2, 23);
		stain.addColorStop(0, "rgba(18, 12, 7, 0.56)");
		stain.addColorStop(0.62, "rgba(68, 52, 26, 0.22)");
		stain.addColorStop(1, "rgba(12, 8, 5, 0)");
		ctx.fillStyle = stain;
		ctx.beginPath();
		ctx.ellipse(1, 2.5, 22, 16, 0, 0, TAU);
		ctx.fill();

		// 8 Anatomically Curled Banded Arachnid Legs (signature Wolf Spider death-curl with pale chitin joints)
		const legConfigs = [
			{ bx: 5.5, by: 3.4, kx: 11.5, ky: 11.8, tx: 14.2, ty: 6.4 },
			{ bx: 2.2, by: 4.2, kx: 5.2, ky: 14.8, tx: 1.8, ty: 10.6 },
			{ bx: -1.6, by: 4.2, kx: -4.2, ky: 15.2, tx: -7.2, ty: 10.8 },
			{ bx: -5.4, by: 3.6, kx: -12.6, ky: 13.0, tx: -15.4, ty: 7.4 },
		];
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		for (const side of [-1, 1]) {
			for (let li = 0; li < legConfigs.length; li += 1) {
				const lg = legConfigs[li];
				// Dark outline for crisp separation against dark forest floor
				ctx.strokeStyle = "#140e0a";
				ctx.lineWidth = 3.1;
				ctx.beginPath();
				ctx.moveTo(lg.bx, side * lg.by);
				ctx.lineTo(lg.kx, side * lg.ky);
				ctx.lineTo(lg.tx, side * lg.ty);
				ctx.stroke();

				// Warm-taupe banded femur & tibia segments
				ctx.strokeStyle = "#6e5a49";
				ctx.lineWidth = 1.6;
				ctx.beginPath();
				ctx.moveTo(lg.bx, side * lg.by);
				ctx.lineTo(lg.kx, side * lg.ky);
				ctx.lineTo(lg.tx, side * lg.ty);
				ctx.stroke();

				// Subtle tapered banded tarsus highlight near knee (natural wolf-spider stripe, not pin dot)
				ctx.strokeStyle = "#a88f74";
				ctx.lineWidth = 1.1;
				ctx.beginPath();
				ctx.moveTo(lg.bx + (lg.kx - lg.bx) * 0.55, side * (lg.by + (lg.ky - lg.by) * 0.55));
				ctx.lineTo(lg.kx + (lg.tx - lg.kx) * 0.25, side * (lg.ky + (lg.ty - lg.ky) * 0.25));
				ctx.stroke();
			}

			// Curled front pedipalps
			ctx.strokeStyle = "#140e0a";
			ctx.lineWidth = 2.1;
			ctx.beginPath();
			ctx.moveTo(9.2, side * 2.2);
			ctx.quadraticCurveTo(13.4, side * 4.4, 12.2, side * 1.4);
			ctx.stroke();
			ctx.strokeStyle = "#7a6552";
			ctx.lineWidth = 1.05;
			ctx.stroke();
		}

		// Sculpted weathered Wolf Spider abdomen (deflates subtly as ants harvest it)
		const abRx = 10.2 * (0.68 + 0.32 * ratio);
		const abRy = 7.6 * (0.66 + 0.34 * ratio);
		const abGrad = ctx.createRadialGradient(-8.5, -2.2, 1.2, -7.2, 0, abRx * 1.15);
		abGrad.addColorStop(0, "#7d6856");
		abGrad.addColorStop(0.55, "#4c3e34");
		abGrad.addColorStop(1, "#241b16");
		ctx.fillStyle = abGrad;
		ctx.strokeStyle = "#140e0a";
		ctx.lineWidth = 1.35;
		ctx.beginPath();
		ctx.ellipse(-7.2, 0, abRx, abRy, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Pale parchment dorsal chevrons (matches live Wolf Spider pattern for instant recognition)
		ctx.strokeStyle = "rgba(196, 172, 140, 0.72)";
		ctx.lineWidth = 1.25;
		for (let c = 0; c < 3; c += 1) {
			const cx = -3.8 - c * 2.9 * (0.72 + 0.28 * ratio);
			const sp = (3.8 - c * 0.75) * (0.7 + 0.3 * ratio);
			ctx.beginPath();
			ctx.moveTo(cx - sp * 0.45, -sp);
			ctx.lineTo(cx + sp * 0.35, 0);
			ctx.lineTo(cx - sp * 0.45, sp);
			ctx.stroke();
		}

		// Cephalothorax carapace with signature pale median stripe & dimmed eyes
		const cephGrad = ctx.createRadialGradient(3.2, -1.6, 0.8, 4.2, 0, 7.2);
		cephGrad.addColorStop(0, "#7c6858");
		cephGrad.addColorStop(0.6, "#4d3f35");
		cephGrad.addColorStop(1, "#261e19");
		ctx.fillStyle = cephGrad;
		ctx.strokeStyle = "#140e0a";
		ctx.lineWidth = 1.3;
		ctx.beginPath();
		ctx.ellipse(4.2, 0, 6.4, 5.2, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "rgba(194, 171, 142, 0.68)";
		ctx.beginPath();
		ctx.ellipse(3.6, 0, 4.0, 1.35, 0, 0, TAU);
		ctx.fill();

		// Dimmed lifeless eyes (dull bronze instead of live glowing amber)
		ctx.fillStyle = "#6e4b24";
		ctx.beginPath();
		ctx.arc(8.4, -1.5, 1.15, 0, TAU);
		ctx.arc(8.4, 1.5, 1.15, 0, TAU);
		ctx.fill();

		// Subtle cracked chitin breach along lower-left abdomen flank where ants carve protein morsels
		if (patch.crumbs.length > 0) {
			ctx.fillStyle = "rgba(38, 22, 12, 0.72)";
			ctx.beginPath();
			ctx.ellipse(-8.2, 2.4, 4.8 * (0.5 + 0.5 * ratio), 2.8 * (0.5 + 0.5 * ratio), 0.35, 0, TAU);
			ctx.fill();
		}

		// Harvestable organic amber-cream protein morsels nestled along the abdomen breach (clearly edible, zero egg-cluster look)
		for (let i = 0; i < patch.crumbs.length; i += 1) {
			const crumb = patch.crumbs[i];
			const cRatio = clamp(crumb.amount / crumb.maxAmount, 0.25, 1);
			const rx = clamp(crumb.radius * 0.44 * cRatio, 1.1, 2.1);
			const ry = rx * 0.72;
			const mx = -7.8 + clamp(crumb.dx * 0.38, -5.8, 5.4);
			const my = 1.6 + clamp(crumb.dy * 0.34, -3.6, 4.4);
			const rot = crumb.shade * TAU;
			ctx.fillStyle = crumb.shade > 0.5 ? "#e3c488" : "#c79e62";
			ctx.strokeStyle = "rgba(34, 20, 10, 0.85)";
			ctx.lineWidth = 0.75;
			ctx.beginPath();
			ctx.ellipse(mx, my, rx, ry, rot, 0, TAU);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "rgba(255, 246, 220, 0.55)";
			ctx.beginPath();
			ctx.arc(mx - rx * 0.22, my - ry * 0.22, rx * 0.28, 0, TAU);
			ctx.fill();
		}

		ctx.restore();
	}

	// ---- Subtle Natural Fallen Ant Remains (Curled legs, gently fading into the soil) ----
	private drawFallenAnt(ctx: CanvasRenderingContext2D, fa: FallenAnt): void {
		const lifeT = clamp(fa.age / fa.maxAge, 0, 1);
		const alpha = lifeT < 0.58 ? 0.82 : 0.82 * (1 - (lifeT - 0.58) / 0.42);
		if (alpha <= 0.02) return;

		const s = fa.size * 0.9;
		const isSoldier = fa.caste === "soldier";
		const mutedBody = isSoldier ? "#69352a" : fa.caste === "scout" ? "#8a5c32" : "#75452b";
		const mutedRim = isSoldier ? "#995c48" : "#ad7c52";
		const mutedDark = "#21120a";

		ctx.save();
		ctx.translate(fa.x, fa.y);
		ctx.rotate(fa.angle);
		ctx.globalAlpha = alpha;

		// Soft ground shadow anchoring the curled husk onto the soil
		ctx.fillStyle = "rgba(8, 5, 3, 0.42)";
		ctx.beginPath();
		ctx.ellipse(0.6, 1.4, s * 1.28, s * 0.72, 0.1, 0, TAU);
		ctx.fill();

		// Curled brittle legs tucked inward toward the thorax (outlined + pale dry-chitin highlight)
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		for (const side of [-1, 1]) {
			for (const [ax, curl] of [
				[-s * 0.3, -0.18],
				[0, -0.05],
				[s * 0.32, 0.16],
			] as const) {
				const kx = ax + s * (0.12 + curl);
				const ky = side * s * 0.88;
				const fx = ax - s * (0.14 - curl * 0.4);
				const fy = side * s * 0.62;
				ctx.strokeStyle = mutedDark;
				ctx.lineWidth = isSoldier ? 1.8 : 1.45;
				ctx.beginPath();
				ctx.moveTo(ax, side * s * 0.2);
				ctx.lineTo(kx, ky);
				ctx.lineTo(fx, fy);
				ctx.stroke();

				ctx.strokeStyle = mutedRim;
				ctx.lineWidth = 0.65;
				ctx.stroke();
			}
		}

		// Curled gaster with subtle dry tergite bands
		ctx.fillStyle = mutedBody;
		ctx.strokeStyle = mutedDark;
		ctx.lineWidth = 0.9;
		ctx.beginPath();
		ctx.ellipse(-s * 0.76, s * 0.12, s * 0.58, s * 0.42, 0.26, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Subtle pale dusty-chitin highlight so fallen ants read cleanly on dark soil without looking glossy/alive
		ctx.fillStyle = "rgba(218, 184, 146, 0.28)";
		ctx.beginPath();
		ctx.ellipse(-s * 0.74, 0, s * 0.28, s * 0.12, 0.22, 0, TAU);
		ctx.fill();

		// Tiny petiole node + thorax
		ctx.fillStyle = mutedBody;
		ctx.beginPath();
		ctx.arc(-s * 0.3, s * 0.04, s * 0.12, 0, TAU);
		ctx.fill();

		ctx.beginPath();
		ctx.ellipse(0, 0, s * 0.38, s * 0.27, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// Tilted head
		ctx.beginPath();
		ctx.ellipse(
			s * 0.62,
			s * 0.1,
			s * (isSoldier ? 0.44 : 0.35),
			s * (isSoldier ? 0.42 : 0.31),
			-0.22,
			0,
			TAU,
		);
		ctx.fill();
		ctx.stroke();

		ctx.fillStyle = "rgba(218, 184, 146, 0.24)";
		ctx.beginPath();
		ctx.ellipse(s * 0.6, s * 0.02, s * 0.16, s * 0.09, -0.2, 0, TAU);
		ctx.fill();

		ctx.restore();
	}

	// ---- Anatomical 6-Leg Tripod-Gait Ant ----
	private drawAnt(ctx: CanvasRenderingContext2D, ant: AntEntity): void {
		const s = ant.size;
		const isSoldier = ant.caste === "soldier";
		const isScout = ant.caste === "scout";

		const bodyDark = isSoldier ? "#300d09" : isScout ? "#5c310c" : "#42180a";
		const bodyShadow = isSoldier ? "#631b13" : isScout ? "#9e5c1b" : "#803416";
		const bodyMain = isSoldier ? "#992e20" : isScout ? "#d98d36" : "#bd5726";
		const bodyHighlight = isSoldier ? "#de6a52" : isScout ? "#fad07d" : "#eb9457";
		const legColor = isSoldier ? "#782b1e" : isScout ? "#ab7230" : "#8f4a24";
		const legHighlight = isSoldier ? "#a84434" : isScout ? "#d99d52" : "#bd6b3a";

		ctx.save();
		ctx.translate(ant.x, ant.y);
		ctx.rotate(ant.angle);

		// 1. Soft grounded contact shadow
		ctx.fillStyle = "rgba(8, 5, 3, 0.4)";
		ctx.beginPath();
		ctx.ellipse(-s * 0.06, 2.2, s * 1.62, s * 0.84, 0, 0, TAU);
		ctx.fill();

		// 2. Authentic 6-Leg Alternating Tripod Gait (tapered muscular femur -> slender tibia/tarsus)
		const swing = Math.sin(ant.stridePhase);
		const legSpecs = [
			{ ax: s * 0.34, dirX: 0.74, spreadY: 1.06, reachY: 1.64, group: 1 }, // Front pair
			{ ax: -s * 0.03, dirX: 0.02, spreadY: 1.16, reachY: 1.74, group: -1 }, // Mid pair
			{ ax: -s * 0.36, dirX: -0.82, spreadY: 1.1, reachY: 1.7, group: 1 }, // Rear pair
		];

		ctx.lineCap = "round";
		ctx.lineJoin = "round";

		for (let i = 0; i < legSpecs.length; i += 1) {
			const spec = legSpecs[i];
			for (const side of [-1, 1]) {
				const phase = swing * spec.group * side;
				const coxaY = side * s * 0.22;
				const kneeX = spec.ax + s * (spec.dirX * 0.64 + phase * 0.28);
				const kneeY = side * s * spec.spreadY;
				const footX = spec.ax + s * (spec.dirX * 1.14 + phase * 0.44);
				const footY = side * s * spec.reachY;

				// Muscular femur segment (coxa -> knee)
				ctx.strokeStyle = "rgba(14, 8, 4, 0.76)";
				ctx.lineWidth = isSoldier ? 2.6 : 2.1;
				ctx.beginPath();
				ctx.moveTo(spec.ax, coxaY);
				ctx.lineTo(kneeX, kneeY);
				ctx.stroke();

				ctx.strokeStyle = legColor;
				ctx.lineWidth = isSoldier ? 1.55 : 1.25;
				ctx.stroke();

				// Slender tibia/tarsus segment (knee -> tarsus tip)
				ctx.strokeStyle = "rgba(14, 8, 4, 0.7)";
				ctx.lineWidth = isSoldier ? 1.7 : 1.4;
				ctx.beginPath();
				ctx.moveTo(kneeX, kneeY);
				ctx.lineTo(footX, footY);
				ctx.stroke();

				ctx.strokeStyle = legHighlight;
				ctx.lineWidth = isSoldier ? 0.92 : 0.76;
				ctx.stroke();
			}
		}

		// 3. Sweeping Articulated Antennae (scape + nimble funiculus, extra-long on Scouts)
		const antWave = Math.sin(ant.antennaPhase) * 0.24;
		for (const side of [-1, 1]) {
			const baseX = s * 0.92;
			const baseY = side * s * 0.22;
			const elbowX = s * (1.36 + (isScout ? 0.22 : 0));
			const elbowY = side * s * (0.58 + antWave * side * 0.4);
			const tipX = s * (1.76 + (isScout ? 0.36 : 0));
			const tipY = side * s * (0.34 + antWave * side);

			ctx.strokeStyle = "rgba(14, 8, 4, 0.65)";
			ctx.lineWidth = 1.55;
			ctx.beginPath();
			ctx.moveTo(baseX, baseY);
			ctx.lineTo(elbowX, elbowY);
			ctx.lineTo(tipX, tipY);
			ctx.stroke();

			ctx.strokeStyle = legHighlight;
			ctx.lineWidth = 0.85;
			ctx.stroke();
		}

		// 4. Sculpted Curved Mandibles (heavy serrated armored pincers on Major Soldiers!)
		const jawOpen = 0.14 + ant.jawPhase * 0.36;
		for (const side of [-1, 1]) {
			if (isSoldier) {
				// Filled curved tapered soldier pincer with inner shear edge
				const bx = s * 0.98;
				const byOut = side * s * 0.39;
				const byIn = side * s * 0.19;
				const tipX = s * 1.62;
				const tipY = side * s * (jawOpen + 0.1);
				ctx.fillStyle = "#2b0c08";
				ctx.strokeStyle = "#160604";
				ctx.lineWidth = 0.7;
				ctx.beginPath();
				ctx.moveTo(bx, byOut);
				ctx.quadraticCurveTo(s * 1.48, side * s * 0.56, tipX, tipY);
				ctx.quadraticCurveTo(s * 1.32, side * s * (jawOpen + 0.26), bx, byIn);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();

				// Warm metallic-chitin edge sheen along outer pincer curve
				ctx.strokeStyle = "rgba(210, 108, 78, 0.48)";
				ctx.lineWidth = 0.55;
				ctx.beginPath();
				ctx.moveTo(bx + s * 0.08, byOut * 0.92);
				ctx.quadraticCurveTo(s * 1.4, side * s * 0.48, tipX - s * 0.08, tipY);
				ctx.stroke();
			} else {
				ctx.strokeStyle = "#291108";
				ctx.lineWidth = 1.25;
				ctx.beginPath();
				ctx.moveTo(s * 1.0, side * s * 0.18);
				ctx.quadraticCurveTo(s * 1.22, side * s * 0.34, s * 1.3, side * s * (jawOpen + 0.04));
				ctx.stroke();
			}
		}

		// 5. Sculpted 4-Part Chitin Body: Gaster, Petiole Node, Thorax, Head
		const hitWhite = ant.hitFlash > 0.25;

		// 5a. Gaster (rear teardrop-oval abdomen with 3D lower shadow + curved tergite plates + specular gloss)
		ctx.fillStyle = hitWhite ? "#f5e2d0" : bodyShadow;
		ctx.strokeStyle = bodyDark;
		ctx.lineWidth = 1.05;
		ctx.beginPath();
		ctx.moveTo(-s * 1.56, 0);
		ctx.bezierCurveTo(-s * 1.48, -s * 0.52, -s * 0.56, -s * 0.56, -s * 0.36, 0);
		ctx.bezierCurveTo(-s * 0.56, s * 0.56, -s * 1.48, s * 0.52, -s * 1.56, 0);
		ctx.closePath();
		ctx.fill();

		if (!hitWhite) {
			// Sunlit dorsal chitin shell offset toward top-left
			ctx.fillStyle = bodyMain;
			ctx.beginPath();
			ctx.ellipse(-s * 0.92, -s * 0.06, s * 0.54, s * 0.39, -0.05, 0, TAU);
			ctx.fill();

			// Curved anatomical tergite plates wrapping around the rounded gaster
			ctx.strokeStyle = "rgba(24, 9, 4, 0.44)";
			ctx.lineWidth = 0.85;
			for (const gx of [-0.74, -1.04, -1.28]) {
				const hh = gx === -1.28 ? 0.26 : gx === -1.04 ? 0.41 : 0.43;
				ctx.beginPath();
				ctx.moveTo(s * gx, -s * hh);
				ctx.quadraticCurveTo(s * (gx + 0.14), 0, s * gx, s * hh);
				ctx.stroke();
			}

			// Warm chitin specular sheen + crisp glossy pinpoint glint
			ctx.fillStyle = bodyHighlight;
			ctx.globalAlpha = 0.62;
			ctx.beginPath();
			ctx.ellipse(-s * 0.84, -s * 0.18, s * 0.32, s * 0.13, -0.14, 0, TAU);
			ctx.fill();
			ctx.fillStyle = "rgba(255, 246, 224, 0.72)";
			ctx.beginPath();
			ctx.ellipse(-s * 0.76, -s * 0.21, s * 0.13, s * 0.055, -0.14, 0, TAU);
			ctx.fill();
			ctx.globalAlpha = 1;
		}
		ctx.strokeStyle = bodyDark;
		ctx.lineWidth = 1.05;
		ctx.beginPath();
		ctx.moveTo(-s * 1.56, 0);
		ctx.bezierCurveTo(-s * 1.48, -s * 0.52, -s * 0.56, -s * 0.56, -s * 0.36, 0);
		ctx.bezierCurveTo(-s * 0.56, s * 0.56, -s * 1.48, s * 0.52, -s * 1.56, 0);
		ctx.closePath();
		ctx.stroke();

		// 5b. Sculpted Petiole Waist Node (iconic ant silhouette between gaster & thorax)
		ctx.fillStyle = hitWhite ? "#f5e2d0" : bodyShadow;
		ctx.strokeStyle = bodyDark;
		ctx.lineWidth = 0.9;
		ctx.beginPath();
		ctx.ellipse(-s * 0.34, 0, s * 0.15, s * 0.14, 0, 0, TAU);
		ctx.fill();
		ctx.stroke();

		// 5c. Thorax (sleek muscular mesosoma with dorsal highlight ridge)
		ctx.fillStyle = hitWhite ? "#f5e2d0" : bodyShadow;
		ctx.strokeStyle = bodyDark;
		ctx.lineWidth = 1.0;
		ctx.beginPath();
		ctx.ellipse(s * 0.06, 0, s * 0.44, s * 0.32, 0, 0, TAU);
		ctx.fill();
		if (!hitWhite) {
			ctx.fillStyle = bodyMain;
			ctx.beginPath();
			ctx.ellipse(s * 0.08, -s * 0.04, s * 0.36, s * 0.24, 0, 0, TAU);
			ctx.fill();
			ctx.fillStyle = bodyHighlight;
			ctx.globalAlpha = 0.52;
			ctx.beginPath();
			ctx.ellipse(s * 0.12, -s * 0.11, s * 0.22, s * 0.09, -0.08, 0, TAU);
			ctx.fill();
			ctx.globalAlpha = 1;
		}
		ctx.beginPath();
		ctx.ellipse(s * 0.06, 0, s * 0.44, s * 0.32, 0, 0, TAU);
		ctx.stroke();

		// 5d. Head (broad armored shield-plate skull on Major Soldiers, sleek tapered oval on Workers/Scouts)
		ctx.fillStyle = hitWhite ? "#f5e2d0" : isSoldier ? "#691912" : bodyShadow;
		ctx.strokeStyle = bodyDark;
		ctx.lineWidth = 1.05;
		if (isSoldier) {
			ctx.beginPath();
			ctx.moveTo(s * 1.18, 0);
			ctx.bezierCurveTo(s * 1.18, -s * 0.48, s * 0.62, -s * 0.64, s * 0.38, -s * 0.36);
			ctx.quadraticCurveTo(s * 0.48, 0, s * 0.38, s * 0.36);
			ctx.bezierCurveTo(s * 0.62, s * 0.64, s * 1.18, s * 0.48, s * 1.18, 0);
			ctx.closePath();
			ctx.fill();
			if (!hitWhite) {
				ctx.fillStyle = "#8a261b";
				ctx.beginPath();
				ctx.ellipse(s * 0.78, -s * 0.06, s * 0.34, s * 0.38, 0, 0, TAU);
				ctx.fill();
				// Armored soldier skull central ridge + twin specular lobes
				ctx.strokeStyle = "rgba(32, 8, 5, 0.48)";
				ctx.lineWidth = 0.75;
				ctx.beginPath();
				ctx.moveTo(s * 0.46, 0);
				ctx.lineTo(s * 0.96, 0);
				ctx.stroke();
				ctx.fillStyle = bodyHighlight;
				ctx.globalAlpha = 0.48;
				ctx.beginPath();
				ctx.ellipse(s * 0.74, -s * 0.24, s * 0.18, s * 0.1, -0.2, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = 1;
			}
			ctx.strokeStyle = bodyDark;
			ctx.lineWidth = 1.05;
			ctx.beginPath();
			ctx.moveTo(s * 1.18, 0);
			ctx.bezierCurveTo(s * 1.18, -s * 0.48, s * 0.62, -s * 0.64, s * 0.38, -s * 0.36);
			ctx.quadraticCurveTo(s * 0.48, 0, s * 0.38, s * 0.36);
			ctx.bezierCurveTo(s * 0.62, s * 0.64, s * 1.18, s * 0.48, s * 1.18, 0);
			ctx.closePath();
			ctx.stroke();
		} else {
			ctx.beginPath();
			ctx.ellipse(s * 0.72, 0, s * 0.4, s * 0.35, 0, 0, TAU);
			ctx.fill();
			if (!hitWhite) {
				ctx.fillStyle = bodyMain;
				ctx.beginPath();
				ctx.ellipse(s * 0.74, -s * 0.04, s * 0.32, s * 0.26, 0, 0, TAU);
				ctx.fill();
				ctx.fillStyle = bodyHighlight;
				ctx.globalAlpha = 0.52;
				ctx.beginPath();
				ctx.ellipse(s * 0.72, -s * 0.14, s * 0.16, s * 0.08, -0.15, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = 1;
			}
			ctx.beginPath();
			ctx.ellipse(s * 0.72, 0, s * 0.4, s * 0.35, 0, 0, TAU);
			ctx.stroke();
		}

		// Glossy dark compound eyes with crisp sunlit pinpoint reflection
		const eyeY = s * (isSoldier ? 0.33 : 0.22);
		const eyeX = s * (isSoldier ? 0.88 : 0.84);
		const eyeR = s * (isSoldier ? 0.125 : 0.115);
		ctx.fillStyle = "#100805";
		ctx.beginPath();
		ctx.ellipse(eyeX, -eyeY, eyeR * 1.15, eyeR * 0.9, 0.25, 0, TAU);
		ctx.ellipse(eyeX, eyeY, eyeR * 1.15, eyeR * 0.9, -0.25, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "rgba(255, 248, 232, 0.75)";
		ctx.beginPath();
		ctx.arc(eyeX + eyeR * 0.25, -eyeY - eyeR * 0.25, eyeR * 0.34, 0, TAU);
		ctx.arc(eyeX + eyeR * 0.25, eyeY - eyeR * 0.25, eyeR * 0.34, 0, TAU);
		ctx.fill();

		// 6. Carried Organic Food Morsel gripped right in the mandibles!
		if (ant.carrying > 0) {
			const mr = s * (0.44 + Math.min(0.22, ant.carrying * 0.1));
			// Soft shadow beneath morsel
			ctx.fillStyle = "rgba(10, 6, 3, 0.45)";
			ctx.beginPath();
			ctx.ellipse(s * 1.44, 0.9, mr * 1.05, mr * 0.88, 0.2, 0, TAU);
			ctx.fill();

			// Irregular natural food chunk (not a sterile circle)
			ctx.fillStyle = ant.carryColor;
			ctx.strokeStyle = "rgba(24, 13, 5, 0.82)";
			ctx.lineWidth = 0.95;
			ctx.beginPath();
			ctx.ellipse(s * 1.38, 0, mr * 1.08, mr * 0.84, 0.28, 0, TAU);
			ctx.fill();
			ctx.stroke();

			ctx.fillStyle = "rgba(255, 250, 226, 0.72)";
			ctx.beginPath();
			ctx.ellipse(s * 1.31, -mr * 0.28, mr * 0.36, mr * 0.22, -0.2, 0, TAU);
			ctx.fill();
		}

		ctx.restore();
	}

	// ---- Anatomical 8-Leg Wolf Spider ----
	private drawSpider(ctx: CanvasRenderingContext2D, spider: SpiderEntity): void {
		const s = spider.size;
		const hitGlow = clamp(spider.hitFlash, 0, 1);
		const isLunging = spider.state === "lunge";

		ctx.save();
		ctx.translate(spider.x, spider.y);
		ctx.rotate(spider.angle);

		// 1. Grounded soft radial shadow beneath body & legs
		const shGrad = ctx.createRadialGradient(0, 3.2, s * 0.25, 0, 3.2, s * 1.68);
		shGrad.addColorStop(0, "rgba(6, 4, 3, 0.52)");
		shGrad.addColorStop(0.68, "rgba(6, 4, 3, 0.24)");
		shGrad.addColorStop(1, "rgba(6, 4, 3, 0)");
		ctx.fillStyle = shGrad;
		ctx.beginPath();
		ctx.ellipse(0, 3.2, s * 1.68, s * 1.18, 0, 0, TAU);
		ctx.fill();

		// 2. Authentic 8-Leg Alternating Tetrapod Gait (tapered 3-segment banded Wolf Spider legs!)
		const swing = Math.sin(spider.stridePhase);
		const legSpecs = [
			{ ax: s * 0.34, dx1: 0.62, dy1: 0.72, dx2: 1.24, dy2: 1.06, dx3: 1.72, dy3: 1.28, group: 1 },
			{ ax: s * 0.14, dx1: 0.26, dy1: 0.86, dx2: 0.5, dy2: 1.38, dx3: 0.64, dy3: 1.78, group: -1 },
			{
				ax: -s * 0.08,
				dx1: -0.22,
				dy1: 0.86,
				dx2: -0.46,
				dy2: 1.38,
				dx3: -0.62,
				dy3: 1.78,
				group: 1,
			},
			{
				ax: -s * 0.28,
				dx1: -0.64,
				dy1: 0.74,
				dx2: -1.18,
				dy2: 1.14,
				dx3: -1.62,
				dy3: 1.38,
				group: -1,
			},
		];

		ctx.lineCap = "round";
		ctx.lineJoin = "round";

		for (let i = 0; i < legSpecs.length; i += 1) {
			const spec = legSpecs[i];
			for (const side of [-1, 1]) {
				const phase = swing * spec.group * side * (isLunging ? 0.36 : 0.26);
				const bx = spec.ax;
				const by = side * s * 0.24;
				const kx = spec.ax + s * (spec.dx1 + phase * 0.55);
				const ky = side * s * spec.dy1;
				const tx = spec.ax + s * (spec.dx2 + phase * 0.92);
				const ty = side * s * spec.dy2;
				const fx = spec.ax + s * (spec.dx3 + phase * 1.18);
				const fy = side * s * spec.dy3;

				// Segment A: Muscular Femur (thickest)
				ctx.strokeStyle = "#120d0b";
				ctx.lineWidth = 3.5;
				ctx.beginPath();
				ctx.moveTo(bx, by);
				ctx.lineTo(kx, ky);
				ctx.stroke();

				ctx.strokeStyle = "#5c4c3f";
				ctx.lineWidth = 1.9;
				ctx.stroke();

				// Pale brushed Wolf Spider chitin band near patella joint
				ctx.strokeStyle = "#a38b70";
				ctx.lineWidth = 1.45;
				ctx.beginPath();
				ctx.moveTo(bx + (kx - bx) * 0.62, by + (ky - by) * 0.62);
				ctx.lineTo(kx, ky);
				ctx.stroke();

				// Segment B: Tapered Tibia
				ctx.strokeStyle = "#120d0b";
				ctx.lineWidth = 2.45;
				ctx.beginPath();
				ctx.moveTo(kx, ky);
				ctx.lineTo(tx, ty);
				ctx.stroke();

				ctx.strokeStyle = "#6e5c4c";
				ctx.lineWidth = 1.25;
				ctx.stroke();

				// Mid-tibia light chitin stripe
				ctx.strokeStyle = "#ab9378";
				ctx.lineWidth = 0.95;
				ctx.beginPath();
				ctx.moveTo(kx + (tx - kx) * 0.45, ky + (ty - ky) * 0.45);
				ctx.lineTo(kx + (tx - kx) * 0.78, ky + (ty - ky) * 0.78);
				ctx.stroke();

				// Segment C: Fine Pointed Tarsus Claw Tip
				ctx.strokeStyle = "#120d0b";
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.moveTo(tx, ty);
				ctx.lineTo(fx, fy);
				ctx.stroke();

				ctx.strokeStyle = "#7a6656";
				ctx.lineWidth = 0.72;
				ctx.stroke();
			}
		}

		// 3. Articulated Front Pedipalps & Glossy Chelicerae Fangs
		const fangFlare = isLunging ? 0.08 : 0;
		for (const side of [-1, 1]) {
			// Outlined curved pedipalp feelers
			ctx.strokeStyle = "#140e0b";
			ctx.lineWidth = 2.6;
			ctx.beginPath();
			ctx.moveTo(s * 0.54, side * s * 0.2);
			ctx.quadraticCurveTo(s * 0.94, side * s * (0.44 + fangFlare), s * 1.06, side * s * 0.16);
			ctx.stroke();

			ctx.strokeStyle = "#7d6856";
			ctx.lineWidth = 1.25;
			ctx.stroke();

			// Glossy dark chelicerae fangs tucked between pedipalps
			ctx.fillStyle = "#1a110d";
			ctx.strokeStyle = "#0b0705";
			ctx.lineWidth = 0.65;
			ctx.beginPath();
			ctx.ellipse(
				s * 0.72,
				side * s * (0.11 + fangFlare * 0.5),
				s * 0.18,
				s * 0.09,
				side * -0.25,
				0,
				TAU,
			);
			ctx.fill();
			ctx.stroke();
		}

		// 4. Posterior Spinnerets peeking behind abdomen tip
		ctx.fillStyle = "#4d3e34";
		ctx.strokeStyle = "#140e0b";
		ctx.lineWidth = 0.85;
		for (const side of [-1, 1]) {
			ctx.beginPath();
			ctx.ellipse(-s * 1.46, side * s * 0.11, s * 0.16, s * 0.07, side * 0.3, 0, TAU);
			ctx.fill();
			ctx.stroke();
		}

		// 5. Mottled 3D-Shaded Wolf Spider Abdomen (with parchment dorsal chevrons + cardiac mark)
		const abdGrad = ctx.createRadialGradient(
			-s * 0.56,
			-s * 0.18,
			s * 0.08,
			-s * 0.68,
			0,
			s * 0.86,
		);
		abdGrad.addColorStop(0, "#4f4036");
		abdGrad.addColorStop(0.55, "#302620");
		abdGrad.addColorStop(1, "#1a1411");

		ctx.fillStyle = abdGrad;
		ctx.strokeStyle = "#120d0b";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.ellipse(-s * 0.68, 0, s * 0.82, s * 0.62, 0, 0, TAU);
		ctx.fill();

		// Warm sandy cardiac dorsal spear-mark + crisp Wolf Spider chevron V-bands
		ctx.fillStyle = "rgba(156, 132, 104, 0.55)";
		ctx.beginPath();
		ctx.ellipse(-s * 0.38, 0, s * 0.34, s * 0.13, 0, 0, TAU);
		ctx.fill();

		ctx.strokeStyle = "#a38b6f";
		ctx.lineWidth = 1.35;
		for (let c = 0; c < 3; c += 1) {
			const cx = -s * (0.48 + c * 0.25);
			const span = s * (0.34 - c * 0.065);
			ctx.beginPath();
			ctx.moveTo(cx - span * 0.45, -span);
			ctx.lineTo(cx + span * 0.32, 0);
			ctx.lineTo(cx - span * 0.45, span);
			ctx.stroke();
		}

		// Subtle mottled lateral flank dots for organic velvety spider fur texture
		ctx.fillStyle = "rgba(176, 152, 122, 0.32)";
		for (const side of [-1, 1]) {
			ctx.beginPath();
			ctx.arc(-s * 0.58, side * s * 0.4, s * 0.055, 0, TAU);
			ctx.arc(-s * 0.88, side * s * 0.35, s * 0.045, 0, TAU);
			ctx.fill();
		}

		if (hitGlow > 0.08) {
			ctx.fillStyle = `rgba(255, 196, 152, ${(hitGlow * 0.42).toFixed(3)})`;
			ctx.beginPath();
			ctx.ellipse(-s * 0.68, 0, s * 0.82, s * 0.62, 0, 0, TAU);
			ctx.fill();
		}
		ctx.strokeStyle = "#120d0b";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.ellipse(-s * 0.68, 0, s * 0.82, s * 0.62, 0, 0, TAU);
		ctx.stroke();

		// 6. Sculpted Cephalothorax (armored Wolf Spider carapace with iconic median & lateral bands)
		const cephGrad = ctx.createRadialGradient(s * 0.28, -s * 0.14, s * 0.06, s * 0.22, 0, s * 0.58);
		cephGrad.addColorStop(0, "#5c4c40");
		cephGrad.addColorStop(0.58, "#382d26");
		cephGrad.addColorStop(1, "#1e1713");

		ctx.fillStyle = cephGrad;
		ctx.strokeStyle = "#120d0b";
		ctx.lineWidth = 1.45;
		ctx.beginPath();
		ctx.ellipse(s * 0.22, 0, s * 0.54, s * 0.45, 0, 0, TAU);
		ctx.fill();

		// Iconic Wolf Spider pale sandy median dorsal stripe + delicate flank stripes
		ctx.fillStyle = "#9c856b";
		ctx.beginPath();
		ctx.ellipse(s * 0.16, 0, s * 0.38, s * 0.11, 0, 0, TAU);
		ctx.fill();

		ctx.strokeStyle = "rgba(156, 134, 108, 0.45)";
		ctx.lineWidth = 1.05;
		for (const side of [-1, 1]) {
			ctx.beginPath();
			ctx.moveTo(-s * 0.14, side * s * 0.26);
			ctx.quadraticCurveTo(s * 0.2, side * s * 0.36, s * 0.5, side * s * 0.22);
			ctx.stroke();
		}

		if (hitGlow > 0.08) {
			ctx.fillStyle = `rgba(255, 196, 152, ${(hitGlow * 0.42).toFixed(3)})`;
			ctx.beginPath();
			ctx.ellipse(s * 0.22, 0, s * 0.54, s * 0.45, 0, 0, TAU);
			ctx.fill();
		}
		ctx.strokeStyle = "#120d0b";
		ctx.lineWidth = 1.45;
		ctx.beginPath();
		ctx.ellipse(s * 0.22, 0, s * 0.54, s * 0.45, 0, 0, TAU);
		ctx.stroke();

		// 7. Wolf Spider Ocular Cluster (6 amber eyes catching warm light with crisp glints!)
		// Dark eye-ridge socket shadow
		ctx.fillStyle = "rgba(10, 7, 5, 0.72)";
		ctx.beginPath();
		ctx.ellipse(s * 0.56, 0, s * 0.16, s * 0.32, 0, 0, TAU);
		ctx.fill();

		// Two large primary front-median eyes + two posterior-lateral eyes + two tiny anterior glints
		const eyeColor = isLunging ? "#ffbe52" : "#eba844";
		ctx.fillStyle = eyeColor;
		ctx.beginPath();
		ctx.arc(s * 0.59, -s * 0.13, 1.95, 0, TAU);
		ctx.arc(s * 0.59, s * 0.13, 1.95, 0, TAU);
		ctx.arc(s * 0.47, -s * 0.26, 1.25, 0, TAU);
		ctx.arc(s * 0.47, s * 0.26, 1.25, 0, TAU);
		ctx.arc(s * 0.68, -s * 0.06, 0.85, 0, TAU);
		ctx.arc(s * 0.68, s * 0.06, 0.85, 0, TAU);
		ctx.fill();

		// Crisp white corneal reflections on primary eyes
		ctx.fillStyle = "rgba(255, 252, 236, 0.88)";
		ctx.beginPath();
		ctx.arc(s * 0.62, -s * 0.15, 0.68, 0, TAU);
		ctx.arc(s * 0.62, s * 0.11, 0.68, 0, TAU);
		ctx.arc(s * 0.49, -s * 0.27, 0.42, 0, TAU);
		ctx.arc(s * 0.49, s * 0.25, 0.42, 0, TAU);
		ctx.fill();

		// 8. Captured curled ant prey gripped cleanly in the spider's chelicerae
		if (spider.carryingPrey) {
			const preyCol = spider.preyCaste === "soldier" ? "#7a261b" : "#994922";
			ctx.save();
			ctx.translate(s * 0.96, 0);
			ctx.rotate(Math.PI * 0.5);
			// Curled prey legs
			ctx.strokeStyle = "#1c0b05";
			ctx.lineWidth = 1.05;
			for (const side of [-1, 1]) {
				for (const lx of [-1.2, 0.5, 2.0]) {
					ctx.beginPath();
					ctx.moveTo(lx, side * 1.1);
					ctx.lineTo(lx + 0.5, side * 3.4);
					ctx.lineTo(lx - 0.6, side * 2.5);
					ctx.stroke();
				}
			}
			// Prey gaster, thorax, head
			ctx.fillStyle = preyCol;
			ctx.strokeStyle = "#1f0d06";
			ctx.lineWidth = 0.9;
			ctx.beginPath();
			ctx.ellipse(-3.1, 0, 3.1, 2.2, 0.15, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.beginPath();
			ctx.ellipse(0.6, 0, 2.1, 1.55, 0, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.beginPath();
			ctx.ellipse(3.4, 0.2, 1.95, 1.65, -0.15, 0, TAU);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}

		// 9. Dynamic Multi-Streak Earthen Dust-Kick Sweep Arc (replaces plain grey parenthesis!)
		if (spider.sweepFlash > 0.05) {
			const t = 1 - spider.sweepFlash;
			const a = spider.sweepFlash;
			const baseR = s * (1.72 + t * 0.92);

			// Tapered sickle-crescent earthen shockwave (offset inner arc tapers naturally to razor-sharp tips!)
			ctx.fillStyle = `rgba(226, 198, 156, ${(a * 0.3).toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(0, 0, baseR + 2.8, -1.25, 1.25);
			ctx.quadraticCurveTo(
				(baseR - 3.6 * a) * Math.cos(0),
				0,
				(baseR + 2.8) * Math.cos(-1.25),
				(baseR + 2.8) * Math.sin(-1.25),
			);
			ctx.closePath();
			ctx.fill();

			// 3 crisp offset leg-sweep motion streaks with tapered round caps
			const streaks = [
				{ dr: 1.4, span: 1.16, lw: 2.0 * a, alpha: a * 0.62, col: "242, 218, 178" },
				{ dr: -2.2, span: 0.9, lw: 1.35 * a, alpha: a * 0.45, col: "212, 176, 130" },
				{ dr: 4.2, span: 0.68, lw: 1.0 * a, alpha: a * 0.34, col: "252, 236, 206" },
			];
			for (const st of streaks) {
				ctx.strokeStyle = `rgba(${st.col}, ${st.alpha.toFixed(3)})`;
				ctx.lineWidth = Math.max(0.6, st.lw);
				ctx.beginPath();
				ctx.arc(0, 0, baseR + st.dr, -st.span, st.span);
				ctx.stroke();
			}

			// Kicked soil dust flecks flying outward from the sweep
			ctx.fillStyle = `rgba(224, 190, 144, ${(a * 0.65).toFixed(3)})`;
			for (let k = -3; k <= 3; k += 1) {
				const ka = k * 0.34 + (k % 2) * 0.08;
				const kr = baseR + 2 + Math.abs(k) * 1.4 + t * 5;
				ctx.beginPath();
				ctx.arc(Math.cos(ka) * kr, Math.sin(ka) * kr, 1.25 * a + 0.45, 0, TAU);
				ctx.fill();
			}
		}

		ctx.restore();

		// 8. Clean mini HP bar above spider ONLY when wounded in combat with Soldiers!
		if (spider.hp < spider.maxHp - 1) {
			const bw = 32;
			const bh = 3.5;
			const bx = spider.x - bw * 0.5;
			const by = spider.y - s - 12;
			const ratio = clamp(spider.hp / spider.maxHp, 0, 1);
			ctx.fillStyle = "rgba(12, 8, 6, 0.85)";
			ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
			ctx.fillStyle = ratio > 0.45 ? "#e07a52" : "#d94646";
			ctx.fillRect(bx, by, bw * ratio, bh);
		}
	}

	render(
		ctx: CanvasRenderingContext2D,
		engine: AntColonyEngine,
		cssW: number,
		cssH: number,
		dpr: number,
		showPheromones: boolean,
	): void {
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

		const { soil, rocks } = this.ensureTerrain(engine);
		const scaleX = cssW / engine.worldW;
		const scaleY = cssH / engine.worldH;

		ctx.save();
		ctx.scale(scaleX, scaleY);

		// 1. Rich cached organic forest-floor terrarium + nests
		ctx.drawImage(soil, 0, 0);

		// 2. Silky smooth pheromone scent ribbons (underneath boulders so scent wraps around rocks!)
		if (showPheromones) {
			this.renderPheromones(ctx, engine);
		}

		// 3. Cached mossy boulders rendered cleanly over scent layer
		ctx.drawImage(rocks, 0, 0);

		// 3. Soft pulsing pearlescent brood eggs & larvae nestled inside the Anthill rim
		for (const egg of engine.brood) {
			this.drawBroodEgg(ctx, engine, egg);
		}

		// 4. Subtle fallen ant remains resting on the soil
		for (const fa of engine.fallenAnts) {
			this.drawFallenAnt(ctx, fa);
		}

		// 5. Handcrafted organic food patches (apple wedges, berries, seeds, spider husks)
		for (const patch of engine.foods) {
			this.drawFoodPatch(ctx, patch);
		}

		// 5. All Ants (Workers, Scouts, Major Soldiers)
		for (const ant of engine.ants) {
			if (ant.alive) this.drawAnt(ctx, ant);
		}

		// 6. Stalking Wolf Spiders
		for (const spider of engine.spiders) {
			if (spider.alive) this.drawSpider(ctx, spider);
		}

		// 7. Crisp organic particles (crumbs, soil dust, combat sparks)
		for (const pt of engine.particles) {
			const a = clamp(pt.life / pt.maxLife, 0, 1);
			ctx.globalAlpha = a * 0.9;
			ctx.fillStyle = pt.color;
			ctx.beginPath();
			ctx.arc(pt.x, pt.y, pt.radius * (0.4 + 0.6 * a), 0, TAU);
			ctx.fill();
		}
		ctx.globalAlpha = 1;

		ctx.restore();

		// 8. Subtle warm terrarium glass edge vignette (cached per canvas size)
		if (this.vigCtx !== ctx || this.vigW !== cssW || this.vigH !== cssH || !this.vigGrad) {
			const vig = ctx.createRadialGradient(
				cssW * 0.5,
				cssH * 0.5,
				Math.min(cssW, cssH) * 0.36,
				cssW * 0.5,
				cssH * 0.5,
				Math.max(cssW, cssH) * 0.74,
			);
			vig.addColorStop(0, "rgba(10, 7, 5, 0)");
			vig.addColorStop(1, "rgba(10, 7, 5, 0.42)");
			this.vigGrad = vig;
			this.vigCtx = ctx;
			this.vigW = cssW;
			this.vigH = cssH;
		}
		ctx.fillStyle = this.vigGrad;
		ctx.fillRect(0, 0, cssW, cssH);
	}
}
