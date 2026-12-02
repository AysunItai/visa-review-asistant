import { z } from "zod";
import { applicationSchema, declarations, type Application } from "./validation.ts";
import { profileLabels, type ApplicantProfile } from "./applicant-profile.ts";
import { narrativeFields, hasIdentifierLikeText } from "./narratives.ts";
import { reviewValidatedContext } from "./review.ts";
import { reviewCriteria, reviewEvidenceSources, criteriaForReview, criterionAcceptsField, criterionLocalFindings, criterionStatusLabels, REVIEW_FRAMEWORK_VERSION } from "./review-criteria.ts";

type ConditionalProfileKey = "travelRegions" | "visaOrResidenceCountries" | "visaRefusalCountries" |
  "refusalExplanation" | "foreignLanguages" | "relativeRelationship" | "relativesDetails" | "assets";
export type ActiveApplication = Omit<Application, "profile"> & {
  profile: Omit<ApplicantProfile, ConditionalProfileKey> & Partial<Pick<ApplicantProfile, ConditionalProfileKey>>;
};

// Explicit allowlist. Do not spread React state or add fields without updating disclosure/tests.
function activeApplication(a: Application): ActiveApplication {
  const p = a.profile;
  return {
    reference: a.reference, destination: a.destination, purpose: a.purpose,
    departure: a.departure, returnDate: a.returnDate, currency: a.currency,
    budget: a.budget, estimatedCost: a.estimatedCost,
    stays: a.stays.map(({ type, checkIn, checkOut }) => ({ type, checkIn, checkOut })),
    declarations: {
      identity: a.declarations.identity, itinerary: a.declarations.itinerary,
      budget: a.declarations.budget, accommodation: a.declarations.accommodation,
    },
    notes: a.notes,
    narratives: {
      travelPurpose: a.narratives.travelPurpose, funding: a.narratives.funding,
      accommodation: a.narratives.accommodation, fictionalExcerpts: a.narratives.fictionalExcerpts,
      insurance: a.narratives.insurance,
    },
    profile: {
      employmentSector: p.employmentSector, occupation: p.occupation,
      employmentStartYear: p.employmentStartYear, maritalStatus: p.maritalStatus,
      age: p.age, birthCountry: p.birthCountry, education: p.education,
      visitedCountryCount: p.visitedCountryCount,
      ...(Number(p.visitedCountryCount) > 0 ? { travelRegions: [...p.travelRegions] } : {}),
      hasValidVisaOrResidence: p.hasValidVisaOrResidence,
      ...(p.hasValidVisaOrResidence === "Evet" ? { visaOrResidenceCountries: p.visaOrResidenceCountries } : {}),
      hasVisaRefusal: p.hasVisaRefusal,
      ...(p.hasVisaRefusal === "Evet" ? { visaRefusalCountries: p.visaRefusalCountries, refusalExplanation: p.refusalExplanation } : {}),
      hasForeignLanguages: p.hasForeignLanguages,
      ...(p.hasForeignLanguages === "Evet" ? { foreignLanguages: p.foreignLanguages } : {}),
      hasRelativesAtDestination: p.hasRelativesAtDestination,
      ...(p.hasRelativesAtDestination === "Evet" ? { relativeRelationship: p.relativeRelationship, relativesDetails: p.relativesDetails } : {}),
      hasAssets: p.hasAssets,
      ...(p.hasAssets === "Evet" ? { assets: [...p.assets] } : {}),
      fundingMethods: [...p.fundingMethods],
    },
  };
}
export const aiRequestSchema = z.strictObject({
  application: applicationSchema.strict(),
  consent: z.literal(true),
}).transform(({ application, consent }) => ({ application: activeApplication(application), consent }));
export type AIRequest = z.infer<typeof aiRequestSchema>;
export function toAIRequest(application: Application): AIRequest {
  return { application: activeApplication(applicationSchema.parse(application)), consent: true };
}

export interface EvidenceSource { fieldId: string; label: string; value: string }
export function evidenceSources(input: AIRequest): EvidenceSource[] {
  const a = input.application;
  const labels = {
    reference: "Başvuru referansı", destination: "Gidilecek ülke", purpose: "Seyahat amacı",
    departure: "Gidiş tarihi", returnDate: "Dönüş tarihi", currency: "Para birimi",
    budget: "Beyan edilen bütçe", estimatedCost: "Kullanıcının maliyet tahmini", notes: "İnceleme notu",
  } as const;
  const sources: EvidenceSource[] = Object.entries(labels).map(([key, label]) => ({
    fieldId: key, label, value: a[key as keyof typeof labels],
  }));
  a.stays.forEach((stay, index) => {
    for (const [key, label] of [["type", "Tür"], ["checkIn", "Giriş"], ["checkOut", "Çıkış"]] as const)
      sources.push({ fieldId: `stays.${index}.${key}`, label: `Konaklama ${index + 1} · ${label}`, value: stay[key] });
  });
  for (const key of Object.keys(declarations) as (keyof typeof declarations)[])
    sources.push({ fieldId: `declarations.${key}`, label: declarations[key], value: a.declarations[key] ? "İşaretli" : "İşaretlenmedi" });
  for (const key of Object.keys(narrativeFields) as (keyof typeof narrativeFields)[])
    sources.push({ fieldId: `narratives.${key}`, label: narrativeFields[key].label, value: a.narratives[key] });
  for (const key of Object.keys(profileLabels) as (keyof ApplicantProfile)[]) {
    const value = a.profile[key];
    if (value !== undefined) sources.push({ fieldId: `profile.${key}`, label: profileLabels[key], value: Array.isArray(value) ? value.join(", ") : value });
  }
  return sources;
}
export function containsIdentifierLikeText(input: AIRequest): boolean {
  return evidenceSources(input).some(({ value }) => hasIdentifierLikeText(value));
}

export const assessmentLabels = {
  no_material_concern_identified: "Belirgin kaygı saptanmadı",
  clarification_required: "Açıklama gerekli",
  significant_concerns_identified: "Önemli inceleme kaygıları var",
  insufficient_information: "Değerlendirme için bilgi yetersiz",
} as const;
export const concernLabels = { low: "Düşük", medium: "Orta", high: "Yüksek", unable_to_assess: "Değerlendirilemiyor" } as const;
export const CONCERN_NOTE = "Bu düzey, gönderilen bilgilerdeki açıklama ve tutarlılık sorunlarını anlatır; vize reddinin hesaplanmış olasılığı değildir. Nihai demo kararı yöneticiye aittir.";
export const priorityLabels = { low: "Düşük öncelik", medium: "Orta öncelik", high: "Yüksek öncelik" } as const;
const evidenceItemSchema = z.strictObject({
  fieldId: z.string().min(1).max(100), value: z.string().min(1).max(1000),
});
const evidenceSchema = z.array(evidenceItemSchema).min(1).max(6);
const criterionIdSchema = z.enum(reviewCriteria.map((c) => c.id));
const criterionAssessmentSchema = z.strictObject({
  criterionId: criterionIdSchema,
  status: z.enum(["consistent", "clarification_required", "insufficient_information", "not_applicable"]),
  evidence: z.array(evidenceItemSchema).max(6),
  rationale: z.string().trim().min(1).max(800),
  clarificationQuestion: z.string().trim().min(1).max(400).nullable(),
});
export const aiOutputSchema = z.strictObject({
  criteriaVersion: z.literal(REVIEW_FRAMEWORK_VERSION),
  criterionAssessments: z.array(criterionAssessmentSchema).length(reviewCriteria.length),
  concernLevel: z.enum(["low", "medium", "high", "unable_to_assess"]),
  concernExplanation: z.string().trim().min(1).max(1200),
  concernEvidence: evidenceSchema,
  evidenceSufficiency: z.enum(["sufficient", "insufficient"]),
  overallAssessment: z.enum(["no_material_concern_identified", "clarification_required", "significant_concerns_identified", "insufficient_information"]),
  summary: z.string().trim().min(1).max(1200),
  findings: z.array(z.strictObject({
    criterionId: criterionIdSchema,
    category: z.enum(["Çelişki", "Finansman", "Seyahat amacı", "Konaklama ve seyahat planı", "Destekleyici bilgi", "Belirsizlik"]),
    priority: z.enum(["low", "medium", "high"]),
    title: z.string().trim().min(1).max(160),
    explanation: z.string().trim().min(1).max(1000),
    evidence: evidenceSchema,
    clarificationQuestion: z.string().trim().min(1).max(400),
  })).max(12),
  consistentPoints: z.array(z.strictObject({
    explanation: z.string().trim().min(1).max(600), evidence: evidenceSchema,
  })).max(8),
  limitations: z.array(z.string().trim().min(1).max(700)).min(1).max(10),
});
export type AIOutput = z.infer<typeof aiOutputSchema>;
export type AIFinding = AIOutput["findings"][number];
export type CriterionAssessment = AIOutput["criterionAssessments"][number];
export const REQUIRED_LIMITATIONS = [
  "Projede incelenmiş, kaynaklı vize kriterleri bulunmuyor. Bu incelemeyle resmî vize uygunluğu belirlenemez; ülkeye özgü kural veya finansal eşik uygulanmadı.",
  "Tüm bilgiler başvuru sahibinin beyanıdır. Belge kutuları bilgi beyanını gösterir; belgenin mevcut olduğu, incelendiği veya doğrulandığı anlamına gelmez. Kurgusal alıntılar gerçek belge kanıtı değildir; hiçbir belge doğrulanmadı.",
  "Bu ön değerlendirme resmî vize kararı, kabul/ret tahmini veya olasılık puanı değildir. Önemli bir sorun bulunmaması vize uygunluğunu doğrulamaz.",
] as const;
export function assessmentLimitations(result: AIOutput): string[] {
  return [...new Set([...REQUIRED_LIMITATIONS, ...result.limitations])];
}
export function orderedFindings(result: AIOutput): AIFinding[] {
  const order = { high: 0, medium: 1, low: 2 };
  return [...result.findings].sort((a, b) => order[a.priority] - order[b.priority]);
}

export type AIValidationCode =
  | "schema" | "sufficiency_mismatch" | "assessment_mismatch" | "unsupported_concern"
  | "unsupported_low" | "findings_status_mismatch" | "priority_status_mismatch"
  | "prohibited_claim" | "unknown_or_inexact_evidence" | "partial_structured_evidence"
  | "demographic_only_concern" | "missing_narrative_support" | "duplicate_local_finding"
  | "contradicted_consistent_point" | "duplicate_finding"
  | "criterion_coverage" | "criterion_evidence" | "criterion_status" | "criterion_finding"
  | "unsupported_insufficiency" | "unlinked_concern" | "unsupported_positive";
type AIValidation = { success: true; result: AIOutput } | { success: false; code: AIValidationCode };
const invalidAssessment = (code: AIValidationCode): AIValidation => ({ success: false, code });

/** Diagnostics contain fixed codes only, never submitted values or model prose.
 * Structural evidence checks are a backstop, not proof of semantic correctness. */
export function inspectAIOutput(raw: unknown, input: AIRequest): AIValidation {
  const parsed = aiOutputSchema.safeParse(raw);
  if (!parsed.success) return invalidAssessment("schema");
  const result = parsed.data;
  const sources = new Map(reviewEvidenceSources(evidenceSources(input)).map((s) => [s.fieldId, s.value]));
  const local = reviewValidatedContext(input.application);
  if ((result.concernLevel === "unable_to_assess") !== (result.evidenceSufficiency === "insufficient")) return invalidAssessment("sufficiency_mismatch");
  if ((result.concernLevel === "unable_to_assess") !== (result.overallAssessment === "insufficient_information")) return invalidAssessment("assessment_mismatch");
  if (["medium", "high"].includes(result.concernLevel) && !result.findings.length && !local.findings.length) return invalidAssessment("unsupported_concern");
  // Zero local issues alone never establishes a low concern level.
  if (result.concernLevel === "low" && (local.findings.length || result.findings.length || !result.consistentPoints.length || result.overallAssessment !== "no_material_concern_identified")) return invalidAssessment("unsupported_low");
  if (result.overallAssessment === "no_material_concern_identified" && (local.findings.length || result.findings.length)) return invalidAssessment("findings_status_mismatch");
  if (result.overallAssessment === "significant_concerns_identified" && !result.findings.some((f) => f.priority === "high")) return invalidAssessment("priority_status_mismatch");
  if (result.overallAssessment === "clarification_required" && !result.findings.length && !local.findings.length) return invalidAssessment("findings_status_mismatch");
  if (result.findings.some((f) => f.priority === "high") && result.overallAssessment !== "significant_concerns_identified" && result.overallAssessment !== "insufficient_information") return invalidAssessment("priority_status_mismatch");
  // Reject obvious personal judgments/predictions without rejecting statements that eligibility cannot be established.
  const prohibited = /güvenilmez|trustworth|(?:risk\s*(?:puan|skor)|(?:kabul|ret|onay)\s*(?:olasılı|ihtimal)|approval\s*probability).{0,20}\d|(?:%\s*\d|\d\s*%).{0,40}(?:vize|onay|ret|kabul)|(?:vize|onay|ret|kabul).{0,40}(?:%\s*\d|\d\s*%)|vize(?:niz)?\s+(?:onaylanacak|reddedilecek|onaylanır|reddedilir)|belgeler(?:iniz)?\s+(?:doğrulandı|onaylandı)/iu;
  const text = [result.concernExplanation, result.summary, ...result.limitations, ...result.consistentPoints.map((p) => p.explanation), ...result.findings.flatMap((f) => [f.title, f.explanation, f.clarificationQuestion]), ...result.criterionAssessments.flatMap((c) => [c.rationale, c.clarificationQuestion ?? ""])].join("\n");
  if (prohibited.test(text)) return invalidAssessment("prohibited_claim");
  for (const item of [{ evidence: result.concernEvidence }, ...result.findings, ...result.consistentPoints, ...result.criterionAssessments]) {
    for (const evidence of item.evidence) {
      const value = sources.get(evidence.fieldId);
      if (value === undefined || !evidence.value.trim() || !value.includes(evidence.value)) return invalidAssessment("unknown_or_inexact_evidence");
      // Short quotations are allowed only from prose. Numeric, date, enum and list values must match exactly.
      if (!/^(narratives\.|notes$|profile\.(occupation|visaOrResidenceCountries|visaRefusalCountries|refusalExplanation|foreignLanguages|relativeRelationship|relativesDetails)$)/.test(evidence.fieldId) && value !== evidence.value) return invalidAssessment("partial_structured_evidence");
    }
  }
  const demographicOnly = /^profile\.(age|maritalStatus|birthCountry|hasForeignLanguages|foreignLanguages|hasAssets|assets|visitedCountryCount|travelRegions|hasRelativesAtDestination|relativeRelationship|relativesDetails)$/;
  if (result.findings.some((f) => f.evidence.every((e) => demographicOnly.test(e.fieldId)))) return invalidAssessment("demographic_only_concern");
  if (["medium", "high"].includes(result.concernLevel) && result.concernEvidence.every((e) => demographicOnly.test(e.fieldId))) return invalidAssessment("demographic_only_concern");
  // Even a positive assessment must address the narrative, not just numeric checks or demographics.
  if (result.concernLevel === "low" && !result.consistentPoints.some((p) => p.evidence.some((e) => /^narratives\.(travelPurpose|funding|accommodation)$/.test(e.fieldId)))) return invalidAssessment("missing_narrative_support");
  // Pure date/budget findings belong to the deterministic section, never a second model-generated calculation.
  const deterministicField = (id: string) => /^(departure|returnDate|budget|estimatedCost|currency)$|^stays\.\d+\.(checkIn|checkOut|type)$/.test(id);
  if (result.findings.some((f) => f.evidence.every((e) => deterministicField(e.fieldId)))) return invalidAssessment("duplicate_local_finding");
  // Prevent positive claims based solely on numeric inputs already contradicted by the rules.
  if (result.consistentPoints.some((p) =>
    (local.findings.some((f) => f.ruleId === "budget.shortfall") && p.evidence.every((e) => /^(budget|estimatedCost|currency)$/.test(e.fieldId))) ||
    (local.findings.some((f) => f.ruleId.startsWith("accommodation.")) && p.evidence.every((e) => /^(departure|returnDate)$|^stays\./.test(e.fieldId)))
  )) return invalidAssessment("contradicted_consistent_point");
  // Employment, visa flags/countries and payment categories alone cannot earn a positive assessment.
  if (result.consistentPoints.some((p) => p.evidence.every((e) => e.fieldId.startsWith("profile.") && e.fieldId !== "profile.refusalExplanation"))) return invalidAssessment("unsupported_positive");
  const signatures = new Set<string>();
  for (const f of result.findings) {
    const signature = `${f.category}:${f.title.toLocaleLowerCase("tr-TR")}`;
    if (signatures.has(signature)) return invalidAssessment("duplicate_finding");
    signatures.add(signature);
  }
  const criteria = criteriaForReview(evidenceSources(input));
  const rows = new Map(result.criterionAssessments.map((row) => [row.criterionId, row]));
  if (rows.size !== criteria.length) return invalidAssessment("criterion_coverage");
  for (const criterion of criteria) {
    const row = rows.get(criterion.id);
    if (!row) return invalidAssessment("criterion_coverage");
    const findings = result.findings.filter((f) => f.criterionId === criterion.id);
    const localFindings = criterionLocalFindings(criterion.id, local.findings);
    if (row.evidence.some((e) => !criterionAcceptsField(criterion.id, e.fieldId))) return invalidAssessment("criterion_evidence");
    if (criterion.availability === "not_provided") {
      // Optional insurance: absence is visible, but never escalates the result.
      if (row.status !== "insufficient_information" || row.evidence.length || findings.length) return invalidAssessment("criterion_status");
      continue;
    }
    if (!row.evidence.length) return invalidAssessment("criterion_evidence");
    if (criterion.availability === "not_applicable") {
      const answer = criterion.id === "refusal_explanation" ? "profile.hasVisaRefusal" : "profile.hasValidVisaOrResidence";
      if (row.status !== "not_applicable" || findings.length || !row.evidence.some((e) => e.fieldId === answer)) return invalidAssessment("criterion_status");
      continue;
    }
    if (row.status === "not_applicable") return invalidAssessment("criterion_status");
    if (criterion.essential && !row.evidence.some((e) => /^narratives\.(funding|travelPurpose|accommodation)$/.test(e.fieldId)) && !localFindings.length) return invalidAssessment("criterion_evidence");
    if (criterion.id === "travel_insurance" && !row.evidence.some((e) => e.fieldId === "narratives.insurance")) return invalidAssessment("criterion_evidence");
    if (localFindings.length && row.status !== "clarification_required") return invalidAssessment("criterion_status");
    if (row.status === "consistent" && findings.length) return invalidAssessment("criterion_status");
    if (row.status === "clarification_required" && !findings.length && !localFindings.length) return invalidAssessment("criterion_status");
    if (["clarification_required", "insufficient_information"].includes(row.status) && !row.clarificationQuestion) return invalidAssessment("criterion_status");
    if (localFindings.length && criterion.id === "budget_funding" && !["budget", "estimatedCost"].every((id) => row.evidence.some((e) => e.fieldId === id))) return invalidAssessment("criterion_evidence");
    for (const finding of findings) {
      if (finding.evidence.some((e) => !criterionAcceptsField(criterion.id, e.fieldId) || !row.evidence.some((r) => r.fieldId === e.fieldId))) return invalidAssessment("criterion_finding");
      // A category, refusal flag, sector, duration or payment method alone is not a concern.
      if (!finding.evidence.some((e) => /^narratives\.(travelPurpose|funding|accommodation|insurance|fictionalExcerpts)$|^profile\.(refusalExplanation|visaOrResidenceCountries)$/.test(e.fieldId))) return invalidAssessment("criterion_finding");
      if (criterion.id === "travel_insurance" && (!finding.evidence.some((e) => e.fieldId === "narratives.insurance") || new Set(finding.evidence.map((e) => `${e.fieldId}:${e.value}`)).size < 2)) return invalidAssessment("criterion_finding");
    }
  }
  if (result.evidenceSufficiency === "insufficient" && !criteria.some((c) => c.essential && rows.get(c.id)?.status === "insufficient_information" && rows.get(c.id)?.evidence.some((e) => e.fieldId.startsWith("narratives.")))) return invalidAssessment("unsupported_insufficiency");
  if (result.overallAssessment === "no_material_concern_identified" && (result.concernLevel !== "low" || criteria.some((c) => c.essential && rows.get(c.id)?.status !== "consistent"))) return invalidAssessment("criterion_status");
  if (["medium", "high"].includes(result.concernLevel)) {
    const linked = result.concernEvidence.some((e) => result.findings.some((f) => f.evidence.some((fEvidence) => fEvidence.fieldId === e.fieldId)) || criteria.some((c) => criterionLocalFindings(c.id, local.findings).length && criterionAcceptsField(c.id, e.fieldId)));
    if (!linked) return invalidAssessment("unlinked_concern");
  }
  return { success: true, result };
}

/** The exact provider payload. Context-only answers stay in the admin application view. */
export function reviewModelInput(input: AIRequest) {
  const fields = reviewEvidenceSources(evidenceSources(input));
  const local = reviewValidatedContext(input.application);
  return {
    criteriaVersion: REVIEW_FRAMEWORK_VERSION,
    reviewCriteria: criteriaForReview(fields).map(({ id, title, guidance, localRules, essential, availability, availableFieldIds }) =>
      ({ id, title, guidance, localRules, essential, availability, availableFieldIds })),
    fields,
    reviewedVisaCriteria: [], verifiedDocuments: [], requiredLimitations: REQUIRED_LIMITATIONS,
    computedContext: { nights: local.nights, coveredNights: local.coveredNights },
    deterministicChecks: local,
  };
}

/** Impact is derived from validated findings, never a separate model-assigned score. */
export function criterionImpact(row: CriterionAssessment, result: AIOutput, input: AIRequest): string {
  const local = criterionLocalFindings(row.criterionId, reviewValidatedContext(input.application).findings);
  const ai = orderedFindings(result).filter((f) => f.criterionId === row.criterionId);
  if (local.length || ai.length) return [...local.map((f) => `Yerel bulgu: ${f.title}`), ...ai.map((f) => `AI bulgusu: ${f.title}`)].join("; ");
  if (result.evidenceSufficiency === "insufficient" && row.status === "insufficient_information" && reviewCriteria.find((c) => c.id === row.criterionId)?.essential) return "Esas açıklama yetersizliği genel değerlendirmenin yapılamamasına katkıda bulunuyor.";
  return "Genel kaygıyı artıran bir bulgu yok; otomatik avantaj veya puan verilmez.";
}

export function validateAIOutput(raw: unknown, input: AIRequest): AIOutput | null {
  const checked = inspectAIOutput(raw, input);
  return checked.success ? checked.result : null;
}

export const aiFailureReasons = ["not_configured", "timeout", "provider_error", "invalid_response", "invalid_input", "privacy", "consent_required", "cancelled", "refused"] as const;
export type AIFailureReason = (typeof aiFailureReasons)[number];
export const aiResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("success"), result: aiOutputSchema }),
  z.strictObject({ status: z.literal("unavailable"), reason: z.enum(aiFailureReasons) }),
]);
export type AIResponse = z.infer<typeof aiResponseSchema>;
export type AIState = AIResponse | { status: "local" } | { status: "loading" };
export const aiFailureMessages: Record<AIFailureReason, string> = {
  consent_required: "Başvurunun gönderim onayı bulunamadı. AI isteği gönderilmedi; yerel rapor kullanılabilir.",
  not_configured: "AI yapılandırılmamış. Sunucuda OPENAI_API_KEY ve OPENAI_MODEL tanımlanmalı. Bilgileriniz korundu; yapılandırma sonrası yeniden deneyin.",
  timeout: "AI isteği zaman aşımına uğradı. Bilgileriniz korundu; yeniden deneyebilirsiniz. Yerel rapor kullanılabilir.",
  provider_error: "AI sağlayıcısına erişilemedi veya sağlayıcı isteği kabul etmedi. Bilgileriniz korundu; yeniden deneyebilirsiniz.",
  invalid_response: "AI yanıtının biçimi veya dayanakları doğrulanamadı. Yanıt gösterilmedi. Bilgileriniz korundu; yeniden deneyebilirsiniz.",
  invalid_input: "AI için bilgiler doğrulanamadı. Zorunlu alanları, en fazla 20 konaklama kaydını ve metin sınırlarını kontrol edin. Bilgileriniz korundu.",
  privacy: "Yanıtlarda kimlik veya iletişim bilgisi olabilecek metin bulundu. İlgisiz tanımlayıcıları kaldırıp yeniden deneyin. Bilgileriniz korundu; sağlayıcıya gönderilmedi.",
  cancelled: "AI isteği iptal edildi. Başvuru korundu; yeniden deneyebilirsiniz.",
  refused: "Sağlayıcı bu istek için değerlendirme üretmedi. Yerel rapor kullanılabilir; bilgileri gözden geçirip yeniden deneyebilirsiniz.",
};
export function aiStatusLabel(state: AIState): string {
  return state.status === "success" ? "Yerel kontroller + AI Ön Değerlendirme" : state.status === "loading" ? "Yerel rapor hazır · AI bekleniyor" : "Yalnızca yerel kontroller";
}
export function aiReportText(state: AIState, input: AIRequest): string {
  if (state.status === "local") return "AI kullanılmadı. Yalnızca yerel kontroller çalıştırıldı.";
  if (state.status === "loading") return "AI isteği sürüyor; bu kopyada AI sonucu yok.";
  if (state.status === "unavailable") return aiFailureMessages[state.reason];
  const result = state.result;
  const sources = new Map(evidenceSources(input).map((s) => [s.fieldId, s.label]));
  const evidenceText = (evidence: AIFinding["evidence"]) => evidence.map((e) => `Dayanak [${e.fieldId}] ${sources.get(e.fieldId)}: ${e.value}`);
  return [
    "AI Ön Değerlendirme — OpenAI",
    `Başvuruya ilişkin inceleme kaygısı: ${concernLabels[result.concernLevel]}`,
    result.concernExplanation, ...evidenceText(result.concernEvidence), CONCERN_NOTE,
    assessmentLabels[result.overallAssessment], result.summary,
    `Kriter bazlı inceleme · ${result.criteriaVersion}`,
    ...reviewCriteria.flatMap((criterion) => {
      const row = result.criterionAssessments.find((item) => item.criterionId === criterion.id)!;
      return [`${criterion.title} [${criterion.id}]: ${criterionStatusLabels[row.status]}`, row.rationale,
        ...(row.evidence.length ? evidenceText(row.evidence) : ["Dayanak: Bu konuda bilgi verilmedi; varsayım yapılmadı."]),
        `Genel sonuca etkisi: ${criterionImpact(row, result, input)}`,
        ...(row.clarificationQuestion ? [`Netleştirme sorusu: ${row.clarificationQuestion}`] : [])];
    }),
    "Yerel kural bulguları önceki bölümde yer alır. Aşağıdakiler AI tarafından belirlenen ek konulardır.",
    ...orderedFindings(result).flatMap((f, i) => [`AI-${i + 1} · ${priorityLabels[f.priority]} · ${f.category}: ${f.title}`, f.explanation, ...evidenceText(f.evidence), `Netleştirme sorusu: ${f.clarificationQuestion}`, ""]),
    "Tutarlı noktalar", ...result.consistentPoints.flatMap((p) => [p.explanation, ...evidenceText(p.evidence)]),
    "Değerlendirme sınırları", ...assessmentLimitations(result),
  ].join("\n");
}
