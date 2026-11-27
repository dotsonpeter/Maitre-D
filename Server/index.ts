import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { parseNaturalLanguage } from './neuralParser';

const app = express();
app.use(cors());
app.use(express.json());

interface Table {
  id: number;
  section: number;
  capacity: number;
  type: 'ROUND' | 'TABLE' | 'BOOTH';
  status: 'AVAILABLE' | 'SEATED' | 'DIRTY';
  current_guests: number;
  seated_at: string | null;
  reserved_at: string | null;
}

interface OperatingHours {
  first_seating_time: string;
  last_seating_time: string;
}

// Initialize exact 22-table, 4-section floor plan
let tables: Table[] = [
  // Section 1: 1 round 6-top, 2 4-top tables, 2 4-top booths
  { id: 1, section: 1, capacity: 6, type: 'ROUND', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 2, section: 1, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 3, section: 1, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 4, section: 1, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 5, section: 1, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },

  // Section 2: 3 4-top tables, 3 4-top booths
  { id: 6, section: 2, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 7, section: 2, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 8, section: 2, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 9, section: 2, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 10, section: 2, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 11, section: 2, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },

  // Section 3: 3 4-top tables, 3 4-top booths
  { id: 12, section: 3, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 13, section: 3, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 14, section: 3, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 15, section: 3, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 16, section: 3, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 17, section: 3, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },

  // Section 4: 1 round 6-top, 2 4-top tables, 2 4-top booths
  { id: 18, section: 4, capacity: 6, type: 'ROUND', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 19, section: 4, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 20, section: 4, capacity: 4, type: 'TABLE', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 21, section: 4, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
  { id: 22, section: 4, capacity: 4, type: 'BOOTH', status: 'AVAILABLE', current_guests: 0, seated_at: null, reserved_at: null },
];

let operatingHours: OperatingHours = {
  first_seating_time: '17:00',
  last_seating_time: '22:00',
};

function loadAgentSpec(): any {
  const yamlPath = path.join(__dirname, '../agent/maitre_d.agent.yaml');
  const raw = fs.readFileSync(yamlPath, 'utf8');
  return yaml.load(raw);
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function getSectionCounts(): Record<number, number> {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const t of tables) {
    if (t.status === 'SEATED') {
      counts[t.section] += t.current_guests;
    }
  }
  return counts;
}

function evaluateSeating(partySize: number, seatingTime: string, preference: 'BOOTH' | 'TABLE' | 'ANY') {
  const spec = loadAgentSpec();
  const trace: string[] = [];
  const blockWindow: number = spec.parameters?.reservation_block_window_minutes ?? 90;
  const largeThreshold: number = spec.parameters?.large_party_threshold ?? 6;

  trace.push(`[YAML SPEC LOADED] v${spec.agent.version} | Block Window: ${blockWindow}m | Large Party Threshold: >${largeThreshold}`);
  trace.push(`[FACTS] Party Size: ${partySize}, Seating Time: ${seatingTime}, Preference: ${preference}`);

  // 1. Policy: enforce_operating_hours
  const reqMins = timeToMinutes(seatingTime);
  const firstMins = timeToMinutes(operatingHours.first_seating_time);
  const lastMins = timeToMinutes(operatingHours.last_seating_time);

  if (reqMins < firstMins || reqMins > lastMins) {
    trace.push(`[POLICY VIOLATION: enforce_operating_hours] ${seatingTime} is outside ${operatingHours.first_seating_time}–${operatingHours.last_seating_time}. Request REJECTED.`);
    return { success: false, message: `Seating closed at ${seatingTime}. Hours: ${operatingHours.first_seating_time}–${operatingHours.last_seating_time}.`, trace };
  }
  trace.push(`[POLICY PASS: enforce_operating_hours] ${seatingTime} is within operating window (${operatingHours.first_seating_time}–${operatingHours.last_seating_time}).`);

  const sectionCounts = getSectionCounts();
  trace.push(`[SECTION COUNTS] S1: ${sectionCounts[1]}, S2: ${sectionCounts[2]}, S3: ${sectionCounts[3]}, S4: ${sectionCounts[4]}`);

  // 2. Filter candidate tables by Availability & 90-min Reservation Block
  const availableTables = tables.filter(t => {
    if (t.status !== 'AVAILABLE') {
      trace.push(`  - Skip Table ${t.id} (Sec ${t.section}): Status is ${t.status} [strict_dirty_table_lockout].`);
      return false;
    }
    if (t.reserved_at) {
      const resMins = timeToMinutes(t.reserved_at);
      const diff = resMins - reqMins;
      if (diff >= 0 && diff < blockWindow) {
        trace.push(`  - Skip Table ${t.id} (Sec ${t.section}): Reserved at ${t.reserved_at} (${diff}m away < ${blockWindow}m window) [reservation_90_min_buffer].`);
        return false;
      }
      if (diff < 0 && Math.abs(diff) < blockWindow) {
        trace.push(`  - Skip Table ${t.id} (Sec ${t.section}): Occupied by ${t.reserved_at} reservation [reservation_90_min_buffer].`);
        return false;
      }
    }
    return true;
  });

  // 3. Large Party Logic (party_size > 6): Combine multiple non-booth 4-tops
  if (partySize > largeThreshold) {
    const neededTables = Math.ceil(partySize / 4);
    trace.push(`[LARGE PARTY MODE] Party of ${partySize} (> ${largeThreshold}) requires ${neededTables} combined non-booth 4-top tables.`);

    const fourTopTables = availableTables.filter(t => t.capacity === 4 && t.type === 'TABLE');
    if (fourTopTables.length < neededTables) {
      trace.push(`[ESCALATE] Only ${fourTopTables.length} non-booth 4-tops available (need ${neededTables}).`);
      return { success: false, message: `Not enough non-booth 4-tops available to combine for a party of ${partySize}.`, trace };
    }

    const sectionsOrder = [1, 2, 3, 4].sort((a, b) => sectionCounts[a] - sectionCounts[b]);
    let chosenCombo: Table[] = [];

    for (const sec of sectionsOrder) {
      const secCandidates = fourTopTables.filter(t => t.section === sec);
      if (secCandidates.length >= neededTables) {
        chosenCombo = secCandidates.slice(0, neededTables);
        trace.push(`[SECTION BALANCE] Section ${sec} (lowest active count: ${sectionCounts[sec]}) can accommodate all ${neededTables} tables: [${chosenCombo.map(t => 'T' + t.id).join(', ')}].`);
        break;
      }
    }

    if (chosenCombo.length === 0) {
      const sortedAcrossSections = fourTopTables.sort((a, b) => sectionCounts[a.section] - sectionCounts[b.section] || a.id - b.id);
      chosenCombo = sortedAcrossSections.slice(0, neededTables);
      trace.push(`[CROSS-SECTION COMBINE] Combined lowest-count section 4-tops: [${chosenCombo.map(t => `T${t.id}(S${t.section})`).join(', ')}].`);
    }

    let remainingGuests = partySize;
    for (const t of chosenCombo) {
      const assigned = Math.min(4, remainingGuests);
      remainingGuests -= assigned;
      t.status = 'SEATED';
      t.current_guests = assigned;
      t.seated_at = seatingTime;
    }

    const tableLabels = chosenCombo.map(t => `Table ${t.id} (Sec ${t.section})`).join(' + ');
    trace.push(`[COMMITTED] Seated party of ${partySize} at ${tableLabels}.`);
    return { success: true, message: `Seated party of ${partySize} at combined tables: ${tableLabels}.`, trace };
  }

  // 4. Standard Party Logic (party_size <= 6)
  let candidates = availableTables.filter(t => {
    if (t.capacity < partySize) {
      trace.push(`  - Skip Table ${t.id}: Capacity ${t.capacity} < ${partySize} [single_table_capacity_rule].`);
      return false;
    }
    if (partySize <= 4 && preference !== 'ANY' && t.type !== preference) {
      trace.push(`  - Skip Table ${t.id}: Type ${t.type} != requested ${preference} [preference_for_small_parties].`);
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    trace.push(`[ESCALATE] Zero eligible tables match capacity, preference, and availability rules.`);
    return { success: false, message: `No tables available matching party size ${partySize} and preference (${preference}).`, trace };
  }

  candidates.sort((a, b) => {
    const secDiff = sectionCounts[a.section] - sectionCounts[b.section];
    if (secDiff !== 0) return secDiff;
    return a.capacity - b.capacity;
  });

  const chosen = candidates[0];
  chosen.status = 'SEATED';
  chosen.current_guests = partySize;
  chosen.seated_at = seatingTime;

  trace.push(`[SECTION BALANCE WINNER] Selected Table ${chosen.id} in Section ${chosen.section} (${chosen.type}, ${chosen.capacity}-top) — Section ${chosen.section} had ${sectionCounts[chosen.section]} active guests.`);
  return {
    success: true,
    message: `Seated party of ${partySize} at Table ${chosen.id} (Section ${chosen.section} • ${chosen.type}).`,
    trace
  };
}

// --- API ENDPOINTS ---

app.get('/api/floor', (_req, res) => {
  res.json({
    tables,
    operatingHours,
    sectionCounts: getSectionCounts(),
    yamlSpec: fs.readFileSync(path.join(__dirname, '../agent/maitre_d.agent.yaml'), 'utf8')
  });
});

app.post('/api/customer/seat', (req, res) => {
  const { party_size, seating_time, seating_preference } = req.body;
  const pref = Number(party_size) <= 4 ? (seating_preference || 'ANY') : 'ANY';
  const result = evaluateSeating(Number(party_size), seating_time, pref);
  res.json({ ...result, tables, operatingHours, sectionCounts: getSectionCounts() });
});

app.post('/api/host/hours', (req, res) => {
  const { first_seating_time, last_seating_time } = req.body;
  operatingHours = { first_seating_time, last_seating_time };
  const trace = [
    `[HOST ACTION: SET_OPERATING_HOURS] Updated seating window to ${first_seating_time} – ${last_seating_time}.`
  ];
  res.json({ success: true, message: `Operating hours set: ${first_seating_time} to ${last_seating_time}.`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
});

app.post('/api/host/reserve', (req, res) => {
  const { table_ids, reservation_time } = req.body;
  const trace: string[] = [];
  const updated: number[] = [];

  for (const id of table_ids) {
    const t = tables.find(tbl => tbl.id === Number(id));
    if (t) {
      t.reserved_at = reservation_time;
      updated.push(t.id);
      trace.push(`[HOST ACTION: ADD_RESERVATION] Table ${t.id} (Sec ${t.section}) blocked for ${reservation_time} reservation (90-min prior lockout active).`);
    }
  }
  res.json({ success: true, message: `Blocked Table(s) ${updated.join(', ')} for ${reservation_time}.`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
});

app.post('/api/host/table-state', (req, res) => {
  const { table_id, action } = req.body;
  const t = tables.find(tbl => tbl.id === Number(table_id));
  if (!t) return res.status(404).json({ success: false, message: 'Table not found' });

  const trace: string[] = [];
  if (action === 'MARK_DIRTY') {
    t.status = 'DIRTY';
    t.current_guests = 0;
    t.seated_at = null;
    trace.push(`[FLOOR EVENT] Guests departed Table ${t.id}. Status set to DIRTY. Locked from reseating until Host clearance.`);
  } else if (action === 'CLEAR') {
    t.status = 'AVAILABLE';
    t.current_guests = 0;
    t.seated_at = null;
    trace.push(`[HOST ACTION: TABLE_CLEARED] Host confirmed Table ${t.id} (Sec ${t.section}) is bussed and AVAILABLE for reseating.`);
  } else if (action === 'CANCEL_RESERVATION') {
    t.reserved_at = null;
    trace.push(`[HOST ACTION: CLEAR_RESERVATION] Removed reservation hold on Table ${t.id}.`);
  }

  res.json({ success: true, message: `Table ${t.id} updated (${action}).`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
});

app.post('/api/nl-command', async (req, res) => {
  const { text, role } = req.body;
  const facts = await parseNaturalLanguage(text, role);
  const trace: string[] = [
    `[NEURAL PARSER: ${facts.parser_used}] Extracted JSON facts: ${JSON.stringify(facts)}`
  ];

  if (facts.intent === 'SEAT_PARTY' && facts.party_size && facts.seating_time) {
    const evalRes = evaluateSeating(facts.party_size, facts.seating_time, facts.seating_preference || 'ANY');
    return res.json({ ...evalRes, trace: [...trace, ...evalRes.trace], tables, operatingHours, sectionCounts: getSectionCounts() });
  }

  if (facts.intent === 'TABLE_CLEARED' && facts.table_ids?.length) {
    for (const id of facts.table_ids) {
      const t = tables.find(tbl => tbl.id === id);
      if (t) {
        t.status = 'AVAILABLE';
        t.current_guests = 0;
        t.seated_at = null;
        trace.push(`[HOST ACTION: TABLE_CLEARED] Table ${t.id} marked AVAILABLE.`);
      }
    }
    return res.json({ success: true, message: `Cleared Table(s) ${facts.table_ids.join(', ')}.`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
  }

  if (facts.intent === 'ADD_RESERVATION' && facts.table_ids?.length && facts.reservation_time) {
    for (const id of facts.table_ids) {
      const t = tables.find(tbl => tbl.id === id);
      if (t) {
        t.reserved_at = facts.reservation_time;
        trace.push(`[HOST ACTION: ADD_RESERVATION] Table ${t.id} blocked for ${facts.reservation_time}.`);
      }
    }
    return res.json({ success: true, message: `Reserved Table(s) ${facts.table_ids.join(', ')} at ${facts.reservation_time}.`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
  }

  if (facts.intent === 'SET_OPERATING_HOURS' && facts.first_seating_time && facts.last_seating_time) {
    operatingHours = { first_seating_time: facts.first_seating_time, last_seating_time: facts.last_seating_time };
    trace.push(`[HOST ACTION: SET_OPERATING_HOURS] Window set to ${facts.first_seating_time} – ${facts.last_seating_time}.`);
    return res.json({ success: true, message: `Hours updated.`, trace, tables, operatingHours, sectionCounts: getSectionCounts() });
  }

  res.json({ success: false, message: 'Could not map command to a valid agent action.', trace, tables, operatingHours, sectionCounts: getSectionCounts() });
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, '../ui/index.html'));
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Neuro-Symbolic Maître D' running at http://localhost:${PORT}`);
});
