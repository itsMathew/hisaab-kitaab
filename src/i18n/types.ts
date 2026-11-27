export type Language = 'hi' | 'en' | 'mr' | 'ml';

export const SUPPORTED_LANGUAGES: ReadonlyArray<{ code: Language; label: string }> = [
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'Marathi (मराठी)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
];

export function isSupportedLanguage(value: string): value is Language {
  return value === 'hi' || value === 'en' || value === 'mr' || value === 'ml';
}
