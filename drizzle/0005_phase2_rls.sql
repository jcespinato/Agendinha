-- RLS das tabelas da Fase 2. oauth_grants fica de fora de propósito: é lida antes de saber o
-- negócio (como sessions); o acesso a dados depois dela passa por withTenant (DECISOES D-32).
SELECT app_enable_tenant_rls('whatsapp_connections');--> statement-breakpoint
SELECT app_enable_tenant_rls('messages');--> statement-breakpoint
SELECT app_enable_tenant_rls('automations');--> statement-breakpoint
SELECT app_enable_tenant_rls('waitlist');--> statement-breakpoint
SELECT app_enable_tenant_rls('ai_commands');
