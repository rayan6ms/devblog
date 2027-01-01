import { type BladePos } from "./renderer";
import {
	BASE_MAX_HP,
	SKILL_DEFS,
	buildDraftChoices,
	getArcBoltStats,
	getAstralMagnetStats,
	getBlightFlaskStats,
	getFocusLensStats,
	getFrostNovaStats,
	getPhantomDaggersStats,
	getSolarBladesStats,
	getStormCoilStats,
	getSwiftBootsStats,
	getVitalHeartStats,
	xpRequiredForLevel,
} from "./skills";
import { EnemySpatialHash } from "./spatialHash";
import {
	type DraftChoice,
	type EnemyKind,
	type EnemyState,
	type FloatingText,
	type GamePhase,
	type GroundPool,
	type HudSnapshot,
	type LightningBolt,
	type NovaWave,
	type Particle,
	type PlayerState,
	type Projectile,
	type ScorchMark,
	type SkillId,
	TAU,
	type Vec2,
	type WorldPickup,
	type XpGem,
	clamp,
} from "./types";

export const MAX_DT = 0.05;
export const SPATIAL_CELL = 36;
export const MAX_ENEMIES = 115;
export const MAX_PARTICLES = 220;
export const MAX_SCORCHES = 48;
export const MAX_TEXTS = 60;
export const MAX_GEMS = 150;
export const BOSS_INTERVALS = [75, 155, 230, 300] as const;

export type SimInput = {
	moveX: number;
	moveY: number;
};

export type SimViewport = {
	width: number;
	height: number;
};

export type SimCallbacks = {
	onBestScore?: (score: number) => void;
	onBoltSound?: () => void;
	onBossHornSound?: () => void;
	onChestSound?: () => void;
	onGemSound?: () => void;
	onHurtSound?: () => void;
	onLevelUpSound?: () => void;
	onLightningSound?: () => void;
	onNovaSound?: () => void;
	onPhaseChange?: () => void;
};

export type SimState = {
	phase: GamePhase;
	elapsed: number;
	clock: number;
	endless: boolean;
	victoryTriggered: boolean;
	player: PlayerState;
	skills: Partial<Record<SkillId, number>>;
	draftChoices: DraftChoice[];
	pendingLevelUps: number;
	enemies: EnemyState[];
	projectiles: Projectile[];
	pools: GroundPool[];
	lightnings: LightningBolt[];
	novas: NovaWave[];
	gems: XpGem[];
	pickups: WorldPickup[];
	particles: Particle[];
	scorches: ScorchMark[];
	texts: FloatingText[];
	// Weapon timers
	boltTimer: number;
	stormTimer: number;
	novaTimer: number;
	flaskTimer: number;
	daggerTimer: number;
	bladeAngle: number;
	// Wave director
	spawnAcc: number;
	ringTimer: number;
	nextBossIdx: number;
	nextEndlessBossAt: number;
	// Camera & screen shake
	camX: number;
	camY: number;
	shakeTime: number;
	shakeMag: number;
	// IDs & banner
	nextId: number;
	bestScore: number;
	banner: string | null;
	bannerTimer: number;
};

export function waveTitleForTime(elapsed: number): string {
	if (elapsed < 45) return "Wave 1 · First Swarm";
	if (elapsed < 105) return "Wave 2 · Pack Hunt";
	if (elapsed < 180) return "Wave 3 · Cult & Iron";
	if (elapsed < 300) return "Wave 4 · Abyssal Tide";
	return "Endless Onslaught";
}

export function createInitialSim(bestScore: number, phase: GamePhase): SimState {
	return {
		phase,
		elapsed: 0,
		clock: 0,
		endless: false,
		victoryTriggered: false,
		player: {
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			facingAngle: 0,
			facingX: 1,
			leanAngle: 0,
			stepDustAcc: 0,
			radius: 15,
			hp: BASE_MAX_HP,
			maxHp: BASE_MAX_HP,
			invulnTimer: 0,
			hurtFlash: 0,
			walkCycle: 0,
			xp: 0,
			xpToNext: xpRequiredForLevel(1),
			level: 1,
			kills: 0,
			score: 0,
			regenAcc: 0,
		},
		skills: { arcBolt: 1 },
		draftChoices: [],
		pendingLevelUps: 0,
		enemies: [],
		projectiles: [],
		pools: [],
		lightnings: [],
		novas: [],
		gems: [],
		pickups: [],
		particles: [],
		scorches: [],
		texts: [],
		boltTimer: 0.25,
		stormTimer: 0.8,
		novaTimer: 1.2,
		flaskTimer: 1.0,
		daggerTimer: 0.6,
		bladeAngle: 0,
		spawnAcc: 0,
		ringTimer: 48,
		nextBossIdx: 0,
		nextEndlessBossAt: 360,
		camX: -320,
		camY: -220,
		shakeTime: 0,
		shakeMag: 0,
		nextId: 1,
		bestScore,
		banner: null,
		bannerTimer: 0,
	};
}

function projectileHasHit(proj: Projectile, enemyId: number): boolean {
	const c = proj.hitCount;
	if (c === 0) return false;
	if (proj.hitId0 === enemyId) return true;
	if (c >= 2 && proj.hitId1 === enemyId) return true;
	if (c >= 3 && proj.hitId2 === enemyId) return true;
	if (c > 3 && proj.extraHitIds !== undefined) return proj.extraHitIds.has(enemyId);
	return false;
}

function projectileMarkHit(proj: Projectile, enemyId: number): void {
	const c = proj.hitCount;
	if (c === 0) {
		proj.hitId0 = enemyId;
	} else if (c === 1) {
		proj.hitId1 = enemyId;
	} else if (c === 2) {
		proj.hitId2 = enemyId;
	} else {
		if (!proj.extraHitIds) proj.extraHitIds = new Set();
		proj.extraHitIds.add(enemyId);
	}
	proj.hitCount = c + 1;
}

/**
 * High-performance, scalable Vampire Survivors simulation engine.
 * Preserves 100% behavioral & visual parity while eliminating O(N^2) loops,
 * per-frame Map/Set/array allocations, and splice/shift churn.
 */
export class SurvivalSimEngine {
	state: SimState;
	readonly spatial = new EnemySpatialHash(SPATIAL_CELL);
	/** Preallocated reusable buffer for orbiting Solar Blade positions (shared with renderer). */
	readonly blades: BladePos[] = [];

	/** Reusable scratch buffers & pools to avoid per-frame GC allocations. */
	private readonly stormScratch: EnemyState[] = [];
	private readonly flaskScratch: EnemyState[] = [];
	private readonly stormHitSet = new Set<number>();
	private sepXBuf = new Float32Array(256);
	private sepYBuf = new Float32Array(256);

	private readonly particlePool: Particle[] = [];
	private readonly textPool: FloatingText[] = [];
	private readonly scorchPool: ScorchMark[] = [];
	private readonly projectilePool: Projectile[] = [];
	private readonly gemPool: XpGem[] = [];

	private particleEvictIdx = 0;
	private textEvictIdx = 0;
	private scorchEvictIdx = 0;

	/** Cached per-tick derived stats (avoids allocating stat objects inside hot damage loops). */
	private focusDmgMult = 1;
	private focusCritChance = 0.06;

	constructor(bestScore = 0, phase: GamePhase = "intro") {
		this.state = createInitialSim(bestScore, phase);
		this.syncDerivedSkillStats();
	}

	private syncDerivedSkillStats(): void {
		const focus = getFocusLensStats(this.state.skills.focusLens ?? 0);
		this.focusDmgMult = focus.dmgMult;
		this.focusCritChance = focus.critChance;
	}

	showBanner(text: string, duration = 2.2): void {
		this.state.banner = text;
		this.state.bannerTimer = duration;
	}

	snapshotHud(): HudSnapshot {
		const s = this.state;
		let activeBoss = this.spatial.activeBoss;
		if (activeBoss && activeBoss.hp <= 0) activeBoss = null;
		if (!activeBoss && s.enemies.length > 0) {
			for (let i = 0; i < s.enemies.length; i += 1) {
				const e = s.enemies[i];
				if (e.kind === "boss" && e.hp > 0) {
					activeBoss = e;
					break;
				}
			}
		}
		return {
			phase: s.phase,
			elapsed: s.elapsed,
			level: s.player.level,
			xp: s.player.xp,
			xpToNext: s.player.xpToNext,
			hp: Math.ceil(s.player.hp),
			maxHp: s.player.maxHp,
			kills: s.player.kills,
			score: s.player.score,
			bestScore: s.bestScore,
			waveLabel: waveTitleForTime(s.elapsed),
			bossHp: activeBoss ? Math.ceil(activeBoss.hp) : 0,
			bossMaxHp: activeBoss ? activeBoss.maxHp : 0,
			bossName: activeBoss ? "Dread Warden" : null,
			skills: { ...s.skills },
			draftChoices: s.draftChoices,
			banner: s.banner,
			endless: s.endless,
		};
	}

	startNewRun(viewport: SimViewport): void {
		const next = createInitialSim(this.state.bestScore, "playing");
		next.camX = -viewport.width * 0.5;
		next.camY = -viewport.height * 0.5;

		// Opening welcoming ring so action starts cleanly without boxing the player in
		const openCount = 6;
		const openRadius = clamp(Math.min(viewport.width, viewport.height) * 0.48, 210, 290);
		for (let i = 0; i < openCount; i += 1) {
			const a = (i / openCount) * TAU + (Math.random() - 0.5) * 0.25;
			const kind: EnemyKind = i % 3 === 0 ? "ghoul" : "swarmer";
			next.enemies.push({
				id: next.nextId++,
				kind,
				x: Math.cos(a) * openRadius,
				y: Math.sin(a) * openRadius,
				vx: 0,
				vy: 0,
				kbX: 0,
				kbY: 0,
				radius: kind === "ghoul" ? 14 : 11,
				hp: kind === "ghoul" ? 24 : 12,
				maxHp: kind === "ghoul" ? 24 : 12,
				speed: kind === "ghoul" ? 66 : 88,
				damage: kind === "ghoul" ? 11 : 7,
				xpValue: kind === "ghoul" ? 2 : 1,
				elite: false,
				hitFlash: 0,
				chillTimer: 0,
				animPhase: Math.random() * TAU,
				actionTimer: 2,
				telegraphTimer: 0,
				dashDirX: 0,
				dashDirY: 0,
				dashTime: 0,
				bladeCooldown: 0,
				poolCooldown: 0,
			});
		}

		this.state = next;
		this.blades.length = 0;
		this.particleEvictIdx = 0;
		this.textEvictIdx = 0;
		this.scorchEvictIdx = 0;
		this.spatial.clear();
		this.syncDerivedSkillStats();
		this.showBanner("Wave 1 · First Swarm", 2.0);
	}

	openNextDraftOrResume(callbacks: SimCallbacks = {}): void {
		const s = this.state;
		if (s.pendingLevelUps > 0) {
			const choices = buildDraftChoices(s.skills, s.player.level);
			if (choices.length > 0) {
				s.pendingLevelUps -= 1;
				s.draftChoices = choices;
				s.phase = "levelUp";
				callbacks.onLevelUpSound?.();
				callbacks.onPhaseChange?.();
				return;
			}
			// All skills maxed: grant bonus heal + score!
			s.pendingLevelUps = 0;
			s.player.hp = Math.min(s.player.maxHp, s.player.hp + 25);
			s.player.score += 250;
			this.showBanner("Max Mastery · +25 HP & +250 Score!", 2.0);
		}
		s.draftChoices = [];
		s.phase = "playing";
		callbacks.onPhaseChange?.();
	}

	selectDraftChoice(choice: DraftChoice, callbacks: SimCallbacks = {}): void {
		const s = this.state;
		if (s.phase !== "levelUp") return;

		const prev = s.skills[choice.id] ?? 0;
		const next = Math.min(SKILL_DEFS[choice.id].maxLevel, prev + 1);
		s.skills[choice.id] = next;

		if (choice.id === "vitalHeart") {
			const stats = getVitalHeartStats(next);
			s.player.maxHp = stats.maxHp;
			s.player.hp = Math.min(s.player.maxHp, s.player.hp + stats.instantHeal);
		}

		this.syncDerivedSkillStats();
		this.showBanner(`${SKILL_DEFS[choice.id].name} Lv ${next}${next === 5 ? " · MAX!" : ""}`, 1.8);
		this.openNextDraftOrResume(callbacks);
	}

	computeBlades(): BladePos[] {
		const s = this.state;
		const lv = s.skills.solarBlades ?? 0;
		if (lv <= 0) {
			this.blades.length = 0;
			return this.blades;
		}
		const stats = getSolarBladesStats(lv);
		const count = stats.count;
		while (this.blades.length < count) {
			this.blades.push({ x: 0, y: 0, angle: 0 });
		}
		this.blades.length = count;
		const px = s.player.x;
		const py = s.player.y;
		const baseAngle = s.bladeAngle;
		const radius = stats.radius;
		const stepAng = TAU / count;
		for (let i = 0; i < count; i += 1) {
			const a = baseAngle + i * stepAng;
			const slot = this.blades[i];
			slot.x = px + Math.cos(a) * radius;
			slot.y = py + Math.sin(a) * radius;
			slot.angle = a;
		}
		return this.blades;
	}

	private pushParticle(
		x: number,
		y: number,
		vx: number,
		vy: number,
		radius: number,
		color: string,
		life: number,
		maxLife: number,
	): void {
		const particles = this.state.particles;
		if (particles.length >= MAX_PARTICLES) {
			const idx = this.particleEvictIdx % particles.length;
			this.particleEvictIdx = (idx + 1) % MAX_PARTICLES;
			const pt = particles[idx];
			pt.x = x;
			pt.y = y;
			pt.vx = vx;
			pt.vy = vy;
			pt.radius = radius;
			pt.color = color;
			pt.life = life;
			pt.maxLife = maxLife;
			return;
		}
		const pt = this.particlePool.pop();
		if (pt) {
			pt.x = x;
			pt.y = y;
			pt.vx = vx;
			pt.vy = vy;
			pt.radius = radius;
			pt.color = color;
			pt.life = life;
			pt.maxLife = maxLife;
			particles.push(pt);
		} else {
			particles.push({ x, y, vx, vy, radius, color, life, maxLife });
		}
	}

	spawnParticles(x: number, y: number, color: string, count: number, speed = 110): void {
		for (let i = 0; i < count; i += 1) {
			const a = Math.random() * TAU;
			const spd = (0.35 + Math.random() * 0.9) * speed;
			this.pushParticle(
				x,
				y,
				Math.cos(a) * spd,
				Math.sin(a) * spd,
				2 + Math.random() * 2.6,
				color,
				0.22 + Math.random() * 0.26,
				0.48,
			);
		}
	}

	private addText(x: number, y: number, text: string, color: string, crit = false): void {
		const texts = this.state.texts;
		const tx = x + (Math.random() - 0.5) * 14;
		const ty = y - 10;
		const vy = crit ? -46 : -34;
		const life = crit ? 0.65 : 0.48;
		if (texts.length >= MAX_TEXTS) {
			const idx = this.textEvictIdx % texts.length;
			this.textEvictIdx = (idx + 1) % MAX_TEXTS;
			const ft = texts[idx];
			ft.x = tx;
			ft.y = ty;
			ft.vy = vy;
			ft.text = text;
			ft.color = color;
			ft.crit = crit;
			ft.life = life;
			ft.maxLife = life;
			return;
		}
		const ft = this.textPool.pop();
		if (ft) {
			ft.x = tx;
			ft.y = ty;
			ft.vy = vy;
			ft.text = text;
			ft.color = color;
			ft.crit = crit;
			ft.life = life;
			ft.maxLife = life;
			texts.push(ft);
		} else {
			texts.push({ x: tx, y: ty, vy, text, color, crit, life, maxLife: life });
		}
	}

	private pushScorch(x: number, y: number, radius: number, color: string): void {
		const scorches = this.state.scorches;
		if (scorches.length >= MAX_SCORCHES) {
			const idx = this.scorchEvictIdx % scorches.length;
			this.scorchEvictIdx = (idx + 1) % MAX_SCORCHES;
			const sc = scorches[idx];
			sc.x = x;
			sc.y = y;
			sc.radius = radius;
			sc.color = color;
			sc.life = 9.5;
			sc.maxLife = 9.5;
			return;
		}
		const sc = this.scorchPool.pop();
		if (sc) {
			sc.x = x;
			sc.y = y;
			sc.radius = radius;
			sc.color = color;
			sc.life = 9.5;
			sc.maxLife = 9.5;
			scorches.push(sc);
		} else {
			scorches.push({ x, y, radius, color, life: 9.5, maxLife: 9.5 });
		}
	}

	private allocProjectile(
		fromPlayer: boolean,
		kind: Projectile["kind"],
		x: number,
		y: number,
		vx: number,
		vy: number,
		radius: number,
		damage: number,
		pierce: number,
		knockback: number,
		color: string,
		life: number,
		poolRadius?: number,
		poolDuration?: number,
		poolDps?: number,
	): void {
		const s = this.state;
		const proj = this.projectilePool.pop();
		if (proj) {
			proj.id = s.nextId++;
			proj.fromPlayer = fromPlayer;
			proj.kind = kind;
			proj.x = x;
			proj.y = y;
			proj.vx = vx;
			proj.vy = vy;
			proj.radius = radius;
			proj.damage = damage;
			proj.pierce = pierce;
			proj.knockback = knockback;
			proj.color = color;
			proj.life = life;
			proj.maxLife = life;
			proj.hitCount = 0;
			proj.hitId0 = 0;
			proj.hitId1 = 0;
			proj.hitId2 = 0;
			if (proj.extraHitIds) proj.extraHitIds.clear();
			proj.poolRadius = poolRadius;
			proj.poolDuration = poolDuration;
			proj.poolDps = poolDps;
			s.projectiles.push(proj);
		} else {
			s.projectiles.push({
				id: s.nextId++,
				fromPlayer,
				kind,
				x,
				y,
				vx,
				vy,
				radius,
				damage,
				pierce,
				knockback,
				color,
				life,
				maxLife: life,
				hitCount: 0,
				hitId0: 0,
				hitId1: 0,
				hitId2: 0,
				poolRadius,
				poolDuration,
				poolDps,
			});
		}
	}

	private addShake(mag: number, duration = 0.14): void {
		const s = this.state;
		s.shakeMag = Math.max(s.shakeMag, mag);
		s.shakeTime = Math.max(s.shakeTime, duration);
	}

	private dropXpGem(x: number, y: number, value: number): void {
		const s = this.state;
		const tier: 1 | 2 | 3 = value >= 12 ? 3 : value >= 4 ? 2 : 1;
		const gem = this.gemPool.pop();
		if (gem) {
			gem.id = s.nextId++;
			gem.x = x;
			gem.y = y;
			gem.value = value;
			gem.tier = tier;
			gem.magnetized = false;
			gem.age = 0;
			s.gems.push(gem);
		} else {
			s.gems.push({
				id: s.nextId++,
				x,
				y,
				value,
				tier,
				magnetized: false,
				age: 0,
			});
		}

		// Smart gem merging if too many gems accumulate on the floor (O(1) swap-remove)
		if (s.gems.length > MAX_GEMS) {
			let mergeIdx = -1;
			let farthestD2 = -1;
			const px = s.player.x;
			const py = s.player.y;
			const lastIdx = s.gems.length - 1;
			for (let i = 0; i < lastIdx; i += 1) {
				const g = s.gems[i];
				if (g.magnetized) continue;
				const dx = g.x - px;
				const dy = g.y - py;
				const d2 = dx * dx + dy * dy;
				if (d2 > farthestD2) {
					farthestD2 = d2;
					mergeIdx = i;
				}
			}
			if (mergeIdx >= 0) {
				const removed = s.gems[mergeIdx];
				s.gems[mergeIdx] = s.gems[lastIdx];
				s.gems.pop();
				// Absorb value into nearest remaining gem
				let best: XpGem | null = null;
				let bestD2 = Infinity;
				const rx = removed.x;
				const ry = removed.y;
				for (let i = 0; i < s.gems.length; i += 1) {
					const g = s.gems[i];
					const dx = g.x - rx;
					const dy = g.y - ry;
					const d2 = dx * dx + dy * dy;
					if (d2 < bestD2) {
						bestD2 = d2;
						best = g;
					}
				}
				if (best) {
					best.value += removed.value;
					best.tier = best.value >= 12 ? 3 : best.value >= 4 ? 2 : 1;
				}
				this.gemPool.push(removed);
			}
		}
	}

	spawnEnemyAt(kind: EnemyKind, x: number, y: number, elite = false): void {
		const s = this.state;
		if (kind !== "boss" && s.enemies.length >= MAX_ENEMIES) return;

		const timeScale = 1 + s.elapsed / 88;
		const eliteMult = elite ? 2.1 : 1;

		let baseHp = 24;
		let speed = 66;
		let radius = 14;
		let damage = 11;
		let xpValue = 2;

		if (kind === "swarmer") {
			baseHp = 12;
			speed = 88;
			radius = 11;
			damage = 7;
			xpValue = 1;
		} else if (kind === "ghoul") {
			baseHp = 24;
			speed = 66;
			radius = 14;
			damage = 11;
			xpValue = 2;
		} else if (kind === "charger") {
			baseHp = 36;
			speed = 82;
			radius = 15;
			damage = 15;
			xpValue = 4;
		} else if (kind === "spitter") {
			baseHp = 26;
			speed = 62;
			radius = 14;
			damage = 11;
			xpValue = 4;
		} else if (kind === "golem") {
			baseHp = 88;
			speed = 52;
			radius = 20;
			damage = 18;
			xpValue = 7;
		} else if (kind === "boss") {
			baseHp = 340 * (1 + s.elapsed / 78);
			speed = 74;
			radius = 30;
			damage = 22;
			xpValue = 26;
		}

		const maxHp = Math.round(kind === "boss" ? baseHp : baseHp * timeScale * eliteMult);
		s.enemies.push({
			id: s.nextId++,
			kind,
			x,
			y,
			vx: 0,
			vy: 0,
			kbX: 0,
			kbY: 0,
			radius: elite ? radius * 1.22 : radius,
			hp: maxHp,
			maxHp,
			speed: speed * (1 + Math.min(0.22, s.elapsed / 520)),
			damage: Math.round(damage * (1 + s.elapsed / 250)),
			xpValue: elite ? xpValue * 3 : xpValue,
			elite,
			hitFlash: 0,
			chillTimer: 0,
			animPhase: Math.random() * TAU,
			actionTimer: kind === "boss" ? 2.4 : 1.5 + Math.random() * 1.5,
			telegraphTimer: 0,
			dashDirX: 0,
			dashDirY: 0,
			dashTime: 0,
			bladeCooldown: 0,
			poolCooldown: 0,
		});
	}

	private spawnOutsideViewport(kind: EnemyKind, vp: SimViewport, elite = false): void {
		const s = this.state;
		const halfW = Math.min(vp.width * 0.5 + 36, 490);
		const halfH = Math.min(vp.height * 0.5 + 36, 390);
		const edge = Math.floor(Math.random() * 4);
		let ex = s.player.x;
		let ey = s.player.y;
		if (edge === 0) {
			ex += (Math.random() * 2 - 1) * halfW;
			ey -= halfH;
		} else if (edge === 1) {
			ex += halfW;
			ey += (Math.random() * 2 - 1) * halfH;
		} else if (edge === 2) {
			ex += (Math.random() * 2 - 1) * halfW;
			ey += halfH;
		} else {
			ex -= halfW;
			ey += (Math.random() * 2 - 1) * halfH;
		}
		this.spawnEnemyAt(kind, ex, ey, elite);
	}

	private damageEnemy(
		enemy: EnemyState,
		rawDamage: number,
		kbX: number,
		kbY: number,
		allowCrit: boolean,
		callbacks: SimCallbacks,
	): void {
		const s = this.state;
		if (enemy.hp <= 0) return;

		const isCrit = allowCrit && Math.random() < this.focusCritChance;
		const finalDmg = Math.max(1, Math.round(rawDamage * this.focusDmgMult * (isCrit ? 1.8 : 1)));

		enemy.hp -= finalDmg;
		enemy.hitFlash = 0.1;

		const kbResist = enemy.kind === "boss" ? 0.06 : enemy.kind === "golem" ? 0.22 : 1;
		enemy.kbX += kbX * kbResist;
		enemy.kbY += kbY * kbResist;

		this.addText(
			enemy.x,
			enemy.y - enemy.radius * 0.6,
			`${finalDmg}`,
			isCrit ? "#fde047" : "#f8fafc",
			isCrit,
		);

		if (enemy.hp <= 0) {
			s.player.kills += 1;
			const pts =
				enemy.kind === "boss" ? 800 : enemy.elite ? 140 : enemy.kind === "golem" ? 60 : 20;
			s.player.score += pts;
			if (s.player.score > s.bestScore) {
				s.bestScore = s.player.score;
				callbacks.onBestScore?.(s.bestScore);
			}

			const deathColor =
				enemy.kind === "boss"
					? "#d9485b"
					: enemy.kind === "spitter"
						? "#62c96b"
						: enemy.kind === "charger"
							? "#d97a38"
							: enemy.kind === "golem"
								? "#e5b85c"
								: enemy.kind === "ghoul"
									? "#d8d1c2"
									: "#b83649";
			this.spawnParticles(
				enemy.x,
				enemy.y,
				deathColor,
				enemy.kind === "boss" ? 32 : enemy.elite ? 14 : 7,
				enemy.kind === "boss" ? 210 : 120,
			);

			// Subtle charred/crimson ground mark on the flagstones
			this.pushScorch(
				enemy.x,
				enemy.y + enemy.radius * 0.55,
				enemy.kind === "boss" ? 24 : enemy.kind === "golem" ? 15 : 9,
				enemy.kind === "spitter" ? "#1d3826" : "#24111a",
			);

			this.dropXpGem(enemy.x, enemy.y, enemy.xpValue);

			// Guaranteed Golden Chest from Bosses & Elites!
			if (enemy.kind === "boss" || enemy.elite) {
				s.pickups.push({
					id: s.nextId++,
					x: enemy.x + 12,
					y: enemy.y,
					kind: "chest",
					age: 0,
				});
				this.addShake(enemy.kind === "boss" ? 9 : 4, 0.22);

				// Defeating the 5:00 Overlord triggers Victory (with Endless option!)
				if (enemy.kind === "boss" && s.elapsed >= 295 && !s.victoryTriggered) {
					s.victoryTriggered = true;
					s.phase = "victory";
					callbacks.onChestSound?.();
					callbacks.onPhaseChange?.();
				}
			} else if (Math.random() < 0.016) {
				s.pickups.push({
					id: s.nextId++,
					x: enemy.x,
					y: enemy.y,
					kind: Math.random() < 0.75 ? "heart" : "magnet",
					age: 0,
				});
			}
		}
	}

	step(dt: number, input: SimInput, vp: SimViewport, callbacks: SimCallbacks = {}): void {
		const s = this.state;
		s.clock += dt;

		if (s.bannerTimer > 0) {
			s.bannerTimer = Math.max(0, s.bannerTimer - dt);
			if (s.bannerTimer === 0) s.banner = null;
		}

		if (s.shakeTime > 0) {
			s.shakeTime = Math.max(0, s.shakeTime - dt);
			if (s.shakeTime === 0) s.shakeMag = 0;
		}

		if (s.phase !== "playing") {
			this.computeBlades();
			return;
		}

		this.syncDerivedSkillStats();
		s.elapsed += dt;
		const p = s.player;
		p.invulnTimer = Math.max(0, p.invulnTimer - dt);
		p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3.5);

		// Passive HP regen from Vital Heart
		const heartStats = getVitalHeartStats(s.skills.vitalHeart ?? 0);
		if (heartStats.regenPerSec > 0 && p.hp < p.maxHp) {
			p.hp = Math.min(p.maxHp, p.hp + heartStats.regenPerSec * dt);
		}

		// 1. Player Movement
		let moveX = input.moveX;
		let moveY = input.moveY;
		const mag = Math.hypot(moveX, moveY);
		if (mag > 1) {
			moveX /= mag;
			moveY /= mag;
		}

		const moveSpeed = getSwiftBootsStats(s.skills.swiftBoots ?? 0).moveSpeed;
		const targetVx = moveX * moveSpeed;
		const targetVy = moveY * moveSpeed;
		const accelRate = mag > 0.05 ? 21 : 25;
		const velBlend = 1 - Math.exp(-dt * accelRate);
		p.vx += (targetVx - p.vx) * velBlend;
		p.vy += (targetVy - p.vy) * velBlend;
		if (mag <= 0.05 && p.vx * p.vx + p.vy * p.vy < 9) {
			p.vx = 0;
			p.vy = 0;
		}

		p.x += p.vx * dt;
		p.y += p.vy * dt;

		const curSpeed = Math.hypot(p.vx, p.vy);
		if (mag > 0.08) {
			p.facingAngle = Math.atan2(moveY, moveX);
			if (Math.abs(moveX) > 0.12) {
				p.facingX = moveX < 0 ? -1 : 1;
			}
		} else if (curSpeed > 18) {
			p.facingAngle = Math.atan2(p.vy, p.vx);
		}

		const invMoveSpeed = 1 / Math.max(1, moveSpeed);
		const targetLean = clamp(p.vx * invMoveSpeed, -1, 1) * 0.075;
		p.leanAngle += (targetLean - p.leanAngle) * (1 - Math.exp(-dt * 14));

		if (curSpeed > 16) {
			const speedRatio = clamp(curSpeed * invMoveSpeed, 0.25, 1.35);
			p.walkCycle += dt * 11.5 * speedRatio;
			p.stepDustAcc += dt * speedRatio;
			if (p.stepDustAcc >= 0.24) {
				p.stepDustAcc = 0;
				this.pushParticle(
					p.x - (p.vx / curSpeed) * 6 + (Math.random() - 0.5) * 6,
					p.y + p.radius * 0.85,
					-p.vx * 0.12 + (Math.random() - 0.5) * 18,
					-p.vy * 0.12 - 8 - Math.random() * 10,
					1.8,
					"#5b556b",
					0.24,
					0.24,
				);
			}
		} else {
			p.stepDustAcc = 0;
		}

		// Smooth spring-damped camera follow with subtle directional lead
		const leadX = p.vx * invMoveSpeed * 16;
		const leadY = p.vy * invMoveSpeed * 11;
		const targetCamX = p.x + leadX - vp.width * 0.5;
		const targetCamY = p.y + leadY - vp.height * 0.5;
		const camBlend = 1 - Math.exp(-dt * 10.5);
		s.camX += (targetCamX - s.camX) * camBlend;
		s.camY += (targetCamY - s.camY) * camBlend;

		// 2. Wave Director: fair opening ramp -> escalating mixed packs, Swarm Rings & Bosses
		const spawnRate = clamp(0.95 + s.elapsed * 0.0155, 0.95, 6.2);
		s.spawnAcc += dt * spawnRate;
		while (s.spawnAcc >= 1) {
			s.spawnAcc -= 1;
			const roll = Math.random();
			let kind: EnemyKind = "ghoul";
			if (s.elapsed < 40) {
				kind = roll < 0.55 ? "swarmer" : "ghoul";
			} else if (s.elapsed < 100) {
				if (s.elapsed >= 65 && roll >= 0.88) {
					kind = "spitter";
				} else {
					kind = roll < 0.42 ? "swarmer" : roll < 0.78 ? "ghoul" : "charger";
				}
			} else if (s.elapsed < 190) {
				kind =
					roll < 0.28
						? "swarmer"
						: roll < 0.54
							? "ghoul"
							: roll < 0.74
								? "charger"
								: roll < 0.9
									? "spitter"
									: "golem";
			} else {
				kind =
					roll < 0.22
						? "swarmer"
						: roll < 0.42
							? "ghoul"
							: roll < 0.64
								? "charger"
								: roll < 0.83
									? "spitter"
									: "golem";
			}
			const isElite = s.elapsed > 45 && Math.random() < 0.038;
			this.spawnOutsideViewport(kind, vp, isElite);
		}

		// Periodic encircling Swarm Ring
		s.ringTimer -= dt;
		if (s.ringTimer <= 0) {
			s.ringTimer = clamp(38 - s.elapsed * 0.04, 22, 38);
			const count = clamp(10 + Math.floor(s.elapsed / 42), 10, 16);
			const ringR = Math.max(vp.width, vp.height) * 0.62 + 45;
			for (let i = 0; i < count; i += 1) {
				const a = (i / count) * TAU;
				this.spawnEnemyAt("swarmer", p.x + Math.cos(a) * ringR, p.y + Math.sin(a) * ringR);
			}
			this.showBanner("Swarm Closing In!", 1.8);
		}

		// Timed Boss Spawns
		const nextBossTime =
			s.nextBossIdx < BOSS_INTERVALS.length ? BOSS_INTERVALS[s.nextBossIdx] : s.nextEndlessBossAt;
		if (s.elapsed >= nextBossTime) {
			if (s.nextBossIdx < BOSS_INTERVALS.length) {
				s.nextBossIdx += 1;
			} else {
				s.nextEndlessBossAt += 65;
			}
			this.spawnOutsideViewport("boss", vp);
			callbacks.onBossHornSound?.();
			this.showBanner("Dread Warden Approaches!", 2.6);
			this.addShake(5, 0.3);
		}

		// Build reusable zero-allocation spatial hash ONCE per tick for all weapon, pool, projectile & AI queries!
		const enemies = s.enemies;
		const spatial = this.spatial;
		spatial.rebuild(enemies);
		const invCell = spatial.invCellSize;
		const nextIdx = spatial.nextIdx;
		const maxEnemyR = spatial.maxRadius;

		// 3. Auto-Firing Weapons (all spatial-indexed!)
		// 3a. Arc Bolt (nearest enemy auto-aim via expanding Chebyshev ring search)
		const boltLv = s.skills.arcBolt ?? 0;
		if (boltLv > 0) {
			s.boltTimer -= dt;
			if (s.boltTimer <= 0 && enemies.length > 0) {
				const stats = getArcBoltStats(boltLv);
				const nearest = spatial.findNearest(enemies, p.x, p.y, 440);
				if (nearest) {
					s.boltTimer = stats.cooldown;
					const baseAng = Math.atan2(nearest.y - p.y, nearest.x - p.x);
					const boltColor = boltLv === 5 ? "#8cd9f0" : "#67c6e3";
					for (let i = 0; i < stats.count; i += 1) {
						const spread = (i - (stats.count - 1) * 0.5) * 0.14;
						const a = baseAng + spread;
						this.allocProjectile(
							true,
							"bolt",
							p.x,
							p.y,
							Math.cos(a) * 470,
							Math.sin(a) * 470,
							6,
							stats.damage,
							stats.pierce,
							stats.knockback,
							boltColor,
							1.15,
						);
					}
					callbacks.onBoltSound?.();
				}
			}
		}

		// 3b. Solar Blades (Orbitals — spatial box query per blade)
		const bladeLv = s.skills.solarBlades ?? 0;
		if (bladeLv > 0) {
			const stats = getSolarBladesStats(bladeLv);
			s.bladeAngle = (s.bladeAngle + stats.rotSpeed * dt) % TAU;
			const blades = this.computeBlades();
			const queryR = 14 + maxEnemyR;
			for (let bi = 0; bi < blades.length; bi += 1) {
				const b = blades[bi];
				const minCX = Math.floor((b.x - queryR) * invCell);
				const maxCX = Math.floor((b.x + queryR) * invCell);
				const minCY = Math.floor((b.y - queryR) * invCell);
				const maxCY = Math.floor((b.y + queryR) * invCell);
				for (let cy = minCY; cy <= maxCY; cy += 1) {
					for (let cx = minCX; cx <= maxCX; cx += 1) {
						let idx = spatial.bucketHead(cx, cy);
						while (idx !== -1) {
							const e = enemies[idx];
							idx = nextIdx[idx];
							if (e.hp <= 0 || e.bladeCooldown > 0) continue;
							const dx = e.x - b.x;
							const dy = e.y - b.y;
							const hitR = e.radius + 14;
							if (dx * dx + dy * dy <= hitR * hitR) {
								e.bladeCooldown = stats.hitCooldown;
								const ox = e.x - p.x;
								const oy = e.y - p.y;
								const outDist = Math.hypot(ox, oy) || 1;
								this.damageEnemy(
									e,
									stats.damage,
									(ox / outDist) * stats.knockback,
									(oy / outDist) * stats.knockback,
									true,
									callbacks,
								);
								this.spawnParticles(b.x, b.y, "#e5b85c", 4, 80);
							}
						}
					}
				}
			}
		} else {
			this.blades.length = 0;
		}

		// 3c. Storm Coil (Chain Lightning — spatial range collect + spatial nearest chain jumps)
		const stormLv = s.skills.stormCoil ?? 0;
		if (stormLv > 0) {
			s.stormTimer -= dt;
			if (s.stormTimer <= 0 && enemies.length > 0) {
				const stats = getStormCoilStats(stormLv);
				const inRangeCount = spatial.collectWithinRadius(
					enemies,
					p.x,
					p.y,
					stats.range,
					this.stormScratch,
					false,
				);
				if (inRangeCount > 0) {
					s.stormTimer = stats.cooldown;
					const hitSet = this.stormHitSet;
					for (let arc = 0; arc < stats.arcs; arc += 1) {
						hitSet.clear();
						let cur: EnemyState | null =
							this.stormScratch[Math.floor(Math.random() * inRangeCount)];
						if (cur.hp <= 0) {
							// Pick another living candidate if first was killed by previous arc
							cur = null;
							for (let k = 0; k < inRangeCount; k += 1) {
								if (this.stormScratch[k].hp > 0) {
									cur = this.stormScratch[k];
									break;
								}
							}
						}
						const pts: Vec2[] = [{ x: p.x, y: p.y }];

						for (let j = 0; j < stats.jumps && cur !== null; j += 1) {
							hitSet.add(cur.id);
							const prevPt = pts[pts.length - 1];
							const midX = (prevPt.x + cur.x) * 0.5 + (Math.random() - 0.5) * 26;
							const midY = (prevPt.y + cur.y) * 0.5 + (Math.random() - 0.5) * 26;
							pts.push({ x: midX, y: midY }, { x: cur.x, y: cur.y });
							this.damageEnemy(cur, stats.damage, 0, 0, true, callbacks);
							this.spawnParticles(cur.x, cur.y, "#b794f6", 5, 95);

							cur = spatial.findNearest(enemies, cur.x, cur.y, 175, hitSet);
						}
						s.lightnings.push({ points: pts, life: 0.2, maxLife: 0.2 });
					}
					callbacks.onLightningSound?.();
				}
			}
		}

		// 3d. Frost Nova (Chilling AoE Ring — spatial box query around player)
		const novaLv = s.skills.frostNova ?? 0;
		if (novaLv > 0) {
			s.novaTimer -= dt;
			if (s.novaTimer <= 0) {
				const stats = getFrostNovaStats(novaLv);
				s.novaTimer = stats.cooldown;

				s.novas.push({
					x: p.x,
					y: p.y,
					radius: 16,
					maxRadius: stats.radius,
					color: "#8cd9f0",
					life: 0.34,
					maxLife: 0.34,
				});
				callbacks.onNovaSound?.();

				const queryR = stats.radius + maxEnemyR;
				const minCX = Math.floor((p.x - queryR) * invCell);
				const maxCX = Math.floor((p.x + queryR) * invCell);
				const minCY = Math.floor((p.y - queryR) * invCell);
				const maxCY = Math.floor((p.y + queryR) * invCell);
				for (let cy = minCY; cy <= maxCY; cy += 1) {
					for (let cx = minCX; cx <= maxCX; cx += 1) {
						let idx = spatial.bucketHead(cx, cy);
						while (idx !== -1) {
							const e = enemies[idx];
							idx = nextIdx[idx];
							if (e.hp <= 0) continue;
							const dx = e.x - p.x;
							const dy = e.y - p.y;
							const hitR = stats.radius + e.radius;
							const d2 = dx * dx + dy * dy;
							if (d2 <= hitR * hitR) {
								e.chillTimer = Math.max(e.chillTimer, stats.chillDuration);
								const d = Math.sqrt(d2);
								const inv = d > 1 ? 1 / d : 1;
								this.damageEnemy(
									e,
									stats.damage,
									dx * inv * stats.knockback,
									dy * inv * stats.knockback,
									true,
									callbacks,
								);
							}
						}
					}
				}
			}
		}

		// 3e. Blight Flask (Arcing AoE DoT Zone — zero-alloc spatial collect)
		const flaskLv = s.skills.blightFlask ?? 0;
		if (flaskLv > 0) {
			s.flaskTimer -= dt;
			if (s.flaskTimer <= 0 && enemies.length > 0) {
				const stats = getBlightFlaskStats(flaskLv);
				const nearCount = spatial.collectWithinRadius(
					enemies,
					p.x,
					p.y,
					360,
					this.flaskScratch,
					true,
				);
				if (nearCount > 0) {
					s.flaskTimer = stats.cooldown;
					const flightTime = 0.48;
					const invFlight = 1 / flightTime;
					for (let i = 0; i < stats.count; i += 1) {
						const target = this.flaskScratch[Math.floor(Math.random() * nearCount)];
						this.allocProjectile(
							true,
							"flask",
							p.x,
							p.y,
							(target.x - p.x) * invFlight,
							(target.y - p.y) * invFlight,
							8,
							0,
							0,
							0,
							"#62c96b",
							flightTime,
							stats.poolRadius,
							stats.poolDuration,
							stats.poolDps,
						);
					}
				}
			}
		}

		// 3f. Phantom Daggers (Facing Directional Fan)
		const dagLv = s.skills.phantomDaggers ?? 0;
		if (dagLv > 0) {
			s.daggerTimer -= dt;
			if (s.daggerTimer <= 0) {
				const stats = getPhantomDaggersStats(dagLv);
				s.daggerTimer = stats.cooldown;

				for (let i = 0; i < stats.count; i += 1) {
					const spread = (i - (stats.count - 1) * 0.5) * 0.15;
					const a = p.facingAngle + spread;
					const ca = Math.cos(a);
					const sa = Math.sin(a);
					this.allocProjectile(
						true,
						"dagger",
						p.x + ca * 14,
						p.y + sa * 14,
						ca * 560,
						sa * 560,
						6,
						stats.damage,
						stats.pierce,
						stats.knockback,
						"#e05263",
						0.72,
					);
				}
				callbacks.onBoltSound?.();
			}
		}

		// 4. Update Ground Pools (spatial box query + single-pass in-place compaction)
		let poolWrite = 0;
		for (let i = 0; i < s.pools.length; i += 1) {
			const pool = s.pools[i];
			pool.life -= dt;
			if (pool.life <= 0) continue;

			const queryR = pool.radius + maxEnemyR;
			const minCX = Math.floor((pool.x - queryR) * invCell);
			const maxCX = Math.floor((pool.x + queryR) * invCell);
			const minCY = Math.floor((pool.y - queryR) * invCell);
			const maxCY = Math.floor((pool.y + queryR) * invCell);
			const tickDmg = pool.dps * 0.35;

			for (let cy = minCY; cy <= maxCY; cy += 1) {
				for (let cx = minCX; cx <= maxCX; cx += 1) {
					let idx = spatial.bucketHead(cx, cy);
					while (idx !== -1) {
						const e = enemies[idx];
						idx = nextIdx[idx];
						if (e.hp <= 0 || e.poolCooldown > 0) continue;
						const dx = e.x - pool.x;
						const dy = e.y - pool.y;
						const hitR = pool.radius + e.radius;
						if (dx * dx + dy * dy <= hitR * hitR) {
							e.poolCooldown = 0.35;
							this.damageEnemy(e, tickDmg, 0, 0, false, callbacks);
						}
					}
				}
			}
			s.pools[poolWrite++] = pool;
		}
		s.pools.length = poolWrite;

		// 5. Update Projectiles (spatial box query per player projectile + pooling + O(N) compaction)
		let projWrite = 0;
		for (let i = 0; i < s.projectiles.length; i += 1) {
			const proj = s.projectiles[i];
			proj.x += proj.vx * dt;
			proj.y += proj.vy * dt;
			proj.life -= dt;

			if (proj.kind === "flask") {
				if (proj.life <= 0) {
					const dur = proj.poolDuration ?? 3.5;
					s.pools.push({
						x: proj.x,
						y: proj.y,
						radius: proj.poolRadius ?? 64,
						dps: proj.poolDps ?? 22,
						life: dur,
						maxLife: dur,
					});
					this.spawnParticles(proj.x, proj.y, "#62c96b", 10, 90);
					this.projectilePool.push(proj);
				} else {
					s.projectiles[projWrite++] = proj;
				}
				continue;
			}

			if (proj.life <= 0) {
				this.projectilePool.push(proj);
				continue;
			}

			if (!proj.fromPlayer) {
				// Enemy plasma orb vs Player
				const dx = proj.x - p.x;
				const dy = proj.y - p.y;
				const hitR = proj.radius + p.radius - 3;
				if (dx * dx + dy * dy <= hitR * hitR) {
					this.projectilePool.push(proj);
					if (p.invulnTimer <= 0) {
						p.hp = Math.max(0, p.hp - proj.damage);
						p.invulnTimer = 0.48;
						p.hurtFlash = 1;
						callbacks.onHurtSound?.();
						this.addShake(6, 0.16);
						this.addText(p.x, p.y - 16, `-${proj.damage}`, "#fb7185", false);
					}
				} else {
					s.projectiles[projWrite++] = proj;
				}
				continue;
			}

			// Player projectile vs Enemies via spatial hash
			let consumed = false;
			const queryR = proj.radius + maxEnemyR;
			const minCX = Math.floor((proj.x - queryR) * invCell);
			const maxCX = Math.floor((proj.x + queryR) * invCell);
			const minCY = Math.floor((proj.y - queryR) * invCell);
			const maxCY = Math.floor((proj.y + queryR) * invCell);

			for (let cy = minCY; cy <= maxCY && !consumed; cy += 1) {
				for (let cx = minCX; cx <= maxCX && !consumed; cx += 1) {
					let idx = spatial.bucketHead(cx, cy);
					while (idx !== -1) {
						const e = enemies[idx];
						idx = nextIdx[idx];
						if (e.hp <= 0 || projectileHasHit(proj, e.id)) continue;
						const dx = e.x - proj.x;
						const dy = e.y - proj.y;
						const hitR = e.radius + proj.radius;
						if (dx * dx + dy * dy <= hitR * hitR) {
							projectileMarkHit(proj, e.id);
							const spd = Math.hypot(proj.vx, proj.vy) || 1;
							this.damageEnemy(
								e,
								proj.damage,
								(proj.vx / spd) * proj.knockback,
								(proj.vy / spd) * proj.knockback,
								true,
								callbacks,
							);
							this.spawnParticles(proj.x, proj.y, proj.color, 4, 80);
							proj.pierce -= 1;
							if (proj.pierce <= 0) {
								consumed = true;
								break;
							}
						}
					}
				}
			}
			if (consumed) {
				this.projectilePool.push(proj);
			} else {
				s.projectiles[projWrite++] = proj;
			}
		}
		s.projectiles.length = projWrite;

		// 6. Enemy AI + Symmetric Spatial-Hashed Soft Separation (half pair checks + O(N) compaction!)
		const kbDecay = Math.exp(-dt * 9);
		const cullDist2 = 1150 * 1150;
		const px = p.x;
		const py = p.y;
		const pRadius = p.radius;
		const enemyLen = enemies.length;

		if (enemyLen > this.sepXBuf.length) {
			let cap = this.sepXBuf.length;
			while (cap < enemyLen) cap *= 2;
			this.sepXBuf = new Float32Array(cap);
			this.sepYBuf = new Float32Array(cap);
		}
		const sepXBuf = this.sepXBuf;
		const sepYBuf = this.sepYBuf;
		sepXBuf.fill(0, 0, enemyLen);
		sepYBuf.fill(0, 0, enemyLen);

		// 6a. Symmetric pairwise separation pass: each overlapping pair (i < j) is evaluated ONCE!
		for (let i = 0; i < enemyLen; i += 1) {
			const e = enemies[i];
			if (e.hp <= 0) continue;
			const ex = e.x;
			const ey = e.y;
			const eRadius = e.radius;
			const maxSep = eRadius + maxEnemyR + 1;
			const minCX = Math.floor((ex - maxSep) * invCell);
			const maxCX = Math.floor((ex + maxSep) * invCell);
			const minCY = Math.floor((ey - maxSep) * invCell);
			const maxCY = Math.floor((ey + maxSep) * invCell);

			let accX = sepXBuf[i];
			let accY = sepYBuf[i];

			for (let cy = minCY; cy <= maxCY; cy += 1) {
				for (let cx = minCX; cx <= maxCX; cx += 1) {
					let nIdx = spatial.bucketHead(cx, cy);
					while (nIdx !== -1) {
						const j = nIdx;
						nIdx = nextIdx[nIdx];
						if (j <= i) continue;
						const other = enemies[j];
						if (other.hp <= 0) continue;
						const dx = ex - other.x;
						const dy = ey - other.y;
						const minD = eRadius + other.radius + 1;
						const d2 = dx * dx + dy * dy;
						if (d2 > 0.001 && d2 < minD * minD) {
							const d = Math.sqrt(d2);
							const scale = ((minD - d) / (minD * d)) * 135;
							const fx = dx * scale;
							const fy = dy * scale;
							accX += fx;
							accY += fy;
							sepXBuf[j] -= fx;
							sepYBuf[j] -= fy;
						}
					}
				}
			}

			sepXBuf[i] = accX;
			sepYBuf[i] = accY;
		}

		// 6b. Archetype AI, movement integration, and player contact damage
		for (let i = 0; i < enemyLen; i += 1) {
			const e = enemies[i];
			if (e.hp <= 0) continue;

			e.hitFlash = Math.max(0, e.hitFlash - dt);
			e.chillTimer = Math.max(0, e.chillTimer - dt);
			e.bladeCooldown = Math.max(0, e.bladeCooldown - dt);
			e.poolCooldown = Math.max(0, e.poolCooldown - dt);
			e.actionTimer = Math.max(0, e.actionTimer - dt);

			const toPX = px - e.x;
			const toPY = py - e.y;
			const dToP2 = toPX * toPX + toPY * toPY;

			// Cull super-distant offscreen non-boss enemies and recycle them closer
			if (e.kind !== "boss" && dToP2 > cullDist2) {
				e.hp = -1;
				continue;
			}

			const dToP = Math.sqrt(dToP2) || 1;
			const dirX = toPX / dToP;
			const dirY = toPY / dToP;
			const chillMult = e.chillTimer > 0 ? 0.58 : 1;

			// Archetype movement & special abilities
			if (e.kind === "charger" && e.telegraphTimer > 0) {
				e.telegraphTimer -= dt;
				e.vx = 0;
				e.vy = 0;
				if (e.telegraphTimer <= 0) {
					e.dashTime = 0.38;
				}
			} else if (e.kind === "charger" && e.dashTime > 0) {
				e.dashTime -= dt;
				e.vx = e.dashDirX * e.speed * 2.65 * chillMult;
				e.vy = e.dashDirY * e.speed * 2.65 * chillMult;
			} else {
				if (e.kind === "charger" && e.actionTimer <= 0 && dToP < 245 && dToP > 55) {
					e.telegraphTimer = 0.62;
					e.dashDirX = dirX;
					e.dashDirY = dirY;
					e.actionTimer = 4.0;
				} else if (e.kind === "spitter" && e.telegraphTimer > 0) {
					e.telegraphTimer -= dt;
					e.vx = 0;
					e.vy = 0;
					if (e.telegraphTimer <= 0) {
						this.allocProjectile(
							false,
							"enemyOrb",
							e.x,
							e.y,
							dirX * 195,
							dirY * 195,
							6.5,
							e.damage,
							1,
							0,
							"#62c96b",
							2.6,
						);
						e.actionTimer = 2.6;
					}
				} else if (e.kind === "spitter" && e.actionTimer <= 0 && dToP < 330) {
					e.telegraphTimer = 0.45;
				} else if (e.kind === "boss" && e.actionTimer <= 0 && dToP < 440) {
					// Boss radial orb burst (8 dodgeable crimson orbs aimed so standing still gets punished)
					const orbCount = 8;
					const baseA = Math.atan2(toPY, toPX);
					for (let k = 0; k < orbCount; k += 1) {
						const a = baseA + (k / orbCount) * TAU;
						this.allocProjectile(
							false,
							"enemyOrb",
							e.x,
							e.y,
							Math.cos(a) * 192,
							Math.sin(a) * 192,
							7.5,
							14,
							1,
							0,
							"#f43f5e",
							2.9,
						);
					}
					e.actionTimer = 3.6;
				}

				// Desired pursuit velocity (Spitters hold mid-range)
				const holdRange = e.kind === "spitter" && dToP < 185;
				const moveFactor = holdRange ? -0.25 : 1;
				e.vx = dirX * e.speed * chillMult * moveFactor;
				e.vy = dirY * e.speed * chillMult * moveFactor;
			}

			// Integrate velocity + symmetric separation + decaying knockback
			e.x += (e.vx + sepXBuf[i] + e.kbX) * dt;
			e.y += (e.vy + sepYBuf[i] + e.kbY) * dt;
			e.kbX *= kbDecay;
			e.kbY *= kbDecay;

			// Contact damage with Player
			const contactR = e.radius + pRadius - 4;
			const cdx = e.x - px;
			const cdy = e.y - py;
			if (cdx * cdx + cdy * cdy <= contactR * contactR && p.invulnTimer <= 0) {
				p.hp = Math.max(0, p.hp - e.damage);
				p.invulnTimer = 0.55;
				p.hurtFlash = 1;
				callbacks.onHurtSound?.();
				this.addShake(6, 0.16);
				this.addText(px, py - 18, `-${e.damage}`, "#fb7185", false);
				// Gentle push away so player isn't glued to enemy center
				e.kbX -= dirX * 130;
				e.kbY -= dirY * 130;
			}
		}

		// Single O(N) in-place compaction pass for dead & culled enemies (zero splice churn!)
		let enemyWrite = 0;
		for (let i = 0; i < enemies.length; i += 1) {
			const e = enemies[i];
			if (e.hp > 0) {
				enemies[enemyWrite++] = e;
			}
		}
		enemies.length = enemyWrite;

		// 7. XP Gem Magnet Pull & Level-Up Check (d2 fast path + O(N) compaction)
		const magnetStats = getAstralMagnetStats(s.skills.astralMagnet ?? 0);
		const magnetR2 = magnetStats.pickupRadius * magnetStats.pickupRadius;
		const collectR2 = (pRadius + 10) * (pRadius + 10);
		const xpMult = magnetStats.xpMult;

		let gemWrite = 0;
		for (let i = 0; i < s.gems.length; i += 1) {
			const gem = s.gems[i];
			gem.age += dt;
			const dx = px - gem.x;
			const dy = py - gem.y;
			const d2 = dx * dx + dy * dy;

			if (!gem.magnetized && d2 <= magnetR2) {
				gem.magnetized = true;
			}

			if (gem.magnetized && d2 > 1) {
				const d = Math.sqrt(d2);
				const pullSpeed = 420 + Math.min(260, gem.age * 160);
				gem.x += (dx / d) * pullSpeed * dt;
				gem.y += (dy / d) * pullSpeed * dt;
			}

			if (d2 <= collectR2) {
				p.xp += gem.value * xpMult;
				p.score += gem.value * 2;
				callbacks.onGemSound?.();
				this.gemPool.push(gem);

				while (p.xp >= p.xpToNext) {
					p.xp -= p.xpToNext;
					p.level += 1;
					p.xpToNext = xpRequiredForLevel(p.level);
					s.pendingLevelUps += 1;
				}
			} else {
				s.gems[gemWrite++] = gem;
			}
		}
		s.gems.length = gemWrite;

		// 8. World Pickups (Hearts, Magnet Shrines, Golden Chests)
		const pickupR2 = (pRadius + 18) * (pRadius + 18);
		let pkWrite = 0;
		for (let i = 0; i < s.pickups.length; i += 1) {
			const pk = s.pickups[i];
			pk.age += dt;
			const dx = pk.x - px;
			const dy = pk.y - py;
			if (dx * dx + dy * dy > pickupR2) {
				s.pickups[pkWrite++] = pk;
				continue;
			}

			if (pk.kind === "heart") {
				const heal = Math.round(p.maxHp * 0.3);
				p.hp = Math.min(p.maxHp, p.hp + heal);
				this.addText(px, py - 20, `+${heal} HP`, "#4ade80", true);
				callbacks.onGemSound?.();
			} else if (pk.kind === "magnet") {
				for (let gi = 0; gi < s.gems.length; gi += 1) s.gems[gi].magnetized = true;
				this.showBanner("Astral Vacuum · Pulling All XP!", 1.8);
				callbacks.onChestSound?.();
			} else if (pk.kind === "chest") {
				p.hp = Math.min(p.maxHp, p.hp + 30);
				p.score += 350;
				if (p.score > s.bestScore) {
					s.bestScore = p.score;
					callbacks.onBestScore?.(s.bestScore);
				}
				s.pendingLevelUps += 1;
				callbacks.onChestSound?.();
				this.showBanner("Treasure Chest! +30 HP & Bonus Upgrade!", 2.2);
			}
		}
		s.pickups.length = pkWrite;

		// 9. Update VFX (Novas, Lightnings, Particles, Scorches, Floating Texts — hoisted exp + O(N) compaction)
		let novaWrite = 0;
		for (let i = 0; i < s.novas.length; i += 1) {
			const n = s.novas[i];
			n.life -= dt;
			if (n.life <= 0) continue;
			const prog = 1 - clamp(n.life / n.maxLife, 0, 1);
			const invP = 1 - prog;
			n.radius = 16 + (n.maxRadius - 16) * (1 - invP * invP);
			s.novas[novaWrite++] = n;
		}
		s.novas.length = novaWrite;

		let boltWrite = 0;
		for (let i = 0; i < s.lightnings.length; i += 1) {
			const b = s.lightnings[i];
			b.life -= dt;
			if (b.life > 0) s.lightnings[boltWrite++] = b;
		}
		s.lightnings.length = boltWrite;

		const particleDrag = Math.exp(-dt * 4);
		let ptWrite = 0;
		for (let i = 0; i < s.particles.length; i += 1) {
			const pt = s.particles[i];
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			pt.vx *= particleDrag;
			pt.vy *= particleDrag;
			pt.life -= dt;
			if (pt.life > 0) {
				s.particles[ptWrite++] = pt;
			} else {
				this.particlePool.push(pt);
			}
		}
		s.particles.length = ptWrite;

		let scorchWrite = 0;
		for (let i = 0; i < s.scorches.length; i += 1) {
			const sc = s.scorches[i];
			sc.life -= dt;
			if (sc.life > 0) {
				s.scorches[scorchWrite++] = sc;
			} else {
				this.scorchPool.push(sc);
			}
		}
		s.scorches.length = scorchWrite;

		let textWrite = 0;
		for (let i = 0; i < s.texts.length; i += 1) {
			const ft = s.texts[i];
			ft.y += ft.vy * dt;
			ft.life -= dt;
			if (ft.life > 0) {
				s.texts[textWrite++] = ft;
			} else {
				this.textPool.push(ft);
			}
		}
		s.texts.length = textWrite;

		// 10. Death or Level-Up Draft transition
		if (p.hp <= 0) {
			if (p.score > s.bestScore) {
				s.bestScore = p.score;
				callbacks.onBestScore?.(s.bestScore);
			}
			s.phase = "gameover";
			callbacks.onPhaseChange?.();
			return;
		}

		if (s.pendingLevelUps > 0) {
			this.openNextDraftOrResume(callbacks);
		}
	}
}
