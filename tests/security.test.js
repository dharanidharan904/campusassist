const test = require('node:test');
const assert = require('node:assert/strict');
const { getTestApp, dispatchRequest, loginAs, registerAndApproveUser } = require('./testHelper');

function buildMultipartBody(boundary, fieldName, fileName, mimeType, contentBuf) {
  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return Buffer.concat([header, contentBuf, footer]);
}

test('CampusAssist Security & Authorization Suite', async (t) => {
  const app = await getTestApp();
  const adminSession = await loginAs(app, 'admin@campusassist.edu', 'Admin@123');
  const deptsResp = await dispatchRequest(app, { url: '/api/auth/departments' });
  const itDept = deptsResp.json.departments[0];

  const staff1 = await registerAndApproveUser(app, adminSession.token, {
    fullName: 'Security Staff 1',
    email: `sec.staff1.${Date.now()}@campusassist.edu`,
    password: 'Password@123',
    role: 'Staff',
    departmentId: itDept.ID
  });
  const studentA = await registerAndApproveUser(app, adminSession.token, {
    fullName: 'Student Alpha',
    email: `sec.studenta.${Date.now()}@student.campus.edu`,
    password: 'Password@123',
    role: 'Student',
    studentRollNumber: 'SEC001'
  });
  const studentB = await registerAndApproveUser(app, adminSession.token, {
    fullName: 'Student Beta',
    email: `sec.studentb.${Date.now()}@student.campus.edu`,
    password: 'Password@123',
    role: 'Student',
    studentRollNumber: 'SEC002'
  });

  // Create a complaint owned by Student A for isolation tests
  const owned = await dispatchRequest(app, {
    method: 'POST',
    url: '/odata/v4/campus-assist/submitComplaint',
    headers: { Authorization: `Bearer ${studentA.token}` },
    body: {
      Title: 'Private hostel lock issue for Student A',
      Description: 'Room door lock sticks and needs lubrication or cylinder replacement.',
      Category: 'Hostel',
      Location: 'Hostel Block C',
      RoomNumber: 'Room 104',
      Priority: 'Medium'
    }
  });
  assert.equal(owned.status, 200);
  const complaintIdA = owned.json.ID;

  await t.test('Unauthenticated requests are blocked with 401', async () => {
    const odataResp = await dispatchRequest(app, { url: '/odata/v4/campus-assist/Complaints' });
    assert.equal(odataResp.status, 401);

    const meResp = await dispatchRequest(app, { url: '/api/auth/me' });
    assert.equal(meResp.status, 401);

    const demoResp = await dispatchRequest(app, { url: '/api/auth/demo-accounts' });
    assert.equal(demoResp.status, 404);
  });

  await t.test('Student B cannot read or modify Student A private complaint', async () => {
    const listB = await dispatchRequest(app, {
      url: '/odata/v4/campus-assist/Complaints',
      headers: { Authorization: `Bearer ${studentB.token}` }
    });
    assert.equal(listB.status, 200);
    assert.equal(listB.json.value.some((c) => c.ID === complaintIdA), false);

    const directB = await dispatchRequest(app, {
      url: `/odata/v4/campus-assist/Complaints(${complaintIdA})`,
      headers: { Authorization: `Bearer ${studentB.token}` }
    });
    assert.ok([403, 404].includes(directB.status));

    const statusB = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateComplaintStatus',
      headers: { Authorization: `Bearer ${studentB.token}` },
      body: { ComplaintID: complaintIdA, NewStatus: 'Closed', Comment: 'Unauthorized' }
    });
    assert.equal(statusB.status, 403);
  });

  await t.test('Staff cannot access unassigned complaints or perform Admin actions', async () => {
    const unassignedRead = await dispatchRequest(app, {
      url: `/odata/v4/campus-assist/Complaints(${complaintIdA})`,
      headers: { Authorization: `Bearer ${staff1.token}` }
    });
    assert.ok([403, 404].includes(unassignedRead.status));

    const staffAssign = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/assignComplaint',
      headers: { Authorization: `Bearer ${staff1.token}` },
      body: { ComplaintID: complaintIdA, AssignedStaffID: staff1.user.ID }
    });
    assert.equal(staffAssign.status, 403);

    const staffAudit = await dispatchRequest(app, {
      url: '/odata/v4/campus-assist/AuditLogs',
      headers: { Authorization: `Bearer ${staff1.token}` }
    });
    assert.equal(staffAudit.status, 403);

    const staffCsv = await dispatchRequest(app, {
      url: '/api/reports/export?type=complaints',
      headers: { Authorization: `Bearer ${staff1.token}` }
    });
    assert.equal(staffCsv.status, 403);
  });

  await t.test('PasswordHash is never exposed in Users OData projection', async () => {
    const usersResp = await dispatchRequest(app, {
      url: '/odata/v4/campus-assist/Users',
      headers: { Authorization: `Bearer ${adminSession.token}` }
    });
    assert.equal(usersResp.status, 200);
    assert.ok(usersResp.json.value.length >= 4);
    for (const u of usersResp.json.value) {
      assert.equal(u.PasswordHash, undefined);
    }
  });

  await t.test('Admin cannot assign complaints to inactive staff accounts', async () => {
    const createInactive = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/createUserAccount',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: {
        FullName: 'Inactive Staff Test',
        Email: `inactive.staff.${Date.now()}@campusassist.edu`,
        Password: 'Password@123',
        Role: 'Staff'
      }
    });
    assert.equal(createInactive.status, 200);
    const staffId = createInactive.json.ID;

    await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/updateUserAccount',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: { UserID: staffId, FullName: 'Inactive Staff Test', Role: 'Staff', IsActive: false }
    });

    const assignBad = await dispatchRequest(app, {
      method: 'POST',
      url: '/odata/v4/campus-assist/assignComplaint',
      headers: { Authorization: `Bearer ${adminSession.token}` },
      body: { ComplaintID: complaintIdA, AssignedStaffID: staffId }
    });
    assert.equal(assignBad.status, 400);
    assert.match(assignBad.text, /inactive/i);
  });

  await t.test('File upload blocks dangerous extensions and enforces complaint authorization on download', async () => {
    const boundary = '----CampusAssistTestBoundary';
    const exeBody = buildMultipartBody(boundary, 'file', 'malware.exe', 'application/x-msdownload', Buffer.from('MZ'));
    const badUpload = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/complaints/${complaintIdA}/attachments`,
      headers: {
        Authorization: `Bearer ${studentA.token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body: exeBody
    });
    assert.equal(badUpload.status, 400);

    // Valid TXT upload by owner Student A succeeds
    const txtBody = buildMultipartBody(boundary, 'file', 'diagnostics.txt', 'text/plain', Buffer.from('Ping timeout log'));
    const goodUpload = await dispatchRequest(app, {
      method: 'POST',
      url: `/api/complaints/${complaintIdA}/attachments`,
      headers: {
        Authorization: `Bearer ${studentA.token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body: txtBody
    });
    assert.equal(goodUpload.status, 201);
    const attId = goodUpload.json.ID;

    // Student B cannot download Student A's attachment
    const dlB = await dispatchRequest(app, {
      url: `/api/attachments/${attId}/download`,
      headers: { Authorization: `Bearer ${studentB.token}` }
    });
    assert.equal(dlB.status, 403);

    // Student A can download their own attachment
    const dlA = await dispatchRequest(app, {
      url: `/api/attachments/${attId}/download`,
      headers: { Authorization: `Bearer ${studentA.token}` }
    });
    assert.equal(dlA.status, 200);
    assert.equal(dlA.text, 'Ping timeout log');
  });
});
