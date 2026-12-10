# CampusAssist API Documentation

## 1. REST Endpoints (Authentication, Files, Reports)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Backend health check |
| `GET` | `/api/auth/departments` | Public | Returns active departments for Staff registration |
| `POST` | `/api/auth/login` | Public | Authenticate approved, active users with `{ email, password }`; sets HTTP-only cookie and returns Bearer token |
| `POST` | `/api/auth/register` | Public | Submit Student or Staff registration (`ApprovalStatus: 'Pending'` until Admin approves) |
| `POST` | `/api/auth/logout` | Authenticated | Clears session cookie |
| `GET` | `/api/auth/me` | Authenticated | Returns current user profile and auth mode |
| `POST` | `/api/complaints/:id/attachments` | Owner/Assigned Staff/Admin | Multipart upload (`file`, max 5 MB, JPG/PNG/WEBP/PDF/TXT) |
| `GET` | `/api/attachments/:id/download` | Owner/Assigned Staff/Admin | Authorized attachment download |
| `GET` | `/api/reports/export?type=...` | Admin Only | Formula-safe CSV export (`complaints`, `departments`, `staff`, `feedback`) |

---

## 2. SAP CAP OData V4 Service (`/odata/v4/campus-assist`)

All OData V4 endpoints require authentication (`401` if unauthenticated).

### Entity Sets

- `Complaints` — Scoped: Student sees own; Staff sees assigned; Admin sees all. Supports `$expand=History,Attachments,FeedbackEntries`.
- `Departments` — Read for all authenticated users; Write for Admin.
- `Categories` — Read for all authenticated users; Write for Admin.
- `Users` — Read/Write for Admin; Student/Staff can only read own record (`PasswordHash` excluded).
- `Notifications` — Scoped to logged-in user (`User_ID`).
- `Feedback` — Student reads/writes own; Staff reads assigned; Admin reads all.
- `ComplaintHistory` — Scoped via parent complaint access.
- `Attachments` — Scoped via parent complaint access.
- `AuditLogs` — Admin read-only.
- `SystemSettings` — Admin read/write.

### Actions & Functions

- `POST /submitComplaint` (`Title`, `Description`, `Category`, `Location`, `RoomNumber`, `Priority`)
- `POST /previewAIClassification` (`Title`, `Description`) -> Returns `AIClassificationResult`
- `POST /assignComplaint` (`ComplaintID`, `DepartmentID`, `AssignedStaffID`, `Priority`, `Comment`, `OverrideAI`) — *Admin only*
- `POST /updateComplaintStatus` (`ComplaintID`, `NewStatus`, `Comment`) — *Role & transition enforced*
- `POST /addProgressNote` (`ComplaintID`, `Note`) — *Assigned Staff / Admin*
- `POST /requestMoreInfo` (`ComplaintID`, `Message`) — *Assigned Staff / Admin*
- `POST /submitFeedback` (`ComplaintID`, `Rating`, `Comments`, `IsIssueResolved`) — *Owner Student / Admin*
- `POST /markNotificationRead` (`NotificationID`)
- `POST /markAllNotificationsRead`
- `POST /createUserAccount` / `POST /updateUserAccount` — *Admin only*
- `POST /updateMyProfile` (`FullName`, `Phone`, `StudentRollNumber`)
- `GET /getDashboardStats(DateFrom=...,DateTo=...,DepartmentID=...,Category=...,Priority=...,Status=...)`
- `GET /getIntegrationStatus()` — *Admin only*
