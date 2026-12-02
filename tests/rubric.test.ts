import { test } from "node:test";
import assert from "node:assert/strict";
import { zodTextFormat } from "openai/helpers/zod";
import { aiOutputSchema, inspectAIOutput, validateAIOutput, toAIRequest, reviewModelInput, aiReportText, type AIObservations, type AIRequest } from "../src/lib/ai-contract.ts";
import { deterministicRubricFindings, type AIFinding } from "../src/lib/review-rubric.ts";
import { reviewCriteria, contextOnlyCriteria } from "../src/lib/review-criteria.ts";
import { getSample } from "../src/lib/samples.ts";
import { applicationSchema, type Application } from "../src/lib/validation.ts";
import { analyzeRequest } from "../src/server/analyze.ts";
import { observationFixture, criterionFixture, majorPurposeFinding, moderateFundingFinding } from "./fixtures/assessment.ts";

function reviewed(application: Application, findings: AIFinding[] = [], overrides: Partial<AIObservations> = {}) {
  const input = toAIRequest(application);
  const raw = observationFixture({ findings, ...overrides }, input);
  const checked = inspectAIOutput(raw, input);
  assert.ok(checked.success, JSON.stringify(checked));
  return { input, raw, result: checked.result };
}
function response(data: unknown) {
  return Response.json({ id: "resp_test", object: "response", created_at: 1, status: "completed",
    output: [{ id: "msg_test", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(data), annotations: [] }] }] });
}
async function server(input: AIRequest, raw: unknown, onBody?: (body: unknown) => void) {
  return analyzeRequest(new Request("http://localhost/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), {
    apiKey: "synthetic-key", model: "synthetic-model", fetch: async (_url, init) => { onBody?.(JSON.parse(String(init?.body))); return response(raw); },
  });
}

test("provider schema excludes overall decisions and the server returns only code-derived levels", async () => {
  const { input, raw, result } = reviewed(getSample("consistent"));
  const format = zodTextFormat(aiOutputSchema, "application_assessment");
  assert.equal(format.strict, true);
  for (const extra of [{ concernLevel: "high" }, { overallAssessment: "approved" }, { assessment: result.assessment }, { riskScore: 85 }]) {
    assert.equal(inspectAIOutput({ ...raw, ...extra }, input).success, false);
    assert.equal((await server(input, { ...raw, ...extra })).status, 502);
  }
  const res = await server(input, raw, (body) => {
    const payload = body as { text: { format: { schema: { properties: Record<string, unknown> } } } };
    assert.ok(!("assessment" in payload.text.format.schema.properties));
    assert.ok(!("concernLevel" in payload.text.format.schema.properties));
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "success", result });
});

test("all four assessment levels and their precedence follow the explicit prototype rubric", () => {
  const consistent = getSample("consistent");
  assert.equal(reviewed(consistent).result.assessment.level, "low");
  const moderate = reviewed(consistent, [moderateFundingFinding(consistent)]);
  assert.equal(moderate.result.assessment.level, "medium");
  const conflict = getSample("purposeConflict");
  assert.equal(reviewed(conflict, [majorPurposeFinding(conflict)]).result.assessment.level, "high");
  const unclear = getSample("consistent"); unclear.narratives.funding = "Henüz nasıl karşılayacağımı açıklayamıyorum.";
  const input = toAIRequest(unclear);
  const criterionAssessments = criterionFixture(input, { insufficientCriteria: ["employment_funding", "budget_funding"] });
  const insufficient = reviewed(unclear, [], { criterionAssessments });
  assert.equal(insufficient.result.assessment.level, "unable_to_assess");
  assert.deepEqual(insufficient.result.assessment.insufficientCriteria, ["employment_funding", "budget_funding"]);
  // Uncertainty must not hide an already grounded concern.
  unclear.budget = "1800";
  const mixedInput = toAIRequest(unclear);
  const mixed = reviewed(unclear, [], { criterionAssessments: criterionFixture(mixedInput, { insufficientCriteria: ["employment_funding"] }) });
  assert.equal(mixed.result.assessment.level, "medium");
  assert.deepEqual(mixed.result.assessment.insufficientCriteria, ["employment_funding"]);
});

test("funding shortfall and accommodation coverage are calculated, evidence-linked and moderate without invented thresholds", () => {
  const application = getSample("clarification", "2026-01-01");
  const { result } = reviewed(application);
  assert.equal(result.assessment.level, "medium");
  const budget = result.assessment.findings.find((f) => f.issueId === "budget.shortfall")!;
  assert.equal(budget.criterionId, "budget_funding"); assert.equal(budget.severity, "moderate");
  assert.deepEqual(budget.evidence, [{ fieldId: "budget", value: "1800" }, { fieldId: "estimatedCost", value: "2400" }, { fieldId: "currency", value: "EUR" }]);
  assert.match(budget.explanation, /600/);
  const stays = result.assessment.findings.find((f) => f.issueId === "accommodation.dates")!;
  assert.match(stays.explanation, /10.*6/);
  assert.ok(stays.evidence.some((e) => e.fieldId === "stays.0.checkOut" && e.value === application.stays[0].checkOut));
  assert.ok(stays.clarificationQuestion);
  application.budget = "0";
  assert.equal(reviewed(application).result.assessment.level, "medium", "A large shortfall is not automatically major");
  application.budget = "2399,99";
  assert.match(reviewed(application).result.assessment.findings.find((f) => f.issueId === "budget.shortfall")!.explanation, /0,01/);
});

test("resolving numerical concerns updates Orta to Düşük without mutating the original submission", () => {
  const original = getSample("clarification");
  const old = reviewed(original);
  const corrected = structuredClone(original);
  corrected.budget = corrected.estimatedCost;
  assert.equal(reviewed(corrected).result.assessment.level, "medium");
  corrected.stays[0].checkOut = corrected.returnDate;
  const resolved = reviewed(corrected);
  assert.equal(resolved.result.assessment.level, "low");
  assert.deepEqual(resolved.result.assessment.findings, []);
  assert.equal(old.result.assessment.level, "medium");
  assert.equal(validateAIOutput(old.result, toAIRequest(corrected)), null, "Old evidence/aggregates cannot be reused for corrected input");
});

test("resolving a major contradiction and supplying essential explanations updates their results", () => {
  const original = getSample("purposeConflict");
  const before = reviewed(original, [majorPurposeFinding(original)]);
  assert.equal(before.result.assessment.level, "high");
  const corrected = structuredClone(original);
  corrected.narratives.travelPurpose = getSample("consistent").narratives.travelPurpose;
  assert.equal(reviewed(corrected).result.assessment.level, "low");
  assert.equal(validateAIOutput(before.result, toAIRequest(corrected)), null);
  const unclear = getSample("consistent"); unclear.narratives.funding = "Bilmiyorum.";
  const beforeClarification = reviewed(unclear, [], { criterionAssessments: criterionFixture(toAIRequest(unclear), { insufficientCriteria: ["employment_funding"] }) });
  assert.equal(beforeClarification.result.assessment.level, "unable_to_assess");
  unclear.narratives.funding = "Seyahat için 3200 USD birikim ayırdım; 2400 USD gideri bu tutardan karşılayacağım.";
  assert.equal(reviewed(unclear).result.assessment.level, "low");
});

test("major requires a material explicit contradiction, two distinct submitted claims and a concrete impact", () => {
  const application = getSample("purposeConflict");
  const finding = majorPurposeFinding(application);
  const { input } = reviewed(application, [finding]);
  const variants: AIFinding[] = [
    { ...finding, kind: "unclear_explanation" },
    { ...finding, materialImpact: null },
    { ...finding, conflictingEvidence: null },
    { ...finding, conflictingEvidence: [finding.evidence[0], finding.evidence[0]] },
    { ...finding, explanation: "Önemli bir sorun olabilir; daha fazla bilgi gerekiyor." },
    { ...finding, materialImpact: { fieldId: "purpose", explanation: "Önemli ve riskli görünüyor." } },
    { ...finding, materialImpact: { fieldId: "profile.age", explanation: "Yaş uygun değil." } },
    { ...finding, conflictingEvidence: [{ fieldId: "purpose", value: "invented" }, finding.evidence[1]] },
  ];
  for (const invalid of variants) assert.equal(inspectAIOutput(observationFixture({ findings: [invalid] }, input), input).success, false);
  const vague = getSample("consistent");
  const missing = { ...moderateFundingFinding(vague), severity: "major" as const };
  assert.equal(inspectAIOutput(observationFixture({ findings: [missing] }, toAIRequest(vague)), toAIRequest(vague)).success, false);
});

test("rewording or repeating the same issue does not count it twice or escalate moderate findings", () => {
  const application = getSample("consistent");
  const one = moderateFundingFinding(application);
  const renamed = { ...one, title: "Birikim açıklaması", criterionId: "employment_funding" as const };
  const { result } = reviewed(application, [one, renamed, { ...one, title: "Finansman kaynağı" }]);
  assert.equal(result.assessment.level, "medium");
  assert.equal(result.assessment.findings.length, 1);
  assert.deepEqual(result.assessment.findings[0].criterionIds, ["budget_funding", "employment_funding"]);
  assert.equal(result.assessment.reasons.length, 1);
  const majorApplication = getSample("purposeConflict");
  const major = majorPurposeFinding(majorApplication);
  const majorResult = reviewed(majorApplication, [major, { ...major, title: "Farklı başlıkla aynı çelişki" }]).result;
  assert.equal(majorResult.assessment.findings.length, 1); assert.equal(majorResult.assessment.level, "high");
});

test("related local accommodation checks and model restatements form a single numerical issue", () => {
  const application = getSample("clarification");
  application.budget = application.estimatedCost;
  application.stays.push({ ...application.stays[0] }); // overlap and gap, one plan needing clarification
  const finding: AIFinding = { ...moderateFundingFinding(application), issueId: "accommodation.explanation", criterionId: "travel_accommodation",
    title: "Konaklama kapsamını açıklayın", evidence: [{ fieldId: "narratives.accommodation", value: application.narratives.accommodation }] };
  const { result } = reviewed(application, [finding]);
  assert.equal(result.assessment.findings.length, 1);
  assert.equal(result.assessment.findings[0].issueId, "accommodation.dates");
  assert.equal(result.assessment.level, "medium");
  const sameDay = getSample("consistent"); sameDay.returnDate = sameDay.departure; sameDay.stays = [];
  assert.deepEqual(deterministicRubricFindings(toAIRequest(sameDay).application), []);
});

test("tampered computed labels, reasons and findings are rejected at client/case validation boundary", () => {
  const { input, result } = reviewed(getSample("consistent"));
  assert.ok(validateAIOutput(result, input));
  for (const assessment of [{ ...result.assessment, level: "high" }, { ...result.assessment, reasons: ["AI chose a different label"] }, { ...result.assessment, insufficientCriteria: ["employment_funding"] }]) {
    assert.equal(validateAIOutput({ ...result, assessment }, input), null);
  }
});

test("every finding contains criterion, severity, submitted evidence, Turkish explanation and question in exported report", () => {
  const { input, result } = reviewed(getSample("clarification"));
  const text = aiReportText({ status: "success", result }, input);
  assert.match(text, /Başvuru inceleme riski: Orta/);
  assert.equal(text.split("Bu deneysel inceleme rubriği").length - 1, 1);
  assert.match(text, /budget_funding · moderate/);
  assert.match(text, /travel_accommodation · moderate/);
  for (const finding of result.assessment.findings) {
    assert.ok(finding.criterionId && finding.severity && finding.explanation && finding.clarificationQuestion && finding.evidence.length);
    assert.ok(text.includes(finding.explanation));
    for (const evidence of finding.evidence) assert.ok(text.includes(evidence.value));
  }
});

test("demographic-only changes cannot alter provider input or the computed result for the same validated observations", async () => {
  for (const sample of ["consistent", "clarification"] as const) {
    const original = getSample(sample);
    const baseline = reviewed(original);
    let providerBody: unknown;
    for (const mutation of [{}, { age: "18" }, { age: "65" }, { maritalStatus: "Evli" }, { birthCountry: "Kenya" }, { education: "İlkokul" }, { hasAssets: "Hayır", assets: [] }, { hasForeignLanguages: "Hayır" }, { hasRelativesAtDestination: "Evet", relativeRelationship: "Kuzen", relativesDetails: "Kurgusal ziyaret" }]) {
      const application = structuredClone(original); Object.assign(application.profile, mutation);
      const input = toAIRequest(application);
      assert.deepEqual(reviewModelInput(input), reviewModelInput(baseline.input));
      const res = await server(input, baseline.raw, (body) => { if (providerBody) assert.deepEqual(body, providerBody); else providerBody = body; });
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).result.assessment, baseline.result.assessment);
    }
  }
});

test("criterion coverage, exact evidence, permitted fields and unavailable insurance remain enforced", () => {
  const { raw, input } = reviewed(getSample("consistent"));
  for (const override of [
    { criteriaVersion: "unknown" }, { criterionAssessments: raw.criterionAssessments.slice(1) },
    { criterionAssessments: raw.criterionAssessments.map((r, i) => i === 1 ? raw.criterionAssessments[0] : r) },
  ]) assert.equal(inspectAIOutput({ ...raw, ...override }, input).success, false);
  for (const evidence of [[{ fieldId: "narratives.funding", value: "Invented" }], [{ fieldId: "profile.age", value: "32" }], [{ fieldId: "narratives.accommodation", value: input.application.narratives.accommodation }]]) {
    const changed = structuredClone(raw); changed.criterionAssessments[0].evidence = evidence;
    assert.equal(inspectAIOutput(changed, input).success, false);
  }
  const model = reviewModelInput(input);
  assert.deepEqual(model.reviewCriteria.map((c) => c.id), reviewCriteria.map((c) => c.id));
  const excluded = contextOnlyCriteria.flatMap((c) => [...c.fields]);
  assert.ok(!model.fields.some((s) => (excluded as string[]).includes(s.fieldId)));
  assert.deepEqual(model.reviewedVisaCriteria, []);
  assert.equal(raw.criterionAssessments.find((c) => c.criterionId === "travel_insurance")!.status, "insufficient_information");
  assert.equal(validateAIOutput(raw, input)!.assessment.level, "low");
});

test("refusal, public employment, cash, credit and missing insurance are not scoring factors", () => {
  const application = getSample("consistent");
  Object.assign(application.profile, { employmentSector: "Kamu", employmentStartYear: String(new Date().getFullYear()), hasVisaRefusal: "Evet", visaRefusalCountries: "Fransa", refusalExplanation: "Önceki seyahatin amacını açıklayamamıştım; bu seyahatin planını ayrıca yazdım." });
  application.narratives.insurance = "Seyahat sigortam yok.";
  for (const method of ["Nakit", "Kredi", "Kredi kartı"] as const) {
    application.profile.fundingMethods = [method];
    const { input, raw, result } = reviewed(application);
    assert.equal(result.assessment.level, "low");
    const categorical = { ...moderateFundingFinding(application), evidence: [{ fieldId: "profile.fundingMethods", value: method }] };
    assert.equal(inspectAIOutput(observationFixture({ findings: [categorical] }, input), input).success, false);
    const positive = structuredClone(raw); positive.consistentPoints.push({ explanation: "Kamu çalışanı olumlu sayıldı.", evidence: [{ fieldId: "profile.employmentSector", value: "Kamu" }] });
    assert.equal(inspectAIOutput(positive, input).success, false);
  }
});

test("moderate insurance contradiction is reviewable while unsupported insurance obligation is not a numeric rule", () => {
  const application = getSample("consistent");
  application.narratives.insurance = `Sigorta ${application.departure} tarihinde bitiyor; dönüşe kadar geçerli olduğunu belirtiyorum.`;
  const finding: AIFinding = { ...moderateFundingFinding(application), issueId: "insurance.explanation", criterionId: "travel_insurance", kind: "contradiction",
    evidence: [{ fieldId: "narratives.insurance", value: application.narratives.insurance }, { fieldId: "returnDate", value: application.returnDate }] };
  assert.equal(reviewed(application, [finding]).result.assessment.level, "medium");
  application.narratives.insurance = "";
  assert.equal(reviewed(application).result.assessment.level, "low");
  assert.ok(applicationSchema.safeParse(application).success);
});
