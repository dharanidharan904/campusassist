const crypto = require('crypto');

const ALLOWED_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const ALLOWED_ROLES = ['Student', 'Staff', 'Admin'];
const ALLOWED_CATEGORIES = [
  'IT and Wi-Fi',
  'Computer Laboratory',
  'Classroom Equipment',
  'Library',
  'Hostel',
  'Electrical',
  'Plumbing',
  'Other'
];

const STATUS_TRANSITIONS = {
  'Submitted': ['Under Review', 'Assigned', 'Rejected'],
  'Under Review': ['Assigned', 'In Progress', 'Rejected'],
  'Assigned': ['In Progress', 'Under Review', 'Rejected'],
  'In Progress': ['Resolved', 'Under Review', 'Assigned'],
  'Resolved': ['Closed', 'Reopened'],
  'Closed': ['Reopened'],
  'Rejected': ['Reopened'],
  'Reopened': ['Under Review', 'Assigned', 'In Progress']
};

const ALLOWED_UPLOAD_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.txt']);
const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain'
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

function hashPassword(password) {
  if (!password || typeof password !== 'string' || password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  const originalBuffer = Buffer.from(originalHex, 'hex');
  if (derivedBuffer.length !== originalBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, originalBuffer);
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function normalizeText(value, maxLen = 500) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, maxLen);
}

function isValidTransition(fromStatus, toStatus) {
  const allowed = STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function sanitizeFileName(name) {
  const base = String(name || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'attachment';
}

module.exports = {
  ALLOWED_PRIORITIES,
  ALLOWED_ROLES,
  ALLOWED_CATEGORIES,
  STATUS_TRANSITIONS,
  ALLOWED_UPLOAD_EXTENSIONS,
  ALLOWED_UPLOAD_MIMES,
  MAX_UPLOAD_BYTES,
  hashPassword,
  verifyPassword,
  isValidEmail,
  normalizeText,
  isValidTransition,
  sanitizeFileName
};
