import { evidenceSources, toAIRequest, type AIOutput, type AIRequest } from "../../src/lib/ai-contract.ts";
import { getSample } from "../../src/lib/samples.ts";
import { criteriaForReview, criterionLocalFindings, REVIEW_FRAMEWORK_VERSION } from "../../src/lib/review-criteria.ts";
import { reviewValidatedContext } from "../../src/lib/review.ts";

/** Offline response builder; never imported by production. */
export function criterionFixture(input: AIRequest, result: Partial<AIOutput> = {}): AIOutput["criterionAssessments"] {
  const sources = evidenceSources(input);
  const local = reviewValidatedContext(input.application);
  const preferred = {
    employment_funding: ["profile.occupation", "profile.employmentStartYear", "narratives.funding"],
    refusal_explanation: ["profile.hasVisaRefusal", "profile.refusalExplanation"],
    visa_history: ["profile.hasValidVisaOrResidence", "profile.visaOrResidenceCountries", "profile.refusalExplanation"],
    budget_funding: ["budget", "estimatedCost", "narratives.funding"],
    travel_accommodation: ["purpose", "narratives.travelPurpose", "narratives.accommodation"],
    travel_insurance: ["narratives.insurance"],
  };
  return criteriaForReview(sources).map((c) => {
    const findings = result.findings?.filter((f) => f.criterionId === c.id) ?? [];
    const ids = new Set([...preferred[c.id], ...findings.flatMap((f) => f.evidence.map((e) => e.fieldId))]);
    const evidence = sources.filter((s) => s.value && ids.has(s.fieldId)).map((s) => ({ fieldId: s.fieldId, value: s.value.slice(0, 1000) }));
    const status = c.availability === "not_provided" ? "insufficient_information" : c.availability === "not_applicable" ? "not_applicable"
      : criterionLocalFindings(c.id, local.findings).length || findings.length ? "clarification_required"
      : result.evidenceSufficiency === "insufficient" && c.id === "employment_funding" ? "insufficient_information" : "consistent";
    return { criterionId: c.id, status, evidence: c.availability === "not_provided" ? [] : evidence,
      rationale: c.availability === "not_provided" ? "İsteğe bağlı sigorta açıklaması verilmedi; bu durum kaygı yaratmaz." : "Gönderilen cevaplar ve yerel bulgular birlikte incelendi.",
      clarificationQuestion: ["clarification_required", "insufficient_information"].includes(status) ? "Bu açıklamayı ayrıntılandırabilir misiniz?" : null };
  });
}

// Synthetic results for automated tests only; never used by application code.
export function assessmentFixture(overrides: Partial<AIOutput> = {}): AIOutput {
  const status = overrides.overallAssessment ?? "no_material_concern_identified";
  const summaries = {
    no_material_concern_identified: "Girilen bilgilerde bu sınırlı inceleme kapsamında önemli bir sorun tespit edilmedi.",
    clarification_required: "Bazı açıklamaların ayrıntılandırılması gerekiyor.",
    significant_concerns_identified: "Öncelikle açıklanması gereken önemli konular belirlendi.",
    insufficient_information: "Mevcut açıklamalar anlamlı bir değerlendirme için yetersiz.",
  };
  return {
    criteriaVersion: REVIEW_FRAMEWORK_VERSION,
    criterionAssessments: criterionFixture(toAIRequest(getSample("consistent")), {
      ...overrides, evidenceSufficiency: status === "insufficient_information" ? "insufficient" : "sufficient",
    }),
    concernLevel: status === "insufficient_information" ? "unable_to_assess" : status === "no_material_concern_identified" ? "low" : "medium",
    evidenceSufficiency: status === "insufficient_information" ? "insufficient" : "sufficient",
    concernExplanation: "Gönderilen seyahat açıklaması üzerinden sınırlı ön inceleme yapıldı.",
    concernEvidence: [{ fieldId: "narratives.travelPurpose", value: "Müzeleri" }],
    overallAssessment: "no_material_concern_identified",
    summary: summaries[status],
    findings: [], consistentPoints: [{ explanation: "Seyahat açıklaması turistik gezi planını belirtiyor.", evidence: [{ fieldId: "narratives.travelPurpose", value: "Müzeleri" }] }],
    limitations: ["Belgeler doğrulanmadı. Resmî vize uygunluğu belirlenemez."],
    ...overrides,
  };
}
