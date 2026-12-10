# CampusAssist — Viva / Project Presentation Outline

1. **Slide 1: Title & Team** — CampusAssist: AI-Powered Campus Helpdesk on SAP BTP.
2. **Slide 2: Problem Statement** — Limitations of manual registers, emails, and untraceable campus requests.
3. **Slide 3: Objectives & Scope** — Centralized portal, role isolation, SLA tracking, AI triage, Android mobile support.
4. **Slide 4: SAP BTP Technology Stack** — SAP CAP (Node.js), CDS, OData V4, SAPUI5 Horizon, SQLite (Local) / SAP HANA Cloud (Prod), XSUAA / `mta.yaml`.
5. **Slide 5: System Architecture** — Multi-tier diagram (UI5 PWA -> Express/CAP -> Services/AI -> SQLite/HANA).
6. **Slide 6: Database Design (ER Diagram)** — 10 CDS entities (`Users`, `Departments`, `Categories`, `Complaints`, `ComplaintHistory`, `Attachments`, `Notifications`, `Feedback`, `AuditLogs`, `SystemSettings`).
7. **Slide 7: AI Triage & Rule-Based Fallback** — How `previewAIClassification` classifies issues, suggests steps, and keeps `AIRecommendationSource` transparent.
8. **Slide 8: Security & Role-Based Access Control** — `scrypt` password hashing, HMAC signed sessions, CAP `@restrict`, Student/Staff/Admin isolation, attachment validation.
9. **Slide 9: Live Demo Walkthrough** — Submit complaint on Android/Desktop -> AI Preview -> Admin Triage & Assign -> Staff Progress & Resolve -> Student Rating -> Admin Dashboard & CSV Export.
10. **Slide 10: Testing & Verification** — 16 automated backend, workflow, and security tests passing.
11. **Slide 11: Conclusion & Future Scope** — SAP AI Core, SAP BPA, and SIS integrations.
