-- Migration: Add tenant_id to public.messages for RLS enforcement
-- Purpose: Link messages to tenants for multi-tenant isolation
-- Date: 2026-12-01
-- Context: Group CRM Messenger Production Remediation

-- Add tenant_id column to existing messages table
alter table public.messages add column if not exists tenant_id bigint references public.tenants(id) on update cascade on delete set null;

-- Add index for tenant-scoped query performance
create index if not exists idx_messages_tenant_id on public.messages using btree (tenant_id);

comment on column public.messages.tenant_id is 'Tenant organization this message belongs to, for RLS enforcement via tenant_memberships';
