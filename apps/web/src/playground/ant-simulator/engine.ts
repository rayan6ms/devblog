import {
	type AntCaste,
	type AntEntity,
	BIOMES,
	type BiomeTheme,
	type BroodEgg,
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

const PHEROMONE_CELL = 10;
const MAX_ANTS = 68;
const MAX_SPIDERS = 3;
const MAX_PARTICLES = 160;

function makeRockVertices(radius: number, seed: number): Array<{ x: number; y: number }> {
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
	worldW = 1120;
	worldH = 720;
	biomeIdx = 0;
	biome: BiomeTheme = BIOMES[0];

	antNest = { x: 220, y: 360, radius: 44 };
	spiderDen = { x: 920, y: 360, radius: 38 };

	ants: AntEntity[] = [];
	spiders: SpiderEntity[] = [];
	foods: FoodPatch[] = [];
	rocks: RockObstacle[] = [];
	brood: BroodEgg[] = [];
	particles: Particle[] = [];
	pheromones: PheromoneGrid;

	clock = 0;
	foodDelivered = 0;
	colonyFood = 18;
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

	constructor(worldW = 1120, worldH = 720, biomeIdx = 0) {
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

	reset(worldW = this.worldW, worldH = this.worldH, biomeIdx = this.biomeIdx): void {
		this.worldW = clamp(Math.round(worldW), 560, 1400);
		this.worldH = clamp(Math.round(worldH), 460, 1100);
		this.biomeIdx = ((biomeIdx % BIOMES.length) + BIOMES.length) % BIOMES.length;
		this.biome = BIOMES[this.biomeIdx];

		this.ants = [];
		this.spiders = [];
		this.foods = [];
		this.rocks = [];
		this.brood = [];
		this.particles = [];
		this.pheromones = createPheromoneGrid(this.worldW, this.worldH);

		this.clock = 0;
		this.foodDelivered = 0;
		this.colonyFood = 16;
		this.spidersSlain = 0;
		this.antsLost = 0;
		this.spiderRespawnTimer = 10;
		this.foodRegenTimer = 6;
		this.terrainVersion += 1;

		const portrait = this.worldH > this.worldW * 1.05;
		if (portrait) {
			// Vertical terrarium layout for mobile portrait: Anthill bottom, Spider Den top!
			this.antNest = {
				x: this.worldW * (0.44 + Math.random() * 0.12),
				y: this.worldH * 0.81,
				radius: 40,
			};
			this.spiderDen = {
				x: this.worldW * (0.44 + Math.random() * 0.12),
				y: this.worldH * 0.17,
				radius: 34,
			};
		} else {
			// Horizontal terrarium layout for desktop & landscape mobile: Anthill left, Spider Den right!
			this.antNest = {
				x: this.worldW * 0.17,
				y: this.worldH * (0.44 + Math.random() * 0.12),
				radius: 44,
			};
			this.spiderDen = {
				x: this.worldW * 0.84,
				y: this.worldH * (0.42 + Math.random() * 0.16),
				radius: 38,
			};
		}

		// Place 5-7 natural mossy rocks creating organic corridors (never blocking nests!)
		const rockCount = portrait ? 5 : 7;
		for (let i = 0; i < rockCount; i += 1) {
			const radius = 24 + Math.random() * 22;
			for (let tries = 0; tries < 25; tries += 1) {
				const rx = 85 + Math.random() * (this.worldW - 170);
				const ry = 85 + Math.random() * (this.worldH - 170);
				if (Math.hypot(rx - this.antNest.x, ry - this.antNest.y) < 135 + radius) continue;
				if (Math.hypot(rx - this.spiderDen.x, ry - this.spiderDen.y) < 125 + radius) continue;
				if (this.rocks.some((r) => Math.hypot(r.x - rx, r.y - ry) < r.radius + radius + 58)) {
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

		// Seed 5 rich varied food patches across near, mid, and contested zones
		const kinds: readonly FoodKind[] = ["honeydew", "berry", "seeds", "berry", "honeydew"];
		for (let i = 0; i < kinds.length; i += 1) {
			this.spawnNaturalFoodPatch(kinds[i], i === 0);
		}

		// Seed a bustling initial colony: 24 Workers, 7 Scouts, 7 Major Soldiers = 38 ants!
		for (let i = 0; i < 24; i += 1) this.spawnAnt("worker", true);
		for (let i = 0; i < 7; i += 1) this.spawnAnt("scout", true);
		for (let i = 0; i < 7; i += 1) this.spawnAnt("soldier", true);

		// Seed 2 stalking Wolf Spiders near their burrow
		this.spawnSpider();
		this.spawnSpider();

		// Pre-warm faint home pheromone halo around the anthill so early returning ants orient smoothly
		this.depositPheromone(this.pheromones.home, this.antNest.x, this.antNest.y, 1.0, 5);
		this.setEvent(`${this.biome.name} · Colony foraging`, 3.2);
	}

	cycleBiome(): void {
		this.reset(this.worldW, this.worldH, this.biomeIdx + 1);
	}

	// ---- Interactive Sandbox Actions ----
	dropFoodAt(x: number, y: number, kind: FoodKind = "berry"): boolean {
		const cx = clamp(x, 42, this.worldW - 42);
		const cy = clamp(y, 42, this.worldH - 42);
		if (this.rocks.some((r) => Math.hypot(r.x - cx, r.y - cy) < r.radius + 18)) {
			return false;
		}
		// If tapping near an existing patch, replenish it; otherwise create a fresh patch!
		const nearby = this.foods.find((f) => Math.hypot(f.x - cx, f.y - cy) < 46);
		if (nearby && nearby.crumbs.length < 22) {
			for (let i = 0; i < 4; i += 1) {
				const a = Math.random() * TAU;
				const d = Math.random() * 18;
				nearby.crumbs.push({
					dx: Math.cos(a) * d,
					dy: Math.sin(a) * d,
					radius: 4.5 + Math.random() * 2.8,
					amount: 2.5,
					maxAmount: 2.5,
					shade: Math.random(),
				});
				nearby.totalAmount += 2.5;
				nearby.maxAmount += 2.5;
			}
			this.emitParticles(cx, cy, nearby.color, 6, 48);
			return true;
		}
		if (this.foods.length >= 12) return false;
		const patch = this.createFoodPatch(kind, cx, cy, 10);
		this.foods.push(patch);
		this.emitParticles(cx, cy, patch.color, 10, 55);
		this.setEvent("Fresh food dropped · Scouts alerted", 2.2);
		return true;
	}

	placeRockAt(x: number, y: number): boolean {
		const cx = clamp(x, 44, this.worldW - 44);
		const cy = clamp(y, 44, this.worldH - 44);
		const radius = 22 + Math.random() * 10;
		if (Math.hypot(cx - this.antNest.x, cy - this.antNest.y) < this.antNest.radius + radius + 34) {
			return false;
		}
		if (Math.hypot(cx - this.spiderDen.x, cy - this.spiderDen.y) < this.spiderDen.radius + radius + 34) {
			return false;
		}
		if (this.rocks.some((r) => Math.hypot(r.x - cx, r.y - cy) < r.radius + radius - 6)) {
			return false;
		}
		if (this.rocks.length >= 24) {
			// Replace oldest user rock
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
		this.emitParticles(cx, cy, this.biome.rockHighlight, 8, 45);
		return true;
	}

	spawnSpiderAt(x?: number, y?: number): boolean {
		if (this.spiders.length >= MAX_SPIDERS + 1) return false;
		const sx = x !== undefined ? clamp(x, 50, this.worldW - 50) : this.spiderDen.x;
		const sy = y !== undefined ? clamp(y, 50, this.worldH - 50) : this.spiderDen.y;
		if (Math.hypot(sx - this.antNest.x, sy - this.antNest.y) < 160) return false;
		this.spawnSpider(sx, sy);
		this.emitParticles(sx, sy, "#d46a5a", 10, 52);
		this.setEvent("Wolf Spider stalking the terrarium", 2.4);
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
				color: "#c94254",
				highlight: "#f28d9a",
				stroke: "#6b1d28",
				crumbAmt: 2.8,
			},
			honeydew: {
				color: "#e6a832",
				highlight: "#fae08c",
				stroke: "#875912",
				crumbAmt: 3.0,
			},
			seeds: {
				color: "#b8c74a",
				highlight: "#e8f294",
				stroke: "#5c691c",
				crumbAmt: 2.4,
			},
			carcass: {
				color: "#a85675",
				highlight: "#e09bb5",
				stroke: "#522234",
				crumbAmt: 3.8,
			},
		};
		const style = paletteMap[kind];
		const crumbs: FoodCrumb[] = [];
		let total = 0;
		for (let i = 0; i < crumbCount; i += 1) {
			const a = (i / crumbCount) * TAU + (Math.random() - 0.5) * 0.45;
			const dist = i === 0 ? 0 : (0.28 + Math.random() * 0.72) * 20;
			const r = 4.2 + Math.random() * 3.0;
			crumbs.push({
				dx: Math.cos(a) * dist,
				dy: Math.sin(a) * dist,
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
			radius: 26,
			color: style.color,
			highlight: style.highlight,
			stroke: style.stroke,
			crumbs,
			totalAmount: total,
			maxAmount: total,
		};
	}

	private spawnNaturalFoodPatch(kind: FoodKind, nearAnts = false): void {
		for (let tries = 0; tries < 30; tries += 1) {
			let x: number;
			let y: number;
			if (nearAnts) {
				// Guaranteed approachable early patch ~230px from the Anthill so pheromone highways form fast!
				const toCenter = Math.atan2(
					this.worldH * 0.5 - this.antNest.y,
					this.worldW * 0.5 - this.antNest.x,
				);
				const a = toCenter + (Math.random() - 0.5) * 1.1;
				const d = 175 + Math.random() * 90;
				x = clamp(this.antNest.x + Math.cos(a) * d, 68, this.worldW - 68);
				y = clamp(this.antNest.y + Math.sin(a) * d, 68, this.worldH - 68);
			} else {
				x = 76 + Math.random() * (this.worldW - 152);
				y = 76 + Math.random() * (this.worldH - 152);
			}

			if (Math.hypot(x - this.antNest.x, y - this.antNest.y) < 130) continue;
			if (Math.hypot(x - this.spiderDen.x, y - this.spiderDen.y) < 110) continue;
			if (this.rocks.some((r) => Math.hypot(r.x - x, r.y - y) < r.radius + 38)) continue;
			if (this.foods.some((f) => Math.hypot(f.x - x, f.y - y) < 115)) continue;

			const count = kind === "honeydew" ? 12 : 10;
			this.foods.push(this.createFoodPatch(kind, x, y, count));
			return;
		}
	}

	private spawnAnt(caste: AntCaste, scatter = false): void {
		if (this.ants.length >= MAX_ANTS) return;
		const ang = Math.random() * TAU;
		const dist = scatter ? 16 + Math.random() * 58 : 8 + Math.random() * 14;
		const speed =
			caste === "scout"
				? 112 + Math.random() * 12
				: caste === "soldier"
					? 84 + Math.random() * 8
					: 94 + Math.random() * 10;
		const size = caste === "soldier" ? 8.6 : caste === "scout" ? 6.4 : 7.0;
		const maxHp = caste === "soldier" ? 52 : caste === "worker" ? 18 : 16;

		this.ants.push({
			id: this.nextId++,
			caste,
			x: clamp(this.antNest.x + Math.cos(ang) * dist, 24, this.worldW - 24),
			y: clamp(this.antNest.y + Math.sin(ang) * dist, 24, this.worldH - 24),
			vx: Math.cos(ang) * speed * 0.5,
			vy: Math.sin(ang) * speed * 0.5,
			angle: ang,
			targetAngle: ang,
			speed,
			size,
			hp: maxHp,
			maxHp,
			stridePhase: Math.random() * TAU,
			antennaPhase: Math.random() * TAU,
			jawPhase: 0,
			state: "forage",
			carrying: 0,
			carryColor: "#e6a832",
			trailBudget: 1,
			biteCooldown: 0,
			hitFlash: 0,
			panicTimer: 0,
			age: 0,
			alive: true,
		});
	}

	private spawnSpider(x = this.spiderDen.x, y = this.spiderDen.y): void {
		const ang = Math.atan2(
			this.worldH * 0.5 - y,
			this.worldW * 0.5 - x,
		) + (Math.random() - 0.5) * 0.9;
		const dist = 16 + Math.random() * 24;
		const sx = clamp(x + Math.cos(ang) * dist, 42, this.worldW - 42);
		const sy = clamp(y + Math.sin(ang) * dist, 42, this.worldH - 42);
		this.spiders.push({
			id: this.nextId++,
			x: sx,
			y: sy,
			vx: 0,
			vy: 0,
			angle: ang,
			size: 13.5 + Math.random() * 2.2,
			hp: 110,
			maxHp: 110,
			speed: 78 + Math.random() * 8,
			stridePhase: Math.random() * TAU,
			state: "patrol",
			stateTimer: 2 + Math.random() * 2,
			targetAntId: 0,
			patrolX: this.worldW * 0.5 + (Math.random() - 0.5) * this.worldW * 0.35,
			patrolY: this.worldH * 0.5 + (Math.random() - 0.5) * this.worldH * 0.45,
			carryingPrey: false,
			preyColor: "#8c4322",
			biteCooldown: 0,
			lungeCooldown: 1.5,
			hitFlash: 0,
			alive: true,
		});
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
			const spd = (0.3 + Math.random() * 0.85) * speed;
			this.particles.push({
				x,
				y,
				vx: Math.cos(a) * spd,
				vy: Math.sin(a) * spd,
				radius: 1.8 + Math.random() * 2.2,
				color,
				life: 0.35 + Math.random() * 0.35,
				maxLife: 0.7,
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
			buf[idx] = Math.min(1.5, buf[idx] + amount);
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
				buf[idx] = Math.min(1.5, buf[idx] + amount * falloff);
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
	private rockAvoidanceVector(x: number, y: number, entityR: number): { x: number; y: number } {
		let ax = 0;
		let ay = 0;
		for (const rock of this.rocks) {
			const dx = x - rock.x;
			const dy = y - rock.y;
			const safe = rock.radius + entityR + 22;
			const d2 = dx * dx + dy * dy;
			if (d2 >= safe * safe) continue;
			const d = Math.sqrt(d2) || 1;
			const push = (safe - d) / safe;
			ax += (dx / d) * push * 2.4;
			ay += (dy / d) * push * 2.4;
		}
		return { x: ax, y: ay };
	}

	private resolveRockCollisions(entity: { x: number; y: number; vx: number; vy: number }, radius: number): void {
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
			// Slide velocity cleanly along rock tangent!
			const vn = entity.vx * nx + entity.vy * ny;
			if (vn < 0) {
				entity.vx -= nx * vn * 1.15;
				entity.vy -= ny * vn * 1.15;
			}
		}
	}

	// ---- 3-Antenna Biological Pheromone Sensor Steering ----
	private sensePheromoneTurn(
		buf: Float32Array,
		x: number,
		y: number,
		angle: number,
		sensorDist = 26,
		sensorSpread = 0.56,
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
			return { turn: (vR - vL) * 0.4, strength: maxV };
		}
		if (vL > vR) {
			return { turn: -1, strength: maxV };
		}
		return { turn: 1, strength: maxV };
	}

	// ---- Ant AI Update ----
	private updateAnt(ant: AntEntity, dt: number): void {
		ant.age += dt;
		ant.hitFlash = Math.max(0, ant.hitFlash - dt * 5);
		ant.biteCooldown = Math.max(0, ant.biteCooldown - dt);
		ant.panicTimer = Math.max(0, ant.panicTimer - dt);
		ant.antennaPhase += dt * (ant.caste === "scout" ? 13 : 9.5);
		ant.jawPhase = Math.max(0, ant.jawPhase - dt * 4);
		ant.trailBudget = Math.max(0.08, ant.trailBudget - dt * 0.075);

		// Slow out-of-combat healing inside anthill
		const distNest = Math.hypot(ant.x - this.antNest.x, ant.y - this.antNest.y);
		if (distNest < this.antNest.radius + 14 && ant.hp < ant.maxHp) {
			ant.hp = Math.min(ant.maxHp, ant.hp + 12 * dt);
		}

		// Check nearest alive spider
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

		// 1. MAJOR SOLDIER AI: Patrol food highways, rally to Alarm Pheromone, swarm & bite spiders!
		if (ant.caste === "soldier") {
			const spiderSense = 165;
			if (nearestSpider && nearestSpiderDist < spiderSense) {
				ant.state = "defend";
				desiredAngle = Math.atan2(nearestSpider.y - ant.y, nearestSpider.x - ant.x);
				speedMul = 1.24;
				// Release alarm pheromone to rally sibling Soldiers!
				this.depositPheromone(this.pheromones.alarm, ant.x, ant.y, 0.28 * dt * 15, 2);

				// Snap mandibles & bite when close!
				if (nearestSpiderDist <= nearestSpider.size + ant.size + 6) {
					ant.jawPhase = 1;
					if (ant.biteCooldown <= 0) {
						ant.biteCooldown = 0.55;
						nearestSpider.hp -= 14;
						nearestSpider.hitFlash = 1;
						this.emitParticles(
							(ant.x + nearestSpider.x) * 0.5,
							(ant.y + nearestSpider.y) * 0.5,
							"#e8b85a",
							4,
							55,
						);
						if (nearestSpider.hp <= 0 && nearestSpider.alive) {
							this.killSpider(nearestSpider);
						}
					}
				}
			} else {
				// Follow Alarm Pheromones first, otherwise patrol active Food Trails near the colony!
				const alarmSense = this.sensePheromoneTurn(
					this.pheromones.alarm,
					ant.x,
					ant.y,
					ant.angle,
					34,
					0.65,
				);
				if (alarmSense.strength > 0.04) {
					ant.state = "defend";
					desiredAngle = ant.angle + alarmSense.turn * 1.45;
					speedMul = 1.18;
				} else {
					ant.state = "forage";
					// Soldiers escort active food corridors at mid-range (110..380px from nest) instead of clumping at home!
					const foodSense = this.sensePheromoneTurn(
						this.pheromones.food,
						ant.x,
						ant.y,
						ant.angle,
						34,
						0.62,
					);
					if (distNest < this.antNest.radius + 75) {
						const outAng = Math.atan2(ant.y - this.antNest.y, ant.x - this.antNest.x);
						desiredAngle = outAng + (Math.random() - 0.5) * 0.9;
					} else if (distNest > Math.max(this.worldW, this.worldH) * 0.56) {
						desiredAngle = Math.atan2(this.antNest.y - ant.y, this.antNest.x - ant.x);
					} else if (foodSense.strength > 0.03) {
						desiredAngle =
							ant.angle + foodSense.turn * 0.85 + (Math.random() - 0.5) * 0.35;
					} else {
						desiredAngle = ant.angle + (Math.random() - 0.5) * 1.1;
					}
					speedMul = 0.88;
				}
			}
		} else if (ant.carrying > 0) {
			// 2. CARRYING WORKER/SCOUT: Return smoothly to Anthill while laying a rich Food Pheromone highway!
			ant.state = "return";
			this.depositPheromone(
				this.pheromones.food,
				ant.x,
				ant.y,
				(0.42 + ant.trailBudget * 0.55) * dt * 16,
				1,
			);

			// Direct path-integration vector home + gentle home-pheromone reinforcement
			const homeAngle = Math.atan2(this.antNest.y - ant.y, this.antNest.x - ant.x);
			desiredAngle = homeAngle;
			speedMul = 0.9;

			// Dodge a spider right in front of us!
			if (nearestSpider && nearestSpiderDist < 88) {
				const awayAngle = Math.atan2(ant.y - nearestSpider.y, ant.x - nearestSpider.x);
				desiredAngle = homeAngle + angleDiff(homeAngle, awayAngle) * 0.65;
				speedMul = 1.15;
				this.depositPheromone(this.pheromones.alarm, ant.x, ant.y, 0.35 * dt * 12, 2);
			}

			// Delivered to Anthill!
			if (distNest <= this.antNest.radius + 6) {
				this.foodDelivered += ant.carrying;
				this.colonyFood += ant.carrying;
				ant.carrying = 0;
				ant.state = "forage";
				ant.trailBudget = 1;
				// Turn around cleanly toward the food trail we just laid!
				ant.angle = (ant.angle + Math.PI + (Math.random() - 0.5) * 0.4) % TAU;
				this.emitParticles(this.antNest.x, this.antNest.y, ant.carryColor, 4, 34);
				this.tryQueueBrood();
				return;
			}
		} else {
			// 3. FORAGING WORKER / SCOUT: Lay faint Home trail, follow Food Pheromone highways, dodge danger!
			this.depositPheromone(
				this.pheromones.home,
				ant.x,
				ant.y,
				(0.14 + ant.trailBudget * 0.25) * dt * 12,
				1,
			);

			// Immediate flee if spider is close
			if (nearestSpider && nearestSpiderDist < 96) {
				ant.state = "flee";
				ant.panicTimer = 1.1;
				desiredAngle = Math.atan2(ant.y - nearestSpider.y, ant.x - nearestSpider.x);
				speedMul = 1.28;
				this.depositPheromone(this.pheromones.alarm, ant.x, ant.y, 0.42 * dt * 16, 2);
			} else {
				ant.state = "forage";

				// Check direct line-of-sight to nearby food patches!
				let visibleFood: FoodPatch | null = null;
				let bestFoodDist = ant.caste === "scout" ? 145 : 105;
				for (const patch of this.foods) {
					if (patch.totalAmount <= 0.1) continue;
					const d = Math.hypot(patch.x - ant.x, patch.y - ant.y);
					if (d < bestFoodDist) {
						bestFoodDist = d;
						visibleFood = patch;
					}
				}

				if (visibleFood) {
					desiredAngle = Math.atan2(visibleFood.y - ant.y, visibleFood.x - ant.x);
					// Bite off a crumb when reaching the patch!
					if (bestFoodDist <= visibleFood.radius + ant.size + 4) {
						const crumb = visibleFood.crumbs.find((c) => c.amount > 0.05);
						if (crumb) {
							const bite = Math.min(
								crumb.amount,
								ant.caste === "worker" ? 1.5 : 1.0,
							);
							crumb.amount -= bite;
							visibleFood.totalAmount = Math.max(0, visibleFood.totalAmount - bite);
							ant.carrying = bite;
							ant.carryColor = visibleFood.color;
							ant.state = "return";
							ant.trailBudget = 1;
							ant.jawPhase = 1;
							// Immediate burst of food pheromone right at the patch!
							this.depositPheromone(this.pheromones.food, ant.x, ant.y, 0.9, 2);
							// Turn cleanly back toward the Anthill!
							ant.angle = Math.atan2(this.antNest.y - ant.y, this.antNest.x - ant.x);
							this.emitParticles(ant.x, ant.y, visibleFood.highlight, 3, 28);
							return;
						}
					}
				} else {
					// Biological 3-antenna Food Pheromone following!
					const foodSense = this.sensePheromoneTurn(
						this.pheromones.food,
						ant.x,
						ant.y,
						ant.angle,
						28,
						0.58,
					);
					const alarmSense = this.sensePheromoneTurn(
						this.pheromones.alarm,
						ant.x,
						ant.y,
						ant.angle,
						26,
						0.62,
					);

					if (alarmSense.strength > 0.14) {
						// Skirt around active danger zones
						desiredAngle = ant.angle - alarmSense.turn * 1.15;
					} else if (foodSense.strength > 0.025 && (ant.caste === "worker" || Math.random() < 0.55)) {
						// Workers strongly commit to established pheromone highways; Scouts explore wider!
						desiredAngle =
							ant.angle +
							foodSense.turn * (ant.caste === "worker" ? 1.25 : 0.72) +
							(Math.random() - 0.5) * 0.22;
					} else {
						// Organic curved exploration wander (slightly biased outward from nest when very close)
						const wanderStep = (Math.random() - 0.5) * (ant.caste === "scout" ? 1.5 : 1.15);
						desiredAngle = ant.angle + wanderStep;
						if (distNest < this.antNest.radius + 35) {
							const outAng = Math.atan2(ant.y - this.antNest.y, ant.x - this.antNest.x);
							desiredAngle = outAng + (Math.random() - 0.5) * 1.2;
						}
					}
				}
			}
		}

		// Soft avoidance of spider den for non-soldiers
		const distDen = Math.hypot(ant.x - this.spiderDen.x, ant.y - this.spiderDen.y);
		if (ant.caste !== "soldier" && distDen < this.spiderDen.radius + 55) {
			const awayDen = Math.atan2(ant.y - this.spiderDen.y, ant.x - this.spiderDen.x);
			desiredAngle += angleDiff(desiredAngle, awayDen) * 0.75;
		}

		// Combine desired heading with smooth rock, ant-crowd, & boundary steering
		let steerX = Math.cos(desiredAngle);
		let steerY = Math.sin(desiredAngle);

		// Organic ant-to-ant spacing (prevents centipede stacking & creates natural two-lane trails!)
		if (distNest > this.antNest.radius * 0.72) {
			const isSoldier = ant.caste === "soldier";
			const sepBase = isSoldier ? 32 : 17;
			for (const other of this.ants) {
				if (other.id === ant.id || !other.alive) continue;
				const dx = ant.x - other.x;
				const dy = ant.y - other.y;
				const sep =
					isSoldier && other.caste === "soldier" && ant.state !== "defend"
						? sepBase
						: (ant.size + other.size) * 1.35;
				const d2 = dx * dx + dy * dy;
				if (d2 > 0.01 && d2 < sep * sep) {
					const d = Math.sqrt(d2);
					const push = ((sep - d) / sep) * (isSoldier && other.caste === "soldier" ? 1.5 : 1.05);
					steerX += (dx / d) * push;
					steerY += (dy / d) * push;
					// Subtle right-hand lane passing nudge when meeting opposing traffic!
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

		// Soft terrarium edge cushion (zero wall-sticking!)
		const pad = 42;
		if (ant.x < pad) steerX += ((pad - ant.x) / pad) * 2.8;
		else if (ant.x > this.worldW - pad) steerX -= ((ant.x - (this.worldW - pad)) / pad) * 2.8;
		if (ant.y < pad) steerY += ((pad - ant.y) / pad) * 2.8;
		else if (ant.y > this.worldH - pad) steerY -= ((ant.y - (this.worldH - pad)) / pad) * 2.8;

		const finalAngle = Math.atan2(steerY, steerX);
		const maxTurn = (ant.state === "flee" ? 9.5 : 7.0) * dt;
		ant.angle += clamp(angleDiff(ant.angle, finalAngle), -maxTurn, maxTurn);

		const spd = ant.speed * speedMul;
		const targetVx = Math.cos(ant.angle) * spd;
		const targetVy = Math.sin(ant.angle) * spd;
		const blend = 1 - Math.exp(-10 * dt);
		ant.vx += (targetVx - ant.vx) * blend;
		ant.vy += (targetVy - ant.vy) * blend;

		ant.x = clamp(ant.x + ant.vx * dt, 14, this.worldW - 14);
		ant.y = clamp(ant.y + ant.vy * dt, 14, this.worldH - 14);
		this.resolveRockCollisions(ant, ant.size);

		const actualSpd = Math.hypot(ant.vx, ant.vy);
		ant.stridePhase += dt * actualSpd * 0.28;
	}

	// ---- Wolf Spider Predator AI ----
	private updateSpider(spider: SpiderEntity, dt: number): void {
		if (!spider.alive) return;
		spider.hitFlash = Math.max(0, spider.hitFlash - dt * 5);
		spider.biteCooldown = Math.max(0, spider.biteCooldown - dt);
		spider.lungeCooldown = Math.max(0, spider.lungeCooldown - dt);
		spider.stateTimer = Math.max(0, spider.stateTimer - dt);

		const distDen = Math.hypot(spider.x - this.spiderDen.x, spider.y - this.spiderDen.y);
		if (distDen < this.spiderDen.radius + 26 && spider.hp < spider.maxHp) {
			spider.hp = Math.min(spider.maxHp, spider.hp + 18 * dt);
		}

		// Count nearby hostile Major Soldiers for realistic self-preservation!
		let nearbySoldiers = 0;
		let closestSoldier: AntEntity | null = null;
		let closestSoldierD = 120;
		let closestPrey: AntEntity | null = null;
		let closestPreyD = 210;

		for (const ant of this.ants) {
			if (!ant.alive) continue;
			const d = Math.hypot(ant.x - spider.x, ant.y - spider.y);
			if (ant.caste === "soldier" && d < 120) {
				nearbySoldiers += 1;
				if (d < closestSoldierD) {
					closestSoldierD = d;
					closestSoldier = ant;
				}
			}
			// Never camp right inside the Anthill safe radius!
			const antFromNest = Math.hypot(ant.x - this.antNest.x, ant.y - this.antNest.y);
			if (antFromNest < this.antNest.radius + 78) continue;

			// Prefer isolated carrying workers/scouts over soldiers
			const effD = ant.carrying > 0 ? d * 0.72 : ant.caste === "soldier" ? d * 1.45 : d;
			if (d < 210 && effD < closestPreyD) {
				closestPreyD = effD;
				closestPrey = ant;
			}
		}

		const hpRatio = spider.hp / spider.maxHp;

		// Decide state cleanly
		if (spider.carryingPrey) {
			spider.state = "return";
		} else if (hpRatio < 0.42 || (nearbySoldiers >= 3 && hpRatio < 0.75)) {
			spider.state = "flee";
		} else if (spider.state === "flee" && hpRatio < 0.78) {
			spider.state = "flee";
		} else if (spider.state === "lunge" && spider.stateTimer > 0) {
			// Finish short pounce lunge
		} else if (closestPrey) {
			const prey = closestPrey as AntEntity;
			const d = Math.hypot(prey.x - spider.x, prey.y - spider.y);
			spider.targetAntId = prey.id;
			if (d < 92 && spider.lungeCooldown <= 0) {
				spider.state = "lunge";
				spider.stateTimer = 0.48;
				spider.lungeCooldown = 2.6;
			} else {
				spider.state = "stalk";
			}
		} else {
			spider.state = "patrol";
		}

		let desiredAngle = spider.angle;
		let speedMul = 1;

		if (spider.state === "return" || spider.state === "flee") {
			desiredAngle = Math.atan2(this.spiderDen.y - spider.y, this.spiderDen.x - spider.x);
			speedMul = spider.state === "flee" ? 1.24 : 0.94;
			if (spider.carryingPrey && distDen <= this.spiderDen.radius + 14) {
				spider.carryingPrey = false;
				spider.hp = Math.min(spider.maxHp, spider.hp + 26);
				spider.state = "patrol";
				this.emitParticles(this.spiderDen.x, this.spiderDen.y, "#c96b34", 7, 42);
			}
		} else if ((spider.state === "stalk" || spider.state === "lunge") && closestPrey) {
			const prey = closestPrey as AntEntity;
			desiredAngle = Math.atan2(prey.y - spider.y, prey.x - spider.x);
			speedMul = spider.state === "lunge" ? 1.72 : 1.06;
		} else {
			// Patrol mid-terrarium fringes around food sources (respecting anthill safe perimeter)
			const dPatrol = Math.hypot(spider.patrolX - spider.x, spider.patrolY - spider.y);
			if (dPatrol < 45 || spider.stateTimer <= 0) {
				spider.stateTimer = 3.5 + Math.random() * 3.5;
				// Sometimes ambush near a contested food patch
				const candidates = this.foods.filter(
					(f) =>
						f.totalAmount > 2 &&
						Math.hypot(f.x - this.antNest.x, f.y - this.antNest.y) > 190,
				);
				if (candidates.length > 0 && Math.random() < 0.6) {
					const pick = candidates[Math.floor(Math.random() * candidates.length)];
					const a = Math.random() * TAU;
					spider.patrolX = clamp(pick.x + Math.cos(a) * 65, 65, this.worldW - 65);
					spider.patrolY = clamp(pick.y + Math.sin(a) * 65, 65, this.worldH - 65);
				} else {
					spider.patrolX = clamp(
						this.worldW * 0.5 + (Math.random() - 0.5) * this.worldW * 0.58,
						75,
						this.worldW - 75,
					);
					spider.patrolY = clamp(
						this.worldH * 0.5 + (Math.random() - 0.5) * this.worldH * 0.62,
						75,
						this.worldH - 75,
					);
				}
			}
			desiredAngle = Math.atan2(spider.patrolY - spider.y, spider.patrolX - spider.x);
			speedMul = 0.85;
		}

		// Steering + rock avoidance + strict anthill safe zone repulsion
		let steerX = Math.cos(desiredAngle);
		let steerY = Math.sin(desiredAngle);

		const rockAvoid = this.rockAvoidanceVector(spider.x, spider.y, spider.size);
		steerX += rockAvoid.x * 1.1;
		steerY += rockAvoid.y * 1.1;

		const distNest = Math.hypot(spider.x - this.antNest.x, spider.y - this.antNest.y);
		const nestSafe = this.antNest.radius + 95;
		if (distNest < nestSafe) {
			const push = ((nestSafe - distNest) / nestSafe) * 4.0;
			steerX += ((spider.x - this.antNest.x) / (distNest || 1)) * push;
			steerY += ((spider.y - this.antNest.y) / (distNest || 1)) * push;
		}

		// Keep spiders spaced from each other
		for (const other of this.spiders) {
			if (other.id === spider.id || !other.alive) continue;
			const dx = spider.x - other.x;
			const dy = spider.y - other.y;
			const d = Math.hypot(dx, dy) || 1;
			if (d < 90) {
				steerX += (dx / d) * ((90 - d) / 90) * 1.6;
				steerY += (dy / d) * ((90 - d) / 90) * 1.6;
			}
		}

		const finalAngle = Math.atan2(steerY, steerX);
		const maxTurn = (spider.state === "lunge" ? 8.5 : 5.4) * dt;
		spider.angle += clamp(angleDiff(spider.angle, finalAngle), -maxTurn, maxTurn);

		const spd = spider.speed * speedMul;
		const blend = 1 - Math.exp(-8.5 * dt);
		spider.vx += (Math.cos(spider.angle) * spd - spider.vx) * blend;
		spider.vy += (Math.sin(spider.angle) * spd - spider.vy) * blend;

		spider.x = clamp(spider.x + spider.vx * dt, 22, this.worldW - 22);
		spider.y = clamp(spider.y + spider.vy * dt, 22, this.worldH - 22);
		this.resolveRockCollisions(spider, spider.size * 0.85);

		const actualSpd = Math.hypot(spider.vx, spider.vy);
		spider.stridePhase += dt * actualSpd * 0.19;

		// Spider bite / strike check
		if (spider.biteCooldown <= 0 && !spider.carryingPrey && distNest > this.antNest.radius + 62) {
			const victim = closestPrey ?? closestSoldier;
			if (victim) {
				const d = Math.hypot(victim.x - spider.x, victim.y - spider.y);
				if (d <= spider.size + victim.size + 4) {
					spider.biteCooldown = 0.85;
					const dmg = 22;
					victim.hp -= dmg;
					victim.hitFlash = 1;
					// Strong alarm pheromone bursts when an ant is bitten — summons Soldiers!
					this.depositPheromone(this.pheromones.alarm, victim.x, victim.y, 1.2, 3);
					this.emitParticles(victim.x, victim.y, "#e0584c", 6, 60);
					if (victim.hp <= 0) {
						victim.alive = false;
						this.antsLost += 1;
						spider.carryingPrey = true;
						spider.preyColor = victim.caste === "soldier" ? "#5c2416" : "#a85227";
						spider.state = "return";
						this.setEvent("Wolf Spider ambushed a forager · Soldiers rallying!", 2.4);
					}
				}
			}
		}
	}

	private killSpider(spider: SpiderEntity): void {
		spider.alive = false;
		this.spidersSlain += 1;
		this.emitParticles(spider.x, spider.y, "#d97a54", 18, 95);
		// Turn defeated spider into a rich high-value carcass feast for the colony!
		const carcass = this.createFoodPatch("carcass", spider.x, spider.y, 12);
		this.foods.push(carcass);
		this.depositPheromone(this.pheromones.food, spider.x, spider.y, 1.3, 3);
		this.setEvent("Major Soldiers defeated a Wolf Spider! Colony harvesting feast", 3.4);
		this.spiderRespawnTimer = 14 + Math.random() * 6;
	}

	private tryQueueBrood(): void {
		const totalPlanned = this.ants.length + this.brood.length;
		while (this.colonyFood >= 6 && totalPlanned + this.brood.length < MAX_ANTS) {
			this.colonyFood -= 6;
			// Maintain healthy caste ratios (~64% workers, ~16% scouts, ~20% soldiers)
			const soldiers = this.ants.filter((a) => a.caste === "soldier").length;
			const scouts = this.ants.filter((a) => a.caste === "scout").length;
			let caste: AntCaste = "worker";
			if (soldiers < Math.max(5, Math.floor(this.ants.length * 0.22))) {
				caste = "soldier";
			} else if (scouts < Math.max(4, Math.floor(this.ants.length * 0.16))) {
				caste = "scout";
			}
			this.brood.push({
				timer: 2.4 + Math.random() * 1.4,
				maxTimer: 3.8,
				caste,
				angle: Math.random() * TAU,
				dist: 12 + Math.random() * 16,
			});
			break;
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

		// 1. Diffuse & evaporate pheromone channels (~15 Hz for silky smooth organic ribbons + low CPU!)
		this.diffuseAcc += dt;
		if (this.diffuseAcc >= 1 / 15) {
			this.diffuseAcc = 0;
			this.diffuseChannel(this.pheromones.food, 0.974, 0.18);
			this.diffuseChannel(this.pheromones.home, 0.96, 0.22);
			this.diffuseChannel(this.pheromones.alarm, 0.915, 0.28);
			// Continuous faint nest anchor scent
			this.depositPheromone(this.pheromones.home, this.antNest.x, this.antNest.y, 0.28, 3);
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

		// 3. Update Spiders & Respawn Ecosystem
		for (let i = this.spiders.length - 1; i >= 0; i -= 1) {
			const sp = this.spiders[i];
			if (!sp.alive) {
				this.spiders.splice(i, 1);
				continue;
			}
			this.updateSpider(sp, dt);
		}

		const desiredSpiders = this.ants.length >= 46 ? 3 : 2;
		if (this.spiders.length < desiredSpiders) {
			this.spiderRespawnTimer -= dt;
			if (this.spiderRespawnTimer <= 0) {
				this.spawnSpider();
				this.spiderRespawnTimer = 14;
			}
		}

		// Safeguard: Queen always lays emergency worker egg if colony drops very low
		if (this.ants.length + this.brood.length < 10) {
			this.brood.push({
				timer: 1.5,
				maxTimer: 1.5,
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
				this.emitParticles(this.antNest.x, this.antNest.y, "#f2d6a2", 4, 28);
			}
		}

		// 5. Remove depleted food patches & naturally bloom fresh ones
		for (let i = this.foods.length - 1; i >= 0; i -= 1) {
			const f = this.foods[i];
			f.crumbs = f.crumbs.filter((c) => c.amount > 0.05);
			if (f.crumbs.length === 0 || f.totalAmount <= 0.05) {
				this.foods.splice(i, 1);
			}
		}

		this.foodRegenTimer -= dt;
		if (this.foods.length < 4 && this.foodRegenTimer <= 0) {
			const pool: readonly FoodKind[] = ["berry", "honeydew", "seeds"];
			const kind = pool[Math.floor(Math.random() * pool.length)];
			this.spawnNaturalFoodPatch(kind, this.foods.length === 0);
			this.foodRegenTimer = 5.5;
		}

		// 6. Update Particles
		for (let i = this.particles.length - 1; i >= 0; i -= 1) {
			const pt = this.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			const drag = Math.exp(-4.5 * dt);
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
