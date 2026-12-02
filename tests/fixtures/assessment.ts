import { evidenceSources, toAIRequest, type AIOutput, type AIRequest, type AIObservations } from "../../src/lib/ai-contract.ts";
import { getSample } from "../../src/lib/samples.ts";
import { criteriaForReview, criterionLocalFindings, REVIEW_FRAMEWORK_VERSION } from "../../src/lib/review-criteria.ts";
import { aggregateReview, type AIFinding } from "../../src/lib/review-rubric.ts";
import type { Application } from "../../src/lib/validation.ts";
import type { CriterionId } from "../../src/lib/review-criteria.ts";
import { reviewValidatedContext } from "../../src/lib/review.ts";

/** Offline response builder; never imported by production. */
export function criterionFixture(input: AIRequest, result: Partial<AIObservations> & { insufficientCriteria?: CriterionId[] } = {}): AIOutput["criterionAssessments"] {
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
      : result.insufficientCriteria?.includes(c.id) ? "insufficient_information" : "consistent";
    return { criterionId: c.id, status, evidence: c.availability === "not_provided" ? [] : evidence,
      rationale: c.availability === "not_provided" ? "İsteğe bağlı sigorta açıklaması verilmedi; bu durum kaygı yaratmaz." : "Gönderilen cevaplar ve yerel bulgular birlikte incelendi.",
      clarificationQuestion: ["clarification_required", "insufficient_information"].includes(status) ? "Bu açıklamayı ayrıntılandırabilir misiniz?" : null };
  });
}

// Synthetic results for automated tests only; never used by application code.
export function observationFixture(overrides: Partial<AIObservations> = {}, input = toAIRequest(getSample("consistent"))): AIObservations {
  return {
    criteriaVersion: REVIEW_FRAMEWORK_VERSION,
    criterionAssessments: criterionFixture(input, overrides),
    findings: [], consistentPoints: [{ explanation: "Seyahat açıklaması turistik gezi planını belirtiyor.", evidence: [{ fieldId: "narratives.travelPurpose", value: input.application.narratives.travelPurpose.slice(0, 200) }] }],
    limitations: ["Belgeler doğrulanmadı. Kaynaklı ülke kriteri sağlanmadı."],
    ...overrides,
  };
}
export function assessmentFixture(overrides: Partial<AIObservations> = {}, input = toAIRequest(getSample("consistent"))): AIOutput {
  const observations = observationFixture(overrides, input);
  return { ...observations, assessment: aggregateReview(input.application, observations.findings, observations.criterionAssessments) };
}
export function majorPurposeFinding(application: Application): AIFinding {
  const evidence = [{ fieldId: "purpose", value: application.purpose }, { fieldId: "narratives.travelPurpose", value: application.narratives.travelPurpose }];
  return {
    issueId: "travel.purpose", criterionId: "travel_accommodation", severity: "major", kind: "contradiction",
    title: "Seyahat amacı beyanları birbiriyle çelişiyor",
    explanation: `“${evidence[0].value}” seçimi ile “${evidence[1].value}” açıklaması uyuşmuyor.`,
    evidence, conflictingEvidence: evidence,
    materialImpact: { fieldId: "purpose", explanation: `“${application.purpose}” seçilmişken yalnızca iş toplantısı belirtilmesi, planın turistik mi iş amaçlı mı olduğunu belirlemeyi engelliyor.` },
    clarificationQuestion: "Seyahatinizin gerçek planını ve seçtiğiniz amacı netleştirebilir misiniz?",
  };
}
export function moderateFundingFinding(application: Application): AIFinding {
  return {
    issueId: "funding.explanation", criterionId: "budget_funding", severity: "moderate", kind: "unclear_explanation",
    title: "Finansman açıklaması netleştirilmeli", explanation: "Birikimin seyahat için ayrılan kısmı açıklanmıyor.",
    evidence: [{ fieldId: "narratives.funding", value: application.narratives.funding }],
    clarificationQuestion: "Beyan edilen bütçe için ayrılmış birikiminizi açıklayabilir misiniz?",
    conflictingEvidence: null, materialImpact: null,
  };
}
