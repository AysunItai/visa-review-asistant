import { criterionImpact, evidenceSources, type AIOutput, type AIRequest } from "@/lib/ai-contract";
import { reviewCriteria, proposedScope, criterionStatusLabels, REVIEW_FRAMEWORK_VERSION } from "@/lib/review-criteria";

export function CriteriaResults({ result, input }: { result: AIOutput; input: AIRequest }) {
  const sources = new Map(evidenceSources(input).map((s) => [s.fieldId, s.label]));
  return <section aria-labelledby="criteria-results-title">
    <h4 id="criteria-results-title" className="font-semibold">Kriter bazlı inceleme</h4>
    <p className="my-3 text-sm leading-6 text-muted-foreground">Her sonuç gönderilen cevaplara dayanır. Genel kaygıya etkisi, yerel kontroller ve AI bulgularıyla birlikte gösterilir. Çerçeve: {result.criteriaVersion}.</p>
    <table className="criteria-table" aria-label="Kriter bazlı inceleme sonuçları">
      <thead><tr><th scope="col">Kriter / durum</th><th scope="col">Başvurudaki dayanak</th><th scope="col">Gerekçe ve genel sonuca etkisi</th></tr></thead>
      <tbody>{reviewCriteria.map((criterion) => {
        const row = result.criterionAssessments.find((item) => item.criterionId === criterion.id)!;
        return <tr key={criterion.id} data-criterion-id={criterion.id}>
          <th scope="row"><span>{criterion.title}</span><span className="mt-2 block text-sm font-normal">{criterionStatusLabels[row.status]}</span></th>
          <td data-label="Dayanak"><dl className="space-y-3">{row.evidence.map((e, i) => <div key={i}><dt className="font-medium">{sources.get(e.fieldId)}</dt><dd className="whitespace-pre-wrap">{e.value}</dd></div>)}</dl>{!row.evidence.length && "Bu konuda bilgi verilmedi; varsayım yapılmadı."}</td>
          <td data-label="Gerekçe ve etki"><p className="whitespace-pre-wrap">{row.rationale}</p><p className="mt-3"><strong>Genel sonuca etkisi: </strong>{criterionImpact(row, result, input)}</p>{row.clarificationQuestion && <p className="mt-3"><strong>Netleştirme sorusu: </strong>{row.clarificationQuestion}</p>}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}

export function CriteriaScope({ input }: { input: AIRequest }) {
  return <section id="criteria-scope" className="answers-panel mt-6" aria-labelledby="criteria-scope-title">
    <h2 id="criteria-scope-title" className="text-lg font-semibold">Önerilen kriterler ve kapsam</h2>
    <p className="my-3 text-sm leading-6 text-muted-foreground">Doğukan’ın önerileri aşağıda korunur. Önerilerdeki +/− işaretleri uygulanmış puanlar değildir. Yalnızca somut ve ilgili eksiklik veya çelişkiler inceleme kaygısını etkiler. Çerçeve: {REVIEW_FRAMEWORK_VERSION}.</p>
    <table className="criteria-table" aria-label="Önerilen kriterler ve kapsam">
      <thead><tr><th scope="col">Önerilen madde</th><th scope="col">Toplanan ilgili bilgi</th><th scope="col">Değerlendirmede kullanımı</th></tr></thead>
      <tbody>{proposedScope(evidenceSources(input)).map((row) => <tr key={row.id}>
        <th scope="row">{row.proposal}</th>
        <td data-label="Toplanan bilgi">{row.answers.length ? <dl className="space-y-2">{row.answers.map((answer) => <div key={answer.fieldId}><dt className="font-medium">{answer.label}</dt><dd className="whitespace-pre-wrap">{answer.value}</dd></div>)}</dl> : "İlgili bilgi toplanmıyor veya bu başvuruda verilmedi."}</td>
        <td data-label="Kullanımı">{row.usage}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}
