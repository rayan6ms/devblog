/** @type {import('tailwindcss').Config} */
module.exports = {
	content: [
		"./pages/**/*.{js,ts,jsx,tsx,mdx}",
		"./components/**/*.{js,ts,jsx,tsx,mdx}",
		"./app/**/*.{js,ts,jsx,tsx,mdx}",
	],
	theme: {
		extend: {
			backgroundImage: {
				"gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
				"gradient-conic":
					"conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
			},
			colors: {
				darkBg: "#14171A",
				lessDarkBg: "#1B1E23",
				greyBg: "#22252C",
				wheat: "#EDE7DA",
				purpleContrast: "#674FF8",
			},
			fontFamily: {
				sans: ["var(--font-ibm-plex-sans)", "system-ui", "sans-serif"],
				somerton: ["var(--font-somerton)", "sans-serif"],
				europa: ["var(--font-ibm-plex-sans)", "system-ui", "sans-serif"],
				roboto: ["var(--font-ibm-plex-sans)", "system-ui", "sans-serif"],
			},
			lineClamp: {
				10: "10",
			},
		},
		screens: {
			xxs: "400px",
			xs: "480px",
			sm: "640px",
			md: "768px",
			lg: "1024px",
			xl: "1280px",
			xxl: "1400px",
			"3xl": "1752px",
		},
	},
	plugins: [],
};
