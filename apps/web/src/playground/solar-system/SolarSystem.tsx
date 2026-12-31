import { OrbitControls, Stars, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
	const stageRef = useRef<HTMLDivElement | null>(null);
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

	const resetOverview = useCallback(() => {
		setFollowed(null);
		setInfoOpen(false);
		const controls = controlsRef.current;
		if (!controls) return;
		controls.target.set(...DEFAULT_TARGET);
		controls.object.position.set(...DEFAULT_CAMERA);
		controls.update();
	}, []);

	// Focus stage on mount so Space pauses immediately without triggering modal close button
	useEffect(() => {
		stageRef.current?.focus({ preventScroll: true });
	}, []);

	// Keyboard shortcuts: Space pause/resume, O toggle orbits, R reset overview
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement) {
				if (
					target.isContentEditable ||
					target.closest("input, textarea, select")
				) {
					return;
				}
				if (
					(event.code === "Space" || event.code === "Enter") &&
					target.closest("button, a")
				) {
					return;
				}
			}

			if (event.repeat) return;
			if (event.code === "Space") {
				event.preventDefault();
				setPaused((v) => !v);
			} else if (event.code === "KeyO") {
				event.preventDefault();
				setShowOrbits((v) => !v);
			} else if (event.code === "KeyR") {
				event.preventDefault();
				resetOverview();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [resetOverview]);

	const focusRing =
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a99bff]";
	const ctrlBtnBase = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-zinc-800 bg-darkBg/80 px-2.5 text-xs font-medium leading-none text-wheat transition-colors hover:border-zinc-600 hover:bg-greyBg @[920px]:h-9 @[920px]:px-3 ${focusRing}`;
	const ctrlBtnActive = `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast/60 bg-purpleContrast/20 px-2.5 text-xs font-semibold leading-none text-wheat transition-colors hover:bg-purpleContrast/28 @[920px]:h-9 @[920px]:px-3 ${focusRing}`;

	return (
		<div className="@container relative isolate flex h-full min-h-0 w-full select-none flex-col overflow-hidden bg-darkBg font-sans text-wheat">
			{/* Top Observatory Bar: Planet Selector + Controls */}
			<div className="relative z-20 shrink-0 border-b border-zinc-800 bg-lessDarkBg/95 px-3 py-2 @[920px]:px-5 @[920px]:py-2.5">
				<div className="flex flex-col gap-2 @[920px]:flex-row @[920px]:items-center @[920px]:justify-between @[920px]:gap-3">
					{/* Horizontally scrollable planet selector strip */}
					<div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-5 [mask-image:linear-gradient(to_right,black_90%,transparent)] [scrollbar-width:none] @[920px]:pr-0 @[920px]:[mask-image:none]">
						{planets.map((planet) => {
							const active = followed === planet.name;
							return (
								<button
									key={planet.name}
									type="button"
									aria-pressed={active}
									onClick={(event) => {
										event.currentTarget.blur();
										handleSelectBody(active ? null : planet.name);
									}}
									className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 text-xs leading-none transition-colors @[920px]:h-9 @[920px]:px-2.5 ${focusRing} ${
										active
											? "border-purpleContrast/60 bg-purpleContrast/20 font-semibold text-wheat"
											: "border-zinc-800 bg-darkBg/80 font-medium text-zinc-300 hover:border-zinc-600 hover:bg-greyBg hover:text-wheat"
									}`}
								>
									<span
										className="h-2 w-2 shrink-0 rounded-full"
										style={{ backgroundColor: planet.accent }}
										aria-hidden="true"
									/>
									<span>{planet.name}</span>
								</button>
							);
						})}
					</div>

					{/* Right observatory controls */}
					<div
						className={`grid shrink-0 gap-1.5 @[920px]:flex @[920px]:items-center @[920px]:gap-1.5 ${
							followed ? "grid-cols-4" : "grid-cols-3"
						}`}
					>
						{followed ? (
							<button
								type="button"
								onClick={(event) => {
									event.currentTarget.blur();
									resetOverview();
								}}
								aria-label="Reset overview camera"
								title="Reset overview (R)"
								className={ctrlBtnBase}
							>
								<FaCompress className="h-3 w-3 shrink-0 text-[#c8c0ff]" aria-hidden="true" />
								<span>All</span>
							</button>
						) : null}

						<button
							type="button"
							aria-pressed={showOrbits}
							onClick={(event) => {
								event.currentTarget.blur();
								setShowOrbits((v) => !v);
							}}
							aria-label={showOrbits ? "Hide orbits" : "Show orbits"}
							title="Toggle orbit paths (O)"
							className={showOrbits ? ctrlBtnActive : ctrlBtnBase}
						>
							<FaCircleDot className="h-3 w-3 shrink-0" aria-hidden="true" />
							<span>Orbits</span>
						</button>

						<button
							type="button"
							onClick={(event) => {
								event.currentTarget.blur();
								setSpeedIdx((i) => (i + 1) % SPEED_PRESETS.length);
							}}
							aria-label={`Orbital speed: ${activeSpeed.label}`}
							title="Cycle orbital speed"
							className={`${ctrlBtnBase} font-mono tabular-nums`}
						>
							<FaForward className="h-2.5 w-2.5 shrink-0 text-zinc-400" aria-hidden="true" />
							<span>{activeSpeed.label}</span>
						</button>

						<button
							type="button"
							aria-pressed={paused}
							onClick={(event) => {
								event.currentTarget.blur();
								setPaused((v) => !v);
							}}
							aria-label={paused ? "Resume orbit simulation" : "Pause orbit simulation"}
							title={paused ? "Resume (Space)" : "Pause (Space)"}
							className={
								paused
									? `inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-purpleContrast bg-purpleContrast px-3 text-xs font-semibold leading-none text-white transition-colors hover:bg-purpleContrast/90 @[920px]:h-9 @[920px]:w-9 @[920px]:px-0 ${focusRing}`
									: `${ctrlBtnBase} @[920px]:w-9 @[920px]:px-0`
							}
						>
							{paused ? (
								<FaPlay className="h-3 w-3 shrink-0" aria-hidden="true" />
							) : (
								<FaPause className="h-3 w-3 shrink-0" aria-hidden="true" />
							)}
							<span className="@[920px]:hidden">
								{paused ? "Play" : "Pause"}
							</span>
						</button>
					</div>
				</div>
			</div>

			{/* Full-Bleed Interactive 3D Solar System Stage */}
			<div
				ref={stageRef}
				tabIndex={-1}
				className="relative min-h-0 flex-1 overflow-hidden bg-[#02050c] outline-none"
			>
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

				{/* Collapsible Corner Body Telemetry Card */}
				<div className="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-10 flex max-w-[min(320px,calc(100%-1.5rem))] flex-col items-start gap-1.5 @[640px]:bottom-4 @[640px]:left-4">
					{infoOpen ? (
						<div className="pointer-events-auto w-full rounded-2xl border border-zinc-800 bg-lessDarkBg/92 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-md [@media(max-height:440px)]:p-2.5">
							<div className="flex items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span
										className="h-2.5 w-2.5 shrink-0 rounded-full"
										style={{ backgroundColor: featuredPlanet.accent }}
										aria-hidden="true"
									/>
									<span className="text-sm font-semibold text-wheat">
										{featuredPlanet.name}
									</span>
								</div>
								<button
									type="button"
									onClick={() => setInfoOpen(false)}
									aria-label="Collapse planet info"
									className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1 rounded-[10px] px-2.5 text-xs font-medium leading-none text-zinc-400 transition-colors hover:bg-greyBg hover:text-wheat @[640px]:h-8 ${focusRing}`}
								>
									<span>Hide</span>
									<FaChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
								</button>
							</div>

							<p className="mt-1.5 text-xs leading-relaxed text-zinc-300 [@media(max-height:440px)]:hidden">
								{featuredPlanet.summary}
							</p>

							<div className="mt-3 grid grid-cols-2 gap-1.5 [@media(max-height:440px)]:mt-1.5">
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
							className={`pointer-events-auto inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-zinc-800 bg-lessDarkBg/90 px-3.5 text-xs font-medium leading-none text-wheat shadow-xl backdrop-blur-md transition-colors hover:border-zinc-600 hover:bg-greyBg @[640px]:h-9 ${focusRing}`}
						>
							<span
								className="h-2.5 w-2.5 rounded-full"
								style={{ backgroundColor: featuredPlanet.accent }}
								aria-hidden="true"
							/>
							<span className="font-semibold">{featuredPlanet.name}</span>
							<span className="text-zinc-400">· Info</span>
							<FaChevronUp className="h-2.5 w-2.5 text-zinc-400" aria-hidden="true" />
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
		<div className="rounded-xl border border-zinc-800/80 bg-darkBg/75 px-2.5 py-2">
			<div className="text-[11px] text-zinc-400">{label}</div>
			<div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-wheat">
				{value}
			</div>
		</div>
	);
}
