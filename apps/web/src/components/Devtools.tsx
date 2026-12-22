import { TanStackDevtools } from "@tanstack/react-devtools";
import { formDevtoolsPlugin } from "@tanstack/react-form-devtools";
import { hotkeysDevtoolsPlugin } from "@tanstack/react-hotkeys-devtools";
import { pacerDevtoolsPlugin } from "@tanstack/react-pacer-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

export default function Devtools() {
	if (!import.meta.env.DEV) {
		return null;
	}

	return (
		<TanStackDevtools
			config={{ position: "bottom-right" }}
			plugins={[
				{
					name: "TanStack Router",
					render: <TanStackRouterDevtoolsPanel />,
				},
				{
					name: "TanStack Query",
					render: <ReactQueryDevtoolsPanel />,
				},
				formDevtoolsPlugin(),
				pacerDevtoolsPlugin(),
				hotkeysDevtoolsPlugin(),
			]}
		/>
	);
}
