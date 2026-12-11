export const english = document.documentElement.lang === 'en';
export const t = (fr: string, en: string) => (english ? en : fr);
