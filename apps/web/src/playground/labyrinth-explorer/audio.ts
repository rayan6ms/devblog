let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
	if (typeof window === "undefined") return null;
	if (!audioCtx) {
		const Ctor =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext })
				.webkitAudioContext;
		if (!Ctor) return null;
		audioCtx = new Ctor();
	}
	if (audioCtx.state === "suspended") {
		void audioCtx.resume().catch(() => {});
	}
	return audioCtx;
}

export function playShootSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(520, now);
	osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
	gain.gain.setValueAtTime(0.11, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.11);
}

export function playWallRicochetSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(1450, now);
	osc.frequency.exponentialRampToValueAtTime(420, now + 0.065);
	gain.gain.setValueAtTime(0.045, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.075);
}

export function playEnemyHitSound(
	enabled: boolean,
	kind: "hit" | "crit" | "kill",
) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = kind === "kill" ? "square" : "triangle";

	if (kind === "kill") {
		osc.frequency.setValueAtTime(360, now);
		osc.frequency.exponentialRampToValueAtTime(720, now + 0.08);
		osc.frequency.exponentialRampToValueAtTime(180, now + 0.22);
		gain.gain.setValueAtTime(0.1, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.25);
	} else {
		const base = kind === "crit" ? 880 : 620;
		osc.frequency.setValueAtTime(base, now);
		osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.055);
		gain.gain.setValueAtTime(0.075, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.07);
	}
}

export function playReloadSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[310, 490].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const start = now + i * 0.14;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.055, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.08);
	});
}

export function playPickupSound(enabled: boolean, isMedkit = false) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const notes = isMedkit ? [440, 554.37, 659.25] : [587.33, 880, 1174.66];
	notes.forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const start = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.08, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.19);
	});
}

export function playRadarSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(980, now);
	osc.frequency.exponentialRampToValueAtTime(1480, now + 0.25);
	gain.gain.setValueAtTime(0.075, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.36);
}

export function playHurtSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(140, now);
	osc.frequency.exponentialRampToValueAtTime(52, now + 0.18);
	gain.gain.setValueAtTime(0.13, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.21);
}

export function playPortalSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[440, 554.37, 659.25, 880, 1108.73].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const start = now + i * 0.065;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.085, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.29);
	});
}
