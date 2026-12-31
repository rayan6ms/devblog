const PENTATONIC_RATIOS = [1, 1.125, 1.25, 1.5, 1.667, 2];

export class FlappyAudio {
	private ctx: AudioContext | null = null;
	private muted = false;

	constructor(initialMuted = false) {
		this.muted = initialMuted;
	}

	setMuted(muted: boolean): void {
		this.muted = muted;
	}

	isMuted(): boolean {
		return this.muted;
	}

	private ensureContext(): AudioContext | null {
		if (this.muted || typeof window === "undefined") return null;
		const AudioCtor =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtor) return null;
		if (!this.ctx) {
			try {
				this.ctx = new AudioCtor();
			} catch {
				return null;
			}
		}
		if (this.ctx.state === "suspended") {
			void this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	playFlap(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// Soft warm pitch-up chirp + tiny airy pulse
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		osc.frequency.setValueAtTime(240, now);
		osc.frequency.exponentialRampToValueAtTime(420, now + 0.085);

		gain.gain.setValueAtTime(0.001, now);
		gain.gain.linearRampToValueAtTime(0.095, now + 0.014);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.1);
	}

	playScore(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// Crisp two-note marimba-like point chime
		const notes = [659.25, 880];
		notes.forEach((freq, i) => {
			const start = now + i * 0.055;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "sine";
			osc.frequency.setValueAtTime(freq, start);

			gain.gain.setValueAtTime(0.001, start);
			gain.gain.linearRampToValueAtTime(0.09, start + 0.01);
			gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(start);
			osc.stop(start + 0.19);
		});
	}

	playCoin(streak: number): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		const ratio =
			PENTATONIC_RATIOS[Math.min(Math.max(0, streak - 1), PENTATONIC_RATIOS.length - 1)] ?? 1;
		const base = 784 * ratio;

		[base, base * 1.25].forEach((freq, i) => {
			const start = now + i * 0.045;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "triangle";
			osc.frequency.setValueAtTime(freq, start);

			gain.gain.setValueAtTime(0.001, start);
			gain.gain.linearRampToValueAtTime(0.085, start + 0.008);
			gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(start);
			osc.stop(start + 0.18);
		});
	}

	playMilestone(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		const chord = [523.25, 659.25, 783.99, 1046.5];
		chord.forEach((freq, i) => {
			const start = now + i * 0.045;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "sine";
			osc.frequency.setValueAtTime(freq, start);

			gain.gain.setValueAtTime(0.001, start);
			gain.gain.linearRampToValueAtTime(0.06, start + 0.012);
			gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(start);
			osc.stop(start + 0.3);
		});
	}

	playCrash(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// Soft muffled low thump + descending bonk
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		osc.frequency.setValueAtTime(195, now);
		osc.frequency.exponentialRampToValueAtTime(58, now + 0.2);

		gain.gain.setValueAtTime(0.16, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.23);
	}

	destroy(): void {
		if (this.ctx) {
			void this.ctx.close().catch(() => {});
			this.ctx = null;
		}
	}
}
