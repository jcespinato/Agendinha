-- RLS das tabelas da Fase 5 (crescimento).
SELECT app_enable_tenant_rls('loyalty_redemptions');--> statement-breakpoint
SELECT app_enable_tenant_rls('customer_packages');--> statement-breakpoint
SELECT app_enable_tenant_rls('reviews');--> statement-breakpoint
SELECT app_enable_tenant_rls('gallery_photos');--> statement-breakpoint
SELECT app_enable_tenant_rls('coupons');--> statement-breakpoint
SELECT app_enable_tenant_rls('promotions');
