import { useI18n } from "./LocaleProvider";

interface CircleProgressProps {
	radius: number;
	stroke: number;
	progress: number;
}

export default function CircleProgress({
	radius,
	stroke,
	progress,
}: CircleProgressProps) {
	const { messages } = useI18n();
	const clamped = Math.max(0, Math.min(100, Math.round(progress)));
	const normalizedRadius = radius - stroke;
	const circumference = normalizedRadius * 2 * Math.PI;
	const strokeDashoffset = circumference - (clamped / 100) * circumference;

	const angle = (clamped / 100) * 2 * Math.PI - Math.PI / 2;
	const x = radius + normalizedRadius * Math.cos(angle);
	const y = radius + normalizedRadius * Math.sin(angle);

	return (
		<svg
			height={radius * 2}
			width={radius * 2}
			role="img"
			aria-label={messages.common.percentComplete(clamped)}
		>
			<circle
				stroke="#674FF8"
				fill="rgba(20, 23, 26, 0.94)"
				strokeWidth={stroke}
				strokeDasharray={`${circumference} ${circumference}`}
				style={{ strokeDashoffset }}
				transform={`rotate(-90 ${radius} ${radius})`}
				r={normalizedRadius}
				cx={radius}
				cy={radius}
			/>
			<text
				className="font-bold"
				x="50%"
				y="50%"
				textAnchor="middle"
				fill="white"
				dy=".3em"
			>
				{clamped}
				<tspan className="text-xs">%</tspan>
			</text>
			<circle cx={x} cy={y} r={stroke} fill="#674FF8" />
		</svg>
	);
}
