import { FaGithub, FaGoogle } from "react-icons/fa6";

export const SOCIAL_AUTH_OPTIONS = [
	{
		provider: "google",
		icon: FaGoogle,
		bgColor: "bg-slate-700",
		hoverBgColor: "hover:bg-slate-800/60 border border-gray-600/60",
	},
	{
		provider: "github",
		icon: FaGithub,
		bgColor: "bg-gray-800",
		hoverBgColor: "hover:bg-gray-900 border border-gray-700",
	},
] as const;

export function firstErrorMessage(errors: unknown[]): string | null {
	for (const err of errors) {
		if (typeof err === "string" && err) return err;
		if (err && typeof err === "object" && "message" in err) {
			const msg = (err as { message?: unknown }).message;
			if (typeof msg === "string" && msg) return msg;
		}
	}
	return null;
}
