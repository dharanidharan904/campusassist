namespace campusassist.db;

using { cuid, managed } from '@sap/cds/common';

type UserRole : String(20) enum {
  Student;
  Staff;
  Admin;
}

type PriorityLevel : String(20) enum {
  Low;
  Medium;
  High;
  Critical;
}

type ComplaintStatus : String(30) enum {
  Submitted;
  UnderReview = 'Under Review';
  Assigned;
  InProgress = 'In Progress';
  Resolved;
  Closed;
  Rejected;
  Reopened;
}

@cds.persistence.index: [
  { name: 'idx_users_role_active', elements: ['Role', 'IsActive'] },
  { name: 'idx_users_dept', elements: ['Department_ID'] }
]
entity Users : cuid {
  FullName          : String(120) not null;
  Email             : String(160) not null;
  PasswordHash      : String(255);
  Role              : UserRole not null default 'Student';
  Department        : Association to Departments;
  StudentRollNumber : String(40);
  Phone             : String(30);
  ApprovalStatus    : String(20) not null default 'Approved';
  IsActive          : Boolean not null default true;
  CreatedAt         : Timestamp @cds.on.insert: $now;
  UpdatedAt         : Timestamp @cds.on.insert: $now @cds.on.update: $now;
}

annotate Users with @(assert.unique: { email: [Email] });

entity Departments : cuid {
  DepartmentName : String(100) not null;
  Description    : String(500);
  HeadEmail      : String(160);
  SLAHours       : Integer not null default 48;
  IsActive       : Boolean not null default true;
  CreatedAt      : Timestamp @cds.on.insert: $now;
  UpdatedAt      : Timestamp @cds.on.insert: $now @cds.on.update: $now;
}

annotate Departments with @(assert.unique: { departmentName: [DepartmentName] });

entity Categories : cuid {
  CategoryName      : String(80) not null;
  Description       : String(300);
  DefaultDepartment : Association to Departments;
  DefaultPriority   : PriorityLevel not null default 'Medium';
  IsActive          : Boolean not null default true;
  CreatedAt         : Timestamp @cds.on.insert: $now;
}

annotate Categories with @(assert.unique: { categoryName: [CategoryName] });

entity SystemSettings : cuid {
  SettingKey   : String(80) not null;
  SettingValue : String(500) not null;
  Description  : String(300);
  UpdatedBy    : String(120);
  UpdatedAt    : Timestamp @cds.on.insert: $now @cds.on.update: $now;
}

annotate SystemSettings with @(assert.unique: { settingKey: [SettingKey] });

@cds.persistence.index: [
  { name: 'idx_complaints_status', elements: ['Status'] },
  { name: 'idx_complaints_student', elements: ['Student_ID'] },
  { name: 'idx_complaints_staff', elements: ['AssignedStaff_ID'] },
  { name: 'idx_complaints_dept', elements: ['Department_ID'] },
  { name: 'idx_complaints_created', elements: ['CreatedAt'] }
]
entity Complaints : cuid {
  ComplaintNumber         : String(30) not null;
  Title                   : String(160) not null;
  Description             : LargeString not null;
  Category                : String(80) not null;
  Location                : String(120) not null;
  RoomNumber              : String(60);
  Priority                : PriorityLevel not null default 'Medium';
  Status                  : ComplaintStatus not null default 'Submitted';
  Student                 : Association to Users not null;
  Department              : Association to Departments;
  AssignedStaff           : Association to Users;
  AISummary               : String(600);
  AIRecommendedCategory   : String(80);
  AIRecommendedDepartment : String(100);
  AIRecommendedPriority   : PriorityLevel;
  AISuggestedSteps        : LargeString;
  AIRecommendationSource  : String(60);
  AdminDecisionStatus     : String(40) default 'Pending Review';
  DueAt                   : Timestamp;
  CreatedAt               : Timestamp @cds.on.insert: $now;
  UpdatedAt               : Timestamp @cds.on.insert: $now @cds.on.update: $now;
  ResolvedAt              : Timestamp;
  History                 : Composition of many ComplaintHistory on History.Complaint = $self;
  Attachments             : Composition of many Attachments on Attachments.Complaint = $self;
  FeedbackEntries         : Composition of many Feedback on FeedbackEntries.Complaint = $self;
}

annotate Complaints with @(assert.unique: { complaintNumber: [ComplaintNumber] });

@cds.persistence.index: [
  { name: 'idx_history_complaint', elements: ['Complaint_ID', 'CreatedAt'] }
]
entity ComplaintHistory : cuid {
  Complaint        : Association to Complaints not null;
  PreviousStatus   : String(30);
  NewStatus        : String(30) not null;
  UpdatedBy        : Association to Users;
  UpdatedByName    : String(120);
  Comment          : LargeString;
  AssignmentChange : String(255);
  CreatedAt        : Timestamp @cds.on.insert: $now;
}

@cds.persistence.index: [
  { name: 'idx_attachments_complaint', elements: ['Complaint_ID'] }
]
entity Attachments : cuid {
  Complaint        : Association to Complaints not null;
  FileName         : String(255) not null;
  FileType         : String(120) not null;
  FileSize         : Integer not null;
  StorageReference : String(500) not null;
  UploadedByID     : UUID;
  UploadedAt       : Timestamp @cds.on.insert: $now;
}

@cds.persistence.index: [
  { name: 'idx_notifications_user', elements: ['User_ID', 'IsRead', 'CreatedAt'] }
]
entity Notifications : cuid {
  User            : Association to Users not null;
  ComplaintID     : UUID;
  ComplaintNumber : String(30);
  Title           : String(160) not null;
  Message         : String(600) not null;
  Type            : String(30) not null default 'Info';
  IsRead          : Boolean not null default false;
  CreatedAt       : Timestamp @cds.on.insert: $now;
}

@cds.persistence.index: [
  { name: 'idx_feedback_complaint', elements: ['Complaint_ID'] }
]
entity Feedback : cuid {
  Complaint       : Association to Complaints not null;
  Student         : Association to Users not null;
  Rating          : Integer not null;
  Comments        : LargeString;
  IsIssueResolved : Boolean not null default true;
  CreatedAt       : Timestamp @cds.on.insert: $now;
}

@cds.persistence.index: [
  { name: 'idx_audit_created', elements: ['CreatedAt'] },
  { name: 'idx_audit_entity', elements: ['EntityName', 'EntityID'] }
]
entity AuditLogs : cuid {
  User       : Association to Users;
  UserName   : String(120);
  UserRole   : String(20);
  Action     : String(80) not null;
  EntityName : String(80) not null;
  EntityID   : String(64);
  Details    : LargeString;
  CreatedAt  : Timestamp @cds.on.insert: $now;
}
