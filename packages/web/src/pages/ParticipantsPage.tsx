import { ParticipantInput, type Participant } from "@discursus/shared";
import { useEffect, useState, type FormEvent } from "react";
import { del, get, post, put } from "../api";
import { Button, Card, Empty, ErrorBox, Field, Input, PageHeader, Textarea, errorMessage } from "../ui";

type Draft = {
  name: string;
  role: string;
  email: string;
  linkedinUrl: string;
  bio: string;
  notes: string;
};

const emptyDraft: Draft = { name: "", role: "", email: "", linkedinUrl: "", bio: "", notes: "" };

const toDraft = (p: Participant): Draft => ({
  name: p.name,
  role: p.role,
  email: p.email ?? "",
  linkedinUrl: p.linkedinUrl ?? "",
  bio: p.bio ?? "",
  notes: p.notes ?? "",
});

/** Empty optional strings are dropped so the API does not store "" for URL/email fields. */
const toPayload = (d: Draft) =>
  Object.fromEntries(Object.entries(d).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, v.trim()]));

export function ParticipantsPage() {
  const [items, setItems] = useState<Participant[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    get<Participant[]>("/participants")
      .then(setItems)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = ParticipantInput.safeParse(toPayload(draft));
    if (!parsed.success) return setError(parsed.error.issues[0].message);

    try {
      if (editingId) {
        const updated = await put<Participant>(`/participants/${editingId}`, parsed.data);
        setItems((list) => list.map((p) => (p.id === editingId ? updated : p)));
      } else {
        const created = await post<Participant>("/participants", parsed.data);
        setItems((list) => [created, ...list]);
      }
      setDraft(emptyDraft);
      setEditingId(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this participant?")) return;
    try {
      await del(`/participants/${id}`);
      setItems((list) => list.filter((p) => p.id !== id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const edit = (p: Participant) => {
    setEditingId(p.id);
    setDraft(toDraft(p));
  };

  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <>
      <PageHeader title="Participants" description="Profiles of people in your conversations. Used for question generation and speaker matching." />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="space-y-3">
          <ErrorBox message={error} />
          {items.length === 0 && <Empty>No participants yet.</Empty>}
          {items.map((p) => (
            <Card key={p.id} className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-medium">{p.name}</h2>
                <p className="text-sm text-slate-600">{p.role}</p>
                {p.bio && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{p.bio}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" onClick={() => edit(p)}>
                  Edit
                </Button>
                <Button variant="ghost" onClick={() => remove(p.id)}>
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </section>

        <Card>
          <form onSubmit={save} className="space-y-4">
            <h2 className="font-medium">{editingId ? "Edit participant" : "New participant"}</h2>
            <Field label="Name">
              <Input value={draft.name} onChange={set("name")} required />
            </Field>
            <Field label="Role">
              <Input value={draft.role} onChange={set("role")} placeholder="Candidate, host, customer..." required />
            </Field>
            <Field label="Email">
              <Input type="email" value={draft.email} onChange={set("email")} />
            </Field>
            <Field label="LinkedIn URL">
              <Input type="url" value={draft.linkedinUrl} onChange={set("linkedinUrl")} />
            </Field>
            <Field label="Bio / profile" hint="Paste a CV summary. Used to generate tailored questions.">
              <Textarea value={draft.bio} onChange={set("bio")} />
            </Field>
            <Field label="Notes">
              <Textarea value={draft.notes} onChange={set("notes")} />
            </Field>
            <div className="flex justify-end gap-2">
              {editingId && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEditingId(null);
                    setDraft(emptyDraft);
                  }}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit">{editingId ? "Save changes" : "Add participant"}</Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
