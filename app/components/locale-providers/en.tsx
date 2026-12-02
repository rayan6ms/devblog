"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { enMessages } from "@/lib/messages/en";

export default function EnLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="en" messages={enMessages}>
			{children}
		</LocaleProvider>
	);
}
