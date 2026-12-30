import {
	type DraftChoice,
	type PassiveId,
	type SkillDef,
	type SkillId,
	type WeaponId,
} from "./types";

export const SKILL_DEFS: Record<SkillId, SkillDef> = {
	arcBolt: {
		id: "arcBolt",
		name: "Arc Bolt",
		category: "weapon",
		color: "#38bdf8",
		accent: "#bae6fd",
		maxLevel: 5,
		shortTag: "Auto-Aim",
		summary: "Fires glowing plasma bolts at the nearest threat.",
		levelNotes: [
			"Fires plasma bolts at the closest enemy",
			"+1 projectile & +25% damage",
			"+1 pierce & faster cadence",
			"+1 projectile & +30% damage",
			"OVERCHARGE: 4 rapid piercing hyper-bolts",
		],
	},
	solarBlades: {
		id: "solarBlades",
		name: "Solar Blades",
		category: "weapon",
		color: "#fbbf24",
		accent: "#fef08a",
		maxLevel: 5,
		shortTag: "Orbital",
		summary: "Spinning golden scythes orbit you, knocking back swarms.",
		levelNotes: [
			"Summons 2 orbiting solar blades",
			"+1 blade & faster rotation",
			"+25% damage & wider orbit",
			"+1 blade & stronger knockback",
			"OVERCHARGE: 5 blazing high-speed scythes",
		],
	},
	stormCoil: {
		id: "stormCoil",
		name: "Storm Coil",
		category: "weapon",
		color: "#a78bfa",
		accent: "#ede9fe",
		maxLevel: 5,
		shortTag: "Chain",
		summary: "Calls down crackling lightning that chains across foes.",
		levelNotes: [
			"Strikes a nearby enemy, chaining to 2 more",
			"+1 chain jump & +25% damage",
			"Faster strike cooldown & wider range",
			"+2 chain jumps & +25% damage",
			"OVERCHARGE: Twin 7-target storm arcs",
		],
	},
	frostNova: {
		id: "frostNova",
		name: "Frost Nova",
		category: "weapon",
		color: "#67e8f9",
		accent: "#cffafe",
		maxLevel: 5,
		shortTag: "Chill AoE",
		summary: "Emits a freezing pulse ring that damages and slows hordes.",
		levelNotes: [
			"Freezing ring damages & chills nearby foes",
			"+22% radius & longer chill",
			"Faster cooldown & +35% damage",
			"+22% radius & deeper slow",
			"OVERCHARGE: Massive shattering glacial blast",
		],
	},
	blightFlask: {
		id: "blightFlask",
		name: "Blight Flask",
		category: "weapon",
		color: "#4ade80",
		accent: "#dcfce7",
		maxLevel: 5,
		shortTag: "Zone DoT",
		summary: "Lobs alchemical flasks that melt clusters over time.",
		levelNotes: [
			"Throws a flask leaving a toxic pool",
			"+25% pool size & damage",
			"Throws 2 flasks at separate clusters",
			"Faster cooldown & longer pool duration",
			"OVERCHARGE: 3 massive high-burn pools",
		],
	},
	phantomDaggers: {
		id: "phantomDaggers",
		name: "Phantom Daggers",
		category: "weapon",
		color: "#fb7185",
		accent: "#ffe4e6",
		maxLevel: 5,
		shortTag: "Facing Fan",
		summary: "Launches piercing crimson blades in your movement direction.",
		levelNotes: [
			"Fires 2 piercing daggers forward",
			"+1 dagger & +25% damage",
			"Faster volley & +1 pierce",
			"+2 daggers in a wide fan",
			"OVERCHARGE: Rapid 6-dagger crimson barrage",
		],
	},
	swiftBoots: {
		id: "swiftBoots",
		name: "Swift Boots",
		category: "passive",
		color: "#34d399",
		accent: "#a7f3d0",
		maxLevel: 5,
		shortTag: "Mobility",
		summary: "Boosts movement speed for weaving through dense waves.",
		levelNotes: [
			"+12% Move Speed",
			"+24% Move Speed",
			"+36% Move Speed",
			"+48% Move Speed",
			"+60% Move Speed",
		],
	},
	astralMagnet: {
		id: "astralMagnet",
		name: "Astral Magnet",
		category: "passive",
		color: "#60a5fa",
		accent: "#dbeafe",
		maxLevel: 5,
		shortTag: "XP & Pull",
		summary: "Expands gem pickup range and increases XP gained.",
		levelNotes: [
			"+35% Magnet Radius & +12% XP",
			"+70% Magnet Radius & +24% XP",
			"+105% Magnet Radius & +36% XP",
			"+140% Magnet Radius & +48% XP",
			"+180% Magnet Radius & +60% XP",
		],
	},
	vitalHeart: {
		id: "vitalHeart",
		name: "Vital Heart",
		category: "passive",
		color: "#f43f5e",
		accent: "#fecdd3",
		maxLevel: 5,
		shortTag: "Vitality",
		summary: "Increases Max HP, restores health, and adds steady regen.",
		levelNotes: [
			"+20 Max HP, Heal 25 & +0.6 HP/s",
			"+40 Max HP, Heal 25 & +1.2 HP/s",
			"+60 Max HP, Heal 25 & +1.8 HP/s",
			"+80 Max HP, Heal 25 & +2.4 HP/s",
			"+100 Max HP, Full Heal & +3.2 HP/s",
		],
	},
	focusLens: {
		id: "focusLens",
		name: "Focus Lens",
		category: "passive",
		color: "#f59e0b",
		accent: "#fde68a",
		maxLevel: 5,
		shortTag: "Power",
		summary: "Amplifies all weapon damage and critical hit chance.",
		levelNotes: [
			"+15% All Damage & +8% Crit",
			"+30% All Damage & +16% Crit",
			"+45% All Damage & +24% Crit",
			"+60% All Damage & +32% Crit",
			"+80% All Damage & +40% Crit",
		],
	},
};

export const WEAPON_IDS: readonly WeaponId[] = [
	"arcBolt",
	"solarBlades",
	"stormCoil",
	"frostNova",
	"blightFlask",
	"phantomDaggers",
];

export const PASSIVE_IDS: readonly PassiveId[] = [
	"swiftBoots",
	"astralMagnet",
	"vitalHeart",
	"focusLens",
];

export const ALL_SKILL_IDS: readonly SkillId[] = [
	...WEAPON_IDS,
	...PASSIVE_IDS,
];

export function xpRequiredForLevel(level: number): number {
	// Brisk early leveling (~6-8s to Lv 2), smooth Vampire Survivors curve later
	return Math.round(5 + (level - 1) * 7 + Math.pow(level - 1, 1.55) * 1.8);
}

export function buildDraftChoices(
	owned: Partial<Record<SkillId, number>>,
	playerLevel: number,
): DraftChoice[] {
	const available: Array<{ id: SkillId; nextLevel: number; weight: number }> =
		[];

	const ownedWeapons = WEAPON_IDS.filter((id) => (owned[id] ?? 0) > 0).length;

	for (const id of ALL_SKILL_IDS) {
		const def = SKILL_DEFS[id];
		const cur = owned[id] ?? 0;
		if (cur >= def.maxLevel) continue;

		// Favor offering a second weapon early so the build feels exciting by Lv 2-3!
		let weight = 1;
		if (def.category === "weapon") {
			if (cur === 0 && ownedWeapons < 3 && playerLevel <= 5) {
				weight = 2.4;
			} else if (cur > 0) {
				weight = 1.6;
			}
		} else if (cur > 0) {
			weight = 1.3;
		}
		available.push({ id, nextLevel: cur + 1, weight });
	}

	const picked: DraftChoice[] = [];
	const pool = [...available];
	while (picked.length < 3 && pool.length > 0) {
		const totalWeight = pool.reduce((s, item) => s + item.weight, 0);
		let roll = Math.random() * totalWeight;
		let chosenIdx = 0;
		for (let i = 0; i < pool.length; i += 1) {
			roll -= pool[i].weight;
			if (roll <= 0) {
				chosenIdx = i;
				break;
			}
		}
		const chosen = pool.splice(chosenIdx, 1)[0];
		const def = SKILL_DEFS[chosen.id];
		picked.push({
			id: chosen.id,
			nextLevel: chosen.nextLevel,
			isNew: chosen.nextLevel === 1,
			description:
				def.levelNotes[chosen.nextLevel - 1] ?? def.summary,
		});
	}

	return picked;
}
