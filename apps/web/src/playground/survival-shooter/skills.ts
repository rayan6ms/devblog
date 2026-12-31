import {
	type DraftChoice,
	type PassiveId,
	type SkillDef,
	type SkillId,
	type SkillStatDelta,
	type WeaponId,
	clamp,
} from "./types";

export const BASE_MOVE_SPEED = 182;
export const BASE_PICKUP_RADIUS = 84;
export const BASE_MAX_HP = 100;
export const BASE_CRIT_CHANCE = 0.06;

export const SKILL_DEFS: Record<SkillId, SkillDef> = {
	arcBolt: {
		id: "arcBolt",
		name: "Arc Bolt",
		category: "weapon",
		color: "#67c6e3",
		accent: "#d1f0fa",
		maxLevel: 5,
		shortTag: "Auto-Aim",
		summary: "Fires glowing arcane bolts at the nearest enemy.",
	},
	solarBlades: {
		id: "solarBlades",
		name: "Solar Blades",
		category: "weapon",
		color: "#e5b85c",
		accent: "#fae8b4",
		maxLevel: 5,
		shortTag: "Orbiting",
		summary: "Spinning scythes orbit around you, slicing and pushing enemies back.",
	},
	stormCoil: {
		id: "stormCoil",
		name: "Storm Coil",
		category: "weapon",
		color: "#b794f6",
		accent: "#e8ddff",
		maxLevel: 5,
		shortTag: "Chain Lightning",
		summary: "Strikes a nearby foe with lightning that arcs across a pack.",
	},
	frostNova: {
		id: "frostNova",
		name: "Frost Nova",
		category: "weapon",
		color: "#8cd9f0",
		accent: "#dff6fc",
		maxLevel: 5,
		shortTag: "Freeze Ring",
		summary: "Bursts an icy shockwave around you that damages and slows foes.",
	},
	blightFlask: {
		id: "blightFlask",
		name: "Blight Flask",
		category: "weapon",
		color: "#62c96b",
		accent: "#d3f7d6",
		maxLevel: 5,
		shortTag: "Poison Pool",
		summary: "Hurls glass flasks that shatter into bubbling poison pools.",
	},
	phantomDaggers: {
		id: "phantomDaggers",
		name: "Phantom Daggers",
		category: "weapon",
		color: "#e05263",
		accent: "#fcd4d9",
		maxLevel: 5,
		shortTag: "Forward Volley",
		summary: "Throws a spread of piercing daggers in the direction you move.",
	},
	swiftBoots: {
		id: "swiftBoots",
		name: "Swift Boots",
		category: "passive",
		color: "#5ec49b",
		accent: "#ccf2e2",
		maxLevel: 5,
		shortTag: "Move Speed",
		summary: "Increases movement speed so you can kite swarms and dodge dashes.",
	},
	astralMagnet: {
		id: "astralMagnet",
		name: "Astral Magnet",
		category: "passive",
		color: "#6aa4e8",
		accent: "#d6e8fc",
		maxLevel: 5,
		shortTag: "XP Magnet",
		summary: "Pulls XP gems from farther away and boosts all XP earned.",
	},
	vitalHeart: {
		id: "vitalHeart",
		name: "Vital Heart",
		category: "passive",
		color: "#d9485b",
		accent: "#f7ccd2",
		maxLevel: 5,
		shortTag: "Max HP & Regen",
		summary: "Raises Max HP, heals you immediately, and regenerates health over time.",
	},
	focusLens: {
		id: "focusLens",
		name: "Brutal Might",
		category: "passive",
		color: "#e59c45",
		accent: "#fce3bd",
		maxLevel: 5,
		shortTag: "All Damage & Crit",
		summary: "Makes all your weapons deal higher damage and land more critical hits.",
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

export const ALL_SKILL_IDS: readonly SkillId[] = [...WEAPON_IDS, ...PASSIVE_IDS];

// --- Single-source-of-truth stat calculators used by both simulation & draft cards ---

export function getArcBoltStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const count = l === 1 ? 1 : l === 2 || l === 3 ? 2 : l === 4 ? 3 : 4;
	const damage = [16, 20, 22, 26, 30][l - 1];
	const cooldown = [0.72, 0.65, 0.58, 0.52, 0.44][l - 1];
	const pierce = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	return { count, damage, cooldown, pierce, knockback: 72 };
}

export function getSolarBladesStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 3, 4, 5][l - 1];
	const damage = [15, 18, 22, 26, 31][l - 1];
	const radius = 64 + l * 6;
	const rotSpeed = 2.4 + l * 0.36;
	const knockback = 78 + l * 12;
	const hitCooldown = 0.38;
	return { count, damage, radius, rotSpeed, knockback, hitCooldown };
}

export function getStormCoilStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const arcs = l === 5 ? 2 : 1;
	const jumps = [3, 4, 4, 5, 6][l - 1];
	const damage = [20, 25, 29, 34, 39][l - 1];
	const cooldown = [2.25, 2.0, 1.72, 1.52, 1.32][l - 1];
	const range = 285 + l * 26;
	return { arcs, jumps, damage, cooldown, range };
}

export function getFrostNovaStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const damage = [16, 21, 27, 33, 40][l - 1];
	const radius = [115, 136, 154, 174, 198][l - 1];
	const cooldown = [4.4, 3.95, 3.5, 3.1, 2.75][l - 1];
	const chillDuration = [1.8, 2.2, 2.5, 2.9, 3.3][l - 1];
	const knockback = 88 + l * 8;
	return { damage, radius, cooldown, chillDuration, knockback };
}

export function getBlightFlaskStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const count = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	const poolDps = [20, 26, 30, 36, 44][l - 1];
	const poolRadius = [54, 64, 70, 78, 88][l - 1];
	const poolDuration = [3.1, 3.5, 3.8, 4.3, 4.8][l - 1];
	const cooldown = [3.4, 3.05, 2.8, 2.45, 2.15][l - 1];
	return { count, poolDps, poolRadius, poolDuration, cooldown };
}

export function getPhantomDaggersStats(lv: number) {
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 3, 4, 6][l - 1];
	const damage = [18, 22, 25, 30, 35][l - 1];
	const cooldown = [1.12, 1.0, 0.86, 0.76, 0.64][l - 1];
	const pierce = l >= 3 ? 3 : 2;
	return { count, damage, cooldown, pierce, knockback: 62 };
}

export function getSwiftBootsStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const bonusPct = l * 9;
	return {
		bonusPct,
		moveSpeed: Math.round(BASE_MOVE_SPEED * (1 + bonusPct / 100)),
	};
}

export function getAstralMagnetStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const radiusPct = l * 30;
	const xpBonusPct = l * 7;
	return {
		radiusPct,
		pickupRadius: Math.round(BASE_PICKUP_RADIUS * (1 + radiusPct / 100)),
		xpBonusPct,
		xpMult: 1 + xpBonusPct / 100,
	};
}

export function getVitalHeartStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const maxHp = BASE_MAX_HP + l * 20;
	const regenPerSec = [0, 0.3, 0.6, 0.9, 1.2, 1.6][l];
	const instantHeal = l === 5 ? 40 : l > 0 ? 20 : 0;
	return { maxHp, regenPerSec, instantHeal };
}

export function getFocusLensStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const dmgBonusPct = l * 12;
	const critBonusPct = l * 6;
	return {
		dmgBonusPct,
		dmgMult: 1 + dmgBonusPct / 100,
		critBonusPct,
		critChance: BASE_CRIT_CHANCE + critBonusPct / 100,
	};
}

function fmtSec(sec: number): string {
	return `${sec.toFixed(2).replace(/0$/, "").replace(/\.$/, "")}s`;
}

export function describeSkillStats(id: SkillId, nextLevel: number): SkillStatDelta[] {
	const isNew = nextLevel <= 1;
	const prev = Math.max(0, nextLevel - 1);

	switch (id) {
		case "arcBolt": {
			const n = getArcBoltStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
					{ label: "Bolts", value: `${n.count}` },
				];
			}
			const p = getArcBoltStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Bolts", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.pierce !== p.pierce)
				out.push({ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "solarBlades": {
			const n = getSolarBladesStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Scythes", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Effect", value: "Knockback" },
				];
			}
			const p = getSolarBladesStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Scythes", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			out.push({
				label: "Spin Speed",
				value: `+${Math.round(((n.rotSpeed - p.rotSpeed) / p.rotSpeed) * 100)}%`,
			});
			return out;
		}
		case "stormCoil": {
			const n = getStormCoilStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Chains", value: `${n.jumps} foes` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getStormCoilStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.arcs !== p.arcs) out.push({ label: "Bolts", before: `${p.arcs}`, value: `${n.arcs}` });
			if (n.jumps !== p.jumps)
				out.push({ label: "Chains", before: `${p.jumps}`, value: `${n.jumps}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "frostNova": {
			const n = getFrostNovaStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Slow", value: `${n.chillDuration.toFixed(1)}s` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getFrostNovaStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.radius !== p.radius) {
				out.push({
					label: "Area",
					value: `+${Math.round(((n.radius - p.radius) / p.radius) * 100)}%`,
				});
			}
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "blightFlask": {
			const n = getBlightFlaskStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Flasks", value: `${n.count}` },
					{ label: "Poison", value: `${n.poolDps}/s` },
					{ label: "Duration", value: `${n.poolDuration.toFixed(1)}s` },
				];
			}
			const p = getBlightFlaskStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Flasks", before: `${p.count}`, value: `${n.count}` });
			if (n.poolDps !== p.poolDps)
				out.push({ label: "Poison", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` });
			if (n.poolRadius !== p.poolRadius) {
				out.push({
					label: "Pool Area",
					value: `+${Math.round(((n.poolRadius - p.poolRadius) / p.poolRadius) * 100)}%`,
				});
			}
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "phantomDaggers": {
			const n = getPhantomDaggersStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Daggers", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Pierce", value: `${n.pierce} foes` },
				];
			}
			const p = getPhantomDaggersStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Daggers", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.pierce !== p.pierce)
				out.push({ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "swiftBoots": {
			const n = getSwiftBootsStats(nextLevel);
			if (isNew) {
				return [{ label: "Move Speed", value: `+${n.bonusPct}%` }];
			}
			const p = getSwiftBootsStats(prev);
			return [
				{
					label: "Move Speed",
					before: `+${p.bonusPct}%`,
					value: `+${n.bonusPct}%`,
				},
			];
		}
		case "astralMagnet": {
			const n = getAstralMagnetStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Pickup Range", value: `+${n.radiusPct}%` },
					{ label: "XP Bonus", value: `+${n.xpBonusPct}%` },
				];
			}
			const p = getAstralMagnetStats(prev);
			return [
				{ label: "Pickup Range", before: `+${p.radiusPct}%`, value: `+${n.radiusPct}%` },
				{ label: "XP Bonus", before: `+${p.xpBonusPct}%`, value: `+${n.xpBonusPct}%` },
			];
		}
		case "vitalHeart": {
			const n = getVitalHeartStats(nextLevel);
			const p = getVitalHeartStats(prev);
			return [
				{ label: "Max HP", before: `${p.maxHp}`, value: `${n.maxHp}` },
				{ label: "Heal Now", value: `+${n.instantHeal} HP` },
				{
					label: "Regen",
					before: isNew ? undefined : `${p.regenPerSec.toFixed(1)}/s`,
					value: `${n.regenPerSec.toFixed(1)}/s`,
				},
			];
		}
		case "focusLens": {
			const n = getFocusLensStats(nextLevel);
			if (isNew) {
				return [
					{ label: "All Damage", value: `+${n.dmgBonusPct}%` },
					{ label: "Crit Chance", value: `+${n.critBonusPct}%` },
				];
			}
			const p = getFocusLensStats(prev);
			return [
				{ label: "All Damage", before: `+${p.dmgBonusPct}%`, value: `+${n.dmgBonusPct}%` },
				{ label: "Crit Chance", before: `+${p.critBonusPct}%`, value: `+${n.critBonusPct}%` },
			];
		}
	}
}

export function describeSkillUpgrade(id: SkillId, nextLevel: number): string[] {
	return describeSkillStats(id, nextLevel).map((s) =>
		s.before ? `${s.label}: ${s.before} → ${s.value}` : `${s.label}: ${s.value}`,
	);
}

export function xpRequiredForLevel(level: number): number {
	// Brisk early leveling (Lv 2 at ~6s, Lv 6 around 60s), smooth ramp so a 5-min run finishes around Lv 17-21
	return Math.round(5 + (level - 1) * 6 + Math.pow(level - 1, 1.62) * 1.75);
}

export function buildDraftChoices(
	owned: Partial<Record<SkillId, number>>,
	playerLevel: number,
): DraftChoice[] {
	const available: Array<{ id: SkillId; nextLevel: number; weight: number }> = [];

	const ownedWeapons = WEAPON_IDS.filter((id) => (owned[id] ?? 0) > 0).length;

	for (const id of ALL_SKILL_IDS) {
		const def = SKILL_DEFS[id];
		const cur = owned[id] ?? 0;
		if (cur >= def.maxLevel) continue;

		// Favor offering a second & third weapon early so builds come online fast
		let weight = 1;
		if (def.category === "weapon") {
			if (cur === 0 && ownedWeapons < 3 && playerLevel <= 5) {
				weight = 2.4;
			} else if (cur > 0) {
				weight = 1.55;
			}
		} else if (cur > 0) {
			weight = 1.25;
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
		const currentLevel = owned[chosen.id] ?? 0;
		const stats = describeSkillStats(chosen.id, chosen.nextLevel);
		picked.push({
			id: chosen.id,
			currentLevel,
			nextLevel: chosen.nextLevel,
			isNew: currentLevel === 0,
			isMax: chosen.nextLevel >= def.maxLevel,
			summary: def.summary,
			changes: stats.map((s) =>
				s.before ? `${s.label}: ${s.before} → ${s.value}` : `${s.label}: ${s.value}`,
			),
			stats,
		});
	}

	return picked;
}
