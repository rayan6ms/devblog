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

export function playLaunchSound(enabled: boolean, speedRatio: number) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "triangle";
	const startFreq = 130 + speedRatio * 75;
	osc.frequency.setValueAtTime(startFreq, now);
	osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);

	gain.gain.setValueAtTime(0.18, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.19);
}

export function playRingSound(enabled: boolean, comboIndex: number) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66];
	const freq = notes[comboIndex % notes.length];
	const now = ctx.currentTime;

	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(freq, now);
	osc.frequency.exponentialRampToValueAtTime(freq * 1.03, now + 0.22);

	gain.gain.setValueAtTime(0.14, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.25);
}

export function playImpactSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(95, now);
	osc.frequency.exponentialRampToValueAtTime(34, now + 0.2);

	gain.gain.setValueAtTime(0.12, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.23);
}

export function playVictorySound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const chord = [523.25, 659.25, 783.99, 1046.5];
	const base = ctx.currentTime;

	chord.forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const start = base + i * 0.065;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.11, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.47);
	});
}
