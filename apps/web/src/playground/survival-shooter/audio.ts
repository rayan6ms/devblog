let audioCtx: AudioContext | null = null;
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
	}
	if (audioCtx.state === "suspended") {
		void audioCtx.resume().catch(() => {});
	}
	return audioCtx;
}

/** Rate-limits noisy combat SFX and enforces a global polyphony cap so swarm storms never clip or stutter. */
function canPlayCombatSfx(channel: string, cooldownMs: number): boolean {
	if (activeVoices >= MAX_COMBAT_VOICES) return false;
	const nowMs = performance.now();
	const prev = lastPlayedAt[channel] ?? 0;
	if (nowMs - prev < cooldownMs) return false;
	lastPlayedAt[channel] = nowMs;
	return true;
}

function attachVoiceCleanup(osc: OscillatorNode, gain: GainNode): void {
	activeVoices += 1;
	osc.onended = () => {
		activeVoices = Math.max(0, activeVoices - 1);
		try {
			osc.disconnect();
			gain.disconnect();
		} catch {
			// Ignore already-disconnected nodes
		}
	};
}

export function playBoltSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("bolt", 65)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(520, now);
	osc.frequency.exponentialRampToValueAtTime(210, now + 0.055);
	gain.gain.setValueAtTime(0.035, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.065);
}

export function playLightningSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("lightning", 80)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(1180, now);
	osc.frequency.exponentialRampToValueAtTime(320, now + 0.09);
	gain.gain.setValueAtTime(0.04, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.11);
}

export function playNovaSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("nova", 110)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(240, now);
	osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
	gain.gain.setValueAtTime(0.055, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.19);
}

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
	gain.connect(ctx.destination);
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
		hiGain.connect(ctx.destination);
		attachVoiceCleanup(hi, hiGain);
		hi.start(now + 0.03);
		hi.stop(now + 0.16);
	}
}

export function playLevelUpSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.06;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.075, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(t);
		osc.stop(t + 0.25);
	});
}

export function playChestSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[440, 554.37, 659.25, 880, 1108.73].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.08, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(t);
		osc.stop(t + 0.23);
	});
}

export function playBossHornSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(110, now);
	osc.frequency.linearRampToValueAtTime(82.4, now + 0.42);
	gain.gain.setValueAtTime(0.08, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.5);
}

export function playHurtSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("hurt", 90)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(165, now);
	osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);
	gain.gain.setValueAtTime(0.09, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.17);
}

export function playEvolutionSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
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
		gain.connect(ctx.destination);
		osc.start(t);
		osc.stop(t + 0.35);
	});
}

export function playWhipSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("whip", 80)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(920, now);
	osc.frequency.exponentialRampToValueAtTime(140, now + 0.085);
	gain.gain.setValueAtTime(0.048, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playThrowSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("throw", 75)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(340, now);
	osc.frequency.exponentialRampToValueAtTime(590, now + 0.045);
	osc.frequency.exponentialRampToValueAtTime(250, now + 0.09);
	gain.gain.setValueAtTime(0.038, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playRicochetSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("ricochet", 55)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(720, now);
	osc.frequency.exponentialRampToValueAtTime(1180, now + 0.055);
	gain.gain.setValueAtTime(0.032, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.07);
}

export function playFireballSound(enabled: boolean) {
	if (!enabled || !canPlayCombatSfx("fireball", 85)) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(210, now);
	osc.frequency.exponentialRampToValueAtTime(68, now + 0.13);
	gain.gain.setValueAtTime(0.06, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
	osc.connect(gain);
	gain.connect(ctx.destination);
	attachVoiceCleanup(osc, gain);
	osc.start(now);
	osc.stop(now + 0.15);
}

export function playRerollSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[440, 622.25, 783.99].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const t = now + i * 0.04;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.055, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(t);
		osc.stop(t + 0.13);
	});
}

export function playBanishSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(210, now);
	osc.frequency.exponentialRampToValueAtTime(72, now + 0.18);
	gain.gain.setValueAtTime(0.065, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.21);
}

export function playSkipSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[587.33, 440].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const t = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(0.05, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
		osc.connect(gain);
		gain.connect(ctx.destination);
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
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.055);
}

/** Punchy reward lock-in chime as each chest item pops onto the screen. */
export function playChestSlotLockSound(enabled: boolean, slotIndex: number, isEvolution: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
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
		gain.connect(ctx.destination);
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
		gain.connect(ctx.destination);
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
			gain.connect(ctx.destination);
			osc.start(t);
			osc.stop(t + 0.48);
		});
	}
}
