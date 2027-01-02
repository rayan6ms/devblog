import { describe, expect, it } from "bun:test";
import {
	MAX_GEMS,
	MAX_PARTICLES,
	MAX_POOLS,
	MAX_SCORCHES,
	MAX_TEXTS,
	STAGE_PASSIVE_COUNT,
	SurvivalSimEngine,
	computeEnemyStats,
	getWaveProfile,
	pickWaveEnemyKind,
	xpGemTierForValue,
} from "./engine";
import {
	BASE_MAX_HP,
	BASE_MOVE_SPEED,
	HP_PER_LEVEL,
	MAX_PASSIVE_SLOTS,
	MAX_WEAPON_SLOTS,
	PASSIVE_IDS,
	SKILL_DEFS,
	STARTING_BANISHES,
	STARTING_REROLLS,
	STARTING_SKIPS,
	WEAPON_IDS,
	buildDraftChoices,
	canEvolveWeapon,
	canRerollDraft,
	getLevelDraftMilestone,
	getPlayerLevelBonuses,
	getPlayerMaxHp,
	xpRequiredForLevel,
} from "./skills";
import { EnemySpatialHash } from "./spatialHash";
import { type EnemyState, TAU, type WeaponId } from "./types";

function makeEnemy(
	id: number,
	x: number,
	y: number,
	overrides: Partial<EnemyState> = {},
): EnemyState {
	return {
		id,
		kind: "ghoul",
		x,
		y,
		vx: 0,
		vy: 0,
		kbX: 0,
		kbY: 0,
		radius: 14,
		hp: 100,
		maxHp: 100,
		speed: 66,
		damage: 11,
		xpValue: 2,
		elite: false,
		hitFlash: 0,
		chillTimer: 0,
		curseTimer: 0,
		poisonTimer: 0,
		animPhase: 0,
		actionTimer: 2,
		telegraphTimer: 0,
		dashDirX: 0,
		dashDirY: 0,
		dashTime: 0,
		bossPattern: 0,
		bladeCooldown: 0,
		poolCooldown: 0,
		auraCooldown: 0,
		trailCooldown: 0,
		...overrides,
	};
}

describe("EnemySpatialHash exact parity & scalability", () => {
	it("matches brute-force nearest and radius queries across dense & far-offset worlds", () => {
		const grid = new EnemySpatialHash(36, 128, 64);
		const enemies: EnemyState[] = [];

		for (let i = 0; i < 400; i += 1) {
			const a = (i / 400) * TAU * 13;
			const r = 10 + (i % 50) * 14;
			const offX = i >= 300 ? -520_000 : 0;
			const offY = i >= 300 ? 610_000 : 0;
			enemies.push(
				makeEnemy(i + 1, offX + Math.cos(a) * r, offY + Math.sin(a) * r, {
					hp: i % 17 === 0 ? 0 : 100,
				}),
			);
		}

		grid.rebuild(enemies);

		const exclude = new Set<number>([1, 2, 3, 4, 5]);
		const probePoints: ReadonlyArray<readonly [number, number, number]> = [
			[0, 0, 440],
			[120, -85, 175],
			[-210, 190, 320],
			[-520_015, 610_030, 440],
			[99_999, 99_999, 440],
		];

		for (const [qx, qy, maxD] of probePoints) {
			for (const ex of [undefined, exclude]) {
				const got = grid.findNearest(enemies, qx, qy, maxD, ex);

				let brute: EnemyState | null = null;
				let bestD2 = maxD * maxD;
				for (const e of enemies) {
					if (e.hp <= 0) continue;
					if (ex && ex.has(e.id)) continue;
					const d2 = (e.x - qx) ** 2 + (e.y - qy) ** 2;
					if (d2 < bestD2) {
						bestD2 = d2;
						brute = e;
					}
				}

				if (brute === null) {
					expect(got).toBeNull();
				} else {
					expect(got).not.toBeNull();
					const gotD2 = ((got as EnemyState).x - qx) ** 2 + ((got as EnemyState).y - qy) ** 2;
					expect(Math.abs(gotD2 - bestD2)).toBeLessThan(1e-6);
				}
			}
		}

		const out: EnemyState[] = [];
		for (const strictLess of [false, true]) {
			grid.collectWithinRadius(enemies, 40, -30, 260, out, strictLess);
			const gotIds = new Set(out.map((e) => e.id));
			expect(gotIds.size).toBe(out.length);

			const bruteIds = new Set<number>();
			for (const e of enemies) {
				if (e.hp <= 0) continue;
				const d2 = (e.x - 40) ** 2 + (e.y + 30) ** 2;
				if (strictLess ? d2 < 260 * 260 : d2 <= 260 * 260) {
					bruteIds.add(e.id);
				}
			}
			expect(gotIds.size).toBe(bruteIds.size);
			for (const id of bruteIds) {
				expect(gotIds.has(id)).toBe(true);
			}
		}
	});
});

describe("Loadout slot limits & weapon evolutions", () => {
	it("enforces hard 5-weapon and 5-passive slot limits in drafts", () => {
		expect(MAX_WEAPON_SLOTS).toBe(5);
		expect(MAX_PASSIVE_SLOTS).toBe(5);
		expect(WEAPON_IDS.length).toBe(15);
		expect(PASSIVE_IDS.length).toBe(15);

		const owned = {
			arcBolt: 2,
			crimsonAura: 2,
			venomTrail: 2,
			frostNova: 2,
			solarBlades: 2,
			swiftBoots: 2,
			vitalHeart: 2,
			ironAegis: 2,
			soulChalice: 2,
			focusLens: 2,
		};

		for (let trial = 0; trial < 30; trial += 1) {
			const choices = buildDraftChoices(owned, 10, {});
			expect(choices.length).toBe(3);
			for (const ch of choices) {
				// Never offers a 6th unowned weapon or passive once slots are full
				expect(ch.isNew).toBe(false);
				expect(ch.id in owned).toBe(true);
			}
		}
	});

	it("spawns floating map passives that can exceed the 5-passive slot limit and still upgrade or evolve", () => {
		const eng = new SurvivalSimEngine(0, "intro");
		eng.startNewRun({ width: 800, height: 600 }, "arcBolt");

		const mapRelics = eng.state.pickups.filter((pk) => pk.kind === "passive");
		expect(mapRelics.length).toBe(STAGE_PASSIVE_COUNT);
		const seenIds = new Set(mapRelics.map((pk) => pk.passiveId));
		expect(seenIds.size).toBe(STAGE_PASSIVE_COUNT);
		for (const pk of mapRelics) {
			expect(pk.passiveId).toBeDefined();
			expect(Math.hypot(pk.x, pk.y)).toBeGreaterThanOrEqual(700);
		}
		expect(eng.snapshotHud().mapPassives.length).toBe(STAGE_PASSIVE_COUNT);

		// Fill all 5 weapon slots and 5 base passive slots (excluding vitalHeart & chronoHourglass)
		eng.state.skills = {
			arcBolt: 5,
			solarBlades: 5,
			frostNova: 5,
			stormCoil: 5,
			crimsonAura: 5,
			swiftBoots: 5,
			ironAegis: 5,
			soulChalice: 5,
			focusLens: 5,
			ritualCenser: 5,
		};
		eng.state.pickups = [
			{ id: 901, x: 0, y: 0, kind: "passive", passiveId: "vitalHeart", age: 0 },
			{ id: 902, x: 1000, y: 0, kind: "passive", passiveId: "chronoHourglass", age: 0 },
		];
		const maxHpBefore = eng.state.player.maxHp;
		let pickupSound = false;
		eng.step(
			1 / 60,
			{ moveX: 0, moveY: 0 },
			{ width: 800, height: 600 },
			{
				onRelicSound: () => {
					pickupSound = true;
				},
			},
		);

		// Exceeded 5-passive cap: vitalHeart acquired as 6th passive at Lv 1, Max HP updated!
		expect(eng.state.skills.vitalHeart).toBe(1);
		expect(eng.state.player.maxHp).toBeGreaterThan(maxHpBefore);
		expect(pickupSound).toBe(true);
		expect(eng.state.pickups.length).toBe(1);
		expect(eng.snapshotHud().mapPassives).toEqual(["chronoHourglass"]);

		// Level-up drafts can now upgrade the 6th ground passive (vitalHeart Lv 1 -> 2),
		// while still blocking unowned 7th passives (like astralMagnet / warBracer)!
		const draftAfter = buildDraftChoices(eng.state.skills, 15, {});
		expect(draftAfter.some((c) => c.id === "vitalHeart" && c.nextLevel === 2)).toBe(true);
		for (const c of draftAfter) {
			if (SKILL_DEFS[c.id].category === "passive") {
				expect(c.id).toBe("vitalHeart");
			}
		}

		// Claiming a 7th passive (chronoHourglass) also exceeds the limit and unlocks Arc Bolt's evolution!
		eng.state.pickups[0].x = eng.state.player.x;
		eng.state.pickups[0].y = eng.state.player.y;
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(eng.state.skills.chronoHourglass).toBe(1);
		expect(canEvolveWeapon("arcBolt", eng.state.skills, eng.state.evolved)).toBe(true);

		// Walking over an already-maxed ground passive awards fallback score & heal cleanly
		const scoreBeforeMaxed = eng.state.player.score;
		eng.state.player.hp = 40;
		eng.state.pickups.push({
			id: 903,
			x: eng.state.player.x,
			y: eng.state.player.y,
			kind: "passive",
			passiveId: "swiftBoots",
			age: 0,
		});
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(eng.state.skills.swiftBoots).toBe(5);
		expect(eng.state.player.score).toBe(scoreBeforeMaxed + 150);
		expect(eng.state.player.hp).toBeGreaterThan(40);
		expect(eng.state.pickups.length).toBe(0);
	});

	it("unlocks evolutions exclusively through Treasure Chests (never level-up drafts) with 1/3/5-item gamble reveals", () => {
		// Every weapon has a unique 1-to-1 evolution paired passive
		const seenPassives = new Set<string>();
		for (const w of WEAPON_IDS) {
			const def = SKILL_DEFS[w];
			expect(def.evolution).toBeDefined();
			if (def.evolution) {
				expect(seenPassives.has(def.evolution.passiveId)).toBe(false);
				seenPassives.add(def.evolution.passiveId);
				expect(def.synergyWith).toBe(def.evolution.passiveId);
			}
		}

		// Eligible only when weapon is Lv 5 AND paired passive >= 1
		expect(canEvolveWeapon("crimsonAura", { crimsonAura: 4, soulChalice: 1 }, {})).toBe(false);
		expect(canEvolveWeapon("crimsonAura", { crimsonAura: 5 }, {})).toBe(false);
		expect(canEvolveWeapon("crimsonAura", { crimsonAura: 5, soulChalice: 1 }, {})).toBe(true);
		expect(
			canEvolveWeapon("crimsonAura", { crimsonAura: 5, soulChalice: 1 }, { crimsonAura: true }),
		).toBe(false);

		// Level-up drafts NEVER offer evolutions — only Golden Chests evolve weapons!
		const choices = buildDraftChoices(
			{
				crimsonAura: 5,
				venomTrail: 5,
				arcBolt: 5,
				frostNova: 5,
				solarBlades: 5,
				soulChalice: 5,
				astralMagnet: 5,
				chronoHourglass: 5,
				ritualCenser: 5,
				ironAegis: 5,
			},
			22,
			{ venomTrail: true, arcBolt: true, frostNova: true },
		);
		expect(choices.length).toBe(0);

		// Picking up a Golden Chest enters the "chest" gamble phase and evolves eligible weapons!
		const eng = new SurvivalSimEngine(0, "playing");
		eng.state.skills = { venomTrail: 5, astralMagnet: 1 };
		eng.state.pickups.push({ id: 99, x: 0, y: 0, kind: "chest", age: 0 });
		let evolvedSoundPlayed = false;
		eng.step(
			1 / 60,
			{ moveX: 0, moveY: 0 },
			{ width: 800, height: 600 },
			{
				onEvolutionSound: () => {
					evolvedSoundPlayed = true;
				},
			},
		);
		expect(eng.state.phase).toBe("chest");
		expect(eng.state.chestReveal).not.toBeNull();
		expect(eng.state.chestReveal?.hasEvolution).toBe(true);
		expect(eng.state.chestReveal?.items[0].kind).toBe("evolution");
		expect(eng.state.chestReveal?.items[0].title).toBe("Abyssal Mire");
		expect(eng.state.evolved.venomTrail).toBe(true);
		expect(evolvedSoundPlayed).toBe(true);

		// Collecting closes the chest modal and resumes play cleanly
		eng.collectChestReveal();
		expect(eng.state.phase).toBe("playing");
		expect(eng.state.chestReveal).toBeNull();

		// 5-item Jackpot chest upgrades owned skills, awards +1 bonus Reroll, and fills overflow with Sovereign Gold
		eng.state.skills = { arcBolt: 3, chronoHourglass: 4 };
		const rerollsBefore5 = eng.state.rerolls;
		const reveal5 = eng.openTreasureChest({}, 5);
		expect(reveal5).not.toBeNull();
		expect(reveal5?.tier).toBe(5);
		expect(reveal5?.bonusRerolls).toBe(1);
		expect(eng.state.rerolls).toBe(rerollsBefore5 + 1);
		expect(reveal5?.items.length).toBe(5);
		expect(reveal5?.items.some((i) => i.kind === "upgrade")).toBe(true);
		expect(reveal5?.items.some((i) => i.kind === "gold")).toBe(true);
		eng.collectChestReveal();

		// When all owned skills are maxed and no evolutions remain, chests auto-collect score/HP without rolling the modal
		eng.state.skills = { arcBolt: 5, chronoHourglass: 5 };
		eng.state.evolved = { arcBolt: true };
		eng.state.player.hp = 40;
		const scoreBeforeGold = eng.state.player.score;
		const rerollsBeforeGold = eng.state.rerolls;
		let chestSoundFired = false;
		const goldOnlyReveal = eng.openTreasureChest(
			{
				onChestSound: () => {
					chestSoundFired = true;
				},
			},
			5,
		);
		expect(goldOnlyReveal).toBeNull();
		expect(eng.state.phase).toBe("playing");
		expect(eng.state.chestReveal).toBeNull();
		expect(eng.state.player.score).toBeGreaterThan(scoreBeforeGold);
		expect(eng.state.player.hp).toBeGreaterThan(40);
		expect(eng.state.rerolls).toBe(rerollsBeforeGold + 1);
		expect(chestSoundFired).toBe(true);

		// Walking over a world chest with a maxed build also stays seamlessly in "playing"
		eng.state.pickups.push({
			id: 100,
			x: eng.state.player.x,
			y: eng.state.player.y,
			kind: "chest",
			age: 0,
		});
		const scoreBeforePickup = eng.state.player.score;
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(eng.state.phase).toBe("playing");
		expect(eng.state.chestReveal).toBeNull();
		expect(eng.state.player.score).toBeGreaterThan(scoreBeforePickup);
	});

	it("starts each new run with a random Lv 1 weapon instead of always locking to Arc Bolt", () => {
		const eng = new SurvivalSimEngine(0, "intro");
		const seen = new Set<string>();
		for (let i = 0; i < 40; i += 1) {
			eng.startNewRun({ width: 800, height: 600 });
			const owned = Object.entries(eng.state.skills);
			expect(owned.length).toBe(1);
			const [id, lv] = owned[0];
			expect(lv).toBe(1);
			expect(WEAPON_IDS).toContain(id as WeaponId);
			seen.add(id);
		}
		expect(seen.size).toBeGreaterThanOrEqual(4);

		// Starting with Nightshade Trail seeds an immediate purple smoke puff
		eng.startNewRun({ width: 800, height: 600 }, "venomTrail");
		expect(eng.state.pools.some((p) => p.kind === "venom")).toBe(true);
	});

	it("supports Reroll (fresh-hand + no-waste guard), Skip (+XP/+HP), Banish (permanent + evo-safe), and Boss +1 Reroll", () => {
		const eng = new SurvivalSimEngine(0, "intro");
		eng.startNewRun({ width: 800, height: 600 }, "arcBolt");
		expect(eng.state.rerolls).toBe(STARTING_REROLLS);
		expect(eng.state.skips).toBe(STARTING_SKIPS);
		expect(eng.state.banishes).toBe(STARTING_BANISHES);

		// Open a level-up draft
		eng.state.pendingLevelUps = 1;
		eng.openNextDraftOrResume();
		expect(eng.state.phase).toBe("levelUp");
		const firstHand = eng.state.draftChoices.map((c) => c.id);
		expect(firstHand.length).toBe(3);
		expect(eng.snapshotHud().canReroll).toBe(true);

		// 1. Reroll draws 3 completely unseen skills and spends 1 charge
		expect(eng.rerollDraft()).toBe(true);
		expect(eng.state.rerolls).toBe(STARTING_REROLLS - 1);
		const secondHand = eng.state.draftChoices.map((c) => c.id);
		for (const id of secondHand) {
			expect(firstHand).not.toContain(id);
		}

		// 2. Banish permanently excludes a chosen skill and closes the draft
		const toBan = eng.state.draftChoices[0];
		expect(eng.banishDraftChoice(toBan)).toBe(true);
		expect(eng.state.banishes).toBe(STARTING_BANISHES - 1);
		expect(eng.state.banned[toBan.id]).toBe(true);
		expect(eng.state.phase).toBe("playing");

		// Banished skill never appears in subsequent drafts
		for (let trial = 0; trial < 25; trial += 1) {
			const next = buildDraftChoices(eng.state.skills, 5, eng.state.evolved, eng.state.banned);
			expect(next.some((c) => c.id === toBan.id)).toBe(false);
		}

		// 3. Skip closes draft without modifying skills and grants consolation XP + HP (capped below level-up)
		eng.state.player.hp = 60;
		eng.state.player.xp = 0;
		eng.state.pendingLevelUps = 1;
		eng.openNextDraftOrResume();
		const skillsBeforeSkip = { ...eng.state.skills };
		expect(eng.skipDraft()).toBe(true);
		expect(eng.state.skips).toBe(STARTING_SKIPS - 1);
		expect(eng.state.phase).toBe("playing");
		expect(eng.state.skills).toEqual(skillsBeforeSkip);
		expect(eng.state.player.hp).toBe(68);
		expect(eng.state.player.xp).toBeGreaterThan(0);
		expect(eng.state.player.xp).toBeLessThan(eng.state.player.xpToNext);

		// 4. Reroll refuses to waste a charge when <= 3 valid options remain (evolutions are Chest-only!)
		eng.state.banned = {};
		eng.state.skills = {
			arcBolt: 5,
			solarBlades: 5,
			stormCoil: 5,
			frostNova: 5,
			crimsonAura: 5,
			chronoHourglass: 5,
			ironAegis: 5,
			soulChalice: 5,
			focusLens: 4,
			ritualCenser: 4,
		};
		eng.state.evolved = { solarBlades: true, stormCoil: true, frostNova: true, crimsonAura: true };
		eng.state.pendingLevelUps = 1;
		eng.openNextDraftOrResume();
		expect(eng.state.phase).toBe("levelUp");
		expect(eng.state.draftChoices.length).toBe(2); // focusLens Lv 5 & ritualCenser Lv 5 (arcBolt evolution is Chest-only!)
		expect(
			canRerollDraft(eng.state.skills, eng.state.evolved, eng.state.banned, eng.state.draftChoices),
		).toBe(false);
		expect(eng.rerollDraft()).toBe(false);
		eng.selectDraftChoice(eng.state.draftChoices[0]);

		// 4b. When only 1 upgrade option remains in late game, auto-collect it seamlessly without pausing!
		eng.state.pendingLevelUps = 1;
		eng.openNextDraftOrResume();
		expect(eng.state.phase).toBe("playing");
		expect(eng.state.skills.focusLens).toBe(5);
		expect(eng.state.skills.ritualCenser).toBe(5);

		// 4c. 4-tier Vampire Survivors XP gem progression (Sapphire -> Emerald -> Crimson Ruby -> Solar Star)
		expect(xpGemTierForValue(1)).toBe(1);
		expect(xpGemTierForValue(4)).toBe(2);
		expect(xpGemTierForValue(16)).toBe(3);
		expect(xpGemTierForValue(45)).toBe(4);

		// 5. Defeating a Dread Warden Boss awards +1 Reroll
		const rerollsBeforeBoss = eng.state.rerolls;
		eng.state.phase = "playing";
		eng.state.skills = { frostNova: 5 };
		eng.state.novaTimer = 0;
		eng.state.enemies = [makeEnemy(777, 30, 0, { kind: "boss", hp: 10, maxHp: 500 })];
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(eng.state.rerolls).toBe(rerollsBeforeBoss + 1);

		// 6. Balanced level-milestone refills every 8 levels (Lv 8 Reroll, Lv 16 Banish, Lv 24 Skip, Lv 32 Reroll)
		expect(getLevelDraftMilestone(7)).toBeNull();
		expect(getLevelDraftMilestone(8)).toBe("reroll");
		expect(getLevelDraftMilestone(16)).toBe("banish");
		expect(getLevelDraftMilestone(24)).toBe("skip");
		expect(getLevelDraftMilestone(32)).toBe("reroll");

		const mEng = new SurvivalSimEngine(0, "playing");
		mEng.state.player.level = 7;
		mEng.state.player.xpToNext = 10;
		const r0 = mEng.state.rerolls;
		mEng.state.gems.push({ id: 50, x: 0, y: 0, value: 12, tier: 2, magnetized: true, age: 0 });
		mEng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(mEng.state.player.level).toBe(8);
		expect(mEng.state.rerolls).toBe(r0 + 1);
	});
});

describe("Vampire-Survivors-style balance curves & pacing", () => {
	it("scales XP required piecewise-linearly and applies innate per-level HP & Might", () => {
		let prevReq = 0;
		for (let lv = 1; lv <= 50; lv += 1) {
			const req = xpRequiredForLevel(lv);
			expect(req).toBeGreaterThan(prevReq);
			prevReq = req;
		}
		// Brisk early game (Lv 1->2 = 4 XP), sustainable late game without runaway stall
		expect(xpRequiredForLevel(1)).toBe(4);
		expect(xpRequiredForLevel(10)).toBeLessThan(70);
		expect(xpRequiredForLevel(30)).toBeLessThan(420);

		// Per-level innate bonuses
		expect(getPlayerLevelBonuses(1)).toEqual({ bonusMaxHp: 0, mightBonusPct: 0, mightMult: 1 });
		expect(getPlayerLevelBonuses(11).bonusMaxHp).toBe(10 * HP_PER_LEVEL);
		expect(getPlayerLevelBonuses(11).mightBonusPct).toBe(15);
		expect(getPlayerMaxHp(11, 2)).toBe(BASE_MAX_HP + 10 * HP_PER_LEVEL + 40);

		// Live gem collection levels up player and increases maxHp + hp automatically
		const eng = new SurvivalSimEngine(0, "playing");
		eng.state.gems.push({ id: 1, x: 0, y: 0, value: 40, tier: 3, magnetized: true, age: 0 });
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 800, height: 600 });
		expect(eng.state.player.level).toBeGreaterThanOrEqual(4);
		expect(eng.state.player.maxHp).toBe(getPlayerMaxHp(eng.state.player.level, 0));
	});

	it("keeps enemy speed, HP, XP, boss curve, and 7-minute chapter density well-calibrated", () => {
		const checkpoints = [0, 60, 120, 180, 240, 300, 360, 420, 480] as const;
		let prevGhoulHp = 0;
		let prevBossHp = 0;
		let prevRate = 0;

		for (const t of checkpoints) {
			const wave = getWaveProfile(t);
			expect(wave.spawnRate).toBeGreaterThan(prevRate);
			prevRate = wave.spawnRate;

			const swarmer = computeEnemyStats("swarmer", t, false, t > 420);
			const ghoul = computeEnemyStats("ghoul", t, false, t > 420);
			const wraith = computeEnemyStats("wraith", t, false, t > 420);
			const bloater = computeEnemyStats("bloater", t, false, t > 420);
			const knight = computeEnemyStats("knight", t, false, t > 420);
			const necromancer = computeEnemyStats("necromancer", t, false, t > 420);
			const elite = computeEnemyStats("charger", t, true, t > 420);
			const boss = computeEnemyStats("boss", t, false, t > 420);

			// Monotonic HP scaling
			expect(ghoul.maxHp).toBeGreaterThan(prevGhoulHp);
			expect(boss.maxHp).toBeGreaterThan(prevBossHp);
			prevGhoulHp = ghoul.maxHp;
			prevBossHp = boss.maxHp;

			// Non-dashing mobs always stay slower than player base move speed across the 7-min run
			if (t <= 420) {
				expect(swarmer.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(wraith.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(bloater.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(knight.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(necromancer.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(elite.speed).toBeLessThan(BASE_MOVE_SPEED);
				expect(boss.speed).toBeLessThan(BASE_MOVE_SPEED);
			}
			// Elites always drop Tier-3 Crimson Ruby XP (>= 14)
			expect(elite.xpValue).toBeGreaterThanOrEqual(14);
		}

		// Boss HP milestones match our 7-minute duel targets (1:45 ~2.7k, 7:00 Final Overlord ~38k)
		const boss1 = computeEnemyStats("boss", 105, false, false);
		const bossFinal = computeEnemyStats("boss", 420, false, false);
		expect(boss1.maxHp).toBeGreaterThan(2000);
		expect(boss1.maxHp).toBeLessThan(3600);
		expect(bossFinal.maxHp).toBeGreaterThan(30000);
		expect(bossFinal.maxHp).toBeLessThan(48000);
	});
});

describe("SurvivalSimEngine gameplay, new abilities & anti-AFK balance", () => {
	it("fires all 8 weapons including Sanctum Aura & Nightshade Trail and preserves enemy AI", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.skills = {
			arcBolt: 5,
			solarBlades: 5,
			stormCoil: 5,
			frostNova: 5,
			blightFlask: 5,
			phantomDaggers: 5,
			crimsonAura: 5,
			venomTrail: 5,
			focusLens: 3,
			chronoHourglass: 3,
			ritualCenser: 3,
		};
		s.player.hp = 500;
		s.player.maxHp = 500;
		s.boltTimer = 0;
		s.stormTimer = 0;
		s.novaTimer = 0;
		s.flaskTimer = 0;
		s.daggerTimer = 0;
		s.auraTimer = 0;

		s.enemies.push(
			makeEnemy(101, 55, 0, { hp: 5000, maxHp: 5000 }),
			makeEnemy(102, 110, 12, { hp: 5000, maxHp: 5000 }),
			makeEnemy(103, 175, -18, { kind: "charger", hp: 5000, maxHp: 5000, actionTimer: 0 }),
			makeEnemy(104, 240, 20, { kind: "spitter", hp: 5000, maxHp: 5000, actionTimer: 0 }),
		);

		const vp = { width: 1024, height: 640 };
		for (let i = 0; i < 60; i += 1) {
			eng.step(1 / 60, { moveX: 1, moveY: 0 }, vp);
		}

		const damagedAny = s.enemies.some((e) => e.hp < e.maxHp);
		const chilledAny = s.enemies.some((e) => e.chillTimer > 0);
		const venomPools = s.pools.filter((pool) => pool.kind === "venom");
		const blightPools = s.pools.filter((pool) => pool.kind === "blight");

		expect(damagedAny).toBe(true);
		expect(chilledAny).toBe(true);
		expect(venomPools.length).toBeGreaterThan(0);
		expect(blightPools.length).toBeGreaterThan(0);
		expect(s.pools.length).toBeLessThanOrEqual(MAX_POOLS);
		expect(eng.blades.length).toBe(5);
		expect(eng.getAuraVisualInfo().radius).toBeGreaterThan(100);

		const spitterBolts = s.projectiles.some((pr) => !pr.fromPlayer && pr.kind === "spitterBolt");
		const chargerActed = s.enemies.some(
			(e) => e.kind === "charger" && (e.actionTimer > 1 || e.dashTime > 0 || e.telegraphTimer > 0),
		);
		expect(spitterBolts || chargerActed).toBe(true);
	});

	it("punishes standing still against Boss Abyssal Sigils & shoots pixel bossShards", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 200;
		s.player.maxHp = 200;
		s.skills = { ironAegis: 2 }; // Armor = 4, Thorns = 38
		s.elapsed = 180;

		// Boss cycles Pattern 0 (Reaper Ring) -> Pattern 1 (Abyssal Sigils under player!)
		s.enemies.push(
			makeEnemy(500, 180, 0, {
				kind: "boss",
				hp: 5000,
				maxHp: 5000,
				radius: 30,
				actionTimer: 0,
				bossPattern: 0,
			}),
		);

		const vp = { width: 1024, height: 640 };
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		expect(s.projectiles.some((pr) => !pr.fromPlayer && pr.kind === "bossShard")).toBe(true);

		// Force pattern 1 (Abyssal Sigil under stationary player) and let it detonate
		s.enemies[0].actionTimer = 0;
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		expect(s.hazards.length).toBeGreaterThanOrEqual(2);

		const hpBefore = s.player.hp;
		for (let i = 0; i < 75; i += 1) {
			eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		}
		// Standing still inside the sigil hurts the player!
		expect(s.player.hp).toBeLessThan(hpBefore);
	});

	it("triggers evolved Abyssal Mire toxic detonation and Soul Requiem curse + Glacial frostShards", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 200;
		s.player.maxHp = 200;
		s.skills = {
			crimsonAura: 5,
			soulChalice: 1,
			venomTrail: 5,
			astralMagnet: 1,
			frostNova: 5,
			ritualCenser: 1,
		};
		s.evolved = {
			crimsonAura: true,
			venomTrail: true,
			frostNova: true,
		};
		s.auraTimer = 0;
		s.novaTimer = 0;

		s.enemies.push(
			makeEnemy(701, 40, 0, { hp: 500, maxHp: 500, poisonTimer: 0.5 }),
			makeEnemy(702, 50, 10, { hp: 5, maxHp: 5, poisonTimer: 0.5 }),
		);

		eng.step(1 / 60, { moveX: 1, moveY: 0 }, { width: 1024, height: 640 });

		// Soul Requiem cursed the surviving foe
		expect(s.enemies.some((e) => e.curseTimer > 0)).toBe(true);
		// Glacial Cataclysm launched 8 piercing frost shards
		expect(s.projectiles.filter((pr) => pr.kind === "frostShard").length).toBe(8);
		// Abyssal Mire triggered a venomBurst nova on poisoned enemy death
		expect(s.novas.some((n) => n.kind === "venomBurst")).toBe(true);
	});

	it("fires Hunter's Whip, Executioner's Axe, Silver Cross boomerang, and Ember Staff + evolutions", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 200;
		s.player.maxHp = 200;
		s.skills = {
			bloodWhip: 5,
			ironAxe: 5,
			silverCross: 5,
			emberStaff: 5,
			warBracer: 3,
			duskSeal: 3,
			fortuneClover: 3,
			echoRing: 4, // +2 bonus projectiles!
		};
		s.whipTimer = 0;
		s.axeTimer = 0;
		s.crossTimer = 0;
		s.fireballTimer = 0;

		s.enemies.push(
			makeEnemy(801, 65, 0, { hp: 5000, maxHp: 5000 }),
			makeEnemy(802, -65, 0, { hp: 5000, maxHp: 5000 }),
			makeEnemy(803, 95, 10, { hp: 5000, maxHp: 5000 }),
		);

		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 1024, height: 640 });

		// Whip spawned horizontal slashes on both sides and damaged both flank enemies
		expect(s.whipSlashes.length).toBeGreaterThanOrEqual(4);
		expect(s.enemies[0].hp).toBeLessThan(5000);
		expect(s.enemies[1].hp).toBeLessThan(5000);

		// Executioner's Axe spawned gravity-arcing axes (4 base + 2 Echo Ring = 6)
		const axes = s.projectiles.filter((pr) => pr.kind === "axe");
		expect(axes.length).toBe(6);
		expect(axes[0].ay).toBeGreaterThan(0);

		// Silver Cross spawned boomerangs (3 base + 2 Echo Ring = 5) with opposing return accel
		const crosses = s.projectiles.filter((pr) => pr.kind === "cross");
		expect(crosses.length).toBe(5);
		expect(crosses[0].vx * crosses[0].ax + crosses[0].vy * crosses[0].ay).toBeLessThan(0);

		// Ember Staff spawned fireballs (4 base + 2 Echo Ring = 6) with splash radius
		const fireballs = s.projectiles.filter((pr) => pr.kind === "fireball");
		expect(fireballs.length).toBe(6);
		expect(fireballs[0].splashRadius).toBeGreaterThan(0);

		// Step forward so fireballs detonate & boomerangs reverse!
		let sawFireBurst = false;
		let sawReturnedCross = false;
		for (let i = 0; i < 65; i += 1) {
			eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 1024, height: 640 });
			if (s.novas.some((n) => n.kind === "fireBurst")) sawFireBurst = true;
			if (s.projectiles.some((pr) => pr.kind === "cross" && pr.returned)) sawReturnedCross = true;
		}
		expect(sawFireBurst).toBe(true);
		expect(sawReturnedCross).toBe(true);

		// Now evolve all 4 and verify Death Spiral (360°), Heaven Sword, Inferno Meteor, Sanguine Lash
		s.projectiles.length = 0;
		s.whipSlashes.length = 0;
		s.evolved = {
			bloodWhip: true,
			ironAxe: true,
			silverCross: true,
			emberStaff: true,
		};
		s.whipTimer = 0;
		s.axeTimer = 0;
		s.crossTimer = 0;
		s.fireballTimer = 0;

		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 1024, height: 640 });

		expect(s.whipSlashes.some((w) => w.evolved)).toBe(true);
		expect(s.projectiles.filter((pr) => pr.kind === "deathAxe").length).toBe(10); // 8 + 2 Echo Ring
		expect(s.projectiles.filter((pr) => pr.kind === "heavenSword").length).toBe(5); // 3 + 2 Echo Ring
		expect(s.projectiles.filter((pr) => pr.kind === "meteor").length).toBe(6); // 4 + 2 Echo Ring
	});

	it("fires Runetracer wall-ricochet, Crypt Bone mob-ricochet, Dusk Raven familiar, and their evolutions", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 300;
		s.player.maxHp = 300;
		s.skills = {
			runeChakram: 5,
			cryptBone: 5,
			duskFamiliar: 5,
			mirrorShard: 3,
			cursedSkull: 3,
			royalCrown: 3,
		};
		s.chakramTimer = 0;
		s.boneTimer = 0;
		s.ravenTimer = 0;
		s.enemies.push(
			makeEnemy(811, 150, 0, { hp: 5000, maxHp: 5000 }),
			makeEnemy(812, 220, 40, { hp: 5000, maxHp: 5000 }),
		);

		const vp = { width: 640, height: 420 };
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);

		expect(s.projectiles.some((pr) => pr.kind === "chakram")).toBe(true);
		expect(s.projectiles.some((pr) => pr.kind === "bone")).toBe(true);
		expect(s.projectiles.some((pr) => pr.kind === "ravenFeather")).toBe(true);
		expect(eng.ravens.length).toBe(1);

		// Evolve all 3 and verify Prism Supernova, Ossuary Storm, and Twin Eclipse Sovereign Ravens
		s.projectiles.length = 0;
		s.evolved = { runeChakram: true, cryptBone: true, duskFamiliar: true };
		s.chakramTimer = 0;
		s.boneTimer = 0;
		s.ravenTimer = 0;

		eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		expect(eng.ravens.length).toBe(2);
		expect(s.projectiles.some((pr) => pr.kind === "prismStar")).toBe(true);
		expect(s.projectiles.some((pr) => pr.kind === "ossuarySkull")).toBe(true);
		expect(s.projectiles.some((pr) => pr.kind === "eclipseFeather")).toBe(true);
	});

	it("exercises Wraith phasing, Bloater cinderBlast chain pop, Knight armor KB resist, and Necromancer summoning", () => {
		// Across the 7 themed chapters, every regular enemy family gets its spotlight and Min 6 combines the full vanguard
		const allChapterKinds = new Set<string>();
		for (const t of [0, 60, 120, 180, 240, 300]) {
			for (const [k] of getWaveProfile(t).spawnTable) allChapterKinds.add(k);
		}
		for (const k of [
			"swarmer",
			"ghoul",
			"wraith",
			"charger",
			"spitter",
			"gargoyle",
			"bloater",
			"knight",
			"vampire",
			"necromancer",
			"executioner",
			"golem",
		] as const) {
			expect(allChapterKinds.has(k)).toBe(true);
		}
		// Min 1 spotlights pure Bats & Skeletons so players learn the opening rhythm cleanly
		expect(getWaveProfile(10).spawnTable.map(([k]) => k)).toEqual(["swarmer", "ghoul"]);
		expect(pickWaveEnemyKind(getWaveProfile(300), 0.999)).toBe("golem");

		// 1. Cinder Husk (bloater) spawns a telegraphed cinderBlast on death that damages nearby foes & stationary player
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 200;
		s.player.maxHp = 200;
		s.skills = { frostNova: 3 };
		s.novaTimer = 0;

		s.enemies.push(
			makeEnemy(901, 20, 0, { kind: "bloater", hp: 10, maxHp: 120, damage: 18 }),
			makeEnemy(902, 42, 0, { kind: "knight", hp: 500, maxHp: 500 }),
		);

		const vp = { width: 1024, height: 640 };
		eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);

		// Bloater died -> spawned a cinderBlast hazard!
		const cinder = s.hazards.find((h) => h.kind === "cinderBlast");
		expect(cinder).toBeDefined();
		const knightHpBeforeBlast = s.enemies[0].hp;
		const playerHpBeforeBlast = s.player.hp;

		// Step ~0.8s without moving so cinderBlast detonates
		for (let i = 0; i < 50; i += 1) {
			eng.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		}
		expect(s.enemies[0].hp).toBeLessThan(knightHpBeforeBlast);
		expect(s.player.hp).toBeLessThan(playerHpBeforeBlast);

		// 2. Crypt Necromancer telegraphs and summons 2 Crypt Bats (swarmer), or fires hexBolt at cap
		const eng2 = new SurvivalSimEngine(0, "playing");
		const s2 = eng2.state;
		s2.skills = {};
		s2.enemies.push(
			makeEnemy(950, 260, 0, {
				kind: "necromancer",
				hp: 300,
				maxHp: 300,
				actionTimer: 0,
			}),
		);
		for (let i = 0; i < 55; i += 1) {
			eng2.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		}
		expect(s2.enemies.filter((e) => e.kind === "swarmer").length).toBeGreaterThanOrEqual(2);

		// At enemy cap, Necromancer casts hexBolt instead of over-spawning
		for (let k = 0; k < 90; k += 1) {
			s2.enemies.push(makeEnemy(2000 + k, 400 + k, 400, { kind: "ghoul", hp: 200, maxHp: 200 }));
		}
		s2.enemies[0].actionTimer = 0;
		s2.enemies[0].telegraphTimer = 0;
		for (let i = 0; i < 55; i += 1) {
			eng2.step(1 / 60, { moveX: 0, moveY: 0 }, vp);
		}
		expect(s2.projectiles.some((pr) => !pr.fromPlayer && pr.kind === "hexBolt")).toBe(true);
	});

	it("merges XP gems past MAX_GEMS and enforces VFX caps cleanly", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.player.hp = 9999;
		s.player.maxHp = 9999;
		s.skills = { frostNova: 5, focusLens: 5 };
		s.novaTimer = 0;

		for (let i = 0; i < 200; i += 1) {
			const a = (i / 200) * TAU;
			const r = 30 + (i % 8) * 14;
			s.enemies.push(
				makeEnemy(1000 + i, Math.cos(a) * r, Math.sin(a) * r, {
					kind: "swarmer",
					hp: 5,
					maxHp: 5,
					xpValue: 2,
				}),
			);
		}

		eng.step(1 / 60, { moveX: 0, moveY: 0 }, { width: 1024, height: 640 });

		expect(s.player.kills).toBe(200);
		expect(s.enemies.length).toBe(0);
		expect(s.gems.length).toBeLessThanOrEqual(MAX_GEMS);
		expect(s.particles.length).toBeLessThanOrEqual(MAX_PARTICLES);
		expect(s.scorches.length).toBeLessThanOrEqual(MAX_SCORCHES);
		expect(s.texts.length).toBeLessThanOrEqual(MAX_TEXTS);

		const totalGemXp = s.gems.reduce((sum, g) => sum + g.value, 0);
		expect(totalGemXp).toBe(400);
	});

	it("scales smoothly at 600 enemies with all evolved weapons and zero NaNs", () => {
		const eng = new SurvivalSimEngine(0, "playing");
		const s = eng.state;
		s.skills = {
			arcBolt: 5,
			solarBlades: 5,
			stormCoil: 5,
			frostNova: 5,
			blightFlask: 5,
			phantomDaggers: 5,
			crimsonAura: 5,
			venomTrail: 5,
			swiftBoots: 5,
			astralMagnet: 5,
			vitalHeart: 5,
			focusLens: 5,
			ironAegis: 5,
			chronoHourglass: 5,
			ritualCenser: 5,
			soulChalice: 5,
			bloodWhip: 5,
			ironAxe: 5,
			silverCross: 5,
			emberStaff: 5,
			warBracer: 5,
			duskSeal: 5,
			fortuneClover: 5,
			echoRing: 5,
			runeChakram: 5,
			cryptBone: 5,
			duskFamiliar: 5,
			mirrorShard: 5,
			cursedSkull: 5,
			royalCrown: 5,
		};
		const allEvolved: Partial<Record<WeaponId, boolean>> = {};
		for (const w of WEAPON_IDS) allEvolved[w] = true;
		s.evolved = allEvolved;

		s.player.hp = 999_999;
		s.player.maxHp = 999_999;

		for (let i = 0; i < 600; i += 1) {
			const a = (i / 600) * TAU * 7;
			const r = 45 + (i % 45) * 8;
			s.enemies.push(
				makeEnemy(i + 1, Math.cos(a) * r, Math.sin(a) * r, {
					kind: i % 10 === 0 ? "spitter" : i % 7 === 0 ? "charger" : "swarmer",
					hp: 50_000,
					maxHp: 50_000,
				}),
			);
		}

		const vp = { width: 1280, height: 720 };
		const input = { moveX: 0.7, moveY: 0.4 };
		const frames = 120;
		const t0 = performance.now();
		for (let f = 0; f < frames; f += 1) {
			eng.step(1 / 60, input, vp);
		}
		const msPerFrame = (performance.now() - t0) / frames;

		expect(msPerFrame).toBeLessThan(6);
		expect(Number.isFinite(s.player.x)).toBe(true);
		expect(Number.isFinite(s.player.y)).toBe(true);
		for (const e of s.enemies) {
			expect(Number.isFinite(e.x)).toBe(true);
			expect(Number.isFinite(e.y)).toBe(true);
		}
	});
});
