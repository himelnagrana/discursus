import type { Conversation } from "@discursus/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { get } from "../api";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, errorMessage } from "../ui";

export function ConversationsPage() {
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    get<Conversation[]>("/conversations")
      .then(setItems)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  return (
    <>
      <PageHeader
        title="Conversations"
        description="Interviews and conversations you have captured, imported or are preparing."
        actions={
          <>
            <Link to="/conversations/import">
              <Button variant="secondary">Import transcript</Button>
            </Link>
            <Link to="/conversations/new">
              <Button>New conversation</Button>
            </Link>
          </>
        }
      />
      <ErrorBox message={error} />

      {items === null && !error && <p className="text-sm text-slate-500">Loading...</p>}
      {items && items.length === 0 && (
        <Empty>No conversations yet. Create one step by step or import a transcript from another tool.</Empty>
      )}

      {items && items.length > 0 && (
        <div className="grid gap-3">
          {items.map((c) => (
            <Link key={c.id} to={`/conversations/${c.id}`}>
              <Card className="transition hover:ring-slate-400">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-medium">{c.title}</h2>
                    {c.purpose && <p className="mt-0.5 line-clamp-1 text-sm text-slate-600">{c.purpose}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Badge tone="blue">{c.type}</Badge>
                    <Badge tone={c.source === "import" ? "amber" : "slate"}>{c.source}</Badge>
                    <Badge tone={c.status === "completed" ? "green" : "slate"}>{c.status}</Badge>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">Updated {new Date(c.updatedAt).toLocaleString()}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
