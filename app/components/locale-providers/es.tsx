"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { esMessages } from "@/lib/messages/es";

export default function EsLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="es" messages={esMessages}>
			{children}
		</LocaleProvider>
	);
}
