import type { Locale } from "./i18n-shared";
import { deMessages } from "./messages/de";
import { enMessages, type MessageDictionary } from "./messages/en";
import { esMessages } from "./messages/es";
import { frMessages } from "./messages/fr";
import { jaMessages } from "./messages/ja";
import { ptBrMessages } from "./messages/pt-BR";
import { ruMessages } from "./messages/ru";

export type { Locale } from "./i18n-shared";
export type { MessageDictionary } from "./messages/en";

export {
	DEFAULT_LOCALE,
	getIntlLocale,
	getLocaleLabel,
	isExternalHref,
	LOCALE_COOKIE,
	LOCALE_HEADER,
	LOCALE_QUERY_PARAM,
	LOCALES,
	localeOptions,
	normalizeAppPathname,
	resolveLocale,
	withLocaleQuery,
} from "./i18n-shared";

const dictionaries: Record<Locale, MessageDictionary> = {
	en: enMessages,
	"pt-BR": ptBrMessages,
	es: esMessages,
	de: deMessages,
	ru: ruMessages,
	fr: frMessages,
	ja: jaMessages,
};

export function getMessages(locale: Locale): MessageDictionary {
	return dictionaries[locale];
}
