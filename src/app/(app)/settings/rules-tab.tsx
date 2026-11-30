"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plane, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormSection, Panel } from "@/components/app/ui";
import { apiFetch } from "@/lib/api-client";
import { toPaisa, toRupees } from "@/lib/format";
import type { RulesData } from "./types";

type NumKey = {
  [K in keyof RulesData]: RulesData[K] extends number ? K : never;
}[keyof RulesData];

export function RulesTab({ settings }: { settings: RulesData }) {
  const router = useRouter();
  const [form, setForm] = useState({ ...settings, expenseLimitRupees: String(toRupees(settings.expenseApprovalLimit)) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const num = (key: NumKey) => ({
    type: "number" as const,
    inputMode: "decimal" as const,
    value: String(form[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.valueAsNumber || 0 }),
  });

  function onLogo(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please pick an image file");
    if (file.size > 200 * 1024) return toast.error("Logo is too large. Please use an image under 200 KB.");
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, logoUrl: String(reader.result) }));
    reader.readAsDataURL(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const { expenseLimitRupees, ...rest } = form;
    try {
      await apiFetch("/api/settings", {
        method: "PUT",
        body: { ...rest, expenseApprovalLimit: toPaisa(expenseLimitRupees) },
      });
      toast.success("Rules saved");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="p-5 sm:p-8">
      <form onSubmit={save} className="space-y-10" noValidate>
        <FormSection title="Institute" description="Shown on the menu and on receipts.">
          <Field label="Institute name" htmlFor="s-name" required>
            <Input id="s-name" value={form.instituteName} onChange={(e) => setForm({ ...form, instituteName: e.target.value })} />
          </Field>
          <Field label="Logo" hint="PNG or JPG, under 200 KB">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center overflow-hidden rounded-xl border bg-muted">
                {form.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.logoUrl} alt="Logo" className="size-full object-contain" />
                ) : (
                  <Plane className="size-5 text-muted-foreground" />
                )}
              </div>
              <Button type="button" variant="outline" asChild>
                <label className="cursor-pointer">
                  <Upload className="size-4" /> Upload
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
                </label>
              </Button>
              {form.logoUrl && (
                <Button type="button" variant="ghost" onClick={() => setForm({ ...form, logoUrl: "" })}>
                  <X className="size-4" /> Remove
                </Button>
              )}
            </div>
          </Field>
        </FormSection>

        <FormSection title="Fees and discounts">
          <Field label="Staff discount limit (%)" htmlFor="s-disc" required hint="Above this, Super Admin must approve.">
            <Input id="s-disc" min={0} max={100} {...num("discountLimitPct")} />
          </Field>
          <Field label="Fee due day of the month" htmlFor="s-due" required hint="Fees are overdue after this day.">
            <Input id="s-due" min={1} max={28} {...num("feeDueDay")} />
          </Field>
          <Field label="Expense approval limit (PKR)" htmlFor="s-exp" required hint="Expenses above this need Super Admin approval.">
            <Input
              id="s-exp"
              inputMode="numeric"
              value={form.expenseLimitRupees}
              onChange={(e) => setForm({ ...form, expenseLimitRupees: e.target.value.replace(/[^\d.]/g, "") })}
            />
          </Field>
        </FormSection>

        <FormSection title="Student attendance">
          <Field label="Class start time" htmlFor="s-cst" required>
            <Input id="s-cst" type="time" value={form.classStartTime} onChange={(e) => setForm({ ...form, classStartTime: e.target.value })} />
          </Field>
          <Field label="Grace time (minutes)" htmlFor="s-grace" required hint="After this, the student is marked Late.">
            <Input id="s-grace" min={0} {...num("graceMinutes")} />
          </Field>
          <Field label="Absent cut-off time" htmlFor="s-cut" required hint="No check-in by this time = Absent.">
            <Input id="s-cut" type="time" value={form.absentCutoffTime} onChange={(e) => setForm({ ...form, absentCutoffTime: e.target.value })} />
          </Field>
        </FormSection>

        <FormSection title="Staff attendance and salary">
          <Field label="Staff duty start time" htmlFor="s-sst" required>
            <Input id="s-sst" type="time" value={form.staffStartTime} onChange={(e) => setForm({ ...form, staffStartTime: e.target.value })} />
          </Field>
          <Field label="Required hours per month" htmlFor="s-req" required>
            <Input id="s-req" min={1} {...num("requiredHours")} />
          </Field>
          <Field label="Half day if late by (hours)" htmlFor="s-half" required>
            <Input id="s-half" min={0} step={0.5} {...num("halfDayLateHours")} />
          </Field>
          <Field label="Absent if late by more than (hours)" htmlFor="s-abs" required>
            <Input id="s-abs" min={0} step={0.5} {...num("absentLateHours")} />
          </Field>
        </FormSection>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end border-t pt-6">
          <Button type="submit" size="lg" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Save Rules
          </Button>
        </div>
      </form>
    </Panel>
  );
}
