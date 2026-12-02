import { z } from "zod";
import { reviewCriteria, reviewIssues, type CriterionId } from "./review-criteria.ts";
import { reviewValidatedContext } from "./review.ts";
import type { ActiveApplication } from "./ai-contract.ts";

export const evidenceItemSchema = z.strictObject({ fieldId: z.string().min(1).max(100), value: z.string().min(1).max(1000) });
export const evidenceSchema = z.array(evidenceItemSchema).min(1).max(6);
export const criterionIdSchema = z.enum(reviewCriteria.map((c) => c.id));
export const aiFindingSchema = z.strictObject({
  issueId: z.enum(reviewIssues.map((i) => i.id)), criterionId: criterionIdSchema,
  severity: z.enum(["moderate", "major"]), kind: z.enum(["contradiction", "unclear_explanation"]),
  title: z.string().trim().min(1).max(160), explanation: z.string().trim().min(1).max(1000),
  evidence: evidenceSchema, clarificationQuestion: z.string().trim().min(1).max(400),
  conflictingEvidence: z.array(evidenceItemSchema).length(2).nullable(),
  materialImpact: z.strictObject({ fieldId: z.string().min(1).max(100), explanation: z.string().trim().min(1).max(600) }).nullable(),
});
export type AIFinding = z.infer<typeof aiFindingSchema>;
export const rubricFindingSchema = aiFindingSchema.omit({ issueId: true, evidence: true, explanation: true }).extend({
  issueId: z.string(), explanation: z.string().min(1), source: z.enum(["local", "ai"]),
  // A deterministic accommodation finding can reference all 20 submitted stays.
  evidence: z.array(evidenceItemSchema).min(1).max(128),
  criterionIds: z.array(criterionIdSchema).min(1).max(6),
});
export type RubricFinding = z.infer<typeof rubricFindingSchema>;
export const rubricAssessmentSchema = z.strictObject({
  level: z.enum(["low", "medium", "high", "unable_to_assess"]),
  reasons: z.array(z.string()).min(1), findings: z.array(rubricFindingSchema),
  insufficientCriteria: z.array(criterionIdSchema),
});
export type RubricAssessment = z.infer<typeof rubricAssessmentSchema>;
export const severityLabels = { moderate: "Orta önem", major: "Önemli sorun" } as const;

function uniqueEvidence(items: RubricFinding["evidence"]): RubricFinding["evidence"] {
  return [...new Map(items.map((e) => [`${e.fieldId}:${e.value}`, e])).values()];
}

/** Same canonical issue, or the same submitted field set, is counted only once.
 * This deliberately groups conservatively; counts never escalate severity. */
export function groupAIFindings(findings: AIFinding[]): RubricFinding[] {
  const groups: RubricFinding[] = [];
  for (const finding of findings) {
    const fields = [...new Set(finding.evidence.map((e) => e.fieldId))].sort().join("|");
    const existing = groups.find((g) => g.issueId === finding.issueId || [...new Set(g.evidence.map((e) => e.fieldId))].sort().join("|") === fields);
    if (!existing) {
      groups.push({ ...finding, source: "ai", criterionIds: [finding.criterionId] });
      continue;
    }
    const evidence = uniqueEvidence([...existing.evidence, ...finding.evidence]);
    const criterionIds = [...new Set([...existing.criterionIds, finding.criterionId])];
    if (finding.severity === "major" && existing.severity !== "major") Object.assign(existing, finding);
    existing.evidence = evidence;
    existing.criterionIds = criterionIds;
  }
  return groups;
}

export function deterministicRubricFindings(application: ActiveApplication): RubricFinding[] {
  const local = reviewValidatedContext(application);
  const findings: RubricFinding[] = [];
  const budget = local.findings.find((f) => f.ruleId === "budget.shortfall");
  if (budget) findings.push({
    issueId: "budget.shortfall", criterionId: "budget_funding", criterionIds: ["budget_funding"],
    source: "local", severity: "moderate", kind: "contradiction", title: budget.title,
    explanation: budget.evidence, clarificationQuestion: budget.question,
    evidence: ["budget", "estimatedCost", "currency"].map((fieldId) => ({ fieldId, value: application[fieldId as "budget" | "estimatedCost" | "currency"] })),
    conflictingEvidence: null, materialImpact: null,
  });
  const accommodation = local.findings.filter((f) => f.ruleId.startsWith("accommodation."));
  if (accommodation.length) findings.push({
    issueId: "accommodation.dates", criterionId: "travel_accommodation", criterionIds: ["travel_accommodation"],
    source: "local", severity: "moderate", kind: "unclear_explanation", title: "Konaklama tarihleri ve kapsamı açıklanmalı",
    explanation: accommodation.map((f) => f.evidence).join(" "),
    clarificationQuestion: "Seyahat tarihleriyle uyumlu, eksik ve örtüşen geceleri açıklayan konaklama planınız nedir?",
    evidence: [{ fieldId: "departure", value: application.departure }, { fieldId: "returnDate", value: application.returnDate },
      ...application.stays.flatMap((stay, i) => ["checkIn", "checkOut"].map((key) => ({ fieldId: `stays.${i}.${key}`, value: stay[key as "checkIn" | "checkOut"] })))],
    conflictingEvidence: null, materialImpact: null,
  });
  return findings;
}

/** Invoked only after evidence/criterion validation. Neither counts nor profile
 * categories can change severity. Missing optional insurance is not essential. */
export function aggregateReview(application: ActiveApplication, findings: AIFinding[], rows: {
  criterionId: CriterionId; status: string; rationale: string;
}[]): RubricAssessment {
  const local = deterministicRubricFindings(application);
  const additional = groupAIFindings(findings).filter((finding) => {
    // Conservatively fold moderate restatements into an existing numerical issue.
    // A separate material contradiction must pass the stronger major validator.
    const duplicate = finding.severity === "moderate" && local.find((f) =>
      (f.issueId === "accommodation.dates" && finding.issueId === "accommodation.explanation") ||
      (f.issueId === "budget.shortfall" && finding.issueId === "funding.explanation" && finding.evidence.some((e) => ["budget", "estimatedCost"].includes(e.fieldId))));
    if (!duplicate) return true;
    duplicate.evidence = uniqueEvidence([...duplicate.evidence, ...finding.evidence]);
    duplicate.criterionIds = [...new Set([...duplicate.criterionIds, ...finding.criterionIds])];
    return false;
  });
  const combined = [...local, ...additional]
    .sort((a, b) => Number(b.severity === "major") - Number(a.severity === "major") || a.issueId.localeCompare(b.issueId));
  const insufficient = rows.filter((r) => r.status === "insufficient_information" && reviewCriteria.find((c) => c.id === r.criterionId)?.essential);
  const level = combined.some((f) => f.severity === "major") ? "high" : combined.length ? "medium" : insufficient.length ? "unable_to_assess" : "low";
  return {
    level, findings: combined, insufficientCriteria: insufficient.map((r) => r.criterionId),
    reasons: combined.length ? combined.map((f) => `${f.title}: ${f.explanation}`)
      : insufficient.length ? insufficient.map((r) => `${reviewCriteria.find((c) => c.id === r.criterionId)!.title}: ${r.rationale}`)
      : ["Yerel kontrollerde veya açıklamaların incelemesinde dayanaklı bir sorun belirlenmedi; esas kriterler tutarlı."],
  };
}
