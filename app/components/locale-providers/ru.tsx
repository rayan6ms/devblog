"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { ruMessages } from "@/lib/messages/ru";

export default function RuLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="ru" messages={ruMessages}>
			{children}
		</LocaleProvider>
	);
}
