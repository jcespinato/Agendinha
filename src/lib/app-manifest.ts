/** Monta o manifesto do "app" (página do negócio ou painel) com a foto e o nome do negócio. */
export function appManifest(o: { id: string; name: string; start: string; scope: string; slug: string; color: string; version: string | null }) {
  // A versão muda quando a foto muda, para o celular buscar o ícone novo.
  const v = o.version ? `?v=${encodeURIComponent(o.version.split("/").pop() ?? "")}` : "";
  const icon = (size: number, maskable = false) => ({
    src: `/${o.slug}/icone/${size}${v}${maskable ? (v ? "&m=1" : "?m=1") : ""}`,
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose: maskable ? "maskable" : "any",
  });
  return Response.json(
    {
      id: o.id,
      name: o.name,
      short_name: o.name.length > 14 ? o.name.slice(0, 14).trimEnd() : o.name,
      start_url: o.start,
      scope: o.scope,
      display: "standalone",
      background_color: "#f5f6fa",
      theme_color: o.color,
      lang: "pt-BR",
      icons: [icon(192), icon(512), icon(512, true)],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "private, max-age=300" } },
  );
}
