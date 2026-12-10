const path = require('path');
const fs = require('fs');
const cds = require('@sap/cds');
const express = require('express');
const Busboy = require('busboy');
const { registerAuthRoutes, resolveUserFromRequest } = require('./auth');
const { seedDatabase } = require('./seed');
const {
  ALLOWED_UPLOAD_EXTENSIONS,
  ALLOWED_UPLOAD_MIMES,
  MAX_UPLOAD_BYTES,
  sanitizeFileName
} = require('./utils/validation');
const { toCsv } = require('./utils/csv');
const { getDbEntities } = require('./utils/entities');

const UPLOADS_DIR = path.resolve(process.env.CAMPUSASSIST_UPLOADS_DIR || path.join(__dirname, '..', 'uploads'));
const WEBAPP_DIR = path.resolve(__dirname, '..', 'app', 'campusassist', 'webapp');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function registerCustomRoutes(app) {
  app.set('trust proxy', 1);
  // Serve SAPUI5 application at root and /app/campusassist/webapp
  if (fs.existsSync(WEBAPP_DIR)) {
    const staticOpts = { etag: true, maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') };
    app.use('/app/campusassist/webapp', express.static(WEBAPP_DIR, staticOpts));
    app.use('/', express.static(WEBAPP_DIR, staticOpts));
  }

  // Health endpoint
  app.get('/api/health', async (req, res) => {
    res.json({
      status: 'ok',
      service: 'CampusAssist CAP Backend',
      timestamp: new Date().toISOString()
    });
  });

  // Authentication REST endpoints
  registerAuthRoutes(app);

  // Secure attachment upload endpoint
  app.post('/api/complaints/:id/attachments', async (req, res) => {
    try {
      const user = await resolveUserFromRequest(req);
      if (!user) return res.status(401).json({ error: 'Authentication required.' });

      const complaintId = req.params.id;
      const db = await cds.connect.to('db');
      const { Complaints, Attachments, AuditLogs } = getDbEntities(db);

      const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: complaintId }));
      if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

      const isAuthorized =
        user.Role === 'Admin' ||
        (user.Role === 'Student' && complaint.Student_ID === user.ID) ||
        (user.Role === 'Staff' && complaint.AssignedStaff_ID === user.ID);

      if (!isAuthorized) {
        return res.status(403).json({ error: 'You are not authorized to attach files to this complaint.' });
      }

      const contentType = req.headers['content-type'] || '';
      if (!contentType.includes('multipart/form-data')) {
        return res.status(400).json({ error: 'Expected multipart/form-data upload.' });
      }

      const busboy = Busboy({
        headers: req.headers,
        limits: { files: 1, fileSize: MAX_UPLOAD_BYTES }
      });

      let handled = false;
      let uploadError = null;
      let savedRecord = null;

      busboy.on('file', (fieldname, file, info) => {
        if (handled) {
          file.resume();
          return;
        }
        handled = true;

        const originalName = sanitizeFileName(info.filename || 'upload');
        const ext = path.extname(originalName).toLowerCase();
        const mimeType = String(info.mimeType || '').toLowerCase();

        if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_MIMES.has(mimeType)) {
          uploadError = {
            status: 400,
            message: 'Unsupported file type. Allowed: JPG, PNG, WEBP, PDF, TXT.'
          };
          file.resume();
          return;
        }

        const storedFileName = `${cds.utils.uuid()}${ext}`;
        const destPath = path.join(UPLOADS_DIR, storedFileName);
        let size = 0;
        let truncated = false;

        const writeStream = fs.createWriteStream(destPath);
        file.on('data', (chunk) => {
          size += chunk.length;
        });
        file.on('limit', () => {
          truncated = true;
          uploadError = {
            status: 413,
            message: `File exceeds maximum allowed size of ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`
          };
          writeStream.destroy();
          fs.unlink(destPath, () => {});
        });
        file.pipe(writeStream);

        writeStream.on('finish', async () => {
          if (truncated || uploadError) return;
          try {
            const attId = cds.utils.uuid();
            const entry = {
              ID: attId,
              Complaint_ID: complaintId,
              FileName: originalName,
              FileType: mimeType,
              FileSize: size,
              StorageReference: storedFileName,
              UploadedByID: user.ID
            };
            await db.run(INSERT.into(Attachments).entries(entry));
            await db.run(
              INSERT.into(AuditLogs).entries({
                ID: cds.utils.uuid(),
                User_ID: user.ID,
                UserName: user.FullName,
                UserRole: user.Role,
                Action: 'ATTACHMENT_UPLOADED',
                EntityName: 'Attachments',
                EntityID: attId,
                Details: `Uploaded ${originalName} (${size} bytes) to ${complaint.ComplaintNumber}.`
              })
            );
            savedRecord = entry;
            if (!res.headersSent) {
              res.status(201).json(savedRecord);
            }
          } catch (dbErr) {
            fs.unlink(destPath, () => {});
            if (!res.headersSent) {
              res.status(500).json({ error: 'Failed to save attachment metadata.' });
            }
          }
        });
      });

      busboy.on('finish', () => {
        if (uploadError && !res.headersSent) {
          return res.status(uploadError.status).json({ error: uploadError.message });
        }
        if (!handled && !res.headersSent) {
          return res.status(400).json({ error: 'No file provided in upload request.' });
        }
      });

      busboy.on('error', () => {
        if (!res.headersSent) {
          res.status(400).json({ error: 'Invalid upload payload.' });
        }
      });

      req.pipe(busboy);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Attachment upload failed.' });
      }
    }
  });

  // Secure attachment download endpoint
  app.get('/api/attachments/:id/download', async (req, res) => {
    try {
      const user = await resolveUserFromRequest(req);
      if (!user) return res.status(401).json({ error: 'Authentication required.' });

      const db = await cds.connect.to('db');
      const { Attachments, Complaints } = getDbEntities(db);
      const att = await db.run(SELECT.one.from(Attachments).where({ ID: req.params.id }));
      if (!att) return res.status(404).json({ error: 'Attachment not found.' });

      const complaint = await db.run(SELECT.one.from(Complaints).where({ ID: att.Complaint_ID }));
      if (!complaint) return res.status(404).json({ error: 'Parent complaint not found.' });

      const isAuthorized =
        user.Role === 'Admin' ||
        (user.Role === 'Student' && complaint.Student_ID === user.ID) ||
        (user.Role === 'Staff' && complaint.AssignedStaff_ID === user.ID);

      if (!isAuthorized) {
        return res.status(403).json({ error: 'You are not authorized to access this attachment.' });
      }

      const filePath = path.resolve(UPLOADS_DIR, path.basename(att.StorageReference));
      if (!filePath.startsWith(UPLOADS_DIR) || !fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Stored file not found on disk.' });
      }

      res.setHeader('Content-Type', att.FileType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${sanitizeFileName(att.FileName)}"`);
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(500).json({ error: 'Failed to download attachment.' });
    }
  });

  // Admin CSV Export endpoint
  app.get('/api/reports/export', async (req, res) => {
    try {
      const user = await resolveUserFromRequest(req);
      if (!user) return res.status(401).json({ error: 'Authentication required.' });
      if (user.Role !== 'Admin') {
        return res.status(403).json({ error: 'Only administrators can export reports.' });
      }

      const type = String(req.query.type || 'complaints').toLowerCase();
      const db = await cds.connect.to('db');
      const { Complaints, Departments, Users, Feedback, AuditLogs } = getDbEntities(db);

      const [complaints, departments, users, feedbacks] = await Promise.all([
        db.run(SELECT.from(Complaints).orderBy('CreatedAt desc')),
        db.run(SELECT.from(Departments)),
        db.run(SELECT.from(Users)),
        db.run(SELECT.from(Feedback))
      ]);

      const deptMap = new Map(departments.map((d) => [d.ID, d.DepartmentName]));
      const userMap = new Map(users.map((u) => [u.ID, u]));

      let csvContent = '';
      let fileName = 'campusassist-report.csv';

      if (type === 'departments') {
        fileName = 'campusassist-departments-report.csv';
        const rows = departments.map((d) => {
          const dComplaints = complaints.filter((c) => c.Department_ID === d.ID);
          const resolved = dComplaints.filter((c) => ['Resolved', 'Closed'].includes(c.Status));
          return {
            DepartmentName: d.DepartmentName,
            SLAHours: d.SLAHours,
            TotalComplaints: dComplaints.length,
            Pending: dComplaints.filter((c) => !['Resolved', 'Closed', 'Rejected'].includes(c.Status)).length,
            Resolved: resolved.length
          };
        });
        csvContent = toCsv([
          { label: 'Department', key: 'DepartmentName' },
          { label: 'SLA Hours', key: 'SLAHours' },
          { label: 'Total Complaints', key: 'TotalComplaints' },
          { label: 'Pending', key: 'Pending' },
          { label: 'Resolved', key: 'Resolved' }
        ], rows);
      } else if (type === 'staff') {
        fileName = 'campusassist-staff-performance.csv';
        const rows = users.filter((u) => u.Role === 'Staff').map((s) => {
          const mine = complaints.filter((c) => c.AssignedStaff_ID === s.ID);
          const resList = mine.filter((c) => c.ResolvedAt && c.CreatedAt);
          const avgH = resList.length
            ? (resList.reduce((acc, c) => acc + (new Date(c.ResolvedAt) - new Date(c.CreatedAt)) / 3600000, 0) / resList.length).toFixed(2)
            : '0.00';
          return {
            StaffName: s.FullName,
            Email: s.Email,
            Department: deptMap.get(s.Department_ID) || 'Unassigned',
            Active: s.IsActive ? 'Yes' : 'No',
            TotalAssigned: mine.length,
            Resolved: mine.filter((c) => ['Resolved', 'Closed'].includes(c.Status)).length,
            AvgResolutionHours: avgH
          };
        });
        csvContent = toCsv([
          { label: 'Staff Name', key: 'StaffName' },
          { label: 'Email', key: 'Email' },
          { label: 'Department', key: 'Department' },
          { label: 'Active', key: 'Active' },
          { label: 'Total Assigned', key: 'TotalAssigned' },
          { label: 'Resolved', key: 'Resolved' },
          { label: 'Avg Resolution Hours', key: 'AvgResolutionHours' }
        ], rows);
      } else if (type === 'feedback') {
        fileName = 'campusassist-feedback-report.csv';
        const compMap = new Map(complaints.map((c) => [c.ID, c]));
        const rows = feedbacks.map((f) => {
          const comp = compMap.get(f.Complaint_ID);
          const stu = userMap.get(f.Student_ID);
          return {
            ComplaintNumber: comp?.ComplaintNumber || '',
            Title: comp?.Title || '',
            Student: stu?.FullName || '',
            Rating: f.Rating,
            IssueResolved: f.IsIssueResolved ? 'Yes' : 'No',
            Comments: f.Comments || '',
            CreatedAt: f.CreatedAt || ''
          };
        });
        csvContent = toCsv([
          { label: 'Complaint Number', key: 'ComplaintNumber' },
          { label: 'Title', key: 'Title' },
          { label: 'Student', key: 'Student' },
          { label: 'Rating (1-5)', key: 'Rating' },
          { label: 'Issue Resolved', key: 'IssueResolved' },
          { label: 'Comments', key: 'Comments' },
          { label: 'Submitted At', key: 'CreatedAt' }
        ], rows);
      } else {
        fileName = 'campusassist-complaints-report.csv';
        const rows = complaints.map((c) => ({
          ComplaintNumber: c.ComplaintNumber,
          Title: c.Title,
          Category: c.Category,
          Priority: c.Priority,
          Status: c.Status,
          Location: c.Location,
          RoomNumber: c.RoomNumber || '',
          Student: userMap.get(c.Student_ID)?.FullName || '',
          Department: deptMap.get(c.Department_ID) || 'Unassigned',
          AssignedStaff: userMap.get(c.AssignedStaff_ID)?.FullName || 'Unassigned',
          AISource: c.AIRecommendationSource || '',
          CreatedAt: c.CreatedAt || '',
          ResolvedAt: c.ResolvedAt || ''
        }));
        csvContent = toCsv([
          { label: 'Complaint Number', key: 'ComplaintNumber' },
          { label: 'Title', key: 'Title' },
          { label: 'Category', key: 'Category' },
          { label: 'Priority', key: 'Priority' },
          { label: 'Status', key: 'Status' },
          { label: 'Location', key: 'Location' },
          { label: 'Room', key: 'RoomNumber' },
          { label: 'Student', key: 'Student' },
          { label: 'Department', key: 'Department' },
          { label: 'Assigned Staff', key: 'AssignedStaff' },
          { label: 'AI Source', key: 'AISource' },
          { label: 'Created At', key: 'CreatedAt' },
          { label: 'Resolved At', key: 'ResolvedAt' }
        ], rows);
      }

      await db.run(
        INSERT.into(AuditLogs).entries({
          ID: cds.utils.uuid(),
          User_ID: user.ID,
          UserName: user.FullName,
          UserRole: user.Role,
          Action: 'REPORT_EXPORTED',
          EntityName: 'Reports',
          EntityID: type,
          Details: `Exported CSV report '${type}'.`
        })
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(csvContent);
    } catch {
      return res.status(500).json({ error: 'Report export failed.' });
    }
  });
}

if (process.env.CAMPUSASSIST_DB_PATH && (!cds.env.requires?.db || cds.env.requires.db.kind === 'sqlite')) {
  const resolvedDbPath = path.resolve(process.env.CAMPUSASSIST_DB_PATH);
  const dbDir = path.dirname(resolvedDbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  cds.env.requires.db = {
    kind: 'sqlite',
    credentials: { url: resolvedDbPath }
  };
}

async function ensureSqliteSchema() {
  if (cds.env.requires?.db?.kind !== 'sqlite') return;
  const db = await cds.connect.to('db');
  try {
    await db.run('SELECT 1 FROM campusassist_db_Users LIMIT 1');
  } catch {
    const model = await cds.load('*');
    await cds.deploy(model).to(db);
    cds.log('campusassist').info('Deployed SQLite schema automatically.');
  }
}

cds.on('bootstrap', (app) => {
  registerCustomRoutes(app);
});

cds.on('served', async () => {
  try {
    await ensureSqliteSchema();
    const res = await seedDatabase();
    if (res.seeded) {
      cds.log('campusassist').info('Seeded development database:', res.counts);
    }
  } catch (err) {
    cds.log('campusassist').error('Database seeding failed:', err.message);
  }
});

if (require.main === module) {
  cds.server();
}

module.exports = cds.server;
