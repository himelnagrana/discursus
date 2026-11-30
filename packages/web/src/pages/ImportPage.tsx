import { ConversationType, ImportTranscriptInput, type Conversation } from "@discursus/shared";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { post } from "../api";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Select, Textarea, errorMessage } from "../ui";

const SOURCE_TOOLS = ["Gemini notes", "Google Meet", "Otter", "Zoom", "Microsoft Teams", "Slack", "Other"];

interface ImportResponse {
  conversation: Conversation;
  messageCount: number;
  speakers: string[];
}

export function ImportPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [type, setType] = useState<ConversationType>("meeting");
  const [sourceTool, setSourceTool] = useState(SOURCE_TOOLS[0]);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ""));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const input = ImportTranscriptInput.safeParse({ title, purpose, type, sourceTool, format: "auto", text });
    if (!input.success) return setError(input.error.issues[0].message);

    setBusy(true);
    try {
      const res = await post<ImportResponse>("/conversations/import", input.data);
      navigate(`/conversations/${res.conversation.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Import transcript"
        description="Paste or upload a transcript exported from another tool. Lines are split by speaker automatically."
      />
      <Card>
        <form onSubmit={onSubmit} className="space-y-5">
          <ErrorBox message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </Field>
            <Field label="Source tool">
              <Select value={sourceTool} onChange={(e) => setSourceTool(e.target.value)}>
                {SOURCE_TOOLS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Type">
              <Select value={type} onChange={(e) => setType(e.target.value as ConversationType)}>
                {ConversationType.options.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Upload file" hint={fileName ? `Loaded ${fileName}` : "Plain text, Markdown, JSON, VTT or SRT"}>
              <input
                type="file"
                accept=".txt,.md,.json,.vtt,.srt,text/plain,application/json"
                onChange={onFile}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-white"
              />
            </Field>
          </div>
          <Field label="Purpose" hint="Optional. Helps the LLM analyse the right things.">
            <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </Field>
          <Field label="Transcript">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-h-[280px] font-mono text-xs"
              placeholder={"Alice: Thanks for joining.\n[00:00:12] Bob: Happy to be here.\nAlice (00:00:20): Let's start."}
              required
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Importing..." : "Import"}
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
