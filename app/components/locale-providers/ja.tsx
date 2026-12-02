"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { jaMessages } from "@/lib/messages/ja";

export default function JaLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="ja" messages={jaMessages}>
			{children}
		</LocaleProvider>
	);
}
