import { GenerateQuestionsInput, type Participant, type QuestionTemplate } from "@discursus/shared";
import { useEffect, useState, type FormEvent } from "react";
import { del, get, post } from "../api";
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, PageHeader, Select, Textarea, errorMessage } from "../ui";

export function QuestionsPage() {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [templates, setTemplates] = useState<QuestionTemplate[]>([]);
  const [current, setCurrent] = useState<QuestionTemplate | null>(null);

  const [purpose, setPurpose] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [profile, setProfile] = useState("");
  const [count, setCount] = useState(10);
  const [withAnswers, setWithAnswers] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([get<Participant[]>("/participants"), get<QuestionTemplate[]>("/questions/templates")])
      .then(([p, t]) => {
        setParticipants(p);
        setTemplates(t);
      })
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const onParticipant = (id: string) => {
    setParticipantId(id);
    const p = participants.find((x) => x.id === id);
    if (p && !targetRole) setTargetRole(p.role);
  };

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = GenerateQuestionsInput.safeParse({
      purpose,
      targetRole,
      participantProfile: profile,
      count,
      includeExpectedAnswers: withAnswers,
      participantId: participantId || undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);

    setBusy(true);
    try {
      const created = await post<QuestionTemplate>("/questions/generate", parsed.data);
      setCurrent(created);
      setTemplates((list) => [created, ...list]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await del(`/questions/templates/${id}`);
      setTemplates((list) => list.filter((t) => t.id !== id));
      if (current?.id === id) setCurrent(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Question generator"
        description="Describe the purpose and the role of the person you will talk to. The LLM proposes an ordered question set."
      />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card>
          <form onSubmit={generate} className="space-y-4">
            <ErrorBox message={error} />
            <Field label="Purpose" hint="What should this conversation achieve?">
              <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
            </Field>
            <Field label="Target role">
              <Input value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="Senior backend engineer" required />
            </Field>
            <Field label="Participant (optional)" hint="Uses their saved profile as context.">
              <Select value={participantId} onChange={(e) => onParticipant(e.target.value)}>
                <option value="">None</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} - {p.role}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Extra profile text">
              <Textarea value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Paste a CV excerpt..." />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Questions">
                <Input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} />
              </Field>
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input type="checkbox" checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} />
                Include expected answers
              </label>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Generating (small models can take a minute)..." : "Generate questions"}
            </Button>
          </form>
        </Card>

        <section className="space-y-4">
          {current ? <TemplateView template={current} /> : <Empty>Generated question sets appear here.</Empty>}

          {templates.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Saved sets</h2>
              {templates.map((t) => (
                <Card key={t.id} className="flex items-center justify-between gap-3 p-4">
                  <button className="min-w-0 text-left" onClick={() => setCurrent(t)}>
                    <div className="truncate text-sm font-medium">{t.title}</div>
                    <div className="text-xs text-slate-500">
                      {t.questions.length} questions - {new Date(t.createdAt).toLocaleDateString()}
                    </div>
                  </button>
                  <Button variant="ghost" onClick={() => remove(t.id)}>
                    Delete
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function TemplateView({ template }: { template: QuestionTemplate }) {
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-medium">{template.title}</h2>
        <div className="mt-1 flex gap-2">
          <Badge tone="blue">{template.provider}</Badge>
          <Badge>{template.model}</Badge>
        </div>
      </div>
      <ol className="space-y-3">
        {template.questions.map((q) => (
          <li key={q.order} className="rounded-lg bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{q.order}.</span>
              {q.category && <Badge>{q.category}</Badge>}
            </div>
            <p className="mt-1 text-sm font-medium">{q.content}</p>
            {q.expectedAnswer && <p className="mt-2 text-sm text-slate-600">Expected: {q.expectedAnswer}</p>}
          </li>
        ))}
      </ol>
    </Card>
  );
}
