import { OrbitControls, Stars, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
	FaChevronDown,
	FaChevronUp,
	FaCircleDot,
	FaCompress,
	FaForward,
	FaPause,
	FaPlay,
} from "react-icons/fa6";
import { BackSide, type Group, type InstancedMesh, Object3D, SRGBColorSpace } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { moon, planets } from "./data";
import Planet from "./Planet";

const DEFAULT_CAMERA: [number, number, number] = [0, 74, 178];
const DEFAULT_TARGET: [number, number, number] = [0, 0, 0];

const SPEED_PRESETS = [
	{ label: "0.5x", daysPerSec: 2.5 },
	{ label: "1x", daysPerSec: 8 },
	{ label: "4x", daysPerSec: 32 },
	{ label: "12x", daysPerSec: 96 },
] as const;

const SCENE_TEXTURES = [
	...planets.map((planet) => planet.textureUrl),
	...planets
		.map((planet) => planet.ring?.textureUrl)
		.filter((url): url is string => Boolean(url)),
	moon.textureUrl,
	"/textures/starfield.jpg",
	"/textures/starfield2.jpg",
];
const UNIQUE_SCENE_TEXTURES = [...new Set(SCENE_TEXTURES)];

for (const textureUrl of UNIQUE_SCENE_TEXTURES) {
	useTexture.preload(textureUrl);
}

function suppressThreeClockWarning() {
	if (typeof window === "undefined") return () => {};

	const key = "__solar_system_clock_warn_filter__";
	const windowWithFlags = window as unknown as Record<string, boolean | undefined>;
	if (windowWithFlags[key]) return () => {};

	windowWithFlags[key] = true;
	const originalWarn = console.warn;
	console.warn = (...args: unknown[]) => {
		if (
			typeof args[0] === "string" &&
			args[0].includes("THREE.Clock: This module has been deprecated")
		) {
			return;
		}
		originalWarn(...args);
	};

	return () => {
		console.warn = originalWarn;
		delete windowWithFlags[key];
	};
}

function formatOrbit(days: number) {
	if (days <= 0) return "Anchored";
	if (days >= 365) return `${(days / 365.25).toFixed(1)} yr`;
	return `${days.toFixed(0)} days`;
}

function formatDistance(au: number) {
	if (au <= 0) return "System center";
	return `${au.toFixed(2)} AU`;
}

export default function SolarSystem() {
	const controlsRef = useRef<OrbitControlsImpl | null>(null);
	const [followed, setFollowed] = useState<string | null>(null);
	const [showOrbits, setShowOrbits] = useState(true);
	const [paused, setPaused] = useState(false);
	const [speedIdx, setSpeedIdx] = useState(1);
	const [infoOpen, setInfoOpen] = useState(false);

	const activeSpeed = SPEED_PRESETS[speedIdx] ?? SPEED_PRESETS[1];
	const featuredPlanet =
		planets.find((planet) => planet.name === (followed ?? "Sun")) ?? planets[0];

	useEffect(() => suppressThreeClockWarning(), []);

	const handleSelectBody = (name: string | null) => {
		setFollowed(name);
		if (name) setInfoOpen(true);
	};

	const resetOverview = () => {
		setFollowed(null);
		setInfoOpen(false);
		const controls = controlsRef.current;
		if (!controls) return;
		controls.target.set(...DEFAULT_TARGET);
		controls.object.position.set(...DEFAULT_CAMERA);
		controls.update();
	};

	return (
		<div className="@container relative isolate flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-[#03060e] text-slate-100">
			{/* Compact Single-Bar Observatory Controls & Planet Selector */}
			<div className="relative z-20 shrink-0 border-b border-slate-800/80 bg-[#060c18]/92 px-2.5 py-1.5 backdrop-blur-md @[640px]:px-4 @[640px]:py-2">
				<div className="flex items-center justify-between gap-2">
					{/* Horizontally scrollable planet selector strip */}
					<div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:none]">
						{planets.map((planet) => {
							const active = followed === planet.name;
							return (
								<button
									key={planet.name}
									type="button"
									onClick={() => handleSelectBody(active ? null : planet.name)}
									className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 font-mono text-[10px] font-bold leading-none uppercase tracking-wider transition @[640px]:h-7.5 @[640px]:px-3 @[640px]:text-[11px] ${
										active
											? "border-transparent text-slate-950"
											: "border-slate-700/70 bg-slate-900/85 text-slate-200 hover:border-slate-500 hover:bg-slate-800"
									}`}
									style={
										active
											? {
													backgroundColor: planet.accent,
													boxShadow: `0 0 18px ${planet.accent}55`,
												}
											: undefined
									}
								>
									{!active ? (
										<span
											className="h-2 w-2 rounded-full"
											style={{ backgroundColor: planet.accent }}
										/>
									) : null}
									<span>{planet.name}</span>
								</button>
							);
						})}
					</div>

					{/* Right compact observatory controls */}
					<div className="flex shrink-0 items-center gap-1">
						{followed ? (
							<button
								type="button"
								onClick={resetOverview}
								aria-label="Reset overview camera"
								title="Overview"
								className="inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/18 px-2 font-mono text-[10px] font-bold leading-none text-sky-200 transition hover:bg-sky-500/28"
							>
								<FaCompress className="h-3 w-3" aria-hidden="true" />
								<span className="hidden @[560px]:inline">All</span>
							</button>
						) : null}

						<button
							type="button"
							onClick={() => setShowOrbits((v) => !v)}
							aria-label={showOrbits ? "Hide orbits" : "Show orbits"}
							title="Toggle Orbit Paths"
							className={`inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border px-2 font-mono text-[10px] font-bold leading-none transition ${
								showOrbits
									? "border-sky-400/45 bg-sky-500/15 text-sky-200"
									: "border-slate-700/70 bg-slate-900/90 text-slate-400 hover:text-slate-200"
							}`}
						>
							<FaCircleDot className="h-3 w-3" aria-hidden="true" />
							<span className="hidden @[640px]:inline">Orbits</span>
						</button>

						<button
							type="button"
							onClick={() => setSpeedIdx((i) => (i + 1) % SPEED_PRESETS.length)}
							aria-label="Cycle simulation speed"
							title="Cycle Orbital Speed"
							className="inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/90 px-2 font-mono text-[10px] font-bold leading-none text-amber-200 transition hover:bg-slate-800"
						>
							<FaForward className="h-2.5 w-2.5" aria-hidden="true" />
							<span>{activeSpeed.label}</span>
						</button>

						<button
							type="button"
							onClick={() => setPaused((v) => !v)}
							aria-label={paused ? "Resume orbit simulation" : "Pause orbit simulation"}
							className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900/90 text-slate-200 transition hover:bg-slate-800"
						>
							{paused ? (
								<FaPlay className="h-2.5 w-2.5" aria-hidden="true" />
							) : (
								<FaPause className="h-2.5 w-2.5" aria-hidden="true" />
							)}
						</button>
					</div>
				</div>
			</div>

			{/* Full-Bleed Interactive 3D Solar System Stage */}
			<div className="relative min-h-0 flex-1 overflow-hidden">
				<Canvas
					camera={{ position: DEFAULT_CAMERA, fov: 46, near: 0.5, far: 2400 }}
					className="block h-full w-full touch-none"
					dpr={[1, 2]}
					performance={{ min: 0.7 }}
					gl={{ antialias: true, powerPreference: "high-performance" }}
				>
					<Suspense fallback={null}>
						<ResponsiveCameraFov />
						<SolarSystemScene
							controlsRef={controlsRef}
							followed={followed}
							setFollowed={handleSelectBody}
							showOrbits={showOrbits}
							timeScale={activeSpeed.daysPerSec}
							paused={paused}
						/>
					</Suspense>
				</Canvas>

				<div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_44%,rgba(2,5,14,0.45)_100%)]" />

				{/* Collapsible Corner Body Telemetry Card (unobtrusive on mobile & landscape!) */}
				<div className="pointer-events-none absolute bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-2.5 z-10 flex max-w-[min(320px,calc(100%-1.25rem))] flex-col items-start gap-1.5 @[640px]:bottom-3.5 @[640px]:left-3.5">
					{infoOpen ? (
						<div className="pointer-events-auto w-full rounded-2xl border border-slate-700/75 bg-[#070f1d]/84 p-3 shadow-2xl backdrop-blur-md [@media(max-height:440px)]:p-2.5">
							<div className="flex items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span
										className="h-2.5 w-2.5 shrink-0 rounded-full"
										style={{
											backgroundColor: featuredPlanet.accent,
											boxShadow: `0 0 12px ${featuredPlanet.accent}`,
										}}
									/>
									<span className="font-mono text-sm font-bold text-white">
										{featuredPlanet.name}
									</span>
								</div>
								<button
									type="button"
									onClick={() => setInfoOpen(false)}
									aria-label="Collapse planet info"
									className="inline-flex h-6 items-center justify-center gap-1 rounded-md px-1.5 font-mono text-[10px] font-semibold leading-none text-slate-400 hover:bg-white/10 hover:text-white"
								>
									<span>Hide</span>
									<FaChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
								</button>
							</div>

							<p className="mt-1.5 text-xs leading-relaxed text-slate-300 [@media(max-height:440px)]:hidden">
								{featuredPlanet.summary}
							</p>

							<div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10px] [@media(max-height:440px)]:mt-1.5">
								<MetricPill
									label="Distance"
									value={formatDistance(featuredPlanet.distanceAU)}
								/>
								<MetricPill
									label="Orbit"
									value={formatOrbit(featuredPlanet.orbitalPeriodDays)}
								/>
								<MetricPill
									label="Radius"
									value={`${featuredPlanet.radiusEarths.toFixed(
										featuredPlanet.radiusEarths >= 10 ? 0 : 2,
									)}× Earth`}
								/>
								<MetricPill
									label="Tilt"
									value={`${featuredPlanet.axialTiltDeg.toFixed(1)}°`}
								/>
							</div>
						</div>
					) : (
						<button
							type="button"
							onClick={() => setInfoOpen(true)}
							className="pointer-events-auto inline-flex h-8 items-center justify-center gap-2 rounded-xl border border-slate-700/75 bg-[#070f1d]/82 px-3 font-mono text-[11px] font-bold leading-none text-slate-100 shadow-lg backdrop-blur-md transition hover:border-slate-500"
						>
							<span
								className="h-2.5 w-2.5 rounded-full"
								style={{ backgroundColor: featuredPlanet.accent }}
							/>
							<span>{featuredPlanet.name}</span>
							<span className="text-slate-400">· Info</span>
							<FaChevronUp className="h-2.5 w-2.5 text-slate-400" aria-hidden="true" />
						</button>
					)}
				</div>
			</div>
		</div>
	);
}

function ResponsiveCameraFov() {
	const { camera, size } = useThree();
	useEffect(() => {
		if (!("fov" in camera)) return;
		const aspect = size.width / Math.max(1, size.height);
		// Widen FOV slightly on narrow portrait screens so all planetary orbits frame handsomely!
		const targetFov = aspect < 0.75 ? 64 : aspect < 1.0 ? 54 : 46;
		if (Math.abs(camera.fov - targetFov) > 0.5) {
			camera.fov = targetFov;
			camera.updateProjectionMatrix();
		}
	}, [camera, size.height, size.width]);
	return null;
}

function AsteroidBelt({ paused, timeScale }: { paused: boolean; timeScale: number }) {
	const meshRef = useRef<InstancedMesh>(null!);
	const count = 260;

	const asteroids = useMemo(() => {
		const dummy = new Object3D();
		const items: Array<{
			angle: number;
			radius: number;
			y: number;
			scale: number;
			rx: number;
			ry: number;
			rz: number;
		}> = [];
		for (let i = 0; i < count; i += 1) {
			const h1 = Math.sin(i * 12.9898) * 43758.5453;
			const r1 = h1 - Math.floor(h1);
			const h2 = Math.sin(i * 78.233 + 1.7) * 43758.5453;
			const r2 = h2 - Math.floor(h2);
			const h3 = Math.sin(i * 39.425 + 4.2) * 43758.5453;
			const r3 = h3 - Math.floor(h3);

			items.push({
				angle: (i / count) * Math.PI * 2 + r1 * 0.25,
				radius: 65 + r2 * 11,
				y: (r3 - 0.5) * 3.2,
				scale: 0.18 + r1 * 0.34,
				rx: r1 * Math.PI,
				ry: r2 * Math.PI,
				rz: r3 * Math.PI,
			});
		}
		return { items, dummy };
	}, []);

	useEffect(() => {
		const mesh = meshRef.current;
		if (!mesh) return;
		const { items, dummy } = asteroids;
		for (let i = 0; i < items.length; i += 1) {
			const a = items[i];
			dummy.position.set(
				Math.cos(a.angle) * a.radius,
				a.y,
				Math.sin(a.angle) * a.radius,
			);
			dummy.rotation.set(a.rx, a.ry, a.rz);
			dummy.scale.setScalar(a.scale);
			dummy.updateMatrix();
			mesh.setMatrixAt(i, dummy.matrix);
		}
		mesh.instanceMatrix.needsUpdate = true;
	}, [asteroids]);

	useFrame((_, rawDt) => {
		if (paused || !meshRef.current) return;
		const dt = Math.min(rawDt, 0.05);
		meshRef.current.rotation.y += dt * 0.006 * Math.min(8, timeScale * 0.25);
	});

	return (
		<instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
			<dodecahedronGeometry args={[1, 0]} />
			<meshStandardMaterial color="#8f867b" roughness={0.95} metalness={0.05} />
		</instancedMesh>
	);
}

function SolarSystemScene({
	controlsRef,
	followed,
	setFollowed,
	showOrbits,
	timeScale,
	paused,
}: {
	controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
	followed: string | null;
	setFollowed: (name: string | null) => void;
	showOrbits: boolean;
	timeScale: number;
	paused: boolean;
}) {
	return (
		<>
			<color attach="background" args={["#02050c"]} />
			<ambientLight intensity={0.18} />
			<hemisphereLight args={["#9cc9ff", "#070b14", 0.16]} />
			{/* decay={0} so realistic solar illumination reaches all outer gas & ice giants! */}
			<pointLight position={[0, 0, 0]} intensity={3.4} decay={0} color="#fff0d4" />

			<DeepSpaceBackdrop />
			<Stars radius={420} depth={220} count={4800} factor={3.2} saturation={0.3} fade speed={0.3} />
			<AsteroidBelt paused={paused} timeScale={timeScale} />

			{planets.map((planet) => (
				<Planet
					key={planet.name}
					data={planet}
					moon={planet.name === "Earth" ? moon : undefined}
					followed={followed === planet.name}
					setFollowed={setFollowed}
					controlsRef={controlsRef}
					showOrbit={showOrbits}
					timeScaleDaysPerSec={timeScale}
					paused={paused}
				/>
			))}

			<OrbitControls
				ref={controlsRef}
				autoRotate={!followed && !paused}
				autoRotateSpeed={0.22}
				enableDamping
				enablePan={false}
				enableZoom
				dampingFactor={0.06}
				rotateSpeed={0.5}
				maxDistance={520}
				minDistance={6}
				minPolarAngle={0.2}
				maxPolarAngle={Math.PI - 0.2}
			/>
		</>
	);
}

function DeepSpaceBackdrop() {
	const [starfield, starfieldAlt] = useTexture([
		"/textures/starfield.jpg",
		"/textures/starfield2.jpg",
	]);
	const backdropRef = useRef<Group>(null!);
	const altBackdropRef = useRef<Group>(null!);

	useEffect(() => {
		starfield.colorSpace = SRGBColorSpace;
		starfieldAlt.colorSpace = SRGBColorSpace;
	}, [starfield, starfieldAlt]);

	useFrame(({ clock }) => {
		const t = clock.elapsedTime;
		backdropRef.current.rotation.y = t * 0.005;
		altBackdropRef.current.rotation.y = -t * 0.003;
	});

	return (
		<>
			<group ref={backdropRef}>
				<mesh>
					<sphereGeometry args={[920, 24, 24]} />
					<meshBasicMaterial color="#030712" side={BackSide} />
				</mesh>
				<mesh rotation={[0.05, 0.2, 0]}>
					<sphereGeometry args={[880, 24, 24]} />
					<meshBasicMaterial
						map={starfield}
						side={BackSide}
						transparent
						opacity={0.1}
					/>
				</mesh>
			</group>

			<group ref={altBackdropRef}>
				<mesh rotation={[-0.08, -0.4, 0.06]}>
					<sphereGeometry args={[840, 24, 24]} />
					<meshBasicMaterial
						map={starfieldAlt}
						side={BackSide}
						transparent
						opacity={0.07}
					/>
				</mesh>
			</group>
		</>
	);
}

function MetricPill({ label, value }: { label: string; value: string }) {
	return (
		<div className="rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1.5">
			<div className="text-[9px] uppercase tracking-wider text-slate-400">
				{label}
			</div>
			<div className="mt-0.5 font-semibold text-slate-100">{value}</div>
		</div>
	);
}
