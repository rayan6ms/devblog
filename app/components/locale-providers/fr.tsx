"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { frMessages } from "@/lib/messages/fr";

export default function FrLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="fr" messages={frMessages}>
			{children}
		</LocaleProvider>
	);
}
