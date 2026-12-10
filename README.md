# CampusAssist — AI-Powered Campus Helpdesk & Smart Issue Management System (SAP BTP)

CampusAssist is a full-stack enterprise campus helpdesk platform built on **SAP Cloud Application Programming Model (CAP)**, **Core Data Services (CDS)**, **OData V4**, **SAPUI5 (SAP Fiori Horizon)**, and **SQLite / SAP HANA Cloud** compatibility. It is designed for both **Desktop** and **Android Mobile (Responsive Web + Installable PWA)**.

---

## 1. Problem Statement & Objectives

Colleges and universities often rely on scattered phone calls, emails, or paper registers to report Wi-Fi outages, computer lab faults, projector issues, hostel repairs, and electrical/plumbing emergencies. This results in delayed resolution, poor visibility, and lack of department accountability.

**CampusAssist solves this by providing:**
- Centralized digital complaint registration with unique ticket numbers (`CMP-2026-0001`).
- Transparent **AI / Rule-Based Complaint Classification** (category, department, priority, summary, and troubleshooting steps).
- Enforced **Complaint Lifecycle Workflow** (`Submitted -> Under Review -> Assigned -> In Progress -> Resolved -> Closed`, plus `Rejected` and `Reopened` with mandatory reasons).
- Strict **Backend Role-Based Authorization** for **Student**, **Staff**, and **Admin** roles.
- **Real-time Database Analytics**, SLA overdue tracking, student feedback ratings, audit logs, and formula-safe **CSV Exports**.
- **Android-friendly UX**: touch-friendly mobile bottom navigation, responsive table pop-ins, camera/photo upload, and installable PWA manifest.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| **Backend Framework** | SAP CAP (`@sap/cds` v10), Node.js, Express |
| **API Protocol** | OData V4 (`/odata/v4/campus-assist`) + REST (`/api/auth`, `/api/complaints/:id/attachments`, `/api/reports/export`) |
| **Database (Local / Prod)** | SQLite (`@cap-js/sqlite` + `better-sqlite3`) locally; SAP HANA Cloud (`hana`) in production |
| **Frontend** | SAPUI5 (`sap_horizon` theme), `sap.tnt.ToolPage`, Responsive Tables, SVG Analytics Charts, PWA |
| **AI Triage** | Modular adapter: SAP AI Core / Generative AI Hub (when configured) + Local Rule-Based Recommendation fallback |
| **Auth & Security** | `scrypt` salted password hashing, HMAC-SHA256 HTTP-only session cookies + Bearer tokens; SAP XSUAA (`xs-security.json`) for BTP |
| **BTP Cloud Deployment** | `mta.yaml`, `xs-security.json`, `approuter/` |

---

## 3. Project Folder Structure

```text
campusassist/
├── package.json
├── .env.example
├── mta.yaml
├── xs-security.json
├── approuter/
│   ├── package.json
│   └── xs-app.json
├── db/
│   └── schema.cds                  # 10 HANA-compatible CDS entities & indexes
├── srv/
│   ├── service.cds                 # OData V4 service, projections, @restrict RBAC, actions
│   ├── service.js                  # Workflow state machine, AI triage, analytics, audit logs
│   ├── server.js                   # Express bootstrap, static UI5, file upload/download, CSV export
│   ├── auth.js                     # scrypt + HMAC session auth & CAP custom auth middleware
│   ├── seed.js                     # Development seed data (21 users, 6 depts, 28 complaints)
│   ├── ai/classifier.js            # SAP AI Core + Rule-Based classification engine
│   ├── integrations/               # SAP BPA, Email, and SAP Integration Suite adapters
│   └── utils/                      # Validation, CSV formula sanitizer, entity lookup
├── app/campusassist/webapp/        # SAPUI5 Horizon + Android PWA frontend (15 screens)
├── docs/                           # Architecture, ER, Workflow, API, BTP, Report & PPT outlines
└── tests/                          # Automated backend, workflow, and security test suites
```

---

## 4. Prerequisites & Local Installation

1. **Node.js** `>= 20` (tested on Node.js `v24.16.0`) and **npm**.
2. Install dependencies:
   ```bash
   npm install
   ```
3. *(Optional)* Copy `.env.example` to `.env` if you want to configure SAP AI Core, SMTP/Webhook email, or SAP BPA credentials. **No paid services are required to run locally.**
4. Deploy the SQLite database schema:
   ```bash
   npx cds deploy --to sqlite:db/campusassist.sqlite
   ```
5. Start the application:
   ```bash
   npm start
   ```
6. Open **http://localhost:4004** in your desktop browser or Android Chrome!

---

## 5. Using CampusAssist on Android Mobile

- **Local Wi-Fi Mobile Testing**: Find your PC's local IP address (e.g., `192.168.1.25`), ensure port `4004` is allowed in Windows Firewall, and open `http://192.168.1.25:4004` on your Android phone's Chrome browser.
- **Install as Android App (PWA)**: In Android Chrome, tap the menu (**⋮**) -> **Add to Home screen** / **Install app**. CampusAssist launches with a native app icon, bottom thumb navigation bar, responsive card-stacked tables, and Android camera/gallery upload support.

---

## 6. Authentication & Account Registration Flow

CampusAssist initializes with **only one default Administrator account** (`admin@campusassist.edu` / `Admin@123`, configurable via `DEFAULT_ADMIN_EMAIL` and `DEFAULT_ADMIN_PASSWORD`). There are **no default Student or Staff accounts**.

1. **Student & Staff Registration**: Students and Staff register their own accounts from the **Register Account** tab on the Login page.
2. **Administrator Approval**: Newly registered Student and Staff accounts remain in `Pending` status and cannot sign in until the Administrator approves them under **Registration Approvals & User Management**.
3. **Password Management**: After signing in, any user can update their password under **My Profile → Change Password**.

---

## 7. Running Automated Tests

```bash
npm test
```

Covers backend CRUD, AI classification preview, complaint lifecycle transitions, feedback submission, analytics, CSV export, unauthorized `401`/`403` isolation, inactive staff assignment rejection, `PasswordHash` exclusion, and attachment upload/download security.

---

## 8. Additional Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Database ER Diagram](docs/ER_DIAGRAM.md)
- [Complaint Lifecycle Workflow](docs/WORKFLOW_DIAGRAM.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Cloud Hosting Guide (Render / Railway / Docker)](docs/CLOUD_DEPLOYMENT.md)
- [SAP BTP Cloud Foundry Deployment Guide](docs/BTP_DEPLOYMENT.md)
- [College Project Report Outline](docs/PROJECT_REPORT_OUTLINE.md)
- [Presentation Outline](docs/PRESENTATION_OUTLINE.md)

---

## 9. Screenshots Section

*(Add screenshots of Login, Student Dashboard, Submit Complaint + AI Preview, Android Mobile Bottom Nav, Staff Workbench, and Admin Analytics Dashboard here during project submission.)*
