# Group CRM — Target Architecture & Restructuring Blueprint

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Architecture Model:** Enterprise Multi-Tenant Modular Monolith with WAF Shielding  

---

## 1. Architectural Principles

1. **Modular Monolith First:** No premature microservice decomposition. Business domains (`projects`, `tasks`, `leads`, `quotes`, `messenger`) reside in a single deployable unit sharing a unified database with strict PostgreSQL Row Level Security (RLS) enforcement.
2. **Defense in Depth:** Security is layered:
   - External Network: SafeLine WAF reverse proxy terminating TLS, filtering SQLi/XSS/SSRF, and enforcing IP rate limits.
   - API Gateway: Kong/PostgREST authenticating callers and rejecting expired or forged JWTs.
   - Application Layer: Edge functions enforcing `UserMiddleware` authentication and tenant membership.
   - Database Layer: PostgreSQL RLS policies ensuring isolation even if service layers are compromised.
3. **Stateless Scalability:** Client sessions are stateless via asymmetric JWKS validation. Application servers scale horizontally without session-stickiness.
4. **Fail-Closed Guarantee:** Production deployments never fall back to mock data or unauthenticated state.

---

## 2. Target System Architecture Diagram

```mermaid
flowchart TD
    subgraph External["External Network & Edge"]
        PublicTraffic["Internet Users (Mobile / Web)"]
        SafeLine["SafeLine WAF Reverse Proxy (Port 443)"]
        DDoSRateLimit["IP Rate Limiter & Anti-Bot Engine"]
    end
    
    subgraph Ingress["Protected Ingress Network"]
        InternalLB["Nginx / Cloud Internal Ingress"]
        FrontendApp["Vite Static Assets (CDN / Nginx)"]
        ApiGateway["Kong API Gateway (Port 8000)"]
    end
    
    subgraph Compute["Edge & Application Runtime"]
        EdgeWorker["Supabase Edge Functions (Deno Runtime)"]
        JWTCache["JWKS Key Cache (In-Memory)"]
        SharedAuth["Shared UserMiddleware & Tenant Gate"]
    end
    
    subgraph DataTier["Data & Persistence Tier"]
        Pooler["Supavisor / PgBouncer Connection Pooler"]
        PrimaryPG["PostgreSQL 16 Primary Database"]
        RLSLayer["Postgres Row Level Security (RLS)"]
        StorageEngine["Supabase Object Storage (S3-Compatible)"]
        RedisTier["Redis Distributed Cache (Rate Limiting & Denylist)"]
    end

    PublicTraffic --> SafeLine
    SafeLine --> DDoSRateLimit
    DDoSRateLimit --> InternalLB
    InternalLB --> FrontendApp
    InternalLB --> ApiGateway
    ApiGateway --> EdgeWorker
    ApiGateway --> Pooler
    EdgeWorker --> JWTCache
    EdgeWorker --> SharedAuth
    SharedAuth --> Pooler
    Pooler --> PrimaryPG
    PrimaryPG --> RLSLayer
    EdgeWorker --> StorageEngine
    EdgeWorker --> RedisTier
```

---

## 3. Layered Restructuring Roadmap

### 3.1 Network & WAF Layer (SafeLine Integration)
- **Reverse Proxy Placement:** SafeLine deployed as an external reverse proxy in front of the application host.
- **Origin Shielding:** Firewall rules restrict access to backend ports (80/443/54321) exclusively to SafeLine WAF IP ranges.
- **Client IP Preservation:** Reverse proxy forwards `X-Real-IP` and `X-Forwarded-For` to ensure audit logs capture authentic client IP addresses.
- **WebSocket Passthrough:** Direct pass-through for `/realtime/v1/websocket` connections.

### 3.2 Backend Service Hardening
- **Zero-Trust Edge Functions:** All edge functions execute under `UserMiddleware`. Identity is derived strictly from `auth.uid()`, never request bodies or query parameters.
- **Idempotent Webhooks:** Meta WhatsApp and Postmark inbound webhooks validate HMAC signatures and record idempotency keys in `wa_message_status` and `audit_logs` before mutating CRM records.

### 3.3 Database Optimization
- **B-Tree Foreign Key Indexing:** Dedicated indexes on `tenant_id` across all 18 business tables (via `20261127000000_tenant_indexes.sql`), accelerating RLS evaluations from sequential scans (`O(N)`) to index scans (`O(log N)`).
- **Connection Pooling:** Supavisor configured with transaction pooling (`max_client_conn = 500`, `default_pool_size = 25`) to prevent connection starvation during peak field team check-ins.
