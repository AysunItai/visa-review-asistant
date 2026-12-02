import { MessageCircleQuestion, LoaderCircle } from "lucide-react";
import { Badge } from "./ui/badge";
import {
  concernLabels, CONCERN_NOTE, aiFailureMessages, evidenceSources, toAIRequest,
  type AIState, type AIFinding,
} from "@/lib/ai-contract";
import { severityLabels, deterministicRubricFindings } from "@/lib/review-rubric";
import { assessmentSummary } from "@/lib/assessment-presentation";
import type { Application } from "@/lib/validation";
import { ReviewDetails } from "./review-details";

export function AIObservations({ state, application }: { state: AIState; application: Application }) {
  const sources = new Map(evidenceSources(toAIRequest(application)).map((source) => [source.fieldId, source]));
  const result = state.status === "success" ? state.result : null;
  const findings = result?.assessment.findings ?? deterministicRubricFindings(toAIRequest(application).application);
  const severityStyle = {
    moderate: "border-amber-200 bg-amber-50 text-amber-900",
    major: "border-rose-200 bg-rose-50 text-rose-900",
  };
  function evidenceList(evidence: AIFinding["evidence"]) {
    return <dl className="my-3 space-y-3 border-l-2 border-border pl-3">
      {evidence.map((item, i) => <div key={`${item.fieldId}-${i}`}>
        <dt className="text-sm font-medium">{sources.get(item.fieldId)?.label}</dt>
        <dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{item.value}</dd>
      </div>)}
    </dl>;
  }
  return (
    <section id="review-report" aria-label="Başvuru incelemesi" aria-busy={state.status === "loading"}>
      <div role={state.status === "unavailable" ? "alert" : "status"} aria-atomic="true" className={result ? "sr-only" : "text-sm leading-6 text-muted-foreground"}>
        {state.status === "local" && "AI kullanılmadı. Yalnızca yerel kontroller çalıştırıldı."}
        {state.status === "loading" && <span className="flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" />OpenAI yanıtı bekleniyor. Yerel rapor hazır.</span>}
        {state.status === "unavailable" && aiFailureMessages[state.reason]}
        {result && `İnceleme tamamlandı: ${concernLabels[result.assessment.level]}.`}
      </div>
      {result && <div className="mt-4 space-y-5">
        <div className="rounded-lg border bg-muted p-4">
          <p className="text-sm font-medium text-muted-foreground">Başvuru inceleme riski</p>
          <h4 className={`concern-level concern-${result.assessment.level}`}>{concernLabels[result.assessment.level]}</h4>
          <p className="mt-3 text-sm leading-7" aria-label="Sonuç açıklaması">{assessmentSummary(result)}</p>
        </div>
      </div>}
        <div className="mt-5">
          <h4 className="text-sm font-semibold">Bulgular</h4>
          {!findings.length && <p className="mt-3 text-sm leading-6">Dayanaklı bir sorun belirlenmedi.</p>}
          <div className="mt-3 space-y-3">
            {findings.map((finding, index) => <article key={index} className="ai-observation-card rounded-lg border p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge className={severityStyle[finding.severity]}>{severityLabels[finding.severity]}</Badge>
                <span className="text-sm text-muted-foreground">{finding.criterionId} · {finding.source === "local" ? "Yerel" : "AI"} · {finding.issueId}</span>
              </div>
              <h5 className="text-sm font-semibold">{finding.title}</h5>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{finding.explanation}</p>
              {evidenceList(finding.evidence)}
              {finding.materialImpact && <p className="mb-3 text-sm leading-6"><strong>Esaslı etki: </strong>{finding.materialImpact.explanation}</p>}
              <div className="flex gap-2 rounded-md bg-muted p-3 text-sm leading-6">
                <MessageCircleQuestion className="mt-1 size-4 shrink-0 text-primary" />
                <p><span className="font-medium">Netleştirme sorusu: </span>{finding.clarificationQuestion}</p>
              </div>
            </article>)}
          </div>
        </div>
      {result && <div className="mt-5"><ReviewDetails result={result} input={toAIRequest(application)} /></div>}
      <p className="mt-4 text-sm leading-6 text-muted-foreground">{CONCERN_NOTE}</p>
    </section>
  );
}
