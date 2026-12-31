export type ThemeId =
	| "devblog"
	| "paper"
	| "matcha"
	| "nordic"
	| "terracotta";

export interface RGB {
	r: number;
	g: number;
	b: number;
}

export interface BinaryTheme {
	id: ThemeId;
	label: string;
	shortLabel: string;
	bg: string;
	surface: string;
	border: string;
	accent: string;
	accentRgb: RGB;
	teams: [
		{
			name: string;
			tileHex: string;
			tileRgb: RGB;
			tileAltRgb: RGB;
			ballHex: string;
			ballRgb: RGB;
			ballCoreHex: string;
		},
		{
			name: string;
			tileHex: string;
			tileRgb: RGB;
			tileAltRgb: RGB;
			ballHex: string;
			ballRgb: RGB;
			ballCoreHex: string;
		},
	];
}

function hexToRgb(hex: string): RGB {
	const v = hex.replace("#", "");
	return {
		r: parseInt(v.slice(0, 2), 16),
		g: parseInt(v.slice(2, 4), 16),
		b: parseInt(v.slice(4, 6), 16),
	};
}

export const BINARY_THEMES: BinaryTheme[] = [
	{
		id: "devblog",
		label: "Wheat & Slate",
		shortLabel: "DevBlog",
		bg: "#14171a",
		surface: "#1b1e23",
		border: "#34373e",
		accent: "#8f7dff",
		accentRgb: hexToRgb("#8f7dff"),
		teams: [
			{
				name: "Wheat",
				tileHex: "#ede7da",
				tileRgb: hexToRgb("#ede7da"),
				tileAltRgb: hexToRgb("#e3dccd"),
				ballHex: "#1c2028",
				ballRgb: hexToRgb("#1c2028"),
				ballCoreHex: "#ede7da",
			},
			{
				name: "Slate",
				tileHex: "#1e222a",
				tileRgb: hexToRgb("#1e222a"),
				tileAltRgb: hexToRgb("#252a34"),
				ballHex: "#ede7da",
				ballRgb: hexToRgb("#ede7da"),
				ballCoreHex: "#1e222a",
			},
		],
	},
	{
		id: "paper",
		label: "Paper & Ink",
		shortLabel: "Paper",
		bg: "#10141b",
		surface: "#171d26",
		border: "rgba(255, 255, 255, 0.11)",
		accent: "#d95d39",
		accentRgb: hexToRgb("#d95d39"),
		teams: [
			{
				name: "Light",
				tileHex: "#efe9dd",
				tileRgb: hexToRgb("#efe9dd"),
				tileAltRgb: hexToRgb("#e5dfd2"),
				// Ball travels on Light tiles -> dark ink shell with warm highlight core
				ballHex: "#1c2430",
				ballRgb: hexToRgb("#1c2430"),
				ballCoreHex: "#efe9dd",
			},
			{
				name: "Ink",
				tileHex: "#1c2430",
				tileRgb: hexToRgb("#1c2430"),
				tileAltRgb: hexToRgb("#232d3b"),
				// Ball travels on Ink tiles -> warm paper shell with dark core
				ballHex: "#efe9dd",
				ballRgb: hexToRgb("#efe9dd"),
				ballCoreHex: "#1c2430",
			},
		],
	},
	{
		id: "matcha",
		label: "Sage & Pine",
		shortLabel: "Sage",
		bg: "#0f1613",
		surface: "#16211c",
		border: "rgba(220, 232, 218, 0.12)",
		accent: "#d69f4c",
		accentRgb: hexToRgb("#d69f4c"),
		teams: [
			{
				name: "Sage",
				tileHex: "#d8e2d1",
				tileRgb: hexToRgb("#d8e2d1"),
				tileAltRgb: hexToRgb("#cdd9c5"),
				ballHex: "#1c2f27",
				ballRgb: hexToRgb("#1c2f27"),
				ballCoreHex: "#d8e2d1",
			},
			{
				name: "Pine",
				tileHex: "#1c2f27",
				tileRgb: hexToRgb("#1c2f27"),
				tileAltRgb: hexToRgb("#233a30"),
				ballHex: "#d8e2d1",
				ballRgb: hexToRgb("#d8e2d1"),
				ballCoreHex: "#1c2f27",
			},
		],
	},
	{
		id: "nordic",
		label: "Frost & Fjord",
		shortLabel: "Nordic",
		bg: "#0c131c",
		surface: "#131e2c",
		border: "rgba(216, 231, 245, 0.12)",
		accent: "#e06d53",
		accentRgb: hexToRgb("#e06d53"),
		teams: [
			{
				name: "Frost",
				tileHex: "#dde7f0",
				tileRgb: hexToRgb("#dde7f0"),
				tileAltRgb: hexToRgb("#d1dfeb"),
				ballHex: "#1c334a",
				ballRgb: hexToRgb("#1c334a"),
				ballCoreHex: "#dde7f0",
			},
			{
				name: "Fjord",
				tileHex: "#1c334a",
				tileRgb: hexToRgb("#1c334a"),
				tileAltRgb: hexToRgb("#233f5a"),
				ballHex: "#dde7f0",
				ballRgb: hexToRgb("#dde7f0"),
				ballCoreHex: "#1c334a",
			},
		],
	},
	{
		id: "terracotta",
		label: "Sand & Clay",
		shortLabel: "Clay",
		bg: "#17110e",
		surface: "#221915",
		border: "rgba(244, 224, 206, 0.12)",
		accent: "#e6a84c",
		accentRgb: hexToRgb("#e6a84c"),
		teams: [
			{
				name: "Sand",
				tileHex: "#f0dfd0",
				tileRgb: hexToRgb("#f0dfd0"),
				tileAltRgb: hexToRgb("#e6d2c0"),
				ballHex: "#5d2a24",
				ballRgb: hexToRgb("#5d2a24"),
				ballCoreHex: "#f0dfd0",
			},
			{
				name: "Clay",
				tileHex: "#5d2a24",
				tileRgb: hexToRgb("#5d2a24"),
				tileAltRgb: hexToRgb("#6c322b"),
				ballHex: "#f0dfd0",
				ballRgb: hexToRgb("#f0dfd0"),
				ballCoreHex: "#5d2a24",
			},
		],
	},
];

export function getThemeById(id: ThemeId): BinaryTheme {
	return BINARY_THEMES.find((t) => t.id === id) ?? BINARY_THEMES[0];
}
