let audioCtx: AudioContext | null = null;
let gemStreak = 0;
let lastGemAt = 0;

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

export function playBoltSound(enabled: boolean) {
	if (!enabled) return;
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
	osc.start(now);
	osc.stop(now + 0.065);
}

export function playLightningSound(enabled: boolean) {
	if (!enabled) return;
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
	osc.start(now);
	osc.stop(now + 0.11);
}

export function playNovaSound(enabled: boolean) {
	if (!enabled) return;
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
	osc.start(now);
	osc.stop(now + 0.19);
}

export function playGemSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const nowMs = performance.now();
	if (nowMs - lastGemAt < 50) return; // Gentle throttle during massive magnet sweeps
	if (nowMs - lastGemAt < 380) {
		gemStreak = Math.min(12, gemStreak + 1);
	} else {
		gemStreak = 0;
	}
	lastGemAt = nowMs;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	const freq = 587.33 * Math.pow(1.06, gemStreak);
	osc.frequency.setValueAtTime(freq, now);
	osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.055);
	gain.gain.setValueAtTime(0.045, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.07);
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
	if (!enabled) return;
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
	if (!enabled) return;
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
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playThrowSound(enabled: boolean) {
	if (!enabled) return;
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
	osc.start(now);
	osc.stop(now + 0.1);
}

export function playFireballSound(enabled: boolean) {
	if (!enabled) return;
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

/** Crisp slot-reel click during the Vampire Survivors–style chest gamble animation. */
export function playChestSpinTick(enabled: boolean, pitchStep = 0) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	const freq = 360 * Math.pow(1.045, pitchStep % 14);
	osc.frequency.setValueAtTime(freq, now);
	osc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + 0.032);
	gain.gain.setValueAtTime(0.042, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.042);
}

/** Celebratory tiered fanfare when a Treasure Chest locks in its rewards (1 / 3 / 5-item jackpot). */
export function playChestJackpotSound(enabled: boolean, tier: 1 | 3 | 5, hasEvolution: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const notes =
		tier === 5 || hasEvolution
			? [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66]
			: tier === 3
				? [440, 554.37, 659.25, 880, 1108.73]
				: [440, 554.37, 659.25, 880];
	notes.forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = i % 2 === 0 ? "triangle" : "sine";
		const t = now + i * 0.06;
		osc.frequency.setValueAtTime(freq, t);
		gain.gain.setValueAtTime(tier === 5 ? 0.095 : 0.075, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(t);
		osc.stop(t + 0.36);
	});
}
