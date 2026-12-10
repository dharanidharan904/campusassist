/**
 * Optional Email Notification Adapter
 *
 * Never claims emails were sent unless an external SMTP/Webhook service is configured.
 */

function isEmailConfigured() {
  return Boolean(process.env.EMAIL_WEBHOOK_URL || (process.env.SMTP_HOST && process.env.SMTP_USER));
}

async function dispatchEmailNotification({ to, subject, body }) {
  if (!isEmailConfigured()) {
    return {
      delivered: false,
      status: 'not_configured',
      message: 'Email transport not configured; stored as in-app notification only.'
    };
  }

  if (process.env.EMAIL_WEBHOOK_URL) {
    try {
      const resp = await fetch(process.env.EMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'noreply@campusassist.edu',
          to,
          subject,
          text: body
        })
      });
      return {
        delivered: resp.ok,
        status: resp.ok ? 'sent_via_webhook' : `webhook_http_${resp.status}`,
        message: resp.ok ? 'Dispatched via configured email webhook.' : `Webhook returned HTTP ${resp.status}`
      };
    } catch (err) {
      return {
        delivered: false,
        status: 'delivery_error',
        message: err.message
      };
    }
  }

  return {
    delivered: false,
    status: 'smtp_adapter_ready',
    message: 'SMTP environment variables detected; configure relay transport for live delivery.'
  };
}

function getEmailStatus() {
  const configured = isEmailConfigured();
  return {
    Name: 'Email Notification Service',
    Mode: configured ? 'Configured External Relay' : 'In-App Only (Email Not Configured)',
    Configured: configured,
    Details: configured
      ? 'External email webhook or SMTP configuration detected.'
      : 'No SMTP or SAP Integration Suite email webhook configured. Notifications are delivered in-app.'
  };
}

module.exports = {
  isEmailConfigured,
  dispatchEmailNotification,
  getEmailStatus
};
