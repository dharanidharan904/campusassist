/**
 * Safe CSV serialization helper with formula injection neutralization.
 */
function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function toCsv(headers, rows) {
  const lines = [headers.map((h) => sanitizeCsvCell(h.label)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => sanitizeCsvCell(row[h.key])).join(','));
  }
  return lines.join('\r\n');
}

module.exports = { toCsv, sanitizeCsvCell };
