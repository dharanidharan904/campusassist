# College Project Report Outline — CampusAssist

## 1. Abstract
Colleges and universities manage hundreds of daily operational, IT, laboratory, hostel, and infrastructure complaints across multiple departments. Traditional reporting channels such as phone calls, emails, WhatsApp messages, and paper registers suffer from poor tracking, manual triage delays, lack of accountability, and zero analytics. **CampusAssist** is an enterprise-grade, AI-powered campus helpdesk and smart issue management system built on the **SAP Business Technology Platform (SAP BTP)** technology stack—combining **SAP Cloud Application Programming Model (CAP)** on Node.js, **Core Data Services (CDS)** with **SAP HANA Cloud** compatibility, **OData V4** APIs, and a responsive **SAPUI5 (SAP Fiori Horizon)** progressive web frontend optimized for both desktop and Android mobile devices. CampusAssist automates ticket number generation, enforces strict role-based authorization (`Student`, `Staff`, `Admin`), validates complaint lifecycle state transitions, provides transparent AI-assisted triage (integrating with **SAP AI Core** with a local rule-based fallback), delivers in-app notifications, collects resolution ratings, and generates live database analytics with CSV reporting.

## 2. Problem Statement & Objectives
- Eliminate fragmented manual complaint tracking.
- Enforce SLA-backed lifecycle accountability (`Submitted -> Under Review -> Assigned -> In Progress -> Resolved -> Closed`).
- Assist administrators with automated category, department, and priority recommendations while preserving human override control.
- Provide students and staff with mobile-friendly real-time status tracking and transparent audit trails.

## 3. Conclusion
CampusAssist demonstrates how modern enterprise cloud architecture (SAP CAP, CDS, OData V4, SAPUI5 Horizon, and modular AI/BTP adapters) solves real-world university operations cleanly—running zero-cost locally on SQLite while staying cloud-ready for SAP BTP Cloud Foundry and SAP HANA Cloud.

## 4. Future Scope
- Live **SAP AI Core / Generative AI Hub** deployment for semantic multi-lingual ticket summarization and duplicate issue clustering.
- Native **SAP Build Process Automation** multi-level escalation workflows for overdue critical SLA breaches.
- Bidirectional **SAP Integration Suite** integration with campus Student Information Systems (SIS) and IoT smart-building sensors.
- Push notifications via Web Push / Firebase Cloud Messaging on Android PWA installs.
