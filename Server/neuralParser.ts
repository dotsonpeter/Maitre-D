import dotenv from 'dotenv';
dotenv.config();

export interface ParsedFacts {
  intent: 'SEAT_PARTY' | 'ADD_RESERVATION' | 'TABLE_CLEARED' | 'SET_OPERATING_HOURS' | 'STATUS_QUERY';
  party_size?: number;
  seating_time?: string;
  seating_preference?: 'BOOTH' | 'TABLE' | 'ANY';
  table_ids?: number[];
  reservation_time?: string;
  first_seating_time?: string;
  last_seating_time?: string;
  parser_used: 'OPENAI_LLM' | 'DETERMINISTIC_FALLBACK';
}

function normalizeTime(raw: string): string {
  const match = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return '18:00';
  let hours = parseInt(match[1], 10);
  const mins = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3]?.toLowerCase();

  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (!meridiem && hours >= 1 && hours <= 10) hours += 12;

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export async function parseNaturalLanguage(text: string, role: 'CUSTOMER' | 'HOST'): Promise<ParsedFacts> {
  if (process.env.OPENAI_API_KEY) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `Extract typed JSON facts from restaurant ${role} input. NEVER make seating decisions.
              Schema: {
                "intent": "SEAT_PARTY" | "ADD_RESERVATION" | "TABLE_CLEARED" | "SET_OPERATING_HOURS" | "STATUS_QUERY",
                "party_size": number | null,
                "seating_time": "HH:MM" | null,
                "seating_preference": "BOOTH" | "TABLE" | "ANY" | null,
                "table_ids": number[] | null,
                "reservation_time": "HH:MM" | null,
                "first_seating_time": "HH:MM" | null,
                "last_seating_time": "HH:MM" | null
              }`
            },
            { role: 'user', content: text }
          ]
        })
      });
      const data = await response.json();
      const parsed = JSON.parse(data.choices[0].message.content);
      return { ...parsed, parser_used: 'OPENAI_LLM' };
    } catch (err) {
      console.warn('LLM fallback triggered:', err);
    }
  }

  // Deterministic Offline Regex Fallback
  const lower = text.toLowerCase();
  const tableMatches = [...lower.matchAll(/table\s*#?(\d+)/g)].map(m => parseInt(m[1], 10));
  const timeMatches = [...lower.matchAll(/(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/gi)].map(m => normalizeTime(m[1]));

  if (lower.includes('clear') || lower.includes('clean') || lower.includes('bussed') || lower.includes('ready')) {
    return {
      intent: 'TABLE_CLEARED',
      table_ids: tableMatches,
      parser_used: 'DETERMINISTIC_FALLBACK'
    };
  }

  if (lower.includes('reserv') || lower.includes('block')) {
    return {
      intent: 'ADD_RESERVATION',
      table_ids: tableMatches,
      reservation_time: timeMatches[0] || '19:00',
      parser_used: 'DETERMINISTIC_FALLBACK'
    };
  }

  if (lower.includes('hour') || lower.includes('open') || lower.includes('close') || lower.includes('first') || lower.includes('last')) {
    return {
      intent: 'SET_OPERATING_HOURS',
      first_seating_time: timeMatches[0] || '17:00',
      last_seating_time: timeMatches[1] || '22:00',
      parser_used: 'DETERMINISTIC_FALLBACK'
    };
  }

  const partyMatch = lower.match(/(?:party of|for|table for|guests:?)\s*(\d+)/) || lower.match(/(\d+)\s*(?:people|guests|person)/);
  const party_size = partyMatch ? parseInt(partyMatch[1], 10) : 2;
  const seating_preference = lower.includes('booth') ? 'BOOTH' : lower.includes('table') ? 'TABLE' : 'ANY';

  return {
    intent: 'SEAT_PARTY',
    party_size,
    seating_time: timeMatches[0] || '18:30',
    seating_preference,
    parser_used: 'DETERMINISTIC_FALLBACK'
  };
}
