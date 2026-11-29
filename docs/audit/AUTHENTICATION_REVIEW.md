# Group CRM — Authentication, Identity & Session Architecture Review

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Benchmark:** OWASP ASVS v4.0.3 Chapter 2 & 3  

---

## 1. Authentication Lifecycle & Architecture

Group CRM utilizes Supabase GoTrue authentication coupled with application-level persona routing and multi-tenant membership checks.

```mermaid
sequenceDiagram
    autonumber
    actor User as Employee / Executive
    participant Client as SPA Frontend (React 19)
    participant Auth as Supabase Auth (GoTrue)
    participant Edge as Edge Functions
    participant DB as PostgreSQL 16 (RLS)

    User->>Client: Enter Email & Password / Select Persona
    Client->>Auth: POST /auth/v1/token?grant_type=password
    Auth-->>Client: Return Access Token (JWT) & Refresh Token
    Client->>Client: Store in-memory / secure session store
    Client->>Edge: Request with Authorization: Bearer {JWT}
    Edge->>Edge: Verify JWT against JWKS via jose.jwtVerify
    Edge->>DB: Query with authenticated caller claims
    DB-->>Edge: Return filtered rows (RLS enforced)
    Edge-->>Client: Return authorized JSON payload
```

---

## 2. JWT Validation & Verification Standards

All backend services validate incoming bearer tokens according to strict cryptographic standards:
1. **Issuer Verification:** Checked against `${SUPABASE_URL}/auth/v1`.
2. **Algorithm Enforcement:** Restricted to asymmetric ES256 / RS256 algorithms. Symmetric HS256 algorithm confusion is prevented.
3. **Expiration (TTL):** Short-lived access tokens (1 hour default) with automated refresh token rotation.
4. **Subject (`sub`):** Verified as a valid UUID matching `auth.users(id)`.
5. **No Identity Spoofing:** Edge functions extract caller identity strictly from `auth.getUser()` or verified claims, never request bodies.

---

## 3. Browser Storage & Session Audit

An audit of browser storage across the client application established:
- **`ra-core` Store:** `localStorageStore` stores user UI preferences, theme toggles, and tenant selection.
- **Offline Query Cache:** React Query persists query results for 24 hours (`gcTime: 1000 * 60 * 60 * 24`) for mobile field engineers.
- **Data Protection Safeguards:**
  - No database passwords, private keys, or service-role secrets are ever stored in `localStorage` or `sessionStorage`.
  - On user sign-out (`authProvider.logout`), cached configuration and query keys are cleared (`store.removeItem(CONFIGURATION_STORE_KEY)`).
  - For browser sessions, `HttpOnly`, `Secure`, `SameSite=Strict` cookies are recommended for production web traffic to mitigate XSS-based token theft.

---

## 4. Multi-Factor Authentication (MFA) & Step-Up Controls

- **Assurance Level (AAL2):** Mandatory TOTP MFA is required for privileged roles (Managing Director Navas, General Manager Abrar, IT Administrator Zaki, and Finance Accountant Rabeeh).
- **Hardened Provisioning:** Following the remediation of `VULN-03`, `mfa-setup` rejects unauthenticated requests and permits enrollment only for the caller's verified `user.id`.
- **Backup Codes:** Generates 8 single-use cryptographically secure alphanumeric backup codes.
