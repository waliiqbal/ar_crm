"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Plus, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, TableToolbar } from "@/components/app/data-table";
import { SidePanel } from "@/components/app/side-panel";
import { EmptyState, Field, Panel, StatusPill } from "@/components/app/ui";
import { apiFetch } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import type { CampusRow, UserRow } from "./types";

const STAFF_ROLES: Role[] = ["super_admin", "campus_manager", "admin", "accountant", "instructor"];

const ROLE_HELP: Record<string, string> = {
  super_admin: "Everything, all campuses",
  campus_manager: "Own campus dashboard, tasks, finance entries",
  admin: "Enquiries, registration, fees, daily report",
  accountant: "Bank checks, cash book, expenses, salary",
  instructor: "Class attendance, marks, progress reports",
};

type Form = {
  name: string;
  email: string;
  phone: string;
  password: string;
  roles: Role[];
  campusId: string | null;
  active: boolean;
};

const EMPTY: Form = { name: "", email: "", phone: "", password: "", roles: [], campusId: null, active: true };

export function UsersTab({
  users,
  campuses,
  addOpen,
  onAddClose,
  onAdd,
}: {
  users: UserRow[];
  campuses: CampusRow[];
  addOpen: boolean;
  onAddClose: () => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [campusFilter, setCampusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const open = addOpen || editing !== null;
  const campusName = useMemo(() => new Map(campuses.map((c) => [c.id, c.name])), [campuses]);
  const onlySuperAdmin = form.roles.length > 0 && form.roles.every((r) => r === "super_admin");

  useEffect(() => {
    if (addOpen) {
      setForm(EMPTY);
      setError("");
    }
  }, [addOpen]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        (!q || u.name.toLowerCase().includes(q) || u.email.includes(q) || u.phone.includes(q)) &&
        (campusFilter === "all" || (campusFilter === "none" ? !u.campusId : u.campusId === campusFilter)) &&
        (roleFilter === "all" || u.roles.includes(roleFilter as Role)),
    );
  }, [users, search, campusFilter, roleFilter]);

  function openEdit(u: UserRow) {
    setEditing(u);
    setForm({ name: u.name, email: u.email, phone: u.phone, password: "", roles: u.roles, campusId: u.campusId, active: u.active });
    setError("");
    setNewPassword("");
  }

  function close() {
    setEditing(null);
    onAddClose();
  }

  function toggleRole(role: Role, on: boolean) {
    setForm((f) => ({ ...f, roles: on ? [...f.roles, role] : f.roles.filter((r) => r !== role) }));
  }

  async function save() {
    setSaving(true);
    setError("");
    const body = { ...form, campusId: onlySuperAdmin ? null : form.campusId };
    try {
      if (editing) {
        const { password: _unused, ...rest } = body;
        void _unused;
        await apiFetch(`/api/users/${editing.id}`, { method: "PATCH", body: rest });
        toast.success("User updated");
      } else {
        await apiFetch("/api/users", { body });
        toast.success(`${form.name} can now log in`);
      }
      close();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword() {
    if (!editing) return;
    try {
      await apiFetch(`/api/users/${editing.id}/password`, { body: { password: newPassword } });
      toast.success(`Password changed for ${editing.name}`);
      setNewPassword("");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <Panel>
        <TableToolbar search={search} onSearch={setSearch} placeholder="Search by name, email or phone">
          <Select value={campusFilter} onValueChange={setCampusFilter}>
            <SelectTrigger className="w-44" aria-label="Filter by campus">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All campuses</SelectItem>
              <SelectItem value="none">No campus (Super Admin)</SelectItem>
              {campuses.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-44" aria-label="Filter by role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              {STAFF_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TableToolbar>
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={openEdit}
          columns={[
            {
              header: "Name",
              cell: (u) => (
                <div className="min-w-0">
                  <p className="truncate font-medium">{u.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                </div>
              ),
            },
            {
              header: "Campus",
              hideOnMobile: true,
              cell: (u) => (u.campusId ? campusName.get(u.campusId) : "All campuses"),
            },
            { header: "Role", cell: (u) => u.roles.map((r) => ROLE_LABELS[r]).join(", ") },
            {
              header: "Last login",
              hideOnMobile: true,
              cell: (u) => <span className="text-muted-foreground">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</span>,
            },
            {
              header: "Status",
              className: "w-28",
              hideOnMobile: true,
              cell: (u) => <StatusPill color={u.active ? "green" : "grey"}>{u.active ? "Active" : "Switched off"}</StatusPill>,
            },
          ]}
          empty={
            <EmptyState
              icon={UserCog}
              title="No users found"
              description="Try a different search or filter, or add a new user."
              action={
                <Button onClick={onAdd}>
                  <Plus className="size-4" /> Add User
                </Button>
              }
            />
          }
        />
      </Panel>

      <SidePanel
        open={open}
        onOpenChange={(o) => !o && close()}
        title={editing ? editing.name : "Add User"}
        description={editing ? "Change roles, campus or switch the login off." : "Give a staff member a login."}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {editing ? "Save Changes" : "Add User"}
            </Button>
          </>
        }
      >
        <div className="space-y-6">
          <div className="space-y-4">
            <Field label="Full name" htmlFor="u-name" required>
              <Input id="u-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ayesha Siddiqui" />
            </Field>
            <Field label="Email (used to log in)" htmlFor="u-email" required>
              <Input id="u-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="ayesha@araerospace.pk" />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Phone" htmlFor="u-phone">
                <Input id="u-phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0300 1234567" />
              </Field>
              {!editing && (
                <Field label="Password" htmlFor="u-pass" required hint="At least 6 characters">
                  <Input id="u-pass" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </Field>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium">
              Roles<span className="ml-0.5 text-red-600">*</span>
              <span className="ml-2 font-normal text-muted-foreground">One person can hold more than one role.</span>
            </p>
            <div className="space-y-2">
              {STAFF_ROLES.map((r) => (
                <label key={r} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-muted/50">
                  <Checkbox className="mt-0.5" checked={form.roles.includes(r)} onCheckedChange={(v) => toggleRole(r, v === true)} />
                  <span>
                    <span className="block text-sm font-medium">{ROLE_LABELS[r]}</span>
                    <span className="block text-xs text-muted-foreground">{ROLE_HELP[r]}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {!onlySuperAdmin && (
            <Field label="Campus" required hint="This person only sees records of this campus.">
              <Select value={form.campusId ?? ""} onValueChange={(v) => setForm({ ...form, campusId: v })}>
                <SelectTrigger className="w-full" aria-label="Campus">
                  <SelectValue placeholder="Pick a campus" />
                </SelectTrigger>
                <SelectContent>
                  {campuses
                    .filter((c) => c.active || c.id === form.campusId)
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {editing && (
            <label className="flex items-center justify-between rounded-xl border p-4">
              <span>
                <span className="block font-medium">Login is on</span>
                <span className="block text-sm text-muted-foreground">Switch off when someone leaves. Their records stay.</span>
              </span>
              <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
            </label>
          )}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}

          {editing && (
            <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
              <div className="flex items-center gap-2 font-medium">
                <KeyRound className="size-4" /> Reset password
              </div>
              <div className="flex gap-2">
                <Input
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  aria-label="New password"
                />
                <Button variant="outline" onClick={resetPassword} disabled={newPassword.length < 6}>
                  Reset
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Tell the person their new password in person or by phone.</p>
            </div>
          )}
        </div>
      </SidePanel>
    </>
  );
}
