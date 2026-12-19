"use client";

import { startTransition, useActionState, useState, type CSSProperties } from "react";
import { PhotoInput } from "@/components/admin/PhotoInput";
import { Alert, Button, cx } from "@/components/ui";
import { t } from "@/i18n";
import { pageBackground, pageStyle } from "@/lib/color";
import { BACKGROUNDS, BACKGROUND_KEYS, FONTS, FONT_KEYS, THEMES, backgroundProps, type BackgroundKey, type FontKey } from "@/lib/fonts";
import type { FormState } from "@/server/actions/auth";
import { saveAppearanceAction } from "@/server/actions/settings";

/** Cores prontas (pensadas para salão, barbearia, estética…); "Outra cor" abre o seletor. */
const SWATCHES = ["#2f80ff", "#1f4e5f", "#14151c", "#b4693e", "#c2185b", "#e91e63", "#8e44ad", "#6d4c41", "#2e7d32", "#00897b", "#d4a017", "#e65100"];

type Biz = { name: string; primaryColor: string; font: string; logoUrl: string | null; coverUrl: string | null; background: string; backgroundUrl: string | null };

export function AppearanceEditor({ biz }: { biz: Biz }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAppearanceAction, {});
  const [color, setColor] = useState(biz.primaryColor.toLowerCase());
  const [font, setFont] = useState<FontKey>((biz.font in FONTS ? biz.font : "moderna") as FontKey);
  const [logo, setLogo] = useState(biz.logoUrl);
  const [cover, setCover] = useState(biz.coverUrl);
  const [removeCover, setRemoveCover] = useState(false);
  const [background, setBackground] = useState<BackgroundKey>((biz.background in BACKGROUNDS ? biz.background : "liso") as BackgroundKey);
  const [bgPhoto, setBgPhoto] = useState(biz.backgroundUrl);
  const look = { primaryColor: color, font, background, backgroundUrl: bgPhoto };
  const shownCover = removeCover ? null : cover;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid gap-6 md:grid-cols-[1fr_18rem]"
      data-testid="appearance-form"
    >
      <div className="space-y-5">
        {state.error ? <Alert>{state.error}</Alert> : state.ok ? <Alert tone="ok">{state.ok}</Alert> : null}

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t("settings.appearanceThemes")}</legend>
          <p className="text-xs text-muted">{t("settings.appearanceThemesHint")}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {THEMES.map((th) => {
              const active = color === th.color && font === th.font && background === th.background;
              const bg = backgroundProps(th.background, null);
              return (
                <button
                  key={th.key}
                  type="button"
                  aria-pressed={active}
                  data-testid={`theme-${th.key}`}
                  onClick={() => {
                    setColor(th.color);
                    setFont(th.font);
                    setBackground(th.background);
                  }}
                  className={cx("overflow-hidden rounded-2xl border text-left transition", active ? "border-accent ring-2 ring-accent/30" : "border-line")}
                >
                  <span style={pageStyle({ primaryColor: th.color, font: th.font }) as CSSProperties} className={cx("flex h-14 items-end bg-background p-2", bg.className)}>
                    <span className="size-5 rounded-full" style={{ background: th.color }} />
                  </span>
                  <span className="block truncate px-2 py-1.5 text-sm font-semibold" style={{ fontFamily: FONTS[th.font].family }}>
                    {th.label}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t("settings.appearanceColor")}</legend>
          <input type="hidden" name="primaryColor" value={color} />
          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cx("size-10 rounded-full border-2 transition", color === c ? "border-foreground ring-2 ring-foreground/20" : "border-transparent")}
                style={{ background: c }}
              />
            ))}
            <label className="flex items-center gap-2 rounded-full border border-line px-3 text-sm">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value.toLowerCase())} aria-label={t("settings.appearanceColorCustom")} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" />
              {t("settings.appearanceColorCustom")}
            </label>
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t("settings.appearanceFont")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FONT_KEYS.map((k) => (
              <label
                key={k}
                className={cx("flex cursor-pointer flex-col gap-1 rounded-2xl border p-3 transition", font === k ? "border-accent ring-2 ring-accent/30" : "border-line")}
                data-testid={`font-${k}`}
              >
                <input type="radio" name="font" value={k} checked={font === k} onChange={() => setFont(k)} className="sr-only" />
                <span className="truncate text-xl" style={{ fontFamily: FONTS[k].family }}>{biz.name}</span>
                <span className="text-xs text-muted">{FONTS[k].label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t("settings.appearanceBackground")}</legend>
          <input type="hidden" name="background" value={background} />
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {BACKGROUND_KEYS.map((k) => {
              const bg = backgroundProps(k, k === "foto" ? bgPhoto : null);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={background === k}
                  data-testid={`bg-${k}`}
                  onClick={() => setBackground(k)}
                  className={cx("overflow-hidden rounded-2xl border text-left transition", background === k ? "border-accent ring-2 ring-accent/30" : "border-line")}
                >
                  <span style={{ ...(pageStyle({ primaryColor: color, font }) as object), ...bg.style } as CSSProperties} className={cx("grid h-12 place-items-center bg-background text-lg", bg.className)}>
                    {k === "foto" && !bgPhoto ? "📷" : null}
                  </span>
                  <span className="block truncate px-2 py-1.5 text-xs font-medium">{BACKGROUNDS[k]}</span>
                </button>
              );
            })}
          </div>
          {background === "foto" ? (
            <PhotoInput
              name="backgroundPhoto"
              label={t("settings.appearanceBackgroundPhoto")}
              current={biz.backgroundUrl}
              wide
              onPreview={setBgPhoto}
            />
          ) : null}
        </fieldset>

        <PhotoInput name="logo" label={t("settings.appearancePhoto")} current={biz.logoUrl} round onPreview={setLogo} />
        <div className="space-y-2">
          <PhotoInput
            name="cover"
            label={t("settings.appearanceCover")}
            current={biz.coverUrl}
            wide
            onPreview={(u) => {
              setCover(u);
              setRemoveCover(false);
            }}
          />
          {cover ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="removeCover" checked={removeCover} onChange={(e) => setRemoveCover(e.target.checked)} className="size-5" />
              {t("settings.appearanceRemoveCover")}
            </label>
          ) : null}
        </div>

        <Button type="submit" disabled={pending} data-testid="appearance-save">
          {t("settings.appearanceSave")}
        </Button>
      </div>

      {/* Prévia ao vivo, com as mesmas variáveis de cor e fonte da página pública */}
      <div className="md:sticky md:top-4 md:self-start">
        <p className="mb-2 text-sm font-semibold">{t("settings.appearancePreview")}</p>
        <div style={pageStyle(look) as CSSProperties} className={cx("overflow-hidden rounded-3xl border border-line bg-background", pageBackground(look))} data-testid="appearance-preview">
          {shownCover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownCover} alt="" className="h-24 w-full object-cover" />
          ) : (
            <div className="h-10" />
          )}
          <div className={cx("px-4 pb-5 text-center", shownCover ? "-mt-10" : "")}>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="mx-auto size-20 rounded-full object-cover ring-4 ring-background" />
            ) : (
              <span className="mx-auto grid size-20 place-items-center rounded-full bg-accent font-display text-3xl text-accent-contrast ring-4 ring-background">{biz.name.charAt(0)}</span>
            )}
            <p className="mt-3 font-display text-2xl font-semibold">{biz.name}</p>
            <span className="mt-4 inline-flex min-h-10 items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast">{t("settings.appearancePreviewButton")}</span>
            <p className="mt-3 text-sm text-accent-ink underline">{t("booking.changeService")}</p>
          </div>
        </div>
      </div>
    </form>
  );
}
