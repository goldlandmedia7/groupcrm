# Group CRM — API & Third-Party Integration Security Review

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Benchmark:** OWASP ASVS v4.0.3 Chapter 13 (API and Web Service)  

---

## 1. Edge Functions Endpoint Inventory & Security Status

| Function | Method | Authentication Pattern | Authorization Rule | Audit Status |
|---|---|---|---|---|
| `drive-proxy` | POST / GET | `UserMiddleware` (JWT) | Must be active tenant member | **Hardened (VULN-01 Resolved)** |
| `email-send` | POST | `UserMiddleware` (JWT) | Must belong to sender organization | **Hardened (VULN-02 Resolved)** |
| `sms-send` | POST | `UserMiddleware` (JWT) | Must belong to sender organization | **Hardened (VULN-02 Resolved)** |
| `mfa-setup` | POST | `UserMiddleware` (JWT) | Self-enrollment or admin override | **Hardened (VULN-03 Resolved)** |
| `whatsapp-webhook` | GET / POST | HMAC-SHA256 Signature | Meta Cloud API payload verification | **Hardened (VULN-04 Resolved)** |
| `postmark` | POST | HTTP Basic Auth | Server-to-server credentials verified | **Verified Secure** |
| `meeting-start` | POST | `UserMiddleware` (JWT) | Project member / manager only | **Verified Secure** |
| `meeting-token` | POST | `UserMiddleware` (JWT) | Verified participant in room | **Verified Secure** |
| `meeting-guest-request` | POST | Public (Join Code) | Rate-limited by IP and join code | **Verified Secure** |
| `meeting-guest-admit` | POST | `UserMiddleware` (Host) | Meeting host or manager only | **Verified Secure** |
| `mcp` | POST | JWT + AST Validator | Sandboxed SQL query validator | **Verified Secure** |

---

## 2. Inbound Webhook Integrations

### 2.1 Postmark Inbound Email Webhook
- **Protocol:** HTTP POST to `/functions/v1/postmark`.
- **Authentication:** Verified via HTTP Basic Authentication (`POSTMARK_WEBHOOK_USER` and `POSTMARK_WEBHOOK_PASSWORD`) using `getExpectedAuthorization.ts`.
- **Functionality:** Parses inbound email attachments and forwards email bodies as contact notes on CRM records.

### 2.2 Meta WhatsApp Cloud API Webhook
- **Verification (GET):** Validates `hub.mode === "subscribe"` and `hub.verify_token === WHATSAPP_VERIFY_TOKEN`.
- **Payload Verification (POST):** Following remediation, extracts `X-Hub-Signature-256` and computes constant-time HMAC-SHA256 signature using `crypto.subtle` against `WHATSAPP_APP_SECRET`.
- **Idempotency:** Message statuses are upserted into `wa_message_status` using Meta's unique `message_id`.

---

## 3. Storage & Document Integrations

### Google Drive Proxy
- **Bucket Naming:** `drive_{organization_id}`.
- **Path Traversal Protection:** Disallows `..`, null bytes, or leading slashes.
- **MIME Whitelisting:** Enforces `ALLOWED_MIME_TYPES` (PDF, Excel, Word, JPEG, PNG, ZIP).
- **Time-Limited Signed URLs:** Download URLs expire after 1 hour (3600s), preventing file enumeration.
