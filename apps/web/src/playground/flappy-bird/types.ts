export type Phase = "ready" | "running" | "gameOver";

export type BirdSkinId = "gold" | "azure" | "crimson";

export type PipeKind = "standard" | "moving";

export type MedalTier = "none" | "bronze" | "silver" | "gold" | "platinum";

export type TimeOfDayName = "Morning" | "Midday" | "Golden Hour" | "Twilight" | "Starlight";

export type PipeState = {
	id: number;
	x: number;
	baseGapY: number;
	gapY: number;
	gapSize: number;
	kind: PipeKind;
	moveAmplitude: number;
	moveSpeed: number;
	movePhase: number;
	scored: boolean;
};

export type CollectibleState = {
	id: number;
	x: number;
	baseY: number;
	y: number;
	bobPhase: number;
	collected: boolean;
	collectAnim: number;
};

export type WindCurrentState = {
	id: number;
	x: number;
	width: number;
	phase: number;
	strength: number;
};

export type ParticleKind = "feather" | "sparkle" | "dust" | "ring" | "puff";

export type Particle = {
	kind: ParticleKind;
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	rotation: number;
	vRot: number;
	life: number;
	maxLife: number;
	color: string;
	accentColor?: string;
};

export type FloatingLabel = {
	text: string;
	x: number;
	y: number;
	vy: number;
	life: number;
	maxLife: number;
	color: string;
	scale: number;
};

export type PatternQueueItem = {
	gapY: number;
	gapSize: number;
	kind: PipeKind;
	moveAmplitude: number;
	moveSpeed: number;
	withCoin?: "gap" | "between" | "arc";
	coinOffsetY?: number;
	withWindBefore?: boolean;
};

export type RuntimeState = {
	phase: Phase;
	paused: boolean;
	score: number;
	pipesCleared: number;
	coinsCollected: number;
	coinStreak: number;
	cleanStreak: number;
	best: number;
	isNewBest: boolean;
	skin: BirdSkinId;
	muted: boolean;

	// World & viewport layout metrics (in logical world units)
	viewWidth: number;
	birdX: number;

	// Bird physics & expressive animation
	birdY: number;
	birdVelocity: number;
	birdRotation: number;
	birdSquashX: number;
	birdSquashY: number;
	floatTime: number;
	wingTime: number;
	flapBoost: number;
	inUpdraft: boolean;

	// Camera & impact feedback
	shakeTime: number;
	shakeIntensity: number;
	flashAlpha: number;
	scorePop: number;
	hitstopTimer: number;
	gameOverCooldown: number;

	// Scrolling & atmosphere
	scrollDistance: number;
	groundOffset: number;
	skyBaseOffset: number; // 0..4 user-selected starting mood
	skyCycle: number; // Continuous looping phase
	targetSkyCycle: number;
	landmarkSeed: number;

	// Spawning & entities
	nextEntityId: number;
	nextSpawnX: number;
	lastGapY: number;
	patternQueue: PatternQueueItem[];
	pipes: PipeState[];
	collectibles: CollectibleState[];
	windCurrents: WindCurrentState[];
	particles: Particle[];
	floatingLabels: FloatingLabel[];
};

export type UiState = {
	phase: Phase;
	paused: boolean;
	score: number;
	pipesCleared: number;
	coinsCollected: number;
	best: number;
	isNewBest: boolean;
	medal: MedalTier;
	skin: BirdSkinId;
	muted: boolean;
	timeOfDay: TimeOfDayName;
	isNight: boolean;
};

export type Layout = {
	widthPx: number;
	heightPx: number;
	scale: number;
	viewWidth: number;
	offsetY: number;
	dpr: number;
	birdX: number;
};

export type FlappyBirdControls = {
	primaryAction: () => void;
	restart: () => void;
	togglePause: () => void;
	setSkin: (skin: BirdSkinId) => void;
	toggleMute: () => void;
	cycleSkyMood: () => void;
};
