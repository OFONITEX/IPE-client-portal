# InstantIPESubmit (`instantipesubmit.com.ng`)

A full-stack, enterprise-grade Next.js web application for managing identity clearances, exception holds, and national identity number (NIN) verification & modification submissions on **instantipesubmit.com.ng**.

Includes a **public submission & tracking portal** powered by **Monnify Live API** (payments via Web SDK / checkout redirect) and **MyNINVerify Live API** (₦150 NIN Verification via `/api/v1/verify/nin`), plus a **custom admin backoffice** where administrators review, accept, and process applications after payment confirmation.

---

## 🚀 The 6 Supported Identity Services & Agent Pricing

| # | Service Name | Code | Input Requirement | Agent Fee | Scope / Description |
|---|---|---|---|---|---|
| **1** | **NIN Verification** | `VERIFICATION` | **11 numeric digits** | **₦150** | Instant NIN lookup via Verification API |
| **2** | **IPE Clearance** | `IPE` | **15 alphanumeric characters** | **₦550** | Fresh enrollment exception resolution |
| **3** | **Mod IPE** | `MOD_IPE` | **15 alphanumeric characters** | **₦2,000** | Exception holds triggered during modifications |
| **4** | **NIN Validation** | `VALIDATION` | **11 numeric digits** | **₦1,000** | Central NIN verification & KYC record sync |
| **5** | **Mod Validation** | `MOD_VALIDATION` | **11 numeric digits** | **₦1,500** | Validation & synchronization after modification |
| **6** | **NIN Modification** | `MODIFICATION` | **11 numeric digits** | **Name: ₦6,500<br>Phone: ₦6,500<br>DOB: ₦53,000** | Data corrections *(Name Correction, Phone Number, Date of Birth, DOB above 5 years)* |

---

## 🌐 Custom Domain Setup (`instantipesubmit.com.ng`)

To link **`instantipesubmit.com.ng`** to your Cloudflare Pages portal:

### In Cloudflare Pages Dashboard:
1. Go to your Pages project: **`ipe-client-portal`**
2. Click the **Custom domains** tab.
3. Click **Set up a custom domain**.
4. Enter **`instantipesubmit.com.ng`** (and optionally **`www.instantipesubmit.com.ng`**).
5. Click **Continue**.

### In your Domain Registrar DNS (where you registered `.com.ng`):
If your DNS is managed at your domain registrar (e.g., Whogohost, Upperlink, Web4Africa, Truehost, etc.):
- Add a **CNAME record**:
  - **Type**: `CNAME`
  - **Name / Host**: `@` (or `instantipesubmit.com.ng`)
  - **Target / Value**: `ipe-client-portal.pages.dev`
- For the `www` subdomain:
  - **Type**: `CNAME`
  - **Name / Host**: `www`
  - **Target / Value**: `ipe-client-portal.pages.dev`

Cloudflare will automatically issue and provision a free **SSL / TLS Certificate** for `https://instantipesubmit.com.ng`.

---

## 🔐 Separate Admin Portal (`admin.instantipesubmit.com.ng`)

The administration console is hosted separately in [`identity_admin_portal`](../identity_admin_portal) on `https://admin.instantipesubmit.com.ng` (Cloudflare Pages project `ipe-admin-portal`), and admin links/routes are not exposed on the public portal.

---

## 🏁 Running Locally

```powershell
cd C:\Users\REG\.gemini\antigravity\scratch\identity_services_portal
npm run dev
```

Visit:
- Public Portal: `http://localhost:3000`
- Submit Service: `http://localhost:3000/submit`
- Track Status: `http://localhost:3000/track`
