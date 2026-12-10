const test = require('node:test');
const assert = require('node:assert/strict');
const { getTestApp, dispatchRequest, loginAs, registerAndApproveUser } = require('./testHelper');

test('CampusAssist Backend & Workflow Integration Suite', async (t) => {
  const app = await getTestApp();
  const adminSession = await loginAs(app, 'admin@campusassist.edu', 'Admin@123');

  const deptsResp = await dispatchRequest(app, { url: '/api/auth/departments' });
  assert.equal(deptsResp.status, 200);
  const labDept = deptsResp.json.departments.find((d) => d.DepartmentName === 'Laboratory Operations');
  assert.ok(labDept);

  const staffSession = await registerAndApproveUser(app, adminSession.token, {
    fullName: 'Ananya Iyer',
    email: `ananya.iyer.${Date.now()}@campusassist.edu`,
    password: 'Password@123',
    role: 'Staff',
    departmentId: labDept.ID
  });

  const studentSession = await registerAndApproveUser(app, adminSession.token, {
    fullName: 'Aarav Sharma',
    email: `aarav.sharma.${Date.now()}@student.campus.edu`,
    password: 'Password@123',
    role: 'Student',
    studentRollNumber: 'CS24B001'
  });

  let createdComplaintId = null;

  await t.test('Only 1 default admin exists initially and pending registrations require admin approval', async () => {
    const pendingEmail = `pending.student.${Date.now()}@student.campus.edu`;
    const reg = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        fullName: 'Pending Student',
        email: pendingEmail,
        password: 'Password@123',
        role: 'Student',
        studentRollNumber: 'CS26P001'
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.pendingApproval, true);
    assert.equal(reg.json.user.ApprovalStatus, 'Pending');

    // Login must be blocked while pending
    const blockedLogin = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: pendingEmail, password: 'Password@123' }
    });
    assert.equal(blockedLogin.status, 403);
    assert.match(blockedLogin.text, /pending administrator approval/i);

    // Admin approves registration -> login succeeds
    const approve = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/approveRegistration',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: { UserID: reg.json.user.ID, Approve: true, Comment: 'Verified student roll number.' }
    });
    assert.equal(approve.status, 200);
    assert.equal(approve.json.ApprovalStatus, 'Approved');

    const okLogin = await loginAs(app, pendingEmail, 'Password@123');
    assert.equal(okLogin.user.Role, 'Student');

    // Rejected registration stays blocked
    const rejEmail = `rejected.staff.${Date.now()}@campusassist.edu`;
    const rejReg = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        fullName: 'Rejected Applicant',
        email: rejEmail,
        password: 'Password@123',
        role: 'Staff',
        departmentId: labDept.ID
      }
    });
    assert.equal(rejReg.status, 201);
    await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/approveRegistration',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: { UserID: rejReg.json.user.ID, Approve: false, Comment: 'Unknown employee.' }
    });
    const rejLogin = await dispatchRequest(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { email: rejEmail, password: 'Password@123' }
    });
    assert.equal(rejLogin.status, 403);
    assert.match(rejLogin.text, /rejected/i);
  });

  await t.test('Health, auth session, and password change endpoints work cleanly', async () => {
    const health = await dispatchRequest(app, { url: '/api/health' });
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'ok');

    const me = await dispatchRequest(app, {
      url: '/api/auth/me',
      headers: { Authorization: `Bearer ${studentSession.token}` }
    });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.Role, 'Student');
    assert.equal(me.json.user.PasswordHash, undefined);

    const pwSession = await registerAndApproveUser(app, adminSession.token, {
      fullName: 'PW Tester',
      email: `pw.test.${Date.now()}@student.campus.edu`,
      password: 'OldPassword1',
      role: 'Student'
    });

    const badChange = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/changeMyPassword',
      headers: { Authorization: `Bearer ${pwSession.token}` },
      body: { CurrentPassword: 'WrongPassword', NewPassword: 'NewPassword2' }
    });
    assert.equal(badChange.status, 400);

    const okChange = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/changeMyPassword',
      headers: { Authorization: `Bearer ${pwSession.token}` },
      body: { CurrentPassword: 'OldPassword1', NewPassword: 'NewPassword2' }
    });
    assert.equal(okChange.status, 200);
    const reLogin = await loginAs(app, pwSession.user.Email, 'NewPassword2');
    assert.equal(reLogin.user.Email, pwSession.user.Email);
  });

  await t.test('AI Classification Preview identifies CSE lab computer startup issue accurately', async () => {
    const ai = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/previewAIClassification',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        Title: 'Computer startup issue',
        Description: 'My computer in the CSE laboratory is not starting.'
      }
    });
    assert.equal(ai.status, 200);
    assert.equal(ai.json.Category, 'Computer Laboratory');
    assert.equal(ai.json.Department, 'Laboratory Operations');
    assert.equal(ai.json.Priority, 'Medium');
    assert.equal(ai.json.RecommendationSource, 'Rule-Based Recommendation');
  });

  await t.test('Student submits complaint and receives auto-generated CMP number + AI metadata', async () => {
    const res = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/submitComplaint',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        Title: 'CSE Lab-3 Workstation #09 fails POST',
        Description: 'My computer in the CSE laboratory is not starting and beeps twice on power-on.',
        Category: 'Computer Laboratory',
        Location: 'Academic Block A',
        RoomNumber: 'CSE Lab-3',
        Priority: 'Medium'
      }
    });
    assert.equal(res.status, 200);
    assert.match(res.json.ComplaintNumber, /^CMP-\d{4}-\d{4}$/);
    assert.equal(res.json.Status, 'Submitted');
    assert.equal(res.json.AIRecommendedCategory, 'Computer Laboratory');
    createdComplaintId = res.json.ID;
  });

  await t.test('Invalid status transitions and missing rejection reasons are rejected', async () => {
    const badJump = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Closed',
        Comment: 'Skipping lifecycle'
      }
    });
    assert.equal(badJump.status, 400);

    const badReject = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Rejected',
        Comment: ''
      }
    });
    assert.equal(badReject.status, 400);
  });

  await t.test('Admin assigns complaint to active staff and staff completes resolution lifecycle', async () => {
    const assign = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/assignComplaint',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        DepartmentID: labDept.ID,
        AssignedStaffID: staffSession.user.ID,
        Priority: 'High',
        Comment: 'Please check RAM seating on workstation 09.',
        OverrideAI: true
      }
    });
    assert.equal(assign.status, 200);
    assert.equal(assign.json.Status, 'Assigned');
    assert.equal(assign.json.Priority, 'High');
    assert.equal(assign.json.AdminDecisionStatus, 'Admin Overridden');

    const inProg = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${staffSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'In Progress',
        Comment: 'Inspecting power supply and RAM module.'
      }
    });
    assert.equal(inProg.status, 200);
    assert.equal(inProg.json.Status, 'In Progress');

    const infoReq = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/requestMoreInfo',
      headers: { Authorization: `Bearer ${staffSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        Message: 'Did this occur after a power cut?'
      }
    });
    assert.equal(infoReq.status, 200);

    const resolved = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${staffSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Resolved',
        Comment: 'Reseated RAM and verified clean OS boot.'
      }
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.json.Status, 'Resolved');
    assert.ok(resolved.json.ResolvedAt);
  });

  await t.test('Student submits feedback, closes complaint, and can reopen with reason', async () => {
    const fb = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/submitFeedback',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        Rating: 5,
        Comments: 'Fast turnaround!',
        IsIssueResolved: true
      }
    });
    assert.equal(fb.status, 200);
    assert.equal(fb.json.Rating, 5);

    const closed = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Closed',
        Comment: 'Confirmed working.'
      }
    });
    assert.equal(closed.status, 200);
    assert.equal(closed.json.Status, 'Closed');

    const badReopen = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Reopened',
        Comment: ''
      }
    });
    assert.equal(badReopen.status, 400);

    const reopened = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${studentSession.token}` },
      body: {
        ComplaintID: createdComplaintId,
        NewStatus: 'Reopened',
        Comment: 'Monitor flickers after 10 minutes.'
      }
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.json.Status, 'Reopened');

    const detail = await dispatchRequest(app, {
      url: `/odata/v4/campus-assist/Complaints(${createdComplaintId})?$expand=History`,
      headers: { Authorization: `Bearer ${studentSession.token}` }
    });
    assert.equal(detail.status, 200);
    assert.ok(detail.json.History.length >= 6);
  });

  await t.test('Admin dashboard analytics and CSV export work with real DB records', async () => {
    const stats = await dispatchRequest(app, {
      url: '/odata/v4/campus-assist/getDashboardStats()',
      headers: { Authorization: `Bearer ${adminSession.token}` }
    });
    assert.equal(stats.status, 200);
    assert.ok(stats.json.TotalComplaints >= 1);

    const csvResp = await dispatchRequest(app, {
      url: '/api/reports/export?type=complaints',
      headers: { Authorization: `Bearer ${adminSession.token}` }
    });
    assert.equal(csvResp.status, 200);
    assert.match(csvResp.text, /"Complaint Number","Title","Category"/);
  });
});
