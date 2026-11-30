import { AuthResponse, LoginInput, RegisterInput } from "@discursus/shared";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { post } from "../api";
import { useAuth } from "../auth";
import { Button, Card, ErrorBox, Field, Input, errorMessage } from "../ui";

const GOOGLE_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in is not configured on this server.",
  email_not_verified: "Your Google email is not verified.",
  bad_state: "Sign-in session expired. Please try again.",
  missing_code: "Google did not return a code. Please try again.",
  access_denied: "Google sign-in was cancelled.",
};

function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight">Discursus</h1>
          <p className="mt-1 text-sm text-slate-600">{title}</p>
        </div>
        <Card>{children}</Card>
        <div className="text-center text-sm text-slate-600">{footer}</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    params.get("error") ? (GOOGLE_ERRORS[params.get("error")!] ?? "Sign-in failed") : null,
  );
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const input = LoginInput.safeParse({ email, password });
    if (!input.success) return setError(input.error.issues[0].message);

    setBusy(true);
    try {
      const res = await post<AuthResponse>("/auth/login", input.data);
      await login(res.token);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Sign in to continue"
      footer={
        <>
          No account?{" "}
          <Link to="/register" className="font-medium text-slate-900 underline">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox message={error} />
        <Field label="Email">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </Button>
      </form>
      <div className="my-5 flex items-center gap-3 text-xs uppercase text-slate-400">
        <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
      </div>
      {/* Full-page navigation: the API performs the OAuth redirect dance itself. */}
      <a
        href="/api/auth/google"
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-white px-3 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50"
      >
        Continue with Google
      </a>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const input = RegisterInput.safeParse({ name, email, password });
    if (!input.success) return setError(input.error.issues[0].message);

    setBusy(true);
    try {
      const res = await post<AuthResponse>("/auth/register", input.data);
      await login(res.token);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      footer={
        <>
          Already registered?{" "}
          <Link to="/login" className="font-medium text-slate-900 underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBox message={error} />
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Email">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Creating..." : "Create account"}
        </Button>
      </form>
    </AuthShell>
  );
}

/** Landing page for Google SSO. The API puts the session token in the URL fragment. */
export function AuthCallbackPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  // StrictMode runs effects twice. The token is removed from the URL on the first run,
  // so the second run must not treat that as a failure.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // Remove the token from the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);

    if (!token) {
      setError("No session token received");
      return;
    }
    login(token)
      .then(() => navigate("/", { replace: true }))
      .catch((err) => setError(errorMessage(err)));
  }, [login, navigate]);

  return (
    <AuthShell title="Signing you in..." footer={<Link to="/login" className="underline">Back to sign in</Link>}>
      <ErrorBox message={error} />
      {!error && <p className="text-sm text-slate-500">One moment.</p>}
    </AuthShell>
  );
}
