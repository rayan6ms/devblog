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
	const startFreq = 125 + speedRatio * 80;
	osc.frequency.setValueAtTime(startFreq, now);
	osc.frequency.exponentialRampToValueAtTime(40, now + 0.17);

	gain.gain.setValueAtTime(0.16, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.19);
}

export function playImpactSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(88, now);
	osc.frequency.exponentialRampToValueAtTime(30, now + 0.2);

	gain.gain.setValueAtTime(0.11, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.23);
}

export function playFlybySound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const notes = [587.33, 880];
	notes.forEach((freq, index) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const start = now + index * 0.08;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.09, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.36);
	});
}

export function playOrbitSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sine";
	osc.frequency.setValueAtTime(659.25, now);
	osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.18);
	gain.gain.setValueAtTime(0.08, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.25);
}

export function playDiscoverySound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const notes = [523.25, 659.25, 783.99, 1046.5];
	notes.forEach((freq, index) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const start = now + index * 0.065;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.075, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.31);
	});
}
