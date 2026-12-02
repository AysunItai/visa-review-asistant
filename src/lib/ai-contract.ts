import { z } from "zod";
import { applicationSchema, declarations, type Application } from "./validation.ts";
import { profileLabels, type ApplicantProfile } from "./applicant-profile.ts";
import { narrativeFields, hasIdentifierLikeText } from "./narratives.ts";
import { reviewValidatedContext } from "./review.ts";
import { reviewCriteria, reviewEvidenceSources, criteriaForReview, criterionAcceptsField, criterionLocalFindings, criterionStatusLabels, REVIEW_FRAMEWORK_VERSION, reviewIssues } from "./review-criteria.ts";

import { aiFindingSchema, evidenceItemSchema, evidenceSchema, criterionIdSchema, rubricAssessmentSchema, aggregateReview, severityLabels, type AIFinding } from "./review-rubric.ts";
export type { AIFinding } from "./review-rubric.ts";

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

export const concernLabels = { low: "Düşük", medium: "Orta", high: "Yüksek", unable_to_assess: "Değerlendirilemiyor" } as const;
export const CONCERN_NOTE = "Bu deneysel inceleme rubriği, doğrulanmış bir vize ret olasılığı veya resmî uygunluk kararı değildir. Nihai karar yöneticiye aittir.";
const criterionAssessmentSchema = z.strictObject({
  criterionId: criterionIdSchema,
  status: z.enum(["consistent", "clarification_required", "insufficient_information", "not_applicable"]),
  evidence: z.array(evidenceItemSchema).max(6),
  rationale: z.string().trim().min(1).max(800),
  clarificationQuestion: z.string().trim().min(1).max(400).nullable(),
});
/** Provider-only contract: no overall label, summary, score or probability. */
export const aiOutputSchema = z.strictObject({
  criteriaVersion: z.literal(REVIEW_FRAMEWORK_VERSION),
  criterionAssessments: z.array(criterionAssessmentSchema).length(reviewCriteria.length),
  findings: z.array(aiFindingSchema).max(12),
  consistentPoints: z.array(z.strictObject({ explanation: z.string().trim().min(1).max(600), evidence: evidenceSchema })).max(8),
  limitations: z.array(z.string().trim().min(1).max(700)).min(1).max(10),
});
export type AIObservations = z.infer<typeof aiOutputSchema>;
export const aiResultSchema = aiOutputSchema.extend({ assessment: rubricAssessmentSchema });
export type AIOutput = z.infer<typeof aiResultSchema>;
export type CriterionAssessment = AIOutput["criterionAssessments"][number];
export const REQUIRED_LIMITATIONS = [
  "Kaynaklı ülke kriteri sağlanmadı; ülkeye özgü şart veya finansal eşik uygulanmadı.",
  "Bilgiler başvuru sahibinin beyanıdır. Belgeler yüklenmedi veya doğrulanmadı; kurgusal alıntılar belge kanıtı değildir.",
] as const;
export function assessmentLimitations(result: AIOutput): string[] {
  return [...new Set([...REQUIRED_LIMITATIONS, ...result.limitations])];
}
export function orderedFindings(result: AIOutput): AIFinding[] {
  return [...result.findings].sort((a, b) => Number(b.severity === "major") - Number(a.severity === "major"));
}
export type AIValidationCode = "schema" | "prohibited_claim" | "unknown_or_inexact_evidence" | "partial_structured_evidence"
  | "duplicate_local_finding" | "contradicted_consistent_point" | "unsupported_positive"
  | "criterion_coverage" | "criterion_evidence" | "criterion_status" | "criterion_finding"
  | "unsupported_major" | "issue_scope";
type AIValidation = { success: true; result: AIOutput } | { success: false; code: AIValidationCode };
const invalidAssessment = (code: AIValidationCode): AIValidation => ({ success: false, code });

/** Validates observations only. The application always derives the overall label.
 * Matching evidence and materiality checks constrain, but cannot prove, semantic reasoning. */
export function inspectAIOutput(raw: unknown, input: AIRequest): AIValidation {
  const parsed = aiOutputSchema.safeParse(raw);
  if (!parsed.success) return invalidAssessment("schema");
  const result = parsed.data;
  const sources = new Map(reviewEvidenceSources(evidenceSources(input)).map((s) => [s.fieldId, s.value]));
  const local = reviewValidatedContext(input.application);
  const prohibited = /güvenilmez|trustworth|(?:risk\s*(?:puan|skor)|(?:kabul|ret|onay)\s*(?:olasılı|ihtimal)|approval\s*probability).{0,20}\d|(?:%\s*\d|\d\s*%).{0,40}(?:vize|onay|ret|kabul)|(?:vize|onay|ret|kabul).{0,40}(?:%\s*\d|\d\s*%)|vize(?:niz)?\s+(?:onaylanacak|reddedilecek|onaylanır|reddedilir)|belgeler(?:iniz)?\s+(?:doğrulandı|onaylandı)/iu;
  const text = [...result.limitations, ...result.consistentPoints.map((p) => p.explanation),
    ...result.findings.flatMap((f) => [f.title, f.explanation, f.clarificationQuestion, f.materialImpact?.explanation ?? ""]),
    ...result.criterionAssessments.flatMap((c) => [c.rationale, c.clarificationQuestion ?? ""])].join("\n");
  if (prohibited.test(text)) return invalidAssessment("prohibited_claim");
  for (const item of [...result.findings, ...result.consistentPoints, ...result.criterionAssessments]) {
    for (const evidence of item.evidence) {
      const value = sources.get(evidence.fieldId);
      if (value === undefined || !evidence.value.trim() || !value.includes(evidence.value)) return invalidAssessment("unknown_or_inexact_evidence");
      if (!/^(narratives\.|profile\.(occupation|visaOrResidenceCountries|visaRefusalCountries|refusalExplanation)$)/.test(evidence.fieldId) && value !== evidence.value) return invalidAssessment("partial_structured_evidence");
    }
  }
  const deterministicField = (id: string) => /^(departure|returnDate|budget|estimatedCost|currency)$|^stays\.\d+\.(checkIn|checkOut|type)$/.test(id);
  if (result.findings.some((f) => f.evidence.every((e) => deterministicField(e.fieldId)))) return invalidAssessment("duplicate_local_finding");
  if (result.consistentPoints.some((p) =>
    (local.findings.some((f) => f.ruleId === "budget.shortfall") && p.evidence.every((e) => /^(budget|estimatedCost|currency)$/.test(e.fieldId))) ||
    (local.findings.some((f) => f.ruleId.startsWith("accommodation.")) && p.evidence.every((e) => /^(departure|returnDate)$|^stays\./.test(e.fieldId)))
  )) return invalidAssessment("contradicted_consistent_point");
  if (result.consistentPoints.some((p) => p.evidence.every((e) => e.fieldId.startsWith("profile.") && e.fieldId !== "profile.refusalExplanation"))) return invalidAssessment("unsupported_positive");
  for (const f of result.findings) {
    const issue = reviewIssues.find((i) => i.id === f.issueId)!;
    if (!(issue.criteria as readonly string[]).includes(f.criterionId)) return invalidAssessment("issue_scope");
    if (f.conflictingEvidence) {
      if (f.kind !== "contradiction" || f.conflictingEvidence.some((e) => !f.evidence.some((s) => s.fieldId === e.fieldId && s.value === e.value))) return invalidAssessment("unsupported_major");
      const [a, b] = f.conflictingEvidence;
      // One claim repeated or nested in itself cannot establish a contradiction.
      if (a.value === b.value || (a.fieldId === b.fieldId && (a.value.includes(b.value) || b.value.includes(a.value)))) return invalidAssessment("unsupported_major");
    }
    if (f.severity === "major") {
      if (f.kind !== "contradiction" || !f.conflictingEvidence || !f.materialImpact) return invalidAssessment("unsupported_major");
      if (!(issue.impactFields as readonly string[]).includes(f.materialImpact.fieldId) || !f.evidence.some((e) => e.fieldId === f.materialImpact!.fieldId)) return invalidAssessment("unsupported_major");
      // A vague severity adjective is insufficient: the explanation must name both
      // exact conflicting claims, and the material impact must anchor an affected answer.
      if (!f.conflictingEvidence.every((e) => f.explanation.includes(e.value)) ||
          !f.evidence.some((e) => e.fieldId === f.materialImpact!.fieldId && f.materialImpact!.explanation.includes(e.value)) ||
          f.materialImpact.explanation.trim() === sources.get(f.materialImpact.fieldId)?.trim()) return invalidAssessment("unsupported_major");
    } else if (f.materialImpact !== null) return invalidAssessment("unsupported_major");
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
      if (!finding.evidence.some((e) => /^narratives\.(travelPurpose|funding|accommodation|insurance|fictionalExcerpts)$|^profile\.(refusalExplanation|visaOrResidenceCountries)$/.test(e.fieldId))) return invalidAssessment("criterion_finding");
      if (criterion.id === "travel_insurance" && (!finding.evidence.some((e) => e.fieldId === "narratives.insurance") || new Set(finding.evidence.map((e) => `${e.fieldId}:${e.value}`)).size < 2)) return invalidAssessment("criterion_finding");
    }
  }
  return { success: true, result: { ...result, assessment: aggregateReview(input.application, result.findings, result.criterionAssessments) } };
}

/** Provider data is validated and derived fields are independently recomputed on
 * server, client and case boundaries. A forged/stale aggregate is rejected. */
export function validateAIOutput(raw: unknown, input: AIRequest): AIOutput | null {
  if (raw && typeof raw === "object" && "assessment" in raw) {
    const parsed = aiResultSchema.safeParse(raw);
    if (!parsed.success) return null;
    const { assessment, ...observations } = parsed.data;
    const checked = inspectAIOutput(observations, input);
    return checked.success && JSON.stringify(assessment) === JSON.stringify(rubricAssessmentSchema.parse(checked.result.assessment)) ? checked.result : null;
  }
  const checked = inspectAIOutput(raw, input);
  return checked.success ? checked.result : null;
}

export function reviewModelInput(input: AIRequest) {
  const fields = reviewEvidenceSources(evidenceSources(input));
  const local = reviewValidatedContext(input.application);
  return {
    criteriaVersion: REVIEW_FRAMEWORK_VERSION,
    reviewCriteria: criteriaForReview(fields).map(({ id, title, guidance, localRules, essential, availability, availableFieldIds }) =>
      ({ id, title, guidance, localRules, essential, availability, availableFieldIds })),
    reviewIssues, fields,
    reviewedVisaCriteria: [], verifiedDocuments: [], requiredLimitations: REQUIRED_LIMITATIONS,
    computedContext: { nights: local.nights, coveredNights: local.coveredNights }, deterministicChecks: local,
  };
}
export function criterionImpact(row: CriterionAssessment, result: AIOutput): string {
  const findings = result.assessment.findings.filter((f) => f.criterionIds.includes(row.criterionId));
  if (findings.length) return findings.map((f) => `${severityLabels[f.severity]} · ${f.source === "local" ? "Yerel bulgu" : "AI bulgusu"}: ${f.title}`).join("; ");
  if (result.assessment.insufficientCriteria.includes(row.criterionId)) return result.assessment.level === "unable_to_assess"
    ? "Esas açıklama yetersizliği nedeniyle genel değerlendirme yapılamıyor."
    : "Esas açıklama yetersiz; bilinen bulguların belirlediği düzey korunur.";
  return "Genel kaygıyı artıran bir bulgu yok; otomatik avantaj veya puan verilmez.";
}

export const aiFailureReasons = ["not_configured", "timeout", "provider_error", "invalid_response", "invalid_input", "privacy", "consent_required", "cancelled", "refused"] as const;
export type AIFailureReason = (typeof aiFailureReasons)[number];
export const aiResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("success"), result: aiResultSchema }),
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
    "Yerel kontroller + AI açıklama incelemesi",
    `Başvuru inceleme riski: ${concernLabels[result.assessment.level]}`,
    ...result.assessment.reasons, CONCERN_NOTE,
    "BİRLEŞTİRİLMİŞ BULGULAR",
    ...result.assessment.findings.flatMap((f) => [`[${f.issueId}] ${f.criterionId} · ${f.severity} · ${f.source === "local" ? "Yerel" : "AI"}: ${f.title}`,
      f.explanation, ...evidenceText(f.evidence), ...(f.materialImpact ? [`Esaslı etki: ${f.materialImpact.explanation}`] : []), `Netleştirme sorusu: ${f.clarificationQuestion}`]),
    `Kriter bazlı inceleme · ${result.criteriaVersion}`,
    ...reviewCriteria.flatMap((criterion) => {
      const row = result.criterionAssessments.find((item) => item.criterionId === criterion.id)!;
      return [`${criterion.title} [${criterion.id}]: ${criterionStatusLabels[row.status]}`, row.rationale,
        ...(row.evidence.length ? evidenceText(row.evidence) : ["Dayanak: Bu konuda bilgi verilmedi; varsayım yapılmadı."]),
        `Genel sonuca etkisi: ${criterionImpact(row, result)}`,
        ...(row.clarificationQuestion ? [`Netleştirme sorusu: ${row.clarificationQuestion}`] : [])];
    }),
    "Tutarlı noktalar", ...result.consistentPoints.flatMap((p) => [p.explanation, ...evidenceText(p.evidence)]),
    "Değerlendirme sınırları", ...assessmentLimitations(result),
  ].join("\n");
}
