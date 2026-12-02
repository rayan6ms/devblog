"use client";

import type { ReactNode } from "react";
import LocaleProvider from "@/components/LocaleProvider";
import { ptBrMessages } from "@/lib/messages/pt-BR";

export default function PtBrLocaleProvider({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<LocaleProvider locale="pt-BR" messages={ptBrMessages}>
			{children}
		</LocaleProvider>
	);
}
