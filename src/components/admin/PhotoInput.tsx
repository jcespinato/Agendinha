"use client";

import { useState } from "react";
import { t } from "@/i18n";

/**
 * Campo de foto com prévia. Reduz a imagem no próprio celular (até 1600px, JPEG)
 * antes do envio, para o cadastro funcionar mesmo com fotos grandes da câmera.
 */
export function PhotoInput({
  name,
  label,
  current,
  round,
  wide,
  onPreview,
}: {
  name: string;
  label: string;
  current?: string | null;
  round?: boolean;
  /** Prévia larga (capa). */
  wide?: boolean;
  /** Avisa a foto escolhida (para prévias ao vivo). */
  onPreview?: (url: string) => void;
}) {
  const [preview, setPreview] = useState<string | null>(current ?? null);

  async function shrink(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    onPreview?.(url);
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 1_500_000) return;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
      if (!blob) return;
      const dt = new DataTransfer();
      dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
      input.files = dt.files;
    } catch {
      /* formato que o navegador não decodifica (ex.: HEIC): envia o original e o servidor converte */
    }
  }

  return (
    <label className="flex items-center gap-3">
      <span
        className={`grid shrink-0 place-items-center overflow-hidden bg-accent-soft text-xs text-muted ${wide ? "h-16 w-28" : "size-16"} ${round ? "rounded-full" : "rounded-2xl"}`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          t("adminBiz.noPhoto")
        )}
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-medium">{label}</span>
        <input
          type="file"
          name={name}
          accept="image/*"
          className="mt-1 block w-full text-sm file:mr-3 file:min-h-11 file:rounded-full file:border-0 file:bg-accent file:px-4 file:font-semibold file:text-accent-contrast"
          onChange={(e) => shrink(e.currentTarget)}
        />
      </span>
    </label>
  );
}
