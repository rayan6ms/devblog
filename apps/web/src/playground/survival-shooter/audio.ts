let audioCtx: AudioContext | null = null;
let masterOut: AudioNode | null = null;
let sharedNoiseBuf: AudioBuffer | null = null;

let gemStreak = 0;
let lastGemAt = 0;
let activeVoices = 0;
const MAX_COMBAT_VOICES = 14;
const lastPlayedAt: Record<string, number> = {};

function getCtx(): AudioContext | null {
	if (typeof window === "undefined") return null;
	if (!audioCtx) {
		const Ctor =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctor) return null;
		audioCtx = new Ctor();
		masterOut = null;
		sharedNoiseBuf = null;
	}
	if (audioCtx.state === "suspended") {
		void audioCtx.resume().catch(() => {});
	}
	return audioCtx;
}

/** Shared master bus with gentle soft-limiter so overlapping late-game combat SFX never clip. */
function getOutput(ctx: AudioContext): AudioNode {
	if (masterOut) return masterOut;
	const masterGain = ctx.createGain();
	masterGain.gain.value = 0.92;
	if (typeof ctx.createDynamicsCompressor === "function") {
		const comp = ctx.createDynamicsCompressor();
		comp.threshold.value = -14;
		comp.knee.value = 18;
		comp.ratio.value = 6;
		comp.attack.value = 0.004;
		comp.release.value = 0.12;
		masterGain.connect(comp);
		comp.connect(ctx.destination);
	} else {
		masterGain.connect(ctx.destination);
	}
	masterOut = masterGain;
	return masterOut;
}

/** Single pre-baked 0.28s white-noise buffer reused across all percussive/impact/explosion SFX (zero GC). */
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
	if (sharedNoiseBuf && sharedNoiseBuf.sampleRate === ctx.sampleRate) {
		return sharedNoiseBuf;
	}
	const len = Math.max(1, Math.floor(ctx.sampleRate * 0.28));
	const buf = ctx.createBuffer(1, len, ctx.sampleRate);
	const data = buf.getChannelData(0);
	for (let i = 0; i < len; i += 1) {
		data[i] = Math.random() * 2 - 1;
	}
	sharedNoiseBuf = buf;
	return buf;
}

function jitter(amount = 0.06): number {
	return 1 + (Math.random() * 2 - 1) * amount;
}

/** Rate-limits noisy combat SFX and enforces a global polyphony cap so swarm storms never clip or stutter. */
function canPlayCombatSfx(channel: string, cooldownMs: number, headroom = 0): boolean {
	if (activeVoices >= MAX_COMBAT_VOICES + headroom) return false;
	const nowMs = performance.now();
	const prev = lastPlayedAt[channel] ?? 0;
	if (nowMs - prev < cooldownMs) return false;
	lastPlayedAt[channel] = nowMs;
	return true;
}

function attachVoiceCleanup(src: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
	activeVoices += 1;
	src.onended = () => {
		activeVoices = Math.max(0, activeVoices - 1);
		try {
			src.disconnect();
		} catch {
			// Ignore already-disconnected source
		}
		for (let i = 0; i < nodes.length; i += 1) {
			try {
				nodes[i].disconnect();
			} catch {
				// Ignore already-disconnected node
			}
		}
	};
}

function attachUiCleanup(src: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
	src.onended = () => {
		try {
			src.disconnect();
		} catch {
			// Ignore
		}
		for (let i = 0; i < nodes.length; i += 1) {
			try {
				nodes[i].disconnect();
			} catch {
				// Ignore
			}
		}
	};
}

/** Plays a short filtered noise burst for retro crunch, shatters, swishes, and explosions. */
function playNoiseBurst(
	ctx: AudioContext,
	startTime: number,
	duration: number,
	volume: number,
	filterType: BiquadFilterType,
	freqStart: number,
	freqEnd: number,
	q = 1.2,
	countVoice = true,
): void {
	const src = ctx.createBufferSource();
	src.buffer = getNoiseBuffer(ctx);
	const filter = ctx.createBiquadFilter();
	filter.type = filterType;
	filter.Q.value = q;
	filter.frequency.setValueAtTime(freqStart, startTime);
	if (freqEnd !== freqStart) {
		filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
	}
	const gain = ctx.createGain();
	gain.gain.setValueAtTime(volume, startTime);
	gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

	src.connect(filter);
	filter.connect(gain);
	gain.connect(getOutput(ctx));
	if (countVoice) {
		attachVoiceCleanup(src, filter, gain);
	} else {
		attachUiCleanup(src, filter, gain);
	}
	src.start(startTime);
	src.stop(startTime + Math.min(0.27, duration + 0.01));
}

// ============================================================================
// COMBAT IMPACTS, KILLS & WEAPON ATTACKS
// ============================================================================

/** Tactile Vampire Survivors–style soft percussive enemy hit thwack (+ crisp bright chime on Crits). */
export function playEnemyHitSound(enabled: boolean, crit = false) {
	if (!enabled || !canPlayCombatSfx(crit ? "crit" : "hit", crit ? 72 : 52)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const j = jitter(0.09);

	// Soft crisp body pop (sits gently beneath weapons without fatiguing ears)
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = crit ? "triangle" : "sine";
	osc.frequency.setValueAtTime((crit ? 310 : 195) * j, now);
	osc.frequency.exponentialRampToValueAtTime((crit ? 115 : 78) * j, now + 0.042);
	gain.gain.setValueAtTime(crit ? 0.036 : 0.024, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.046);
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.05);

	// Bright metallic sparkle ping on critical strikes!
	if (crit) {
		const ping = ctx.createOscillator();
		const pingGain = ctx.createGain();
		ping.type = "triangle";
		ping.frequency.setValueAtTime(1180 * j, now);
		ping.frequency.exponentialRampToValueAtTime(1640 * j, now + 0.055);
		pingGain.gain.setValueAtTime(0.032, now);
		pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
		ping.connect(pingGain);
		pingGain.connect(out);
		attachVoiceCleanup(ping, pingGain);
		ping.start(now);
		ping.stop(now + 0.072);
	}
}

/** Crisp death pop for normal mobs, resonant chime for Elites, dramatic shatter for Bosses. */
export function playEnemyDeathSound(
	enabled: boolean,
	tier: "normal" | "elite" | "boss" = "normal",
) {
	if (!enabled) return;
	if (tier === "normal" && !canPlayCombatSfx("kill", 90)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const j = jitter(0.1);

	if (tier === "normal") {
		playNoiseBurst(ctx, now, 0.042, 0.026, "bandpass", 720 * j, 220 * j, 1.4, true);
		return;
	}

	if (tier === "elite") {
		// Deep shatter + triumphant 2-note tarnished-gold chime
		playNoiseBurst(ctx, now, 0.14, 0.06, "lowpass", 900, 140, 1.1, false);
		[392, 587.33, 783.99].forEach((freq, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "triangle";
			const t = now + i * 0.045;
			osc.frequency.setValueAtTime(freq, t);
			gain.gain.setValueAtTime(0.065, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
			osc.connect(gain);
			gain.connect(out);
			attachUiCleanup(osc, gain);
			osc.start(t);
			osc.stop(t + 0.24);
		});
		return;
	}

	// Boss defeat: booming sub-drop + shatter + gothic descending-then-ascending triumph chord
	playNoiseBurst(ctx, now, 0.24, 0.095, "lowpass", 1100, 95, 0.9, false);
	const boom = ctx.createOscillator();
	const boomGain = ctx.createGain();
	boom.type = "sawtooth";
	boom.frequency.setValueAtTime(140, now);
	boom.frequency.exponentialRampToValueAtTime(36, now + 0.36);
	boomGain.gain.setValueAtTime(0.09, now);
	boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
	boom.connect(boomGain);
	boomGain.connect(out);
	attachUiCleanup(boom, boomGain);
	boom.start(now);
	boom.stop(now + 0.42);

	[293.66, 440, 587.33, 880].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + 0.08 + i * 0.06;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.075, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.36);
	});
}

/** Fiery / volatile detonation rumble (Fireballs, Inferno Meteors, Cinder Husks, Boss Sigils, Mire bursts). */
export function playExplosionSound(enabled: boolean, heavy = false) {
	if (!enabled || !canPlayCombatSfx(heavy ? "boomHeavy" : "boom", heavy ? 110 : 85)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const j = jitter(0.08);
	const dur = heavy ? 0.2 : 0.12;

	playNoiseBurst(
		ctx,
		now,
		dur,
		heavy ? 0.065 : 0.042,
		"lowpass",
		(heavy ? 760 : 980) * j,
		110,
		0.9,
		true,
	);

	const sub = ctx.createOscillator();
	const subGain = ctx.createGain();
	sub.type = "triangle";
	sub.frequency.setValueAtTime((heavy ? 128 : 165) * j, now);
	sub.frequency.exponentialRampToValueAtTime(42, now + dur);
	subGain.gain.setValueAtTime(heavy ? 0.068 : 0.044, now);
	subGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.015);
	sub.connect(subGain);
	subGain.connect(out);
	attachVoiceCleanup(sub, subGain);
	sub.start(now);
	sub.stop(now + dur + 0.02);
}

/** Crisp glass flask shatter + fizzy acid hiss when Blight Flask / Plague Crucible lands. */
export function playFlaskShatterSound(enabled: boolean, evolved = false) {
	if (!enabled || !canPlayCombatSfx("flask", 90)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const j = jitter(0.08);

	// High-passed crystalline shatter crackle
	playNoiseBurst(ctx, now, 0.075, 0.036, "highpass", 2400 * j, 1400, 1.5, true);

	// Quick glass clink harmonic
	const tink = ctx.createOscillator();
	const tinkGain = ctx.createGain();
	tink.type = "sine";
	tink.frequency.setValueAtTime((evolved ? 1580 : 1320) * j, now);
	tink.frequency.exponentialRampToValueAtTime((evolved ? 860 : 680) * j, now + 0.055);
	tinkGain.gain.setValueAtTime(0.032, now);
	tinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
	tink.connect(tinkGain);
	tinkGain.connect(out);
	attachVoiceCleanup(tink, tinkGain);
	tink.start(now);
	tink.stop(now + 0.07);
}

/** Subtle low gothic thrum when Sanctum Aura / Soul Requiem pulses on enemies. */
export function playAuraPulseSound(enabled: boolean, evolved = false) {
	if (!enabled || !canPlayCombatSfx("aura", 180)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = evolved ? "triangle" : "sine";
	osc.frequency.setValueAtTime(evolved ? 148 : 118, now);
	osc.frequency.exponentialRampToValueAtTime(evolved ? 220 : 88, now + 0.11);
	gain.gain.setValueAtTime(evolved ? 0.03 : 0.024, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.13);
}

export function playBoltSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("bolt", 65)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.07);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(520 * j, now);
	osc.frequency.exponentialRampToValueAtTime(210 * j, now + 0.055);
	gain.gain.setValueAtTime(0.034, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.065);
}

/** Razor metallic blade zip for Phantom Daggers & Wraith Volley. */
export function playDaggerSound(enabled: boolean, evolved = false) {
	if (!enabled || !canPlayCombatSfx("dagger", 68)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.08);
	playNoiseBurst(ctx, now, 0.04, 0.026, "highpass", (evolved ? 3200 : 2600) * j, 1500, 1.4, true);

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime((evolved ? 1040 : 860) * j, now);
	osc.frequency.exponentialRampToValueAtTime((evolved ? 480 : 340) * j, now + 0.048);
	gain.gain.setValueAtTime(0.026, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.056);
}

/** Radiant holy boomerang chime-whir for Silver Cross & Heaven Sword. */
export function playCrossSound(enabled: boolean, evolved = false) {
	if (!enabled || !canPlayCombatSfx("cross", 85)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.05);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = evolved ? "triangle" : "sine";
	osc.frequency.setValueAtTime((evolved ? 660 : 540) * j, now);
	osc.frequency.exponentialRampToValueAtTime((evolved ? 1120 : 880) * j, now + 0.05);
	osc.frequency.exponentialRampToValueAtTime((evolved ? 740 : 580) * j, now + 0.1);
	gain.gain.setValueAtTime(evolved ? 0.042 : 0.034, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.115);
}

/** Quick dark feathered dart sound for Dusk Raven & Eclipse Sovereign. */
export function playRavenSound(enabled: boolean, evolved = false) {
	if (!enabled || !canPlayCombatSfx("raven", 85)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.09);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime((evolved ? 920 : 740) * j, now);
	osc.frequency.exponentialRampToValueAtTime((evolved ? 520 : 410) * j, now + 0.055);
	gain.gain.setValueAtTime(0.03, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.068);
}

export function playLightningSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("lightning", 80)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.07);
	playNoiseBurst(ctx, now, 0.055, 0.028, "highpass", 2200 * j, 900, 1.3, true);

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(1180 * j, now);
	osc.frequency.exponentialRampToValueAtTime(320 * j, now + 0.09);
	gain.gain.setValueAtTime(0.036, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.11);
}

export function playNovaSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("nova", 110)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(240, now);
	osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
	gain.gain.setValueAtTime(0.052, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.19);

	// Crystalline icy shimmer
	playNoiseBurst(ctx, now, 0.1, 0.024, "highpass", 3400, 1800, 1.8, true);
}

export function playWhipSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("whip", 80)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.07);
	// Crisp leather snap transient + pitch drop
	playNoiseBurst(ctx, now, 0.048, 0.04, "bandpass", 1900 * j, 620, 1.6, true);

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(920 * j, now);
	osc.frequency.exponentialRampToValueAtTime(140 * j, now + 0.085);
	gain.gain.setValueAtTime(0.042, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playThrowSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("throw", 75)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.07);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(340 * j, now);
	osc.frequency.exponentialRampToValueAtTime(590 * j, now + 0.045);
	osc.frequency.exponentialRampToValueAtTime(250 * j, now + 0.09);
	gain.gain.setValueAtTime(0.036, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playRicochetSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("ricochet", 55)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.08);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(720 * j, now);
	osc.frequency.exponentialRampToValueAtTime(1180 * j, now + 0.055);
	gain.gain.setValueAtTime(0.03, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.07);
}

export function playFireballSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("fireball", 85)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const j = jitter(0.07);
	playNoiseBurst(ctx, now, 0.09, 0.032, "bandpass", 620 * j, 210, 1.1, true);

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(210 * j, now);
	osc.frequency.exponentialRampToValueAtTime(68 * j, now + 0.13);
	gain.gain.setValueAtTime(0.052, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
	osc.connect(gain);
	gain.connect(getOutput(ctx));
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.15);
}

/** Ethereal phase-shift swoosh when Astral Prism evades an attack ("DODGE"). */
export function playDodgeSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("dodge", 140, 2)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(420, now);
	osc.frequency.exponentialRampToValueAtTime(1180, now + 0.11);
	gain.gain.setValueAtTime(0.048, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.14);
}

// ============================================================================
// PICKUPS, GEMS, HEALING, MAGNET & RELICS
// ============================================================================

export function playGemSound(enabled: boolean, tier: 1 | 2 | 3 | 4 = 1) {
	if (!enabled) return;
	if (activeVoices >= MAX_COMBAT_VOICES + 2) return;
	const ctx = getCtx();
	if (!ctx) return;

	const nowMs = performance.now();
	const minGap = tier === 4 ? 25 : tier === 3 ? 38 : 50;
	if (nowMs - lastGemAt < minGap) return;
	if (nowMs - lastGemAt < 380) {
		gemStreak = Math.min(12, gemStreak + 1);
	} else {
		gemStreak = 0;
	}
	lastGemAt = nowMs;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = tier >= 4 ? "triangle" : "sine";
	const base = tier === 4 ? 783.99 : tier === 3 ? 659.25 : 587.33;
	const freq = base * Math.pow(1.06, gemStreak);
	osc.frequency.setValueAtTime(freq, now);
	osc.frequency.exponentialRampToValueAtTime(freq * (tier >= 3 ? 1.32 : 1.18), now + 0.065);
	gain.gain.setValueAtTime(tier >= 3 ? 0.06 : 0.045, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + (tier >= 3 ? 0.11 : 0.065));
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + (tier >= 3 ? 0.12 : 0.07));

	// Extra harmonic sparkle chime when scooping up a Tier 4 Solar-Gold Star-Crystal!
	if (tier === 4) {
		const hi = ctx.createOscillator();
		const hiGain = ctx.createGain();
		hi.type = "sine";
		hi.frequency.setValueAtTime(freq * 1.5, now + 0.03);
		hi.frequency.exponentialRampToValueAtTime(freq * 2.0, now + 0.13);
		hiGain.gain.setValueAtTime(0.05, now + 0.03);
		hiGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
		hi.connect(hiGain);
		hiGain.connect(out);
		attachVoiceCleanup(hi, hiGain);
		hi.start(now + 0.03);
		hi.stop(now + 0.16);
	}
}

/** Warm restorative 3-note chime when picking up a Heart (Vampire Survivors floor chicken feel). */
export function playHealSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[523.25, 659.25, 783.99].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.068, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.22);
	});
}

/** Shimmering ascending astral vacuum sweep when grabbing a Magnet Shrine. */
export function playMagnetSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(280, now);
	osc.frequency.exponentialRampToValueAtTime(1240, now + 0.34);
	gain.gain.setValueAtTime(0.062, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
	osc.connect(gain);
	gain.connect(out);
	attachUiCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.4);

	// Harmonic fifth shimmer riding alongside the vacuum pull
	const fifth = ctx.createOscillator();
	const fifthGain = ctx.createGain();
	fifth.type = "triangle";
	fifth.frequency.setValueAtTime(420, now + 0.04);
	fifth.frequency.exponentialRampToValueAtTime(1860, now + 0.36);
	fifthGain.gain.setValueAtTime(0.036, now + 0.04);
	fifthGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
	fifth.connect(fifthGain);
	fifthGain.connect(out);
	attachUiCleanup(fifth, fifthGain);
	fifth.start(now + 0.04);
	fifth.stop(now + 0.4);
}

/** Mystical gothic chord when claiming a floating map Passive Relic. */
export function playRelicSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[392.0, 493.88, 587.33, 783.99, 987.77].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i % 2 === 0 ? "triangle" : "sine";
		const t = now + i * 0.048;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.068, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.3);
	});
}

// ============================================================================
// PROGRESSION, ALERTS, LIFECYCLE & UI SFX
// ============================================================================

export function playLevelUpSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.06;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.075, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.25);
	});
}

/** Crisp gothic confirmation chime when locking in a Level-Up skill card. */
export function playSelectSkillSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[587.33, 880.0].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.045;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.062, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.15);
	});
}

/** Dramatic dark sanctuary bell-chord when starting a fresh run. */
export function playStartRunSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[220.0, 261.63, 329.63, 440.0].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i === 0 ? "triangle" : "sine";
		const t = now + i * 0.05;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.065, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.34);
	});
}

/** Crisp two-tone blip for Pause / Resume. */
export function playPauseSound(enabled: boolean, paused: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const notes = paused ? [523.25, 392.0] : [392.0, 523.25];
	notes.forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.05;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.05, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.11);
	});
}

/** Ominous gothic chime when a Gilded Elite Mini-Boss spawns. */
export function playEliteAlertSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[293.66, 277.18].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.11;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.06, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.26);
	});
}

/** Melancholic descending gothic minor cadence on Game Over. */
export function playGameOverSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[
		[329.63, 0, 0.22],
		[293.66, 0.18, 0.22],
		[261.63, 0.36, 0.24],
		[220.0, 0.56, 0.55],
	].forEach(([freq, offset, dur]) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + offset;
		osc.frequency.setValueAtTime(freq, t);
		osc.frequency.linearRampToValueAtTime(freq * 0.985, t + dur);
		gain.gain.setValueAtTime(0.08, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + dur + 0.02);
	});
}

/** Triumphant gothic cathedral victory fanfare when clearing the 7:00 Final Overlord. */
export function playVictorySound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const melody: ReadonlyArray<readonly [number, number, number]> = [
		[440.0, 0, 0.15],
		[554.37, 0.12, 0.15],
		[659.25, 0.24, 0.18],
		[880.0, 0.38, 0.24],
		[783.99, 0.54, 0.16],
		[880.0, 0.68, 0.62],
	];
	melody.forEach(([freq, offset, dur]) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + offset;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.085, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + dur + 0.02);
	});

	// Warm cathedral harmony chord underneath the finale
	[220.0, 277.18, 329.63].forEach((freq) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + 0.68;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.055, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.68);
	});
}

export function playChestSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[440, 554.37, 659.25, 880, 1108.73].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.08, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.23);
	});
}

export function playBossHornSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	// Dual-detuned gothic brass horn for unmistakable dread!
	[110, 164.81].forEach((startF, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i === 0 ? "sawtooth" : "triangle";
		osc.frequency.setValueAtTime(startF, now);
		osc.frequency.linearRampToValueAtTime(startF * 0.75, now + 0.44);
		gain.gain.setValueAtTime(i === 0 ? 0.072 : 0.052, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(now);
		osc.stop(now + 0.52);
	});
}

export function playHurtSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("hurt", 90, 2)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	playNoiseBurst(ctx, now, 0.06, 0.045, "lowpass", 650, 180, 1.0, true);

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(165, now);
	osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);
	gain.gain.setValueAtTime(0.085, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
	osc.connect(gain);
	gain.connect(out);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.17);
}

export function playEvolutionSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	// Gothic ascending power chord fanfare
	[293.66, 369.99, 440, 587.33, 739.99, 880].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i % 2 === 0 ? "triangle" : "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.085, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.35);
	});
}

export function playRerollSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[440, 622.25, 783.99].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.04;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.055, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.13);
	});
}

export function playBanishSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(210, now);
	osc.frequency.exponentialRampToValueAtTime(72, now + 0.18);
	gain.gain.setValueAtTime(0.065, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
	osc.connect(gain);
	gain.connect(out);
	attachUiCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.21);
}

export function playSkipSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	[587.33, 440].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.05, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + 0.15);
	});
}

/** Escalating Vampire Survivors–style casino arpeggio tick during chest drumroll. */
export function playChestSpinTick(enabled: boolean, step = 0, tier: 1 | 3 | 5 = 1) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
	const baseFreq = scale[step % scale.length] * (tier === 5 ? 1.12 : 1.0);
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(baseFreq, now);
	osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.06, now + 0.04);
	gain.gain.setValueAtTime(0.048, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
	osc.connect(gain);
	gain.connect(out);
	attachUiCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.055);
}

/** Punchy reward lock-in chime as each chest item pops onto the screen. */
export function playChestSlotLockSound(enabled: boolean, slotIndex: number, isEvolution: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	const freqs = [523.25, 659.25, 783.99, 987.77, 1046.5];
	const root = freqs[slotIndex % freqs.length];
	const chord = isEvolution ? [root, root * 1.25, root * 1.5, root * 2] : [root, root * 1.5];

	chord.forEach((f, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i === 0 ? "triangle" : "sine";
		const t = now + i * 0.025;
		osc.frequency.setValueAtTime(f, t);
		gain.gain.setValueAtTime(isEvolution ? 0.08 : 0.06, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + (isEvolution ? 0.34 : 0.2));
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + (isEvolution ? 0.36 : 0.22));
	});
}

/** Celebratory multi-voice Vampire Survivors–style fanfare when a Treasure Chest bursts open! */
export function playChestJackpotSound(enabled: boolean, tier: 1 | 3 | 5, hasEvolution: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const out = getOutput(ctx);
	// Classic triumphant ascending RPG jackpot brass/chiptune melody
	const melody =
		tier === 5
			? [
					[523.25, 0],
					[659.25, 0.07],
					[783.99, 0.14],
					[1046.5, 0.22],
					[880.0, 0.31],
					[987.77, 0.38],
					[1046.5, 0.46],
					[1318.5, 0.56],
					[1567.98, 0.68],
				]
			: tier === 3 || hasEvolution
				? [
						[440.0, 0],
						[554.37, 0.07],
						[659.25, 0.14],
						[880.0, 0.22],
						[1108.73, 0.32],
						[1318.5, 0.42],
					]
				: [
						[440.0, 0],
						[554.37, 0.07],
						[659.25, 0.14],
						[880.0, 0.22],
					];

	melody.forEach(([freq, offset], i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i % 2 === 0 ? "triangle" : "square";
		const t = now + offset;
		const isFinal = i === melody.length - 1;
		const dur = isFinal ? 0.55 : 0.18;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(osc.type === "square" ? 0.032 : 0.085, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
		osc.connect(gain);
		gain.connect(out);
		attachUiCleanup(osc, gain);
		osc.start(t);
		osc.stop(t + dur + 0.02);
	});

	// Warm bass foundation chord for 3× / 5× / Evolution jackpots
	if (tier >= 3 || hasEvolution) {
		const bassNotes = tier === 5 ? [130.81, 164.81, 196.0, 261.63] : [220.0, 277.18, 329.63];
		bassNotes.forEach((f, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "triangle";
			const t = now + i * 0.09;
			osc.frequency.setValueAtTime(f, t);
			gain.gain.setValueAtTime(0.065, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
			osc.connect(gain);
			gain.connect(out);
			attachUiCleanup(osc, gain);
			osc.start(t);
			osc.stop(t + 0.48);
		});
	}
}
