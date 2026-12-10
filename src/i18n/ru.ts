/* The game in Russian (since v151): see core/i18n.ts. Names (countries, regions, units, styles) are only ever matched whole; texts may be
   templates. */
import { RU_LOG } from './ru-log';
import { RU_UI } from './ru-ui';
import { RU_COUNTRIES, RU_THINGS } from './ru-names';
import { RU_REGIONS } from './ru-regions';
import { RU_RUSSIA } from './ru-russia';

export const RU_NAMES: Record<string, string> = { ...RU_RUSSIA, ...RU_REGIONS, ...RU_COUNTRIES, ...RU_THINGS };
export const RU_TEXT: Record<string, string> = { ...RU_LOG, ...RU_UI };
