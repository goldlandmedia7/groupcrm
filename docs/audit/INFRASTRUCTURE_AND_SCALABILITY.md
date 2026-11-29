# Group CRM — Infrastructure, WAF & Scalability Review

**Document Version:** 1.0.0  
**Date:** 2026-11-27  

---

## 1. SafeLine WAF Reverse-Proxy Deployment Architecture

SafeLine is integrated as an external reverse-proxy WAF protecting the application frontend and API endpoints.

```mermaid
flowchart LR
    Internet["Internet Users"] -->|HTTPS 443| SafeLine["SafeLine WAF Reverse Proxy"]
    
    subgraph WAF["SafeLine Inspection Pipeline"]
        TLS["TLS Termination"]
        Semantic["Semantic Engine (SQLi / XSS)"]
        RateLimit["Rate Limiting & Anti-Brute-Force"]
    end
    
    subgraph Origin["Protected CRM Origin"]
        Nginx["Vite / Nginx Frontend"]
        Kong["Kong API Gateway"]
        Supabase["Supabase PostgreSQL & Edge Functions"]
    end

    SafeLine --> TLS
    TLS --> Semantic
    Semantic --> RateLimit
    RateLimit -->|X-Real-IP / Strict Origin Network| Nginx
    RateLimit -->|Port 8000 / 54321| Kong
    Kong --> Supabase
```

### 1.1 Origin Restriction Rules
- Direct public access to origin ports (80/443/54321) is blocked by cloud security groups; only SafeLine proxy IPs are permitted.
- Client IP addresses are forwarded using standard proxy headers:
  ```nginx
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  ```
- WebSocket connections to `/realtime/v1/websocket` bypass deep content inspection to prevent frame interruption.

---

## 2. Scalability & Connection Management

### 2.1 Connection Pooling (Supavisor)
- **Problem:** PostgreSQL process-per-connection architecture limits concurrent connections to ~100-200 before memory contention degrades performance.
- **Solution:** Transaction pooling mode via Supavisor pooler on port 6543.
- **Configuration:**
  - `max_client_conn = 500`
  - `default_pool_size = 25`
  - `pool_mode = transaction`

### 2.2 Redis Caching Strategy (Evaluation)
- **Finding:** Group CRM's workload is read-heavy on reference tables (`tags`, `portals`, `configuration`) and write-heavy on daily tasks and messages.
- **Recommendation:** Implement Redis exclusively for:
  1. Distributed rate-limiting counters (`/login`, `mfa-setup`).
  2. Session revocation denylist.
  3. Short-lived (5-minute) tenant membership cache.
  *Note:* Do not cache authorization decisions indefinitely. Invalidate immediately on membership status transitions.

---

## 3. Measurable Performance Targets

| Metric | Target | Measurement Method |
|---|---|---|
| **Frontend Initial Load (4G Mobile)** | `< 1.2s` | Lighthouse / Web Vitals (LCP `< 2.5s`) |
| **API p50 Latency** | `< 60ms` | k6 load test suite against PostgREST |
| **API p95 Latency** | `< 180ms` | k6 load test suite against PostgREST |
| **Concurrent Active Staff** | 250 users | k6 virtual user ramp-up (25 -> 50 -> 100 -> 250) |
| **End-of-Day Submission** | `< 60s` | UI journey timing from click to confirmation |
