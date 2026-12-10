# CampusAssist System Architecture

CampusAssist follows the SAP Business Technology Platform (SAP BTP) Cloud Application Programming Model (CAP) multi-tier enterprise architecture, supporting seamless local development (SQLite + local session auth + rule-based triage) and cloud production deployment (SAP HANA Cloud + SAP XSUAA + SAP AI Core).

## Architecture Diagram

```mermaid
flowchart TD
  subgraph Clients["Client Layer (Desktop & Android PWA)"]
    UI5["SAPUI5 Horizon Web & Android PWA\n(sap.tnt.ToolPage + Mobile Bottom Bar)"]
  end

  subgraph Edge["Gateway / Routing Layer"]
    AR["SAP BTP AppRouter (Production)\nor CAP Express Static Mount (Local)"]
  end

  subgraph Backend["SAP CAP Node.js Service Layer"]
    AUTH["Auth & RBAC Middleware\n(Local HMAC Session / SAP XSUAA)"]
    ODATA["OData V4 Service\n/odata/v4/campus-assist"]
    REST["REST Endpoints\n/api/auth, /api/complaints/:id/attachments, /api/reports/export"]
    WF["Lifecycle State Machine &\nSLA Calculator"]
  end

  subgraph AI["Modular AI & BTP Extensions"]
    AIC["AI Classifier\n(SAP AI Core / Rule-Based Fallback)"]
    BPA["SAP Build Process Automation\n(Optional Adapter / Local Fallback)"]
    INTS["SAP Integration Suite\n(Email / SIS / Asset Stubs)"]
  end

  subgraph Data["Persistence Layer"]
    DB["SQLite (Local Development)\nor SAP HANA Cloud HDI (Production)"]
    FILES["Attachment Storage\n(uploads/ local or Object Store)"]
  end

  UI5 --> AR
  AR --> AUTH
  AUTH --> ODATA
  AUTH --> REST
  ODATA --> WF
  WF --> AIC
  WF --> BPA
  WF --> INTS
  ODATA --> DB
  REST --> DB
  REST --> FILES
```

## Key Architectural Decisions

1. **Environment-Driven Persistence**: `db/schema.cds` compiles identically to SQLite locally and SAP HANA Cloud (`hdb`) in production via `[production]` profile in `package.json`.
2. **Defense-in-Depth Authorization**: Enforced at both CDS `@restrict` annotations (`srv/service.cds`) and explicit JavaScript handlers (`srv/service.js`), ensuring students only see their own complaints and staff only manage assigned complaints.
3. **Transparent AI Governance**: AI suggestions (`AIRecommendationSource`) are stored separately from administrator decisions (`AdminDecisionStatus`), never hiding whether a recommendation came from SAP AI Core or the local Rule-Based engine.
4. **Android-Ready Responsive UI5**: Uses `sap_horizon` theme, `demandPopin="true"` responsive tables, touch-friendly bottom navigation on phones, `pwa-manifest.json` + service worker `sw.js`, and camera-enabled file inputs.
