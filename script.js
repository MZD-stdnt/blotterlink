'use strict';
/* ===================== DATA STRUCTURES & ALGORITHMS (DSAA) ===================== */

/** Hash map of cases keyed by Case ID. Average O(1) add/get/update/delete. */
class CaseHashMap {
  constructor() { this.m = new Map(); }
  addCase(c) {
    if (this.m.has(c.id)) throw new Error('Duplicate Case ID ' + c.id);
    this.m.set(c.id, c);
    return c;
  }
  getCase(id) { return this.m.get(id); }
  updateCase(id, d) {
    const c = this.m.get(id);
    if (!c) throw new Error('Case not found');
    return Object.assign(c, d);
  }
  deleteCase(id) { return this.m.delete(id); }
  getAllCases() { return [...this.m.values()]; }
}

/**
 * Resident & Normalized-Name Index using Map + Set.
 * Tracks unique residents, unique categories, and O(1) previous case lookups.
 */
class ResidentIndex {
  constructor() {
    this.m = new Map();          // ResidentID -> Set<CaseID>
    this.nameMap = new Map();    // NormalizedName -> Set<CaseID>
    this.uniqueResidents = new Set();
    this.uniqueCategories = new Set();
  }
  static normalizeName(name) {
    return (name || '').trim().toUpperCase().replace(/\s+/g, ' ');
  }
  addResidentCase(rId, name, caseId) {
    if (rId) {
      const key = rId.trim().toUpperCase();
      this.uniqueResidents.add(key);
      if (!this.m.has(key)) this.m.set(key, new Set());
      this.m.get(key).add(caseId);
    }
    const norm = ResidentIndex.normalizeName(name);
    if (norm) {
      if (!this.nameMap.has(norm)) this.nameMap.set(norm, new Set());
      this.nameMap.get(norm).add(caseId);
    }
  }
  getResidentCases(rId, name = '') {
    const out = new Set();
    const key = (rId || '').trim().toUpperCase();
    if (key && this.m.has(key)) this.m.get(key).forEach(id => out.add(id));
    const norm = ResidentIndex.normalizeName(name);
    if (norm && this.nameMap.has(norm)) this.nameMap.get(norm).forEach(id => out.add(id));
    return [...out];
  }
  hasRepeatParty(rId, name = '') {
    return this.getResidentCases(rId, name).length > 1;
  }
  rebuildIndex(cases) {
    this.m.clear();
    this.nameMap.clear();
    this.uniqueResidents.clear();
    this.uniqueCategories.clear();
    for (const c of cases) {
      if (c.archived) continue;
      if (c.category) this.uniqueCategories.add(c.category);
      this.addResidentCase(c.cId, c.complainant, c.id);
      this.addResidentCase(c.rId, c.respondent, c.id);
      for (const p of (c.extraParties || [])) {
        this.addResidentCase(p.residentId, p.name, c.id);
      }
    }
  }
}

/** Binary min-heap on item.t (timestamp). insert/extractMin O(log n), peek O(1), heapify O(n). */
class MinHeap {
  constructor() { this.a = []; }
  size() { return this.a.length; }
  isEmpty() { return !this.a.length; }
  peek() { return this.a[0]; }
  insert(x) {
    const a = this.a;
    a.push(x);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].t <= a[i].t) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  extractMin() {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0], last = a.pop();
    if (a.length) { a[0] = last; this.sift(0); }
    return top;
  }
  sift(i) {
    const a = this.a, n = a.length;
    for (;;) {
      let s = i, l = 2 * i + 1, r = l + 1;
      if (l < n && a[l].t < a[s].t) s = l;
      if (r < n && a[r].t < a[s].t) s = r;
      if (s === i) return;
      [a[s], a[i]] = [a[i], a[s]];
      i = s;
    }
  }
  heapify() { for (let i = (this.a.length >> 1) - 1; i >= 0; i--) this.sift(i); }
  build(items) { this.a = items; this.heapify(); }
}

/** PriorityQueue abstraction over MinHeap: lowest priority(item) leaves first. */
class PriorityQueue {
  constructor(priority) { this.priority = priority; this.heap = new MinHeap(); }
  enqueue(x) { this.heap.insert({ t: this.priority(x), x }); }
  dequeue() { return this.heap.extractMin()?.x; }
  peek() { return this.heap.peek()?.x; }
  size() { return this.heap.size(); }
  isEmpty() { return this.heap.isEmpty(); }
  static from(items, priority) {
    const q = new PriorityQueue(priority);
    q.heap.build(items.map(x => ({ t: priority(x), x })));
    return q;
  }
}

/** Binary Search on sorted case array by Case ID. O(log n) lookup. */
function binarySearchCaseId(sortedCases, targetId) {
  const target = (targetId || '').trim().toUpperCase();
  let lo = 0, hi = sortedCases.length - 1, steps = 0;
  while (lo <= hi) {
    steps++;
    const mid = (lo + hi) >> 1;
    const midId = sortedCases[mid].id.toUpperCase();
    if (midId === target) return { caseRecord: sortedCases[mid], index: mid, steps };
    if (midId < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return { caseRecord: null, index: -1, steps };
}

/** Reusable filters/sorts. Filters O(n); sort O(n log n). */
class CaseUtility {
  static filterByStatus(c, s) { return s ? c.filter(x => x.status === s) : c; }
  static filterByPurok(c, p) { return p ? c.filter(x => x.purok === p) : c; }
  static filterByCategory(c, k) { return k ? c.filter(x => x.category === k) : c; }
  static filterByMediator(c, m) { return m ? c.filter(x => x.mediator === m) : c; }
  static filterBySettlement(c, s) { return s ? c.filter(x => (x.settlementStatus || '') === s) : c; }
  static filterByDateRange(c, f, a, b) {
    if (!a && !b) return c;
    return c.filter(x => {
      const d = (x[f] || '').slice(0, 10);
      return d && (!a || d >= a) && (!b || d <= b);
    });
  }
  static searchCases(c, q) {
    q = q.trim().toLowerCase();
    if (!q) return c;
    return c.filter(x => [
      x.id, x.complainant, x.respondent, x.cId, x.rId, x.location, x.mediator, x.category
    ].some(v => (v || '').toLowerCase().includes(q)));
  }
  static sortCases(c, m) {
    const t = x => x.hearing ? +new Date(x.hearing) : null;
    const f = {
      new: (a, b) => b.reported.localeCompare(a.reported),
      old: (a, b) => a.reported.localeCompare(b.reported),
      idAsc: (a, b) => a.id.localeCompare(b.id),
      hAsc: (a, b) => (t(a) ?? 9e15) - (t(b) ?? 9e15),
      hDesc: (a, b) => (t(b) ?? -9e15) - (t(a) ?? -9e15),
      name: (a, b) => a.complainant.localeCompare(b.complainant),
      resp: (a, b) => a.respondent.localeCompare(b.respondent),
      upd: (a, b) => (b.updated || '').localeCompare(a.updated || '')
    }[m];
    return [...c].sort(f || (() => 0));
  }
}

/** Undirected graph: residents are vertices, a shared case is an edge (adjacency Map). BFS is O(V + E). */
class Graph {
  constructor() { this.adj = new Map(); }
  addEdge(a, b, caseId) {
    if (!a || !b) return;
    for (const [x, y] of [[a, b], [b, a]]) {
      if (!this.adj.has(x)) this.adj.set(x, new Map());
      const m = this.adj.get(x);
      if (!m.has(y)) m.set(y, new Set());
      m.get(y).add(caseId);
    }
  }
  neighbors(v) { return [...(this.adj.get(v)?.keys() || [])]; }
  build(cases) {
    this.adj.clear();
    for (const c of cases) if (!c.archived) this.addEdge(c.cId, c.rId, c.id);
  }
  bfs(start) {
    if (!this.adj.has(start)) return [];
    const seen = new Map([[start, 0]]), q = [start];
    for (let i = 0; i < q.length; i++) {
      for (const n of this.neighbors(q[i])) {
        if (!seen.has(n)) { seen.set(n, seen.get(q[i]) + 1); q.push(n); }
      }
    }
    return [...seen].map(([id, depth]) => ({ id, depth }));
  }
}

/** Centralized state store. */
class Store {
  constructor() {
    this.db = new CaseHashMap();
    this.idx = new ResidentIndex();
    this.graph = new Graph();
    this.users = [];
    this.residents = [];
    this.categories = [];
    this.notifications = [];
    this.auditLogs = [];
    this.blockchainLedger = [];
    this.currentUser = null;
    this.settings = { officer: 'Desk Officer', barangay: 'Barangay Silangan, San Mateo, Rizal', darkMode: false };
    this.subs = [];
  }
  subscribe(fn) { this.subs.push(fn); }
  replaceAll(cases) { this.db = new CaseHashMap(); cases.forEach(c => this.db.addCase(c)); }
  rebuild() {
    const cs = this.db.getAllCases();
    this.idx.rebuildIndex(cs);
    this.graph.build(cs);
  }
  commit() { this.rebuild(); save(); this.subs.forEach(f => f()); }

  /**
   * Multi-factor MinHeap PriorityQueue:
   * - Overdue & upcoming hearings (timestamp)
   * - Settlement compliance deadlines (timestamp)
   * - Pending initial review / Lupon assessment actions (reported + 24h)
   */
  queue() {
    const items = [];
    for (const c of this.db.getAllCases()) {
      if (c.archived || c.status === 'Closed') continue;
      if (c.hearing && active(c)) {
        items.push({ kind: 'HEARING', dueAt: c.hearing, c });
      }
      if (c.settlementDeadline && c.settlementStatus && c.settlementStatus !== 'Fully Complied') {
        items.push({ kind: 'SETTLEMENT_DEADLINE', dueAt: c.settlementDeadline + 'T17:00', c });
      }
      if (c.status === 'Logged' || c.status === 'Under Initial Review' || c.status === 'For Lupon Assessment') {
        const due = new Date(+new Date(c.reported) + 864e5).toISOString().slice(0, 16);
        items.push({ kind: 'PENDING_ACTION', dueAt: due, c });
      }
    }
    const pq = PriorityQueue.from(items, x => +new Date(x.dueAt));
    const sod = new Date().setHours(0, 0, 0, 0), eod = sod + 864e5;
    const out = { over: [], today: [], up: [], allSorted: [] };
    while (!pq.isEmpty()) {
      const item = pq.dequeue();
      out.allSorted.push(item);
      const t = +new Date(item.dueAt);
      if (t < sod) out.over.push(item);
      else if (t < eod) out.today.push(item);
      else out.up.push(item);
    }
    return out;
  }
  nextInLine() { const q = this.queue(); return q.allSorted[0] || null; }
  relatedParties(rid) { return this.graph.bfs(rid).filter(n => n.depth > 0); }
}

/* ===================== CONSTANTS, WORKFLOW & RBAC ===================== */
const KEY = 'blotterlink.v3';
const SESSION_KEY = 'blotterlink.session.v3';

const ACCOUNT_TYPES = { PERSONNEL: 'Barangay Personnel', RESIDENT: 'Resident' };

const POSITIONS = [
  'Punong Barangay',
  'Barangay Kagawad',
  'Barangay Secretary',
  'Lupon Tagapamayapa Member',
  'Barangay Desk Officer'
];

const PERMISSIONS = [
  ['view_cases', 'View case records'],
  ['create_case', 'Create incident reports'],
  ['update_case', 'Update incident information'],
  ['manage_parties', 'Manage involved parties'],
  ['schedule_hearing', 'Schedule hearings'],
  ['record_mediation', 'Record mediation results'],
  ['manage_settlement', 'Manage settlement agreements'],
  ['generate_reports', 'Generate certificates and reports'],
  ['view_analytics', 'View analytics'],
  ['manage_users', 'Manage user accounts & categories'],
  ['view_audit_logs', 'View audit logs']
];

const ALL_PERM_KEYS = PERMISSIONS.map(([k]) => k);

const ROLE_PERMISSIONS = {
  'Punong Barangay': [...ALL_PERM_KEYS],
  'Barangay Secretary': [...ALL_PERM_KEYS],
  'Barangay Kagawad': [
    'view_cases', 'create_case', 'update_case', 'manage_parties',
    'schedule_hearing', 'record_mediation', 'manage_settlement',
    'generate_reports', 'view_analytics', 'view_audit_logs'
  ],
  'Lupon Tagapamayapa Member': [
    'view_cases', 'update_case', 'schedule_hearing',
    'record_mediation', 'manage_settlement', 'generate_reports'
  ],
  'Barangay Desk Officer': [
    'view_cases', 'create_case', 'update_case', 'manage_parties',
    'schedule_hearing', 'generate_reports', 'view_analytics'
  ],
  'Resident': ['view_cases', 'create_case']
};

const DEFAULT_CATS = [
  'Noise Complaints',
  'Neighbor Disputes',
  'Property Disputes',
  'Boundary Disputes',
  'Debt or Financial Disputes',
  'Minor Physical Altercations',
  'Public Disturbance',
  'Harassment or Verbal Disputes',
  'Damage to Property',
  'Other Non-Emergency Concerns'
];

const STAT = [
  'Logged',
  'Under Initial Review',
  'For Lupon Assessment',
  'Scheduled for Mediation',
  'Mediation Ongoing',
  'Settled',
  'Unsettled',
  'Elevated / CFA',
  'Closed'
];

// Controlled state-transition graph (prevents arbitrary status jumps)
const ALLOWED_TRANSITIONS = {
  'Logged': ['Under Initial Review', 'For Lupon Assessment', 'Scheduled for Mediation'],
  'Under Initial Review': ['For Lupon Assessment', 'Scheduled for Mediation', 'Closed'],
  'For Lupon Assessment': ['Scheduled for Mediation', 'Elevated / CFA', 'Closed'],
  'Scheduled for Mediation': ['Mediation Ongoing', 'Settled', 'Unsettled', 'Elevated / CFA'],
  'Mediation Ongoing': ['Settled', 'Unsettled', 'Scheduled for Mediation', 'Elevated / CFA'],
  'Settled': ['Closed'],
  'Unsettled': ['Scheduled for Mediation', 'Elevated / CFA', 'Closed'],
  'Elevated / CFA': ['Closed'],
  'Closed': []
};

const MED_OUTCOMES = [
  'Settled',
  'Partially Settled',
  'Unsettled',
  'Rescheduled',
  'Absent Party',
  'Referred for Further Action'
];

const SETTLEMENT_STATUSES = [
  'Pending Compliance',
  'Partially Complied',
  'Fully Complied',
  'Breached Agreement',
  'Requires Follow-up'
];

const DOC_TYPES = [
  'Barangay Blotter Report',
  'Mediation Notice',
  'Summons / Hearing Notice (KP Form 9)',
  'Attendance Sheet',
  'Mediation Proceedings Record',
  'Settlement Agreement (KP Form 16)',
  'Certificate to File Action (KP Form 20)',
  'Case Summary'
];

const PUROKS = ['Purok 1', 'Purok 2', 'Purok 3', 'Purok 4', 'Purok 5', 'Purok 6'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const MEDS = [
  'Lupon Member Elena Santos',
  'Lupon Member Ricardo Pineda',
  'Lupon Member Corazon Bautista',
  'Kgd. Ramon Dela Cruz'
];
const VENUES = ['Lupon Mediation Room A', 'Barangay Session Hall', 'Punong Barangay Office'];

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const iso = (off, h = 9, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}`;
};
const dateOnly = off => iso(off).slice(0, 10);
const nowIso = () => { const d = new Date(); return iso(0, d.getHours(), d.getMinutes()); };
const fd = s => s ? new Date(s).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const store = new Store(), settings = store.settings;
let charts = [];
const ui = {
  page: 'dashboard',
  authTab: 'login',
  calMode: 'month',
  calDate: new Date().toISOString().slice(0, 10),
  f: { q: '', purok: '', cat: '', st: '', med: '', setSt: '', rd: '', hd: '', sort: 'new' },
  r: { from: '', to: '', cat: '', purok: '', st: '', med: '' },
  bench: [],
  mock: null,
  size: 100
};

function hashPass(pw) {
  let h = 2166136261;
  for (let i = 0; i < pw.length; i++) { h ^= pw.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'h$' + (h >>> 0).toString(16);
}

function defaultPermsFor(accountType, position) {
  if (accountType === ACCOUNT_TYPES.RESIDENT) return [...ROLE_PERMISSIONS.Resident];
  return [...(ROLE_PERMISSIONS[position] || ROLE_PERMISSIONS['Barangay Desk Officer'])];
}

function seedUsers() {
  const brgy = 'Barangay Silangan, San Mateo, Rizal';
  return [
    { id: 'USR-01', username: 'punong', password: hashPass('demo123'), name: 'Hon. Roberto Magtanggol', accountType: ACCOUNT_TYPES.PERSONNEL, position: 'Punong Barangay', officialId: 'OFF-PB-001', barangay: brgy, residentId: '', permissions: defaultPermsFor(ACCOUNT_TYPES.PERSONNEL, 'Punong Barangay'), active: true },
    { id: 'USR-02', username: 'secretary', password: hashPass('demo123'), name: 'Sec. Clarissa Dizon', accountType: ACCOUNT_TYPES.PERSONNEL, position: 'Barangay Secretary', officialId: 'OFF-SEC-002', barangay: brgy, residentId: '', permissions: defaultPermsFor(ACCOUNT_TYPES.PERSONNEL, 'Barangay Secretary'), active: true },
    { id: 'USR-03', username: 'kagawad', password: hashPass('demo123'), name: 'Kgd. Ramon Dela Cruz', accountType: ACCOUNT_TYPES.PERSONNEL, position: 'Barangay Kagawad', officialId: 'OFF-KGD-003', barangay: brgy, residentId: '', permissions: defaultPermsFor(ACCOUNT_TYPES.PERSONNEL, 'Barangay Kagawad'), active: true },
    { id: 'USR-04', username: 'lupon', password: hashPass('demo123'), name: 'Lupon Member Elena Santos', accountType: ACCOUNT_TYPES.PERSONNEL, position: 'Lupon Tagapamayapa Member', officialId: 'OFF-LUP-004', barangay: brgy, residentId: '', permissions: defaultPermsFor(ACCOUNT_TYPES.PERSONNEL, 'Lupon Tagapamayapa Member'), active: true },
    { id: 'USR-05', username: 'desk', password: hashPass('demo123'), name: 'Desk Officer Marco Reyes', accountType: ACCOUNT_TYPES.PERSONNEL, position: 'Barangay Desk Officer', officialId: 'OFF-DSK-005', barangay: brgy, residentId: '', permissions: defaultPermsFor(ACCOUNT_TYPES.PERSONNEL, 'Barangay Desk Officer'), active: true },
    { id: 'USR-06', username: 'res1001', password: hashPass('demo123'), name: 'Maria Lopez', accountType: ACCOUNT_TYPES.RESIDENT, position: '', officialId: '', barangay: brgy, residentId: 'RES-1001', permissions: defaultPermsFor(ACCOUNT_TYPES.RESIDENT, ''), active: true }
  ];
}

function seedResidents() {
  return [
    { id: 'RES-1001', name: 'Maria Lopez', address: '14 Sampaguita St., Purok 1', purok: 'Purok 1', contact: '0917-101-1001', idRef: 'PhilSys-1001', registeredAt: dateOnly(-180), status: 'Active' },
    { id: 'RES-1002', name: 'Jun Reyes', address: '22 Narra St., Purok 1', purok: 'Purok 1', contact: '0917-101-1002', idRef: 'Drivers-1002', registeredAt: dateOnly(-165), status: 'Active' },
    { id: 'RES-1003', name: 'Pedro Garcia', address: '8 Molave St., Purok 2', purok: 'Purok 2', contact: '0917-101-1003', idRef: 'Voters-1003', registeredAt: dateOnly(-150), status: 'Active' },
    { id: 'RES-1004', name: 'Rosa Mendoza', address: '10 Molave St., Purok 2', purok: 'Purok 2', contact: '0917-101-1004', idRef: 'PhilSys-1004', registeredAt: dateOnly(-140), status: 'Active' },
    { id: 'RES-1005', name: 'Ana Cruz', address: '31 Acacia Rd., Purok 1', purok: 'Purok 1', contact: '0917-101-1005', idRef: '', registeredAt: dateOnly(-120), status: 'Active' },
    { id: 'RES-1006', name: 'Liza Ramos', address: '5 Kamagong St., Purok 3', purok: 'Purok 3', contact: '0917-101-1006', idRef: 'PhilSys-1006', registeredAt: dateOnly(-110), status: 'Active' },
    { id: 'RES-1007', name: 'Carlo Bautista', address: '19 Yakal St., Purok 2', purok: 'Purok 2', contact: '0917-101-1007', idRef: '', registeredAt: dateOnly(-95), status: 'Active' },
    { id: 'RES-1008', name: 'Tomas Villanueva', address: '42 Mahogany Ave., Purok 4', purok: 'Purok 4', contact: '0917-101-1008', idRef: 'Postal-1008', registeredAt: dateOnly(-80), status: 'Active' },
    { id: 'RES-1009', name: 'Elena Navarro', address: '7 Banaba St., Purok 5', purok: 'Purok 5', contact: '0917-101-1009', idRef: 'PhilSys-1009', registeredAt: dateOnly(-70), status: 'Active' },
    { id: 'RES-1010', name: 'Mario Aquino', address: '11 Kamagong St., Purok 3', purok: 'Purok 3', contact: '0917-101-1010', idRef: '', registeredAt: dateOnly(-60), status: 'Active' }
  ];
}

function seed() {
  const brgy = settings.barangay || 'Barangay Silangan, San Mateo, Rizal';
  const R = [
    [-40, 'Maria Lopez', 'RES-1001', 'Jun Reyes', 'RES-1002', 'Purok 1', 'Noise Complaints', -30, 10, 'Settled', 'Loud karaoke past 10 PM on weekends.', 'Sampaguita St. Corner'],
    [-12, 'Pedro Garcia', 'RES-1003', 'Rosa Mendoza', 'RES-1004', 'Purok 2', 'Boundary Disputes', 2, 10, 'Scheduled for Mediation', 'Fence built half a meter past the agreed lot line.', 'Molave St. Lot 8-10'],
    [-9, 'Maria Lopez', 'RES-1001', 'Ana Cruz', 'RES-1005', 'Purok 1', 'Neighbor Disputes', -3, 14, 'Mediation Ongoing', 'Repeated disagreement over shared drainage canal.', 'Acacia Rd. Alley'],
    [-5, 'Liza Ramos', 'RES-1006', 'Jun Reyes', 'RES-1002', 'Purok 3', 'Harassment or Verbal Disputes', 0, 15, 'Scheduled for Mediation', 'Complainant reports repeated verbal harassment near the store.', 'Kamagong Sari-Sari Store'],
    [-28, 'Carlo Bautista', 'RES-1007', 'Pedro Garcia', 'RES-1003', 'Purok 2', 'Damage to Property', -15, 9, 'Elevated / CFA', 'Damaged gate after a vehicle backed into it. No agreement reached after 3 hearings.', 'Yakal St. Gate 19'],
    [-2, 'Ana Cruz', 'RES-1005', 'Tomas Villanueva', 'RES-1008', 'Purok 4', 'Noise Complaints', null, 9, 'Logged', 'Late-night videoke and loud gatherings.', 'Mahogany Ave.'],
    [-7, 'Rosa Mendoza', 'RES-1004', 'Elena Navarro', 'RES-1009', 'Purok 5', 'Property Disputes', 6, 9, 'Scheduled for Mediation', 'Disputed ownership of a strip of land beside the footpath.', 'Banaba Footpath'],
    [-25, 'Liza Ramos', 'RES-1006', 'Mario Aquino', 'RES-1010', 'Purok 3', 'Neighbor Disputes', -20, 13, 'Settled', 'Stray animals entering the neighbor yard.', 'Kamagong St.'],
    [-6, 'Tomas Villanueva', 'RES-1008', 'Carlo Bautista', 'RES-1007', 'Purok 4', 'Harassment or Verbal Disputes', -1, 14, 'Unsettled', 'Alleged threats exchanged during a community meeting.', 'Purok 4 Covered Court'],
    [-3, 'Elena Navarro', 'RES-1009', 'Jun Reyes', 'RES-1002', 'Purok 6', 'Debt or Financial Disputes', 1, 13, 'For Lupon Assessment', 'Dispute over shared water line installation costs.', 'Purok 6 Main Line']
  ];
  const y = new Date().getFullYear();
  return R.map((r, i) => ({
    id: `BL-${y}-${String(i + 1).padStart(4, '0')}`,
    barangay: brgy,
    reported: iso(r[0], 8, 30),
    incidentAt: iso(r[0], 7, 15),
    location: r[11],
    complainant: r[1],
    cId: r[2],
    respondent: r[3],
    rId: r[4],
    witnesses: i % 3 === 0 ? 'Brgy. Tanod Noel Cruz' : '',
    extraParties: [],
    purok: r[5],
    category: r[6],
    priority: i === 4 || i === 8 ? 'High' : 'Medium',
    officer: 'Desk Officer Marco Reyes',
    narrative: r[10],
    notes: 'Initial desk verification completed.',
    attachments: [],
    hearing: r[7] == null ? '' : iso(r[7], r[8]),
    venue: VENUES[i % VENUES.length],
    mediator: MEDS[i % MEDS.length],
    status: r[9],
    luponAssessment: r[9] === 'For Lupon Assessment' ? { eligible: 'Pending Manual Review', remarks: 'Awaiting Lupon Chairman evaluation.' } : { eligible: 'Appropriate for Conciliation', remarks: 'Within Katarungang Pambarangay jurisdiction.' },
    archived: false,
    updated: iso(r[0] + 1, 9),
    outcome: r[9] === 'Settled' ? 'Settled' : r[9] === 'Elevated / CFA' ? 'Unsettled' : '',
    hearingNo: r[9] === 'Elevated / CFA' ? 3 : 1,
    mediationLogs: [],
    history: [{ at: iso(r[0], 8, 30), prev: null, next: 'Logged', by: 'Desk Officer Marco Reyes', reason: 'Initial incident intake', text: 'Case registered' }],
    settlement: r[9] === 'Settled' ? 'Respondent agreed to observe quiet hours after 10:00 PM and maintain neighborhood peace.' : r[9] === 'Elevated / CFA' ? 'No agreement reached after three conciliation sessions; Certificate to File Action issued.' : '',
    settlementDate: r[9] === 'Settled' ? dateOnly(r[0] + 10) : '',
    settlementResponsibilities: r[9] === 'Settled' ? 'Complainant: Withdraw complaint upon compliance. Respondent: Abide by agreed terms.' : '',
    settlementDeadline: r[9] === 'Settled' ? dateOnly(i === 0 ? 5 : -2) : '',
    settlementStatus: r[9] === 'Settled' ? (i === 0 ? 'Pending Compliance' : 'Fully Complied') : ''
  }));
}

function pushNotification(title, message, caseId = null, audience = 'PERSONNEL', targetResidentId = '') {
  store.notifications.unshift({
    id: 'NTF-' + Date.now() + '-' + Math.floor(Math.random() * 90 + 10),
    at: nowIso(),
    title,
    message,
    caseId,
    audience,
    targetResidentId,
    readBy: []
  });
  if (store.notifications.length > 100) store.notifications.length = 100;
}

function computeBlockHash(index, prevHash, at, recordType, refId, summary) {
  const payload = `${index}|${prevHash}|${at}|${recordType}|${refId}|${summary}`;
  let h1 = 2166136261, h2 = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch; h1 = Math.imul(h1, 16777619);
    h2 ^= (ch + i); h2 = Math.imul(h2, 0x01000193);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4);
}

function appendChainBlock(recordType, refId, summary, actorName = 'System') {
  const prev = store.blockchainLedger.length ? store.blockchainLedger[store.blockchainLedger.length - 1] : null;
  const index = prev ? prev.index + 1 : 0;
  const prevHash = prev ? prev.hash : '0'.repeat(64);
  const at = nowIso();
  const hash = computeBlockHash(index, prevHash, at, recordType, refId, summary);
  store.blockchainLedger.push({
    index,
    at,
    recordType,
    refId,
    summary,
    actorName,
    prevHash,
    hash
  });
}

function verifyBlockchainChain() {
  for (let i = 0; i < store.blockchainLedger.length; i++) {
    const b = store.blockchainLedger[i];
    const expectedPrev = i === 0 ? '0'.repeat(64) : store.blockchainLedger[i - 1].hash;
    if (b.prevHash !== expectedPrev) return { valid: false, brokenAt: i, reason: 'Previous block hash mismatch' };
    const expectedHash = computeBlockHash(b.index, b.prevHash, b.at, b.recordType, b.refId, b.summary);
    if (b.hash !== expectedHash) return { valid: false, brokenAt: i, reason: 'Block payload hash modified' };
  }
  return { valid: true, count: store.blockchainLedger.length };
}

function seedBlockchainLedger() {
  store.blockchainLedger = [];
  appendChainBlock('GENESIS', settings.barangay, 'BlotterLink Immutable Record & Digital ID Ledger Initialized', 'System');
  for (const r of (store.residents || []).slice(0, 3)) {
    appendChainBlock('RESIDENT_DIGITAL_ID', r.id, `Issued Barangay Digital ID for ${r.name} (${r.purok})`, 'Barangay Registry');
  }
  for (const c of (store.db ? store.db.getAllCases() : []).slice(0, 3)) {
    appendChainBlock('BLOTTER_RECORD', c.id, `${c.category} (${c.status}) · ${c.complainant} vs ${c.respondent}`, c.officer || 'Desk Officer');
  }
}

function logAudit(action, detail, meta = {}) {
  const u = store.currentUser;
  const actorName = u ? u.name : 'System / Guest';
  store.auditLogs.unshift({
    id: 'AUD-' + Date.now() + '-' + Math.floor(Math.random() * 90 + 10),
    at: nowIso(),
    actorId: u ? u.id : 'SYSTEM',
    actorName,
    roleLabel: u ? roleDisplay(u) : 'Unauthenticated',
    barangay: (u && u.barangay) || settings.barangay,
    action,
    detail,
    ...meta
  });
  if (store.auditLogs.length > 400) store.auditLogs.length = 400;
  if (['CASE_CREATE', 'CASE_UPDATE', 'DOCUMENT_GENERATED', 'RESIDENT_ADD', 'USER_REGISTER'].includes(action)) {
    appendChainBlock(action, meta.caseId || u?.residentId || 'BLOTTERLINK', detail, actorName);
  }
}

function roleDisplay(u) {
  if (!u) return 'Guest';
  return u.accountType === ACCOUNT_TYPES.RESIDENT
    ? `Resident (${u.residentId || 'Unlinked'})`
    : `${u.position || 'Barangay Official'} · ${u.officialId || 'No Code'}`;
}

const isResident = (u = store.currentUser) => !!u && u.accountType === ACCOUNT_TYPES.RESIDENT;
const hasPerm = (perm, u = store.currentUser) => !!u && u.active && Array.isArray(u.permissions) && u.permissions.includes(perm);

function isResidentCaseParty(c, u = store.currentUser) {
  if (!c || !u || !isResident(u)) return false;
  const rid = (u.residentId || '').trim().toUpperCase();
  return !!rid && (c.cId === rid || c.rId === rid || (c.extraParties || []).some(p => (p.residentId || '').toUpperCase() === rid));
}

function authorize(perm, { caseRecord = null, targetBarangay = null, silent = false } = {}) {
  const u = store.currentUser;
  if (!u || !u.active) {
    if (!silent) toast('Authentication required.', 'err');
    return false;
  }
  const activeBrgy = settings.barangay;
  const reqBrgy = targetBarangay || (caseRecord && caseRecord.barangay) || activeBrgy;
  if (u.barangay && reqBrgy && u.barangay.trim().toLowerCase() !== reqBrgy.trim().toLowerCase()) {
    logAudit('ACCESS_DENIED', `Barangay mismatch for ${perm}`);
    if (!silent) toast('Access denied: account belongs to a different barangay.', 'err');
    return false;
  }
  if (!hasPerm(perm, u)) {
    logAudit('ACCESS_DENIED', `Missing permission "${perm}" for ${roleDisplay(u)}`);
    if (!silent) toast(`Access denied: missing permission (${perm}).`, 'err');
    return false;
  }
  if (caseRecord && isResident(u) && !isResidentCaseParty(caseRecord, u)) {
    logAudit('ACCESS_DENIED', `Resident ${u.residentId} attempted unauthorized access to ${caseRecord.id}`);
    if (!silent) toast('Access denied: residents may only view their own submitted concerns.', 'err');
    return false;
  }
  return true;
}

function applyTheme() {
  document.body.classList.toggle('dark', !!settings.darkMode);
}

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.cases)) {
      Object.assign(settings, d.settings || {});
      d.cases.forEach(c => store.db.addCase({ barangay: settings.barangay, ...c }));
      store.users = Array.isArray(d.users) && d.users.length ? d.users : seedUsers();
      store.residents = Array.isArray(d.residents) && d.residents.length ? d.residents : seedResidents();
      store.categories = Array.isArray(d.categories) && d.categories.length ? d.categories : [...DEFAULT_CATS];
      store.notifications = Array.isArray(d.notifications) ? d.notifications : [];
      store.auditLogs = Array.isArray(d.auditLogs) ? d.auditLogs : [];
      store.blockchainLedger = Array.isArray(d.blockchainLedger) ? d.blockchainLedger : [];
      if (!store.blockchainLedger.length) seedBlockchainLedger();
      applyTheme();
      restoreSession();
      return;
    }
  } catch (e) { store.replaceAll([]); }
  seed().forEach(c => store.db.addCase(c));
  store.users = seedUsers();
  store.residents = seedResidents();
  store.categories = [...DEFAULT_CATS];
  store.notifications = [];
  store.auditLogs = [];
  store.blockchainLedger = [];
  seedBlockchainLedger();
  applyTheme();
  restoreSession();
}

const save = () => localStorage.setItem(KEY, JSON.stringify({
  cases: store.db.getAllCases(),
  settings,
  users: store.users,
  residents: store.residents,
  categories: store.categories,
  notifications: store.notifications,
  auditLogs: store.auditLogs,
  blockchainLedger: store.blockchainLedger
}));
function commit() { store.commit(); }

function restoreSession() {
  const uid = localStorage.getItem(SESSION_KEY);
  const found = store.users.find(u => u.id === uid && u.active);
  store.currentUser = found || null;
  if (found) settings.officer = found.name;
}

function loginUser(user) {
  store.currentUser = user;
  settings.officer = user.name;
  localStorage.setItem(SESSION_KEY, user.id);
  logAudit('LOGIN', `Signed in as ${roleDisplay(user)}`);
  save();
  updateAuthUI();
  render();
  toast(`Welcome, ${user.name}!`);
}

function logoutUser() {
  if (store.currentUser) {
    logAudit('LOGOUT', `Signed out from ${roleDisplay(store.currentUser)}`);
    save();
  }
  store.currentUser = null;
  localStorage.removeItem(SESSION_KEY);
  ui.page = 'dashboard';
  ui.authTab = 'login';
  Object.assign(ui.f, { q: '', purok: '', cat: '', st: '', med: '', setSt: '', rd: '', hd: '', sort: 'new' });
  if ($('q')) $('q').value = '';
  if ($('bellMenu')) $('bellMenu').hidden = true;
  $('side').classList.remove('open');
  closeDlg();
  updateAuthUI();
  toast('Signed out.');
}

function nextId() {
  const y = new Date().getFullYear();
  let n = Math.max(0, ...store.db.getAllCases().map(c => +c.id.slice(-4) || 0)) + 1, id;
  do { id = `BL-${y}-${String(n++).padStart(4, '0')}`; } while (store.db.getCase(id));
  return id;
}

const rep = c => Math.max(0, store.idx.getResidentCases(c.cId, c.complainant).length - 1)
  + Math.max(0, store.idx.getResidentCases(c.rId, c.respondent).length - 1);

const active = c => !['Settled', 'Elevated / CFA', 'Closed'].includes(c.status);
const ORD = ['1st', '2nd', '3rd'];
const actorTag = () => store.currentUser ? ` (by ${store.currentUser.name} · ${roleDisplay(store.currentUser)})` : '';

function upd(id, d, requiredPerm = 'update_case', reason = 'Record updated') {
  const c = store.db.getCase(id);
  if (!c || !authorize(requiredPerm, { caseRecord: c })) return null;
  const at = nowIso(), prevStatus = c.status;
  const changes = [];
  if (d.status !== undefined && d.status !== c.status) changes.push(`Status: ${c.status} → ${d.status}`);
  if (d.hearing !== undefined && d.hearing !== c.hearing) changes.push(c.hearing ? `Hearing rescheduled: ${fd(c.hearing)} → ${fd(d.hearing)}` : `Hearing set: ${fd(d.hearing)}`);
  if (d.mediator !== undefined && d.mediator !== c.mediator) changes.push(`Lupon Mediator: ${c.mediator} → ${d.mediator}`);
  if (d.venue !== undefined && d.venue !== c.venue) changes.push(`Venue: ${c.venue || '—'} → ${d.venue}`);
  if (d.settlement !== undefined && d.settlement !== c.settlement) changes.push('Settlement agreement updated');
  if (d.settlementStatus !== undefined && d.settlementStatus !== c.settlementStatus) changes.push(`Compliance: ${c.settlementStatus || 'None'} → ${d.settlementStatus}`);
  if (d.archived !== undefined && d.archived !== !!c.archived) changes.push(d.archived ? 'Case archived' : 'Case restored');

  const entry = {
    at,
    prev: prevStatus,
    next: d.status || prevStatus,
    by: store.currentUser.name,
    reason,
    text: (changes.join('; ') || reason) + actorTag()
  };

  const updated = store.db.updateCase(id, {
    ...d,
    updated: at,
    history: [...(c.history || []), entry]
  });

  if (d.status && d.status !== prevStatus) {
    pushNotification(`Case ${id} Status Updated`, `${prevStatus} → ${d.status} (${reason})`, id, 'ALL', c.cId);
  }
  if (d.hearing && d.hearing !== c.hearing) {
    pushNotification(`Hearing Scheduled (${id})`, `Scheduled on ${fd(d.hearing)} at ${d.venue || c.venue || 'Barangay Hall'}`, id, 'ALL', c.cId);
  }

  logAudit('CASE_UPDATE', `Updated ${id}: ${changes.join('; ') || reason}`, { caseId: id, prev: prevStatus, next: d.status || prevStatus, reason });
  return updated;
}

function conflict(med, venue, hearing, skip) {
  if (!hearing) return null;
  const t = +new Date(hearing);
  return store.db.getAllCases().find(x =>
    x.id !== skip && !x.archived && active(x) && x.hearing &&
    Math.abs(+new Date(x.hearing) - t) < 36e5 &&
    ((med && x.mediator.toLowerCase() === med.toLowerCase()) || (venue && (x.venue || '').toLowerCase() === venue.toLowerCase()))
  ) || null;
}

const conflictMsg = (med, venue, hearing, skip) => {
  const x = conflict(med, venue, hearing, skip);
  if (!x) return '';
  const sameMed = med && x.mediator.toLowerCase() === med.toLowerCase();
  return `Scheduling conflict: ${sameMed ? x.mediator : x.venue} is already booked for ${x.id} at ${fd(x.hearing)}.`;
};

const buildQueue = () => store.queue();

/* ===================== UI HELPERS ===================== */
const h = (tag, p = {}, ...kids) => {
  const e = document.createElement(tag); let val;
  for (const [a, v] of Object.entries(p)) {
    if (a.startsWith('on')) e.addEventListener(a.slice(2), v);
    else if (a === 'class') e.className = v;
    else if (a === 'value') val = v;
    else if (v === true) e.setAttribute(a, '');
    else if (v !== false && v != null) e.setAttribute(a, v);
  }
  for (const x of kids.flat()) if (x != null && x !== false) e.append(x.nodeType ? x : document.createTextNode(x));
  if (val !== undefined) e.value = val;
  return e;
};
const icons = () => window.lucide && lucide.createIcons();
const sel = (opts, val, ph) => h('select', { value: val || '' }, ph != null ? h('option', { value: '' }, ph) : null, opts.map(o => h('option', { value: o }, o)));
function toast(msg, type) { const t = h('div', { class: 'toast ' + (type || '') }, msg); $('toasts').append(t); setTimeout(() => t.remove(), 3400); }
function openDlg(title, ...body) {
  const d = $('dlg');
  d.replaceChildren(
    h('div', { class: 'dh' }, h('b', {}, title), h('button', { onclick: closeDlg, 'aria-label': 'Close' }, '×')),
    h('div', { class: 'db' }, ...body)
  );
  if (!d.open) d.showModal();
  icons();
}
const closeDlg = () => $('dlg').open && $('dlg').close();
function confirmDlg(msg, ok, label = 'Confirm') {
  openDlg('Please Confirm', h('p', {}, msg), h('div', { class: 'acts' },
    h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
    h('button', { class: 'btn pri', onclick: () => { closeDlg(); ok(); } }, label)
  ));
}

const isOver = c => active(c) && c.hearing && +new Date(c.hearing) < new Date().setHours(0, 0, 0, 0);
const stCls = c => {
  if (isOver(c)) return 'red';
  return {
    'Logged': 'amber',
    'Under Initial Review': 'amber',
    'For Lupon Assessment': 'teal',
    'Scheduled for Mediation': 'blue',
    'Mediation Ongoing': 'blue',
    'Settled': 'emerald',
    'Unsettled': 'red',
    'Elevated / CFA': 'purple',
    'Closed': 'gray'
  }[c.status] || 'gray';
};
const stBadge = c => h('span', { class: 'badge ' + stCls(c) }, c.status + (isOver(c) ? ' (Overdue)' : ''));
const repBadge = c => {
  const n = rep(c);
  return n ? h('span', { class: 'badge amber', title: 'Informational reference only' }, `Repeat ×${n}`) : h('span', { class: 'muted' }, '—');
};

/* ===================== PUBLIC LANDING & AUTHENTICATION ===================== */
function renderAuthForm() {
  const form = $('authForm'), errBox = h('div', { class: 'auth-err', hidden: true });
  $('authBrgy').textContent = settings.barangay;
  $('tabLogin').classList.toggle('on', ui.authTab === 'login');
  $('tabReg').classList.toggle('on', ui.authTab === 'register');
  $('tabForgot').classList.toggle('on', ui.authTab === 'forgot');

  const showErr = msg => { errBox.textContent = msg; errBox.hidden = false; };

  if (ui.authTab === 'login') {
    const modeSel = sel(['Resident', 'Barangay Official'], 'Resident');
    const uIn = h('input', { placeholder: 'Enter username', autocomplete: 'username', required: true });
    const offCodeIn = h('input', { placeholder: 'e.g., OFF-DSK-005', maxlength: 24 });
    const pIn = h('input', { type: 'password', placeholder: 'Enter password', autocomplete: 'current-password', required: true });
    const offCodeFld = h('label', { class: 'fld' }, 'Official ID / Access Code', offCodeIn);

    const syncLoginMode = () => {
      const isOff = modeSel.value === 'Barangay Official';
      offCodeFld.hidden = !isOff;
      offCodeIn.required = isOff;
    };
    modeSel.addEventListener('change', syncLoginMode);
    syncLoginMode();

    form.replaceChildren(
      errBox,
      h('label', { class: 'fld' }, 'Login As', modeSel),
      h('label', { class: 'fld' }, 'Username', uIn),
      offCodeFld,
      h('label', { class: 'fld' }, 'Password', pIn),
      h('button', { type: 'submit', class: 'btn pri' }, 'Sign In to BlotterLink')
    );
    form.onsubmit = e => {
      e.preventDefault();
      const uname = uIn.value.trim().toLowerCase(), pw = pIn.value;
      const isOff = modeSel.value === 'Barangay Official';
      const code = offCodeIn.value.trim().toUpperCase();
      if (!uname || !pw) return showErr('Please enter both username and password.');
      if (isOff && !code) return showErr('Official ID / Access Code is required when signing in as an official.');

      const user = store.users.find(u => u.username.toLowerCase() === uname);
      if (!user || user.password !== hashPass(pw)) {
        logAudit('LOGIN_FAILED', `Failed login attempt for "${uname}"`);
        save();
        return showErr('Invalid username or password.');
      }
      if (isOff && user.accountType !== ACCOUNT_TYPES.PERSONNEL) {
        return showErr('This account is registered as a Resident, not a Barangay Official.');
      }
      if (!isOff && user.accountType !== ACCOUNT_TYPES.RESIDENT) {
        return showErr('This account is a Barangay Official. Switch "Login As" to Barangay Official and enter your Official ID / Code.');
      }
      if (isOff && (user.officialId || '').toUpperCase() !== code) {
        logAudit('LOGIN_FAILED', `Invalid Official ID "${code}" for "${uname}"`);
        save();
        return showErr('Official ID / Access Code does not match this official account.');
      }
      if (!user.active) return showErr('This account is deactivated. Contact Barangay Personnel.');
      loginUser(user);
    };
  } else if (ui.authTab === 'register') {
    const nameIn = h('input', { placeholder: 'Full name', maxlength: 60, required: true });
    const typeSel = sel([ACCOUNT_TYPES.RESIDENT, ACCOUNT_TYPES.PERSONNEL], ACCOUNT_TYPES.RESIDENT);
    const posSel = sel(POSITIONS, POSITIONS[4]);
    const offIdIn = h('input', { placeholder: 'e.g., OFF-LUP-010', maxlength: 24 });
    const resIdIn = h('input', { placeholder: 'e.g., RES-1011', maxlength: 20 });
    const addrIn = h('input', { placeholder: 'House/Street, Purok', maxlength: 100 });
    const purokSel = sel(PUROKS, PUROKS[0]);
    const uIn = h('input', { placeholder: '3–20 lowercase letters/numbers', maxlength: 20, required: true });
    const pIn = h('input', { type: 'password', placeholder: 'At least 6 characters', required: true });
    const p2In = h('input', { type: 'password', placeholder: 'Re-enter password', required: true });

    const posFld = h('label', { class: 'fld' }, 'Official Position', posSel);
    const offIdFld = h('label', { class: 'fld' }, 'Official ID / Access Code', offIdIn);
    const resFld = h('label', { class: 'fld' }, 'Resident ID', resIdIn);
    const addrFld = h('label', { class: 'fld' }, 'Complete Address', addrIn);
    const purFld = h('label', { class: 'fld' }, 'Purok / Zone', purokSel);

    const syncType = () => {
      const isOff = typeSel.value === ACCOUNT_TYPES.PERSONNEL;
      posFld.hidden = !isOff;
      offIdFld.hidden = !isOff;
      resFld.hidden = isOff;
      addrFld.hidden = isOff;
      purFld.hidden = isOff;
      if (!isOff) {
        posSel.value = '';
        offIdIn.value = '';
      } else if (!posSel.value) {
        posSel.value = POSITIONS[4];
      }
    };
    typeSel.addEventListener('change', syncType);
    syncType();

    form.replaceChildren(
      errBox,
      h('label', { class: 'fld' }, 'Full Name', nameIn),
      h('label', { class: 'fld' }, 'Account Type', typeSel),
      posFld, offIdFld, resFld, addrFld, purFld,
      h('label', { class: 'fld' }, 'Username', uIn),
      h('label', { class: 'fld' }, 'Password', pIn),
      h('label', { class: 'fld' }, 'Confirm Password', p2In),
      h('button', { type: 'submit', class: 'btn pri' }, 'Create Account & Sign In')
    );

    form.onsubmit = e => {
      e.preventDefault();
      const name = nameIn.value.trim();
      const accountType = typeSel.value;
      const isOff = accountType === ACCOUNT_TYPES.PERSONNEL;
      const position = isOff ? posSel.value : '';
      const officialId = isOff ? offIdIn.value.trim().toUpperCase() : '';
      const residentId = !isOff ? resIdIn.value.trim().toUpperCase() : '';
      const username = uIn.value.trim().toLowerCase();
      const pw = pIn.value;

      if (!name) return showErr('Full name is required.');
      if (isOff) {
        if (!position) return showErr('Please select an Official Position.');
        if (!/^[A-Z0-9-]{4,24}$/.test(officialId)) {
          return showErr('Official ID / Access Code must be 4–24 letters, numbers, or dashes (e.g., OFF-LUP-010).');
        }
        if (store.users.some(u => (u.officialId || '').toUpperCase() === officialId)) {
          return showErr('That Official ID / Access Code is already assigned to another account.');
        }
      } else if (!/^[A-Z0-9-]{3,20}$/.test(residentId)) {
        return showErr('Enter a valid Resident ID (e.g., RES-1011).');
      }
      if (!/^[a-z0-9._-]{3,20}$/.test(username)) {
        return showErr('Username must be 3–20 characters (letters, numbers, dots, underscores, or dashes).');
      }
      if (store.users.some(u => u.username.toLowerCase() === username)) return showErr('That username is already taken.');
      if (pw.length < 6) return showErr('Password must be at least 6 characters.');
      if (pw !== p2In.value) return showErr('Passwords do not match.');

      if (!isOff && !store.residents.some(r => r.id === residentId)) {
        store.residents.push({
          id: residentId,
          name,
          address: addrIn.value.trim() || 'Barangay Silangan',
          purok: purokSel.value,
          contact: '',
          idRef: '',
          registeredAt: dateOnly(0),
          status: 'Active'
        });
      }

      const newUser = {
        id: 'USR-' + Date.now(),
        username,
        password: hashPass(pw),
        name,
        accountType,
        position,
        officialId,
        barangay: settings.barangay,
        residentId,
        permissions: defaultPermsFor(accountType, position),
        active: true
      };
      store.users.push(newUser);
      logAudit('USER_REGISTER', `Registered new ${roleDisplay(newUser)} account (${username})`);
      loginUser(newUser);
    };
  } else {
    // Forgot Password Recovery
    const uIn = h('input', { placeholder: 'Registered username', required: true });
    const idIn = h('input', { placeholder: 'Resident ID (if Resident) or Barangay name', required: true });
    const npIn = h('input', { type: 'password', placeholder: 'New password (min 6 chars)', required: true });
    form.replaceChildren(
      errBox,
      h('p', { class: 'muted', style: 'margin:0;font-size:12.5px' }, 'Verify your username and Resident ID (or Barangay name for personnel) to reset your password.'),
      h('label', { class: 'fld' }, 'Username', uIn),
      h('label', { class: 'fld' }, 'Verification (Resident ID or Barangay)', idIn),
      h('label', { class: 'fld' }, 'New Password', npIn),
      h('button', { type: 'submit', class: 'btn pri' }, 'Reset Password')
    );
    form.onsubmit = e => {
      e.preventDefault();
      const u = store.users.find(x => x.username.toLowerCase() === uIn.value.trim().toLowerCase());
      if (!u) return showErr('Account username not found.');
      const ver = idIn.value.trim().toUpperCase();
      const ok = isResident(u)
        ? (u.residentId || '').toUpperCase() === ver
        : (u.barangay || '').toUpperCase().includes(ver);
      if (!ok) return showErr('Verification details did not match our records.');
      if (npIn.value.length < 6) return showErr('New password must be at least 6 characters.');
      u.password = hashPass(npIn.value);
      logAudit('PW_RECOVERY', `Password recovered for ${u.username}`);
      save();
      ui.authTab = 'login';
      renderAuthForm();
      toast('Password reset successfully. Please sign in.');
    };
  }
  icons();
}

function updateAuthUI() {
  const loggedIn = !!store.currentUser;
  document.body.classList.toggle('locked', !loggedIn);
  $('authScreen').hidden = loggedIn;
  if (!loggedIn) {
    renderAuthForm();
  } else {
    $('meName').textContent = store.currentUser.name;
    $('meRole').textContent = roleDisplay(store.currentUser);
  }
}

/* ===================== INCIDENT INTAKE, DETAILS, WORKFLOW & PRINT ===================== */
function validate(v) {
  const e = {}, req = {
    complainant: 'Complainant name', cId: 'Complainant Resident ID',
    respondent: 'Respondent name', rId: 'Respondent Resident ID',
    purok: 'Purok/Zone', location: 'Incident location',
    category: 'Category', reported: 'Date reported',
    incidentAt: 'Date & time of incident', mediator: 'Assigned Lupon member',
    narrative: 'Incident description'
  };
  for (const k in req) if (!v[k]) e[k] = req[k] + ' is required.';
  for (const k of ['cId', 'rId']) if (v[k] && !/^[A-Z0-9-]{3,20}$/.test(v[k])) e[k] = 'Use 3–20 letters, numbers or dashes.';
  if (v.cId && v.cId === v.rId) e.rId = 'Respondent ID must differ from Complainant ID.';
  if (v.status === 'Scheduled for Mediation' && !v.hearing) e.hearing = 'Hearing date & time is required.';
  if ((v.status === 'Settled' || v.status === 'Elevated / CFA') && !v.settlement) e.settlement = 'Enter settlement terms or CFA elevation reason.';
  return e;
}

function formDlg(c) {
  const edit = !!c;
  if (edit && !authorize('update_case', { caseRecord: c })) return;
  if (!edit && !authorize('create_case')) return;

  const u = store.currentUser;
  const resMode = isResident(u) && !edit;
  const autoCaseNo = edit ? c.id : nextId();
  c = c || {
    id: autoCaseNo,
    barangay: u.barangay || settings.barangay,
    status: 'Logged',
    reported: nowIso(),
    incidentAt: nowIso(),
    location: '',
    purok: '',
    category: '',
    priority: 'Medium',
    officer: u.name,
    mediator: MEDS[0],
    venue: VENUES[0],
    hearing: '',
    cId: resMode ? (u.residentId || '') : '',
    rId: '',
    complainant: resMode ? u.name : '',
    respondent: '',
    witnesses: '',
    narrative: '',
    notes: '',
    attachments: [],
    settlement: '',
    hearingNo: 1
  };

  const f = {}, err = {}, warn = h('div', { class: 'warn', hidden: true }), cw = h('div', { class: 'warn', hidden: true });
  const fld = (k, label, node, w) => { f[k] = node; err[k] = h('small', { class: 'err' }); return h('label', { class: 'fld' + (w ? ' w' : '') }, label, node, err[k]); };
  const txt = (k, label, max, ro = false, ph = '') => fld(k, label, h('input', { value: c[k] || '', maxlength: max || 80, disabled: ro, placeholder: ph }));

  const attachList = [...(c.attachments || [])];
  const fileIn = h('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx' });
  const attachPreview = h('div', { class: 'muted', style: 'font-size:12px' });
  const renderAttach = () => {
    attachPreview.textContent = attachList.length
      ? 'Attached files: ' + attachList.map(a => `${a.name} (${Math.ceil((a.size || 1024) / 1024)} KB)`).join(', ')
      : 'No supporting files attached yet.';
  };
  renderAttach();
  fileIn.onchange = () => {
    for (const file of fileIn.files) {
      attachList.push({ name: file.name, type: file.type, size: file.size, uploadedAt: nowIso(), uploadedBy: u.name });
    }
    renderAttach();
  };

  // Intelligent Repeat-Party Detection (Resident ID + Normalized Name)
  const chk = () => {
    if (isResident(u)) { warn.hidden = true; return; }
    const checks = [
      ['Complainant', f.cId.value, f.complainant.value],
      ['Respondent', f.rId.value, f.respondent.value]
    ];
    const alerts = checks.map(([roleLabel, rid, nm]) => {
      const prev = store.idx.getResidentCases(rid, nm).filter(x => x !== c.id);
      if (!prev.length) return '';
      return `${roleLabel}: Repeat-Party Reference — Appeared in ${prev.length} prior blotter record(s): ${prev.join(', ')}.`;
    }).filter(Boolean);
    warn.hidden = !alerts.length;
    warn.replaceChildren(
      ...alerts.map(t => h('div', {}, t)),
      h('small', {}, 'Informational administrative reference only — does not establish fault or liability.')
    );
  };

  const grid = h('div', { class: 'fg' },
    fld('caseNo', 'Case Number (Auto-Generated)', h('input', { value: autoCaseNo, disabled: true })),
    fld('priority', 'Case Priority', sel(PRIORITIES, c.priority || 'Medium')),
    txt('complainant', 'Complainant Full Name', 80, resMode),
    txt('cId', 'Complainant Resident ID', 20, resMode, 'e.g., RES-1001'),
    txt('respondent', 'Respondent Full Name', 80),
    txt('rId', 'Respondent Resident ID', 20, false, 'e.g., RES-1002'),
    txt('witnesses', 'Witness Information (Optional)', 120, false, 'Names / contact info'),
    fld('purok', 'Purok / Zone', sel(PUROKS, c.purok, 'Select purok')),
    txt('location', 'Incident Location', 100, false, 'Street, landmark, or house no.'),
    fld('category', 'Incident Category', sel(store.categories, c.category, 'Select category')),
    fld('reported', 'Date & Time Reported', h('input', { type: 'datetime-local', value: c.reported, disabled: resMode })),
    fld('incidentAt', 'Date & Time of Incident', h('input', { type: 'datetime-local', value: c.incidentAt || c.reported })),
    txt('officer', 'Reporting Officer', 60, true),
    fld('status', 'Case Status', sel(STAT, c.status)),
    fld('hearing', 'Hearing Date & Time', h('input', { type: 'datetime-local', value: c.hearing, disabled: !hasPerm('schedule_hearing') })),
    fld('venue', 'Hearing Venue', sel(VENUES, c.venue || VENUES[0])),
    fld('mediator', 'Assigned Lupon Member', sel(MEDS, c.mediator || MEDS[0])),
    fld('narrative', 'Incident Description', h('textarea', { rows: 3, maxlength: 1200, value: c.narrative }), 1),
    fld('notes', 'Initial Remarks / Internal Notes (Personnel Only)', h('textarea', { rows: 2, maxlength: 600, value: c.notes, disabled: isResident(u) }), 1),
    fld('settlement', 'Settlement Terms / CFA Elevation Reason', h('textarea', { rows: 2, maxlength: 600, value: c.settlement || '', disabled: !hasPerm('manage_settlement') && !hasPerm('record_mediation') }), 1),
    h('div', { class: 'fld w' }, 'Supporting Documents / Evidence Attachments', fileIn, attachPreview)
  );

  [...f.status.options].forEach(opt => {
    if (resMode && opt.value !== 'Logged') opt.disabled = true;
    if (opt.value === 'Scheduled for Mediation' && !hasPerm('schedule_hearing')) opt.disabled = true;
    if ((opt.value === 'Settled' || opt.value === 'Elevated / CFA') && !hasPerm('manage_settlement') && !hasPerm('record_mediation')) opt.disabled = true;
  });

  ['cId', 'complainant', 'rId', 'respondent'].forEach(k => f[k].addEventListener('input', chk));
  chk();

  const cchk = () => {
    const m = conflictMsg(f.mediator.value, f.venue.value, f.hearing.value, c.id);
    cw.hidden = !m;
    cw.textContent = m;
  };
  ['mediator', 'venue', 'hearing'].forEach(k => f[k].addEventListener('input', cchk));
  cchk();

  const submit = () => {
    const v = Object.fromEntries(Object.entries(f).map(([k, n]) => [k, n.value.trim()]));
    v.cId = v.cId.toUpperCase();
    v.rId = v.rId.toUpperCase();
    v.attachments = attachList;
    if (resMode) {
      v.complainant = u.name;
      v.cId = (u.residentId || '').toUpperCase();
      v.status = 'Logged';
      v.notes = '';
    }
    const e = validate(v);
    Object.keys(err).forEach(k => err[k].textContent = e[k] || '');
    if (Object.keys(e).length) return toast('Please fix the highlighted required fields.', 'err');

    const msg = conflictMsg(v.mediator, v.venue, v.hearing, c.id);
    if (msg) return toast(msg, 'err');

    if (edit) {
      upd(c.id, v, 'update_case', 'Edited incident record');
    } else {
      const id = autoCaseNo;
      store.db.addCase({
        ...v,
        id,
        barangay: c.barangay,
        archived: false,
        updated: nowIso(),
        outcome: '',
        hearingNo: 1,
        mediationLogs: [],
        luponAssessment: { eligible: 'Pending Manual Review', remarks: '' },
        history: [{ at: nowIso(), prev: null, next: v.status, by: u.name, reason: 'Initial blotter intake', text: 'Case registered' + actorTag() }]
      });
      pushNotification(`New Incident Logged (${id})`, `${v.category} at ${v.purok} reported by ${v.complainant}`, id, 'PERSONNEL', v.cId);
      logAudit('CASE_CREATE', `Registered case ${id} (${v.category} · ${v.purok})`, { caseId: id });
    }
    closeDlg();
    toast(edit ? 'Incident record updated.' : `Incident recorded as ${autoCaseNo}.`);
    commit();
  };

  openDlg(
    edit ? 'Edit Incident Record – ' + c.id : 'New Incident Intake – ' + autoCaseNo,
    h('div', { class: 'info-banner' }, 'Non-Emergency Barangay Intake: Ensure life-threatening emergencies or active crimes are referred to PNP (911) / BFP.'),
    grid, warn, cw,
    h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
      h('button', { class: 'btn pri', onclick: submit }, edit ? 'Save Changes' : 'Submit Incident Report')
    )
  );
}

function viewDlg(id) {
  const c = store.db.getCase(id);
  if (!c || !authorize('view_cases', { caseRecord: c })) return;

  const u = store.currentUser;
  const resView = isResident(u);
  const kv = (k, v) => [h('dt', {}, k), h('dd', {}, v)];

  const related = (label, rid, nm) => {
    const o = store.idx.getResidentCases(rid, nm).filter(x => x !== id).map(x => store.db.getCase(x)).filter(Boolean);
    return h('div', {}, h('b', {}, `${label}: ${nm} (${rid})`),
      o.length
        ? h('div', { class: 'warn' }, `Repeat-Party Alert (Informational Only) – ${o.length} other record(s) found:`,
            h('ul', { class: 'l' }, o.map(x => h('li', {}, h('button', { onclick: () => viewDlg(x.id) }, `${x.id} · ${x.category} · ${x.status} (${fd(x.reported)})`)))))
        : h('p', { class: 'muted', style: 'margin:4px 0' }, 'No prior blotter records found.'));
  };

  const canEdit = !resView && hasPerm('update_case');
  const canStatus = !resView && (hasPerm('record_mediation') || hasPerm('schedule_hearing') || hasPerm('manage_settlement'));
  const canPrint = !resView && hasPerm('generate_reports');

  openDlg('Case Details – ' + c.id,
    h('dl', { class: 'kv' },
      kv('Case Number', c.id),
      kv('Status & Priority', h('span', {}, stBadge(c), ' ', h('span', { class: 'badge ' + (c.priority === 'High' ? 'red' : 'gray') }, (c.priority || 'Medium') + ' Priority'))),
      kv('Barangay', c.barangay),
      kv('Date Reported', fd(c.reported)),
      kv('Date of Incident', fd(c.incidentAt || c.reported)),
      kv('Location & Purok', `${c.location || '—'} (${c.purok})`),
      kv('Category', c.category),
      kv('Complainant', resView ? (c.cId === u.residentId ? `${c.complainant} (${c.cId})` : 'Confidential Party') : `${c.complainant} (${c.cId})`),
      kv('Respondent', resView ? (c.rId === u.residentId ? `${c.respondent} (${c.rId})` : 'Confidential Party') : `${c.respondent} (${c.rId})`),
      resView ? null : kv('Witnesses', c.witnesses || 'None recorded'),
      kv('Hearing Schedule', c.hearing ? `${fd(c.hearing)} at ${c.venue || 'Barangay Hall'} (${ORD[(c.hearingNo || 1) - 1]} of 3)` : 'Not yet scheduled'),
      kv('Assigned Lupon', c.mediator),
      kv('Lupon Assessment', `${c.luponAssessment?.eligible || 'Pending'} ${c.luponAssessment?.remarks ? '– ' + c.luponAssessment.remarks : ''}`),
      kv('Description', resView ? 'Restricted to authorized Barangay Personnel.' : c.narrative),
      resView ? null : kv('Internal Remarks', c.notes || '—'),
      resView ? null : kv('Attachments', (c.attachments || []).length ? c.attachments.map(a => a.name).join(', ') : 'None'),
      kv('Settlement / CFA', c.settlement || '—'),
      c.settlementStatus ? kv('Compliance Status', h('span', { class: 'badge teal' }, `${c.settlementStatus}${c.settlementDeadline ? ' (Due: ' + c.settlementDeadline + ')' : ''}`)) : null
    ),
    resView ? null : related('Complainant', c.cId, c.complainant),
    resView ? null : related('Respondent', c.rId, c.respondent),
    resView ? null : h('div', {}, h('b', {}, 'Chronological Case Timeline'),
      h('ul', { class: 'tl' }, [...(c.history || [])].reverse().map(x =>
        h('li', {}, h('small', {}, fd(x.at) + ' – '), x.text, x.reason ? h('small', { style: 'display:block' }, `Reason: ${x.reason}`) : null)
      ))
    ),
    h('div', { class: 'acts' },
      canPrint ? h('button', { class: 'btn', onclick: () => docGeneratorDlg(c) }, 'Generate KP Document') : null,
      canEdit ? h('button', { class: 'btn', onclick: () => formDlg(c) }, 'Edit Case') : null,
      canStatus ? h('button', { class: 'btn teal', onclick: () => statusDlg(id) }, 'Workflow & Status') : null
    )
  );
}

/* Controlled Workflow Transition & Mandatory Reason Dialog */
function statusDlg(id) {
  const c = store.db.getCase(id);
  if (!c || !authorize('update_case', { caseRecord: c })) return;

  const allowedNext = [c.status, ...(ALLOWED_TRANSITIONS[c.status] || [])];
  const s = sel(allowedNext, c.status);
  const reasonIn = h('input', { placeholder: 'Mandatory reason for status/schedule update', required: true });
  const hr = h('input', { type: 'datetime-local', value: c.hearing, disabled: !hasPerm('schedule_hearing') });
  const ven = sel(VENUES, c.venue || VENUES[0]);
  const med = sel(MEDS, c.mediator || MEDS[0]);
  const n = sel(ORD.map(x => x + ' hearing'), ORD[(c.hearingNo || 1) - 1] + ' hearing');
  const o = h('textarea', { rows: 2, maxlength: 500, value: c.outcome, placeholder: 'Mediation proceedings notes / outcome', disabled: !hasPerm('record_mediation') });
  const st = h('textarea', { rows: 2, maxlength: 500, value: c.settlement || '', placeholder: 'Settlement agreement terms or CFA elevation basis', disabled: !hasPerm('manage_settlement') });
  const cw = h('div', { class: 'warn', hidden: true });

  const cchk = () => {
    const m = conflictMsg(med.value, ven.value, hr.value, id);
    cw.hidden = !m;
    cw.textContent = m;
  };
  [med, ven, hr].forEach(el => el.addEventListener('input', cchk));
  cchk();

  openDlg('Controlled Case Workflow – ' + id,
    h('div', { class: 'info-banner' }, `Current Status: ${c.status}. Allowed next transitions: ${(ALLOWED_TRANSITIONS[c.status] || []).join(', ') || 'None (Final State)'}`),
    h('div', { class: 'fg' },
      h('label', { class: 'fld' }, 'New Case Status', s),
      h('label', { class: 'fld' }, 'Reason for Change (Required)', reasonIn),
      h('label', { class: 'fld' }, 'Hearing Date & Time', hr),
      h('label', { class: 'fld' }, 'Hearing Venue', ven),
      h('label', { class: 'fld' }, 'Assigned Lupon Member', med),
      h('label', { class: 'fld' }, 'Hearing Session', n),
      h('label', { class: 'fld w' }, 'Mediation Outcome / Notes', o),
      h('label', { class: 'fld w' }, 'Settlement Terms / CFA Basis', st)
    ),
    cw,
    h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
      h('button', { class: 'btn pri', onclick: () => {
        const reason = reasonIn.value.trim();
        if (!reason) return toast('Please enter a reason for this update.', 'err');
        if (s.value === 'Scheduled for Mediation' && !hr.value) return toast('Set a hearing date & time first.', 'err');
        if ((s.value === 'Settled' || s.value === 'Elevated / CFA') && !st.value.trim()) return toast('Enter settlement terms or CFA justification.', 'err');
        const msg = conflictMsg(med.value, ven.value, hr.value, id);
        if (msg) return toast(msg, 'err');

        const saveChange = () => {
          upd(id, {
            status: s.value,
            hearing: hr.value,
            venue: ven.value,
            mediator: med.value,
            hearingNo: n.selectedIndex + 1,
            outcome: o.value.trim(),
            settlement: st.value.trim(),
            settlementDate: s.value === 'Settled' && !c.settlementDate ? dateOnly(0) : c.settlementDate,
            settlementStatus: s.value === 'Settled' && !c.settlementStatus ? 'Pending Compliance' : c.settlementStatus
          }, 'update_case', reason);
          closeDlg();
          toast('Case workflow updated.');
          commit();
        };

        if (c.hearing && hr.value && c.hearing !== hr.value) {
          confirmDlg(`Confirm rescheduling existing hearing from ${fd(c.hearing)} to ${fd(hr.value)}?`, saveChange, 'Reschedule');
        } else {
          saveChange();
        }
      } }, 'Apply Workflow Update')
    )
  );
}

/* Editable KP Document Generator with Mandatory Authorized Review */
function buildDocTemplate(c, docType) {
  const today = new Date().toLocaleDateString('en-PH', { dateStyle: 'long' });
  const hDate = c.hearing ? fd(c.hearing) : '[SCHEDULED DATE & TIME]';
  const bodies = {
    'Barangay Blotter Report': `OFFICIAL BARANGAY BLOTTER EXTRACT\nCase Reference: ${c.id} | Date Reported: ${fd(c.reported)}\nLocation: ${c.location} (${c.purok}) | Category: ${c.category}\n\nComplainant: ${c.complainant} (${c.cId})\nRespondent: ${c.respondent} (${c.rId})\n\nIncident Summary:\n${c.narrative}`,
    'Mediation Notice': `TO: ${c.complainant} (Complainant) & ${c.respondent} (Respondent)\n\nYou are hereby notified to appear before the Lupong Tagapamayapa of ${c.barangay} on ${hDate} at ${c.venue || 'Barangay Hall'} for mediation proceedings regarding Case No. ${c.id} (${c.category}).`,
    'Summons / Hearing Notice (KP Form 9)': `TO: ${c.respondent} (${c.rId}), Respondent\n\nYou are hereby summoned to appear before the Punong Barangay / Lupon Tagapamayapa on ${hDate} at ${c.venue || 'Barangay Hall'} to answer the complaint filed by ${c.complainant} in Barangay Case No. ${c.id} (${c.category}).`,
    'Attendance Sheet': `MEDIATION ATTENDANCE RECORD — CASE NO. ${c.id}\nDate & Time: ${hDate} | Venue: ${c.venue || 'Barangay Hall'}\nPresiding Lupon Member: ${c.mediator}\n\n1. Complainant: ${c.complainant} — Signature: ______________________\n2. Respondent: ${c.respondent} — Signature: ______________________\n3. Witness(es): ${c.witnesses || 'N/A'} — Signature: ______________________`,
    'Mediation Proceedings Record': `MINUTES OF MEDIATION PROCEEDINGS (${ORD[(c.hearingNo || 1) - 1]} Session)\nCase No.: ${c.id} | Date: ${hDate}\nPresiding Lupon: ${c.mediator}\n\nProceedings & Remarks:\n${c.outcome || 'Parties appeared for conciliation proceedings.'}`,
    'Settlement Agreement (KP Form 16)': `AMICABLE SETTLEMENT (KP FORM 16)\nWe, ${c.complainant} (Complainant) and ${c.respondent} (Respondent), in Barangay Case No. ${c.id}, do hereby agree to settle our dispute under the following terms and conditions:\n\n${c.settlement || '[Enter agreed terms and obligations]'}\n\nAgreed Compliance Deadline: ${c.settlementDeadline || '[YYYY-MM-DD]'}\nWe bind ourselves to comply faithfully with the above terms.`,
    'Certificate to File Action (KP Form 20)': `CERTIFICATION TO FILE ACTION (KP FORM 20)\nThis is to certify that:\n1. There has been a personal confrontation between the parties before the Punong Barangay / Pangkat ng Tagapagkasundo in Case No. ${c.id};\n2. No settlement or conciliation was reached between ${c.complainant} and ${c.respondent};\n3. Therefore, the corresponding complaint for ${c.category} may now be filed in court/proper government office.\n\nIssued this ${today}.`,
    'Case Summary': `ADMINISTRATIVE CASE SUMMARY — ${c.id}\nStatus: ${c.status} | Priority: ${c.priority || 'Medium'}\nCategory: ${c.category} | Purok: ${c.purok}\nComplainant: ${c.complainant} | Respondent: ${c.respondent}\nAssigned Lupon: ${c.mediator}\nCurrent Disposition: ${c.settlement || c.outcome || 'Ongoing administrative proceedings.'}`
  };
  return bodies[docType] || bodies['Summons / Hearing Notice (KP Form 9)'];
}

function docGeneratorDlg(c) {
  if (!c || !authorize('generate_reports', { caseRecord: c })) return;
  const typeSel = sel(DOC_TYPES, c.status === 'Settled' ? 'Settlement Agreement (KP Form 16)' : c.status === 'Elevated / CFA' ? 'Certificate to File Action (KP Form 20)' : 'Summons / Hearing Notice (KP Form 9)');
  const bodyArea = h('textarea', { rows: 10, value: buildDocTemplate(c, typeSel.value) });
  const approveCb = h('input', { type: 'checkbox' });

  typeSel.onchange = () => { bodyArea.value = buildDocTemplate(c, typeSel.value); };

  openDlg('Official KP Document & Certificate Generator – ' + c.id,
    h('div', { class: 'warn' }, 'Official Katarungang Pambarangay documents require authorized personnel review and sign-off before printing or issuance.'),
    h('label', { class: 'fld' }, 'Document Template', typeSel),
    h('div', { class: 'doc-preview' },
      h('p', { style: 'text-align:center;margin:0;font-size:12px' }, 'REPUBLIC OF THE PHILIPPINES'),
      h('p', { style: 'text-align:center;margin:0;font-weight:bold' }, 'OFFICE OF THE LUPONG TAGAPAMAYAPA'),
      h('p', { style: 'text-align:center;margin:0 0 10px;font-size:12.5px' }, c.barangay),
      bodyArea
    ),
    h('label', { class: 'fld', style: 'flex-direction:row;align-items:center;gap:8px' },
      approveCb,
      `I confirm authorized administrative review by ${store.currentUser.name} (${store.currentUser.position || store.currentUser.role}).`
    ),
    h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: closeDlg }, 'Close'),
      h('button', { class: 'btn pri', onclick: () => {
        if (!approveCb.checked) return toast('Check the authorized review confirmation box before printing.', 'err');
        printFormattedDoc(c, typeSel.value, bodyArea.value);
      } }, 'Approve & Print Document')
    )
  );
}

function printFormattedDoc(c, docTitle, customBody) {
  closeDlg();
  const existing = document.querySelector('.pnotice');
  if (existing) existing.remove();

  // Unfilled template placeholders print as blank lines to be completed by hand
  const printable = String(customBody).replace(/\[(?:[A-Z0-9 &\/\-]+|Enter [^\]\n]*)\]/g, '______________________');
  const issued = new Date().toLocaleDateString('en-PH', { dateStyle: 'long' });
  const sigBlock = (name, role) => h('div', {}, h('span', { class: 'line' }), h('b', {}, name), h('small', {}, role));

  const notice = h('div', { class: 'pnotice', role: 'document' },
    h('div', { class: 'phead' },
      h('p', { class: 'sm' }, 'Republic of the Philippines'),
      h('p', {}, c.barangay),
      h('p', { class: 'strong' }, 'OFFICE OF THE LUPONG TAGAPAMAYAPA')
    ),
    h('h2', { class: 'ptitle' }, docTitle.toUpperCase()),
    h('div', { class: 'pmeta' }, h('span', {}, `Case No.: ${c.id}`), h('span', {}, `Date issued: ${issued}`)),
    h('div', { class: 'pbody' }, printable),
    h('div', { class: 'sig' },
      sigBlock('Barangay Secretary', 'Attested by'),
      sigBlock('Punong Barangay / Lupon Chairman', 'Approved by')
    ),
    h('div', { class: 'pfoot' }, `Reviewed & printed by ${store.currentUser.name} (${roleDisplay(store.currentUser)}) on ${new Date().toLocaleString('en-PH')}.`)
  );

  logAudit('DOCUMENT_GENERATED', `Generated & printed ${docTitle} for ${c.id}`, { caseId: c.id });
  save();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('pn');
    window.removeEventListener('afterprint', cleanup);
    notice.remove();
  };

  document.body.append(notice);
  document.body.classList.add('pn');
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => setTimeout(() => { window.print(); setTimeout(cleanup, 800); }, 60));
}

/* ===================== PAGES ===================== */
const list = (title, arr, empty, sub) => h('div', { class: 'card' },
  h('h3', {}, title),
  arr.length
    ? h('ul', { class: 'l' }, arr.map(c => h('li', {}, h('button', { onclick: () => viewDlg(c.id) }, h('b', {}, c.id), ` ${c.complainant} vs ${c.respondent} `, h('small', {}, sub(c))))))
    : h('p', { class: 'empty' }, empty)
);

function visibleCases() {
  const u = store.currentUser;
  const all = store.db.getAllCases().filter(c => authorize('view_cases', { caseRecord: c, silent: true }));
  return isResident(u) ? all.filter(c => isResidentCaseParty(c, u)) : all;
}

function dashboard(v) {
  const u = store.currentUser;
  const resView = isResident(u);
  const cs = visibleCases().filter(c => !c.archived);
  const n = s => cs.filter(c => c.status === s).length;
  const q = buildQueue();
  const stat = (l, val, cls, ic) => h('div', { class: 'card stat ' + cls }, h('i', { 'data-lucide': ic }), h('div', {}, h('b', {}, val), h('span', {}, l)));

  if (resView) {
    // Dedicated Resident Dashboard (strict privacy isolation)
    const myHearings = q.allSorted.filter(x => x.kind === 'HEARING' && isResidentCaseParty(x.c, u));
    v.append(
      h('div', { class: 'quick-bar' },
        h('div', {}, h('b', {}, `Resident Portal – ${u.name} (${u.residentId})`), h('small', {}, 'View your submitted concerns, case references, and scheduled barangay appointments.')),
        h('div', { class: 'quick-btns' },
          h('button', { class: 'btn teal', onclick: () => formDlg() }, '+ Submit New Concern'),
          h('button', { class: 'btn', onclick: () => go('records') }, 'My Case References')
        )
      ),
      h('div', { class: 'grid4' },
        stat('My Submitted Reports', cs.length, 'navy', 'file-text'),
        stat('Active / Ongoing', cs.filter(active).length, 'blue', 'clock'),
        stat('Scheduled Appointments', myHearings.length, 'amber', 'calendar'),
        stat('Settled / Closed', n('Settled') + n('Closed'), 'emerald', 'check-circle')
      ),
      h('div', { class: 'grid2' },
        list('Upcoming Scheduled Appointments', myHearings.map(x => x.c), 'No upcoming scheduled hearings.', c => `${fd(c.hearing)} · ${c.venue || 'Barangay Hall'}`),
        list('My Case References & Status Updates', cs, 'No case references linked to your account.', c => `${c.category} · ${c.status}`)
      )
    );
    return;
  }

  // Barangay Personnel Executive Dashboard
  const c1 = h('canvas'), c2 = h('canvas'), c3 = h('canvas'), c4 = h('canvas');
  const overCount = q.over.filter(x => x.kind === 'HEARING').length;
  const upCount = q.today.concat(q.up).filter(x => x.kind === 'HEARING').length;
  const awaitingCount = n('Logged') + n('Under Initial Review') + n('For Lupon Assessment');

  v.append(
    h('div', { class: 'quick-bar' },
      h('div', {},
        h('b', {}, 'Barangay Incident & Lupon Operations Command'),
        h('small', {}, '"Organized Records. Transparent Resolution. Stronger Communities."')
      ),
      h('div', { class: 'quick-btns' },
        hasPerm('create_case') ? h('button', { class: 'btn teal', onclick: () => formDlg() }, '+ Record Incident') : null,
        hasPerm('schedule_hearing') ? h('button', { class: 'btn', onclick: () => go('lupon') }, 'Lupon & Hearings') : null,
        hasPerm('manage_settlement') ? h('button', { class: 'btn', onclick: () => go('settlements') }, 'Settlements') : null,
        hasPerm('generate_reports') ? h('button', { class: 'btn', onclick: () => go('reports') }, 'Analytics & Export') : null
      )
    ),
    h('div', { class: 'grid5' },
      stat('Total Blotter Cases', cs.length, 'navy', 'folder'),
      stat('New / Logged Reports', n('Logged'), 'amber', 'file-plus'),
      stat('Open Active Cases', cs.filter(active).length, 'blue', 'activity'),
      stat('Scheduled Mediations', n('Scheduled for Mediation') + n('Mediation Ongoing'), 'teal', 'scale'),
      stat('Upcoming Hearings', upCount, 'blue', 'calendar'),
      stat('Overdue Follow-ups', overCount, 'red', 'alert-triangle'),
      stat('Settled Cases', n('Settled'), 'emerald', 'check-circle'),
      stat('Unsettled Cases', n('Unsettled'), 'amber', 'x-circle'),
      stat('Elevated / CFA', n('Elevated / CFA'), 'purple', 'arrow-up-right'),
      stat('Awaiting Action', awaitingCount, 'navy', 'inbox')
    ),
    hasPerm('view_analytics')
      ? h('div', { class: 'grid2' },
          h('div', { class: 'card' }, h('h3', {}, 'Case Status Distribution'), c1),
          h('div', { class: 'card' }, h('h3', {}, 'Monthly Incident Trends'), c2),
          h('div', { class: 'card' }, h('h3', {}, 'Cases by Incident Category'), c3),
          h('div', { class: 'card' }, h('h3', {}, 'Cases by Purok / Zone'), c4)
        )
      : null,
    h('div', { class: 'grid3' },
      list('Upcoming Hearing Schedule', q.today.concat(q.up).filter(x => x.kind === 'HEARING').slice(0, 5).map(x => x.c), 'No upcoming hearings.', c => `${fd(c.hearing)} · ${c.mediator}`),
      list('Overdue Case Follow-ups', q.over.slice(0, 5).map(x => x.c), 'No overdue follow-ups.', c => `Due: ${fd(c.hearing || c.reported)} · ${c.status}`),
      list('Recent Case Activity', [...cs].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 5), 'No activity yet.', c => `${c.status} · ${fd(c.updated)}`)
    )
  );

  if (!window.Chart || !hasPerm('view_analytics')) return;
  const ms = [...Array(6)].map((_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  });
  const activeStats = STAT.filter(s => n(s) > 0);
  charts.push(
    new Chart(c1, {
      type: 'doughnut',
      data: { labels: activeStats, datasets: [{ data: activeStats.map(n), backgroundColor: ['#D97706', '#0F766E', '#2563EB', '#059669', '#DC2626', '#7C3AED', '#64748B'] }] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    }),
    new Chart(c2, {
      type: 'bar',
      data: { labels: ms, datasets: [{ label: 'Incidents', data: ms.map(m => cs.filter(c => c.reported.startsWith(m)).length), backgroundColor: '#172B4D', borderRadius: 6 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    }),
    new Chart(c3, {
      type: 'bar',
      data: { labels: store.categories, datasets: [{ label: 'Cases', data: store.categories.map(cat => cs.filter(c => c.category === cat).length), backgroundColor: '#0F766E', borderRadius: 6 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
    }),
    new Chart(c4, {
      type: 'bar',
      data: { labels: PUROKS, datasets: [{ label: 'Cases', data: PUROKS.map(p => cs.filter(c => c.purok === p).length), backgroundColor: '#2563EB', borderRadius: 6 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    })
  );
}

function records(v) {
  if (!authorize('view_cases')) return;
  const f = ui.f, wrap = h('div', { class: 'tw' }), cnt = h('small'), resView = isResident(store.currentUser);
  const get = () => {
    let c = visibleCases().filter(x => !!x.archived === (f.st === 'Archived'));
    c = CaseUtility.searchCases(c, f.q);
    if (f.st !== 'Archived') c = CaseUtility.filterByStatus(c, f.st);
    c = CaseUtility.filterByPurok(c, f.purok);
    c = CaseUtility.filterByCategory(c, f.cat);
    c = CaseUtility.filterByMediator(c, f.med);
    c = CaseUtility.filterBySettlement(c, f.setSt);
    if (f.rd) c = CaseUtility.filterByDateRange(c, 'reported', f.rd, f.rd);
    if (f.hd) c = CaseUtility.filterByDateRange(c, 'hearing', f.hd, f.hd);
    return CaseUtility.sortCases(c, f.sort);
  };
  const draw = () => {
    const rows = get(), arch = f.st === 'Archived';
    cnt.textContent = `${rows.length} blotter record(s) found`;
    if (!rows.length) return wrap.replaceChildren(h('div', { class: 'empty card' }, 'No cases match your search or filter criteria.'));
    const B = (t, fn, cls = '') => h('button', { class: 'btn sm ' + cls, onclick: fn }, t);
    wrap.replaceChildren(h('table', {},
      h('thead', {}, h('tr', {}, ['Case No.', 'Complainant', 'Respondent', 'Category', 'Purok', 'Hearing', 'Lupon', 'Status', 'Repeat', 'Actions'].map(t => h('th', {}, t)))),
      h('tbody', {}, rows.map(c => h('tr', {},
        h('td', {}, c.id),
        h('td', {}, resView && c.cId !== store.currentUser.residentId ? 'Confidential' : c.complainant),
        h('td', {}, resView && c.rId !== store.currentUser.residentId ? 'Confidential' : c.respondent),
        h('td', {}, c.category),
        h('td', {}, c.purok),
        h('td', {}, fd(c.hearing)),
        h('td', {}, c.mediator),
        h('td', {}, stBadge(c)),
        h('td', {}, resView ? h('span', { class: 'muted' }, '—') : repBadge(c)),
        h('td', { class: 'act' }, arch
          ? [
              hasPerm('update_case') ? B('Restore', () => { if (upd(c.id, { archived: false }, 'update_case', 'Restored archived record')) { toast('Case restored.'); commit(); } }) : null,
              hasPerm('manage_users') ? B('Purge', () => confirmDlg(`Permanently purge ${c.id}? Official records should normally remain archived.`, () => {
                if (authorize('manage_users', { caseRecord: c })) { store.db.deleteCase(c.id); logAudit('CASE_DELETE', `Purged archived case ${c.id}`); toast('Record purged.'); commit(); }
              }, 'Purge'), 'dng') : null
            ]
          : [
              B('View', () => viewDlg(c.id)),
              !resView && hasPerm('update_case') ? B('Edit', () => formDlg(c)) : null,
              !resView && (hasPerm('record_mediation') || hasPerm('schedule_hearing')) ? B('Workflow', () => statusDlg(c.id)) : null,
              !resView && hasPerm('generate_reports') ? B('KP Doc', () => docGeneratorDlg(c)) : null,
              !resView && hasPerm('update_case') ? B('Archive', () => confirmDlg(`Archive ${c.id}? Records remain preserved for audit retention.`, () => {
                if (upd(c.id, { archived: true }, 'update_case', 'Archived per retention policy')) { toast('Case archived.'); commit(); }
              }, 'Archive'), 'dng') : null
            ]
        )
      )))
    ));
  };
  const bind = (k, n) => { n.value = f[k]; n.addEventListener('input', () => { f[k] = n.value; draw(); }); return n; };
  const date = (k, t) => bind(k, h('input', { type: 'date', title: t, 'aria-label': t }));
  const sort = bind('sort', h('select', {}, [
    ['new', 'Newest First'],
    ['old', 'Oldest First'],
    ['idAsc', 'Case Number (Asc)'],
    ['name', 'Alphabetical by Complainant'],
    ['resp', 'Alphabetical by Respondent'],
    ['hAsc', 'Upcoming Hearing'],
    ['hDesc', 'Overdue / Latest Hearing'],
    ['upd', 'Recently Updated']
  ].map(([a, b]) => h('option', { value: a }, b))));

  v.append(
    h('div', { class: 'bar' },
      bind('q', h('input', { type: 'search', placeholder: 'Search Case No., names, Resident ID…' })),
      bind('purok', sel(PUROKS, '', 'All puroks')),
      bind('cat', sel(store.categories, '', 'All categories')),
      bind('st', sel(resView ? STAT : [...STAT, 'Archived'], '', 'All statuses')),
      resView ? null : bind('med', sel(MEDS, '', 'All Lupon members')),
      resView ? null : bind('setSt', sel(SETTLEMENT_STATUSES, '', 'All settlement statuses')),
      date('rd', 'Date reported'),
      date('hd', 'Hearing date'),
      sort,
      h('button', { class: 'btn', onclick: () => { Object.assign(ui.f, { q: '', purok: '', cat: '', st: '', med: '', setSt: '', rd: '', hd: '', sort: 'new' }); render(); } }, 'Reset'),
      hasPerm('create_case') ? h('button', { class: 'btn teal', onclick: () => formDlg() }, '+ New Incident') : null
    ),
    cnt, wrap
  );
  draw();
}

/* Dedicated Lupon Tagapamayapa & Interactive Hearing Calendar Page */
function luponPage(v) {
  if (!authorize('view_cases')) return;
  const cs = visibleCases().filter(c => !c.archived);
  const baseDate = new Date(ui.calDate + 'T00:00:00');
  const year = baseDate.getFullYear(), month = baseDate.getMonth();

  const shiftCal = delta => {
    const d = new Date(baseDate);
    if (ui.calMode === 'month') d.setMonth(d.getMonth() + delta);
    else if (ui.calMode === 'week') d.setDate(d.getDate() + delta * 7);
    else d.setDate(d.getDate() + delta);
    ui.calDate = d.toISOString().slice(0, 10);
    render();
  };

  // Manual Lupon Assessment Modal
  const assessDlg = c => {
    const eligSel = sel(['Appropriate for Barangay Conciliation', 'Requires Referral (Outside KP Jurisdiction)', 'Non-Acceptance / Dismissed at Intake'], c.luponAssessment?.eligible || 'Appropriate for Barangay Conciliation');
    const remIn = h('textarea', { rows: 3, value: c.luponAssessment?.remarks || '', placeholder: 'Document manual evaluation, referral office, or jurisdiction notes...' });
    openDlg('Manual Lupon Assessment – ' + c.id,
      h('div', { class: 'info-banner' }, 'Katarungang Pambarangay evaluation must be performed manually by authorized Lupon / Barangay officials.'),
      h('label', { class: 'fld' }, 'Assessment Result', eligSel),
      h('label', { class: 'fld' }, 'Assessment Remarks / Referral Details', remIn),
      h('div', { class: 'acts' },
        h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
        h('button', { class: 'btn pri', onclick: () => {
          upd(c.id, {
            luponAssessment: { eligible: eligSel.value, remarks: remIn.value.trim(), assessedBy: store.currentUser.name, at: nowIso() },
            status: eligSel.value.startsWith('Appropriate') && c.status === 'For Lupon Assessment' ? 'Scheduled for Mediation' : c.status
          }, 'record_mediation', 'Manual Lupon assessment recorded');
          closeDlg(); toast('Lupon assessment saved.'); commit();
        } }, 'Save Assessment')
      )
    );
  };

  // Detailed Mediation Session Recorder Modal
  const mediationDlg = c => {
    const outSel = sel(MED_OUTCOMES, c.outcome || MED_OUTCOMES[0]);
    const attIn = h('input', { value: 'Complainant: Present | Respondent: Present', placeholder: 'Record party attendance' });
    const nextIn = h('input', { placeholder: 'e.g., Draft Amicable Settlement or Schedule 2nd Hearing' });
    const notesIn = h('textarea', { rows: 3, placeholder: 'Detailed mediation proceedings notes...' });

    openDlg('Record Mediation Session – ' + c.id,
      h('div', { class: 'fg' },
        h('label', { class: 'fld' }, 'Mediation Outcome', outSel),
        h('label', { class: 'fld' }, 'Attendance Summary', attIn),
        h('label', { class: 'fld w' }, 'Proceedings Notes', notesIn),
        h('label', { class: 'fld w' }, 'Next Action Required', nextIn)
      ),
      h('div', { class: 'acts' },
        h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
        h('button', { class: 'btn teal', onclick: () => {
          if (!notesIn.value.trim()) return toast('Enter proceedings notes.', 'err');
          const nextStatus = outSel.value === 'Settled' ? 'Settled'
            : outSel.value === 'Referred for Further Action' ? 'Elevated / CFA'
            : outSel.value === 'Unsettled' ? 'Unsettled'
            : 'Mediation Ongoing';
          const logs = [...(c.mediationLogs || []), {
            session: c.hearingNo || 1,
            date: c.hearing || nowIso(),
            venue: c.venue || 'Barangay Hall',
            lupon: c.mediator,
            attendance: attIn.value.trim(),
            outcome: outSel.value,
            notes: notesIn.value.trim(),
            nextAction: nextIn.value.trim(),
            recordedBy: store.currentUser.name
          }];
          upd(c.id, {
            mediationLogs: logs,
            outcome: outSel.value,
            status: nextStatus
          }, 'record_mediation', `Mediation session recorded: ${outSel.value}`);
          closeDlg(); toast('Mediation proceedings saved.'); commit();
        } }, 'Save Mediation Record')
      )
    );
  };

  // Build Calendar View (Monthly / Weekly / Daily)
  const hearings = cs.filter(c => c.hearing);
  const calContainer = h('div', { class: 'card' });
  const modeBar = h('div', { class: 'bar', style: 'justify-content:space-between;margin-bottom:12px' },
    h('div', { class: 'bar' },
      h('button', { class: 'btn sm', onclick: () => shiftCal(-1) }, '← Prev'),
      h('b', {}, ui.calMode === 'month'
        ? baseDate.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
        : `Reference Date: ${ui.calDate}`),
      h('button', { class: 'btn sm', onclick: () => shiftCal(1) }, 'Next →')
    ),
    h('div', { class: 'bar' },
      ['month', 'week', 'day'].map(m => h('button', {
        class: 'btn sm ' + (ui.calMode === m ? 'teal' : ''),
        onclick: () => { ui.calMode = m; render(); }
      }, m[0].toUpperCase() + m.slice(1) + ' View'))
    )
  );

  const renderEventBtn = c => h('button', {
    class: 'cal-ev ' + (isOver(c) ? 'over' : c.status === 'Settled' ? 'done' : ''),
    onclick: () => viewDlg(c.id),
    title: `${c.id}: ${c.complainant} vs ${c.respondent} (${c.mediator})`
  }, `${c.hearing.slice(11, 16)} ${c.id}`);

  if (ui.calMode === 'month') {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => h('div', { class: 'cal-head' }, d));
    for (let i = 0; i < firstDay; i++) cells.push(h('div', { class: 'cal-cell dim' }));
    const todayStr = dateOnly(0);
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = `${year}-${pad(month + 1)}-${pad(day)}`;
      const dayEvs = hearings.filter(c => c.hearing.startsWith(ds));
      cells.push(h('div', { class: 'cal-cell' + (ds === todayStr ? ' is-today' : '') },
        h('span', { class: 'cal-day' }, day),
        dayEvs.map(renderEventBtn)
      ));
    }
    calContainer.append(h('h3', {}, 'Interactive Lupon Hearing Calendar'), modeBar, h('div', { class: 'cal-grid' }, cells));
  } else {
    const spanDays = ui.calMode === 'week' ? 7 : 1;
    const listItems = [];
    for (let i = 0; i < spanDays; i++) {
      const d = new Date(baseDate); d.setDate(d.getDate() + i);
      const ds = d.toISOString().slice(0, 10);
      const dayEvs = hearings.filter(c => c.hearing.startsWith(ds));
      listItems.push(h('div', { class: 'qi' },
        h('div', {}, h('b', {}, ds), ' · ', dayEvs.length ? `${dayEvs.length} hearing(s)` : 'No hearings scheduled'),
        h('div', { class: 'act' }, dayEvs.map(renderEventBtn))
      ));
    }
    calContainer.append(h('h3', {}, 'Interactive Lupon Hearing Calendar'), modeBar, ...listItems);
  }

  // Lupon Case Queue Table
  const luponCases = cs.filter(c => ['For Lupon Assessment', 'Scheduled for Mediation', 'Mediation Ongoing', 'Unsettled'].includes(c.status));
  const tableCard = h('div', { class: 'card' },
    h('h3', {}, `Active Lupon Conciliation & Assessment Cases (${luponCases.length})`),
    luponCases.length
      ? h('div', { class: 'tw' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Case No.', 'Parties', 'Category', 'Lupon Assessment', 'Assigned Lupon', 'Next Hearing', 'Status', 'Actions'].map(t => h('th', {}, t)))),
          h('tbody', {}, luponCases.map(c => h('tr', {},
            h('td', {}, c.id),
            h('td', {}, `${c.complainant} vs ${c.respondent}`),
            h('td', {}, c.category),
            h('td', {}, c.luponAssessment?.eligible || 'Pending'),
            h('td', {}, c.mediator),
            h('td', {}, c.hearing ? `${fd(c.hearing)} (${c.venue || 'Hall'})` : 'Unscheduled'),
            h('td', {}, stBadge(c)),
            h('td', { class: 'act' },
              h('button', { class: 'btn sm', onclick: () => viewDlg(c.id) }, 'View'),
              hasPerm('record_mediation') ? h('button', { class: 'btn sm', onclick: () => assessDlg(c) }, 'Assess') : null,
              hasPerm('record_mediation') ? h('button', { class: 'btn sm teal', onclick: () => mediationDlg(c) }, 'Record Mediation') : null,
              hasPerm('schedule_hearing') ? h('button', { class: 'btn sm', onclick: () => statusDlg(c.id) }, 'Schedule') : null
            )
          )))
        ))
      : h('p', { class: 'muted' }, 'No cases currently awaiting Lupon assessment or mediation.')
  );

  v.append(calContainer, tableCard);
}

/* Dedicated Settlement Agreement & Compliance Monitoring Page */
function settlementsPage(v) {
  if (!authorize('manage_settlement')) return;
  const cs = visibleCases().filter(c => !c.archived && (c.status === 'Settled' || c.settlement));

  const editSettlementDlg = c => {
    const dateIn = h('input', { type: 'date', value: c.settlementDate || dateOnly(0) });
    const deadIn = h('input', { type: 'date', value: c.settlementDeadline || dateOnly(14) });
    const statSel = sel(SETTLEMENT_STATUSES, c.settlementStatus || 'Pending Compliance');
    const respIn = h('textarea', { rows: 2, value: c.settlementResponsibilities || '', placeholder: 'Specify Complainant & Respondent obligations' });
    const termsIn = h('textarea', { rows: 3, value: c.settlement || '', placeholder: 'Full amicable settlement terms...' });

    openDlg('Settlement Agreement & Compliance – ' + c.id,
      h('div', { class: 'fg' },
        h('label', { class: 'fld' }, 'Agreement Date', dateIn),
        h('label', { class: 'fld' }, 'Agreed Compliance Deadline', deadIn),
        h('label', { class: 'fld w' }, 'Compliance Monitoring Status', statSel),
        h('label', { class: 'fld w' }, 'Agreement Terms', termsIn),
        h('label', { class: 'fld w' }, 'Responsibilities of Each Party', respIn)
      ),
      h('div', { class: 'acts' },
        h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
        h('button', { class: 'btn teal', onclick: () => {
          upd(c.id, {
            status: 'Settled',
            settlementDate: dateIn.value,
            settlementDeadline: deadIn.value,
            settlementStatus: statSel.value,
            settlement: termsIn.value.trim(),
            settlementResponsibilities: respIn.value.trim()
          }, 'manage_settlement', `Settlement compliance updated: ${statSel.value}`);
          closeDlg(); toast('Settlement record saved.'); commit();
        } }, 'Save Settlement')
      )
    );
  };

  v.append(
    h('div', { class: 'card' },
      h('h3', {}, `Settlement Agreements & Compliance Tracker (${cs.length})`),
      cs.length
        ? h('div', { class: 'tw' }, h('table', {},
            h('thead', {}, h('tr', {}, ['Case No.', 'Parties Involved', 'Agreement Date', 'Agreed Deadline', 'Compliance Status', 'Lupon Member', 'Actions'].map(t => h('th', {}, t)))),
            h('tbody', {}, cs.map(c => {
              const overdueComp = c.settlementDeadline && c.settlementStatus !== 'Fully Complied' && c.settlementDeadline < dateOnly(0);
              return h('tr', {},
                h('td', {}, c.id),
                h('td', {}, `${c.complainant} & ${c.respondent}`),
                h('td', {}, c.settlementDate || '—'),
                h('td', {}, c.settlementDeadline || '—', overdueComp ? ' ⚠️' : ''),
                h('td', {}, h('span', { class: 'badge ' + (c.settlementStatus === 'Fully Complied' ? 'emerald' : overdueComp || c.settlementStatus === 'Breached Agreement' ? 'red' : 'amber') }, c.settlementStatus || 'Pending Compliance')),
                h('td', {}, c.mediator),
                h('td', { class: 'act' },
                  h('button', { class: 'btn sm', onclick: () => viewDlg(c.id) }, 'View'),
                  h('button', { class: 'btn sm teal', onclick: () => editSettlementDlg(c) }, 'Update Compliance'),
                  hasPerm('generate_reports') ? h('button', { class: 'btn sm', onclick: () => docGeneratorDlg(c) }, 'Print KP 16') : null
                )
              );
            }))
          ))
        : h('p', { class: 'empty' }, 'No settled cases recorded yet.')
    )
  );
}

/* Priority Queue (MinHeap) Page */
function queue(v) {
  if (!authorize('view_cases')) return;
  const resView = isResident(store.currentUser);
  const q = buildQueue();
  const filt = arr => resView ? arr.filter(x => isResidentCaseParty(x.c)) : arr;

  const sec = (cls, t, arr, e) => h('div', { class: 'card q-sec ' + cls },
    h('h3', {}, `${t} (${arr.length})`),
    arr.length
      ? arr.map(item => {
          const c = item.c;
          return h('div', { class: 'qi' },
            h('div', {},
              h('b', {}, c.id), ' · ',
              h('span', { class: 'badge teal' }, item.kind.replace('_', ' ')), ' · ',
              `${resView && c.cId !== store.currentUser.residentId ? 'Confidential' : c.complainant} vs ${resView && c.rId !== store.currentUser.residentId ? 'Confidential' : c.respondent}`,
              h('br'),
              h('small', {}, `Due: ${fd(item.dueAt)} · Assigned Lupon: ${c.mediator}`)
            ),
            h('div', { class: 'act' },
              stBadge(c),
              h('button', { class: 'btn sm', onclick: () => viewDlg(c.id) }, 'Details'),
              !resView && hasPerm('update_case') ? h('button', { class: 'btn sm pri', onclick: () => statusDlg(c.id) }, 'Take Action') : null
            )
          );
        })
      : h('p', { class: 'muted' }, e)
  );

  const next = store.nextInLine();
  v.append(
    h('div', { class: 'info-banner' }, 'Ordered by earliest due timestamp using a custom binary MinHeap PriorityQueue. Next priority item: ' + (next ? `${next.c.id} (${next.kind} – ${fd(next.dueAt)})` : 'None')),
    sec('over', 'Overdue Hearings & Deadlines', filt(q.over), 'No overdue items.'),
    sec('today', 'Due Today', filt(q.today), 'Nothing due today.'),
    sec('up', 'Upcoming Scheduled Items', filt(q.up), 'No upcoming items.')
  );
}

/* Resident Directory & Repeat-Party Intelligence Page */
function repeat(v) {
  if (!authorize('manage_parties')) return;
  const addResDlg = () => {
    const idIn = h('input', { value: 'RES-' + (1001 + store.residents.length), maxlength: 20 });
    const nmIn = h('input', { placeholder: 'Full name', maxlength: 80 });
    const adIn = h('input', { placeholder: 'Complete address', maxlength: 120 });
    const puSel = sel(PUROKS, PUROKS[0]);
    const coIn = h('input', { placeholder: '09XX-XXX-XXXX', maxlength: 25 });
    const refIn = h('input', { placeholder: 'Optional ID reference (PhilSys/Voter/etc.)', maxlength: 40 });
    openDlg('Register Resident Profile',
      h('div', { class: 'fg' },
        h('label', { class: 'fld' }, 'Resident ID', idIn),
        h('label', { class: 'fld' }, 'Full Name', nmIn),
        h('label', { class: 'fld w' }, 'Complete Address', adIn),
        h('label', { class: 'fld' }, 'Purok', puSel),
        h('label', { class: 'fld' }, 'Contact Number', coIn),
        h('label', { class: 'fld w' }, 'Optional ID Reference', refIn)
      ),
      h('div', { class: 'acts' },
        h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
        h('button', { class: 'btn teal', onclick: () => {
          const rid = idIn.value.trim().toUpperCase(), name = nmIn.value.trim();
          if (!rid || !name) return toast('Resident ID and Name are required.', 'err');
          if (store.residents.some(r => r.id === rid)) return toast('Resident ID already exists.', 'err');
          store.residents.push({ id: rid, name, address: adIn.value.trim() || settings.barangay, purok: puSel.value, contact: coIn.value.trim(), idRef: refIn.value.trim(), registeredAt: dateOnly(0), status: 'Active' });
          logAudit('RESIDENT_ADD', `Registered resident ${rid} (${name})`);
          commit(); closeDlg(); toast('Resident profile added.');
        } }, 'Save Resident')
      )
    );
  };

  const rows = [...store.idx.m.entries()].filter(([, s]) => s.size > 1).sort((a, b) => b[1].size - a[1].size);
  const connTd = r => { const rp = store.relatedParties(r); return h('td', { title: rp.map(n => n.id).join(', ') }, rp.length + ' connected'); };
  const nm = r => {
    const res = store.residents.find(x => x.id === r);
    if (res) return res.name;
    const c = store.db.getAllCases().find(x => !x.archived && (x.cId === r || x.rId === r));
    return c ? (c.cId === r ? c.complainant : c.respondent) : '—';
  };

  v.append(
    h('div', { class: 'warn' }, 'Repeat-Party Alert Policy: Cross-case frequency is an informational administrative reference only. It must never be treated as a presumption of guilt or liability.'),
    h('div', { class: 'card' },
      h('h3', {}, `Repeat-Party Cross-Reference Index (${rows.length})`),
      rows.length
        ? h('div', { class: 'tw' }, h('table', {},
            h('thead', {}, h('tr', {}, ['Resident ID', 'Full Name', 'Total Cases', 'Dispute Network (Graph)', 'Referenced Case Numbers'].map(t => h('th', {}, t)))),
            h('tbody', {}, rows.map(([r, s]) => h('tr', {},
              h('td', {}, r),
              h('td', {}, nm(r)),
              h('td', {}, h('span', { class: 'badge amber' }, `${s.size} cases`)),
              connTd(r),
              h('td', { class: 'act' }, [...s].map(id => h('button', { class: 'btn sm', onclick: () => viewDlg(id) }, id)))
            )))
          ))
        : h('p', { class: 'muted' }, 'No repeat-party involvement detected.')
    ),
    h('div', { class: 'card' },
      h('div', { class: 'bar', style: 'justify-content:space-between' },
        h('h3', { style: 'margin:0' }, `Barangay Resident Directory (${store.residents.length})`),
        h('button', { class: 'btn sm teal', onclick: addResDlg }, '+ Register Resident')
      ),
      h('div', { class: 'tw' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Resident ID', 'Full Name', 'Address', 'Purok', 'Contact', 'ID Ref', 'Registered', 'Status'].map(t => h('th', {}, t)))),
        h('tbody', {}, store.residents.map(r => h('tr', {},
          h('td', {}, r.id),
          h('td', {}, r.name),
          h('td', {}, r.address),
          h('td', {}, r.purok),
          h('td', {}, r.contact || '—'),
          h('td', {}, r.idRef || '—'),
          h('td', {}, r.registeredAt),
          h('td', {}, h('span', { class: 'badge emerald' }, r.status))
        )))
      ))
    )
  );
}

/* Comprehensive Analytics & CSV/PDF Report Export Page */
function reports(v) {
  if (!authorize('generate_reports')) return;
  const r = ui.r;
  let cs = store.db.getAllCases().filter(c => !c.archived && authorize('view_cases', { caseRecord: c, silent: true }));
  cs = CaseUtility.filterByDateRange(cs, 'reported', r.from, r.to);
  cs = CaseUtility.filterByCategory(cs, r.cat);
  cs = CaseUtility.filterByPurok(cs, r.purok);
  cs = CaseUtility.filterByStatus(cs, r.st);
  cs = CaseUtility.filterByMediator(cs, r.med);

  const tally = fn => cs.reduce((o, c) => { const k = fn(c); o[k] = (o[k] || 0) + 1; return o; }, {});
  const bars = (t, o) => {
    const mx = Math.max(1, ...Object.values(o));
    return h('div', { class: 'card' }, h('h3', {}, t),
      Object.keys(o).length
        ? Object.entries(o).sort().map(([k, n]) => h('div', { class: 'rb' }, h('span', {}, k), h('i', { style: `width:${n / mx * 100}%` }), h('b', {}, n)))
        : h('p', { class: 'muted' }, 'No records in selected filter.')
    );
  };

  const settledN = cs.filter(c => c.status === 'Settled').length;
  const unsettledN = cs.filter(c => c.status === 'Unsettled').length;
  const elevatedN = cs.filter(c => c.status === 'Elevated / CFA').length;
  const rate = cs.length ? Math.round((settledN / cs.length) * 100) + '%' : '0%';

  const exportCsv = () => {
    const headers = ['Case Number', 'Date Reported', 'Category', 'Purok', 'Location', 'Complainant', 'Respondent', 'Lupon Member', 'Status', 'Hearing Date', 'Settlement Status'];
    const esc = val => `"${String(val || '').replace(/"/g, '""')}"`;
    const csvRows = [headers.join(','), ...cs.map(c => [
      c.id, c.reported, c.category, c.purok, c.location, c.complainant, c.respondent, c.mediator, c.status, c.hearing, c.settlementStatus
    ].map(esc).join(','))];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `BlotterLink-Report-${dateOnly(0)}.csv` });
    a.click();
    URL.revokeObjectURL(a.href);
    logAudit('REPORT_CSV', `Exported ${cs.length} cases to CSV`);
    save();
    toast('CSV report downloaded.');
  };

  const dateIn = k => h('input', { type: 'date', value: r[k], onchange: e => { r[k] = e.target.value; render(); } });
  const selFilter = (k, opts, ph) => {
    const s = sel(opts, r[k], ph);
    s.onchange = () => { r[k] = s.value; render(); };
    return s;
  };

  v.append(
    h('div', { class: 'printhead' },
      h('h2', {}, `${settings.barangay} – Official Blotter & Lupon Analytics Report`),
      h('p', {}, `Generated ${new Date().toLocaleString('en-PH')} by ${store.currentUser.name}`),
      h('p', {}, `Period: ${r.from || 'start'} to ${r.to || 'present'} · Category: ${r.cat || 'All'} · Purok: ${r.purok || 'All'} · Status: ${r.st || 'All'} · Lupon member: ${r.med || 'All'}`)
    ),
    h('div', { class: 'bar' },
      'From', dateIn('from'), 'To', dateIn('to'),
      selFilter('cat', store.categories, 'All categories'),
      selFilter('purok', PUROKS, 'All puroks'),
      selFilter('st', STAT, 'All statuses'),
      selFilter('med', MEDS, 'All Lupon members'),
      h('button', { class: 'btn', onclick: () => { Object.assign(r, { from: '', to: '', cat: '', purok: '', st: '', med: '' }); render(); } }, 'Reset'),
      h('button', { class: 'btn teal', onclick: exportCsv }, 'Export CSV'),
      h('button', { class: 'btn pri', onclick: () => { logAudit('REPORT_PDF_PRINT', 'Printed analytics report'); save(); window.print(); } }, 'Print / Save PDF')
    ),
    h('div', { class: 'grid5' }, [
      ['Total Incident Reports', cs.length, 'navy'],
      ['Settled Cases', settledN, 'emerald'],
      ['Unsettled Cases', unsettledN, 'amber'],
      ['Elevated / CFA', elevatedN, 'purple'],
      ['Settlement Success Rate', rate, 'teal']
    ].map(([l, val, cls]) => h('div', { class: 'card stat ' + cls }, h('div', {}, h('b', {}, val), h('span', {}, l))))),
    h('div', { class: 'grid2' },
      bars('Cases by Incident Category', tally(c => c.category)),
      bars('Cases by Purok / Zone', tally(c => c.purok)),
      bars('Case Status Distribution', tally(c => c.status)),
      bars('Monthly Incident Trends', tally(c => c.reported.slice(0, 7)))
    )
  );
}

/* DSAA Benchmark & Live Binary Search Demonstration Page */
class MockData {
  static residents(n) { return Array.from({ length: n }, (_, i) => ({ residentId: 'SYN-R' + String(i + 1).padStart(5, '0'), name: 'Test Resident ' + (i + 1), purok: PUROKS[i % PUROKS.length] })); }
  static cases(n, residents) {
    const pick = () => residents[Math.random() * residents.length | 0];
    return Array.from({ length: n }, (_, i) => {
      const a = pick(); let b = pick(); while (b === a) b = pick();
      return { id: 'SYN-' + String(i + 1).padStart(5, '0'), cId: a.residentId, rId: b.residentId, complainant: a.name, respondent: b.name, purok: a.purok, category: DEFAULT_CATS[i % DEFAULT_CATS.length], status: STAT[Math.random() * 5 | 0], hearing: iso(Math.round(Math.random() * 120 - 60), 9), archived: false };
    });
  }
  static dataset(nCases, nRes) { const residents = MockData.residents(nRes); return { residents, cases: MockData.cases(nCases, residents) }; }
}
const mock = n => MockData.dataset(n, Math.max(10, n / 3 | 0)).cases;

function bench(n) {
  const cs = mock(n), T = () => performance.now(), ids = Array.from({ length: 1000 }, () => cs[Math.random() * n | 0]);
  let a = T(); const m = new CaseHashMap(); cs.forEach(c => m.addCase(c)); const ins = T() - a;
  a = T(); ids.forEach(c => m.getCase(c.id)); const look = T() - a;
  a = T(); const ri = new ResidentIndex(); ri.rebuildIndex(cs); const build = T() - a;
  a = T(); ids.forEach(c => ri.hasRepeatParty(c.cId, c.complainant)); const rl = T() - a;
  a = T(); const sorted = [...cs].sort((x, y) => x.id.localeCompare(y.id)); ids.forEach(c => binarySearchCaseId(sorted, c.id)); const bsearch = T() - a;
  a = T(); const pq = PriorityQueue.from(cs.filter(active), c => +new Date(c.hearing)); while (!pq.isEmpty()) pq.dequeue(); const heap = T() - a;
  a = T(); const g = new Graph(); g.build(cs); g.bfs(ids[0].cId); const gr = T() - a;
  return { n, ins, look, build, rl, bsearch, heap, gr };
}

function perf(v) {
  if (!hasPerm('view_analytics') || isResident(store.currentUser)) return toast('Access denied.', 'err');
  const cs = store.db.getAllCases().filter(c => !c.archived), first = cs[0];
  const tm = fn => { const a = performance.now(); fn(); return (performance.now() - a).toFixed(3) + ' ms'; };
  const q = buildQueue();
  const card = (l, val) => h('div', { class: 'card stat navy' }, h('div', {}, h('b', {}, val), h('span', {}, l)));
  const ms = x => x.toFixed(3) + ' ms';
  const sz = h('select', { onchange: e => ui.size = +e.target.value, value: ui.size }, [100, 500, 1000, 5000].map(n => h('option', { value: n }, n.toLocaleString() + ' records')));

  // Interactive Binary Search demo box
  const bsInput = h('input', { placeholder: first ? first.id : 'BL-2026-0001', value: first ? first.id : '' });
  const bsOut = h('div', { class: 'muted', style: 'font-size:13px' }, 'Enter a Case ID to run O(log n) Binary Search on the sorted case array.');
  const runBs = () => {
    const sorted = CaseUtility.sortCases(cs, 'idAsc');
    const res = binarySearchCaseId(sorted, bsInput.value);
    bsOut.textContent = res.caseRecord
      ? `Found ${res.caseRecord.id} (${res.caseRecord.complainant} vs ${res.caseRecord.respondent}) at sorted index ${res.index} in ${res.steps} comparison step(s).`
      : `Case ID "${bsInput.value}" not found after ${res.steps} binary search step(s).`;
  };

  v.append(
    h('div', { class: 'grid4' },
      card('Indexed Cases (HashMap)', cs.length),
      card('Unique Residents (Set)', store.idx.uniqueResidents.size),
      card('Unique Categories (Set)', store.idx.uniqueCategories.size),
      card('MinHeap Queue Size', q.allSorted.length),
      card('HashMap Lookup O(1)', first ? tm(() => store.db.getCase(first.id)) : 'n/a'),
      card('Resident Index Lookup O(1)', first ? tm(() => store.idx.getResidentCases(first.cId, first.complainant)) : 'n/a'),
      card('MinHeap Build O(n)', tm(buildQueue)),
      card('Graph Vertices (Residents)', store.graph.adj.size)
    ),
    h('div', { class: 'card' },
      h('h3', {}, 'Binary Search Case Lookup Demo — O(log n)'),
      h('div', { class: 'bar' }, bsInput, h('button', { class: 'btn teal', onclick: runBs }, 'Run Binary Search')),
      bsOut
    ),
    h('div', { class: 'card' },
      h('h3', {}, 'JavaScript Data Structures & Algorithms Benchmark'),
      h('div', { class: 'bar' },
        sz,
        h('button', { class: 'btn pri', onclick: () => { ui.bench = [100, 500, 1000, 5000].map(bench); render(); } }, 'Run Performance Benchmark')
      ),
      ui.bench.length ? h('div', { class: 'tw' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Records', 'HashMap Build', 'HashMap Get ×1000', 'Resident Set ×1000', 'Binary Search ×1000', 'MinHeap PQ', 'Graph BFS'].map(t => h('th', {}, t)))),
        h('tbody', {}, ui.bench.map(b => h('tr', {},
          h('td', {}, b.n.toLocaleString()),
          h('td', {}, ms(b.ins)),
          h('td', {}, ms(b.look)),
          h('td', {}, ms(b.rl)),
          h('td', {}, ms(b.bsearch)),
          h('td', {}, ms(b.heap)),
          h('td', {}, ms(b.gr))
        )))
      )) : null
    )
  );
}

/* ===================== PERMISSION, CATEGORY & USER MANAGEMENT ===================== */
function editPermsDlg(user) {
  if (!authorize('manage_users')) return;
  const checks = new Map();
  const listEl = h('div', { class: 'fg' },
    PERMISSIONS.map(([key, label]) => {
      const cb = h('input', { type: 'checkbox', checked: (user.permissions || []).includes(key) });
      checks.set(key, cb);
      return h('label', { class: 'fld', style: 'flex-direction:row;align-items:center;gap:8px;font-weight:500' }, cb, label);
    })
  );

  openDlg(`Permissions – ${user.name}`,
    h('p', { class: 'muted' }, `Account Type: ${user.accountType}${user.position ? ' · ' + user.position : ''}`),
    listEl,
    h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: () => {
        const defs = defaultPermsFor(user.accountType, user.position);
        checks.forEach((cb, k) => { cb.checked = defs.includes(k); });
      } }, 'Reset to Role Default'),
      h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
      h('button', { class: 'btn pri', onclick: () => {
        user.permissions = [...checks.entries()].filter(([, cb]) => cb.checked).map(([k]) => k);
        logAudit('PERM_UPDATE', `Updated permissions for ${user.username}`);
        save(); closeDlg(); render(); toast('Permissions saved.');
      } }, 'Save Permissions')
    )
  );
}

function addUserDlg() {
  if (!authorize('manage_users')) return;
  const nameIn = h('input', { maxlength: 60 });
  const typeSel = sel([ACCOUNT_TYPES.PERSONNEL, ACCOUNT_TYPES.RESIDENT], ACCOUNT_TYPES.PERSONNEL);
  const posSel = sel(POSITIONS, POSITIONS[4]);
  const offIdIn = h('input', { value: 'OFF-' + String(100 + store.users.length + 1), maxlength: 24 });
  const resIdIn = h('input', { placeholder: 'e.g., RES-1012', maxlength: 20 });
  const uIn = h('input', { maxlength: 20 });
  const pIn = h('input', { type: 'password', value: 'demo123' });

  const posFld = h('label', { class: 'fld' }, 'Official Position', posSel);
  const offIdFld = h('label', { class: 'fld' }, 'Official ID / Access Code', offIdIn);
  const resFld = h('label', { class: 'fld' }, 'Resident ID', resIdIn);
  const sync = () => {
    const isOff = typeSel.value === ACCOUNT_TYPES.PERSONNEL;
    posFld.hidden = !isOff;
    offIdFld.hidden = !isOff;
    resFld.hidden = isOff;
    if (!isOff) { posSel.value = ''; offIdIn.value = ''; }
    else if (!posSel.value) posSel.value = POSITIONS[4];
  };
  typeSel.addEventListener('change', sync); sync();

  openDlg('Add User Account',
    h('div', { class: 'fg' },
      h('label', { class: 'fld' }, 'Full Name', nameIn),
      h('label', { class: 'fld' }, 'Account Type', typeSel),
      posFld, offIdFld, resFld,
      h('label', { class: 'fld' }, 'Username', uIn),
      h('label', { class: 'fld' }, 'Initial Password', pIn)
    ),
    h('div', { class: 'acts' },
      h('button', { class: 'btn', onclick: closeDlg }, 'Cancel'),
      h('button', { class: 'btn pri', onclick: () => {
        const name = nameIn.value.trim();
        const accountType = typeSel.value;
        const isOff = accountType === ACCOUNT_TYPES.PERSONNEL;
        const position = isOff ? posSel.value : '';
        const officialId = isOff ? offIdIn.value.trim().toUpperCase() : '';
        const residentId = !isOff ? resIdIn.value.trim().toUpperCase() : '';
        const username = uIn.value.trim().toLowerCase();
        const pw = pIn.value;
        if (!name || !/^[a-z0-9._-]{3,20}$/.test(username) || pw.length < 6) return toast('Enter valid name, username, and 6+ char password.', 'err');
        if (isOff && (!position || !/^[A-Z0-9-]{4,24}$/.test(officialId))) return toast('Select a position and enter a valid Official ID / Access Code.', 'err');
        if (store.users.some(u => u.username.toLowerCase() === username)) return toast('Username already exists.', 'err');
        const acc = { id: 'USR-' + Date.now(), username, password: hashPass(pw), name, accountType, position, officialId, barangay: settings.barangay, residentId, permissions: defaultPermsFor(accountType, position), active: true };
        store.users.push(acc);
        logAudit('USER_CREATE', `Created ${roleDisplay(acc)} account (${username})`);
        save(); closeDlg(); render(); toast('Account created.');
      } }, 'Create Account')
    )
  );
}

function settingsPage(v) {
  const me = store.currentUser;
  const canManageUsers = hasPerm('manage_users');
  const canAudit = hasPerm('view_audit_logs');
  const o = h('input', { value: me.name, maxlength: 60 });
  const b = h('input', { value: settings.barangay, maxlength: 80, disabled: !canManageUsers });
  const pwIn = h('input', { type: 'password', placeholder: 'Leave blank to keep current' });
  const newCatIn = h('input', { placeholder: 'New incident category name' });

  const catCard = canManageUsers ? h('div', { class: 'card' },
    h('h3', {}, 'Incident Categories Management'),
    h('div', { class: 'bar', style: 'margin-bottom:10px' },
      newCatIn,
      h('button', { class: 'btn sm teal', onclick: () => {
        const val = newCatIn.value.trim();
        if (!val || store.categories.includes(val)) return toast('Enter a unique category name.', 'err');
        store.categories.push(val);
        logAudit('CATEGORY_ADD', `Added incident category "${val}"`);
        commit(); toast('Category added.');
      } }, '+ Add Category')
    ),
    h('div', { class: 'bar' }, store.categories.map(cat =>
      h('span', { class: 'badge teal' }, cat, ' ',
        !DEFAULT_CATS.includes(cat) ? h('button', { style: 'border:0;background:none;cursor:pointer;font-weight:bold', onclick: () => {
          store.categories = store.categories.filter(x => x !== cat);
          commit();
        } }, '×') : null
      )
    ))
  ) : null;

  const userTable = canManageUsers ? h('div', { class: 'card' },
    h('div', { class: 'bar', style: 'justify-content:space-between' },
      h('h3', { style: 'margin:0' }, 'User Accounts & Role Permissions'),
      h('button', { class: 'btn sm pri', onclick: addUserDlg }, '+ Add Account')
    ),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Name', 'Username', 'Type / Position', 'Permissions', 'Status', 'Actions'].map(t => h('th', {}, t)))),
      h('tbody', {}, store.users.map(u => h('tr', {},
        h('td', {}, u.name, u.id === me.id ? ' (You)' : ''),
        h('td', {}, u.username),
        h('td', {}, roleDisplay(u)),
        h('td', {}, `${(u.permissions || []).length}/${ALL_PERM_KEYS.length}`),
        h('td', {}, h('span', { class: 'badge ' + (u.active ? 'emerald' : 'gray') }, u.active ? 'Active' : 'Deactivated')),
        h('td', { class: 'act' },
          h('button', { class: 'btn sm', onclick: () => editPermsDlg(u) }, 'Permissions'),
          u.id === me.id ? null : [
            h('button', { class: 'btn sm', onclick: () => { u.active = !u.active; logAudit('USER_STATUS', `${u.active ? 'Activated' : 'Deactivated'} ${u.username}`); save(); render(); } }, u.active ? 'Deactivate' : 'Activate'),
            h('button', { class: 'btn sm', onclick: () => confirmDlg(`Reset password for ${u.name} to "demo123"?`, () => { u.password = hashPass('demo123'); logAudit('PW_RESET', `Reset password for ${u.username}`); save(); toast('Password reset to demo123.'); }, 'Reset') }, 'Reset PW')
          ]
        )
      )))
    ))
  ) : null;

  const auditCard = canAudit ? h('div', { class: 'card' },
    h('h3', {}, `System Audit Trail (${store.auditLogs.length})`),
    store.auditLogs.length
      ? h('div', { class: 'tw' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Timestamp', 'User Responsible', 'Role', 'Action', 'Details'].map(t => h('th', {}, t)))),
          h('tbody', {}, store.auditLogs.slice(0, 50).map(a => h('tr', {},
            h('td', {}, fd(a.at)),
            h('td', {}, a.actorName),
            h('td', {}, a.roleLabel),
            h('td', {}, h('span', { class: 'badge blue' }, a.action)),
            h('td', {}, a.detail)
          )))
        ))
      : h('p', { class: 'muted' }, 'No audit entries yet.')
  ) : null;

  v.append(
    h('div', { class: 'card' }, h('h3', {}, 'My Profile & Barangay Configuration'),
      h('div', { class: 'fg' },
        h('label', { class: 'fld' }, 'Display Name', o),
        h('label', { class: 'fld' }, 'Barangay Jurisdiction', b),
        h('label', { class: 'fld' }, 'Role / Account Type', h('input', { value: roleDisplay(me), disabled: true })),
        h('label', { class: 'fld' }, 'Change Password', pwIn)
      ),
      h('div', { class: 'acts' },
        h('button', { class: 'btn dng', onclick: () => confirmDlg('Sign out of BlotterLink?', logoutUser, 'Sign Out') }, 'Sign Out'),
        h('button', { class: 'btn pri', onclick: () => {
          me.name = o.value.trim() || me.name;
          settings.officer = me.name;
          if (canManageUsers) settings.barangay = b.value.trim() || settings.barangay;
          if (pwIn.value) {
            if (pwIn.value.length < 6) return toast('Password must be at least 6 characters.', 'err');
            me.password = hashPass(pwIn.value);
          }
          logAudit('PROFILE_UPDATE', `Updated profile for ${me.username}`);
          save(); updateAuthUI(); render(); toast('Profile saved.');
        } }, 'Save Changes')
      )
    ),
    catCard,
    userTable,
    auditCard,
    canManageUsers ? h('div', { class: 'card' }, h('h3', {}, 'Database Backup & Reset'), h('div', { class: 'bar' },
      h('button', { class: 'btn', onclick: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ cases: store.db.getAllCases(), settings, users: store.users, residents: store.residents, auditLogs: store.auditLogs }, null, 2)], { type: 'application/json' })), download: 'blotterlink-backup.json' });
        a.click(); URL.revokeObjectURL(a.href);
      } }, 'Export JSON Backup'),
      h('button', { class: 'btn dng', onclick: () => confirmDlg('Restore all cases, residents, and logs to initial demo dataset?', () => {
        store.replaceAll(seed()); store.users = seedUsers(); store.residents = seedResidents(); store.auditLogs = []; loginUser(store.users[0]); commit(); toast('Demo dataset restored.');
      }, 'Restore Defaults') }, 'Reset Demo Data')
    )) : null
  );
}

/* ===================== SHELL, NAVIGATION & NOTIFICATIONS ===================== */
/* BlotterLink Core Capabilities: Blotters, Complaints, Digital ID & Blockchain Ledger */
function blotterlinkHubPage(v) {
  const u = store.currentUser;
  const resView = isResident(u);
  const cs = visibleCases().filter(c => !c.archived);
  const myRes = store.residents.find(r => r.id === (u.residentId || '')) || store.residents[0];
  const chainCheck = verifyBlockchainChain();

  // Digital ID Card Builder
  const targetRes = resView ? myRes : (store.residents[0] || { id: 'RES-1001', name: u.name, address: settings.barangay, purok: 'Purok 1', status: 'Active' });
  const resPicker = !resView
    ? sel(store.residents.map(r => `${r.id} — ${r.name}`), `${targetRes.id} — ${targetRes.name}`)
    : null;
  const idCardBox = h('div', { class: 'card' });

  const renderIdCard = () => {
    let chosen = targetRes;
    if (!resView && resPicker) {
      const rid = resPicker.value.split(' — ')[0];
      chosen = store.residents.find(r => r.id === rid) || targetRes;
    }
    const linkedCases = store.db.getAllCases().filter(c => !c.archived && (c.cId === chosen.id || c.rId === chosen.id));
    const idToken = computeBlockHash(0, chosen.id, chosen.registeredAt || '2026-01-01', 'DIGITAL_ID', chosen.id, chosen.name).slice(0, 16).toUpperCase();

    idCardBox.replaceChildren(
      h('div', { class: 'bar', style: 'justify-content:space-between;margin-bottom:10px' },
        h('h3', { style: 'margin:0' }, 'Barangay Digital ID — Verified Resident Credential'),
        resPicker ? h('label', { class: 'fld', style: 'min-width:240px' }, 'Select Resident Profile', resPicker) : null
      ),
      h('div', { class: 'fg' },
        h('div', { class: 'card', style: 'border-left:4px solid var(--teal)' },
          h('div', { class: 'badge teal', style: 'margin-bottom:8px' }, 'BLOTTERLINK DIGITAL ID · ' + (chosen.status || 'Active').toUpperCase()),
          h('div', { style: 'font-size:17px;font-weight:700' }, chosen.name),
          h('div', { class: 'muted', style: 'font-size:13px;margin:4px 0' }, `Digital ID: ${chosen.id} · Auth Token: BLK-${idToken}`),
          h('div', { style: 'font-size:13px' }, `Address: ${chosen.address || settings.barangay} (${chosen.purok || 'Purok 1'})`),
          h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, `Linked Blotter/Complaint Records: ${linkedCases.length}`)
        ),
        h('div', { class: 'card' },
          h('b', {}, 'Digital ID Capabilities'),
          h('ul', { class: 'l', style: 'margin-top:8px' },
            h('li', {}, 'Instant Resident ID auto-fill when logging Blotters or filing Complaints'),
            h('li', {}, 'Tamper-evident credential hash for barangay transaction & mediation verification'),
            h('li', {}, 'Privacy-scoped access for residents and authorized Lupon/Blotter desk workflows')
          ),
          h('div', { class: 'acts' },
            hasPerm('create_case') ? h('button', { class: 'btn sm teal', onclick: () => formDlg() }, 'File Blotter / Complaint') : null,
            h('button', { class: 'btn sm', onclick: () => {
              appendChainBlock('DIGITAL_ID_VERIFY', chosen.id, `Verified Digital ID BLK-${idToken} for ${chosen.name}`, u.name);
              commit();
              toast(`Digital ID ${chosen.id} verified and logged to ledger.`);
            } }, 'Verify Digital ID')
          )
        )
      )
    );
  };

  if (resPicker) resPicker.onchange = renderIdCard;
  renderIdCard();

  // BlotterLink Core Modules Grid (focused strictly on BlotterLink)
  const moduleCards = h('div', { class: 'grid2' },
    h('div', { class: 'card' },
      h('h3', {}, 'Blotters (Incident & Dispute Recording)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Structured recording of non-emergency incidents, disturbances, and community disputes with repeat-party cross-referencing and hearing scheduling.'),
      h('div', { class: 'acts' },
        h('button', { class: 'btn sm pri', onclick: () => go('records') }, `View Blotter Cases (${cs.length})`),
        hasPerm('create_case') ? h('button', { class: 'btn sm teal', onclick: () => formDlg() }, '+ Record Blotter') : null
      )
    ),
    h('div', { class: 'card' },
      h('h3', {}, 'Complaints (Mediation & Conciliation Intake)'),
      h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Formal resident grievances routed to Lupon assessment, mediation sessions, amicable settlements, or Certificate to File Action (CFA).'),
      h('div', { class: 'acts' },
        hasPerm('create_case') ? h('button', { class: 'btn sm teal', onclick: () => formDlg() }, '+ File Complaint') : null,
        !resView ? h('button', { class: 'btn sm', onclick: () => go('lupon') }, 'Open Lupon Desk') : null
      )
    ),
    h('div', { class: 'card' },
      h('h3', {}, 'Barangay Digital ID'),
      h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Unique resident identification credentials for quick verification, seamless blotter/complaint filing, and data-protected access.'),
      h('div', { class: 'acts' },
        !resView && hasPerm('manage_parties') ? h('button', { class: 'btn sm', onclick: () => go('repeat') }, 'Resident Directory') : null
      )
    ),
    h('div', { class: 'card' },
      h('h3', {}, 'Blockchain Record Integrity'),
      h('p', { class: 'muted', style: 'margin:0 0 10px' }, 'Cryptographically linked hash chain recording blotter intakes, workflow updates, and issued documents for tamper-evident verification.'),
      h('div', { class: 'badge ' + (chainCheck.valid ? 'emerald' : 'red') },
        chainCheck.valid ? `Chain Verified · ${chainCheck.count} Blocks` : `Tamper Detected at Block #${chainCheck.brokenAt}`
      )
    )
  );

  // Immutable Blockchain Hash Chain Table
  const chainRows = [...store.blockchainLedger].reverse().slice(0, 20);
  const chainCard = h('div', { class: 'card' },
    h('div', { class: 'bar', style: 'justify-content:space-between;margin-bottom:8px' },
      h('h3', { style: 'margin:0' }, `BlotterLink Blockchain Ledger (${store.blockchainLedger.length} Blocks)`),
      h('button', { class: 'btn sm teal', onclick: () => {
        const res = verifyBlockchainChain();
        toast(res.valid ? `Ledger intact: all ${res.count} blocks verified.` : `Integrity alert at block #${res.brokenAt}: ${res.reason}`, res.valid ? 'ok' : 'err');
      } }, 'Verify Chain Integrity')
    ),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Block #', 'Timestamp', 'Type', 'Reference', 'Summary', 'Block Hash'].map(t => h('th', {}, t)))),
      h('tbody', {}, chainRows.map(b => h('tr', {},
        h('td', {}, `#${b.index}`),
        h('td', {}, fd(b.at)),
        h('td', {}, h('span', { class: 'badge blue' }, b.recordType)),
        h('td', {}, b.refId),
        h('td', {}, b.summary),
        h('td', { title: b.hash }, h('code', {}, b.hash.slice(0, 18) + '…'))
      )))
    ))
  );

  v.append(
    h('div', { class: 'quick-bar' },
      h('div', {},
        h('b', {}, 'BlotterLink Core — Blotters, Complaints, Digital ID & Blockchain Ledger'),
        h('small', {}, `Jurisdiction: ${settings.barangay}`)
      ),
      hasPerm('create_case') ? h('button', { class: 'btn teal', onclick: () => formDlg() }, '+ New Blotter / Complaint') : null
    ),
    moduleCards,
    idCardBox,
    chainCard
  );
}

const ALL_PAGES = [
  ['blotterlink', 'BlotterLink Hub', 'shield-check', blotterlinkHubPage, () => hasPerm('view_cases')],
  ['dashboard', 'Dashboard', 'layout-dashboard', dashboard, () => hasPerm('view_cases')],
  ['records', 'Blotter Cases', 'folder-open', records, () => hasPerm('view_cases')],
  ['new', 'New Incident Intake', 'file-plus', null, () => hasPerm('create_case')],
  ['lupon', 'Lupon & Hearings', 'scale', luponPage, () => hasPerm('view_cases') && !isResident()],
  ['settlements', 'Settlements', 'handshake', settlementsPage, () => hasPerm('manage_settlement') && !isResident()],
  ['queue', 'Priority Queue', 'calendar-clock', queue, () => hasPerm('view_cases')],
  ['repeat', 'Residents & Repeat Parties', 'users', repeat, () => hasPerm('manage_parties') && !isResident()],
  ['reports', 'Analytics & Export', 'bar-chart-3', reports, () => hasPerm('generate_reports') && !isResident()],
  ['perf', 'DSAA Monitor', 'cpu', perf, () => hasPerm('view_analytics') && !isResident()],
  ['settings', 'Settings & Audit', 'settings', settingsPage, () => !!store.currentUser]
];

function allowedPages() {
  return ALL_PAGES.filter(([, , , , guard]) => guard());
}

function buildNav() {
  const pages = allowedPages();
  if (!pages.some(p => p[0] === ui.page)) ui.page = (pages[0] && pages[0][0]) || 'dashboard';
  $('nav').replaceChildren(
    ...pages.map(([k, l, ic]) =>
      h('button', {
        class: 'ni' + (ui.page === k ? ' on' : ''),
        'data-p': k,
        onclick: () => k === 'new' ? (go('records'), formDlg()) : go(k)
      }, h('i', { 'data-lucide': ic }), h('span', {}, l))
    )
  );
}

function go(p) {
  const pages = allowedPages();
  if (!pages.some(x => x[0] === p)) return toast('Access denied for this module.', 'err');
  ui.page = p;
  $('side').classList.remove('open');
  render();
}

function render() {
  if (!store.currentUser) return;
  buildNav();
  charts.forEach(c => c.destroy());
  charts = [];
  const p = allowedPages().find(x => x[0] === ui.page) || allowedPages()[0];
  $('title').textContent = p[1];
  $('crumb').textContent = `${store.currentUser.barangay || settings.barangay} / ${p[1]} · ${roleDisplay(store.currentUser)}`;
  $('meName').textContent = store.currentUser.name;
  $('meRole').textContent = roleDisplay(store.currentUser);
  document.querySelectorAll('.ni').forEach(b => b.classList.toggle('on', b.dataset.p === ui.page));
  const v = $('view');
  v.replaceChildren();
  if (p[3]) p[3](v);
  icons();
  updateBell();
}

function updateBell() {
  const u = store.currentUser;
  if (!u) return;
  const q = buildQueue();
  const resView = isResident(u);

  const dynamicAlerts = q.over.concat(q.today)
    .filter(item => !resView || isResidentCaseParty(item.c, u))
    .map(item => ({
      id: 'DYN-' + item.c.id + item.kind,
      tag: +new Date(item.dueAt) < new Date().setHours(0, 0, 0, 0) ? 'Overdue' : 'Today',
      cls: +new Date(item.dueAt) < new Date().setHours(0, 0, 0, 0) ? 'red' : 'amber',
      text: `${item.c.id} (${item.kind.replace('_', ' ')}) – ${fd(item.dueAt)}`,
      caseId: item.c.id,
      unread: true
    }));

  const storedNotifs = store.notifications
    .filter(n => resView ? (n.targetResidentId === u.residentId) : true)
    .slice(0, 10)
    .map(n => ({
      id: n.id,
      tag: 'Update',
      cls: 'teal',
      text: `${n.title}: ${n.message}`,
      caseId: n.caseId,
      unread: !(n.readBy || []).includes(u.id),
      raw: n
    }));

  const allItems = [...dynamicAlerts, ...storedNotifs];
  const unreadCount = allItems.filter(x => x.unread).length;

  $('bellN').textContent = unreadCount || '';
  $('bellN').hidden = !unreadCount;

  $('bellMenu').replaceChildren(
    h('div', { class: 'bell-head' },
      h('b', {}, `Notifications (${unreadCount} unread)`),
      storedNotifs.length ? h('button', {
        class: 'btn sm',
        onclick: () => {
          store.notifications.forEach(n => { if (!n.readBy.includes(u.id)) n.readBy.push(u.id); });
          save(); updateBell();
        }
      }, 'Mark all read') : null
    ),
    ...(allItems.length
      ? allItems.map(item => h('button', {
          class: 'bi' + (item.unread ? ' unread' : ''),
          onclick: () => {
            if (item.raw && !item.raw.readBy.includes(u.id)) {
              item.raw.readBy.push(u.id);
              save();
            }
            $('bellMenu').hidden = true;
            if (item.caseId) viewDlg(item.caseId);
          }
        }, h('span', { class: 'badge ' + item.cls }, item.tag), ` ${item.text}`))
      : [h('p', { class: 'muted', style: 'padding:8px' }, 'No new notifications.')])
  );
}

function init() {
  store.subscribe(render);
  load();
  store.rebuild();

  $('tabLogin').onclick = () => { ui.authTab = 'login'; renderAuthForm(); };
  $('tabReg').onclick = () => { ui.authTab = 'register'; renderAuthForm(); };
  $('tabForgot').onclick = () => { ui.authTab = 'forgot'; renderAuthForm(); };
  $('logoutBtn').onclick = () => confirmDlg('Sign out of BlotterLink?', logoutUser, 'Sign Out');
  if ($('headerLogoutBtn')) {
    $('headerLogoutBtn').onclick = () => confirmDlg('Sign out of BlotterLink?', logoutUser, 'Sign Out');
  }
  if ($('themeBtn')) {
    $('themeBtn').onclick = () => {
      settings.darkMode = !settings.darkMode;
      applyTheme();
      save();
      toast(settings.darkMode ? 'Dark mode enabled.' : 'Light mode enabled.');
    };
  }

  $('burger').onclick = () => innerWidth <= 820 ? $('side').classList.toggle('open') : $('side').classList.toggle('collapsed');
  $('bell').onclick = e => { e.stopPropagation(); $('bellMenu').hidden = !$('bellMenu').hidden; };
  document.addEventListener('click', e => { if (!$('bellMenu').contains(e.target)) $('bellMenu').hidden = true; });
  $('q').oninput = e => { ui.f.q = e.target.value; ui.page === 'records' ? render() : go('records'); };

  const tick = () => $('clock').textContent = new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'medium' });
  tick();
  setInterval(tick, 1000);
  setInterval(updateBell, 60000);

  updateAuthUI();
  if (store.currentUser) render();
}
init();
