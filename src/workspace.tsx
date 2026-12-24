import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Badge } from "@astryxdesign/core/Badge";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import {
  ArrowRight,
  ArrowUpRight,
  FileText,
  Layers,
  Search,
  type LucideIcon,
} from "lucide-react";
import { api, date, link, message, type FormRow } from "./client";
import { CopyRow } from "./components";

export function NewWorkspace({
  org,
  projectOrg,
  close,
}: {
  org: boolean;
  projectOrg: string;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const title = org ? "New organization" : "New project";
  return (
    <Dialog
      isOpen
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
      width={440}
    >
      <div className="modal-body stack">
        <DialogHeader title={title} onOpenChange={busy ? undefined : close} />
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const name = String(
              new FormData(e.currentTarget).get("name"),
            ).trim();
            if (!name) return fail("Enter a name.");
            setBusy(true);
            try {
              const { id } = await api<{ id: string }>(
                org
                  ? "/organizations"
                  : "/organizations/" + projectOrg + "/projects",
                "POST",
                { name },
              );
              location.replace("/app?project=" + encodeURIComponent(id));
            } catch (e) {
              fail(message(e));
              setBusy(false);
            }
          }}
        >
          <label>
            {org ? "Organization name" : "Project name"}
            <input autoFocus required name="name" maxLength={80} />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="row end">
            <Button label="Cancel" isDisabled={busy} onClick={close} />
            <Button
              className="cta"
              variant="primary"
              type="submit"
              isLoading={busy}
              label={org ? "Create organization" : "Create project"}
            />
          </div>
        </form>
      </div>
    </Dialog>
  );
}

export function QuickFind({
  nav,
  rows,
  navigate,
  edit,
  close,
}: {
  nav: { name: string; icon: LucideIcon }[];
  rows: FormRow[];
  navigate: (tab: string) => void;
  edit: (id: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const options = [
    ...nav.map((n) => ({
      ...n,
      id: n.name,
      run: () => navigate(n.name),
      kind: "Page",
    })),
    ...rows.map((f) => ({
      name: f.name,
      id: f.id,
      run: () => edit(f.id),
      icon: FileText,
      kind: "Form",
    })),
  ].filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Dialog
      isOpen
      onOpenChange={(value) => {
        if (!value) close();
      }}
      width={520}
      aria-label="Quick search"
    >
      <div className="modal-body stack">
        <div className="search">
          <Search />
          <input
            autoFocus
            type="search"
            aria-label="Search workspace"
            placeholder="Find a page or recent form"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                options.length
              ) {
                e.preventDefault();
                e.stopPropagation();
                close();
                options[0].run();
              }
            }}
          />
          <button onClick={close} className="icon" aria-label="Close search">
            Esc
          </button>
        </div>
        <div className="results">
          {options.map((o) => (
            <button
              key={o.id}
              onClick={() => {
                close();
                o.run();
              }}
            >
              <o.icon />
              <span className="grow">{o.name}</span>
              <small>{o.kind}</small>
            </button>
          ))}
          {!options.length && <p role="status">No results for that search.</p>}
        </div>
      </div>
    </Dialog>
  );
}

export function FormLibrary({
  rows,
  manager,
  busy,
  create,
  edit,
}: {
  rows: FormRow[];
  manager: boolean;
  busy: boolean;
  create: () => void;
  edit: (id: string) => void;
}) {
  const [query, find] = useState(""),
    [status, filter] = useState("");
  if (!rows.length)
    return busy ? (
      <div role="status" aria-label="Loading forms" className="panel stack">
        <Skeleton width="35%" height={26} />
        <Skeleton height={72} />
        <Skeleton height={72} />
      </div>
    ) : (
      <div className="panel empty">
        <span className="tile">
          <Layers />
        </span>
        <h2>No forms yet</h2>
        <p>
          {manager
            ? "Publish a hosted form or connect one you already have."
            : "Forms will appear here when your team creates them."}
        </p>
        {manager && (
          <Button
            label="Create your first form"
            endContent={<ArrowRight />}
            onClick={create}
          />
        )}
      </div>
    );
  const shown = rows.filter(
    (f) =>
      (!status || status === f.status) &&
      f.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="library" aria-label="Project forms">
      <div className="toolbar">
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label="Find a form"
            placeholder="Find a form"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
        </div>
        <select
          aria-label="Form status"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All statuses</option>
          {Array.from(new Set(rows.map((f) => f.status))).map((s) => (
            <option value={s} key={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <small role="status">
          {shown.length} of {rows.length} {rows.length === 50 ? "recent " : ""}
          {rows.length === 1 ? "form" : "forms"}
        </small>
      </div>
      <div className="cards">
        {shown.map((f) => (
          <article className="panel stack" key={f.id}>
            <div className="row">
              <span className="tile">
                <FileText />
              </span>
              <span className="grow" />
              <Badge
                variant={
                  f.status === "active"
                    ? "success"
                    : f.status === "archived"
                      ? "warning"
                      : "neutral"
                }
                label={
                  f.status === "active"
                    ? "Published"
                    : f.status[0].toUpperCase() + f.status.slice(1)
                }
              />
            </div>
            <h3>{f.name}</h3>
            <small>Created {date(f.created)}</small>
            {manager && (
              <>
                <CopyRow label="Endpoint" value={link(f)} />
                <Button
                  label="Open studio"
                  endContent={<ArrowUpRight />}
                  onClick={() => edit(f.id)}
                />
              </>
            )}
          </article>
        ))}
      </div>
      {!shown.length && (
        <div className="panel empty">
          <h2>No matching forms</h2>
          <Button
            label="Clear filters"
            onClick={() => {
              find("");
              filter("");
            }}
          />
        </div>
      )}
    </section>
  );
}
