import { test } from "node:test";
import assert from "node:assert/strict";
import { assessmentDetails, assessmentSummary } from "../src/lib/assessment-presentation.ts";
import { aiReportText, toAIRequest, type AIState } from "../src/lib/ai-contract.ts";
import { caseReportText, submittedSections } from "../src/lib/case-report.ts";
import { createCase } from "../src/lib/demo-cases.ts";
import { getSample } from "../src/lib/samples.ts";
import { assessmentFixture } from "./fixtures/assessment.ts";

const legacy = /Önerilen kriterler ve kapsam|Doğukan|dogukan-2|Çerçeve:|Bekâr −|Nakit \+; kredi/iu;

test("five presentation groups preserve computed findings and separate accommodation from purpose", () => {
  const input = toAIRequest(getSample("clarification"));
  const result = assessmentFixture({}, input);
  const before = structuredClone(result);
  const details = assessmentDetails(result);
  assert.deepEqual(details.map((d) => d.id), ["funding", "travel_purpose", "accommodation", "information_consistency", "supporting_evidence"]);
  assert.equal(details[0].status, "Açıklama gerekli");
  assert.equal(details[1].status, "Ek bulgu yok");
  assert.equal(details[2].status, "Açıklama gerekli");
  assert.ok(details[2].evidence.some((e) => e.fieldId === "stays.0.checkOut"));
  assert.ok(assessmentSummary(result).includes(result.assessment.findings[0].title));
  assert.deepEqual(result, before);
});

test("exports remove legacy scope, keep one scope note and retain actual findings in every AI state", () => {
  const input = toAIRequest(getSample("clarification"));
  const result = assessmentFixture({}, input);
  const states: AIState[] = [{ status: "success", result }, { status: "local" }, { status: "loading" }, { status: "unavailable", reason: "timeout" }];
  for (const state of states) {
    const text = aiReportText(state, input);
    assert.doesNotMatch(text, legacy);
    assert.equal(text.split("Bu deneysel inceleme rubriği").length - 1, 1);
    for (const finding of result.assessment.findings) {
      assert.ok(text.includes(finding.explanation));
      assert.ok(text.includes(finding.clarificationQuestion));
      for (const evidence of finding.evidence) assert.ok(text.includes(evidence.value));
    }
    if (state.status === "success") {
      assert.match(text, /Başvuru inceleme riski: Orta/);
      assert.match(text, /İnceleme ayrıntıları/);
      for (const group of assessmentDetails(result)) assert.ok(text.includes(`${group.title}: ${group.status}`));
    }
  }
});

test("complete case export retains all submitted answers without proposed rules", () => {
  const entry = createCase(getSample("consistent"), true, { id: "export", draftId: "draft", submittedAt: "2026-12-02T12:00:00.000Z" });
  const text = caseReportText(entry);
  assert.doesNotMatch(text, legacy);
  assert.match(text, /BAŞVURU BİLGİLERİ/);
  for (const section of submittedSections(entry)) {
    for (const answer of section.entries) assert.ok(text.includes(`${answer.label}: ${answer.value}`));
  }
  assert.ok(text.includes(entry.application.profile.maritalStatus));
  assert.ok(text.includes(entry.application.profile.age));
  assert.ok(text.includes(entry.application.profile.birthCountry));
});
