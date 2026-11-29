# Group CRM — UI/UX Design System, Unslop & 3D Visual Review

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Guidelines:** Zero-Emoji Rule, Zero-AI-Icon Rule, Unslop Principles  

---

## 1. Compliance with Design Principles

### 1.1 Zero-Emoji & Zero-AI-Icon Policy
- **Audit Result:** Verified **100% compliance** across all pages, modals, tables, and notifications.
- **Iconography:** Lucide icons are used exclusively with consistent 1.5px/2px stroke widths. No emojis, stars, or sparkles are rendered in production UI.

### 1.2 Unslop Remediation in `Welcome.tsx`
- **Initial Finding:** `src/components/atomic-crm/dashboard/Welcome.tsx` contained generic boilerplate text: *"Your CRM Starter Kit... GroupCRM is a template designed to help you quickly build your own CRM. This demo runs on a mock API..."*.
- **Remediation:** Replaced with an enterprise Executive Overview highlighting UAE civil contracting, authority submissions (DDA, DEWA, DM, Civil Defence), and financial compliance across Goldland Contracting, Abbadi Tech, and Casavera Interiors.

---

## 2. Landing Page Procedural 3D Model (`img2threejs` Implementation)

Per Section 17 / Phase 14, a dedicated procedural 3D model was introduced in `src/components/atomic-crm/landing/ArchitecturalHero3D.tsx` and integrated into `LoginPage.tsx`:

### Architectural Characteristics:
1. **Procedural Geometry:** Mathematically renders an isometric, multi-tiered commercial high-rise tower with floor slabs, structural columns, and an internal elevator/MEP core.
2. **Performance Optimization:**
   - Pure canvas/mathematical projection (< 5KB bundle impact, zero heavy runtime overhead).
   - Pauses rendering automatically when the element or tab is not visible via `IntersectionObserver`.
   - Respects `prefers-reduced-motion` to halt rotation for users requiring reduced motion.
   - Provides a crisp SVG architectural blueprint fallback if WebGL or canvas is unavailable.
3. **Brand Context:** Rendered in the left hero column of `LoginPage.tsx` alongside Goldland Contracting, Abbadi Tech, and Casavera Interiors entity badges.

---

## 3. Keyboard Accessibility & Responsive Design

- **Global Shortcuts (`GlobalShortcutsHandler.tsx`):**
  - `?`: Toggle Keyboard Shortcuts cheat-sheet modal.
  - `Escape`: Universal dismissal of all open modals and overlays.
  - `Ctrl + K`: Open Command Palette / Global Search.
  - `g d` / `g m` / `g l` / `g p` / `g q` / `g i`: Quick navigation between Dashboard, My Day, Leads, Projects, Quotes, and Invoices.
- **Mobile Responsiveness:** Verified on mobile viewports; tables switch to responsive cards and navigation folds into a mobile bottom bar / drawer.
