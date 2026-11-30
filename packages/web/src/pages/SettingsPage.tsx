import { useEffect, useState } from "react";
import { get } from "../api";
import { useAuth } from "../auth";
import { Badge, Card, ErrorBox, PageHeader, errorMessage } from "../ui";

interface LLMStatus {
  configured: boolean;
  provider: string;
  model: string | null;
}

export function SettingsPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<LLMStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    get<LLMStatus>("/llm/status")
      .then(setStatus)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  return (
    <>
      <PageHeader title="Settings" description="Account and analysis backend." />
      <ErrorBox message={error} />
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-medium">Account</h2>
          <dl className="space-y-1 text-sm">
            <div>
              <dt className="inline text-slate-500">Name: </dt>
              <dd className="inline">{user?.name}</dd>
            </div>
            <div>
              <dt className="inline text-slate-500">Email: </dt>
              <dd className="inline">{user?.email}</dd>
            </div>
          </dl>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-medium">LLM backend</h2>
          {status ? (
            <>
              <div className="flex gap-2">
                <Badge tone={status.configured ? "green" : "amber"}>{status.configured ? "configured" : "not configured"}</Badge>
                <Badge>{status.provider}</Badge>
                {status.model && <Badge>{status.model}</Badge>}
              </div>
              <p className="text-sm text-slate-600">
                The backend is chosen on the server with <code className="rounded bg-slate-100 px-1">LLM_PROVIDER</code> in
                your <code className="rounded bg-slate-100 px-1">.env</code>. Keys are never sent to the browser.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">Checking...</p>
          )}
        </Card>
      </div>
    </>
  );
}
