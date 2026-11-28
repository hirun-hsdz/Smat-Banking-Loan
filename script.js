"use strict";

const API_CONFIG = {
  BASE_URL: "https://api.freeprojectapi.com/api/BankLoan/GetAllApplications", // <--  API base URL
  API_KEY: "https://api.freeprojectapi.com/api/BankLoan/GetAllApplications", // <--  browser-restricted key
  ENDPOINTS: {
    CUSTOMERS: "/customers",
    LOANS: "/loans",
    APPLICATIONS: "/applications",
    REPAYMENTS: "/repayments",
    REPORTS: "/reports",
  },
};

const E = API_CONFIG.ENDPOINTS;
const isLive = () => !API_CONFIG.BASE_URL.includes("YOUR_");

const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const lkr = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  maximumFractionDigits: 2,
});
const money = (n) => lkr.format(n || 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = () => iso(new Date());
function addMonths(s, n) {
  const d = new Date(s + "T00:00:00"),
    day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(
    Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()),
  );
  return iso(d);
}
const age = (s) => {
  const b = new Date(s),
    n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
};
const nextId = (p, list, start) =>
  p +
  (list.reduce(
    (m, x) => Math.max(m, parseInt(String(x.id).replace(/\D/g, "")) || 0),
    start - 1,
  ) +
    1);
const badge = (s) =>
  `<span class="badge s-${String(s).replace(/\W/g, "")}">${esc(s)}</span>`;
const btn = (act, id, label, cls = "") =>
  `<button class="mini ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
const mask = (n) => "*".repeat(Math.max(0, n.length - 4)) + n.slice(-4);

const LOAN_TYPES = [
  "Personal Loan",
  "Home Loan",
  "Vehicle Loan",
  "Education Loan",
  "Business Loan",
  "Emergency Loan",
  "Gold Loan",
];
const TYPE_RATE = {
  "Personal Loan": 14,
  "Home Loan": 9.5,
  "Vehicle Loan": 11,
  "Education Loan": 8,
  "Business Loan": 13,
  "Emergency Loan": 16,
  "Gold Loan": 10,
};
const DEMO_USERS = [
  {
    user: "admin",
    email: "admin@smartbank.demo",
    pass: "Admin@123",
    role: "admin",
    name: "Admin Silva",
  },
  {
    user: "officer",
    email: "officer@smartbank.demo",
    pass: "Officer@123",
    role: "officer",
    name: "Loan Officer Fernando",
  },
  {
    user: "customer",
    email: "customer@smartbank.demo",
    pass: "Customer@123",
    role: "customer",
    name: "Nimal Perera",
    customerId: "C-1001",
  },
];

const DB = {
  customers: [],
  applications: [],
  loans: [],
  repayments: [],
  notifications: [],
};
let CFG = {
  bank: "SMARTBANK",
  logo: "🏦",
  rate: 12,
  nApp: true,
  nPay: true,
  theme: "light",
};
let USER = null,
  CUR = "dashboard";
const NICS = new Map(); // full NICs live in memory only
const KEYS = {
  customers: "sb_customers",
  applications: "sb_applications",
  loans: "sb_loans",
  repayments: "sb_repayments",
  notifications: "sb_notifications",
};
const persist = (k) => {
  if (!isLive())
    try {
      localStorage.setItem(KEYS[k], JSON.stringify(DB[k]));
    } catch {
      /* storage blocked */
    }
};
const readStore = (k) => {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS[k]));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};
const saveCustomers = () => persist("customers"),
  loadCustomers = () => readStore("customers");
const saveApplications = () => persist("applications"),
  loadApplications = () => readStore("applications");
const saveLoans = () => persist("loans"),
  loadLoans = () => readStore("loans");
const saveRepayments = () => persist("repayments"),
  loadRepayments = () => readStore("repayments");
const saveNotifications = () => persist("notifications"),
  loadNotifications = () => readStore("notifications");
const saveSettings = () => {
  try {
    localStorage.setItem("sb_settings", JSON.stringify(CFG));
  } catch {}
};
const loadSettings = () => {
  try {
    CFG = { ...CFG, ...JSON.parse(localStorage.getItem("sb_settings")) };
  } catch {}
};
const mine = () => (USER?.role === "customer" ? USER.customerId : null);
const scope = (a) => (mine() ? a.filter((x) => x.customerId === mine()) : a);
const myCustomers = () =>
  mine() ? DB.customers.filter((c) => c.id === mine()) : DB.customers;
const isStaff = () => USER?.role !== "customer";

/* ---------- finance engine ---------- */
const emi = (P, rate, n) => {
  const r = rate / 1200;
  return r === 0
    ? P / n
    : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
}; // EMI = P·r·(1+r)^n / ((1+r)^n − 1)
function buildSchedule(P, rate, n, start) {
  const r = rate / 1200,
    e = round2(emi(P, rate, n));
  let bal = P;
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const interest = round2(bal * r),
      principal = i === n ? round2(bal) : round2(e - interest);
    rows.push({
      no: i,
      due: addMonths(start, i),
      principal,
      interest,
      total: round2(principal + interest),
      paid: 0,
      balance: round2(Math.max(0, bal - principal)),
    });
    bal = round2(bal - principal);
  }
  return rows;
}
const instStatus = (s) =>
  s.paid >= s.total - 0.005
    ? "Paid"
    : s.due < TODAY()
      ? "Overdue"
      : s.paid > 0
        ? "Partially Paid"
        : "Pending";
function refreshLoan(l) {
  l.totalRepay = round2(l.schedule.reduce((a, s) => a + s.total, 0));
  l.totalInterest = round2(l.schedule.reduce((a, s) => a + s.interest, 0));
  l.paid = round2(l.schedule.reduce((a, s) => a + s.paid, 0));
  l.outstanding = Math.max(0, round2(l.totalRepay - l.paid));
  if (l.status !== "Cancelled")
    l.status =
      l.outstanding < 0.01
        ? "Completed"
        : l.schedule.some((s) => instStatus(s) === "Overdue")
          ? "Overdue"
          : "Active";
  return l;
}
function buildLoan(app, start, id) {
  const schedule = buildSchedule(app.amount, app.rate, app.months, start);
  return refreshLoan({
    id,
    appId: app.id,
    customerId: app.customerId,
    customerName: app.customerName,
    type: app.type,
    principal: app.amount,
    rate: app.rate,
    months: app.months,
    emi: round2(emi(app.amount, app.rate, app.months)),
    start,
    end: addMonths(start, app.months),
    status: "Active",
    schedule,
  });
}
function applyPayment(loan, amt) {
  for (const s of loan.schedule) {
    const room = round2(s.total - s.paid);
    if (amt <= 0.004) break;
    if (room > 0.004) {
      const p = Math.min(amt, room);
      s.paid = round2(s.paid + p);
      amt = round2(amt - p);
    }
  }
  refreshLoan(loan);
}
const pctPaid = (l) =>
  l.totalRepay ? Math.round((l.paid / l.totalRepay) * 100) : 0;
const nextDue = (l) =>
  l.schedule.find((s) => s.paid < s.total - 0.005)?.due || "—";

/* ---------- demo seed ---------- */
function seedData() {
  const T = TODAY(),
    ago = (n) => addMonths(T, -n);
  const people = [
    [
      "C-1001",
      "Nimal Perera",
      "*****4521V",
      "1988-04-12",
      "Male",
      "nimal@example.test",
      "0771234501",
      "12 Galle Rd, Colombo 03",
      "Software Engineer",
      285000,
      "Permanent",
    ],
    [
      "C-1002",
      "Kavindi Jayasuriya",
      "********8812",
      "1991-09-03",
      "Female",
      "kavindi@example.test",
      "0712345602",
      "45 Temple Rd, Kandy",
      "Teacher",
      145000,
      "Permanent",
    ],
    [
      "C-1003",
      "Ruwan Fernando",
      "*****7790V",
      "1985-01-27",
      "Male",
      "ruwan@example.test",
      "0753456703",
      "8 Beach Rd, Galle",
      "Shop Owner",
      320000,
      "Business Owner",
    ],
    [
      "C-1004",
      "Shanika Rathnayake",
      "********3345",
      "1996-06-18",
      "Female",
      "shanika@example.test",
      "0764567804",
      "77 Lake View, Anuradhapura",
      "Nurse",
      118000,
      "Permanent",
    ],
    [
      "C-1005",
      "Tharindu Silva",
      "*****2210X",
      "1990-12-05",
      "Male",
      "tharindu@example.test",
      "0705678905",
      "3 Main St, Jaffna",
      "Driver",
      95000,
      "Contract",
    ],
    [
      "C-1006",
      "Ishara Wickramasinghe",
      "********5567",
      "1993-03-22",
      "Female",
      "ishara@example.test",
      "0726789006",
      "21 Hill St, Nuwara Eliya",
      "Designer",
      210000,
      "Self-employed",
    ],
  ];
  const customers = people.map((p, i) => ({
    id: p[0],
    name: p[1],
    nic: p[2],
    dob: p[3],
    gender: p[4],
    email: p[5],
    phone: p[6],
    address: p[7],
    occupation: p[8],
    income: p[9],
    employment: p[10],
    registered: ago(14 - i * 2),
  }));
  const applications = [],
    loans = [],
    repayments = [];
  [
    ["C-1001", "Personal Loan", 500000, 14, 24, 6, 6],
    ["C-1002", "Home Loan", 8000000, 9.5, 240, 3, 3],
    ["C-1003", "Vehicle Loan", 3500000, 11, 60, 8, 5],
    ["C-1004", "Education Loan", 900000, 8, 36, 12, 12],
  ].forEach(([cid, type, amount, rate, months, startAgo, paidN], i) => {
    const c = customers.find((x) => x.id === cid),
      app = {
        id: "A-" + (2001 + i),
        customerId: cid,
        customerName: c.name,
        type,
        amount,
        rate,
        months,
        income: c.income,
        employment: c.employment,
        purpose: type + " (demo)",
        date: ago(startAgo),
        status: "Approved",
        reason: "",
      };
    const loan = buildLoan(app, ago(startAgo), "L-" + (3001 + i));
    app.loanId = loan.id;
    loan.schedule.slice(0, paidN).forEach((s) => {
      s.paid = s.total;
      repayments.push({
        id: "P-" + (5001 + repayments.length),
        loanId: loan.id,
        customerId: cid,
        date: s.due,
        amount: s.total,
        method: ["Bank Transfer", "Online Payment", "Cash", "Card"][s.no % 4],
        ref: "DEMO-" + loan.id + "-" + s.no,
        status: "Completed (DEMO)",
      });
    });
    applications.push(app);
    loans.push(refreshLoan(loan));
  });
  [
    ["C-1005", "Emergency Loan", 150000, 16, 12, "Pending", "Medical expenses"],
    [
      "C-1006",
      "Business Loan",
      1200000,
      13,
      36,
      "Under Review",
      "Studio equipment",
    ],
    ["C-1002", "Gold Loan", 400000, 10, 12, "Pending", "Short-term needs"],
    ["C-1005", "Vehicle Loan", 2500000, 11, 48, "Rejected", "Three-wheeler"],
  ].forEach(([cid, type, amount, rate, months, status, purpose], i) => {
    const c = customers.find((x) => x.id === cid);
    applications.push({
      id: "A-" + (2005 + i),
      customerId: cid,
      customerName: c.name,
      type,
      amount,
      rate,
      months,
      income: c.income,
      employment: c.employment,
      purpose,
      date: ago(i % 2),
      status,
      reason:
        status === "Rejected" ? "Income too low for requested amount" : "",
    });
  });
  const notifications = [
    {
      id: "N-1",
      text: "New loan application A-2005 from Tharindu Silva",
      type: "app",
      time: new Date().toISOString(),
      read: false,
    },
    {
      id: "N-2",
      text: "Loan L-3001 approved for Nimal Perera",
      type: "app",
      time: new Date().toISOString(),
      read: true,
      customerId: "C-1001",
    },
  ];
  return { customers, applications, loans, repayments, notifications };
}


async function apiRequest(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (!API_CONFIG.API_KEY.includes("YOUR_"))
    headers["X-API-Key"] = API_CONFIG.API_KEY;
  let res;
  try {
    res = await fetch(API_CONFIG.BASE_URL + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Network error: the API cannot be reached.");
  }
  if (!res.ok) throw new Error(`The API returned an error (${res.status}).`);
  try {
    return await res.json();
  } catch {
    throw new Error("The API returned invalid data.");
  }
}
const asList = (d) => {
  const a = Array.isArray(d) ? d : d?.data;
  if (!Array.isArray(a))
    throw new Error("Unexpected API response (expected a list).");
  return a;
};
const asObj = (d) => {
  const o = d?.data ?? d;
  if (!o || typeof o !== "object" || Array.isArray(o))
    throw new Error("Unexpected API response (expected an object).");
  return o;
};
let apiWarned = false,
  busyN = 0;
function busy(on) {
  busyN += on ? 1 : -1;
  $("#busy").hidden = busyN <= 0;
}
async function dual(live, demo) {
  busy(true);
  try {
    if (!isLive()) return await demo();
    try {
      return await live();
    } catch (e) {
      if (!apiWarned) {
        toast(e.message + " Showing demo data instead.", "warn");
        apiWarned = true;
      }
      return await demo();
    }
  } finally {
    busy(false);
  }
}
const getCustomers = () =>
  dual(
    async () => asList(await apiRequest("GET", E.CUSTOMERS)),
    async () => DB.customers,
  );
const createCustomer = (c) =>
  dual(
    async () => asObj(await apiRequest("POST", E.CUSTOMERS, c)),
    async () => c,
  );
const updateCustomer = (id, c) =>
  dual(
    async () => asObj(await apiRequest("PUT", `${E.CUSTOMERS}/${id}`, c)),
    async () => c,
  );
const deleteCustomer = (id) =>
  dual(
    async () => {
      await apiRequest("DELETE", `${E.CUSTOMERS}/${id}`);
      return true;
    },
    async () => true,
  );
const getLoanApplications = () =>
  dual(
    async () => asList(await apiRequest("GET", E.APPLICATIONS)),
    async () => DB.applications,
  );
const submitLoanApplication = (a) =>
  dual(
    async () => asObj(await apiRequest("POST", E.APPLICATIONS, a)),
    async () => a,
  );
const updateApplication = (id, patch) =>
  dual(
    async () =>
      asObj(await apiRequest("PUT", `${E.APPLICATIONS}/${id}`, patch)),
    async () => patch,
  );
const approveLoan = (id, builtLoan) =>
  dual(
    async () =>
      asObj(await apiRequest("POST", `${E.APPLICATIONS}/${id}/approve`)),
    async () => builtLoan,
  );
const rejectLoan = (id, reason) =>
  dual(
    async () =>
      asObj(
        await apiRequest("POST", `${E.APPLICATIONS}/${id}/reject`, { reason }),
      ),
    async () => ({ status: "Rejected", reason }),
  );
const getLoans = () =>
  dual(
    async () => asList(await apiRequest("GET", E.LOANS)),
    async () => DB.loans,
  );
const getLoanDetails = (id) =>
  dual(
    async () => asObj(await apiRequest("GET", `${E.LOANS}/${id}`)),
    async () => DB.loans.find((l) => l.id === id),
  );
const getRepayments = () =>
  dual(
    async () => asList(await apiRequest("GET", E.REPAYMENTS)),
    async () => DB.repayments,
  );
const createRepayment = (r) =>
  dual(
    async () => asObj(await apiRequest("POST", E.REPAYMENTS, r)),
    async () => r,
  );
const getReports = (name, from, to) =>
  dual(
    async () =>
      asList(
        (await apiRequest("GET", `${E.REPORTS}/${name}?from=${from}&to=${to}`))
          .rows,
      ),
    async () =>
      REPORTS[name]
        .rows()
        .filter(
          (r) =>
            !r.date || ((!from || r.date >= from) && (!to || r.date <= to)),
        ),
  );

async function loadAll() {
  if (isLive()) {
    try {
      const [c, a, l, r] = await Promise.all([
        getCustomers(),
        getLoanApplications(),
        getLoans(),
        getRepayments(),
      ]);
      DB.customers = c;
      DB.applications = a;
      DB.loans = l;
      DB.repayments = r;
    } catch {
      /* dual() already showed a friendly message */
    }
  }
  if (!isLive() || !DB.customers.length) {
    const s = seedData();
    for (const k in KEYS) DB[k] = readStore(k) || s[k];
  }
  DB.loans.forEach((l) => {
    if (!l.schedule) Object.assign(l, buildLoan(l, l.start, l.id));
    refreshLoan(l);
  });
  for (const k in KEYS) persist(k);
}

/* ---------- toast, modal, confirm, forms ---------- */
function toast(msg, type = "") {
  const t = document.createElement("div");
  t.className = "toast " + type;
  t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), 4000);
}
function openModal(html, narrow) {
  $("#dlgBody").innerHTML = html;
  $("#dlg").classList.toggle("narrow", !!narrow);
  if (!$("#dlg").open) $("#dlg").showModal();
}
const closeModal = () => $("#dlg").open && $("#dlg").close();
function confirmBox(title, msg, ok = "Confirm") {
  return new Promise((res) => {
    openModal(
      `<h3>${esc(title)}</h3><p>${msg}</p><div class="row end"><button class="btn ghost" id="cNo">Cancel</button><button class="btn" id="cYes">${esc(ok)}</button></div>`,
      true,
    );
    $("#cYes").onclick = () => {
      closeModal();
      res(true);
    };
    $("#cNo").onclick = () => {
      closeModal();
      res(false);
    };
    $("#dlg").addEventListener("close", () => res(false), { once: true });
  });
}
/* Generic form: fields = [{k,l,t,o,r,v,ro,w,d,min,max,step}] */
function openForm({
  title,
  fields,
  values = {},
  submit = "Save",
  onSubmit,
  narrow,
}) {
  const field = (x) => {
    const v = values[x.k] ?? x.d ?? "",
      a = `id="f_${x.k}" name="${x.k}" ${x.ro ? "readonly" : ""}`;
    const inp =
      x.t === "select"
        ? `<select ${a}>${x.o
            .map((o) => {
              const [val, lab] = Array.isArray(o) ? o : [o, o];
              return `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(lab)}</option>`;
            })
            .join("")}</select>`
        : x.t === "textarea"
          ? `<textarea ${a}>${esc(v)}</textarea>`
          : `<input ${a} type="${x.t || "text"}" value="${esc(v)}" ${x.min != null ? `min="${x.min}"` : ""} ${x.max != null ? `max="${x.max}"` : ""} ${x.step ? `step="${x.step}"` : ""}>`;
    return `<div class="field ${x.w ? "full" : ""}"><label for="f_${x.k}">${x.l}${x.r ? " *" : ""}</label>${inp}<span class="err" data-err="${x.k}"></span></div>`;
  };
  openModal(
    `<h3>${title}</h3><form id="mform" class="fgrid" novalidate>${fields.map(field).join("")}<div class="full row end"><button type="button" class="btn ghost" data-act="closeModal">Cancel</button><button class="btn">${submit}</button></div></form>`,
    narrow,
  );
  $("#mform").onsubmit = async (e) => {
    e.preventDefault();
    let ok = true;
    const vals = {};
    for (const x of fields) {
      const el = $("#f_" + x.k);
      let v = el.value.trim();
      if (x.t === "number") v = v === "" ? "" : Number(v);
      vals[x.k] = v;
      let r = true;
      if (x.r && (v === "" || Number.isNaN(v))) r = "This field is required.";
      else if (x.v && v !== "") r = x.v(v, vals);
      $(`[data-err="${x.k}"]`).textContent = r === true ? "" : r;
      el.classList.toggle("bad", r !== true);
      if (r !== true) ok = false;
    }
    if (ok && (await onSubmit(vals)) !== false) closeModal();
  };
}
function notify(text, type, customerId, key) {
  if ((type === "app" && !CFG.nApp) || (type === "pay" && !CFG.nPay)) return;
  if (key && DB.notifications.some((n) => n.key === key)) return;
  DB.notifications.unshift({
    id: "N-" + Date.now() + Math.random().toString(36).slice(2, 5),
    text,
    type,
    customerId,
    key,
    time: new Date().toISOString(),
    read: false,
  });
  saveNotifications();
  updateBell();
}
const myNotifs = () =>
  mine()
    ? DB.notifications.filter((n) => n.customerId === mine())
    : DB.notifications;
function updateBell() {
  const n = myNotifs().filter((x) => !x.read).length,
    b = $("#bellCount");
  b.textContent = n;
  b.hidden = !n;
}

/* ---------- generic table (search, filter, sort, pagination) ---------- */
let T = {};
const C = (l, t, f) => ({ l, t, f }); // column: label, text-value fn, optional html fn
function tbl(id, cfg) {
  T[id] = { q: "", sort: null, dir: 1, page: 1, f: {}, ...(T[id] || {}), cfg };
  return `<div class="card"><div class="tbar">${cfg.tools || ""}<input class="search" data-tq="${id}" placeholder="Search…" aria-label="Search table"></div><div class="tw" id="t-${id}">${tbody(id)}</div></div>`;
}
function tbody(id) {
  const t = T[id],
    c = t.cfg,
    q = t.q.toLowerCase(),
    size = 6;
  const rows = c.rows().filter(
    (r) =>
      (!q ||
        c.cols.some((x) =>
          String(x.t(r) ?? "")
            .toLowerCase()
            .includes(q),
        )) &&
      (!c.filter || c.filter(r, t.f)),
  );
  if (t.sort != null) {
    const x = c.cols[t.sort];
    rows.sort((a, b) => {
      const A = x.t(a),
        B = x.t(b);
      return (
        (typeof A === "number" && typeof B === "number"
          ? A - B
          : String(A).localeCompare(String(B))) * t.dir
      );
    });
  }
  t.all = rows;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  t.page = Math.min(Math.max(1, t.page), pages);
  if (!rows.length)
    return `<div class="empty"><b>${c.icon || "📭"}</b>${c.empty || "No records found."}<small>Try changing the search or filters.</small></div>`;
  const part = rows.slice((t.page - 1) * size, t.page * size);
  return `<table><thead><tr>${c.cols.map((x, i) => `<th data-sort="${id}:${i}" tabindex="0">${x.l}${t.sort === i ? (t.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}${c.act ? "<th>Actions</th>" : ""}</tr></thead>
  <tbody>${part.map((r) => `<tr>${c.cols.map((x) => `<td data-label="${x.l}">${x.f ? x.f(r) : esc(x.t(r))}</td>`).join("")}${c.act ? `<td data-label="Actions" class="acts">${c.act(r)}</td>` : ""}</tr>`).join("")}</tbody></table>
  <div class="pager"><span>${(t.page - 1) * size + 1}–${Math.min(t.page * size, rows.length)} of ${rows.length}</span><span><button class="mini" data-pg="${id}:${t.page - 1}" ${t.page <= 1 ? "disabled" : ""}>‹ Prev</button> <button class="mini" data-pg="${id}:${t.page + 1}" ${t.page >= pages ? "disabled" : ""}>Next ›</button></span></div>`;
}
const refreshT = (id) => {
  const el = $("#t-" + id);
  if (el) el.innerHTML = tbody(id);
};
const sel = (id, key, label, opts) =>
  `<div class="field"><label>${label}</label><select data-tf="${id}:${key}"><option value="">All</option>${opts.map((o) => `<option>${esc(o)}</option>`).join("")}</select></div>`;
function exportCSV(cols, rows, name) {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }; // blocks spreadsheet formula injection
  const csv = [
    cols.map((c) => cell(c.l)).join(","),
    ...rows.map((r) => cols.map((c) => cell(c.t(r))).join(",")),
  ].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}
function printHTML(h) {
  $("#printArea").innerHTML = h;
  document.body.classList.add("printing");
  print();
  document.body.classList.remove("printing");
}

/* ---------- canvas charts (no libraries) ---------- */
const PAL = [
  "#4338CA",
  "#06B6D4",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#172554",
];
let CH = [];
const regChart = (id, fn) => CH.push({ id, fn });
const drawCharts = () =>
  CH.forEach(({ id, fn }) => {
    const c = document.getElementById(id);
    if (c && c.clientWidth) fn(c);
  });
const cssv = (n) =>
  getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const short = (n) =>
  n >= 1e6
    ? (n / 1e6).toFixed(1) + "M"
    : n >= 1e3
      ? Math.round(n / 1e3) + "k"
      : String(Math.round(n));
function prep(c) {
  const d = devicePixelRatio || 1,
    w = c.clientWidth,
    h = c.clientHeight;
  c.width = w * d;
  c.height = h * d;
  const x = c.getContext("2d");
  x.setTransform(d, 0, 0, d, 0, 0);
  c._hits = [];
  x.font = "11px Inter,sans-serif";
  return {
    x,
    w,
    h,
    mu: cssv("--muted") || "#667",
    ln: cssv("--line") || "#ddd",
    tx: cssv("--tx") || "#111",
  };
}
function axes(p, max) {
  const { x, w, h } = p;
  x.fillStyle = p.mu;
  x.strokeStyle = p.ln;
  x.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const y = 12 + (h - 40) * (1 - i / 4);
    x.beginPath();
    x.moveTo(48, y);
    x.lineTo(w - 8, y);
    x.stroke();
    x.fillText(short((max * i) / 4), 42, y + 4);
  }
}
function barChart(c, labels, vals, color) {
  const p = prep(c),
    { x, w, h } = p,
    max = Math.max(...vals, 1) * 1.1;
  axes(p, max);
  const bw = (w - 60) / labels.length;
  labels.forEach((l, i) => {
    const bh = ((h - 40) * vals[i]) / max,
      bx = 52 + i * bw + bw * 0.18,
      by = h - 28 - bh,
      ww = bw * 0.64,
      g = x.createLinearGradient(0, by, 0, h - 28);
    g.addColorStop(0, color);
    g.addColorStop(1, color + "55");
    x.fillStyle = g;
    x.beginPath();
    x.roundRect ? x.roundRect(bx, by, ww, bh, 6) : x.rect(bx, by, ww, bh);
    x.fill();
    x.fillStyle = p.mu;
    x.textAlign = "center";
    x.fillText(l.slice(0, 9), bx + ww / 2, h - 12);
    c._hits.push({ x: bx, y: by, w: ww, h: bh, t: `${l}: ${money(vals[i])}` });
  });
}
function lineChart(c, labels, vals, color) {
  const p = prep(c),
    { x, w, h } = p,
    max = Math.max(...vals, 1) * 1.1;
  axes(p, max);
  const step = (w - 70) / Math.max(1, labels.length - 1);
  const pt = (i) => [56 + i * step, h - 28 - ((h - 40) * vals[i]) / max];
  x.beginPath();
  vals.forEach((v, i) => (i ? x.lineTo(...pt(i)) : x.moveTo(...pt(i))));
  x.strokeStyle = color;
  x.lineWidth = 3;
  x.stroke();
  x.lineTo(...pt(vals.length - 1).map((v, k) => (k ? h - 28 : v)));
  x.lineTo(56, h - 28);
  x.fillStyle = color + "26";
  x.fill();
  vals.forEach((v, i) => {
    const [px, py] = pt(i);
    x.beginPath();
    x.arc(px, py, 4, 0, 7);
    x.fillStyle = color;
    x.fill();
    x.fillStyle = p.mu;
    x.textAlign = "center";
    x.fillText(labels[i], px, h - 12);
    c._hits.push({
      x: px - 10,
      y: py - 10,
      w: 20,
      h: 20,
      t: `${labels[i]}: ${money(v)}`,
    });
  });
}
function donut(c, labels, vals, fmtV = (v) => v) {
  const p = prep(c),
    { x, w, h } = p,
    tot = vals.reduce((a, b) => a + b, 0),
    narrow = w < 360,
    cx = narrow ? w / 2 : Math.min(w * 0.36, h / 2),
    cy = narrow ? h * 0.38 : h / 2,
    R = Math.min(narrow ? h * 0.34 : h / 2 - 8, cx - 6);
  if (!tot) {
    x.fillStyle = p.mu;
    x.textAlign = "center";
    x.fillText("No data yet", w / 2, h / 2);
    return;
  }
  let a = -Math.PI / 2;
  vals.forEach((v, i) => {
    const s = (v / tot) * Math.PI * 2;
    x.beginPath();
    x.arc(cx, cy, R, a, a + s);
    x.arc(cx, cy, R * 0.6, a + s, a, true);
    x.closePath();
    x.fillStyle = PAL[i % PAL.length];
    x.fill();
    a += s;
  });
  x.fillStyle = p.tx;
  x.textAlign = "center";
  x.font = "700 15px Inter,sans-serif";
  x.fillText(fmtV(tot), cx, cy + 5);
  x.font = "11px Inter,sans-serif";
  labels.forEach((l, i) => {
    const lx = narrow ? 14 + (i % 2) * (w / 2) : cx * 2 + 16,
      ly = narrow ? h * 0.8 + Math.floor(i / 2) * 16 : 20 + i * 20;
    x.fillStyle = PAL[i % PAL.length];
    x.fillRect(lx, ly - 9, 10, 10);
    x.fillStyle = p.tx;
    x.textAlign = "left";
    x.fillText(`${l} (${fmtV(vals[i])})`, lx + 15, ly);
  });
}
document.addEventListener("mousemove", (e) => {
  const c = e.target;
  if (!c.classList?.contains("cv") || !c._hits) return;
  const r = c.getBoundingClientRect(),
    mx = e.clientX - r.left,
    my = e.clientY - r.top,
    h = c._hits.find(
      (k) => mx >= k.x && mx <= k.x + k.w && my >= k.y && my <= k.y + k.h,
    );
  c.title = h ? h.t : "";
});
new ResizeObserver(() => drawCharts()).observe(document.body);
const lastMonths = (n) =>
  Array.from({ length: n }, (_, i) => {
    const d = addMonths(TODAY(), i - n + 1);
    return {
      key: d.slice(0, 7),
      label: new Date(d + "T00:00:00").toLocaleString("en", { month: "short" }),
    };
  });
function animateCounters() {
  $$("[data-count]").forEach((el) => {
    const end = +el.dataset.count,
      money_ = "money" in el.dataset,
      t0 = performance.now();
    (function tick(t) {
      const p = Math.min(1, (t - t0) / 800);
      el.textContent = money_
        ? money(end * p)
        : Math.round(end * p).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  });
}

const sumBy = (a, f) => a.reduce((s, x) => s + f(x), 0);
function dashboard() {
  const L = scope(DB.loans),
    A = scope(DB.applications),
    R = scope(DB.repayments),
    cs = myCustomers(),
    m0 = TODAY().slice(0, 7),
    m1 = addMonths(TODAY(), -1).slice(0, 7);
  const inM = (a, f, m) => a.filter((x) => f(x).slice(0, 7) === m),
    tr = (c, p) => (p ? Math.round(((c - p) / p) * 100) : c ? 100 : 0);
  const cards = [
    [
      "👥",
      "Total Customers",
      cs.length,
      0,
      tr(
        inM(cs, (c) => c.registered, m0).length,
        inM(cs, (c) => c.registered, m1).length,
      ),
    ],
    [
      "💼",
      "Total Loans",
      L.length,
      0,
      tr(inM(L, (l) => l.start, m0).length, inM(L, (l) => l.start, m1).length),
    ],
    [
      "✅",
      "Active Loans",
      L.filter((l) => ["Active", "Overdue"].includes(l.status)).length,
      0,
      null,
    ],
    [
      "⏳",
      "Pending Applications",
      A.filter((a) => ["Pending", "Under Review"].includes(a.status)).length,
      0,
      null,
    ],
    [
      "👍",
      "Approved Loans",
      A.filter((a) => a.status === "Approved").length,
      0,
      null,
    ],
    [
      "🚫",
      "Rejected Applications",
      A.filter((a) => a.status === "Rejected").length,
      0,
      null,
    ],
    [
      "💰",
      "Total Loan Amount",
      sumBy(L, (l) => l.principal),
      1,
      tr(
        sumBy(
          inM(L, (l) => l.start, m0),
          (l) => l.principal,
        ),
        sumBy(
          inM(L, (l) => l.start, m1),
          (l) => l.principal,
        ),
      ),
    ],
    ["📉", "Outstanding Balance", sumBy(L, (l) => l.outstanding), 1, null],
    [
      "💳",
      "Total Repayments",
      sumBy(R, (r) => r.amount),
      1,
      tr(
        sumBy(
          inM(R, (r) => r.date, m0),
          (r) => r.amount,
        ),
        sumBy(
          inM(R, (r) => r.date, m1),
          (r) => r.amount,
        ),
      ),
    ],
    [
      "⚠️",
      "Overdue Loans",
      L.filter((l) => l.status === "Overdue").length,
      0,
      null,
    ],
  ];
  CH = [];
  const mo = lastMonths(6);
  regChart("ch1", (c) =>
    barChart(
      c,
      mo.map((m) => m.label),
      mo.map((m) =>
        sumBy(
          L.filter((l) => l.start.slice(0, 7) === m.key),
          (l) => l.principal,
        ),
      ),
      PAL[0],
    ),
  );
  regChart("ch2", (c) =>
    donut(
      c,
      ["Pending", "Under Review", "Approved", "Rejected"],
      ["Pending", "Under Review", "Approved", "Rejected"].map(
        (s) => A.filter((a) => a.status === s).length,
      ),
    ),
  );
  regChart("ch3", (c) =>
    lineChart(
      c,
      mo.map((m) => m.label),
      mo.map((m) =>
        sumBy(
          R.filter((r) => r.date.slice(0, 7) === m.key),
          (r) => r.amount,
        ),
      ),
      PAL[2],
    ),
  );
  regChart("ch4", (c) =>
    donut(
      c,
      LOAN_TYPES.map((t) => t.replace(" Loan", "")),
      LOAN_TYPES.map((t) =>
        sumBy(
          L.filter((l) => l.type === t),
          (l) => l.principal,
        ),
      ),
      short,
    ),
  );
  regChart("ch5", (c) =>
    barChart(
      c,
      LOAN_TYPES.map((t) => t.replace(" Loan", "")),
      LOAN_TYPES.map((t) =>
        sumBy(
          L.filter((l) => l.type === t),
          (l) => l.outstanding,
        ),
      ),
      PAL[3],
    ),
  );
  return `<div class="head"><h2>${isStaff() ? "Dashboard" : "My Dashboard"}</h2><button class="btn" data-act="newApp">+ New Loan Application</button></div>
  <div class="stats">${cards.map((c, i) => `<article class="stat g${(i % 6) + 1}"><span class="ico">${c[0]}</span><div><small>${c[1]}</small><b data-count="${Math.round(c[2])}" ${c[3] ? "data-money" : ""}>0</b><em>${c[4] == null ? "&nbsp;" : (c[4] >= 0 ? "▲ " : "▼ ") + Math.abs(c[4]) + "% vs last month"}</em></div></article>`).join("")}</div>
  <div class="charts">${[
    ["ch1", "Monthly Loan Distribution"],
    ["ch2", "Loan Approval Statistics"],
    ["ch3", "Monthly Repayment Analysis"],
    ["ch4", "Loan Category Distribution"],
    ["ch5", "Outstanding Loan Analysis"],
  ]
    .map(
      ([id, t]) =>
        `<div class="card"><h3>${t}</h3><canvas class="cv" id="${id}" role="img" aria-label="${t}"></canvas></div>`,
    )
    .join("")}</div>`;
}

/* ----- customers ----- */
const customerFields = (edit) => [
  { k: "id", l: "Customer ID (auto)", ro: true },
  {
    k: "name",
    l: "Full name",
    r: 1,
    v: (v) =>
      /^[A-Za-z][A-Za-z .'-]{2,}$/.test(v) ||
      "Letters only, at least 3 characters.",
  },
  {
    k: "nic",
    l: "NIC number",
    r: 1,
    ro: edit,
    v: (v) =>
      /^(\d{9}[VvXx]|\d{12})$/.test(v) || "Use 9 digits + V/X, or 12 digits.",
  },
  {
    k: "dob",
    l: "Date of birth",
    t: "date",
    r: 1,
    v: (v) =>
      (age(v) >= 18 && age(v) <= 100) || "Customer must be 18–100 years old.",
  },
  {
    k: "gender",
    l: "Gender",
    t: "select",
    o: ["Male", "Female", "Other"],
    r: 1,
  },
  {
    k: "email",
    l: "Email",
    t: "email",
    r: 1,
    v: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || "Enter a valid email.",
  },
  {
    k: "phone",
    l: "Phone number",
    r: 1,
    v: (v) =>
      /^(\+94|0)7\d{8}$/.test(v.replace(/\s/g, "")) ||
      "Use a Sri Lankan mobile like 0771234567.",
  },
  {
    k: "address",
    l: "Address",
    w: 1,
    r: 1,
    v: (v) => v.length >= 5 || "Enter a fuller address.",
  },
  {
    k: "occupation",
    l: "Occupation",
    r: 1,
    v: (v) => v.length >= 2 || "Required.",
  },
  {
    k: "income",
    l: "Monthly income (LKR)",
    t: "number",
    r: 1,
    min: 0,
    v: (v) => v > 0 || "Must be greater than 0.",
  },
  {
    k: "employment",
    l: "Employment type",
    t: "select",
    o: [
      "Permanent",
      "Contract",
      "Self-employed",
      "Business Owner",
      "Part-time",
    ],
    r: 1,
  },
  { k: "registered", l: "Registration date", t: "date", ro: true },
];
function customersView() {
  return (
    `<div class="head"><h2>Customers</h2><button class="btn" data-act="addCustomer">+ Add Customer</button></div>` +
    tbl("cust", {
      tools: sel("cust", "emp", "Employment", [
        "Permanent",
        "Contract",
        "Self-employed",
        "Business Owner",
        "Part-time",
      ]),
      icon: "👥",
      empty: "No customers yet.",
      rows: () => DB.customers,
      filter: (r, f) => !f.emp || r.employment === f.emp,
      cols: [
        C("ID", (r) => r.id),
        C("Name", (r) => r.name),
        C("NIC (masked)", (r) => r.nic),
        C("Phone", (r) => r.phone),
        C(
          "Income",
          (r) => r.income,
          (r) => money(r.income),
        ),
        C("Employment", (r) => r.employment),
        C("Registered", (r) => r.registered),
      ],
      act: (r) =>
        btn("viewCustomer", r.id, "View") +
        btn("editCustomer", r.id, "Edit") +
        (USER.role === "admin" ? btn("delCustomer", r.id, "Delete", "no") : ""),
    })
  );
}
function customerForm(c) {
  const edit = !!c;
  openForm({
    title: edit ? "Edit customer" : "Add customer",
    fields: customerFields(edit),
    values: c || { id: nextId("C-", DB.customers, 1001), registered: TODAY() },
    submit: edit ? "Save changes" : "Add customer",
    onSubmit: async (v) => {
      if (!edit) {
        const m = mask(v.nic.toUpperCase());
        if (
          DB.customers.some(
            (x) =>
              x.nic === m &&
              (!NICS.has(x.id) || NICS.get(x.id) === v.nic.toUpperCase()),
          )
        ) {
          $('[data-err="nic"]').textContent =
            "A customer with this NIC already exists (demo duplicate check).";
          return false;
        }
        NICS.set(v.id, v.nic.toUpperCase());
        v.nic = m;
      } else v.nic = c.nic;
      const saved = {
        ...v,
        ...(await (edit ? updateCustomer(v.id, v) : createCustomer(v))),
      };
      if (edit)
        Object.assign(
          DB.customers.find((x) => x.id === v.id),
          saved,
        );
      else DB.customers.push(saved);
      saveCustomers();
      toast(edit ? "Customer updated." : "Customer added.");
      refresh();
    },
  });
}
function customerProfile(c) {
  const ls = DB.loans.filter((l) => l.customerId === c.id),
    as = DB.applications.filter((a) => a.customerId === c.id);
  openModal(`<h3>👤 ${esc(c.name)} <small>${esc(c.id)}</small></h3><div class="kv">${[
    ["NIC (masked)", c.nic],
    ["Date of birth", c.dob],
    ["Gender", c.gender],
    ["Email", c.email],
    ["Phone", c.phone],
    ["Address", c.address],
    ["Occupation", c.occupation],
    ["Monthly income", money(c.income)],
    ["Employment", c.employment],
    ["Registered", c.registered],
  ]
    .map(([k, v]) => `<div><small>${k}</small>${esc(v)}</div>`)
    .join("")}</div>
  <h3>Loans (${ls.length})</h3>${ls.length ? ls.map((l) => `<p>${esc(l.id)} · ${esc(l.type)} · ${money(l.principal)} · ${badge(l.status)} · outstanding ${money(l.outstanding)}</p>`).join("") : "<p><small>No loans.</small></p>"}
  <h3>Applications (${as.length})</h3>${as.length ? as.map((a) => `<p>${esc(a.id)} · ${esc(a.type)} · ${money(a.amount)} · ${badge(a.status)}</p>`).join("") : "<p><small>No applications.</small></p>"}`);
}

/* ----- applications ----- */
function appForm(a, preset = {}) {
  const edit = !!a,
    custs = isStaff() ? DB.customers : myCustomers();
  openForm({
    title: edit ? "Edit application " + a.id : "New loan application",
    submit: edit ? "Save changes" : "Submit application",
    values: a || {
      id: nextId("A-", DB.applications, 2001),
      customerId: mine() || custs[0]?.id,
      type: "Personal Loan",
      rate: CFG.rate,
      months: 12,
      date: TODAY(),
      ...preset,
    },
    fields: [
      { k: "id", l: "Application ID (auto)", ro: true },
      {
        k: "customerId",
        l: "Customer",
        t: "select",
        o: custs.map((c) => [c.id, `${c.id} · ${c.name}`]),
        r: 1,
      },
      { k: "type", l: "Loan type", t: "select", o: LOAN_TYPES, r: 1 },
      {
        k: "amount",
        l: "Requested amount (LKR)",
        t: "number",
        r: 1,
        min: 0,
        v: (v) =>
          (v >= 10000 && v <= 50000000) ||
          "Enter between LKR 10,000 and 50,000,000.",
      },
      {
        k: "rate",
        l: "Interest rate (% p.a.)",
        t: "number",
        r: 1,
        step: "0.01",
        v: (v) => (v >= 0 && v <= 40) || "Enter 0–40%.",
      },
      {
        k: "months",
        l: "Duration (months)",
        t: "number",
        r: 1,
        v: (v) =>
          (Number.isInteger(v) && v >= 3 && v <= 360) || "Whole months, 3–360.",
      },
      {
        k: "income",
        l: "Monthly income (LKR)",
        t: "number",
        r: 1,
        v: (v) => v > 0 || "Must be greater than 0.",
      },
      {
        k: "employment",
        l: "Employment details",
        r: 1,
        v: (v) => v.length >= 3 || "Please describe your employment.",
      },
      {
        k: "purpose",
        l: "Purpose of loan",
        t: "textarea",
        w: 1,
        r: 1,
        v: (v) => v.length >= 5 || "Describe the purpose.",
      },
      { k: "date", l: "Application date", t: "date", ro: true },
    ],
    onSubmit: async (v) => {
      const cust = DB.customers.find((c) => c.id === v.customerId);
      if (!cust) {
        toast("Select a valid customer.", "error");
        return false;
      }
      const rec = {
        ...v,
        customerName: cust.name,
        status: edit ? a.status : "Pending",
        reason: edit ? a.reason : "",
      };
      const saved = {
        ...rec,
        ...(await (edit
          ? updateApplication(rec.id, rec)
          : submitLoanApplication(rec))),
      };
      if (edit) Object.assign(a, saved);
      else {
        DB.applications.push(saved);
        notify(`New loan application ${saved.id} from ${cust.name}`, "app");
      }
      saveApplications();
      toast(edit ? "Application updated." : "Application submitted.");
      refresh();
    },
  });
}
function applicationsView() {
  const open = (a) => ["Pending", "Under Review"].includes(a.status);
  return (
    `<div class="head"><h2>Loan Applications</h2><button class="btn" data-act="newApp">+ New Application</button></div>` +
    tbl("apps", {
      tools: sel("apps", "st", "Status", [
        "Pending",
        "Under Review",
        "Approved",
        "Rejected",
      ]),
      icon: "📝",
      empty: "No applications yet.",
      rows: () => scope(DB.applications),
      filter: (r, f) => !f.st || r.status === f.st,
      cols: [
        C("ID", (r) => r.id),
        C("Customer", (r) => r.customerName),
        C("Type", (r) => r.type),
        C(
          "Amount",
          (r) => r.amount,
          (r) => money(r.amount),
        ),
        C(
          "Rate",
          (r) => r.rate,
          (r) => r.rate + "%",
        ),
        C("Months", (r) => r.months),
        C("Date", (r) => r.date),
        C(
          "Status",
          (r) => r.status,
          (r) => badge(r.status),
        ),
      ],
      act: (a) =>
        btn("viewApp", a.id, "View") +
        (open(a) ? btn("editApp", a.id, "Edit") : "") +
        (isStaff() && a.status === "Pending"
          ? btn("reviewApp", a.id, "Review")
          : "") +
        (isStaff() && open(a)
          ? btn("approveApp", a.id, "Approve", "ok") +
            btn("rejectApp", a.id, "Reject", "no")
          : ""),
    })
  );
}
function appDetails(a) {
  openModal(
    `<h3>Application ${esc(a.id)} ${badge(a.status)}</h3><div class="kv">${[
      ["Customer", `${a.customerName} (${a.customerId})`],
      ["Loan type", a.type],
      ["Requested", money(a.amount)],
      ["Interest rate", a.rate + "% p.a."],
      ["Duration", a.months + " months"],
      ["Est. monthly installment", money(emi(a.amount, a.rate, a.months))],
      ["Monthly income", money(a.income)],
      ["Employment", a.employment],
      ["Applied on", a.date],
      ["Loan ID", a.loanId || "—"],
      ["Rejection reason", a.reason || "—"],
    ]
      .map(([k, v]) => `<div><small>${k}</small>${esc(v)}</div>`)
      .join("")}</div><p><small>Purpose:</small> ${esc(a.purpose)}</p>`,
  );
}
async function approveApp(a) {
  if (
    !(await confirmBox(
      "Approve application?",
      `Approve <b>${esc(a.id)}</b> for ${esc(a.customerName)} (${money(a.amount)})? A loan and repayment schedule will be created.`,
      "Approve",
    ))
  )
    return;
  const built = buildLoan(a, TODAY(), nextId("L-", DB.loans, 3001)),
    res = await approveLoan(a.id, built),
    loan = { ...built, ...res };
  if (!Array.isArray(loan.schedule)) Object.assign(loan, built);
  refreshLoan(loan);
  DB.loans.push(loan);
  a.status = "Approved";
  a.loanId = loan.id;
  saveLoans();
  saveApplications();
  notify(`Loan ${loan.id} approved for ${a.customerName}`, "app", a.customerId);
  toast(`Approved. Loan ${loan.id} created.`);
  refresh();
}
function rejectApp(a) {
  openForm({
    title: `Reject ${a.id}: confirm with a reason`,
    narrow: true,
    submit: "Confirm rejection",
    fields: [
      {
        k: "reason",
        l: "Rejection reason",
        t: "textarea",
        w: 1,
        r: 1,
        v: (v) => v.length >= 5 || "Give a short reason (5+ characters).",
      },
    ],
    onSubmit: async (v) => {
      await rejectLoan(a.id, v.reason);
      a.status = "Rejected";
      a.reason = v.reason;
      saveApplications();
      notify(`Application ${a.id} rejected`, "app", a.customerId);
      toast("Application rejected.");
      refresh();
    },
  });
}

/* ----- loans ----- */
const loanCols = (slim) =>
  slim
    ? [
        C("Loan ID", (r) => r.id),
        C("Customer", (r) => r.customerName),
        C(
          "Installment",
          (r) => r.emi,
          (r) => money(r.emi),
        ),
        C(
          "Outstanding",
          (r) => r.outstanding,
          (r) => money(r.outstanding),
        ),
        C("Next due", nextDue),
        C(
          "Progress",
          pctPaid,
          (r) =>
            `<progress value="${pctPaid(r)}" max="100"></progress> ${pctPaid(r)}%`,
        ),
        C(
          "Status",
          (r) => r.status,
          (r) => badge(r.status),
        ),
      ]
    : [
        C("Loan ID", (r) => r.id),
        C("Customer", (r) => r.customerName),
        C("Type", (r) => r.type),
        C(
          "Principal",
          (r) => r.principal,
          (r) => money(r.principal),
        ),
        C(
          "Rate",
          (r) => r.rate,
          (r) => r.rate + "%",
        ),
        C("Months", (r) => r.months),
        C(
          "Installment",
          (r) => r.emi,
          (r) => money(r.emi),
        ),
        C(
          "Total interest",
          (r) => r.totalInterest,
          (r) => money(r.totalInterest),
        ),
        C(
          "Total repayment",
          (r) => r.totalRepay,
          (r) => money(r.totalRepay),
        ),
        C(
          "Outstanding",
          (r) => r.outstanding,
          (r) => money(r.outstanding),
        ),
        C("Start", (r) => r.start),
        C("End", (r) => r.end),
        C(
          "Status",
          (r) => r.status,
          (r) => badge(r.status),
        ),
      ];
function loansView(title, id, pred, slim) {
  return (
    `<div class="head"><h2>${title}</h2></div>` +
    tbl(id, {
      tools:
        sel(id, "st", "Status", [
          "Active",
          "Completed",
          "Overdue",
          "Cancelled",
        ]) + sel(id, "ty", "Type", LOAN_TYPES),
      icon: "💼",
      empty: "No loans here yet. Approve an application to create one.",
      rows: () => scope(DB.loans).filter(pred),
      filter: (r, f) =>
        (!f.st || r.status === f.st) && (!f.ty || r.type === f.ty),
      cols: loanCols(slim),
      act: (l) =>
        btn("viewLoan", l.id, "Details") +
        (["Active", "Overdue"].includes(l.status)
          ? btn("payLoan", l.id, "Pay", "ok")
          : ""),
    })
  );
}
async function loanDetails(id) {
  const l0 = await getLoanDetails(id),
    l = (l0 && DB.loans.find((x) => x.id === id)) || l0;
  if (!l) return toast("Loan not found.", "error");
  const hist = DB.loans.filter(
    (x) => x.customerId === l.customerId && x.id !== l.id,
  );
  openModal(`<h3>Loan ${esc(l.id)} ${badge(l.status)}</h3><div class="kv">${[
    ["Customer", `${l.customerName} (${l.customerId})`],
    ["Type", l.type],
    ["Principal", money(l.principal)],
    ["Rate", l.rate + "% p.a."],
    ["Duration", l.months + " months"],
    ["Monthly installment", money(l.emi)],
    ["Total interest", money(l.totalInterest)],
    ["Total repayment", money(l.totalRepay)],
    ["Paid so far", money(l.paid)],
    ["Outstanding", money(l.outstanding)],
    ["Start", l.start],
    ["End", l.end],
  ]
    .map(([k, v]) => `<div><small>${k}</small>${esc(v)}</div>`)
    .join("")}</div>
  <p>Repaid: <progress value="${pctPaid(l)}" max="100"></progress> ${pctPaid(l)}%</p>
  <h3>Repayment schedule</h3><div class="tw"><table><thead><tr>${["#", "Due date", "Principal", "Interest", "Installment", "Paid", "Balance", "Status"].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${l.schedule.map((s) => `<tr><td data-label="#">${s.no}</td><td data-label="Due">${s.due}</td><td data-label="Principal">${money(s.principal)}</td><td data-label="Interest">${money(s.interest)}</td><td data-label="Installment">${money(s.total)}</td><td data-label="Paid">${money(s.paid)}</td><td data-label="Balance">${money(s.balance)}</td><td data-label="Status">${badge(instStatus(s))}</td></tr>`).join("")}</tbody></table></div>
  <h3>Customer loan history</h3>${hist.length ? hist.map((x) => `<p>${esc(x.id)} · ${esc(x.type)} · ${money(x.principal)} · ${badge(x.status)}</p>`).join("") : "<p><small>No other loans for this customer.</small></p>"}`);
}

/* ----- repayments (DEMO only) ----- */
function payForm(loanId) {
  const loans = scope(DB.loans).filter((l) =>
    ["Active", "Overdue"].includes(l.status),
  );
  if (!loans.length) return toast("No active loans to repay.", "warn");
  const first = loans.find((l) => l.id === loanId) || loans[0],
    due = first.schedule.find((s) => s.paid < s.total - 0.005);
  openForm({
    title: "Record repayment (DEMO transaction)",
    submit: "Record demo payment",
    values: {
      loanId: first.id,
      date: TODAY(),
      method: "Cash",
      amount: due ? round2(due.total - due.paid) : first.outstanding,
    },
    fields: [
      {
        k: "loanId",
        l: "Loan",
        t: "select",
        o: loans.map((l) => [
          l.id,
          `${l.id} · ${l.customerName} · outstanding ${money(l.outstanding)}`,
        ]),
        r: 1,
        w: 1,
      },
      {
        k: "amount",
        l: "Amount paid (LKR)",
        t: "number",
        r: 1,
        step: "0.01",
        v: (v, all) => {
          const l = DB.loans.find((x) => x.id === all.loanId);
          return (
            (v > 0 && l && v <= l.outstanding + 0.005) ||
            `Must be above 0 and not more than the outstanding ${money(l?.outstanding)}.`
          );
        },
      },
      {
        k: "date",
        l: "Payment date",
        t: "date",
        r: 1,
        v: (v) => v <= TODAY() || "Payment date cannot be in the future.",
      },
      {
        k: "method",
        l: "Payment method",
        t: "select",
        o: ["Cash", "Bank Transfer", "Card", "Online Payment"],
        r: 1,
      },
      {
        k: "ref",
        l: "Reference number (optional)",
        v: (v) =>
          /^[A-Za-z0-9-]{4,30}$/.test(v) || "4–30 letters, digits or dashes.",
      },
    ],
    onSubmit: async (v) => {
      const loan = DB.loans.find((l) => l.id === v.loanId),
        rep = {
          id: nextId("P-", DB.repayments, 5001),
          loanId: loan.id,
          customerId: loan.customerId,
          date: v.date,
          amount: round2(v.amount),
          method: v.method,
          ref:
            v.ref ||
            "DEMO-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
          status: "Completed (DEMO)",
        };
      const saved = { ...rep, ...(await createRepayment(rep)) };
      applyPayment(loan, rep.amount);
      DB.repayments.push(saved);
      saveLoans();
      saveRepayments();
      notify(
        `Demo repayment ${saved.id} of ${money(saved.amount)} recorded for ${loan.id}`,
        "pay",
        loan.customerId,
      );
      toast(
        loan.status === "Completed"
          ? "Loan fully repaid. 🎉"
          : "Demo repayment recorded.",
      );
      refresh();
      showReceipt(saved);
    },
  });
}
function receiptHTML(p) {
  const l = DB.loans.find((x) => x.id === p.loanId),
    c = DB.customers.find((x) => x.id === p.customerId);
  return `<div class="receipt"><h3>${esc(CFG.bank)} · Payment Receipt</h3><p class="note">DEMO TRANSACTION: no real money was processed.</p><div class="kv">${[
    ["Payment ID", p.id],
    ["Loan", p.loanId],
    ["Customer", c ? `${c.name} (${c.id})` : p.customerId],
    ["Date", p.date],
    ["Amount", money(p.amount)],
    ["Method", p.method],
    ["Reference", p.ref],
    ["Status", p.status],
    ["Outstanding after payment", l ? money(l.outstanding) : "—"],
  ]
    .map(([k, v]) => `<div><small>${k}</small>${esc(v)}</div>`)
    .join("")}</div></div>`;
}
function showReceipt(p) {
  openModal(
    receiptHTML(p) +
      `<div class="row end"><button class="btn" data-act="printReceipt" data-id="${esc(p.id)}">Print receipt</button></div>`,
    true,
  );
}
function historyView() {
  return (
    `<div class="head"><h2>Payment History</h2><span class="badge s-Pending">DEMO transactions</span></div>` +
    tbl("hist", {
      tools:
        sel(
          "hist",
          "loan",
          "Loan ID",
          scope(DB.loans).map((l) => l.id),
        ) +
        `<div class="field"><label>From</label><input type="date" data-tf="hist:from"></div><div class="field"><label>To</label><input type="date" data-tf="hist:to"></div>`,
      icon: "🧾",
      empty: "No payments recorded yet.",
      rows: () => scope(DB.repayments),
      filter: (r, f) =>
        (!f.loan || r.loanId === f.loan) &&
        (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to),
      cols: [
        C("Payment ID", (r) => r.id),
        C("Loan", (r) => r.loanId),
        C("Customer", (r) => r.customerId),
        C("Date", (r) => r.date),
        C(
          "Amount",
          (r) => r.amount,
          (r) => money(r.amount),
        ),
        C("Method", (r) => r.method),
        C("Reference", (r) => r.ref),
        C("Status", (r) => r.status),
      ],
      act: (r) => btn("receipt", r.id, "Receipt"),
    })
  );
}

/* ----- calculator ----- */
function calculatorView() {
  CH = [];
  regChart("calcChart", () => calcRun());
  return `<div class="head"><h2>Loan Calculator</h2></div><div class="calc"><form class="card fgrid" id="calcForm" novalidate>
    <div class="field full"><label for="cType">Loan type</label><select id="cType">${LOAN_TYPES.map((t) => `<option>${t}</option>`).join("")}</select></div>
    <div class="field full"><label for="cAmt">Loan amount (LKR)</label><input id="cAmt" type="number" min="1000" value="1000000"></div>
    <div class="field"><label for="cRate">Annual interest rate (%)</label><input id="cRate" type="number" step="0.01" min="0" max="40" value="${TYPE_RATE["Personal Loan"]}"></div>
    <div class="field"><label for="cMon">Duration (months)</label><input id="cMon" type="number" min="1" max="360" value="36"></div>
    <p class="err full" id="cErr"></p><button type="button" class="btn full" data-act="applyCalc">Apply for this loan</button></form>
    <div class="card"><div class="kv" id="cOut"></div><canvas class="cv" id="calcChart" role="img" aria-label="Principal versus interest"></canvas></div></div>`;
}
function calcRun() {
  const P = +$("#cAmt").value,
    rate = +$("#cRate").value,
    n = Math.round(+$("#cMon").value),
    err = $("#cErr"),
    out = $("#cOut");
  if (!(P >= 1000) || !(rate >= 0 && rate <= 40) || !(n >= 1 && n <= 360)) {
    err.textContent = "Enter amount ≥ 1,000, rate 0–40% and 1–360 months.";
    out.innerHTML = "";
    return;
  }
  err.textContent = "";
  const e = round2(emi(P, rate, n)),
    total = round2(e * n),
    interest = round2(Math.max(0, total - P));
  out.innerHTML = [
    ["Monthly installment", money(e)],
    ["Total interest", money(interest)],
    ["Total repayment", money(total)],
    ["Principal", money(P)],
  ]
    .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`)
    .join("");
  donut($("#calcChart"), ["Principal", "Interest"], [P, interest], short);
}

/* ----- reports ----- */
const rrow = (id, customer, type, amount, date, status) => ({
  id,
  customer,
  type,
  amount,
  date,
  status,
});
const REPORTS = {
  monthly: {
    l: "Monthly Loan Report",
    rows: () =>
      scope(DB.loans).map((l) =>
        rrow(l.id, l.customerName, l.type, l.principal, l.start, l.status),
      ),
  },
  customer: {
    l: "Customer Report",
    rows: () =>
      DB.customers.map((c) =>
        rrow(c.id, c.name, c.employment, c.income, c.registered, "Registered"),
      ),
  },
  approved: {
    l: "Approved Loan Report",
    rows: () =>
      scope(DB.applications)
        .filter((a) => a.status === "Approved")
        .map((a) =>
          rrow(a.id, a.customerName, a.type, a.amount, a.date, "Approved"),
        ),
  },
  rejected: {
    l: "Rejected Loan Report",
    rows: () =>
      scope(DB.applications)
        .filter((a) => a.status === "Rejected")
        .map((a) =>
          rrow(
            a.id,
            a.customerName,
            a.type,
            a.amount,
            a.date,
            "Rejected: " + a.reason,
          ),
        ),
  },
  outstanding: {
    l: "Outstanding Loan Report",
    rows: () =>
      scope(DB.loans)
        .filter((l) => l.outstanding > 0)
        .map((l) =>
          rrow(l.id, l.customerName, l.type, l.outstanding, l.start, l.status),
        ),
  },
  repayment: {
    l: "Repayment Report",
    rows: () =>
      scope(DB.repayments).map((p) =>
        rrow(
          p.id,
          p.customerId,
          p.loanId + " · " + p.method,
          p.amount,
          p.date,
          p.status,
        ),
      ),
  },
  overdue: {
    l: "Overdue Loan Report",
    rows: () =>
      scope(DB.loans)
        .filter((l) => l.status === "Overdue")
        .map((l) =>
          rrow(
            l.id,
            l.customerName,
            l.type,
            l.outstanding,
            nextDue(l),
            "Overdue",
          ),
        ),
  },
  category: {
    l: "Loan Category Report",
    rows: () =>
      LOAN_TYPES.map((t) => {
        const ls = scope(DB.loans).filter((l) => l.type === t);
        return rrow(
          t,
          ls.length + " loans",
          "Outstanding " + money(sumBy(ls, (l) => l.outstanding)),
          sumBy(ls, (l) => l.principal),
          "",
          ls.length ? "In use" : "No loans",
        );
      }),
  },
};
const repCols = [
  C("ID / Category", (r) => r.id),
  C("Customer / Count", (r) => r.customer),
  C("Detail", (r) => r.type),
  C(
    "Amount",
    (r) => r.amount,
    (r) => money(r.amount),
  ),
  C("Date", (r) => r.date),
  C("Status / Note", (r) => r.status),
];
let REP = { name: "monthly", rows: [] };
const reportsView =
  () => `<div class="head"><h2>Reports &amp; Analytics</h2></div><div class="card tbar">
  <div class="field"><label for="rName">Report</label><select id="rName">${Object.entries(
    REPORTS,
  )
    .map(([k, v]) => `<option value="${k}">${v.l}</option>`)
    .join("")}</select></div>
  <div class="field"><label for="rFrom">From</label><input id="rFrom" type="date"></div><div class="field"><label for="rTo">To</label><input id="rTo" type="date"></div>
  <button class="btn" data-act="runReport">Run report</button><button class="btn ghost" data-act="exportReport">Export CSV</button><button class="btn ghost" data-act="printReport">Print</button></div>
  <div id="repOut"></div>`;
async function runReport() {
  const name = $("#rName").value,
    from = $("#rFrom").value,
    to = $("#rTo").value;
  if (from && to && from > to)
    return toast("The 'From' date must be before the 'To' date.", "error");
  REP = { name, rows: await getReports(name, from, to) };
  T = {};
  CH = [];
  const groups = {};
  REP.rows.forEach((r) => {
    const k = r.date ? r.date.slice(0, 7) : r.id.slice(0, 8);
    groups[k] = (groups[k] || 0) + (+r.amount || 0);
  });
  const keys = Object.keys(groups).sort();
  regChart("repChart", (c) =>
    barChart(
      c,
      keys,
      keys.map((k) => groups[k]),
      PAL[1],
    ),
  );
  $("#repOut").innerHTML =
    `<div class="stats"><article class="stat g1"><span class="ico">📄</span><div><small>Records</small><b>${REP.rows.length}</b></div></article><article class="stat g2"><span class="ico">💰</span><div><small>Total amount</small><b>${money(sumBy(REP.rows, (r) => +r.amount || 0))}</b></div></article></div>
  <div class="card"><h3>Amount by ${REP.rows.some((r) => r.date) ? "month" : "category"}</h3><canvas class="cv" id="repChart"></canvas></div><br>` +
    tbl("rep", {
      rows: () => REP.rows,
      cols: repCols,
      icon: "📊",
      empty: "No records for this report and date range.",
    });
  drawCharts();
}

/* ----- notifications + settings ----- */
function notificationsView() {
  const l = myNotifs();
  return (
    `<div class="head"><h2>Notifications</h2><div class="row"><button class="btn ghost" data-act="readAll">Mark all as read</button><button class="btn danger" data-act="clearNotif">Clear all</button></div></div>` +
    (l.length
      ? l
          .map(
            (n) =>
              `<article class="card notif ${n.read ? "" : "unread"}"><div>${n.read ? "" : "🔵 "}${esc(n.text)}<br><small>${new Date(n.time).toLocaleString("en-LK")}</small></div>${n.read ? "" : btn("readNotif", n.id, "Mark as read")}</article>`,
          )
          .join("")
      : `<div class="card empty"><b>🔔</b>You are all caught up.<small>New activity will appear here.</small></div>`)
  );
}
const settingsView =
  () => `<div class="head"><h2>Settings</h2></div><form class="card fgrid" id="setForm" novalidate>
  <div class="field"><label for="sBank">Bank name</label><input id="sBank" value="${esc(CFG.bank)}"><span class="err" data-err="sBank"></span></div>
  <div class="field"><label for="sLogo">Logo (emoji or https image URL)</label><input id="sLogo" value="${esc(CFG.logo)}"></div>
  <div class="field"><label for="sCur">Currency</label><input id="sCur" value="LKR" readonly></div>
  <div class="field"><label for="sRate">Default interest rate (%)</label><input id="sRate" type="number" step="0.01" min="0" max="40" value="${CFG.rate}"><span class="err" data-err="sRate"></span></div>
  <div class="field"><label for="sTheme">Theme</label><select id="sTheme"><option value="light" ${CFG.theme === "light" ? "selected" : ""}>Light</option><option value="dark" ${CFG.theme === "dark" ? "selected" : ""}>Dark</option></select></div>
  <div class="field"><label>Notifications</label><label class="sw"><input type="checkbox" id="sNApp" ${CFG.nApp ? "checked" : ""}> Application alerts</label><label class="sw"><input type="checkbox" id="sNPay" ${CFG.nPay ? "checked" : ""}> Repayment alerts</label></div>
  <div class="full row end"><button class="btn">Save settings</button></div></form>
  <div class="card"><h3>Demo data</h3><p>Reset customers, applications, loans, repayments and notifications to the original sample data.</p><button class="btn danger" data-act="resetDemo">Reset demo data</button></div>`;

/* ----- registry + navigation ----- */
const ALL = ["admin", "officer", "customer"],
  STAFF = ["admin", "officer"];
const VIEWS = {
  dashboard: { t: "Dashboard", i: "📊", roles: ALL, r: dashboard },
  customers: { t: "Customers", i: "👥", roles: STAFF, r: customersView },
  applications: {
    t: "Loan Applications",
    i: "📝",
    roles: ALL,
    r: applicationsView,
  },
  approved: {
    t: "Approved Loans",
    i: "✅",
    roles: ALL,
    r: () => loansView("Approved Loans", "appr", () => true, false),
  },
  active: {
    t: "Active Loans",
    i: "💼",
    roles: ALL,
    r: () =>
      loansView(
        "Active Loans",
        "act",
        (l) => ["Active", "Overdue"].includes(l.status),
        false,
      ),
  },
  repayments: {
    t: "Loan Repayments",
    i: "💳",
    roles: ALL,
    r: () =>
      loansView(
        "Loan Repayments (DEMO)",
        "rep2",
        (l) => ["Active", "Overdue"].includes(l.status),
        true,
      ),
  },
  history: { t: "Payment History", i: "🧾", roles: ALL, r: historyView },
  calculator: { t: "Loan Calculator", i: "🧮", roles: ALL, r: calculatorView },
  reports: { t: "Reports & Analytics", i: "📈", roles: STAFF, r: reportsView },
  notifications: {
    t: "Notifications",
    i: "🔔",
    roles: ALL,
    r: notificationsView,
  },
  settings: { t: "Settings", i: "⚙️", roles: ["admin"], r: settingsView },
};
function renderNav() {
  $("#nav").innerHTML =
    Object.entries(VIEWS)
      .filter(([, v]) => v.roles.includes(USER.role))
      .map(
        ([k, v]) =>
          `<a href="#${k}" class="${k === CUR ? "on" : ""}"><b>${v.i}</b><span>${v.t}</span></a>`,
      )
      .join("") +
    `<a href="#" data-act="logout"><b>🚪</b><span>Logout</span></a>`;
}
function go(v) {
  if (!VIEWS[v] || !VIEWS[v].roles.includes(USER.role)) v = "dashboard";
  CUR = v;
  T = {};
  CH = [];
  $("#content").innerHTML = VIEWS[v].r();
  renderNav();
  document.title = VIEWS[v].t + " · " + CFG.bank;
  $("#app").classList.remove("open");
  if (v === "reports") runReport();
  if (v === "calculator") calcRun();
  drawCharts();
  animateCounters();
  scrollTo(0, 0);
  updateBell();
}
const refresh = () => go(CUR);
function applyBrand() {
  const logo = CFG.logo.startsWith("https://")
    ? `<img src="${esc(CFG.logo)}" alt="">`
    : esc(CFG.logo);
  $("#brandLogo").innerHTML = logo;
  $("#brandName").textContent = CFG.bank;
  $("#topLogo").innerHTML = logo + " " + esc(CFG.bank);
  document.documentElement.dataset.theme = CFG.theme;
  $("#themeBtn").textContent = CFG.theme === "dark" ? "☀️" : "🌙";
}
function globalSearch(q) {
  q = q.trim().toLowerCase();
  if (!q) return;
  const hit = (t, items, view) =>
    items
      .filter((x) => JSON.stringify(x).toLowerCase().includes(q))
      .slice(0, 5)
      .map(
        (x) =>
          `<p><a href="#${view}" data-act="closeModal"><b>${t}</b> ${esc(x.id)} · ${esc(x.name || x.customerName || x.type)}</a></p>`,
      );
  const r = [
    ...(isStaff() ? hit("Customer", DB.customers, "customers") : []),
    ...hit("Application", scope(DB.applications), "applications"),
    ...hit("Loan", scope(DB.loans), "approved"),
  ];
  openModal(
    `<h3>Search results for “${esc(q)}”</h3>${r.join("") || '<div class="empty"><b>🔍</b>No matches found.</div>'}`,
    true,
  );
}

function startSession(u) {
  USER = u;
  sessionStorage.setItem("sb_user", u.user);
  $("#login").hidden = true;
  $("#app").hidden = false;
  $("#profBtn").textContent = "👤 " + u.name.split(" ")[0];
  $("#profInfo").innerHTML =
    `<b>${esc(u.name)}</b><br><small>${esc(u.role)}</small>`;
  $("#today").textContent = new Date().toLocaleDateString("en-LK", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  scope(DB.loans)
    .filter((l) => ["Active", "Overdue"].includes(l.status))
    .forEach((l) => {
      // one-off reminders
      const s = l.schedule.find((x) => x.paid < x.total - 0.005);
      if (!s) return;
      if (l.status === "Overdue")
        notify(
          `Loan ${l.id} has overdue installments`,
          "pay",
          l.customerId,
          "od-" + l.id,
        );
      else if ((new Date(s.due) - new Date()) / 864e5 <= 7)
        notify(
          `Upcoming repayment for ${l.id} due ${s.due}`,
          "pay",
          l.customerId,
          `up-${l.id}-${s.no}`,
        );
    });
  applyBrand();
  go(location.hash.slice(1) || "dashboard");
}
function logout() {
  sessionStorage.removeItem("sb_user");
  USER = null;
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#lPass").value = "";
  location.hash = "";
  closeModal();
}
const ACTS = {
  togglePw: () => {
    const p = $("#lPass");
    p.type = p.type === "password" ? "text" : "password";
  },
  fillDemo: (el) => {
    $("#lUser").value = el.dataset.u;
    $("#lPass").value = el.dataset.p;
  },
  forgot: () =>
    openForm({
      title: "Forgot password",
      narrow: true,
      submit: "Send reset link",
      fields: [
        {
          k: "email",
          l: "Your email",
          t: "email",
          r: 1,
          v: (v) =>
            /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || "Enter a valid email.",
        },
      ],
      onSubmit: () =>
        toast(
          "Demo only: no email is sent. Real password resets need a backend.",
          "warn",
        ),
    }),
  toggleSidebar: () => {
    if (innerWidth <= 900) $("#app").classList.toggle("open");
    else {
      $("#app").classList.toggle("collapsed");
      setTimeout(drawCharts, 300);
    }
  },
  theme: () => {
    CFG.theme = CFG.theme === "dark" ? "light" : "dark";
    saveSettings();
    applyBrand();
    drawCharts();
  },
  bell: () => {
    location.hash = "notifications";
  },
  profile: () => {
    $("#profMenu").hidden = !$("#profMenu").hidden;
  },
  logout,
  closeModal,
  addCustomer: () => customerForm(),
  editCustomer: (el) =>
    customerForm(DB.customers.find((c) => c.id === el.dataset.id)),
  viewCustomer: (el) =>
    customerProfile(DB.customers.find((c) => c.id === el.dataset.id)),
  delCustomer: async (el) => {
    const c = DB.customers.find((x) => x.id === el.dataset.id);
    if (DB.loans.some((l) => l.customerId === c.id))
      return toast("This customer has loans and cannot be deleted.", "error");
    if (
      !(await confirmBox(
        "Delete customer?",
        `Delete <b>${esc(c.name)}</b>? This cannot be undone.`,
        "Delete",
      ))
    )
      return;
    await deleteCustomer(c.id);
    DB.customers = DB.customers.filter((x) => x !== c);
    NICS.delete(c.id);
    saveCustomers();
    toast("Customer deleted.");
    refresh();
  },
  newApp: () => appForm(),
  editApp: (el) => appForm(DB.applications.find((a) => a.id === el.dataset.id)),
  viewApp: (el) =>
    appDetails(DB.applications.find((a) => a.id === el.dataset.id)),
  reviewApp: async (el) => {
    const a = DB.applications.find((x) => x.id === el.dataset.id);
    await updateApplication(a.id, { status: "Under Review" });
    a.status = "Under Review";
    saveApplications();
    toast("Marked as Under Review.");
    refresh();
  },
  approveApp: (el) =>
    approveApp(DB.applications.find((a) => a.id === el.dataset.id)),
  rejectApp: (el) =>
    rejectApp(DB.applications.find((a) => a.id === el.dataset.id)),
  viewLoan: (el) => loanDetails(el.dataset.id),
  payLoan: (el) => payForm(el.dataset.id),
  receipt: (el) =>
    showReceipt(DB.repayments.find((p) => p.id === el.dataset.id)),
  printReceipt: (el) =>
    printHTML(receiptHTML(DB.repayments.find((p) => p.id === el.dataset.id))),
  applyCalc: () => {
    if (!$("#cAmt").value || $("#cErr").textContent)
      return toast("Fix the calculator inputs first.", "error");
    appForm(null, {
      type: $("#cType").value,
      amount: +$("#cAmt").value,
      rate: +$("#cRate").value,
      months: Math.round(+$("#cMon").value),
    });
  },
  runReport,
  exportReport: () =>
    REP.rows.length
      ? exportCSV(repCols, REP.rows, "smartbank-" + $("#rName").value)
      : toast("Run a report with results first.", "warn"),
  printReport: () =>
    REP.rows.length
      ? printHTML(
          `<h2>${esc(REPORTS[REP.name].l)}</h2><p>${esc(CFG.bank)} · ${new Date().toLocaleString("en-LK")} · DEMO data</p><table><thead><tr>${repCols.map((c) => `<th>${c.l}</th>`).join("")}</tr></thead><tbody>${REP.rows.map((r) => `<tr>${repCols.map((c) => `<td>${esc(c.f ? String(c.t(r)) : c.t(r))}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
        )
      : toast("Run a report with results first.", "warn"),
  readNotif: (el) => {
    const n = DB.notifications.find((x) => x.id === el.dataset.id);
    if (n) n.read = true;
    saveNotifications();
    refresh();
  },
  readAll: () => {
    myNotifs().forEach((n) => (n.read = true));
    saveNotifications();
    refresh();
    toast("All notifications marked as read.");
  },
  clearNotif: async () => {
    if (
      !(await confirmBox(
        "Clear notifications?",
        "Remove all notifications?",
        "Clear",
      ))
    )
      return;
    DB.notifications = mine()
      ? DB.notifications.filter((n) => n.customerId !== mine())
      : [];
    saveNotifications();
    refresh();
  },
  resetDemo: async () => {
    if (
      !(await confirmBox(
        "Reset demo data?",
        "All demo records will be replaced with the original sample data.",
        "Reset",
      ))
    )
      return;
    for (const k in KEYS) localStorage.removeItem(KEYS[k]);
    NICS.clear();
    await loadAll();
    toast("Demo data reset.");
    refresh();
  },
};
document.addEventListener("click", (e) => {
  if (!e.target.closest(".profile")) $("#profMenu").hidden = true;
  const a = e.target.closest("[data-act]");
  if (a) {
    if (a.tagName === "A" && a.dataset.act === "logout") e.preventDefault();
    ACTS[a.dataset.act]?.(a);
    return;
  }
  const pg = e.target.closest("[data-pg]");
  if (pg) {
    const [id, p] = pg.dataset.pg.split(":");
    T[id].page = +p;
    refreshT(id);
    return;
  }
  const th = e.target.closest("[data-sort]");
  if (th) sortBy(th.dataset.sort);
});
function sortBy(s) {
  const [id, i] = s.split(":"),
    t = T[id];
  t.dir = t.sort === +i ? -t.dir : 1;
  t.sort = +i;
  refreshT(id);
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset?.sort)
    sortBy(e.target.dataset.sort);
});
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.tq) {
    T[el.dataset.tq].q = el.value;
    T[el.dataset.tq].page = 1;
    refreshT(el.dataset.tq);
  }
  if (el.dataset.tf) {
    const [id, k] = el.dataset.tf.split(":");
    T[id].f[k] = el.value;
    T[id].page = 1;
    refreshT(id);
  }
  if (el.id === "cType") $("#cRate").value = TYPE_RATE[el.value];
  if (el.closest("#calcForm")) calcRun();
});
document.addEventListener("change", (e) => {
  if (e.target.id === "f_loanId" && $("#f_amount")) {
    const l = DB.loans.find((x) => x.id === e.target.value),
      s = l?.schedule.find((x) => x.paid < x.total - 0.005);
    if (s) $("#f_amount").value = round2(s.total - s.paid);
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "setForm") {
    e.preventDefault();
    const bank = $("#sBank").value.trim(),
      rate = +$("#sRate").value;
    let ok = true;
    $('[data-err="sBank"]').textContent =
      bank.length >= 2 ? "" : ((ok = false), "Enter a bank name.");
    $('[data-err="sRate"]').textContent =
      rate >= 0 && rate <= 40 ? "" : ((ok = false), "Enter 0–40%.");
    if (!ok) return;
    CFG = {
      ...CFG,
      bank,
      logo: $("#sLogo").value.trim() || "🏦",
      rate,
      theme: $("#sTheme").value,
      nApp: $("#sNApp").checked,
      nPay: $("#sNPay").checked,
    };
    saveSettings();
    applyBrand();
    toast("Settings saved.");
    drawCharts();
  }
});
$("#loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const u = $("#lUser").value.trim().toLowerCase(),
    p = $("#lPass").value,
    acct = DEMO_USERS.find(
      (x) => (x.user === u || x.email === u) && x.pass === p,
    );
  if (!acct)
    return ($("#lErr").textContent =
      "Invalid username or password. Use one of the demo accounts.");
  $("#lErr").textContent = "";
  try {
    $("#lRemember").checked
      ? localStorage.setItem("sb_remember", acct.user)
      : localStorage.removeItem("sb_remember");
  } catch {}
  startSession(acct);
});
$("#searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  globalSearch($("#gq").value);
});
addEventListener("hashchange", () => {
  if (USER) go(location.hash.slice(1));
});

/* ---------- init ---------- */
(async function init() {
  loadSettings();
  document.documentElement.dataset.theme = CFG.theme;
  await loadAll();
  try {
    const r = localStorage.getItem("sb_remember");
    if (r) {
      $("#lUser").value = r;
      $("#lRemember").checked = true;
    }
  } catch {}
  const s = sessionStorage.getItem("sb_user"),
    acct = DEMO_USERS.find((x) => x.user === s);
  if (acct) startSession(acct);
  if (!isLive())
    console.info("SmartBank: API not configured, running in DEMO MODE.");
})();
