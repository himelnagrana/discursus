import { ConversationType, type Conversation, type MessageInput, type Participant } from "@discursus/shared";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { get, post } from "../api";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Select, Textarea, errorMessage } from "../ui";

interface Exchange {
  id: number;
  askerId: string;
  question: string;
  answerId: string;
  answer: string;
}

const STEPS = ["Details", "Participants", "Questions & answers", "Review"] as const;

export function NewConversationPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [type, setType] = useState<ConversationType>("interview");

  // Step 2
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("");

  // Step 3
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [nextId, setNextId] = useState(1);

  useEffect(() => {
    get<Participant[]>("/participants")
      .then(setParticipants)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const selected = useMemo(() => participants.filter((p) => selectedIds.includes(p.id)), [participants, selectedIds]);
  const nameOf = (id: string) => participants.find((p) => p.id === id)?.name ?? "Unknown";

  const toggleParticipant = (id: string) =>
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const addParticipant = async () => {
    if (!newName.trim() || !newRole.trim()) return setError("Participant needs a name and a role");
    setError(null);
    try {
      const created = await post<Participant>("/participants", { name: newName.trim(), role: newRole.trim() });
      setParticipants((list) => [created, ...list]);
      setSelectedIds((ids) => [...ids, created.id]);
      setNewName("");
      setNewRole("");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const addExchange = () => {
    const [a, b] = selected;
    setExchanges((list) => [
      ...list,
      { id: nextId, askerId: a?.id ?? "", question: "", answerId: b?.id ?? a?.id ?? "", answer: "" },
    ]);
    setNextId((n) => n + 1);
  };

  const updateExchange = (id: number, patch: Partial<Exchange>) =>
    setExchanges((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const removeExchange = (id: number) => setExchanges((list) => list.filter((x) => x.id !== id));

  const canNext = (): string | null => {
    if (step === 0 && !title.trim()) return "Give the conversation a title";
    if (step === 1 && selected.length < 1) return "Pick at least one participant";
    if (step === 2 && exchanges.some((x) => !x.question.trim())) return "Every exchange needs a question";
    return null;
  };

  const goNext = () => {
    const problem = canNext();
    if (problem) return setError(problem);
    setError(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const hasAnswers = exchanges.some((x) => x.answer.trim());
      const conv = await post<Conversation>("/conversations", {
        title: title.trim(),
        purpose: purpose.trim(),
        type,
        status: hasAnswers ? "completed" : "draft",
        source: "manual",
        participantIds: selected.map((p) => p.id),
      });

      // Each exchange becomes a question line and, if filled in, an answer line.
      const messages: MessageInput[] = exchanges.flatMap((x) => {
        const lines: MessageInput[] = [
          {
            speakerLabel: nameOf(x.askerId),
            participantId: x.askerId || undefined,
            role: "questioner",
            content: x.question.trim(),
          },
        ];
        if (x.answer.trim()) {
          lines.push({
            speakerLabel: nameOf(x.answerId),
            participantId: x.answerId || undefined,
            role: "responder",
            content: x.answer.trim(),
          });
        }
        return lines;
      });

      if (messages.length > 0) {
        await post(`/conversations/${conv.id}/messages`, messages);
      }
      navigate(`/conversations/${conv.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="New conversation" description="Build it step by step. You can leave answers empty and add them later." />

      <ol className="mb-6 flex flex-wrap gap-2 text-sm">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`rounded-full px-3 py-1 ${
              i === step ? "bg-slate-900 text-white" : i < step ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
            }`}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      <Card className="space-y-5">
        <ErrorBox message={error} />

        {step === 0 && (
          <>
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Backend engineer screen - Sam" />
            </Field>
            <Field label="Purpose" hint="Why is this conversation happening? Used by the LLM for analysis and question ideas.">
              <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} />
            </Field>
            <Field label="Type">
              <Select value={type} onChange={(e) => setType(e.target.value as ConversationType)}>
                {ConversationType.options.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">Who is in this conversation?</p>
              {participants.length === 0 && <p className="text-sm text-slate-500">No participants yet. Add one below.</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {participants.map((p) => {
                  const on = selectedIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleParticipant(p.id)}
                      className={`rounded-lg p-3 text-left ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
                    >
                      <div className="font-medium">{p.name}</div>
                      <div className={`text-xs ${on ? "text-slate-300" : "text-slate-500"}`}>{p.role}</div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Name">
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} />
              </Field>
              <Field label="Role">
                <Input value={newRole} onChange={(e) => setNewRole(e.target.value)} placeholder="Candidate, host, customer..." />
              </Field>
              <Button variant="secondary" onClick={addParticipant}>
                Add participant
              </Button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {selected.length < 2 && (
              <p className="text-sm text-amber-700">Tip: select two participants in the previous step to get the asker / answerer dropdowns.</p>
            )}
            <div className="space-y-4">
              {exchanges.length === 0 && <p className="text-sm text-slate-500">No exchanges yet.</p>}
              {exchanges.map((x, i) => (
                <div key={x.id} className="space-y-3 rounded-lg ring-1 ring-slate-200 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Exchange {i + 1}</span>
                    <Button variant="ghost" onClick={() => removeExchange(x.id)}>
                      Remove
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Asked by">
                      <Select value={x.askerId} onChange={(e) => updateExchange(x.id, { askerId: e.target.value })}>
                        {selected.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Answered by">
                      <Select value={x.answerId} onChange={(e) => updateExchange(x.id, { answerId: e.target.value })}>
                        {selected.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Field label="Question">
                    <Textarea value={x.question} onChange={(e) => updateExchange(x.id, { question: e.target.value })} />
                  </Field>
                  <Field label="Answer" hint="Optional. Leave empty to answer later.">
                    <Textarea value={x.answer} onChange={(e) => updateExchange(x.id, { answer: e.target.value })} />
                  </Field>
                </div>
              ))}
            </div>
            <Button variant="secondary" onClick={addExchange} disabled={selected.length === 0}>
              Add exchange
            </Button>
          </>
        )}

        {step === 3 && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-medium">Title:</span> {title}
            </p>
            <p>
              <span className="font-medium">Type:</span> {type}
            </p>
            <p>
              <span className="font-medium">Participants:</span> {selected.map((p) => p.name).join(", ") || "none"}
            </p>
            <p>
              <span className="font-medium">Exchanges:</span> {exchanges.length} ({exchanges.filter((x) => x.answer.trim()).length} answered)
            </p>
          </div>
        )}

        <div className="flex justify-between border-t border-slate-200 pt-4">
          <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || saving}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={goNext}>Next</Button>
          ) : (
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Create conversation"}
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}
