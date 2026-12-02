"use client";

import { useEffect, useRef } from "react";
import { evidenceSources, type AIOutput, type AIRequest } from "@/lib/ai-contract";
import { assessmentDetails } from "@/lib/assessment-presentation";

export function ReviewDetails({ result, input }: { result: AIOutput; input: AIRequest }) {
  const element = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    let wasOpen = false;
    const beforePrint = () => { if (element.current) { wasOpen = element.current.open; element.current.open = true; } };
    const afterPrint = () => { if (element.current) element.current.open = wasOpen; };
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => { window.removeEventListener("beforeprint", beforePrint); window.removeEventListener("afterprint", afterPrint); };
  }, []);
  const labels = new Map(evidenceSources(input).map((s) => [s.fieldId, s.label]));
  return <details ref={element} className="review-details rounded-lg border p-4">
    <summary className="cursor-pointer font-semibold">İnceleme ayrıntıları</summary>
    <div className="review-details-content mt-4 space-y-5">
      {assessmentDetails(result).map((group) => <section key={group.id} data-review-group={group.id} aria-labelledby={`review-group-${group.id}`} className="border-t pt-4">
        <h4 id={`review-group-${group.id}`} className="font-semibold">{group.title}</h4>
        <p className="mt-1 text-sm font-medium">{group.status}</p>
        <p className="mt-2 text-sm leading-6">{group.explanation}</p>
        <dl className="mt-3 space-y-3 text-sm leading-6">{group.evidence.map((e, i) => <div key={i}><dt className="font-medium">{labels.get(e.fieldId)}</dt><dd className="whitespace-pre-wrap break-words">{e.value}</dd></div>)}</dl>
        {!group.evidence.length && <p className="mt-2 text-sm text-muted-foreground">Bu konuda bilgi verilmedi; varsayım yapılmadı.</p>}
        {group.questions.map((question) => <p key={question} className="mt-3 text-sm leading-6"><strong>Netleştirme sorusu: </strong>{question}</p>)}
      </section>)}
    </div>
  </details>;
}
