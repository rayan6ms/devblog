import type { Locale } from "@/lib/i18n-shared";
import type { MessageDictionary } from "@/lib/messages/en";

const cache = new Map<Locale, MessageDictionary>();

export async function loadMessages(locale: Locale): Promise<MessageDictionary> {
	const cached = cache.get(locale);
	if (cached) {
		return cached;
	}

	let loaded: MessageDictionary;
	switch (locale) {
		case "pt-BR":
			loaded = (await import("@/lib/messages/pt-BR")).ptBrMessages;
			break;
		case "es":
			loaded = (await import("@/lib/messages/es")).esMessages;
			break;
		case "de":
			loaded = (await import("@/lib/messages/de")).deMessages;
			break;
		case "ru":
			loaded = (await import("@/lib/messages/ru")).ruMessages;
			break;
		case "fr":
			loaded = (await import("@/lib/messages/fr")).frMessages;
			break;
		case "ja":
			loaded = (await import("@/lib/messages/ja")).jaMessages;
			break;
		default:
			loaded = (await import("@/lib/messages/en")).enMessages;
			break;
	}

	cache.set(locale, loaded);
	return loaded;
}

export function getLoadedMessages(locale: Locale): MessageDictionary | undefined {
	return cache.get(locale);
}
