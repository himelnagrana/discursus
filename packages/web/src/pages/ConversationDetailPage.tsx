import {
  AnalysisType,
  type Analysis,
  type Conversation,
  type ConversationStatus,
  type Message,
} from "@discursus/shared";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { del, get, post, put } from "../api";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Select, errorMessage } from "../ui";

const ANALYSIS_LABELS: Record<AnalysisType, string> = {
  summary: "Summary",
  sentiment: "Sentiment",
  insights: "Insights",
  scoring: "Scoring",
};

export function ConversationDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [types, setTypes] = useState<AnalysisType[]>(["summary", "sentiment", "insights"]);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const load = useCallback(async () => {
    const [c, m, a] = await Promise.all([
      get<Conversation>(`/conversations/${id}`),
      get<Message[]>(`/conversations/${id}/messages`),
      get<Analysis[]>(`/conversations/${id}/analyses`),
    ]);
    setConv(c);
    setMessages(m);
    setAnalyses(a);
  }, [id]);

  useEffect(() => {
    load().catch((err) => setError(errorMessage(err)));
  }, [load]);

  const toggleType = (t: AnalysisType) =>
    setTypes((list) => (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]));

  const analyze = async () => {
    setAnalyzing(true);
    setError(null);
    try {
      await post(`/conversations/${id}/analyze`, { types });
      setAnalyses(await get<Analysis[]>(`/conversations/${id}/analyses`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const changeStatus = async (status: ConversationStatus) => {
    try {
      setConv(await put<Conversation>(`/conversations/${id}`, { status }));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async () => {
    if (!window.confirm("Delete this conversation, its messages and analyses?")) return;
    try {
      await del(`/conversations/${id}`);
      navigate("/");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (!conv && !error) return <p className="text-sm text-slate-500">Loading...</p>;
  if (!conv) return <ErrorBox message={error} />;

  const latest = new Map<AnalysisType, Analysis>();
  for (const a of analyses) if (!latest.has(a.type)) latest.set(a.type, a);

  return (
    <>
      <PageHeader
        title={conv.title}
        description={conv.purpose || undefined}
        actions={
          <Button variant="danger" onClick={remove}>
            Delete
          </Button>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge tone="blue">{conv.type}</Badge>
        <Badge tone={conv.source === "import" ? "amber" : "slate"}>{conv.source}</Badge>
        <Select
          value={conv.status}
          onChange={(e) => changeStatus(e.target.value as ConversationStatus)}
          className="w-auto py-1 text-xs"
        >
          <option value="draft">draft</option>
          <option value="active">active</option>
          <option value="completed">completed</option>
        </Select>
        <span className="text-xs text-slate-500">{messages.length} lines</span>
      </div>

      <ErrorBox message={error} />

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Timeline</h2>
          {messages.length === 0 && <Empty>No lines yet.</Empty>}
          {messages.map((m) => (
            <Card key={m.id} className="p-4">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">{m.speakerLabel}</span>
                {m.role !== "other" && <Badge tone={m.role === "questioner" ? "blue" : "green"}>{m.role}</Badge>}
                {m.timestamp && <span>{m.timestamp}</span>}
                <span className="ml-auto">#{m.order}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.content}</p>
            </Card>
          ))}
        </section>

        <aside className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Analysis</h2>
          <Card className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {AnalysisType.options.map((t) => (
                <label key={t} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={types.includes(t)} onChange={() => toggleType(t)} />
                  {ANALYSIS_LABELS[t]}
                </label>
              ))}
            </div>
            <Button className="w-full" onClick={analyze} disabled={analyzing || types.length === 0 || messages.length === 0}>
              {analyzing ? "Analysing (this can take a while on small models)..." : "Run analysis"}
            </Button>
          </Card>

          {[...latest.values()].map((a) => (
            <Card key={a.id} className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{ANALYSIS_LABELS[a.type]}</span>
                <span className="text-xs text-slate-500">
                  {a.provider}/{a.model}
                </span>
              </div>
              <AnalysisBody analysis={a} />
            </Card>
          ))}
          {latest.size === 0 && <p className="text-sm text-slate-500">No analysis yet.</p>}
        </aside>
      </div>
    </>
  );
}

function AnalysisBody({ analysis }: { analysis: Analysis }) {
  const r = analysis.result;
  switch (analysis.type) {
    case "summary":
      return <p className="leading-relaxed text-slate-700">{r.summary ?? "No summary returned."}</p>;
    case "sentiment":
      return (
        <div>
          <Badge tone={r.sentiment?.overall === "negative" ? "amber" : "green"}>{r.sentiment?.overall ?? "unknown"}</Badge>
          {r.sentiment?.notes && <p className="mt-2 text-slate-700">{r.sentiment.notes}</p>}
        </div>
      );
    case "insights":
      return (
        <ul className="list-disc space-y-1 pl-5 text-slate-700">
          {(r.insights ?? []).map((i, idx) => (
            <li key={idx}>{i}</li>
          ))}
        </ul>
      );
    case "scoring":
      return (
        <dl className="grid grid-cols-2 gap-2">
          {Object.entries(r.scores ?? {}).map(([k, v]) => (
            <div key={k} className="rounded-md bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">{k}</dt>
              <dd className="font-semibold">{v}/10</dd>
            </div>
          ))}
        </dl>
      );
  }
}
