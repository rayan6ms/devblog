import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
	AdditiveBlending,
	CanvasTexture,
	DoubleSide,
	type Group,
	MathUtils,
	type Mesh,
	RingGeometry,
	SRGBColorSpace,
	Vector3,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { MoonDef, PlanetDef } from "./data";
import OrbitPath from "./OrbitPath";

type Props = {
	data: PlanetDef;
	moon?: MoonDef;
	followed: boolean;
	setFollowed: (name: string | null) => void;
	controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
	showOrbit: boolean;
	timeScaleDaysPerSec: number;
	paused: boolean;
};

function createRadialRingGeometry(
	innerRadius: number,
	outerRadius: number,
	thetaSegments = 128,
): RingGeometry {
	const geo = new RingGeometry(innerRadius, outerRadius, thetaSegments, 1);
	const pos = geo.attributes.position;
	const uv = geo.attributes.uv;
	const span = Math.max(0.0001, outerRadius - innerRadius);
	for (let i = 0; i < pos.count; i += 1) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const r = Math.hypot(x, y);
		const u = MathUtils.clamp((r - innerRadius) / span, 0, 1);
		uv.setXY(i, u, 0.5);
	}
	uv.needsUpdate = true;
	return geo;
}

export default function Planet({
	data,
	moon,
	followed,
	setFollowed,
	controlsRef,
	showOrbit,
	timeScaleDaysPerSec,
	paused,
}: Props) {
	const orbitPivot = useRef<Group>(null!);
	const planetMesh = useRef<Mesh>(null!);
	const planetTex = useTexture(data.textureUrl);

	useEffect(() => {
		planetTex.colorSpace = SRGBColorSpace;
		planetTex.needsUpdate = true;
	}, [planetTex]);

	const lastFollowPos = useRef<Vector3 | null>(null);
	const desiredTarget = useRef(new Vector3());
	const desiredCamPos = useRef(new Vector3());
	const glideAlpha = useRef(0);
	const tmpPos = useRef(new Vector3());
	const tmpDelta = useRef(new Vector3());

	useEffect(() => {
		if (!followed) {
			lastFollowPos.current = null;
			glideAlpha.current = 0;
			return;
		}
		if (!planetMesh.current) return;
		planetMesh.current.getWorldPosition(tmpPos.current);
		lastFollowPos.current = tmpPos.current.clone();
		glideAlpha.current = 1.0;
	}, [followed]);

	useFrame((_, rawDt) => {
		const dt = Math.min(rawDt, 0.05);
		const days = paused ? 0 : timeScaleDaysPerSec * dt;

		if (days > 0) {
			if (data.orbitalPeriodDays > 0) {
				orbitPivot.current.rotation.y +=
					Math.PI * 2 * (days / data.orbitalPeriodDays);
			}
			if (data.rotationPeriodHours !== 0) {
				const periodDays = data.rotationPeriodHours / 24.0;
				// Cap super-fast spin at high time scales so visual rotation stays graceful
				const spinStep = MathUtils.clamp(
					Math.PI * 2 * (days / periodDays),
					-2.6 * dt,
					2.6 * dt,
				);
				planetMesh.current.rotation.y += spinStep;
			}
		}

		if (followed && controlsRef.current) {
			planetMesh.current.getWorldPosition(tmpPos.current);
			const ctrl = controlsRef.current;

			if (glideAlpha.current > 0.02) {
				// Smooth cinematic camera glide to frame the newly selected body!
				const framingDist = data.ring
					? Math.max(24, data.ring.outerUnits * 2.55)
					: Math.max(12, data.radiusUnits * 4.8);
				const outDir =
					tmpPos.current.lengthSq() > 1
						? tmpPos.current.clone().normalize()
						: new Vector3(0, 0, 1);
				// Position camera at a flattering sunlit 3/4 angle!
				const side = new Vector3(-outDir.z, 0, outDir.x);
				desiredTarget.current.copy(tmpPos.current);
				desiredCamPos.current
					.copy(tmpPos.current)
					.addScaledVector(outDir, framingDist * 0.55)
					.addScaledVector(side, framingDist * 0.72)
					.add(new Vector3(0, framingDist * 0.34, 0));

				const lerpT = 1 - Math.exp(-5.5 * dt);
				ctrl.target.lerp(desiredTarget.current, lerpT);
				ctrl.object.position.lerp(desiredCamPos.current, lerpT);
				ctrl.update();

				if (ctrl.target.distanceTo(desiredTarget.current) < 0.25) {
					glideAlpha.current = 0;
				} else {
					glideAlpha.current = Math.max(0, glideAlpha.current - dt * 0.85);
				}
				lastFollowPos.current = tmpPos.current.clone();
			} else if (lastFollowPos.current) {
				// Once arrived, gently carry camera along the planet's orbital motion so user can freely orbit around it!
				tmpDelta.current.copy(tmpPos.current).sub(lastFollowPos.current);
				if (tmpDelta.current.lengthSq() > 0) {
					ctrl.target.add(tmpDelta.current);
					ctrl.object.position.add(tmpDelta.current);
					ctrl.update();
					lastFollowPos.current.copy(tmpPos.current);
				}
			}
		}
	});

	const isSun = data.name === "Sun";

	return (
		<group>
			{showOrbit && data.distanceUnits > 0 && (
				<OrbitPath
					radius={data.distanceUnits}
					segments={256}
					color={data.accent}
					opacity={followed ? 0.62 : 0.2}
				/>
			)}

			<group ref={orbitPivot} rotation={[0, data.startAngle, 0]}>
				<group position={[data.distanceUnits, 0, 0]}>
					<group rotation={[MathUtils.degToRad(data.axialTiltDeg), 0, 0]}>
						{data.ring && (
							<PlanetaryRing
								textureUrl={data.ring.textureUrl}
								innerUnits={data.ring.innerUnits}
								outerUnits={data.ring.outerUnits}
								color={data.ring.color}
								opacity={data.ring.opacity}
							/>
						)}

						{moon && (
							<MoonOrbit
								moon={moon}
								showOrbit={showOrbit}
								timeScaleDaysPerSec={timeScaleDaysPerSec}
								paused={paused}
							/>
						)}

						{isSun && (
							<SunHalo accent={data.accent} radiusUnits={data.radiusUnits} />
						)}

						<mesh
							ref={planetMesh}
							onClick={(e) => {
								e.stopPropagation();
								setFollowed(data.name);
							}}
						>
							<sphereGeometry args={[data.radiusUnits, 48, 48]} />
							{isSun ? (
								<meshBasicMaterial map={planetTex} color="#ffefc4" />
							) : (
								<meshStandardMaterial
									map={planetTex}
									roughness={0.88}
									metalness={0.04}
								/>
							)}
						</mesh>

						{data.atmosphereColor && (
							<mesh scale={1.06}>
								<sphereGeometry args={[data.radiusUnits, 32, 32]} />
								<meshBasicMaterial
									color={data.atmosphereColor}
									transparent
									opacity={followed ? 0.16 : 0.11}
									depthWrite={false}
									blending={AdditiveBlending}
								/>
							</mesh>
						)}
					</group>
				</group>
			</group>
		</group>
	);
}

function PlanetaryRing({
	textureUrl,
	innerUnits,
	outerUnits,
	color,
	opacity,
}: {
	textureUrl?: string;
	innerUnits: number;
	outerUnits: number;
	color: string;
	opacity: number;
}) {
	const geometry = useMemo(
		() => createRadialRingGeometry(innerUnits, outerUnits, 128),
		[innerUnits, outerUnits],
	);

	useEffect(() => {
		return () => geometry.dispose();
	}, [geometry]);

	if (textureUrl) {
		return (
			<TexturedPlanetaryRing
				geometry={geometry}
				textureUrl={textureUrl}
				color={color}
				opacity={opacity}
			/>
		);
	}

	return (
		<mesh geometry={geometry} rotation={[Math.PI / 2, 0, 0]}>
			<meshBasicMaterial
				color={color}
				transparent
				opacity={opacity}
				depthWrite={false}
				side={DoubleSide}
			/>
		</mesh>
	);
}

function TexturedPlanetaryRing({
	geometry,
	textureUrl,
	color,
	opacity,
}: {
	geometry: RingGeometry;
	textureUrl: string;
	color: string;
	opacity: number;
}) {
	const ringTex = useTexture(textureUrl);
	useEffect(() => {
		ringTex.colorSpace = SRGBColorSpace;
		ringTex.needsUpdate = true;
	}, [ringTex]);

	return (
		<mesh geometry={geometry} rotation={[Math.PI / 2, 0, 0]}>
			<meshStandardMaterial
				map={ringTex}
				color={color}
				emissive={color}
				emissiveMap={ringTex}
				emissiveIntensity={0.82}
				transparent
				opacity={opacity}
				alphaTest={0.06}
				roughness={0.8}
				metalness={0.02}
				depthWrite={false}
				side={DoubleSide}
			/>
		</mesh>
	);
}

function MoonOrbit({
	moon,
	showOrbit,
	timeScaleDaysPerSec,
	paused,
}: {
	moon: MoonDef;
	showOrbit: boolean;
	timeScaleDaysPerSec: number;
	paused: boolean;
}) {
	const pivot = useRef<Group>(null!);
	const tex = useTexture(moon.textureUrl);

	useEffect(() => {
		tex.colorSpace = SRGBColorSpace;
		tex.needsUpdate = true;
	}, [tex]);

	useFrame((_, rawDt) => {
		if (paused) return;
		const dt = Math.min(rawDt, 0.05);
		const days = timeScaleDaysPerSec * dt;
		pivot.current.rotation.y += Math.PI * 2 * (days / moon.orbitalPeriodDays);
	});

	return (
		<group ref={pivot}>
			{showOrbit && (
				<OrbitPath radius={moon.distanceUnits} segments={64} color="#cbd5e1" opacity={0.22} />
			)}
			<group position={[moon.distanceUnits, 0, 0]}>
				<mesh>
					<sphereGeometry args={[moon.radiusUnits, 24, 24]} />
					<meshStandardMaterial map={tex} roughness={0.95} metalness={0} />
				</mesh>
			</group>
		</group>
	);
}

function createSunCoronaTexture(): CanvasTexture {
	const size = 256;
	const c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	const ctx = c.getContext("2d");
	if (ctx) {
		const g = ctx.createRadialGradient(
			size * 0.5,
			size * 0.5,
			size * 0.16,
			size * 0.5,
			size * 0.5,
			size * 0.5,
		);
		g.addColorStop(0, "rgba(255, 240, 195, 0.95)");
		g.addColorStop(0.32, "rgba(255, 196, 98, 0.52)");
		g.addColorStop(0.62, "rgba(247, 146, 52, 0.16)");
		g.addColorStop(1, "rgba(247, 120, 30, 0)");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, size, size);
	}
	const tex = new CanvasTexture(c);
	tex.colorSpace = SRGBColorSpace;
	return tex;
}

function SunHalo({
	radiusUnits,
}: {
	accent: string;
	radiusUnits: number;
}) {
	const coronaTex = useMemo(() => createSunCoronaTexture(), []);
	const spriteRef = useRef<import("three").Sprite>(null!);

	useEffect(() => {
		return () => coronaTex.dispose();
	}, [coronaTex]);

	useFrame(({ clock }) => {
		if (!spriteRef.current) return;
		const pulse = 1 + Math.sin(clock.elapsedTime * 0.8) * 0.028;
		const s = radiusUnits * 4.2 * pulse;
		spriteRef.current.scale.set(s, s, 1);
	});

	return (
		<sprite ref={spriteRef} scale={[radiusUnits * 4.2, radiusUnits * 4.2, 1]}>
			<spriteMaterial
				map={coronaTex}
				transparent
				depthWrite={false}
				blending={AdditiveBlending}
			/>
		</sprite>
	);
}
