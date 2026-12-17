import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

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

const DEFAULT_TENANTS: Tenant[] = [
  {
    id: "group",
    name: "Group Overview",
    legal_name: "Group Operations Holding",
    domain: "groupcrm.ae",
    tenant_id: null,
    branding: { logo: "", primary: "#f59e0b", accent: "#0f172a" },
    settings: { currency: "AED", timezone: "Asia/Dubai" },
    active: true,
  },
  {
    id: "goldland",
    name: "Goldland Contracting LLC",
    legal_name: "Goldland Contracting LLC",
    domain: "goldlandcontracting.com",
    tenant_id: 1,
    branding: { logo: "", primary: "#f59e0b", accent: "#1e293b" },
    settings: { currency: "AED", timezone: "Asia/Dubai" },
    active: true,
  },
  {
    id: "abbadi",
    name: "Abbadi Tech Technical Services LLC",
    legal_name: "Abbadi Tech Technical Services LLC",
    domain: "abbaditech.com",
    tenant_id: 2,
    branding: { logo: "", primary: "#3b82f6", accent: "#1e293b" },
    settings: { currency: "AED", timezone: "Asia/Dubai" },
    active: true,
  },
  {
    id: "casavera",
    name: "Casavera Interiors LLC",
    legal_name: "Casavera Interiors LLC",
    domain: "casaverainteriors.com",
    tenant_id: 3,
    branding: { logo: "", primary: "#10b981", accent: "#1e293b" },
    settings: { currency: "AED", timezone: "Asia/Dubai" },
    active: true,
  },
];

const TENANT_STORAGE_KEY = "atomic-crm-active-tenant";

/** The numeric tenant id of the persisted company selection (null = group). */
export function getStoredActiveTenantId(): number | null {
  try {
    const selected = localStorage.getItem(TENANT_STORAGE_KEY);
    return DEFAULT_TENANTS.find((t) => t.id === selected)?.tenant_id ?? null;
  } catch {
    return null;
  }
}

const defaultContextValue: UseTenantContextValue = {
  tenant: DEFAULT_TENANTS[0],
  tenants: DEFAULT_TENANTS,
  memberships: [],
  activeTenantId: "group",
  isGroup: true,
  companyFilter: {},
  isLoaded: true,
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

function applyTenantBranding(tenant: Tenant) {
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
      new CustomEvent("tenantChanged", { detail: { tenantId: tenant.id } }),
    );
  }
}

export const TenantProvider = ({ children }: { children: React.ReactNode }) => {
  const [activeTenantId, setActiveTenantIdState] = useState<string>(() => {
    if (typeof window === "undefined") return "group";
    return localStorage.getItem(TENANT_STORAGE_KEY) || "group";
  });

  const tenant = useMemo(
    () =>
      DEFAULT_TENANTS.find((t) => t.id === activeTenantId) ??
      DEFAULT_TENANTS[0],
    [activeTenantId],
  );

  const setActiveTenant = useCallback((tenantId: string) => {
    setActiveTenantIdState(tenantId);
    if (typeof window !== "undefined") {
      localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
    }
  }, []);

  const setActiveTenantId = useCallback(
    async (tenantId: string) => {
      setActiveTenant(tenantId);
    },
    [setActiveTenant],
  );

  const loadMemberships = useCallback(async () => {
    // Memberships are resolved per active session
  }, []);

  useEffect(() => {
    applyTenantBranding(tenant);
  }, [tenant]);

  const isGroup = activeTenantId === "group";

  const companyFilter = useMemo(() => {
    if (isGroup || tenant.tenant_id === null) return {};
    return { tenant_id: tenant.tenant_id };
  }, [isGroup, tenant.tenant_id]);

  const value = useMemo<UseTenantContextValue>(
    () => ({
      tenant,
      tenants: DEFAULT_TENANTS,
      memberships: [],
      activeTenantId,
      isGroup,
      companyFilter,
      isLoaded: true,
      setActiveTenantId,
      setActiveTenant,
      loadMemberships,
    }),
    [
      tenant,
      activeTenantId,
      isGroup,
      companyFilter,
      setActiveTenantId,
      setActiveTenant,
      loadMemberships,
    ],
  );

  return React.createElement(TenantContext.Provider, { value }, children);
};
