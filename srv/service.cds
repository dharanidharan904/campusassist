using { campusassist.db as db } from '../db/schema';

@(path: '/odata/v4/campus-assist', requires: 'authenticated-user')
service CampusAssistService {

  type AIClassificationResult {
    Category             : String;
    Department           : String;
    DepartmentID         : UUID;
    Priority             : String;
    Summary              : String;
    SuggestedSteps       : String;
    RecommendationSource : String;
    ConfidenceNote       : String;
  }

  type KeyCount {
    Name  : String;
    Count : Integer;
  }

  type MonthlyTrendItem {
    Month    : String;
    Total    : Integer;
    Resolved : Integer;
  }

  type StaffWorkloadItem {
    StaffID        : UUID;
    StaffName      : String;
    DepartmentName : String;
    TotalAssigned  : Integer;
    Pending        : Integer;
    InProgress     : Integer;
    Resolved       : Integer;
    AvgHours       : Decimal(10, 2);
  }

  type DashboardStats {
    TotalComplaints          : Integer;
    SubmittedCount           : Integer;
    UnderReviewCount         : Integer;
    AssignedCount            : Integer;
    InProgressCount          : Integer;
    PendingCount             : Integer;
    ResolvedCount            : Integer;
    ClosedCount              : Integer;
    RejectedCount            : Integer;
    ReopenedCount            : Integer;
    CriticalCount            : Integer;
    OverdueCount             : Integer;
    AvgResolutionHours       : Decimal(10, 2);
    AvgFeedbackRating        : Decimal(4, 2);
    FeedbackCount            : Integer;
    ResolvedConfirmationRate : Decimal(5, 2);
    PendingRegistrationsCount: Integer;
    ByCategory               : many KeyCount;
    ByDepartment             : many KeyCount;
    ByPriority               : many KeyCount;
    MonthlyTrends            : many MonthlyTrendItem;
    StaffWorkload            : many StaffWorkloadItem;
  }

  type IntegrationStatusItem {
    Name       : String;
    Mode       : String;
    Configured : Boolean;
    Details    : String;
  }

  type IntegrationStatusResult {
    AI          : IntegrationStatusItem;
    Email       : IntegrationStatusItem;
    BPAWorkflow : IntegrationStatusItem;
    IntSuite    : IntegrationStatusItem;
  }

  @restrict: [
    { grant: '*', to: 'Admin' },
    { grant: 'READ', to: ['Student', 'Staff'], where: 'ID = $user.userId' }
  ]
  entity Users as projection on db.Users {
    *,
    Department.DepartmentName as DepartmentName
  } excluding { PasswordHash };

  @restrict: [
    { grant: '*', to: 'Admin' },
    { grant: 'READ', to: ['Student', 'Staff'] }
  ]
  entity Departments as projection on db.Departments;

  @restrict: [
    { grant: '*', to: 'Admin' },
    { grant: 'READ', to: ['Student', 'Staff'] }
  ]
  entity Categories as projection on db.Categories {
    *,
    DefaultDepartment.DepartmentName as DefaultDepartmentName
  };

  @restrict: [
    { grant: '*', to: 'Admin' }
  ]
  entity SystemSettings as projection on db.SystemSettings;

  @restrict: [
    { grant: '*', to: 'Admin' },
    { grant: 'READ', to: 'Student', where: 'Student_ID = $user.userId' },
    { grant: 'READ', to: 'Staff', where: 'AssignedStaff_ID = $user.userId' }
  ]
  entity Complaints as projection on db.Complaints {
    *,
    Student.FullName          as StudentName,
    Student.Email             as StudentEmail,
    Student.StudentRollNumber as StudentRollNumber,
    Department.DepartmentName as DepartmentName,
    AssignedStaff.FullName    as AssignedStaffName,
    AssignedStaff.Email       as AssignedStaffEmail
  };

  @restrict: [
    { grant: 'READ', to: 'Admin' },
    { grant: 'READ', to: 'Student', where: 'Complaint.Student_ID = $user.userId' },
    { grant: 'READ', to: 'Staff', where: 'Complaint.AssignedStaff_ID = $user.userId' }
  ]
  entity ComplaintHistory as projection on db.ComplaintHistory;

  @restrict: [
    { grant: '*', to: 'Admin' },
    { grant: 'READ', to: 'Student', where: 'Complaint.Student_ID = $user.userId' },
    { grant: 'READ', to: 'Staff', where: 'Complaint.AssignedStaff_ID = $user.userId' }
  ]
  entity Attachments as projection on db.Attachments;

  @restrict: [
    { grant: 'READ', to: ['Student', 'Staff', 'Admin'], where: 'User_ID = $user.userId' }
  ]
  entity Notifications as projection on db.Notifications;

  @restrict: [
    { grant: 'READ', to: 'Admin' },
    { grant: 'READ', to: 'Student', where: 'Student_ID = $user.userId' },
    { grant: 'READ', to: 'Staff', where: 'Complaint.AssignedStaff_ID = $user.userId' }
  ]
  entity Feedback as projection on db.Feedback {
    *,
    Complaint.ComplaintNumber as ComplaintNumber,
    Complaint.Title           as ComplaintTitle,
    Student.FullName          as StudentName
  };

  @restrict: [
    { grant: 'READ', to: 'Admin' }
  ]
  entity AuditLogs as projection on db.AuditLogs;

  // Business Actions & Functions
  @(requires: ['Student', 'Admin'])
  action submitComplaint(
    Title       : String,
    Description : String,
    Category    : String,
    Location    : String,
    RoomNumber  : String,
    Priority    : String
  ) returns Complaints;

  @(requires: 'Admin')
  action assignComplaint(
    ComplaintID     : UUID,
    DepartmentID    : UUID,
    AssignedStaffID : UUID,
    Priority        : String,
    Comment         : String,
    OverrideAI      : Boolean
  ) returns Complaints;

  @(requires: ['Student', 'Staff', 'Admin'])
  action updateComplaintStatus(
    ComplaintID : UUID,
    NewStatus   : String,
    Comment     : String
  ) returns Complaints;

  @(requires: ['Staff', 'Admin'])
  action addProgressNote(
    ComplaintID : UUID,
    Note        : String
  ) returns Complaints;

  @(requires: ['Staff', 'Admin'])
  action requestMoreInfo(
    ComplaintID : UUID,
    Message     : String
  ) returns Complaints;

  @(requires: ['Student', 'Admin'])
  action submitFeedback(
    ComplaintID     : UUID,
    Rating          : Integer,
    Comments        : String,
    IsIssueResolved : Boolean
  ) returns Feedback;

  @(requires: ['Student', 'Staff', 'Admin'])
  action markNotificationRead(NotificationID: UUID) returns Boolean;

  @(requires: ['Student', 'Staff', 'Admin'])
  action markAllNotificationsRead() returns Integer;

  @(requires: ['Student', 'Staff', 'Admin'])
  action previewAIClassification(
    Title       : String,
    Description : String
  ) returns AIClassificationResult;

  @(requires: 'Admin')
  action createUserAccount(
    FullName          : String,
    Email             : String,
    Password          : String,
    Role              : String,
    DepartmentID      : UUID,
    StudentRollNumber : String,
    Phone             : String
  ) returns Users;

  @(requires: 'Admin')
  action updateUserAccount(
    UserID       : UUID,
    FullName     : String,
    Role         : String,
    DepartmentID : UUID,
    Phone        : String,
    IsActive     : Boolean
  ) returns Users;

  @(requires: 'Admin')
  action approveRegistration(
    UserID       : UUID,
    Approve      : Boolean,
    DepartmentID : UUID,
    Comment      : String
  ) returns Users;

  @(requires: ['Student', 'Staff', 'Admin'])
  action updateMyProfile(
    FullName          : String,
    Phone             : String,
    StudentRollNumber : String
  ) returns Users;

  @(requires: ['Student', 'Staff', 'Admin'])
  action changeMyPassword(
    CurrentPassword : String,
    NewPassword     : String
  ) returns Boolean;

  @(requires: ['Student', 'Staff', 'Admin'])
  function getDashboardStats(
    DateFrom     : String,
    DateTo       : String,
    DepartmentID : UUID,
    Category     : String,
    Priority     : String,
    Status       : String
  ) returns DashboardStats;

  @(requires: 'Admin')
  function getIntegrationStatus() returns IntegrationStatusResult;
}
