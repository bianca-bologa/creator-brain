/* Looks: what the client components need. A "Look" is the UI name for a saved design system (table `looks`). */
import type { MessageKey, Translator } from '@/i18n';
import type { LookCategory } from './blocks';
import { fontName } from './fonts';
import type { LookParts, LookStyle } from './style';

export * from './blocks';
export * from './fonts';
export * from './style';

/** A saved look as the pages pass it to client components. */
export type LookData = { id: string; name: string; category: LookCategory; templateId: string | null; parts: LookParts; style: LookStyle; updatedAt: string };

export const categoryLabel = (L: Translator, id: LookCategory) => L(`lookcat.${id}` as MessageKey);
export const starterName = (L: Translator, id: string) => L(`template.${id}.name` as MessageKey);
export const starterDesc = (L: Translator, id: string) => L(`template.${id}.desc` as MessageKey);
export const pairingName = (L: Translator, id: string) => L(`pairing.${id}.name` as MessageKey);
export const paletteName = (L: Translator, id: string) => L(`palette.${id}.name` as MessageKey);
export const treatmentName = (L: Translator, id: string) => L(`treatment.${id}.name` as MessageKey);
export const treatmentDesc = (L: Translator, id: string) => L(`treatment.${id}.desc` as MessageKey);
export const fontsLabel = (s: Pick<LookStyle, 'fontPrimary' | 'fontSecondary'>) => `${fontName(s.fontPrimary)} + ${fontName(s.fontSecondary)}`;
/** The colours a card shows as swatches. */
export const swatchColors = (s: LookStyle) => [s.colorText, s.colorSecondary, s.colorAccent, s.bgColor, s.highlightColor];
