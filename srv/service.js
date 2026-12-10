const cds = require('@sap/cds');
const {
  ALLOWED_PRIORITIES,
  ALLOWED_ROLES,
  hashPassword,
  verifyPassword,
  isValidEmail,
  normalizeText,
  isValidTransition
} = require('./utils/validation');
const { classifyComplaint } = require('./ai/classifier');
const { triggerWorkflowEvent, getBpaStatus } = require('./integrations/bpaWorkflow');
const { dispatchEmailNotification, getEmailStatus } = require('./integrations/emailService');
const { getIntegrationSuiteStatus } = require('./integrations/integrationSuite');
const { isSapAiCoreConfigured } = require('./ai/classifier');
const { getDbEntities } = require('./utils/entities');

module.exports = cds.service.impl(async function () {
  const db = await cds.connect.to('db');
  const {
    Users,
    Departments,
    Categories,
    SystemSettings,
    Complaints,
    ComplaintHistory,
    Attachments,
    Notifications,
    Feedback,
    AuditLogs
  } = getDbEntities(db);

  async function resolveCurrentUser(req) {
    const userId = req.user?.attr?.userId;
    if (userId) {
      const u = await db.run(SELECT.one.from(Users).where({ ID: userId, IsActive: true }));
      if (u) return u;
    }
    if (req.user?.id && req.user.id !== 'anonymous') {
      const u = await db.run(SELECT.one.from(Users).where({ Email: String(req.user.id).toLowerCase(), IsActive: true }));
      if (u) return u;
    }
    return null;
  }

  async function logAudit(actor, action, entityName, entityId, details) {
    await db.run(
      INSERT.into(AuditLogs).entries({
        ID: cds.utils.uuid(),
        User_ID: actor ? actor.ID : null,
        UserName: actor ? actor.FullName : 'System',
        UserRole: actor ? actor.Role : 'System',
        Action: action,
        EntityName: entityName,
        EntityID: entityId ? String(entityId) : null,
        Details: details
      })
    );
  }

  async function createNotification({ userId, complaintId, complaintNumber, title, message, type = 'Info', emailTo = null }) {
    if (!userId) return;
    await db.run(
      INSERT.into(Notifications).entries({
        ID: cds.utils.uuid(),
        User_ID: userId,
        ComplaintID: complaintId || null,
        ComplaintNumber: complaintNumber || null,
        Title: title,
        Message: message,
        Type: type,
        IsRead: false
      })
    );
    if (emailTo) {
      await dispatchEmailNotification({ to: emailTo, subject: `[CampusAssist] ${title}`, body: message });
    }
  }

  async function generateComplaintNumber() {
    const year = new Date().getFullYear();
    const prefix = `CMP-${year}-`;
    const latest = await db.run(
      SELECT.one.from(Complaints)
        .columns('ComplaintNumber')
        .where`ComplaintNumber like ${prefix + '%'}`
        .orderBy('ComplaintNumber desc')
    );
    let nextSeq = 1;
    if (latest && latest.ComplaintNumber) {
      const parts = latest.ComplaintNumber.split('-');
      const parsed = parseInt(parts[2], 10);
      if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
    }
    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  async function fetchFullComplaint(complaintId) {
    return await SELECT.one.from(this.entities.Complaints).where({ ID: complaintId });
  }

  // Enforce strict role boundaries on direct OData mutations
  this.before('CREATE', 'Complaints', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');
    if (!['Student', 'Admin'].includes(actor.Role)) {
      return req.reject(403, 'Only students or administrators can create complaints.');
    }

    const title = normalizeText(req.data.Title, 160);
    const description = normalizeText(req.data.Description, 4000);
    const category = normalizeText(req.data.Category, 80);
    const location = normalizeText(req.data.Location, 120);
    const roomNumber = normalizeText(req.data.RoomNumber, 60);
    const priority = ALLOWED_PRIORITIES.includes(req.data.Priority) ? req.data.Priority : 'Medium';

    if (!title || title.length < 4) return req.reject(400, 'Complaint title must be at least 4 characters.');
    if (!description || description.length < 10) return req.reject(400, 'Complaint description must be at least 10 characters.');
    if (!category) return req.reject(400, 'Complaint category is required.');
    if (!location) return req.reject(400, 'Campus building or location is required.');

    const departments = await db.run(SELECT.from(Departments).where({ IsActive: true }));
    const ai = await classifyComplaint(title, description, departments);
    const matchedDept = ai.DepartmentID
      ? departments.find((d) => d.ID === ai.DepartmentID)
      : departments.find((d) => d.DepartmentName === ai.Department);
    const slaHours = matchedDept ? matchedDept.SLAHours : 48;

    req.data.ID = req.data.ID || cds.utils.uuid();
    req.data.ComplaintNumber = await generateComplaintNumber();
    req.data.Title = title;
    req.data.Description = description;
    req.data.Category = category;
    req.data.Location = location;
    req.data.RoomNumber = roomNumber;
    req.data.Priority = priority;
    req.data.Status = 'Submitted';
    req.data.Student_ID = actor.Role === 'Student' ? actor.ID : (req.data.Student_ID || actor.ID);
    req.data.Department_ID = matchedDept ? matchedDept.ID : null;
    req.data.AssignedStaff_ID = null;
    req.data.AISummary = ai.Summary;
    req.data.AIRecommendedCategory = ai.Category;
    req.data.AIRecommendedDepartment = ai.Department;
    req.data.AIRecommendedPriority = ai.Priority;
    req.data.AISuggestedSteps = ai.SuggestedSteps;
    req.data.AIRecommendationSource = ai.RecommendationSource;
    req.data.AdminDecisionStatus = 'Pending Review';
    req.data.DueAt = new Date(Date.now() + slaHours * 3600 * 1000).toISOString();
    req._actor = actor;
  });

  this.after('CREATE', 'Complaints', async (data, req) => {
    const actor = req._actor || (await resolveCurrentUser(req));
    if (!data || !data.ID) return;

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: data.ID,
        PreviousStatus: null,
        NewStatus: 'Submitted',
        UpdatedBy_ID: actor ? actor.ID : data.Student_ID,
        UpdatedByName: actor ? actor.FullName : 'Student',
        Comment: 'Complaint submitted.',
        AssignmentChange: null
      })
    );

    await createNotification({
      userId: data.Student_ID,
      complaintId: data.ID,
      complaintNumber: data.ComplaintNumber,
      title: `Complaint ${data.ComplaintNumber} Submitted`,
      message: `Your complaint "${data.Title}" has been registered and queued for review.`,
      type: 'Success'
    });

    // Notify admins of new complaint
    const admins = await db.run(SELECT.from(Users).where({ Role: 'Admin', IsActive: true }));
    for (const adm of admins) {
      await createNotification({
        userId: adm.ID,
        complaintId: data.ID,
        complaintNumber: data.ComplaintNumber,
        title: `New Complaint ${data.ComplaintNumber}`,
        message: `${data.Category} (${data.Priority}): "${data.Title}" at ${data.Location}.`,
        type: data.Priority === 'Critical' ? 'Warning' : 'Info'
      });
    }

    await triggerWorkflowEvent('COMPLAINT_SUBMITTED', {
      ComplaintID: data.ID,
      ComplaintNumber: data.ComplaintNumber
    });
    await logAudit(actor, 'COMPLAINT_CREATED', 'Complaints', data.ID, `Created ${data.ComplaintNumber}: ${data.Title}`);
  });

  // Block direct PATCH/DELETE on Complaints by non-Admins (must use workflow actions)
  this.before(['UPDATE', 'DELETE'], 'Complaints', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Direct complaint modification is restricted to administrators. Use workflow actions.');
    }
  });

  // Action: submitComplaint
  this.on('submitComplaint', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || !['Student', 'Admin'].includes(actor.Role)) {
      return req.reject(403, 'Only students or administrators can submit complaints.');
    }

    const title = normalizeText(req.data.Title, 160);
    const description = normalizeText(req.data.Description, 4000);
    const category = normalizeText(req.data.Category, 80);
    const location = normalizeText(req.data.Location, 120);
    const roomNumber = normalizeText(req.data.RoomNumber, 60);
    const priority = ALLOWED_PRIORITIES.includes(req.data.Priority) ? req.data.Priority : 'Medium';

    if (!title || title.length < 4) return req.reject(400, 'Complaint title must be at least 4 characters.');
    if (!description || description.length < 10) return req.reject(400, 'Complaint description must be at least 10 characters.');
    if (!category) return req.reject(400, 'Category is required.');
    if (!location) return req.reject(400, 'Campus building/location is required.');

    const departments = await db.run(SELECT.from(Departments).where({ IsActive: true }));
    const ai = await classifyComplaint(title, description, departments);
    const matchedDept = ai.DepartmentID
      ? departments.find((d) => d.ID === ai.DepartmentID)
      : departments.find((d) => d.DepartmentName === ai.Department);
    const slaHours = matchedDept ? matchedDept.SLAHours : 48;

    const id = cds.utils.uuid();
    const complaintNumber = await generateComplaintNumber();
    const nowIso = new Date().toISOString();
    const dueIso = new Date(Date.now() + slaHours * 3600 * 1000).toISOString();

    await db.run(
      INSERT.into(Complaints).entries({
        ID: id,
        ComplaintNumber: complaintNumber,
        Title: title,
        Description: description,
        Category: category,
        Location: location,
        RoomNumber: roomNumber || null,
        Priority: priority,
        Status: 'Submitted',
        Student_ID: actor.ID,
        Department_ID: matchedDept ? matchedDept.ID : null,
        AssignedStaff_ID: null,
        AISummary: ai.Summary,
        AIRecommendedCategory: ai.Category,
        AIRecommendedDepartment: ai.Department,
        AIRecommendedPriority: ai.Priority,
        AISuggestedSteps: ai.SuggestedSteps,
        AIRecommendationSource: ai.RecommendationSource,
        AdminDecisionStatus: 'Pending Review',
        DueAt: dueIso,
        CreatedAt: nowIso,
        UpdatedAt: nowIso
      })
    );

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: id,
        PreviousStatus: null,
        NewStatus: 'Submitted',
        UpdatedBy_ID: actor.ID,
        UpdatedByName: actor.FullName,
        Comment: 'Complaint submitted via CampusAssist portal.',
        AssignmentChange: null
      })
    );

    await createNotification({
      userId: actor.ID,
      complaintId: id,
      complaintNumber,
      title: `Complaint ${complaintNumber} Submitted`,
      message: `Your complaint "${title}" has been submitted. Recommended department: ${ai.Department}.`,
      type: 'Success',
      emailTo: actor.Email
    });

    const admins = await db.run(SELECT.from(Users).where({ Role: 'Admin', IsActive: true }));
    for (const adm of admins) {
      if (adm.ID !== actor.ID) {
        await createNotification({
          userId: adm.ID,
          complaintId: id,
          complaintNumber,
          title: `New Complaint ${complaintNumber}`,
          message: `${actor.FullName} reported "${title}" (${category}, ${priority}).`,
          type: priority === 'Critical' ? 'Warning' : 'Info'
        });
      }
    }

    await triggerWorkflowEvent('COMPLAINT_SUBMITTED', { ComplaintID: id, ComplaintNumber: complaintNumber });
    await logAudit(actor, 'COMPLAINT_CREATED', 'Complaints', id, `Created ${complaintNumber}: ${title}`);

    return await fetchFullComplaint.call(this, id);
  });

  // Action: previewAIClassification
  this.on('previewAIClassification', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');
    const title = normalizeText(req.data.Title, 160);
    const description = normalizeText(req.data.Description, 4000);
    if (!title && !description) {
      return req.reject(400, 'Provide a title or description for AI classification.');
    }
    const departments = await db.run(SELECT.from(Departments).where({ IsActive: true }));
    return await classifyComplaint(title, description, departments);
  });

  // Action: assignComplaint (Admin only)
  this.on('assignComplaint', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Only administrators can assign complaints.');
    }

    const { ComplaintID, DepartmentID, AssignedStaffID, Priority, Comment, OverrideAI } = req.data;
    if (!ComplaintID) return req.reject(400, 'ComplaintID is required.');

    const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: ComplaintID }));
    if (!complaint) return req.reject(404, 'Complaint not found.');
    if (['Closed', 'Rejected'].includes(complaint.Status)) {
      return req.reject(400, `Cannot reassign a ${complaint.Status} complaint.`);
    }

    let targetDept = null;
    if (DepartmentID) {
      targetDept = await db.run(SELECT.one.from(Departments).where({ ID: DepartmentID }));
      if (!targetDept || !targetDept.IsActive) {
        return req.reject(400, 'Selected department does not exist or is inactive.');
      }
    }

    let targetStaff = null;
    if (AssignedStaffID) {
      targetStaff = await db.run(SELECT.one.from(Users).where({ ID: AssignedStaffID }));
      if (!targetStaff) return req.reject(404, 'Selected staff account not found.');
      if (targetStaff.Role !== 'Staff') return req.reject(400, 'Complaints can only be assigned to Staff accounts.');
      if (!targetStaff.IsActive) return req.reject(400, 'Cannot assign complaint to an inactive staff account.');
    }

    const nextPriority = Priority && ALLOWED_PRIORITIES.includes(Priority) ? Priority : complaint.Priority;
    const prevStatus = complaint.Status;
    const nextStatus = targetStaff
      ? (['Submitted', 'Under Review', 'Reopened'].includes(prevStatus) ? 'Assigned' : prevStatus)
      : (prevStatus === 'Submitted' ? 'Under Review' : prevStatus);

    const slaHours = targetDept ? targetDept.SLAHours : 48;
    const dueIso = complaint.ResolvedAt
      ? complaint.DueAt
      : new Date(new Date(complaint.CreatedAt || Date.now()).getTime() + slaHours * 3600 * 1000).toISOString();

    const adminDecision = OverrideAI ? 'Admin Overridden' : 'Admin Approved';
    const nowIso = new Date().toISOString();

    await db.run(
      UPDATE(Complaints).set({
        Department_ID: targetDept ? targetDept.ID : complaint.Department_ID,
        AssignedStaff_ID: targetStaff ? targetStaff.ID : null,
        Priority: nextPriority,
        Status: nextStatus,
        AdminDecisionStatus: adminDecision,
        DueAt: dueIso,
        UpdatedAt: nowIso
      }).where({ ID: ComplaintID })
    );

    const assignmentSummary = [
      targetDept ? `Department: ${targetDept.DepartmentName}` : null,
      targetStaff ? `Staff: ${targetStaff.FullName}` : 'Staff: Unassigned',
      nextPriority !== complaint.Priority ? `Priority: ${complaint.Priority} -> ${nextPriority}` : null
    ].filter(Boolean).join(', ');

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: ComplaintID,
        PreviousStatus: prevStatus,
        NewStatus: nextStatus,
        UpdatedBy_ID: actor.ID,
        UpdatedByName: actor.FullName,
        Comment: normalizeText(Comment, 1000) || `Updated assignment (${assignmentSummary}).`,
        AssignmentChange: assignmentSummary
      })
    );

    await createNotification({
      userId: complaint.Student_ID,
      complaintId: ComplaintID,
      complaintNumber: complaint.ComplaintNumber,
      title: `Complaint ${complaint.ComplaintNumber} Assigned`,
      message: targetStaff
        ? `Your complaint is now assigned to ${targetStaff.FullName} (${targetDept ? targetDept.DepartmentName : 'Support'}).`
        : `Your complaint has been routed to ${targetDept ? targetDept.DepartmentName : 'Review'}.`,
      type: 'Info'
    });

    if (targetStaff) {
      await createNotification({
        userId: targetStaff.ID,
        complaintId: ComplaintID,
        complaintNumber: complaint.ComplaintNumber,
        title: `New Assignment: ${complaint.ComplaintNumber}`,
        message: `Assigned "${complaint.Title}" (${nextPriority}) at ${complaint.Location} ${complaint.RoomNumber || ''}.`,
        type: nextPriority === 'Critical' ? 'Warning' : 'Info',
        emailTo: targetStaff.Email
      });
    }

    await triggerWorkflowEvent('COMPLAINT_ASSIGNED', {
      ComplaintID,
      ComplaintNumber: complaint.ComplaintNumber,
      AssignedStaff: targetStaff?.FullName
    });
    await logAudit(actor, 'COMPLAINT_ASSIGNED', 'Complaints', ComplaintID, `${complaint.ComplaintNumber}: ${assignmentSummary}`);

    return await fetchFullComplaint.call(this, ComplaintID);
  });

  // Action: updateComplaintStatus
  this.on('updateComplaintStatus', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');

    const { ComplaintID, NewStatus, Comment } = req.data;
    const cleanComment = normalizeText(Comment, 2000);
    if (!ComplaintID || !NewStatus) {
      return req.reject(400, 'ComplaintID and NewStatus are required.');
    }

    const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: ComplaintID }));
    if (!complaint) return req.reject(404, 'Complaint not found.');

    // Role-specific authorization & workflow guards
    if (actor.Role === 'Student') {
      if (complaint.Student_ID !== actor.ID) {
        return req.reject(403, 'You can only update your own complaints.');
      }
      if (!['Closed', 'Reopened'].includes(NewStatus)) {
        return req.reject(403, 'Students can only confirm closure or reopen a resolved/closed complaint.');
      }
    } else if (actor.Role === 'Staff') {
      if (complaint.AssignedStaff_ID !== actor.ID) {
        return req.reject(403, 'You can only update complaints assigned to you.');
      }
      if (['Rejected', 'Closed'].includes(NewStatus)) {
        return req.reject(403, 'Only administrators can reject or formally close complaints.');
      }
    } else if (actor.Role !== 'Admin') {
      return req.reject(403, 'Unauthorized role.');
    }

    if (complaint.Status === NewStatus) {
      return req.reject(400, `Complaint is already in status '${NewStatus}'.`);
    }
    if (!isValidTransition(complaint.Status, NewStatus)) {
      return req.reject(400, `Invalid status transition from '${complaint.Status}' to '${NewStatus}'.`);
    }
    if (['Rejected', 'Reopened'].includes(NewStatus) && !cleanComment) {
      return req.reject(400, `A reason/comment is required when marking a complaint as '${NewStatus}'.`);
    }

    const nowIso = new Date().toISOString();
    const updatePayload = {
      Status: NewStatus,
      UpdatedAt: nowIso
    };
    if (NewStatus === 'Resolved') {
      updatePayload.ResolvedAt = nowIso;
    } else if (NewStatus === 'Reopened') {
      updatePayload.ResolvedAt = null;
    }

    await db.run(UPDATE(Complaints).set(updatePayload).where({ ID: ComplaintID }));

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: ComplaintID,
        PreviousStatus: complaint.Status,
        NewStatus,
        UpdatedBy_ID: actor.ID,
        UpdatedByName: actor.FullName,
        Comment: cleanComment || `Status changed from ${complaint.Status} to ${NewStatus}.`,
        AssignmentChange: null
      })
    );

    const notifType = NewStatus === 'Resolved' || NewStatus === 'Closed'
      ? 'Success'
      : (NewStatus === 'Rejected' || NewStatus === 'Reopened' ? 'Warning' : 'Info');

    if (complaint.Student_ID !== actor.ID) {
      await createNotification({
        userId: complaint.Student_ID,
        complaintId: ComplaintID,
        complaintNumber: complaint.ComplaintNumber,
        title: `Complaint ${complaint.ComplaintNumber}: ${NewStatus}`,
        message: `Status updated from ${complaint.Status} to ${NewStatus}.${cleanComment ? ' Note: ' + cleanComment : ''}`,
        type: notifType
      });
    }

    if (complaint.AssignedStaff_ID && complaint.AssignedStaff_ID !== actor.ID) {
      await createNotification({
        userId: complaint.AssignedStaff_ID,
        complaintId: ComplaintID,
        complaintNumber: complaint.ComplaintNumber,
        title: `Complaint ${complaint.ComplaintNumber}: ${NewStatus}`,
        message: `${actor.FullName} changed status to ${NewStatus}.${cleanComment ? ' Reason: ' + cleanComment : ''}`,
        type: notifType
      });
    }

    await triggerWorkflowEvent(`STATUS_${NewStatus.toUpperCase().replace(/\s+/g, '_')}`, {
      ComplaintID,
      ComplaintNumber: complaint.ComplaintNumber
    });
    await logAudit(actor, 'STATUS_UPDATED', 'Complaints', ComplaintID, `${complaint.ComplaintNumber}: ${complaint.Status} -> ${NewStatus}`);

    return await fetchFullComplaint.call(this, ComplaintID);
  });

  // Action: addProgressNote (Staff/Admin)
  this.on('addProgressNote', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || !['Staff', 'Admin'].includes(actor.Role)) {
      return req.reject(403, 'Only assigned staff or administrators can add progress notes.');
    }

    const { ComplaintID, Note } = req.data;
    const cleanNote = normalizeText(Note, 2000);
    if (!ComplaintID || !cleanNote) return req.reject(400, 'ComplaintID and Note are required.');

    const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: ComplaintID }));
    if (!complaint) return req.reject(404, 'Complaint not found.');
    if (actor.Role === 'Staff' && complaint.AssignedStaff_ID !== actor.ID) {
      return req.reject(403, 'You can only update complaints assigned to you.');
    }

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: ComplaintID,
        PreviousStatus: complaint.Status,
        NewStatus: complaint.Status,
        UpdatedBy_ID: actor.ID,
        UpdatedByName: actor.FullName,
        Comment: cleanNote,
        AssignmentChange: null
      })
    );

    await db.run(UPDATE(Complaints).set({ UpdatedAt: new Date().toISOString() }).where({ ID: ComplaintID }));

    await createNotification({
      userId: complaint.Student_ID,
      complaintId: ComplaintID,
      complaintNumber: complaint.ComplaintNumber,
      title: `Progress Update on ${complaint.ComplaintNumber}`,
      message: `${actor.FullName}: ${cleanNote}`,
      type: 'Info'
    });

    await logAudit(actor, 'PROGRESS_NOTE_ADDED', 'Complaints', ComplaintID, `${complaint.ComplaintNumber}: ${cleanNote.slice(0, 120)}`);
    return await fetchFullComplaint.call(this, ComplaintID);
  });

  // Action: requestMoreInfo (Staff/Admin)
  this.on('requestMoreInfo', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || !['Staff', 'Admin'].includes(actor.Role)) {
      return req.reject(403, 'Only assigned staff or administrators can request additional information.');
    }

    const { ComplaintID, Message } = req.data;
    const cleanMsg = normalizeText(Message, 2000);
    if (!ComplaintID || !cleanMsg) return req.reject(400, 'ComplaintID and Message are required.');

    const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: ComplaintID }));
    if (!complaint) return req.reject(404, 'Complaint not found.');
    if (actor.Role === 'Staff' && complaint.AssignedStaff_ID !== actor.ID) {
      return req.reject(403, 'You can only request info on complaints assigned to you.');
    }

    await db.run(
      INSERT.into(ComplaintHistory).entries({
        ID: cds.utils.uuid(),
        Complaint_ID: ComplaintID,
        PreviousStatus: complaint.Status,
        NewStatus: complaint.Status,
        UpdatedBy_ID: actor.ID,
        UpdatedByName: actor.FullName,
        Comment: `[Information Requested] ${cleanMsg}`,
        AssignmentChange: null
      })
    );

    await createNotification({
      userId: complaint.Student_ID,
      complaintId: ComplaintID,
      complaintNumber: complaint.ComplaintNumber,
      title: `Additional Info Needed: ${complaint.ComplaintNumber}`,
      message: `${actor.FullName} requested more details: ${cleanMsg}`,
      type: 'Warning'
    });

    await logAudit(actor, 'INFO_REQUESTED', 'Complaints', ComplaintID, `${complaint.ComplaintNumber}: ${cleanMsg.slice(0, 120)}`);
    return await fetchFullComplaint.call(this, ComplaintID);
  });

  // Action: submitFeedback
  this.on('submitFeedback', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || !['Student', 'Admin'].includes(actor.Role)) {
      return req.reject(403, 'Only students or administrators can submit feedback.');
    }

    const { ComplaintID, Rating, Comments, IsIssueResolved } = req.data;
    const ratingNum = Number(Rating);
    if (!ComplaintID || !Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return req.reject(400, 'Rating must be an integer between 1 and 5.');
    }

    const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: ComplaintID }));
    if (!complaint) return req.reject(404, 'Complaint not found.');
    if (actor.Role === 'Student' && complaint.Student_ID !== actor.ID) {
      return req.reject(403, 'You can only rate your own complaints.');
    }
    if (!['Resolved', 'Closed'].includes(complaint.Status)) {
      return req.reject(400, 'Feedback can only be submitted after the complaint is Resolved or Closed.');
    }

    const existing = await db.run(
      SELECT.one.from(Feedback).where({ Complaint_ID: ComplaintID, Student_ID: complaint.Student_ID })
    );

    const feedbackId = existing ? existing.ID : cds.utils.uuid();
    const payload = {
      ID: feedbackId,
      Complaint_ID: ComplaintID,
      Student_ID: complaint.Student_ID,
      Rating: ratingNum,
      Comments: normalizeText(Comments, 2000),
      IsIssueResolved: IsIssueResolved !== false
    };

    if (existing) {
      await db.run(UPDATE(Feedback).set(payload).where({ ID: feedbackId }));
    } else {
      await db.run(INSERT.into(Feedback).entries(payload));
    }

    if (complaint.AssignedStaff_ID) {
      await createNotification({
        userId: complaint.AssignedStaff_ID,
        complaintId: ComplaintID,
        complaintNumber: complaint.ComplaintNumber,
        title: `Feedback Received (${ratingNum}/5): ${complaint.ComplaintNumber}`,
        message: `${actor.FullName} rated the resolution ${ratingNum}/5.`,
        type: ratingNum >= 4 ? 'Success' : 'Info'
      });
    }

    await logAudit(actor, 'FEEDBACK_SUBMITTED', 'Feedback', feedbackId, `${complaint.ComplaintNumber} rated ${ratingNum}/5`);
    return await SELECT.one.from(this.entities.Feedback).where({ ID: feedbackId });
  });

  // Notifications actions
  this.on('markNotificationRead', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');
    const { NotificationID } = req.data;
    if (!NotificationID) return req.reject(400, 'NotificationID is required.');
    const notif = await db.run(SELECT.one.from(Notifications).where({ ID: NotificationID }));
    if (!notif) return req.reject(404, 'Notification not found.');
    if (notif.User_ID !== actor.ID && actor.Role !== 'Admin') {
      return req.reject(403, 'Cannot modify another user notification.');
    }
    await db.run(UPDATE(Notifications).set({ IsRead: true }).where({ ID: NotificationID }));
    return true;
  });

  this.on('markAllNotificationsRead', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');
    const unread = await db.run(SELECT.from(Notifications).where({ User_ID: actor.ID, IsRead: false }));
    await db.run(UPDATE(Notifications).set({ IsRead: true }).where({ User_ID: actor.ID, IsRead: false }));
    return unread.length;
  });

  // User Management actions
  this.on('createUserAccount', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Only administrators can create user accounts.');
    }

    const fullName = normalizeText(req.data.FullName, 120);
    const email = normalizeText(req.data.Email, 160).toLowerCase();
    const password = String(req.data.Password || 'Campus@123');
    const role = ALLOWED_ROLES.includes(req.data.Role) ? req.data.Role : 'Staff';
    const departmentId = req.data.DepartmentID || null;
    const roll = normalizeText(req.data.StudentRollNumber, 40);
    const phone = normalizeText(req.data.Phone, 30);

    if (!fullName || fullName.length < 2) return req.reject(400, 'FullName is required.');
    if (!isValidEmail(email)) return req.reject(400, 'Valid Email is required.');

    const existing = await db.run(SELECT.one.from(Users).where({ Email: email }));
    if (existing) return req.reject(409, 'Email is already registered.');

    const id = cds.utils.uuid();
    await db.run(
      INSERT.into(Users).entries({
        ID: id,
        FullName: fullName,
        Email: email,
        PasswordHash: hashPassword(password),
        Role: role,
        Department_ID: departmentId,
        StudentRollNumber: roll || null,
        Phone: phone || null,
        ApprovalStatus: 'Approved',
        IsActive: true
      })
    );

    await logAudit(actor, 'USER_CREATED', 'Users', id, `Created ${role} user ${email}`);
    return await SELECT.one.from(this.entities.Users).where({ ID: id });
  });

  this.on('updateUserAccount', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Only administrators can update user accounts.');
    }

    const { UserID, FullName, Role, DepartmentID, Phone, IsActive } = req.data;
    if (!UserID) return req.reject(400, 'UserID is required.');
    const target = await db.run(SELECT.one.from(Users).where({ ID: UserID }));
    if (!target) return req.reject(404, 'User not found.');
    if (target.ID === actor.ID && IsActive === false) {
      return req.reject(400, 'Administrators cannot deactivate their own active account.');
    }

    const patch = { UpdatedAt: new Date().toISOString() };
    if (FullName) patch.FullName = normalizeText(FullName, 120);
    if (Role && ALLOWED_ROLES.includes(Role)) patch.Role = Role;
    if (DepartmentID !== undefined) patch.Department_ID = DepartmentID || null;
    if (Phone !== undefined) patch.Phone = normalizeText(Phone, 30);
    if (typeof IsActive === 'boolean') patch.IsActive = IsActive;

    await db.run(UPDATE(Users).set(patch).where({ ID: UserID }));
    await logAudit(actor, 'USER_UPDATED', 'Users', UserID, `Updated user ${target.Email} (Active: ${patch.IsActive ?? target.IsActive})`);
    return await SELECT.one.from(this.entities.Users).where({ ID: UserID });
  });

  this.on('approveRegistration', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Only administrators can approve or reject registrations.');
    }

    const { UserID, Approve, DepartmentID, Comment } = req.data;
    if (!UserID || typeof Approve !== 'boolean') {
      return req.reject(400, 'UserID and Approve flag are required.');
    }

    const target = await db.run(SELECT.one.from(Users).where({ ID: UserID }));
    if (!target) return req.reject(404, 'User registration record not found.');
    if (target.ID === actor.ID) {
      return req.reject(400, 'Cannot modify your own approval status.');
    }

    const nowIso = new Date().toISOString();
    const patch = {
      ApprovalStatus: Approve ? 'Approved' : 'Rejected',
      IsActive: Approve,
      UpdatedAt: nowIso
    };
    if (DepartmentID) {
      patch.Department_ID = DepartmentID;
    }

    await db.run(UPDATE(Users).set(patch).where({ ID: UserID }));

    if (Approve) {
      await createNotification({
        userId: target.ID,
        title: 'Account Approved — Welcome to CampusAssist',
        message: `Your ${target.Role} account has been approved by ${actor.FullName}. You can now use all CampusAssist features.`,
        type: 'Success'
      });
    }

    const cleanNote = normalizeText(Comment, 300);
    await logAudit(
      actor,
      Approve ? 'REGISTRATION_APPROVED' : 'REGISTRATION_REJECTED',
      'Users',
      UserID,
      `${Approve ? 'Approved' : 'Rejected'} ${target.Role} registration for ${target.Email}.${cleanNote ? ' Note: ' + cleanNote : ''}`
    );

    return await SELECT.one.from(this.entities.Users).where({ ID: UserID });
  });

  this.on('updateMyProfile', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');

    const patch = { UpdatedAt: new Date().toISOString() };
    if (req.data.FullName) patch.FullName = normalizeText(req.data.FullName, 120);
    if (req.data.Phone !== undefined) patch.Phone = normalizeText(req.data.Phone, 30);
    if (req.data.StudentRollNumber !== undefined && actor.Role === 'Student') {
      patch.StudentRollNumber = normalizeText(req.data.StudentRollNumber, 40);
    }

    await db.run(UPDATE(Users).set(patch).where({ ID: actor.ID }));
    await logAudit(actor, 'PROFILE_UPDATED', 'Users', actor.ID, `User ${actor.Email} updated profile.`);
    return await SELECT.one.from(this.entities.Users).where({ ID: actor.ID });
  });

  this.on('changeMyPassword', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');

    const currentPassword = String(req.data.CurrentPassword || '');
    const newPassword = String(req.data.NewPassword || '');
    if (!currentPassword || !verifyPassword(currentPassword, actor.PasswordHash)) {
      return req.reject(400, 'Current password is incorrect.');
    }
    if (newPassword.length < 6) {
      return req.reject(400, 'New password must be at least 6 characters long.');
    }

    await db.run(
      UPDATE(Users).set({
        PasswordHash: hashPassword(newPassword),
        UpdatedAt: new Date().toISOString()
      }).where({ ID: actor.ID })
    );
    await logAudit(actor, 'PASSWORD_CHANGED', 'Users', actor.ID, `User ${actor.Email} changed their password.`);
    return true;
  });

  // Audit Department & Category changes
  this.after(['CREATE', 'UPDATE', 'DELETE'], 'Departments', async (data, req) => {
    const actor = await resolveCurrentUser(req);
    await logAudit(actor, `DEPARTMENT_${req.event}`, 'Departments', data?.ID || req.data?.ID, JSON.stringify(req.data || {}));
  });

  this.after(['CREATE', 'UPDATE', 'DELETE'], 'Categories', async (data, req) => {
    const actor = await resolveCurrentUser(req);
    await logAudit(actor, `CATEGORY_${req.event}`, 'Categories', data?.ID || req.data?.ID, JSON.stringify(req.data || {}));
  });

  this.after(['CREATE', 'UPDATE'], 'SystemSettings', async (data, req) => {
    const actor = await resolveCurrentUser(req);
    await logAudit(actor, `SETTING_${req.event}`, 'SystemSettings', data?.ID || req.data?.ID, JSON.stringify(req.data || {}));
  });

  // Function: getDashboardStats (real DB analytics)
  this.on('getDashboardStats', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor) return req.reject(401, 'Authentication required.');

    const { DateFrom, DateTo, DepartmentID, Category, Priority, Status } = req.data || {};

    let allComplaints = await db.run(SELECT.from(Complaints));
    const departments = await db.run(SELECT.from(Departments));
    const users = await db.run(SELECT.from(Users));
    const feedbacks = await db.run(SELECT.from(Feedback));

    const deptMap = new Map(departments.map((d) => [d.ID, d.DepartmentName]));
    const userMap = new Map(users.map((u) => [u.ID, u]));

    // Role-based scope
    if (actor.Role === 'Student') {
      allComplaints = allComplaints.filter((c) => c.Student_ID === actor.ID);
    } else if (actor.Role === 'Staff') {
      allComplaints = allComplaints.filter((c) => c.AssignedStaff_ID === actor.ID);
    }

    // Apply filters
    const filtered = allComplaints.filter((c) => {
      if (DateFrom && c.CreatedAt && new Date(c.CreatedAt) < new Date(DateFrom)) return false;
      if (DateTo) {
        const end = new Date(DateTo);
        end.setHours(23, 59, 59, 999);
        if (c.CreatedAt && new Date(c.CreatedAt) > end) return false;
      }
      if (DepartmentID && c.Department_ID !== DepartmentID) return false;
      if (Category && c.Category !== Category) return false;
      if (Priority && c.Priority !== Priority) return false;
      if (Status && c.Status !== Status) return false;
      return true;
    });

    const nowMs = Date.now();
    let submitted = 0;
    let underReview = 0;
    let assigned = 0;
    let inProgress = 0;
    let resolved = 0;
    let closed = 0;
    let rejected = 0;
    let reopened = 0;
    let critical = 0;
    let overdue = 0;
    let totalResHours = 0;
    let resCount = 0;

    const catCounts = new Map();
    const deptCounts = new Map();
    const prioCounts = new Map([['Low', 0], ['Medium', 0], ['High', 0], ['Critical', 0]]);
    const monthMap = new Map();

    for (const c of filtered) {
      if (c.Status === 'Submitted') submitted++;
      else if (c.Status === 'Under Review') underReview++;
      else if (c.Status === 'Assigned') assigned++;
      else if (c.Status === 'In Progress') inProgress++;
      else if (c.Status === 'Resolved') resolved++;
      else if (c.Status === 'Closed') closed++;
      else if (c.Status === 'Rejected') rejected++;
      else if (c.Status === 'Reopened') reopened++;

      if (c.Priority === 'Critical') critical++;
      if (!['Resolved', 'Closed', 'Rejected'].includes(c.Status) && c.DueAt && new Date(c.DueAt).getTime() < nowMs) {
        overdue++;
      }

      if (c.ResolvedAt && c.CreatedAt) {
        const hrs = Math.max(0, (new Date(c.ResolvedAt).getTime() - new Date(c.CreatedAt).getTime()) / 3600000);
        totalResHours += hrs;
        resCount++;
      }

      catCounts.set(c.Category || 'Other', (catCounts.get(c.Category || 'Other') || 0) + 1);
      const dName = deptMap.get(c.Department_ID) || 'Unassigned';
      deptCounts.set(dName, (deptCounts.get(dName) || 0) + 1);
      prioCounts.set(c.Priority || 'Medium', (prioCounts.get(c.Priority || 'Medium') || 0) + 1);

      const monthKey = c.CreatedAt ? String(c.CreatedAt).slice(0, 7) : 'Unknown';
      if (!monthMap.has(monthKey)) monthMap.set(monthKey, { Month: monthKey, Total: 0, Resolved: 0 });
      const mObj = monthMap.get(monthKey);
      mObj.Total += 1;
      if (['Resolved', 'Closed'].includes(c.Status)) mObj.Resolved += 1;
    }

    // Feedback analytics scoped to filtered complaints
    const filteredIds = new Set(filtered.map((c) => c.ID));
    const scopedFeedback = feedbacks.filter((f) => filteredIds.has(f.Complaint_ID));
    const avgFeedback = scopedFeedback.length
      ? Number((scopedFeedback.reduce((s, f) => s + Number(f.Rating || 0), 0) / scopedFeedback.length).toFixed(2))
      : 0;
    const resolvedConfRate = scopedFeedback.length
      ? Number(((scopedFeedback.filter((f) => f.IsIssueResolved).length / scopedFeedback.length) * 100).toFixed(2))
      : 0;

    // Staff Workload (meaningful for Admin & Staff)
    const staffUsers = users.filter((u) => u.Role === 'Staff' && u.IsActive);
    const staffWorkload = staffUsers
      .filter((s) => actor.Role === 'Admin' || s.ID === actor.ID)
      .map((s) => {
        const mine = filtered.filter((c) => c.AssignedStaff_ID === s.ID);
        const sRes = mine.filter((c) => c.ResolvedAt && c.CreatedAt);
        const avgH = sRes.length
          ? Number((sRes.reduce((acc, c) => acc + (new Date(c.ResolvedAt) - new Date(c.CreatedAt)) / 3600000, 0) / sRes.length).toFixed(2))
          : 0;
        return {
          StaffID: s.ID,
          StaffName: s.FullName,
          DepartmentName: deptMap.get(s.Department_ID) || 'General',
          TotalAssigned: mine.length,
          Pending: mine.filter((c) => ['Assigned', 'Under Review', 'Reopened'].includes(c.Status)).length,
          InProgress: mine.filter((c) => c.Status === 'In Progress').length,
          Resolved: mine.filter((c) => ['Resolved', 'Closed'].includes(c.Status)).length,
          AvgHours: avgH
        };
      });

    return {
      TotalComplaints: filtered.length,
      SubmittedCount: submitted,
      UnderReviewCount: underReview,
      AssignedCount: assigned,
      InProgressCount: inProgress,
      PendingCount: submitted + underReview + assigned + inProgress + reopened,
      ResolvedCount: resolved + closed,
      ClosedCount: closed,
      RejectedCount: rejected,
      ReopenedCount: reopened,
      CriticalCount: critical,
      OverdueCount: overdue,
      AvgResolutionHours: resCount ? Number((totalResHours / resCount).toFixed(2)) : 0,
      AvgFeedbackRating: avgFeedback,
      FeedbackCount: scopedFeedback.length,
      ResolvedConfirmationRate: resolvedConfRate,
      PendingRegistrationsCount: actor.Role === 'Admin'
        ? users.filter((u) => u.ApprovalStatus === 'Pending').length
        : 0,
      ByCategory: Array.from(catCounts.entries()).map(([Name, Count]) => ({ Name, Count })).sort((a, b) => b.Count - a.Count),
      ByDepartment: Array.from(deptCounts.entries()).map(([Name, Count]) => ({ Name, Count })).sort((a, b) => b.Count - a.Count),
      ByPriority: Array.from(prioCounts.entries()).map(([Name, Count]) => ({ Name, Count })),
      MonthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.Month.localeCompare(b.Month)),
      StaffWorkload: staffWorkload
    };
  });

  // Function: getIntegrationStatus
  this.on('getIntegrationStatus', async (req) => {
    const actor = await resolveCurrentUser(req);
    if (!actor || actor.Role !== 'Admin') {
      return req.reject(403, 'Only administrators can inspect integration status.');
    }
    const aiConfigured = isSapAiCoreConfigured();
    return {
      AI: {
        Name: 'SAP AI Core / Generative AI Hub',
        Mode: aiConfigured ? 'SAP AI Core Live' : 'Rule-Based Recommendation Fallback',
        Configured: aiConfigured,
        Details: aiConfigured
          ? `Deployment ${process.env.SAP_AICORE_DEPLOYMENT_ID} active.`
          : 'SAP AI Core credentials not configured; using transparent local rule-based classification.'
      },
      Email: getEmailStatus(),
      BPAWorkflow: getBpaStatus(),
      IntSuite: getIntegrationSuiteStatus()
    };
  });
});
