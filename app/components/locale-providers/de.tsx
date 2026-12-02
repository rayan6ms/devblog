"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { deMessages } from "@/lib/messages/de";

export default function DeLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="de" messages={deMessages}>
			{children}
		</LocaleProvider>
	);
}
