import { z } from "zod";

export const narrativeFields = {
  travelPurpose: { label: "Seyahat amacı açıklaması", limit: 2000 },
  funding: { label: "Finansman açıklaması", limit: 2000 },
  accommodation: { label: "Konaklama açıklaması", limit: 2000 },
  insurance: { label: "Seyahat sigortası açıklaması (isteğe bağlı)", limit: 2000 },
  fictionalExcerpts: { label: "Kurgusal belge alıntıları", limit: 3000 },
} as const;
export const narrativeSchema = z.strictObject({
  travelPurpose: z.string().trim().min(1, "Seyahat amacı açıklamasını girin.").max(2000, "En fazla 2.000 karakter girin."),
  funding: z.string().trim().min(1, "Finansman açıklamasını girin.").max(2000, "En fazla 2.000 karakter girin."),
  accommodation: z.string().trim().min(1, "Konaklama açıklamasını girin.").max(2000, "En fazla 2.000 karakter girin."),
  insurance: z.string().trim().max(2000, "En fazla 2.000 karakter girin.").default(""),
  fictionalExcerpts: z.string().trim().max(3000, "En fazla 3.000 karakter girin.").default(""),
});
export const emptyNarratives = () => ({
  travelPurpose: "",
  funding: "",
  accommodation: "",
  insurance: "",
  fictionalExcerpts: "",
});
export interface AnalysisOptions {
  useAI: boolean;
  consented: boolean;
}

/** Conservative backstop, not a complete personal-information detector. */
export function hasIdentifierLikeText(text: string): boolean {
  return /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:[A-Z]{1,2}\d{6,9}|\d{9,})\b|(?:\+\d[\d ()-]{8,}\d)|(?:ad\s*soyad|full\s*name|passport\s*(?:no|number)|pasaport\s*(?:no|numarası))\s*[:=]\s*\S/iu.test(
    text
  );
}
