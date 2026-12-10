const cds = require('@sap/cds');
const { hashPassword } = require('./utils/validation');
const { getDbEntities } = require('./utils/entities');

async function seedDatabase(force = false) {
  const db = await cds.connect.to('db');
  const {
    Users,
    Departments,
    Categories,
    SystemSettings,
    AuditLogs
  } = getDbEntities(db);

  const adminEmail = (process.env.DEFAULT_ADMIN_EMAIL || 'admin@campusassist.edu').trim().toLowerCase();
  const rawAdminPassword = String(process.env.DEFAULT_ADMIN_PASSWORD || '').trim();
  const adminPasswordHash = hashPassword(rawAdminPassword || 'Admin@123');

  if (!force) {
    const existingCount = await db.run(SELECT.one.from(Users).columns('count(*) as cnt'));
    if (existingCount && Number(existingCount.cnt) > 0) {
      const existingAdmin = await db.run(SELECT.one.from(Users).where({ Role: 'Admin' }));
      if (!existingAdmin) {
        await db.run(
          INSERT.into(Users).entries({
            ID: '22222222-2222-4222-8222-222222222200',
            FullName: 'Campus Administrator',
            Email: adminEmail,
            PasswordHash: adminPasswordHash,
            Role: 'Admin',
            Phone: '+91-98450-10001',
            ApprovalStatus: 'Approved',
            IsActive: true
          })
        );
        return { seeded: true, counts: { users: 1 }, reason: 'Restored missing default Admin' };
      }
      return { seeded: false, reason: 'Database already initialized' };
    }
  }

  // 1. Default Campus Departments (6)
  const departments = [
    {
      ID: '11111111-1111-4111-8111-111111111101',
      DepartmentName: 'IT Support',
      Description: 'Campus Wi-Fi, network infrastructure, ERP/LMS portal, and internet connectivity.',
      HeadEmail: 'it.head@campusassist.edu',
      SLAHours: 24,
      IsActive: true
    },
    {
      ID: '11111111-1111-4111-8111-111111111102',
      DepartmentName: 'Laboratory Operations',
      Description: 'Computer laboratory workstations, OS images, compilers, and lab hardware.',
      HeadEmail: 'labs.head@campusassist.edu',
      SLAHours: 24,
      IsActive: true
    },
    {
      ID: '11111111-1111-4111-8111-111111111103',
      DepartmentName: 'Facilities & Maintenance',
      Description: 'Classroom projectors, AV equipment, furniture, air conditioning, and general infrastructure.',
      HeadEmail: 'facilities.head@campusassist.edu',
      SLAHours: 48,
      IsActive: true
    },
    {
      ID: '11111111-1111-4111-8111-111111111104',
      DepartmentName: 'Library Services',
      Description: 'Central library reading rooms, OPAC kiosks, book circulation, and digital resources.',
      HeadEmail: 'library.head@campusassist.edu',
      SLAHours: 36,
      IsActive: true
    },
    {
      ID: '11111111-1111-4111-8111-111111111105',
      DepartmentName: 'Hostel Administration',
      Description: 'Student residence maintenance, locks, drinking water coolers, and hostel common areas.',
      HeadEmail: 'hostel.head@campusassist.edu',
      SLAHours: 24,
      IsActive: true
    },
    {
      ID: '11111111-1111-4111-8111-111111111106',
      DepartmentName: 'Electrical & Plumbing',
      Description: 'Power distribution, lighting, fans, switchboards, water supply, and washroom plumbing.',
      HeadEmail: 'elecplumb.head@campusassist.edu',
      SLAHours: 12,
      IsActive: true
    }
  ];
  await db.run(INSERT.into(Departments).entries(departments));

  // 2. Complaint Categories (8)
  const categories = [
    { ID: cds.utils.uuid(), CategoryName: 'IT and Wi-Fi', Description: 'Wi-Fi access points, campus LAN, portal/login issues', DefaultDepartment_ID: departments[0].ID, DefaultPriority: 'High', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Computer Laboratory', Description: 'Lab PCs, monitors, software suites, peripherals', DefaultDepartment_ID: departments[1].ID, DefaultPriority: 'Medium', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Classroom Equipment', Description: 'Projectors, smartboards, classroom audio, furniture', DefaultDepartment_ID: departments[2].ID, DefaultPriority: 'Medium', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Library', Description: 'Library books, e-resources, OPAC terminals, study space', DefaultDepartment_ID: departments[3].ID, DefaultPriority: 'Low', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Hostel', Description: 'Dormitory rooms, locks, water coolers, corridor upkeep', DefaultDepartment_ID: departments[4].ID, DefaultPriority: 'Medium', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Electrical', Description: 'Lights, fans, sockets, MCB trips, power outages', DefaultDepartment_ID: departments[5].ID, DefaultPriority: 'High', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Plumbing', Description: 'Pipe leaks, taps, washroom drainage, water supply', DefaultDepartment_ID: departments[5].ID, DefaultPriority: 'High', IsActive: true },
    { ID: cds.utils.uuid(), CategoryName: 'Other', Description: 'General campus amenities and miscellaneous requests', DefaultDepartment_ID: departments[2].ID, DefaultPriority: 'Low', IsActive: true }
  ];
  await db.run(INSERT.into(Categories).entries(categories));

  // 3. System Settings
  const settings = [
    { ID: cds.utils.uuid(), SettingKey: 'DEFAULT_SLA_HOURS', SettingValue: '48', Description: 'Default SLA target hours when department SLA is not specified', UpdatedBy: 'System Seed' },
    { ID: cds.utils.uuid(), SettingKey: 'MAX_ATTACHMENT_MB', SettingValue: '5', Description: 'Maximum upload file size in megabytes', UpdatedBy: 'System Seed' },
    { ID: cds.utils.uuid(), SettingKey: 'AUTO_AI_TRIAGE', SettingValue: 'true', Description: 'Automatically run AI / Rule-Based triage on complaint submission', UpdatedBy: 'System Seed' },
    { ID: cds.utils.uuid(), SettingKey: 'REQUIRE_ADMIN_APPROVAL', SettingValue: 'true', Description: 'Require Administrator approval before newly registered Students and Staff can sign in', UpdatedBy: 'System Seed' }
  ];
  await db.run(INSERT.into(SystemSettings).entries(settings));

  // 4. Only ONE Default Administrator Account (No default Student or Staff accounts)
  const adminUser = {
    ID: '22222222-2222-4222-8222-222222222200',
    FullName: 'Campus Administrator',
    Email: adminEmail,
    PasswordHash: adminPasswordHash,
    Role: 'Admin',
    Department_ID: departments[2].ID,
    Phone: '+91-98450-10001',
    ApprovalStatus: 'Approved',
    IsActive: true
  };

  await db.run(INSERT.into(Users).entries(adminUser));
  await db.run(
    INSERT.into(AuditLogs).entries({
      ID: cds.utils.uuid(),
      User_ID: adminUser.ID,
      UserName: adminUser.FullName,
      UserRole: 'Admin',
      Action: 'SYSTEM_INITIALIZED',
      EntityName: 'System',
      EntityID: 'CampusAssist',
      Details: `Initialized system with 1 default Admin (${adminEmail}), ${departments.length} departments, and ${categories.length} categories.`
    })
  );

  return {
    seeded: true,
    counts: {
      departments: departments.length,
      categories: categories.length,
      users: 1,
      complaints: 0
    }
  };
}

module.exports = { seedDatabase };
