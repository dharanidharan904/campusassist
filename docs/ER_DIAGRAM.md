# CampusAssist Database Entity-Relationship Diagram

The database schema is defined in [`db/schema.cds`](../db/schema.cds) under namespace `campusassist.db`.

```mermaid
erDiagram
  Departments ||--o{ Users : "employs"
  Departments ||--o{ Categories : "default_for"
  Departments ||--o{ Complaints : "handles"
  Users ||--o{ Complaints : "submits (Student)"
  Users ||--o{ Complaints : "assigned_to (Staff)"
  Users ||--o{ Notifications : "receives"
  Users ||--o{ AuditLogs : "performs"
  Complaints ||--o{ ComplaintHistory : "tracks"
  Complaints ||--o{ Attachments : "contains"
  Complaints ||--o{ Feedback : "receives"
  Users ||--o{ Feedback : "writes"

  Users {
    UUID ID PK
    String FullName
    String Email UK
    String PasswordHash
    UserRole Role
    UUID Department_ID FK
    String StudentRollNumber
    String Phone
    Boolean IsActive
    Timestamp CreatedAt
  }

  Departments {
    UUID ID PK
    String DepartmentName UK
    String Description
    String HeadEmail
    Integer SLAHours
    Boolean IsActive
  }

  Categories {
    UUID ID PK
    String CategoryName UK
    String Description
    UUID DefaultDepartment_ID FK
    PriorityLevel DefaultPriority
    Boolean IsActive
  }

  Complaints {
    UUID ID PK
    String ComplaintNumber UK
    String Title
    LargeString Description
    String Category
    String Location
    String RoomNumber
    PriorityLevel Priority
    ComplaintStatus Status
    UUID Student_ID FK
    UUID Department_ID FK
    UUID AssignedStaff_ID FK
    String AISummary
    String AIRecommendedCategory
    String AIRecommendedDepartment
    PriorityLevel AIRecommendedPriority
    String AIRecommendationSource
    String AdminDecisionStatus
    Timestamp DueAt
    Timestamp CreatedAt
    Timestamp ResolvedAt
  }

  ComplaintHistory {
    UUID ID PK
    UUID Complaint_ID FK
    String PreviousStatus
    String NewStatus
    UUID UpdatedBy_ID FK
    String UpdatedByName
    LargeString Comment
    String AssignmentChange
    Timestamp CreatedAt
  }

  Attachments {
    UUID ID PK
    UUID Complaint_ID FK
    String FileName
    String FileType
    Integer FileSize
    String StorageReference
    Timestamp UploadedAt
  }

  Notifications {
    UUID ID PK
    UUID User_ID FK
    UUID ComplaintID
    String ComplaintNumber
    String Title
    String Message
    Boolean IsRead
    Timestamp CreatedAt
  }

  Feedback {
    UUID ID PK
    UUID Complaint_ID FK
    UUID Student_ID FK
    Integer Rating
    LargeString Comments
    Boolean IsIssueResolved
    Timestamp CreatedAt
  }

  AuditLogs {
    UUID ID PK
    UUID User_ID FK
    String UserName
    String UserRole
    String Action
    String EntityName
    String EntityID
    LargeString Details
    Timestamp CreatedAt
  }

  SystemSettings {
    UUID ID PK
    String SettingKey UK
    String SettingValue
    String Description
  }
```
