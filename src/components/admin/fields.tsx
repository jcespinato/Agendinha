import { Field, Input } from "@/components/ui";
import { t } from "@/i18n";
import { formatDuration } from "@/lib/time";

export const DURATIONS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360];

export function DurationSelect({ name, defaultValue = 30, id }: { name: string; defaultValue?: number; id?: string }) {
  return (
    <select
      id={id}
      name={name}
      defaultValue={defaultValue}
      className="block min-h-11 w-full rounded-2xl border border-line bg-surface px-4 text-base"
    >
      {DURATIONS.map((d) => (
        <option key={d} value={d}>
          {formatDuration(d)}
        </option>
      ))}
    </select>
  );
}

type Profile = {
  name?: string;
  whatsapp?: string | null;
  primaryColor?: string;
  about?: string | null;
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  instagram?: string | null;
};

/** Campos do negócio usados na criação e na edição. */
export function ProfileFields({ v = {}, fe = {}, hideColor }: { v?: Profile; fe?: Record<string, string>; hideColor?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("auth.businessName")} error={fe.name}>
        <Input name="name" required defaultValue={v.name} />
      </Field>
      <Field label={t("auth.phone")} error={fe.whatsapp}>
        <Input name="whatsapp" type="tel" inputMode="tel" required placeholder="(11) 98765-4321" defaultValue={v.whatsapp ?? ""} />
      </Field>
      {hideColor ? null : (
        <Field label={t("adminBiz.color")}>
          <input
            name="primaryColor"
            type="color"
            defaultValue={v.primaryColor ?? "#2f80ff"}
            className="block h-11 w-24 cursor-pointer rounded-2xl border border-line bg-surface p-1"
          />
        </Field>
      )}
      <Field label={t("adminBiz.instagram")}>
        <Input name="instagram" defaultValue={v.instagram ?? ""} />
      </Field>
      <div className="sm:col-span-2">
        <Field label={t("adminBiz.about")}>
          <textarea
            name="about"
            rows={3}
            defaultValue={v.about ?? ""}
            className="block w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base"
          />
        </Field>
      </div>
      <Field label={t("adminBiz.address")}>
        <Input name="addressLine" defaultValue={v.addressLine ?? ""} />
      </Field>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <Field label={t("adminBiz.city")}>
          <Input name="city" defaultValue={v.city ?? ""} />
        </Field>
        <Field label={t("adminBiz.state")}>
          <Input name="state" maxLength={2} defaultValue={v.state ?? ""} />
        </Field>
      </div>
    </div>
  );
}

/** Escolha do plano (Essencial ou Profissional) com o preço de cada um. */
export function PlanSelect({ name = "plan", defaultValue, prices }: { name?: string; defaultValue: string; prices: Record<string, string> }) {
  return (
    <select name={name} defaultValue={defaultValue} data-testid="plan-select" className="block min-h-11 w-full rounded-2xl border border-line bg-surface px-4 text-base">
      {Object.entries(prices).map(([plan, price]) => (
        <option key={plan} value={plan}>
          {t(`plans.name.${plan as "essencial"}`)} · {price}
        </option>
      ))}
    </select>
  );
}
