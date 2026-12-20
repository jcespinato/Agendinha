/**
 * As únicas automações que existem hoje no sistema (D-54): lembrete 24h antes, lembrete 2h antes
 * e "sumidos" (30 dias sem vir). Quem paga os envios é a Mozzatech. As outras ficam no código,
 * desligadas e fora do painel e da Meta, para voltar no futuro sem reescrever.
 */
export const ACTIVE_AUTOMATION_KINDS = ["reminder_24h", "reminder_2h", "missing"] as const;
