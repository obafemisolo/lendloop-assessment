"use client";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { GenericId } from "convex/values";
import { categories } from "../lib/domain";
import { useEffect, useState, type FormEvent } from "react";
type Tool = {
  id: GenericId<"tools">;
  name: string;
  category: string;
  condition: string;
  description: string;
  mine: boolean;
  ownerName: string;
  trusted: boolean;
  available: boolean;
};
type Loan = {
  id: GenericId<"loans">;
  toolName: string;
  lenderName: string;
  borrowerName: string;
  start: string;
  end: string;
  status: string;
  mine: boolean;
  incoming: boolean;
  activity: { kind: string; status: string; time: number }[];
};
type Profile = {
  id: GenericId<"users">;
  displayName: string;
  role: string;
  trusted: boolean;
};
const initial = {
  name: "",
  category: "Power tools",
  condition: "",
  description: "",
};
function ToolEditor({ tool, onDone }: { tool?: Tool; onDone: () => void }) {
  const save = useMutation(api.lend.saveTool);
  const [fields, set] = useState(
    tool
      ? {
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
        }
      : initial,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await save({ ...fields, ...(tool ? { id: tool.id } : {}) });
      onDone();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : "Unable to save"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="panel">
      <h2>{tool ? "Edit tool" : "List a tool"}</h2>
      <label>
        Name
        <input
          required
          maxLength={80}
          value={fields.name}
          onChange={(e) => set({ ...fields, name: e.target.value })}
        />
      </label>
      <label>
        Category
        <select
          value={fields.category}
          onChange={(e) => set({ ...fields, category: e.target.value })}
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Condition
        <input
          required
          maxLength={80}
          value={fields.condition}
          onChange={(e) => set({ ...fields, condition: e.target.value })}
        />
      </label>
      <label>
        Description
        <textarea
          required
          maxLength={300}
          value={fields.description}
          onChange={(e) => set({ ...fields, description: e.target.value })}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy}>{busy ? "Saving…" : "Save listing"}</button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function Borrow({ tool, onDone }: { tool: Tool; onDone: () => void }) {
  const request = useMutation(api.lend.requestTool),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await request({ toolId: tool.id, start, end });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to request");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel" onSubmit={submit}>
      <h2>Borrow {tool.name}</h2>
      <label>
        From
        <input
          type="date"
          required
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label>
        To
        <input
          type="date"
          required
          min={start}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy}>Request tool</button>
        <button type="button" className="secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
function Admin() {
  const lenders = useQuery(api.lend.lenders, {}) as
    { id: GenericId<"users">; name: string; trusted: boolean }[] | undefined;
  const mark = useMutation(api.lend.setTrusted);
  const [error, setError] = useState("");
  return (
    <section>
      <h2>Admin · lender trust</h2>
      {error && <p role="alert">{error}</p>}
      {lenders?.map((l) => (
        <div className="row" key={l.id}>
          <span>
            {l.name} {l.trusted && "· Trusted lender"}
          </span>
          <button
            className="secondary"
            onClick={() =>
              void mark({ id: l.id, trusted: !l.trusted }).catch((e) =>
                setError(e.message),
              )
            }
          >
            {l.trusted ? "Remove trust" : "Mark trusted"}
          </button>
        </div>
      ))}
    </section>
  );
}
function Dashboard({ profile }: { profile: Profile }) {
  const tools = useQuery(api.lend.board, {}) as Tool[] | undefined;
  const loans = useQuery(api.lend.loans, {}) as Loan[] | undefined;
  const remove = useMutation(api.lend.removeTool),
    transition = useMutation(api.lend.transition);
  const [tab, setTab] = useState("Browse"),
    [category, setCategory] = useState("All"),
    [edit, setEdit] = useState<Tool | null | undefined>(undefined),
    [selected, setSelected] = useState<Tool | null>(null),
    [error, setError] = useState("");
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    }
  };
  const list = tools?.filter(
    (t) =>
      (tab !== "My listings" || t.mine) &&
      (category === "All" || t.category === category),
  );
  return (
    <>
      <header className="top">
        <div>
          <div className="logo">LendLoop</div>
          <small>Welcome, {profile.displayName}</small>
        </div>
        <UserButton />
      </header>
      <nav className="tabs" aria-label="Workspace views">
        {[
          "Browse",
          "My listings",
          "My requests",
          "Incoming requests",
          ...(profile.role === "admin" ? ["All loans", "Admin"] : []),
        ].map((v) => (
          <button
            className={tab === v ? "active" : "secondary"}
            onClick={() => {
              setTab(v);
              setEdit(undefined);
              setSelected(null);
            }}
            key={v}
          >
            {v}
          </button>
        ))}
      </nav>
      {error && (
        <p className="message" role="alert">
          {error}
        </p>
      )}
      {(tab === "Browse" || tab === "My listings") && (
        <>
          <div className="heading">
            <h1>
              {tab === "Browse" ? "Find your next tool" : "Your listings"}
            </h1>
            <button onClick={() => setEdit(null)}>＋ List tool</button>
          </div>
          <label className="filter">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option>All</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {edit !== undefined && (
            <ToolEditor
              tool={edit ?? undefined}
              onDone={() => setEdit(undefined)}
            />
          )}{" "}
          {selected && (
            <Borrow tool={selected} onDone={() => setSelected(null)} />
          )}
          <div className="grid">
            {list?.map((t) => (
              <article className="card" key={t.id}>
                <span className="badge">{t.category}</span>
                <h2>{t.name}</h2>
                <p>{t.description}</p>
                <p className="muted">
                  {t.condition} · {t.ownerName}{" "}
                  {t.trusted && "✓ Trusted lender"}
                </p>
                <span className={t.available ? "status good" : "status"}>
                  {t.available ? "Available now" : "On loan"}
                </span>
                <div className="actions">
                  {t.mine ? (
                    <button className="secondary" onClick={() => setEdit(t)}>
                      Edit
                    </button>
                  ) : (
                    <button onClick={() => setSelected(t)}>Borrow</button>
                  )}
                  {(t.mine || profile.role === "admin") && (
                    <button
                      className="secondary"
                      onClick={() => void act(() => remove({ id: t.id }))}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {!list ? "Loading…" : list.length === 0 && <p>No tools here yet.</p>}
        </>
      )}
      {["My requests", "Incoming requests", "All loans"].includes(tab) && (
        <section>
          <h1>{tab}</h1>
          {loans
            ?.filter(
              (l) =>
                tab === "All loans" ||
                (tab === "My requests" && l.mine) ||
                (tab === "Incoming requests" && l.incoming),
            )
            .map((l) => (
              <article className="card loan" key={l.id}>
                <span className="badge">{l.status}</span>
                <h2>{l.toolName}</h2>
                <p>
                  {l.start} → {l.end}
                </p>
                <p>
                  {l.mine
                    ? "Lender: " + l.lenderName
                    : "Borrower: " + l.borrowerName}
                </p>
                {l.incoming && (
                  <div className="actions">
                    {l.status === "requested" && (
                      <>
                        <button
                          onClick={() =>
                            void act(() =>
                              transition({ id: l.id, next: "approved" }),
                            )
                          }
                        >
                          Approve
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            void act(() =>
                              transition({ id: l.id, next: "declined" }),
                            )
                          }
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {l.status === "approved" && (
                      <button
                        onClick={() =>
                          void act(() =>
                            transition({ id: l.id, next: "returned" }),
                          )
                        }
                      >
                        Mark returned
                      </button>
                    )}
                  </div>
                )}
                <details>
                  <summary>Automation activity</summary>
                  {l.activity.map((a, i) => (
                    <p key={i}>
                      {a.kind} · {a.status} ·{" "}
                      {new Date(a.time).toLocaleString()}
                    </p>
                  ))}
                </details>
              </article>
            ))}
          {!loans && "Loading…"}
        </section>
      )}
      {tab === "Admin" && profile.role === "admin" && <Admin />}
    </>
  );
}
export default function Page() {
  const auth = useConvexAuth();
  const profile = useQuery(api.lend.me, {}) as Profile | null | undefined;
  const tools = useQuery(api.lend.publicTools, {}) as
    { name: string; category: string }[] | undefined;
  const init = useMutation(api.lend.initialize);
  const [initError, setInitError] = useState("");
  useEffect(() => {
    if (auth.isAuthenticated && profile === null) {
      void init({}).catch((e) => setInitError(e.message));
    }
  }, [auth.isAuthenticated, profile, init]);
  if (auth.isAuthenticated && profile)
    return (
      <main className="shell">
        <Dashboard profile={profile} />
      </main>
    );
  return (
    <main className="shell">
      <header className="top">
        <div className="logo">LendLoop</div>
        <SignInButton mode="modal">
          <button>Sign in</button>
        </SignInButton>
      </header>
      <section className="hero">
        <span className="eyebrow">
          A little less buying. A little more sharing.
        </span>
        <h1>
          Borrow what you need.
          <br />
          Lend what you don’t.
        </h1>
        <p>Find tools your neighbors are happy to share.</p>
        <SignInButton mode="modal">
          <button>Sign in to lend or borrow</button>
        </SignInButton>
      </section>
      {initError && <p role="alert">{initError}</p>}
      {auth.isAuthenticated && <p>Setting up your profile…</p>}
      <section>
        <h2>Available tools nearby</h2>
        <div className="grid">
          {tools?.map((t, i) => (
            <article className="card" key={i}>
              <span className="badge">{t.category}</span>
              <h2>{t.name}</h2>
            </article>
          ))}
        </div>
        {!tools
          ? "Loading tools…"
          : tools.length === 0 && (
              <p>
                Nothing listed yet. Be the first neighbor to lend something.
              </p>
            )}
      </section>
    </main>
  );
}
