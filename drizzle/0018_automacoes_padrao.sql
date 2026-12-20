-- Padrão de automações (D-53): só lembrete 24h, lembrete 2h e "sumidos" ficam ligados.
-- Ajusta o que já foi gravado antes do WhatsApp oficial entrar no ar.
UPDATE "automations" SET "enabled" = ("kind" IN ('reminder_24h', 'reminder_2h', 'missing'));
