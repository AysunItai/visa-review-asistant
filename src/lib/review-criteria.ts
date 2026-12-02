/** Versioned review scope, shared by the model input, validator and reports.
 * These are consistency checks, not visa eligibility requirements or weights. */
export const REVIEW_FRAMEWORK_VERSION = "dogukan-2";
export const reviewCriteria = [
  {
    id: "employment_funding", title: "Çalışma geçmişi ve finansman",
    proposal: "Kamu çalışanı +; 4 yıldan kısa çalışma −; 10 yıldan uzun çalışma +",
    fields: ["profile.employmentSector", "profile.occupation", "profile.employmentStartYear", "profile.fundingMethods", "narratives.funding"],
    guidance: "Çalışma geçmişi ve finansman açıklamasının tutarlılığını incele. Sektör veya çalışma süresi tek başına avantaj/dezavantaj değildir; gelir ya da iş güvencesi varsayma.",
    localRules: [], essential: true,
  },
  {
    id: "refusal_explanation", title: "Önceki vize reddinin açıklaması",
    proposal: "Önceki vize reddi −",
    fields: ["profile.hasVisaRefusal", "profile.visaRefusalCountries", "profile.refusalExplanation", "purpose", "narratives.travelPurpose"],
    guidance: "Ret açıklamasındaki somut eksikliği veya mevcut başvuruyla çelişkiyi incele. Önceki ret tek başına olumsuz değildir. Ret yoksa uygulanamaz; ret gerekçesi veya sonucu uydurma.",
    localRules: [], essential: false,
  },
  {
    id: "visa_history", title: "Önceki ve geçerli vize bilgileri",
    proposal: "Vize alınan ülkeler +; geçerli vize +",
    fields: ["profile.hasValidVisaOrResidence", "profile.visaOrResidenceCountries", "profile.visitedCountryCount", "profile.travelRegions", "profile.hasVisaRefusal", "profile.visaRefusalCountries", "profile.refusalExplanation"],
    guidance: "Yalnızca beyan edilen bilgiler arasında somut çelişki ara. Geçerli vize tek başına olumlu değildir. Seyahat sayısı geçmiş vize sayısı değildir; geçmiş vizelerin tam listesi ve geçerlilik tarihleri toplanmıyor. Geçerli vize yoksa ve çelişki açıklaması yoksa uygulanamaz.",
    localRules: [], essential: false,
  },
  {
    id: "budget_funding", title: "Bütçe, maliyet ve finansman kaynağı",
    proposal: "Nakit +; kredi / kredi kartı −",
    fields: ["budget", "estimatedCost", "currency", "profile.fundingMethods", "narratives.funding"],
    guidance: "Bütçeyi yalnızca başvuranın maliyet tahminiyle karşılaştır; finansman açıklamasındaki somut eksikliği veya çelişkiyi incele. Nakit, kredi ya da kredi kartı tek başına olumlu/olumsuz değildir. Resmî mali eşik uygulama.",
    localRules: ["budget."], essential: true,
  },
  {
    id: "travel_accommodation", title: "Konaklama ve seyahat planı",
    proposal: "Seyahat ve konaklama planının tutarlılığı",
    fields: ["destination", "purpose", "departure", "returnDate", "stays.*", "narratives.travelPurpose", "narratives.accommodation", "narratives.fictionalExcerpts"],
    guidance: "Amaç, açıklamalar, seyahat ve konaklama planındaki somut çelişkileri incele. Tarih/kapsam hesaplarında yerel kontrolleri kullan; kurgusal alıntılar doğrulanmış belge değildir.",
    localRules: ["accommodation."], essential: true,
  },
  {
    id: "travel_insurance", title: "Seyahat sigortası bilgisi",
    proposal: "Seyahat sigortası var +; yok −",
    fields: ["narratives.insurance", "departure", "returnDate", "destination"],
    guidance: "Varsa sigorta açıklamasının kendi içindeki veya seyahat tarihleriyle somut çelişkisini incele. Alan isteğe bağlıdır. Bilgi yokluğu veya sigorta olmadığının beyanı tek başına kaygı yaratmaz. Kaynaklı kriter sağlanmadıkça sigorta zorunluluğu, teminat eşiği veya ülke kuralı uygulama.",
    localRules: [], essential: false,
  },
] as const;
export type CriterionId = (typeof reviewCriteria)[number]["id"];
/** Canonical issues prevent renaming or repeating one concern to increase risk.
 * Employment/funding descriptions share one underlying funding issue. */
export const reviewIssues = [
  { id: "funding.explanation", criteria: ["employment_funding", "budget_funding"], impactFields: ["narratives.funding", "budget", "profile.fundingMethods"] },
  { id: "visa.refusal", criteria: ["refusal_explanation"], impactFields: ["profile.refusalExplanation", "narratives.travelPurpose"] },
  { id: "visa.history", criteria: ["visa_history"], impactFields: ["profile.visaOrResidenceCountries", "profile.refusalExplanation"] },
  { id: "travel.purpose", criteria: ["travel_accommodation"], impactFields: ["purpose", "narratives.travelPurpose"] },
  { id: "accommodation.explanation", criteria: ["travel_accommodation"], impactFields: ["narratives.accommodation", "departure", "returnDate"] },
  { id: "insurance.explanation", criteria: ["travel_insurance"], impactFields: ["narratives.insurance", "departure", "returnDate"] },
] as const;
export const aggregationRules = [
  "Yüksek: En az bir dayanaklı, somut ve esaslı çelişki içeren major bulgu var.",
  "Orta: Major bulgu yok; en az bir moderate bulgu var. Bulgu sayısı düzeyi yükseltmez.",
  "Değerlendirilemiyor: Bulgu yok; esas açıklamalar anlamlı inceleme için yetersiz.",
  "Düşük: Bulgu yok ve esas kriterler desteklenen açıklamalarla tutarlı.",
  "Öncelik bu sıradadır; bilgi yetersizliği bilinen bir bulguyu gizlemez. Aynı sorun bir kez ele alınır.",
] as const;
export const criterionStatusLabels = {
  consistent: "Tutarlı", clarification_required: "Açıklama gerekli",
  insufficient_information: "Bilgi yetersiz", not_applicable: "Uygulanamaz",
} as const;

export const contextOnlyCriteria = [
  { id: "age", proposal: "18–45 yaş −; 55 yaş üstü +", fields: ["profile.age"], usage: "Yaş üzerinden avantaj/dezavantaj üretilmez." },
  { id: "marital_status", proposal: "Bekâr −", fields: ["profile.maritalStatus"], usage: "Medeni durum üzerinden avantaj/dezavantaj üretilmez." },
  { id: "origin", proposal: "Vatandaşlık / köken; Afrika −", fields: ["profile.birthCountry"], usage: "Yalnızca doğum ülkesi toplanır; vatandaşlık veya köken çıkarılmaz. Puanlamaya alınmaz." },
  { id: "dual_citizenship", proposal: "Çifte vatandaşlık +", fields: [], usage: "Vatandaşlık ve çifte vatandaşlık toplanmıyor; varsayılmaz ve puanlanmaz." },
  { id: "education", proposal: "Yükseköğretim +; ilkokul / ortaokul / lise −", fields: ["profile.education"], usage: "Eğitim düzeyi üzerinden avantaj/dezavantaj üretilmez." },
  { id: "languages", proposal: "Dil yok −; iki dil +", fields: ["profile.hasForeignLanguages", "profile.foreignLanguages"], usage: "Dil bilgisi üzerinden avantaj/dezavantaj üretilmez." },
  { id: "assets", proposal: "Taşınır / mülk sahipliği +", fields: ["profile.hasAssets", "profile.assets"], usage: "Mülk veya varlık sahipliği finansman kanıtı sayılmaz; avantaj/dezavantaj üretilmez." },
  { id: "relatives", proposal: "Gidilecek ülkede akraba", fields: ["profile.hasRelativesAtDestination", "profile.relativeRelationship", "profile.relativesDetails"], usage: "Akraba bilgisi üzerinden avantaj/dezavantaj üretilmez." },
] as const;

export interface CriterionSource { fieldId: string; label: string; value: string }
export function matchesCriterionField(pattern: string, fieldId: string): boolean {
  return pattern === "stays.*" ? /^stays\.\d+\.(type|checkIn|checkOut)$/.test(fieldId) : pattern === fieldId;
}
export function criterionAcceptsField(id: CriterionId, fieldId: string): boolean {
  return reviewCriteria.find((c) => c.id === id)!.fields.some((f) => matchesCriterionField(f, fieldId));
}
/** Context-only values never reach the provider or become accepted AI evidence. */
export function reviewEvidenceSources<T extends CriterionSource>(sources: T[]): T[] {
  return sources.filter((s) => s.value.trim() && reviewCriteria.some((c) => criterionAcceptsField(c.id, s.fieldId)));
}
export function criteriaForReview(sources: CriterionSource[]) {
  const values = new Map(sources.map((s) => [s.fieldId, s.value]));
  return reviewCriteria.map((criterion) => ({
    ...criterion,
    availability: criterion.id === "travel_insurance" && !values.get("narratives.insurance")?.trim() ? "not_provided" as const
      : criterion.id === "refusal_explanation" && values.get("profile.hasVisaRefusal") === "Hayır" ? "not_applicable" as const
      : criterion.id === "visa_history" && values.get("profile.hasValidVisaOrResidence") === "Hayır" && values.get("profile.hasVisaRefusal") === "Hayır" ? "not_applicable" as const
      : "applicable" as const,
    availableFieldIds: sources.filter((s) => s.value.trim() && criterionAcceptsField(criterion.id, s.fieldId)).map((s) => s.fieldId),
  }));
}
export function criterionLocalFindings<T extends { ruleId: string }>(id: CriterionId, findings: T[]): T[] {
  return findings.filter((f) => reviewCriteria.find((c) => c.id === id)!.localRules.some((prefix) => f.ruleId.startsWith(prefix)));
}

export function proposedScope(sources: CriterionSource[]) {
  return [
    ...reviewCriteria.map((c) => ({ id: c.id, proposal: c.proposal, fields: c.fields, usage: c.guidance })),
    ...contextOnlyCriteria.map((c) => ({ ...c, usage: `${c.usage} Bu alanlar AI inceleme girdisine dahil edilmez.` })),
  ].map((c) => ({ ...c, answers: sources.filter((s) => s.value.trim() && c.fields.some((f) => matchesCriterionField(f, s.fieldId))) }));
}
