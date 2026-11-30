"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Copy, Eye, KeyRound, Loader2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataTable, TableToolbar } from "@/components/app/data-table";
import { SidePanel } from "@/components/app/side-panel";
import { EmptyState, Field, Panel, StatusPill } from "@/components/app/ui";
import { apiFetch } from "@/lib/api-client";
import type { CampusRow } from "./types";

type Form = { name: string; city: string; code: string; note: string; active: boolean };
const EMPTY: Form = { name: "", city: "", code: "", note: "", active: true };

export function CampusesTab({
  campuses,
  addOpen,
  onAddClose,
  onAdd,
}: {
  campuses: CampusRow[];
  addOpen: boolean;
  onAddClose: () => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CampusRow | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [apiKey, setApiKey] = useState<string | null>(null);

  const open = addOpen || editing !== null;

  useEffect(() => {
    if (addOpen) {
      setForm(EMPTY);
      setError("");
    }
  }, [addOpen]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? campuses.filter((c) => [c.name, c.city, c.code].some((v) => v.toLowerCase().includes(q)))
      : campuses;
  }, [campuses, search]);

  function openEdit(c: CampusRow) {
    setEditing(c);
    setForm({ name: c.name, city: c.city, code: c.code, note: c.note, active: c.active });
    setError("");
    setApiKey(null);
  }

  function close() {
    setEditing(null);
    onAddClose();
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      if (editing) {
        await apiFetch(`/api/campuses/${editing.id}`, { method: "PATCH", body: form });
        toast.success("Campus updated");
      } else {
        await apiFetch("/api/campuses", { body: form });
        toast.success(`${form.name} campus added`);
      }
      close();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function loadKey(regenerate: boolean) {
    if (!editing) return;
    if (regenerate && !confirm("Make a new key? The attendance machine will stop sending until it gets the new key.")) return;
    try {
      const res = await apiFetch<{ apiKey: string }>(`/api/campuses/${editing.id}/api-key`, {
        method: regenerate ? "POST" : "GET",
      });
      setApiKey(res.apiKey);
      if (regenerate) toast.success("New machine key made");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <Panel>
        <TableToolbar search={search} onSearch={setSearch} placeholder="Search by name, city or code" />
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={openEdit}
          columns={[
            {
              header: "Campus",
              cell: (r) => (
                <div>
                  <p className="font-medium">{r.name}</p>
                  {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                </div>
              ),
            },
            { header: "City", cell: (r) => r.city, hideOnMobile: true },
            { header: "Code", cell: (r) => <span className="font-mono font-medium">{r.code}</span>, className: "w-24" },
            { header: "Staff", cell: (r) => r.staff, hideOnMobile: true, className: "w-24" },
            {
              header: "Status",
              className: "w-28",
              cell: (r) => <StatusPill color={r.active ? "green" : "grey"}>{r.active ? "Active" : "Closed"}</StatusPill>,
            },
          ]}
          empty={
            <EmptyState
              icon={Building2}
              title={search ? "No campus matches your search" : "No campuses yet"}
              description={search ? "Try a different name or code." : "Add your first campus to get started."}
              action={
                !search && (
                  <Button onClick={onAdd}>
                    <Plus className="size-4" /> Add Campus
                  </Button>
                )
              }
            />
          }
        />
      </Panel>

      <SidePanel
        open={open}
        onOpenChange={(o) => !o && close()}
        title={editing ? editing.name : "Add Campus"}
        description={editing ? "Change campus details." : "A new campus can be used right away."}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {editing ? "Save Changes" : "Add Campus"}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Field label="Campus name" htmlFor="c-name" required>
            <Input id="c-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Karachi" />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="City" htmlFor="c-city" required>
              <Input id="c-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Karachi" />
            </Field>
            <Field label="Code" htmlFor="c-code" required hint="Used in roll and receipt numbers">
              <Input
                id="c-code"
                value={form.code}
                maxLength={5}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="KHI"
              />
            </Field>
          </div>
          <Field label="Note" htmlFor="c-note">
            <Input id="c-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Head office" />
          </Field>
          {editing && (
            <label className="flex items-center justify-between rounded-xl border p-4">
              <span>
                <span className="block font-medium">Campus is open</span>
                <span className="block text-sm text-muted-foreground">Staff of a closed campus cannot log in.</span>
              </span>
              <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
            </label>
          )}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}

          {editing && (
            <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
              <div className="flex items-center gap-2 font-medium">
                <KeyRound className="size-4" /> Attendance machine key
              </div>
              <p className="text-sm text-muted-foreground">
                The campus attendance machine or sync app uses this key to send check-ins.
              </p>
              {apiKey ? (
                <div className="flex gap-2">
                  <Input readOnly value={apiKey} className="font-mono text-xs" />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Copy key"
                    onClick={() => navigator.clipboard.writeText(apiKey).then(() => toast.success("Key copied"))}
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {!apiKey && (
                  <Button variant="outline" size="sm" onClick={() => loadKey(false)}>
                    <Eye className="size-4" /> Show Key
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => loadKey(true)}>
                  <RefreshCw className="size-4" /> Make New Key
                </Button>
              </div>
            </div>
          )}
        </div>
      </SidePanel>
    </>
  );
}
