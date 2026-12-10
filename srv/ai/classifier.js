/**
 * Modular AI Classification & Recommendation Service
 *
 * Supports:
 * 1. SAP AI Core / Generative AI Hub (when SAP_AICORE_* environment variables are configured)
 * 2. Local Rule-Based Recommendation Engine fallback (transparently labeled)
 */

const CATEGORY_RULES = [
  {
    category: 'IT and Wi-Fi',
    department: 'IT Support',
    keywords: [
      'wifi', 'wi-fi', 'internet', 'network', 'router', 'hotspot', 'ssid',
      'ethernet', 'lan', 'dns', 'vpn', 'bandwidth', 'slow connection', 'disconnected',
      'portal', 'login', 'erp', 'lms', 'email', 'password reset'
    ],
    steps: '1. Verify access point / router status in the reported block. 2. Check DHCP/DNS and VLAN health. 3. Test signal strength on site and replace faulty patch cable or AP if needed.'
  },
  {
    category: 'Computer Laboratory',
    department: 'Laboratory Operations',
    keywords: [
      'computer', 'pc', 'desktop', 'workstation', 'lab', 'laboratory', 'cse lab',
      'ece lab', 'keyboard', 'mouse', 'monitor', 'cpu', 'boot', 'not starting',
      'os', 'linux', 'windows', 'compiler', 'ide', 'software', 'matlab', 'python', 'bios'
    ],
    steps: '1. Inspect power supply, UPS connection, and monitor cables at the workstation. 2. Run POST/hardware diagnostics or boot recovery. 3. Re-image OS or reinstall required lab software.'
  },
  {
    category: 'Classroom Equipment',
    department: 'Facilities & Maintenance',
    keywords: [
      'projector', 'smartboard', 'smart board', 'hdmi', 'vga', 'microphone', 'mic',
      'speaker', 'audio', 'podium', 'whiteboard', 'blackboard', 'ac', 'air conditioner',
      'bench', 'desk', 'chair', 'classroom', 'seminar hall', 'auditorium', 'screen'
    ],
    steps: '1. Check projector bulb/lamp indicator, HDMI/VGA cable, and power outlet. 2. Test classroom audio/AV controller. 3. Replace faulty cable or schedule hardware servicing.'
  },
  {
    category: 'Library',
    department: 'Library Services',
    keywords: [
      'library', 'book', 'books', 'journal', 'catalog', 'opac', 'reading room',
      'borrow', 'issue', 'return', 'library card', 'id card scan', 'kiosk', 'quiet zone',
      'digital library', 'ieee', 'e-resource'
    ],
    steps: '1. Verify student library membership and circulation database record. 2. Inspect OPAC kiosk or reading room facility. 3. Coordinate with head librarian for catalog/shelf update.'
  },
  {
    category: 'Hostel',
    department: 'Hostel Administration',
    keywords: [
      'hostel', 'dorm', 'roommate', 'mess', 'warden', 'curfew', 'bed', 'mattress',
      'cupboard', 'lock', 'door', 'window', 'laundry', 'hostel block', 'common room',
      'drinking water', 'water cooler', 'corridor'
    ],
    steps: '1. Notify the respective hostel block warden/caretaker. 2. Inspect room/corridor facility or mess complaint. 3. Log maintenance work order and confirm resolution with resident.'
  },
  {
    category: 'Electrical',
    department: 'Electrical & Plumbing',
    keywords: [
      'electric', 'electrical', 'power', 'electricity', 'outage', 'blackout', 'switch',
      'socket', 'plug', 'fan', 'light', 'tubelight', 'bulb', 'mcb', 'breaker', 'fuse',
      'spark', 'sparking', 'short circuit', 'shock', 'wiring', 'generator', 'ups'
    ],
    steps: '1. Isolate power at the distribution board / MCB if sparking or short-circuit is suspected. 2. Inspect wiring, switchboard, and fixture safety. 3. Replace defective component and test load.'
  },
  {
    category: 'Plumbing',
    department: 'Electrical & Plumbing',
    keywords: [
      'plumbing', 'water', 'pipe', 'leak', 'leaking', 'tap', 'faucet', 'washroom',
      'toilet', 'bathroom', 'restroom', 'drain', 'drainage', 'clog', 'blocked',
      'flush', 'sink', 'overhead tank', 'seepage', 'flooding'
    ],
    steps: '1. Shut off the local isolation valve if active water leakage is reported. 2. Clear drain blockage or replace damaged washer/valve/pipe joint. 3. Sanitize area and verify zero leakage.'
  }
];

const CRITICAL_TERMS = [
  'fire', 'smoke', 'spark', 'sparking', 'short circuit', 'electric shock',
  'flooding', 'burst pipe', 'gas leak', 'complete outage', 'entire building',
  'server down', 'safety hazard', 'emergency', 'injury'
];

const HIGH_TERMS = [
  'exam', 'examination', 'practical', 'cannot conduct', 'no power', 'no water',
  'broken lock', 'completely down', 'outage', 'urgent', 'blocked',
  'no internet', 'no wifi', 'all computers', 'entire lab'
];

const LOW_TERMS = [
  'minor', 'slight', 'cosmetic', 'suggestion', 'request', 'flickering slightly',
  'loose handle', 'repaint', 'slow sometimes'
];

function isSapAiCoreConfigured() {
  return Boolean(
    process.env.SAP_AICORE_AUTH_URL &&
    process.env.SAP_AICORE_CLIENT_ID &&
    process.env.SAP_AICORE_CLIENT_SECRET &&
    process.env.SAP_AICORE_API_URL &&
    process.env.SAP_AICORE_DEPLOYMENT_ID
  );
}

function buildSummary(title, description, category) {
  const cleanTitle = (title || '').trim();
  const cleanDesc = (description || '').trim().replace(/\s+/g, ' ');
  if (!cleanDesc) {
    return `Student reports a ${category} issue: ${cleanTitle}.`;
  }
  const firstSentence = cleanDesc.split(/(?<=[.!?])\s+/)[0] || cleanDesc;
  const trimmed = firstSentence.length > 180 ? `${firstSentence.slice(0, 177)}...` : firstSentence;
  return `${category} issue: ${trimmed}`;
}

function classifyWithRules(title, description, departments = []) {
  const text = `${title || ''} ${description || ''}`.toLowerCase();

  let bestRule = null;
  let bestScore = 0;
  let matchedTerms = [];

  for (const rule of CATEGORY_RULES) {
    const hits = [];
    for (const kw of rule.keywords) {
      if (text.includes(kw)) {
        // Weight multi-word phrase matches slightly higher
        hits.push({ kw, weight: kw.includes(' ') ? 2 : 1 });
      }
    }
    const score = hits.reduce((sum, h) => sum + h.weight, 0);
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
      matchedTerms = hits.map((h) => h.kw);
    }
  }

  const category = bestRule ? bestRule.category : 'Other';
  const departmentName = bestRule ? bestRule.department : 'Facilities & Maintenance';
  const suggestedSteps = bestRule
    ? bestRule.steps
    : '1. Review complaint details with campus helpdesk coordinator. 2. Route to the relevant campus operations team. 3. Update student with inspection timeline.';

  // Conservative, transparent priority heuristics
  let priority = 'Medium';
  let priorityReason = 'Standard operational issue (default Medium priority).';

  const criticalHits = CRITICAL_TERMS.filter((t) => text.includes(t));
  const highHits = HIGH_TERMS.filter((t) => text.includes(t));
  const lowHits = LOW_TERMS.filter((t) => text.includes(t));

  if (criticalHits.length > 0) {
    priority = 'Critical';
    priorityReason = `Matched safety/critical indicator(s): ${criticalHits.slice(0, 3).join(', ')}. Requires admin verification.`;
  } else if (highHits.length > 0) {
    priority = 'High';
    priorityReason = `Matched high-impact indicator(s): ${highHits.slice(0, 3).join(', ')}.`;
  } else if (lowHits.length > 0) {
    priority = 'Low';
    priorityReason = `Matched low-severity indicator(s): ${lowHits.slice(0, 3).join(', ')}.`;
  }

  const matchedDept = departments.find(
    (d) => d.DepartmentName && d.DepartmentName.toLowerCase() === departmentName.toLowerCase()
  );

  const summary = buildSummary(title, description, category);
  const confidenceNote = matchedTerms.length > 0
    ? `Rule-based match on keywords [${matchedTerms.slice(0, 5).join(', ')}]. ${priorityReason}`
    : `No specific domain keyword matched; routed to default general handling. ${priorityReason}`;

  return {
    Category: category,
    Department: matchedDept ? matchedDept.DepartmentName : departmentName,
    DepartmentID: matchedDept ? matchedDept.ID : null,
    Priority: priority,
    Summary: summary,
    SuggestedSteps: suggestedSteps,
    RecommendationSource: 'Rule-Based Recommendation',
    ConfidenceNote: confidenceNote
  };
}

async function classifyWithSapAiCore(title, description, departments = []) {
  const tokenParams = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: process.env.SAP_AICORE_CLIENT_ID,
    client_secret: process.env.SAP_AICORE_CLIENT_SECRET
  });

  const tokenResp = await fetch(process.env.SAP_AICORE_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenParams.toString()
  });

  if (!tokenResp.ok) {
    throw new Error(`SAP AI Core OAuth failed with HTTP ${tokenResp.status}`);
  }
  const tokenData = await tokenResp.json();
  const accessToken = tokenData.access_token;

  const deptNames = departments.map((d) => d.DepartmentName).join(', ');
  const prompt = [
    'You are CampusAssist AI triage assistant. Return strictly valid JSON with keys:',
    'Category (one of: IT and Wi-Fi, Computer Laboratory, Classroom Equipment, Library, Hostel, Electrical, Plumbing, Other),',
    `Department (best match from: ${deptNames || 'IT Support, Laboratory Operations, Facilities & Maintenance, Library Services, Hostel Administration, Electrical & Plumbing'}),`,
    'Priority (one of: Low, Medium, High, Critical - never exaggerate urgency),',
    'Summary (1 concise sentence),',
    'SuggestedSteps (3 numbered troubleshooting steps).',
    `Complaint Title: ${title}`,
    `Complaint Description: ${description}`
  ].join('\n');

  const baseUrl = process.env.SAP_AICORE_API_URL.replace(/\/$/, '');
  const depId = process.env.SAP_AICORE_DEPLOYMENT_ID;
  const resourceGroup = process.env.SAP_AICORE_RESOURCE_GROUP || 'default';

  const aiResp = await fetch(`${baseUrl}/v2/inference/deployments/${depId}/chat/completions?api-version=2023-05-15`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'AI-Resource-Group': resourceGroup,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.2,
      max_tokens: 350
    })
  });

  if (!aiResp.ok) {
    throw new Error(`SAP AI Core inference failed with HTTP ${aiResp.status}`);
  }

  const aiData = await aiResp.json();
  const rawContent = aiData?.choices?.[0]?.message?.content || '';
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('SAP AI Core response did not contain valid JSON');
  }
  const parsed = JSON.parse(jsonMatch[0]);
  const matchedDept = departments.find(
    (d) => d.DepartmentName && d.DepartmentName.toLowerCase() === String(parsed.Department || '').toLowerCase()
  );

  return {
    Category: parsed.Category || 'Other',
    Department: matchedDept ? matchedDept.DepartmentName : (parsed.Department || 'Facilities & Maintenance'),
    DepartmentID: matchedDept ? matchedDept.ID : null,
    Priority: ['Low', 'Medium', 'High', 'Critical'].includes(parsed.Priority) ? parsed.Priority : 'Medium',
    Summary: String(parsed.Summary || buildSummary(title, description, parsed.Category || 'Other')).slice(0, 580),
    SuggestedSteps: String(parsed.SuggestedSteps || ''),
    RecommendationSource: 'AI Suggested',
    ConfidenceNote: 'Generated via SAP AI Core / Generative AI Hub deployment.'
  };
}

async function classifyComplaint(title, description, departments = []) {
  if (isSapAiCoreConfigured()) {
    try {
      return await classifyWithSapAiCore(title, description, departments);
    } catch (err) {
      const fallback = classifyWithRules(title, description, departments);
      fallback.ConfidenceNote = `SAP AI Core unavailable (${err.message}); fell back to rule engine. ${fallback.ConfidenceNote}`;
      return fallback;
    }
  }
  return classifyWithRules(title, description, departments);
}

module.exports = {
  classifyComplaint,
  classifyWithRules,
  isSapAiCoreConfigured
};
