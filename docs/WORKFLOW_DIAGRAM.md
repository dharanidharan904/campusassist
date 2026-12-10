# CampusAssist Complaint Lifecycle & Workflow Diagram

Every status transition is validated on the CAP backend in [`srv/utils/validation.js`](../srv/utils/validation.js) and [`srv/service.js`](../srv/service.js).

```mermaid
stateDiagram-v2
  [*] --> Submitted : Student submits complaint\n(AI / Rule triage runs)

  Submitted --> UnderReview : Admin moves to Under Review
  Submitted --> Assigned : Admin assigns active Staff
  Submitted --> Rejected : Admin rejects (reason required)

  UnderReview --> Assigned : Admin assigns active Staff
  UnderReview --> InProgress : Staff starts investigation
  UnderReview --> Rejected : Admin rejects (reason required)

  Assigned --> InProgress : Staff accepts & starts work
  Assigned --> UnderReview : Returned for re-triage
  Assigned --> Rejected : Admin rejects (reason required)

  InProgress --> Resolved : Staff marks Resolved
  InProgress --> UnderReview : Escalated back to review
  InProgress --> Assigned : Reassigned to another Staff

  Resolved --> Closed : Student or Admin confirms closure
  Resolved --> Reopened : Reopened (reason required)

  Closed --> Reopened : Reopened (reason required)
  Rejected --> Reopened : Admin reopens (reason required)

  Reopened --> UnderReview : Re-triaged
  Reopened --> Assigned : Reassigned
  Reopened --> InProgress : Staff resumes work
```
