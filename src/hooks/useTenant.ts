import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";

export interface Tenant {
  id: string;
  name: string;
  legal_name: string;
  domain: string;
  tenant_id: number | null;
  branding: { logo: string; primary: string; accent: string };
  settings: { currency: string; timezone: string };
  active: boolean;
}

export interface TenantMembership {
  id: string;
  sales_id: string;
  tenant_id: string;
  role_id: string | null;
  department: string;
  job_title: string;
  status: "provisional" | "active" | "suspended" | "ended";
  is_temporary: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  effective_from: string;
  effective_to: string | null;
  created_at: string;
}

export interface UseTenantContextValue {
  tenant: Tenant | null;
  tenants: Tenant[];
  memberships: TenantMembership[];
  activeTenantId: string;
  isGroup: boolean;
  companyFilter: Record<string, unknown>;
  isLoaded: boolean;
  setActiveTenantId: (tenantId: string) => Promise<void>;
  setActiveTenant: (tenantId: string) => void;
  loadMemberships: () => Promise<void>;
}

const defaultContextValue: UseTenantContextValue = {
  tenant: null,
  tenants: [],
  memberships: [],
  activeTenantId: "group",
  isGroup: true,
  companyFilter: {},
  isLoaded: false,
  setActiveTenantId: async () => {},
  setActiveTenant: () => {},
  loadMemberships: async () => {},
};

const TenantContext = createContext<UseTenantContextValue>(defaultContextValue);

export const useTenantContext = (): UseTenantContextValue => {
  const context = useContext(TenantContext);
  return context || defaultContextValue;
};

export const useActiveTenant = useTenantContext;

export const TenantProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const { tenant, setActiveTenantId, setActiveTenant, loadMemberships, isGroup, companyFilter } = useTenantContext();

  useEffect(() => {
    if (tenant) {
      setActiveTenantId(tenant.id);
    }
  }, [tenant, setActiveTenantId]);

  return children as React.ReactNode;
};

export const loadMemberships = useCallback(async () => {
  // TODO: Fetch from Supabase
  // Placeholder: set loaded state; caller should replace with real fetch
}, []);

export const setActiveTenantId = useCallback(
  async (tenantId: string) => {
    localStorage.setItem("atomic-crm-active-tenant", tenantId);
  },
  [],
);

export const setActiveTenant = useCallback(
  (tenant: Tenant) => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.style.setProperty("--primary-color", tenant.branding.primary);
    root.style.setProperty("--accent-color", tenant.branding.accent);
    root.dataset.tenant = tenant.id;
    if (tenant.branding.logo) {
      root.style.setProperty("--logo-url", `/logos/${tenant.branding.logo}`);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("tenantChanged", { detail: { tenantId: tenant.id } })
      );
    }
  },
  [],
);