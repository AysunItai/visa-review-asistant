import type { AIOutput } from "./ai-contract.ts";
import type { CriterionId } from "./review-criteria.ts";

/** Five display groups over the existing validated contract. This module never
 * changes criteria, findings, severity or the computed assessment. */
export const assessmentGroups: readonly {
  id: string; title: string; criteria: readonly CriterionId[]; issues: readonly string[];
  fields?: readonly string[];
}[] = [
  { id: "funding", title: "Finansman", criteria: ["employment_funding", "budget_funding"], issues: ["funding.explanation", "budget.shortfall"] },
  { id: "travel_purpose", title: "Seyahat amacı", criteria: ["travel_accommodation"], issues: ["travel.purpose"], fields: ["destination", "purpose", "narratives.travelPurpose"] },
  { id: "accommodation", title: "Konaklama", criteria: ["travel_accommodation"], issues: ["accommodation.dates", "accommodation.explanation"], fields: ["departure", "returnDate", "stays.", "narratives.accommodation", "narratives.fictionalExcerpts"] },
  { id: "information_consistency", title: "Bilgi tutarlılığı", criteria: ["refusal_explanation", "visa_history"], issues: ["visa.refusal", "visa.history"] },
  { id: "supporting_evidence", title: "Destekleyici kanıtlar", criteria: ["travel_insurance"], issues: ["insurance.explanation"] },
];

export function assessmentSummary(result: AIOutput): string {
  const findings = result.assessment.findings;
  if (findings.length) return `${findings.map((f) => f.title).join("; ")}.${result.assessment.insufficientCriteria.length ? " Bazı esas açıklamalar ayrıca yetersiz." : ""}`;
  return result.assessment.level === "unable_to_assess"
    ? "Esas açıklamalar anlamlı bir inceleme için yetersiz."
    : "İncelenen bilgilerde dayanaklı bir sorun saptanmadı.";
}

export function assessmentDetails(result: AIOutput) {
  return assessmentGroups.map((group) => {
    const rows = result.criterionAssessments.filter((r) => group.criteria.includes(r.criterionId));
    const findings = result.assessment.findings.filter((f) => group.issues.includes(f.issueId));
    const evidence = [...new Map([...rows.flatMap((r) => r.evidence), ...findings.flatMap((f) => f.evidence)]
      .filter((e) => !group.fields || group.fields.some((field) => field.endsWith(".") ? e.fieldId.startsWith(field) : e.fieldId === field))
      .map((e) => [`${e.fieldId}:${e.value}`, e])).values()];
    const insufficient = rows.filter((r) => r.status === "insufficient_information");
    const status = findings.length ? "Açıklama gerekli" : insufficient.length ? "Bilgi yetersiz"
      : rows.every((r) => r.status === "not_applicable") ? "Uygulanamaz"
      : rows.some((r) => r.status === "clarification_required") ? "Ek bulgu yok" : "Tutarlı";
    return {
      id: group.id, title: group.title, status, evidence,
      explanation: findings.length ? findings.map((f) => f.title).join("; ")
        : insufficient.length ? [...new Set(insufficient.map((r) => r.rationale))].join(" ")
        : status === "Uygulanamaz" ? "Gönderilen cevaplara göre bu başlık uygulanmıyor."
        : "Bu başlıkta ek bir bulgu saptanmadı.",
      questions: [...new Set([...findings.map((f) => f.clarificationQuestion), ...insufficient.flatMap((r) => r.clarificationQuestion ? [r.clarificationQuestion] : [])])],
    };
  });
}
