# Neuro-Symbolic Maître D' (AUI Apollo-1 Architecture Prototype)

A deterministic restaurant floor-management and seating agent built on a **neuro-symbolic architecture**. This project demonstrates strict separation between **neural natural-language extraction** and **symbolic policy execution**, ensuring zero LLM hallucinations in business logic, capacity math, or state mutations.

---

## 🏗️ Architecture Overview (The Neuro-Symbolic Seam)

1. **Neural Layer (`server/neuralParser.ts`):**
   * Strictly limited to converting unstructured natural language from guests or hosts into typed JSON facts (`intent`, `party_size`, `seating_time`, `seating_preference`, `table_ids`, `reservation_time`, `first_seating_time`, `last_seating_time`).
   * Includes a deterministic regex fallback so the system remains testable and functional offline without an API key.
2. **Declarative Policy Spec (`agent/maitre_d.agent.yaml`):**
   * Defines all business rules, thresholds, and constraints in human-readable YAML.
   * **Hot-Reloadable:** Parsed dynamically on every API request (`js-yaml`), allowing live rule changes without restarting the server or editing prompts.
3. **Symbolic Execution Engine (`server/index.ts`):**
   * Evaluates candidate tables against hard guardrails and outputs a step-by-step **Execution Trace** explaining every decision, filter, and section-balance calculation.

---

## 🍽️ Floor Layout & Operating Rules

### 22-Table, 4-Section Layout
* **Section 1 (22 seats):** Table 1 (6-top Round), Tables 2–3 (4-top Tables), Tables 4–5 (4-top Booths)
* **Section 2 (24 seats):** Tables 6–8 (4-top Tables), Tables 9–11 (4-top Booths)
* **Section 3 (24 seats):** Tables 12–14 (4-top Tables), Tables 15–17 (4-top Booths)
* **Section 4 (22 seats):** Table 18 (6-top Round), Tables 19–20 (4-top Tables), Tables 21–22 (4-top Booths)

### Deterministic Policies
* **Operating Window (`enforce_operating_hours`):** Rejects seating requests outside the host-configured `first_seating_time` and `last_seating_time`.
* **Section Load Balancing (`balance_section_headcount`):** Tracks active guest counts across all 4 sections and routes incoming parties to the section with the lowest current headcount.
* **Dirty Table Lockout (`strict_dirty_table_lockout`):** Once guests depart, tables enter a `DIRTY` state and cannot be reseated until User 2 (Host) explicitly logs clearance.
* **Reservation Buffer (`reservation_90_min_buffer`):** Automatically blocks a table from walk-in seating for **90 minutes prior** to a scheduled reservation.
* **Small Party Preferences (`preference_for_small_parties`):** Honors `BOOTH` vs. `TABLE` requests when `party_size <= 4`.
* **Large Party Combining (`large_party_combined_tables_rule`):** For `party_size > 6`, automatically filters out booths and round 6-tops, combining the minimum required number of non-booth **4-top tables**.

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Optional: Enable Live LLM Parsing
Create a `.env` file in the root directory if you want to use OpenAI for fact extraction (otherwise the deterministic parser runs automatically):
```env
OPENAI_API_KEY=your_api_key_here
```

### 3. Run the Server
```bash
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🎯 Live Demo Walkthrough

1. **Test Section Balancing:** Seat three consecutive parties of 4 via **User 1 (Customer)** and watch the Execution Trace route them across Sections 1, 2, and 3 to keep guest counts equal.
2. **Test Large Party Combining:** Request a party of **8** or **10** and verify that the engine skips the 6-top rounds (Tables 1 & 18) and booths, combining non-booth 4-tops instead.
3. **Test Host Guardrails (User 2):**
   * Block **Table 2** for a reservation at `19:30`, then try seating a guest at `18:30` to trigger the 90-minute lockout.
   * Mark a seated table as **Dirty** and confirm it cannot be reseated until the Host clicks **Host: Clear Table**.
   * Adjust **First/Last Seating** times and test an out-of-hours request.
4. **Live Policy Hot-Reload:** Edit `reservation_block_window_minutes: 90` to `30` inside `agent/maitre_d.agent.yaml`, save the file, and immediately submit a new seating request to demonstrate instant rule updates without prompt edits.
