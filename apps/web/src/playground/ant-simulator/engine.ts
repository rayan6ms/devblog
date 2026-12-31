import {
	type AntCaste,
	type AntEntity,
	BIOMES,
	type BiomeTheme,
	type BroodEgg,
	type FallenAnt,
	type FoodCrumb,
	type FoodKind,
	type FoodPatch,
	type Particle,
	type PheromoneGrid,
	type RockObstacle,
	type SimHudSnapshot,
	type SpiderEntity,
	TAU,
	angleDiff,
	clamp,
} from "./types";

const PHEROMONE_CELL = 12;
const MAX_ANTS = 52;
const MAX_NATURAL_SPIDERS = 2;
const MAX_SANDBOX_SPIDERS = 6;
const MAX_PARTICLES = 120;
const MAX_FALLEN_ANTS = 24;

function makeRockVertices(
	radius: number,
	seed: number,
): Array<{ x: number; y: number }> {
	const count = 9;
	const pts: Array<{ x: number; y: number }> = [];
	for (let i = 0; i < count; i += 1) {
		const a = (i / count) * TAU;
		const wobble =
			0.82 +
			0.16 * Math.sin(a * 3 + seed * 11.3) +
			0.08 * Math.cos(a * 5 + seed * 7.1);
		pts.push({
			x: Math.cos(a) * radius * wobble,
			y: Math.sin(a) * radius * wobble,
		});
	}
	return pts;
}

function createPheromoneGrid(worldW: number, worldH: number): PheromoneGrid {
	const cols = Math.max(16, Math.ceil(worldW / PHEROMONE_CELL));
	const rows = Math.max(16, Math.ceil(worldH / PHEROMONE_CELL));
	const n = cols * rows;
	return {
		cols,
		rows,
		cellSize: PHEROMONE_CELL,
		food: new Float32Array(n),
		home: new Float32Array(n),
		alarm: new Float32Array(n),
		scratch: new Float32Array(n),
	};
}

export class AntColonyEngine {
	worldW = 1360;
	worldH = 840;
	biomeIdx = 0;
	biome: BiomeTheme = BIOMES[0];

	antNest = { x: 160, y: 650, radius: 46 };
	spiderDen = { x: 1200, y: 185, radius: 40 };

	ants: AntEntity[] = [];
	spiders: SpiderEntity[] = [];
	foods: FoodPatch[] = [];
	rocks: RockObstacle[] = [];
	brood: BroodEgg[] = [];
	fallenAnts: FallenAnt[] = [];
	particles: Particle[] = [];
	pheromones: PheromoneGrid;

	clock = 0;
	foodDelivered = 0;
	colonyFood = 16;
	spidersSlain = 0;
	antsLost = 0;
	terrainVersion = 1;
	fpsSmoothed = 60;

	eventText: string | null = null;
	eventTimer = 0;

	private nextId = 1;
	private diffuseAcc = 0;
	private spiderRespawnTimer = 0;
	private foodRegenTimer = 0;

	constructor(worldW = 1360, worldH = 840, biomeIdx = 0) {
		this.worldW = worldW;
		this.worldH = worldH;
		this.biomeIdx = biomeIdx % BIOMES.length;
		this.biome = BIOMES[this.biomeIdx];
		this.pheromones = createPheromoneGrid(worldW, worldH);
		this.reset(worldW, worldH, this.biomeIdx);
	}

	setEvent(text: string, duration = 2.8): void {
		this.eventText = text;
		this.eventTimer = duration;
	}

	reset(
		worldW = this.worldW,
		worldH = this.worldH,
		biomeIdx = this.biomeIdx,
	): void {
		this.worldW = clamp(Math.round(worldW), 680, 1520);
		this.worldH = clamp(Math.round(worldH), 560, 1260);
		this.biomeIdx = ((biomeIdx % BIOMES.length) + BIOMES.length) % BIOMES.length;
		this.biome = BIOMES[this.biomeIdx];

		this.ants = [];
		this.spiders = [];
		this.foods = [];
		this.rocks = [];
		this.brood = [];
		this.fallenAnts = [];
		this.particles = [];
		this.pheromones = createPheromoneGrid(this.worldW, this.worldH);

		this.clock = 0;
		this.foodDelivered = 0;
		this.colonyFood = 14;
		this.spidersSlain = 0;
		this.antsLost = 0;
		this.spiderRespawnTimer = 18;
		this.foodRegenTimer = 8;
		this.terrainVersion += 1;

		const portrait = this.worldH > this.worldW * 1.05;
		if (portrait) {
			// Wide diagonal separation on portrait mobile: Anthill bottom-left, Spider Den top-right!
			this.antNest = {
				x: this.worldW * 0.22,
				y: this.worldH * 0.87,
				radius: 42,
			};
			this.spiderDen = {
				x: this.worldW * 0.78,
				y: this.worldH * 0.13,
				radius: 38,
			};
		} else {
			// Wide diagonal separation on desktop/landscape: Anthill bottom-left, Spider Den top-right!
			this.antNest = {
				x: this.worldW * 0.115,
				y: this.worldH * 0.79,
				radius: 46,
			};
			this.spiderDen = {
				x: this.worldW * 0.885,
				y: this.worldH * 0.2,
				radius: 40,
			};
		}

		// Place natural mossy boulders creating scenic corridors without crowding either colony
		const rockCount = portrait ? 6 : 8;
		for (let i = 0; i < rockCount; i += 1) {
			const radius = 26 + Math.random() * 24;
			for (let tries = 0; tries < 28; tries += 1) {
				const rx = 95 + Math.random() * (this.worldW - 190);
				const ry = 95 + Math.random() * (this.worldH - 190);
				if (Math.hypot(rx - this.antNest.x, ry - this.antNest.y) < 175 + radius)
					continue;
				if (
					Math.hypot(rx - this.spiderDen.x, ry - this.spiderDen.y) <
					175 + radius
				)
					continue;
				if (
					this.rocks.some(
						(r) => Math.hypot(r.x - rx, r.y - ry) < r.radius + radius + 72,
					)
				) {
					continue;
				}
				this.rocks.push({
					id: this.nextId++,
					x: rx,
					y: ry,
					radius,
					seed: Math.random() * 100,
					vertices: makeRockVertices(radius, Math.random() * 100),
					mossAngle: Math.random() * TAU,
				});
				break;
			}
		}

		// Seed 5 varied natural food patches: 1 near anthill, 2 mid-valley, 2 richer patches closer to spider territory
		const kinds: readonly FoodKind[] = [
			"apple",
			"berry",
			"seeds",
			"apple",
			"berry",
		];
		for (let i = 0; i < kinds.length; i += 1) {
			this.spawnNaturalFoodPatch(kinds[i], i === 0 ? "near" : i < 3 ? "mid" : "far");
		}

		// Calm, legible initial colony: 17 Workers, 4 Scouts, 4 Major Soldiers = 25 ants
		for (let i = 0; i < 17; i += 1) this.spawnAnt("worker", true);
		for (let i = 0; i < 4; i += 1) this.spawnAnt("scout", true);
		for (let i = 0; i < 4; i += 1) this.spawnAnt("soldier", true);

		// Seed 2 territorial Wolf Spiders near their far den
		this.spawnSpider();
		this.spawnSpider();

		// Pre-warm soft home scent halo around the anthill
		this.depositPheromone(
			this.pheromones.home,
			this.antNest.x,
			this.antNest.y,
			1.0,
			5,
		);
		this.setEvent(`${this.biome.name} · Colony foraging`, 3.0);
	}

	cycleBiome(): void {
		this.reset(this.worldW, this.worldH, this.biomeIdx + 1);
	}

	// ---- Interactive Sandbox Actions ----
	dropFoodAt(x: number, y: number, kind: FoodKind = "berry"): boolean {
		const cx = clamp(x, 48, this.worldW - 48);
		const cy = clamp(y, 48, this.worldH - 48);
		if (
			this.rocks.some((r) => Math.hypot(r.x - cx, r.y - cy) < r.radius + 22)
		) {
			return false;
		}
		const nearby = this.foods.find((f) => Math.hypot(f.x - cx, f.y - cy) < 52);
		if (nearby && nearby.kind !== "carcass" && nearby.crumbs.length < 18) {
			for (let i = 0; i < 3; i += 1) {
				const a = Math.random() * TAU;
				const d = 4 + Math.random() * 14;
				nearby.crumbs.push({
					dx: Math.cos(a) * d,
					dy: Math.sin(a) * d,
					radius: 5 + Math.random() * 2.4,
					amount: 2.8,
					maxAmount: 2.8,
					shade: Math.random(),
				});
				nearby.totalAmount += 2.8;
				nearby.maxAmount += 2.8;
			}
			this.emitParticles(cx, cy, nearby.color, 5, 34);
			return true;
		}
		if (this.foods.length >= 12) return false;
		const patch = this.createFoodPatch(kind, cx, cy, 9);
		this.foods.push(patch);
		this.emitParticles(cx, cy, patch.color, 7, 38);
		this.setEvent("Fresh food placed · Scouts alerted", 2.2);
		return true;
	}

	placeRockAt(x: number, y: number): boolean {
		const cx = clamp(x, 48, this.worldW - 48);
		const cy = clamp(y, 48, this.worldH - 48);
		const radius = 24 + Math.random() * 10;
		if (
			Math.hypot(cx - this.antNest.x, cy - this.antNest.y) <
			this.antNest.radius + radius + 40
		) {
			return false;
		}
		if (
			Math.hypot(cx - this.spiderDen.x, cy - this.spiderDen.y) <
			this.spiderDen.radius + radius + 40
		) {
			return false;
		}
		if (
			this.rocks.some(
				(r) => Math.hypot(r.x - cx, r.y - cy) < r.radius + radius - 6,
			)
		) {
			return false;
		}
		if (this.rocks.length >= 24) {
			const idx = this.rocks.findIndex((r) => r.userPlaced);
			if (idx >= 0) this.rocks.splice(idx, 1);
			else return false;
		}
		const seed = Math.random() * 100;
		this.rocks.push({
			id: this.nextId++,
			x: cx,
			y: cy,
			radius,
			seed,
			vertices: makeRockVertices(radius, seed),
			mossAngle: Math.random() * TAU,
			userPlaced: true,
		});
		this.terrainVersion += 1;
		this.emitParticles(cx, cy, this.biome.rockHighlight, 7, 34);
		return true;
	}

	spawnSpiderAt(x?: number, y?: number): boolean {
		if (this.spiders.length >= MAX_SANDBOX_SPIDERS) return false;
		const sx =
			x !== undefined ? clamp(x, 56, this.worldW - 56) : this.spiderDen.x;
		const sy =
			y !== undefined ? clamp(y, 56, this.worldH - 56) : this.spiderDen.y;
		if (Math.hypot(sx - this.antNest.x, sy - this.antNest.y) < 150) return false;
		this.spawnSpider(sx, sy);
		this.emitParticles(sx, sy, "#8a745f", 7, 36);
		this.setEvent("Wolf Spider entered the terrarium", 2.4);
		return true;
	}

	// ---- Entity Creation ----
	private createFoodPatch(
		kind: FoodKind,
		x: number,
		y: number,
		crumbCount: number,
	): FoodPatch {
		const paletteMap: Record<
			FoodKind,
			{ color: string; highlight: string; stroke: string; crumbAmt: number }
		> = {
			berry: {
				color: "#9e2a3b",
				highlight: "#e88a96",
				stroke: "#4a101a",
				crumbAmt: 3.0,
			},
			apple: {
				color: "#ebd29c",
				highlight: "#fff4d9",
				stroke: "#a33c2e",
				crumbAmt: 3.4,
			},
			seeds: {
				color: "#c9b57c",
				highlight: "#ede0b8",
				stroke: "#5c4a2a",
				crumbAmt: 2.6,
			},
			carcass: {
				color: "#6e5c4e",
				highlight: "#a68e7b",
				stroke: "#2b221c",
				crumbAmt: 4.0,
			},
		};
		const style = paletteMap[kind];
		const crumbs: FoodCrumb[] = [];
		let total = 0;

		for (let i = 0; i < crumbCount; i += 1) {
			let dx = 0;
			let dy = 0;
			let r = 5.0;
			if (kind === "berry") {
				// Tight organic woodland berry cluster
				const ring = i < 3 ? 6 : 13;
				const a = (i / Math.max(1, crumbCount)) * TAU + (Math.random() - 0.5) * 0.4;
				dx = i === 0 ? 0 : Math.cos(a) * (ring + Math.random() * 4);
				dy = i === 0 ? 0 : Math.sin(a) * (ring + Math.random() * 4);
				r = 5.4 + Math.random() * 2.2;
			} else if (kind === "apple") {
				// Flesh wedges arrayed inside the curved apple slice arc
				const t = i / Math.max(1, crumbCount - 1);
				const a = -1.05 + t * 2.1;
				const d = 5 + (i % 2) * 8;
				dx = Math.cos(a) * d;
				dy = Math.sin(a) * d;
				r = 5.2 + Math.random() * 1.6;
			} else {
				const a = (i / crumbCount) * TAU + (Math.random() - 0.5) * 0.45;
				const d = i === 0 ? 0 : 6 + Math.random() * 15;
				dx = Math.cos(a) * d;
				dy = Math.sin(a) * d;
				r = 4.6 + Math.random() * 2.2;
			}
			crumbs.push({
				dx,
				dy,
				radius: r,
				amount: style.crumbAmt,
				maxAmount: style.crumbAmt,
				shade: Math.random(),
			});
			total += style.crumbAmt;
		}

		return {
			id: this.nextId++,
			kind,
			x,
			y,
			angle: Math.random() * TAU,
			radius: kind === "apple" ? 28 : 25,
			color: style.color,
			highlight: style.highlight,
			stroke: style.stroke,
			crumbs,
			totalAmount: total,
			maxAmount: total,
		};
	}

	private spawnNaturalFoodPatch(
		kind: FoodKind,
		zone: "near" | "mid" | "far",
	): void {
		const nestDistTotal = Math.hypot(
			this.spiderDen.x - this.antNest.x,
			this.spiderDen.y - this.antNest.y,
		);
		for (let tries = 0; tries < 36; tries += 1) {
			let x: number;
			let y: number;
			if (zone === "near") {
				const toCenter = Math.atan2(
					this.worldH * 0.5 - this.antNest.y,
					this.worldW * 0.5 - this.antNest.x,
				);
				const a = toCenter + (Math.random() - 0.5) * 0.95;
				const d = 195 + Math.random() * 95;
				x = clamp(this.antNest.x + Math.cos(a) * d, 76, this.worldW - 76);
				y = clamp(this.antNest.y + Math.sin(a) * d, 76, this.worldH - 76);
			} else if (zone === "mid") {
				x = clamp(
					this.worldW * (0.28 + Math.random() * 0.44),
					82,
					this.worldW - 82,
				);
				y = clamp(
					this.worldH * (0.24 + Math.random() * 0.52),
					82,
					this.worldH - 82,
				);
			} else {
				x = clamp(
					this.worldW * (0.45 + Math.random() * 0.42),
					82,
					this.worldW - 82,
				);
				y = clamp(
					this.worldH * (0.16 + Math.random() * 0.54),
					82,
					this.worldH - 82,
				);
			}

			const dNest = Math.hypot(x - this.antNest.x, y - this.antNest.y);
			const dDen = Math.hypot(x - this.spiderDen.x, y - this.spiderDen.y);
			if (dNest < 165) continue;
			if (dDen < 160) continue;
			if (zone === "near" && dNest > nestDistTotal * 0.42) continue;
			if (
				this.rocks.some((r) => Math.hypot(r.x - x, r.y - y) < r.radius + 44)
			)
				continue;
			if (this.foods.some((f) => Math.hypot(f.x - x, f.y - y) < 145)) continue;

			const count = kind === "apple" ? 9 : kind === "berry" ? 8 : 9;
			this.foods.push(this.createFoodPatch(kind, x, y, count));
			return;
		}
	}

	private spawnAnt(caste: AntCaste, scatter = false): void {
		if (this.ants.length >= MAX_ANTS) return;
		const ang = Math.random() * TAU;
		const dist = scatter ? 22 + Math.random() * 68 : 10 + Math.random() * 14;
		// Calm, realistic default walking pace (hypnotic & readable instead of frantic!)
		const speed =
			caste === "scout"
				? 64 + Math.random() * 8
				: caste === "soldier"
					? 47 + Math.random() * 6
					: 53 + Math.random() * 7;
		const size = caste === "soldier" ? 9.0 : caste === "scout" ? 6.6 : 7.2;
		const maxHp = caste === "soldier" ? 48 : caste === "worker" ? 20 : 18;

		this.ants.push({
			id: this.nextId++,
			caste,
			x: clamp(this.antNest.x + Math.cos(ang) * dist, 24, this.worldW - 24),
			y: clamp(this.antNest.y + Math.sin(ang) * dist, 24, this.worldH - 24),
			vx: Math.cos(ang) * speed * 0.4,
			vy: Math.sin(ang) * speed * 0.4,
			angle: ang,
			targetAngle: ang,
			wanderTurn: (Math.random() - 0.5) * 0.5,
			wanderTimer: 0.6 + Math.random() * 1.4,
			speed,
			size,
			hp: maxHp,
			maxHp,
			stridePhase: Math.random() * TAU,
			antennaPhase: Math.random() * TAU,
			jawPhase: 0,
			state: "forage",
			carrying: 0,
			carryColor: "#ebd29c",
			trailBudget: 1,
			biteCooldown: 0,
			hitFlash: 0,
			staggerTimer: 0,
			panicTimer: 0,
			age: 0,
			alive: true,
		});
	}

	private spawnSpider(x = this.spiderDen.x, y = this.spiderDen.y): void {
		const ang =
			Math.atan2(this.worldH * 0.5 - y, this.worldW * 0.5 - x) +
			(Math.random() - 0.5) * 0.9;
		const dist = 20 + Math.random() * 28;
		const sx = clamp(x + Math.cos(ang) * dist, 48, this.worldW - 48);
		const sy = clamp(y + Math.sin(ang) * dist, 48, this.worldH - 48);
		this.spiders.push({
			id: this.nextId++,
			x: sx,
			y: sy,
			vx: 0,
			vy: 0,
			angle: ang,
			size: 14.5 + Math.random() * 2.0,
			hp: 210,
			maxHp: 210,
			speed: 50 + Math.random() * 6,
			stridePhase: Math.random() * TAU,
			state: "patrol",
			stateTimer: 2.5 + Math.random() * 2.5,
			targetAntId: 0,
			patrolX: clamp(
				this.spiderDen.x - (this.spiderDen.x - this.antNest.x) * (0.28 + Math.random() * 0.25),
				90,
				this.worldW - 90,
			),
			patrolY: clamp(
				this.spiderDen.y + (this.antNest.y - this.spiderDen.y) * (0.25 + Math.random() * 0.28),
				90,
				this.worldH - 90,
			),
			carryingPrey: false,
			preyCaste: "worker",
			biteCooldown: 0,
			lungeCooldown: 1.8,
			sweepCooldown: 0,
			sweepFlash: 0,
			hitFlash: 0,
			alive: true,
		});
	}

	private recordFallenAnt(ant: AntEntity): void {
		this.fallenAnts.push({
			x: ant.x,
			y: ant.y,
			angle: ant.angle + (Math.random() - 0.5) * 0.8,
			size: ant.size,
			caste: ant.caste,
			age: 0,
			maxAge: 16,
		});
		if (this.fallenAnts.length > MAX_FALLEN_ANTS) {
			this.fallenAnts.shift();
		}
	}

	private emitParticles(
		x: number,
		y: number,
		color: string,
		count: number,
		speed: number,
	): void {
		for (let i = 0; i < count; i += 1) {
			if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
			const a = Math.random() * TAU;
			const spd = (0.25 + Math.random() * 0.75) * speed;
			this.particles.push({
				x,
				y,
				vx: Math.cos(a) * spd,
				vy: Math.sin(a) * spd,
				radius: 1.5 + Math.random() * 1.8,
				color,
				life: 0.3 + Math.random() * 0.3,
				maxLife: 0.6,
			});
		}
	}

	// ---- Pheromone Field Helpers ----
	private samplePheromone(buf: Float32Array, x: number, y: number): number {
		const g = this.pheromones;
		const cx = clamp(Math.floor(x / g.cellSize), 0, g.cols - 1);
		const cy = clamp(Math.floor(y / g.cellSize), 0, g.rows - 1);
		return buf[cy * g.cols + cx];
	}

	private depositPheromone(
		buf: Float32Array,
		x: number,
		y: number,
		amount: number,
		radiusCells = 1,
	): void {
		const g = this.pheromones;
		const cx = clamp(Math.floor(x / g.cellSize), 0, g.cols - 1);
		const cy = clamp(Math.floor(y / g.cellSize), 0, g.rows - 1);
		if (radiusCells <= 1) {
			const idx = cy * g.cols + cx;
			buf[idx] = Math.min(1.4, buf[idx] + amount);
			return;
		}
		for (let oy = -radiusCells; oy <= radiusCells; oy += 1) {
			const ny = cy + oy;
			if (ny < 0 || ny >= g.rows) continue;
			for (let ox = -radiusCells; ox <= radiusCells; ox += 1) {
				const nx = cx + ox;
				if (nx < 0 || nx >= g.cols) continue;
				const d = Math.hypot(ox, oy);
				if (d > radiusCells) continue;
				const falloff = 1 - d / (radiusCells + 0.5);
				const idx = ny * g.cols + nx;
				buf[idx] = Math.min(1.4, buf[idx] + amount * falloff);
			}
		}
	}

	private diffuseChannel(
		buf: Float32Array,
		decay: number,
		diffuseRate: number,
	): void {
		const g = this.pheromones;
		const { cols, rows, scratch } = g;
		const keep = 1 - diffuseRate;
		const nbr = diffuseRate * 0.25;

		for (let y = 0; y < rows; y += 1) {
			const rowOff = y * cols;
			const upOff = (y > 0 ? y - 1 : 0) * cols;
			const dnOff = (y < rows - 1 ? y + 1 : rows - 1) * cols;
			for (let x = 0; x < cols; x += 1) {
				const idx = rowOff + x;
				const c = buf[idx];
				const l = x > 0 ? buf[idx - 1] : c;
				const r = x < cols - 1 ? buf[idx + 1] : c;
				const u = buf[upOff + x];
				const d = buf[dnOff + x];
				const v = (c * keep + (l + r + u + d) * nbr) * decay;
				scratch[idx] = v > 0.002 ? v : 0;
			}
		}
		buf.set(scratch);
	}

	// ---- Obstacle Avoidance & Sliding ----
	private rockAvoidanceVector(
		x: number,
		y: number,
		entityR: number,
	): { x: number; y: number } {
		let ax = 0;
		let ay = 0;
		for (const rock of this.rocks) {
			const dx = x - rock.x;
			const dy = y - rock.y;
			const safe = rock.radius + entityR + 24;
			const d2 = dx * dx + dy * dy;
			if (d2 >= safe * safe) continue;
			const d = Math.sqrt(d2) || 1;
			const push = (safe - d) / safe;
			ax += (dx / d) * push * 2.2;
			ay += (dy / d) * push * 2.2;
		}
		return { x: ax, y: ay };
	}

	private resolveRockCollisions(
		entity: { x: number; y: number; vx: number; vy: number },
		radius: number,
	): void {
		for (const rock of this.rocks) {
			const dx = entity.x - rock.x;
			const dy = entity.y - rock.y;
			const minD = rock.radius + radius;
			const d2 = dx * dx + dy * dy;
			if (d2 >= minD * minD) continue;
			const d = Math.sqrt(d2) || 1;
			const nx = dx / d;
			const ny = dy / d;
			entity.x = rock.x + nx * (minD + 0.5);
			entity.y = rock.y + ny * (minD + 0.5);
			const vn = entity.vx * nx + entity.vy * ny;
			if (vn < 0) {
				entity.vx -= nx * vn * 1.12;
				entity.vy -= ny * vn * 1.12;
			}
		}
	}

	// ---- 3-Antenna Biological Pheromone Sensor Steering ----
	private sensePheromoneTurn(
		buf: Float32Array,
		x: number,
		y: number,
		angle: number,
		sensorDist = 30,
		sensorSpread = 0.55,
	): { turn: number; strength: number } {
		const lx = x + Math.cos(angle - sensorSpread) * sensorDist;
		const ly = y + Math.sin(angle - sensorSpread) * sensorDist;
		const cx = x + Math.cos(angle) * sensorDist;
		const cy = y + Math.sin(angle) * sensorDist;
		const rx = x + Math.cos(angle + sensorSpread) * sensorDist;
		const ry = y + Math.sin(angle + sensorSpread) * sensorDist;

		const vL = this.samplePheromone(buf, lx, ly);
		const vC = this.samplePheromone(buf, cx, cy);
		const vR = this.samplePheromone(buf, rx, ry);
		const maxV = Math.max(vL, vC, vR);
		if (maxV < 0.015) return { turn: 0, strength: 0 };

		if (vC >= vL && vC >= vR) {
			return { turn: (vR - vL) * 0.35, strength: maxV };
		}
		if (vL > vR) {
			return { turn: -1, strength: maxV };
		}
		return { turn: 1, strength: maxV };
	}

	// ---- Ant AI Update (Calm, Methodical, Smoothly Curving Paths) ----
	private updateAnt(ant: AntEntity, dt: number): void {
		ant.age += dt;
		ant.hitFlash = Math.max(0, ant.hitFlash - dt * 4.2);
		ant.biteCooldown = Math.max(0, ant.biteCooldown - dt);
		ant.staggerTimer = Math.max(0, ant.staggerTimer - dt);
		ant.panicTimer = Math.max(0, ant.panicTimer - dt);
		ant.antennaPhase += dt * (ant.caste === "scout" ? 8.5 : 6.2);
		ant.jawPhase = Math.max(0, ant.jawPhase - dt * 3.5);
		ant.trailBudget = Math.max(0.08, ant.trailBudget - dt * 0.045);

		// Smooth low-frequency persistent wander heading (eliminates frantic twitching!)
		ant.wanderTimer -= dt;
		if (ant.wanderTimer <= 0) {
			ant.wanderTimer = 0.75 + Math.random() * 1.45;
			const spread = ant.caste === "scout" ? 1.05 : 0.7;
			ant.wanderTurn = (Math.random() - 0.5) * spread;
		}

		// Brief knockback stagger from Wolf Spider leg sweep
		if (ant.staggerTimer > 0) {
			ant.vx *= Math.exp(-5.5 * dt);
			ant.vy *= Math.exp(-5.5 * dt);
			ant.x = clamp(ant.x + ant.vx * dt, 14, this.worldW - 14);
			ant.y = clamp(ant.y + ant.vy * dt, 14, this.worldH - 14);
			this.resolveRockCollisions(ant, ant.size);
			return;
		}

		const distNest = Math.hypot(
			ant.x - this.antNest.x,
			ant.y - this.antNest.y,
		);
		if (distNest < this.antNest.radius + 16 && ant.hp < ant.maxHp) {
			ant.hp = Math.min(ant.maxHp, ant.hp + 10 * dt);
		}

		let nearestSpider: SpiderEntity | null = null;
		let nearestSpiderDist = Infinity;
		for (const sp of this.spiders) {
			if (!sp.alive) continue;
			const d = Math.hypot(sp.x - ant.x, sp.y - ant.y);
			if (d < nearestSpiderDist) {
				nearestSpiderDist = d;
				nearestSpider = sp;
			}
		}

		let desiredAngle = ant.angle;
		let speedMul = 1;
		const distDen = Math.hypot(
			ant.x - this.spiderDen.x,
			ant.y - this.spiderDen.y,
		);

		// 1. MAJOR SOLDIER AI: Guard colony perimeter & food corridors; never recklessly siege Spider Den!
		if (ant.caste === "soldier") {
			const spiderSense = 150;
			const spiderNearDen =
				nearestSpider !== null &&
				Math.hypot(
					nearestSpider.x - this.spiderDen.x,
					nearestSpider.y - this.spiderDen.y,
				) < 155;

			if (nearestSpider && nearestSpiderDist < spiderSense && !spiderNearDen) {
				ant.state = "defend";
				desiredAngle = Math.atan2(
					nearestSpider.y - ant.y,
					nearestSpider.x - ant.x,
				);
				speedMul = 1.15;
				this.depositPheromone(
					this.pheromones.alarm,
					ant.x,
					ant.y,
					0.24 * dt * 12,
					2,
				);

				if (nearestSpiderDist <= nearestSpider.size + ant.size + 6) {
					ant.jawPhase = 1;
					if (ant.biteCooldown <= 0) {
						ant.biteCooldown = 0.85;
						nearestSpider.hp -= 9;
						nearestSpider.hitFlash = 1;
						this.emitParticles(
							(ant.x + nearestSpider.x) * 0.5,
							(ant.y + nearestSpider.y) * 0.5,
							"#c99d62",
							3,
							32,
						);
						if (nearestSpider.hp <= 0 && nearestSpider.alive) {
							this.killSpider(nearestSpider);
						}
					}
				}
			} else {
				const alarmSense = this.sensePheromoneTurn(
					this.pheromones.alarm,
					ant.x,
					ant.y,
					ant.angle,
					36,
					0.62,
				);
				if (alarmSense.strength > 0.05 && distDen > 180) {
					ant.state = "defend";
					desiredAngle = ant.angle + alarmSense.turn * 1.15;
					speedMul = 1.12;
				} else {
					ant.state = "forage";
					const foodSense = this.sensePheromoneTurn(
						this.pheromones.food,
						ant.x,
						ant.y,
						ant.angle,
						36,
						0.58,
					);
					const maxPatrolRange = Math.hypot(
						this.spiderDen.x - this.antNest.x,
						this.spiderDen.y - this.antNest.y,
					) * 0.52;
					if (distNest < this.antNest.radius + 78) {
						const outAng = Math.atan2(
							ant.y - this.antNest.y,
							ant.x - this.antNest.x,
						);
						desiredAngle = outAng + ant.wanderTurn * 0.6;
					} else if (distNest > maxPatrolRange) {
						desiredAngle = Math.atan2(
							this.antNest.y - ant.y,
							this.antNest.x - ant.x,
						);
					} else if (foodSense.strength > 0.03) {
						desiredAngle =
							ant.angle + foodSense.turn * 0.72 + ant.wanderTurn * 0.25;
					} else {
						desiredAngle = ant.angle + ant.wanderTurn * 0.75;
					}
					speedMul = 0.85;
				}
			}
		} else if (ant.carrying > 0) {
			// 2. CARRYING WORKER/SCOUT: Calm purposeful return to Anthill laying golden Food Trail
			ant.state = "return";
			this.depositPheromone(
				this.pheromones.food,
				ant.x,
				ant.y,
				(0.36 + ant.trailBudget * 0.45) * dt * 14,
				1,
			);

			const homeAngle = Math.atan2(
				this.antNest.y - ant.y,
				this.antNest.x - ant.x,
			);
			desiredAngle = homeAngle;
			speedMul = 0.88;

			if (nearestSpider && nearestSpiderDist < 96) {
				const awayAngle = Math.atan2(
					ant.y - nearestSpider.y,
					ant.x - nearestSpider.x,
				);
				desiredAngle = homeAngle + angleDiff(homeAngle, awayAngle) * 0.72;
				speedMul = 1.16;
				this.depositPheromone(
					this.pheromones.alarm,
					ant.x,
					ant.y,
					0.32 * dt * 12,
					2,
				);
			}

			if (distNest <= this.antNest.radius + 8) {
				this.foodDelivered += ant.carrying;
				this.colonyFood += ant.carrying;
				ant.carrying = 0;
				ant.state = "forage";
				ant.trailBudget = 1;
				ant.angle = (ant.angle + Math.PI + (Math.random() - 0.5) * 0.35) % TAU;
				this.emitParticles(this.antNest.x, this.antNest.y, ant.carryColor, 3, 24);
				this.tryQueueBrood();
				return;
			}
		} else {
			// 3. FORAGING WORKER / SCOUT: Methodical pheromone trail following & calm exploration
			this.depositPheromone(
				this.pheromones.home,
				ant.x,
				ant.y,
				(0.12 + ant.trailBudget * 0.22) * dt * 10,
				1,
			);

			if (nearestSpider && nearestSpiderDist < 106) {
				ant.state = "flee";
				ant.panicTimer = 1.2;
				desiredAngle = Math.atan2(
					ant.y - nearestSpider.y,
					ant.x - nearestSpider.x,
				);
				speedMul = 1.22;
				this.depositPheromone(
					this.pheromones.alarm,
					ant.x,
					ant.y,
					0.36 * dt * 14,
					2,
				);
			} else {
				ant.state = "forage";

				let visibleFood: FoodPatch | null = null;
				let bestFoodDist = ant.caste === "scout" ? 165 : 118;
				for (const patch of this.foods) {
					if (patch.totalAmount <= 0.1) continue;
					const d = Math.hypot(patch.x - ant.x, patch.y - ant.y);
					if (d < bestFoodDist) {
						bestFoodDist = d;
						visibleFood = patch;
					}
				}

				if (visibleFood) {
					desiredAngle = Math.atan2(
						visibleFood.y - ant.y,
						visibleFood.x - ant.x,
					);
					if (bestFoodDist <= visibleFood.radius + ant.size + 4) {
						const crumb = visibleFood.crumbs.find((c) => c.amount > 0.05);
						if (crumb) {
							const bite = Math.min(
								crumb.amount,
								ant.caste === "worker" ? 1.5 : 1.0,
							);
							crumb.amount -= bite;
							visibleFood.totalAmount = Math.max(
								0,
								visibleFood.totalAmount - bite,
							);
							ant.carrying = bite;
							ant.carryColor = visibleFood.color;
							ant.state = "return";
							ant.trailBudget = 1;
							ant.jawPhase = 1;
							this.depositPheromone(
								this.pheromones.food,
								ant.x,
								ant.y,
								0.85,
								2,
							);
							ant.angle = Math.atan2(
								this.antNest.y - ant.y,
								this.antNest.x - ant.x,
							);
							this.emitParticles(ant.x, ant.y, visibleFood.highlight, 3, 22);
							return;
						}
					}
				} else {
					const foodSense = this.sensePheromoneTurn(
						this.pheromones.food,
						ant.x,
						ant.y,
						ant.angle,
						32,
						0.56,
					);
					const alarmSense = this.sensePheromoneTurn(
						this.pheromones.alarm,
						ant.x,
						ant.y,
						ant.angle,
						30,
						0.6,
					);

					if (alarmSense.strength > 0.14) {
						desiredAngle = ant.angle - alarmSense.turn * 1.1;
					} else if (
						foodSense.strength > 0.022 &&
						(ant.caste === "worker" || Math.random() < 0.5)
					) {
						desiredAngle =
							ant.angle +
							foodSense.turn * (ant.caste === "worker" ? 1.15 : 0.65) +
							ant.wanderTurn * 0.18;
					} else {
						desiredAngle = ant.angle + ant.wanderTurn;
						if (distNest < this.antNest.radius + 42) {
							const outAng = Math.atan2(
								ant.y - this.antNest.y,
								ant.x - this.antNest.x,
							);
							desiredAngle = outAng + ant.wanderTurn * 0.65;
						}
					}
				}
			}
		}

		// Respectful wide avoidance around the Spider Den for all ants
		const denAvoidRadius =
			ant.caste === "soldier"
				? this.spiderDen.radius + 115
				: this.spiderDen.radius + 95;
		if (distDen < denAvoidRadius) {
			const awayDen = Math.atan2(
				ant.y - this.spiderDen.y,
				ant.x - this.spiderDen.x,
			);
			desiredAngle += angleDiff(desiredAngle, awayDen) * 0.85;
		}

		let steerX = Math.cos(desiredAngle);
		let steerY = Math.sin(desiredAngle);

		// Organic ant-to-ant spacing & subtle right-hand two-lane trails
		if (distNest > this.antNest.radius * 0.72) {
			const isSoldier = ant.caste === "soldier";
			const sepBase = isSoldier ? 38 : 20;
			for (const other of this.ants) {
				if (other.id === ant.id || !other.alive) continue;
				const dx = ant.x - other.x;
				const dy = ant.y - other.y;
				const sep =
					isSoldier && other.caste === "soldier" && ant.state !== "defend"
						? sepBase
						: (ant.size + other.size) * 1.48;
				const d2 = dx * dx + dy * dy;
				if (d2 > 0.01 && d2 < sep * sep) {
					const d = Math.sqrt(d2);
					const push =
						((sep - d) / sep) *
						(isSoldier && other.caste === "soldier" ? 1.45 : 1.0);
					steerX += (dx / d) * push;
					steerY += (dy / d) * push;
					if (ant.carrying > 0 !== other.carrying > 0) {
						steerX += (-dy / d) * push * 0.45;
						steerY += (dx / d) * push * 0.45;
					}
				}
			}
		}

		const rockAvoid = this.rockAvoidanceVector(ant.x, ant.y, ant.size);
		steerX += rockAvoid.x;
		steerY += rockAvoid.y;

		const pad = 48;
		if (ant.x < pad) steerX += ((pad - ant.x) / pad) * 2.4;
		else if (ant.x > this.worldW - pad)
			steerX -= ((ant.x - (this.worldW - pad)) / pad) * 2.4;
		if (ant.y < pad) steerY += ((pad - ant.y) / pad) * 2.4;
		else if (ant.y > this.worldH - pad)
			steerY -= ((ant.y - (this.worldH - pad)) / pad) * 2.4;

		const finalAngle = Math.atan2(steerY, steerX);
		const maxTurn = (ant.state === "flee" ? 6.2 : 4.2) * dt;
		ant.angle += clamp(angleDiff(ant.angle, finalAngle), -maxTurn, maxTurn);

		const spd = ant.speed * speedMul;
		const targetVx = Math.cos(ant.angle) * spd;
		const targetVy = Math.sin(ant.angle) * spd;
		const blend = 1 - Math.exp(-7.5 * dt);
		ant.vx += (targetVx - ant.vx) * blend;
		ant.vy += (targetVy - ant.vy) * blend;

		ant.x = clamp(ant.x + ant.vx * dt, 14, this.worldW - 14);
		ant.y = clamp(ant.y + ant.vy * dt, 14, this.worldH - 14);
		this.resolveRockCollisions(ant, ant.size);

		const actualSpd = Math.hypot(ant.vx, ant.vy);
		ant.stridePhase += dt * actualSpd * 0.3;
	}

	// ---- Balanced Apex Predator Wolf Spider AI ----
	private updateSpider(spider: SpiderEntity, dt: number): void {
		if (!spider.alive) return;
		spider.hitFlash = Math.max(0, spider.hitFlash - dt * 4.5);
		spider.sweepFlash = Math.max(0, spider.sweepFlash - dt * 3.8);
		spider.biteCooldown = Math.max(0, spider.biteCooldown - dt);
		spider.lungeCooldown = Math.max(0, spider.lungeCooldown - dt);
		spider.sweepCooldown = Math.max(0, spider.sweepCooldown - dt);
		spider.stateTimer = Math.max(0, spider.stateTimer - dt);

		const distDen = Math.hypot(
			spider.x - this.spiderDen.x,
			spider.y - this.spiderDen.y,
		);
		// Rest and recover rapidly inside the silk den!
		if (distDen < this.spiderDen.radius + 36 && spider.hp < spider.maxHp) {
			spider.hp = Math.min(spider.maxHp, spider.hp + 28 * dt);
		}

		let nearbySoldiers = 0;
		let meleeAnts = 0;
		let closestSoldier: AntEntity | null = null;
		let closestSoldierD = 135;
		let closestPrey: AntEntity | null = null;
		let closestPreyD = 230;

		for (const ant of this.ants) {
			if (!ant.alive) continue;
			const d = Math.hypot(ant.x - spider.x, ant.y - spider.y);
			if (d < spider.size + ant.size + 18) {
				meleeAnts += 1;
			}
			if (ant.caste === "soldier" && d < 135) {
				nearbySoldiers += 1;
				if (d < closestSoldierD) {
					closestSoldierD = d;
					closestSoldier = ant;
				}
			}
			const antFromNest = Math.hypot(
				ant.x - this.antNest.x,
				ant.y - this.antNest.y,
			);
			if (antFromNest < this.antNest.radius + 115) continue;

			const effD =
				ant.carrying > 0 ? d * 0.72 : ant.caste === "soldier" ? d * 1.25 : d;
			if (d < 230 && effD < closestPreyD) {
				closestPreyD = effD;
				closestPrey = ant;
			}
		}

		// Defensive leg-sweep cleave when crowded by 2+ ants (prevents helpless zerg stunlock!)
		if (meleeAnts >= 2 && spider.sweepCooldown <= 0) {
			spider.sweepCooldown = 2.6;
			spider.sweepFlash = 1;
			for (const ant of this.ants) {
				if (!ant.alive) continue;
				const dx = ant.x - spider.x;
				const dy = ant.y - spider.y;
				const d = Math.hypot(dx, dy);
				if (d <= spider.size + ant.size + 26) {
					const nx = dx / (d || 1);
					const ny = dy / (d || 1);
					ant.vx = nx * 135;
					ant.vy = ny * 135;
					ant.staggerTimer = 0.42;
					ant.hp -= 14;
					ant.hitFlash = 1;
					if (ant.hp <= 0) {
						ant.alive = false;
						this.antsLost += 1;
						this.recordFallenAnt(ant);
						this.emitParticles(ant.x, ant.y, "#6e4630", 5, 34);
					}
				}
			}
		}

		const hpRatio = spider.hp / spider.maxHp;

		// Smart self-preservation: retreat cleanly before dying & drop prey if heavily pressured!
		if (hpRatio < 0.34 || (nearbySoldiers >= 4 && hpRatio < 0.62)) {
			spider.state = "flee";
			if (spider.carryingPrey && hpRatio < 0.3) {
				spider.carryingPrey = false;
			}
		} else if (spider.state === "flee" && hpRatio < 0.78) {
			spider.state = "flee";
		} else if (spider.carryingPrey) {
			spider.state = "return";
		} else if (spider.state === "lunge" && spider.stateTimer > 0) {
			// Finish pounce lunge
		} else if (closestPrey) {
			const prey = closestPrey as AntEntity;
			const d = Math.hypot(prey.x - spider.x, prey.y - spider.y);
			spider.targetAntId = prey.id;
			if (d < 98 && spider.lungeCooldown <= 0) {
				spider.state = "lunge";
				spider.stateTimer = 0.52;
				spider.lungeCooldown = 3.0;
			} else {
				spider.state = "stalk";
			}
		} else {
			spider.state = "patrol";
		}

		let desiredAngle = spider.angle;
		let speedMul = 1;

		if (spider.state === "return" || spider.state === "flee") {
			desiredAngle = Math.atan2(
				this.spiderDen.y - spider.y,
				this.spiderDen.x - spider.x,
			);
			// Fleeing spider bursts faster than soldiers so it genuinely survives & retreats!
			speedMul = spider.state === "flee" ? 1.56 : 1.15;
			if (spider.carryingPrey && distDen <= this.spiderDen.radius + 16) {
				spider.carryingPrey = false;
				spider.hp = Math.min(spider.maxHp, spider.hp + 45);
				spider.state = "patrol";
				this.emitParticles(this.spiderDen.x, this.spiderDen.y, "#8a745f", 6, 30);
			}
		} else if (
			(spider.state === "stalk" || spider.state === "lunge") &&
			closestPrey
		) {
			const prey = closestPrey as AntEntity;
			desiredAngle = Math.atan2(prey.y - spider.y, prey.x - spider.x);
			speedMul = spider.state === "lunge" ? 1.62 : 1.05;
		} else {
			const dPatrol = Math.hypot(
				spider.patrolX - spider.x,
				spider.patrolY - spider.y,
			);
			if (dPatrol < 48 || spider.stateTimer <= 0) {
				spider.stateTimer = 4.2 + Math.random() * 4.0;
				const candidates = this.foods.filter(
					(f) =>
						f.totalAmount > 2 &&
						Math.hypot(f.x - this.antNest.x, f.y - this.antNest.y) > 260,
				);
				if (candidates.length > 0 && Math.random() < 0.62) {
					const pick =
						candidates[Math.floor(Math.random() * candidates.length)];
					const a = Math.random() * TAU;
					spider.patrolX = clamp(
						pick.x + Math.cos(a) * 76,
						75,
						this.worldW - 75,
					);
					spider.patrolY = clamp(
						pick.y + Math.sin(a) * 76,
						75,
						this.worldH - 75,
					);
				} else {
					// Patrol outer & mid-valley hunting grounds
					spider.patrolX = clamp(
						this.worldW * (0.34 + Math.random() * 0.56),
						80,
						this.worldW - 80,
					);
					spider.patrolY = clamp(
						this.worldH * (0.14 + Math.random() * 0.64),
						80,
						this.worldH - 80,
					);
				}
			}
			desiredAngle = Math.atan2(
				spider.patrolY - spider.y,
				spider.patrolX - spider.x,
			);
			speedMul = 0.82;
		}

		let steerX = Math.cos(desiredAngle);
		let steerY = Math.sin(desiredAngle);

		const rockAvoid = this.rockAvoidanceVector(spider.x, spider.y, spider.size);
		steerX += rockAvoid.x * 1.1;
		steerY += rockAvoid.y * 1.1;

		// Strict anthill safe perimeter so spiders hunt trails rather than spawn-camping the anthill
		const distNest = Math.hypot(
			spider.x - this.antNest.x,
			spider.y - this.antNest.y,
		);
		const nestSafe = this.antNest.radius + 135;
		if (distNest < nestSafe) {
			const push = ((nestSafe - distNest) / nestSafe) * 4.2;
			steerX += ((spider.x - this.antNest.x) / (distNest || 1)) * push;
			steerY += ((spider.y - this.antNest.y) / (distNest || 1)) * push;
		}

		// Territorial spacing between fellow spiders
		for (const other of this.spiders) {
			if (other.id === spider.id || !other.alive) continue;
			const dx = spider.x - other.x;
			const dy = spider.y - other.y;
			const d = Math.hypot(dx, dy) || 1;
			if (d < 110) {
				steerX += (dx / d) * ((110 - d) / 110) * 1.5;
				steerY += (dy / d) * ((110 - d) / 110) * 1.5;
			}
		}

		const finalAngle = Math.atan2(steerY, steerX);
		const maxTurn = (spider.state === "lunge" ? 7.2 : 4.6) * dt;
		spider.angle += clamp(angleDiff(spider.angle, finalAngle), -maxTurn, maxTurn);

		const spd = spider.speed * speedMul;
		const blend = 1 - Math.exp(-7.5 * dt);
		spider.vx += (Math.cos(spider.angle) * spd - spider.vx) * blend;
		spider.vy += (Math.sin(spider.angle) * spd - spider.vy) * blend;

		spider.x = clamp(spider.x + spider.vx * dt, 24, this.worldW - 24);
		spider.y = clamp(spider.y + spider.vy * dt, 24, this.worldH - 24);
		this.resolveRockCollisions(spider, spider.size * 0.85);

		const actualSpd = Math.hypot(spider.vx, spider.vy);
		spider.stridePhase += dt * actualSpd * 0.22;

		// Venomous fang strike (even while retreating if a soldier blocks its escape!)
		if (spider.biteCooldown <= 0 && distNest > this.antNest.radius + 90) {
			const victim = spider.carryingPrey
				? closestSoldier
				: (closestPrey ?? closestSoldier);
			if (victim) {
				const d = Math.hypot(victim.x - spider.x, victim.y - spider.y);
				if (d <= spider.size + victim.size + 6) {
					spider.biteCooldown = 0.72;
					victim.hp -= 34;
					victim.hitFlash = 1;
					const nx = (victim.x - spider.x) / (d || 1);
					const ny = (victim.y - spider.y) / (d || 1);
					victim.vx = nx * 90;
					victim.vy = ny * 90;
					victim.staggerTimer = 0.25;
					this.depositPheromone(this.pheromones.alarm, victim.x, victim.y, 1.0, 3);
					this.emitParticles(victim.x, victim.y, "#a86842", 4, 38);
					if (victim.hp <= 0) {
						victim.alive = false;
						this.antsLost += 1;
						if (!spider.carryingPrey && spider.state !== "flee") {
							spider.carryingPrey = true;
							spider.preyCaste = victim.caste;
							spider.state = "return";
							this.setEvent("Wolf Spider caught a forager · Returning to den", 2.4);
						} else {
							this.recordFallenAnt(victim);
						}
					}
				}
			}
		}
	}

	private killSpider(spider: SpiderEntity): void {
		spider.alive = false;
		this.spidersSlain += 1;
		this.emitParticles(spider.x, spider.y, "#7a6654", 12, 62);
		const carcass = this.createFoodPatch("carcass", spider.x, spider.y, 10);
		carcass.angle = spider.angle;
		this.foods.push(carcass);
		this.depositPheromone(this.pheromones.food, spider.x, spider.y, 1.2, 3);
		this.setEvent("Soldiers brought down a Wolf Spider!", 3.2);
		this.spiderRespawnTimer = 22 + Math.random() * 8;
	}

	private tryQueueBrood(): void {
		const totalPlanned = this.ants.length + this.brood.length;
		if (this.colonyFood >= 7 && totalPlanned < MAX_ANTS) {
			this.colonyFood -= 7;
			const soldiers = this.ants.filter((a) => a.caste === "soldier").length;
			const scouts = this.ants.filter((a) => a.caste === "scout").length;
			// Keep Soldiers balanced (~14% of colony, max 7) so spiders remain real threats!
			const targetSoldiers = Math.min(7, Math.max(3, Math.floor(this.ants.length * 0.14)));
			let caste: AntCaste = "worker";
			if (soldiers < targetSoldiers) {
				caste = "soldier";
			} else if (scouts < Math.max(3, Math.floor(this.ants.length * 0.16))) {
				caste = "scout";
			}
			this.brood.push({
				timer: 3.4 + Math.random() * 1.6,
				maxTimer: 5.0,
				caste,
				angle: Math.random() * TAU,
				dist: 12 + Math.random() * 16,
			});
		}
	}

	step(rawDt: number, speedMult = 1): void {
		const dt = Math.min(0.05, Math.max(0.001, rawDt)) * speedMult;
		this.clock += dt;
		const instFps = 1 / Math.max(0.001, rawDt);
		this.fpsSmoothed = this.fpsSmoothed * 0.9 + instFps * 0.1;

		if (this.eventTimer > 0) {
			this.eventTimer = Math.max(0, this.eventTimer - rawDt);
			if (this.eventTimer === 0) this.eventText = null;
		}

		// 1. Diffuse & evaporate pheromone channels (~12 Hz, longer persistence matching calmer ant pace!)
		this.diffuseAcc += dt;
		if (this.diffuseAcc >= 1 / 12) {
			this.diffuseAcc = 0;
			this.diffuseChannel(this.pheromones.food, 0.982, 0.15);
			this.diffuseChannel(this.pheromones.home, 0.97, 0.18);
			this.diffuseChannel(this.pheromones.alarm, 0.925, 0.24);
			this.depositPheromone(
				this.pheromones.home,
				this.antNest.x,
				this.antNest.y,
				0.26,
				3,
			);
		}

		// 2. Update Ants
		for (let i = this.ants.length - 1; i >= 0; i -= 1) {
			const ant = this.ants[i];
			if (!ant.alive) {
				this.ants.splice(i, 1);
				continue;
			}
			this.updateAnt(ant, dt);
		}

		// 3. Update Spiders & Ecosystem Respawn
		for (let i = this.spiders.length - 1; i >= 0; i -= 1) {
			const sp = this.spiders[i];
			if (!sp.alive) {
				this.spiders.splice(i, 1);
				continue;
			}
			this.updateSpider(sp, dt);
		}

		if (this.spiders.length < MAX_NATURAL_SPIDERS) {
			this.spiderRespawnTimer -= dt;
			if (this.spiderRespawnTimer <= 0) {
				this.spawnSpider();
				this.spiderRespawnTimer = 22;
			}
		}

		if (this.ants.length + this.brood.length < 10) {
			this.brood.push({
				timer: 2.0,
				maxTimer: 2.0,
				caste: "worker",
				angle: Math.random() * TAU,
				dist: 14,
			});
		}

		// 4. Hatch Brood Eggs
		for (let i = this.brood.length - 1; i >= 0; i -= 1) {
			const egg = this.brood[i];
			egg.timer -= dt;
			if (egg.timer <= 0) {
				this.brood.splice(i, 1);
				this.spawnAnt(egg.caste, false);
				this.emitParticles(this.antNest.x, this.antNest.y, "#f2d6a2", 3, 20);
			}
		}

		// 5. Gently age & fade fallen ant bodies back into the soil
		for (let i = this.fallenAnts.length - 1; i >= 0; i -= 1) {
			const fa = this.fallenAnts[i];
			fa.age += dt;
			if (fa.age >= fa.maxAge) {
				this.fallenAnts.splice(i, 1);
			}
		}

		// 6. Remove depleted food patches & bloom fresh natural patches
		for (let i = this.foods.length - 1; i >= 0; i -= 1) {
			const f = this.foods[i];
			f.crumbs = f.crumbs.filter((c) => c.amount > 0.05);
			if (f.crumbs.length === 0 || f.totalAmount <= 0.05) {
				this.foods.splice(i, 1);
			}
		}

		this.foodRegenTimer -= dt;
		if (this.foods.length < 4 && this.foodRegenTimer <= 0) {
			const pool: readonly FoodKind[] = ["apple", "berry", "seeds"];
			const kind = pool[Math.floor(Math.random() * pool.length)];
			this.spawnNaturalFoodPatch(kind, this.foods.length === 0 ? "near" : "mid");
			this.foodRegenTimer = 7.5;
		}

		// 7. Update Particles
		for (let i = this.particles.length - 1; i >= 0; i -= 1) {
			const pt = this.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			const drag = Math.exp(-5.0 * dt);
			pt.vx *= drag;
			pt.vy *= drag;
			pt.life -= dt;
			if (pt.life <= 0) this.particles.splice(i, 1);
		}
	}

	getHudSnapshot(): SimHudSnapshot {
		let workers = 0;
		let scouts = 0;
		let soldiers = 0;
		for (const a of this.ants) {
			if (a.caste === "worker") workers += 1;
			else if (a.caste === "scout") scouts += 1;
			else soldiers += 1;
		}
		return {
			biomeName: this.biome.name,
			biomeId: this.biome.id,
			workers,
			scouts,
			soldiers,
			totalAnts: this.ants.length,
			antCap: MAX_ANTS,
			spiders: this.spiders.length,
			foodDelivered: Math.floor(this.foodDelivered),
			colonyFood: Math.floor(this.colonyFood),
			foodPatches: this.foods.length,
			spidersSlain: this.spidersSlain,
			antsLost: this.antsLost,
			broodCount: this.brood.length,
			elapsedSec: Math.floor(this.clock),
			eventText: this.eventText,
			fps: Math.round(this.fpsSmoothed),
		};
	}
}
