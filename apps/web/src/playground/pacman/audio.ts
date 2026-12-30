let audioCtx: AudioContext | null = null;
let wakaToggle = false;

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

export function playChompSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	wakaToggle = !wakaToggle;

	osc.type = "triangle";
	const f0 = wakaToggle ? 240 : 320;
	const f1 = wakaToggle ? 370 : 210;
	osc.frequency.setValueAtTime(f0, now);
	osc.frequency.exponentialRampToValueAtTime(f1, now + 0.065);

	gain.gain.setValueAtTime(0.06, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.075);
}

export function playPowerPelletSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const notes = [330, 440, 587.33, 783.99];
	notes.forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "square";
		const start = now + i * 0.045;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.045, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.1);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.11);
	});
}

export function playEatGhostSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(280, now);
	osc.frequency.exponentialRampToValueAtTime(980, now + 0.18);
	gain.gain.setValueAtTime(0.08, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.21);
}

export function playFruitSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[523.25, 659.25, 1046.5].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		const start = now + i * 0.055;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.08, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.15);
	});
}

export function playDeathSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(480, now);
	osc.frequency.exponentialRampToValueAtTime(95, now + 0.45);
	gain.gain.setValueAtTime(0.08, now);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.5);
}

export function playLevelClearSound(enabled: boolean) {
	if (!enabled) return;
	const ctx = getCtx();
	if (!ctx) return;

	const now = ctx.currentTime;
	[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		const start = now + i * 0.08;
		osc.frequency.setValueAtTime(freq, start);
		gain.gain.setValueAtTime(0.09, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.26);
	});
}
