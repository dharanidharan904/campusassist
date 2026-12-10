# SAP BTP Cloud Foundry Deployment Guide

> **Note for Beginner Developers:** Local development uses SQLite and local session authentication for free without an SAP BTP subscription. Follow the steps below only when you have an SAP BTP account (Trial or Enterprise) and explicit approval to deploy cloud resources.

## Prerequisites

1. An SAP BTP Account (Trial or Enterprise) with **Cloud Foundry Runtime** enabled.
2. **SAP HANA Cloud** instance running and mapped to your Cloud Foundry space.
3. Local CLI tools installed:
   - [Cloud Foundry CLI (`cf`)](https://github.com/cloudfoundry/cli)
   - [Cloud MTA Build Tool (`mbt`)](https://sap.github.io/cloud-mta-build-tool/)
   - Node.js >= 20 and `@sap/cds-dk`

## Step-by-Step Deployment

### 1. Access SAP BTP Cockpit & Space
1. Open [SAP BTP Cockpit](https://cockpit.hanatrial.ondemand.com/) (or your enterprise cockpit URL).
2. Navigate to your **Subaccount** -> **Spaces** -> select your target space (e.g., `dev`).
3. Verify entitlements exist for:
   - `SAP HANA Cloud` / `hana (hdi-shared)`
   - `Authorization and Trust Management Service (xsuaa)` (`application` plan)
   - `Application Runtime` (Node.js)

### 2. Log in via Cloud Foundry CLI
```bash
cf login -a https://api.cf.<region>.hana.ondemand.com
```
Select your organization and space when prompted.

### 3. Add Production HANA & XSUAA Packages (Before Cloud Build)
In production on SAP BTP, install `@sap/hana-client` and `@sap/xssec`:
```bash
npm install @sap/hana-client @sap/xssec
```

### 4. Build the Multi-Target Application Archive (`.mtar`)
```bash
mbt build -t mta_archives
```
This runs `npx cds build --production` (configured in `mta.yaml`), compiling `db/schema.cds` into SAP HANA HDI artifacts (`gen/db`) and packaging the CAP service (`gen/srv`) and AppRouter (`approuter/`).

### 5. Deploy to Cloud Foundry
```bash
cf deploy mta_archives/campusassist_1.0.0.mtar
```
Cloud Foundry automatically provisions:
- `campusassist-db` (`hdi-shared` HANA container)
- `campusassist-uaa` (`xsuaa` service using `xs-security.json`)
- `campusassist-db-deployer` (deploys HANA tables)
- `campusassist-srv` (Node.js CAP backend)
- `campusassist-approuter` (public gateway enforcing XSUAA login)

### 6. Assign Roles in SAP BTP Cockpit
1. Go to **Subaccount** -> **Security** -> **Role Collections**.
2. Create Role Collections (`CampusAssist_Student`, `CampusAssist_Staff`, `CampusAssist_Admin`) and assign the corresponding Role Templates from `campusassist` (`Student`, `Staff`, `Admin`).
3. Assign your BTP users to the appropriate Role Collections.

### 7. Optional Environment Variables (AI & Integrations)
Set via `cf set-env campusassist-srv <KEY> <VALUE>` and `cf restage campusassist-srv`:
- `SAP_AICORE_AUTH_URL`, `SAP_AICORE_CLIENT_ID`, `SAP_AICORE_CLIENT_SECRET`, `SAP_AICORE_API_URL`, `SAP_AICORE_DEPLOYMENT_ID`
- `EMAIL_WEBHOOK_URL`, `EMAIL_FROM`
- `SAP_BPA_API_URL`, `SAP_BPA_CLIENT_ID`, `SAP_BPA_CLIENT_SECRET`, `SAP_BPA_DEFINITION_ID`

### 8. Verify Deployment
```bash
cf apps
cf logs campusassist-srv --recent
```
Open the `campusassist-approuter` URL shown by `cf apps`.
