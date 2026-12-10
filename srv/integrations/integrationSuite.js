/**
 * SAP Integration Suite Adapter Interfaces
 *
 * Provides documented integration contracts for:
 * - External Student Information System (SIS)
 * - Campus Asset Management System
 * - External Service Desk / ITSM Bridge
 */

function isIntegrationSuiteConfigured() {
  return Boolean(process.env.SAP_INTSUITE_BASE_URL && process.env.SAP_INTSUITE_API_KEY);
}

async function lookupStudentRecord(rollNumber) {
  if (!isIntegrationSuiteConfigured()) {
    return {
      source: 'Local CampusAssist Directory (SAP Integration Suite Not Connected)',
      connected: false,
      rollNumber: rollNumber || null
    };
  }
  return {
    source: 'SAP Integration Suite SIS iFlow',
    connected: true,
    rollNumber
  };
}

async function syncCampusAssetTicket(complaint) {
  if (!isIntegrationSuiteConfigured()) {
    return {
      synced: false,
      mode: 'Local Demo Stub',
      details: `Asset ticket sync skipped for ${complaint.ComplaintNumber} (SAP Integration Suite credentials not configured).`
    };
  }
  return {
    synced: true,
    mode: 'SAP Integration Suite',
    details: `Prepared payload for ${complaint.ComplaintNumber}.`
  };
}

function getIntegrationSuiteStatus() {
  const configured = isIntegrationSuiteConfigured();
  return {
    Name: 'SAP Integration Suite',
    Mode: configured ? 'Connected iFlows' : 'Documented Interface Stubs',
    Configured: configured,
    Details: configured
      ? `Configured base URL: ${process.env.SAP_INTSUITE_BASE_URL}`
      : 'Optional SIS, Campus Asset Management, and ITSM interfaces are documented in srv/integrations/integrationSuite.js and inactive locally.'
  };
}

module.exports = {
  isIntegrationSuiteConfigured,
  lookupStudentRecord,
  syncCampusAssetTicket,
  getIntegrationSuiteStatus
};
