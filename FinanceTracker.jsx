import { useState, useEffect, useMemo } from "react";
import { Plus, Pencil, Trash2, ChevronLeft, ChevronRight, X, Check, Wallet } from "lucide-react";

const EXPENSE_CATEGORIES = ["Food", "Rent", "Transport", "Utilities", "Shopping", "Entertainment", "Health", "Education", "Other"];
const INCOME_CATEGORIES = ["Salary", "Freelance", "Gift", "Investment", "Other"];

const pad = (n) => n.toString().padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const todayISO = () => toISO(new Date());

const fmtINR = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n || 0);

const fmtDateLong = (d) => d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtDateShort = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fmtMonthYear = (d) => d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

function getWeekStart(d) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
}

function getPeriodRange(view, anchor) {
  if (view === "daily") return { start: anchor, end: anchor };
  if (view === "weekly") {
    const start = getWeekStart(anchor);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { start, end };
  }
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return { start, end };
}

function shiftAnchor(view, anchor, dir) {
  const d = new Date(anchor);
  if (view === "daily") d.setDate(d.getDate() + dir);
  else if (view === "weekly") d.setDate(d.getDate() + dir * 7);
  else d.setMonth(d.getMonth() + dir);
  return d;
}

function periodLabel(view, anchor) {
  if (view === "daily") return fmtDateLong(anchor);
  if (view === "weekly") {
    const { start, end } = getPeriodRange(view, anchor);
    return `${fmtDateShort(start)} \u2013 ${fmtDateShort(end)}, ${end.getFullYear()}`;
  }
  return fmtMonthYear(anchor);
}

const emptyForm = { type: "expense", date: todayISO(), amount: "", category: EXPENSE_CATEGORIES[0], customCategory: "", note: "" };

export default function FinanceTracker() {
  const [entries, setEntries] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState("daily");
  const [anchor, setAnchor] = useState(new Date());
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const res = await window.storage.get("entries", false);
        if (res && res.value) setEntries(JSON.parse(res.value));
      } catch (e) {
        setEntries([]);
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const persist = async (next) => {
    setEntries(next);
    try {
      const res = await window.storage.set("entries", JSON.stringify(next), false);
      setSaveError(!res);
    } catch (e) {
      setSaveError(true);
    }
  };

  const { start, end } = useMemo(() => getPeriodRange(view, anchor), [view, anchor]);
  const startISO = toISO(start);
  const endISO = toISO(end);

  const periodEntries = useMemo(
    () => entries.filter((e) => e.date >= startISO && e.date <= endISO).sort((a, b) => (a.date < b.date ? 1 : -1)),
    [entries, startISO, endISO]
  );

  const totalIn = periodEntries.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const totalOut = periodEntries.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);
  const net = totalIn - totalOut;

  const runningBalance = useMemo(
    () => entries.reduce((s, e) => s + (e.type === "income" ? e.amount : -e.amount), 0),
    [entries]
  );

  const categoryTotals = useMemo(() => {
    const map = {};
    periodEntries.filter((e) => e.type === "expense").forEach((e) => {
      map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [periodEntries]);
  const maxCategory = categoryTotals.length ? categoryTotals[0][1] : 0;

  const openAdd = () => {
    // Guard: if the form is already open for a new entry, don't wipe what's typed.
    if (showForm && !editingId) return;
    setForm({ ...emptyForm, date: todayISO() });
    setEditingId(null);
    setFormError("");
    setShowForm(true);
  };

  const openEdit = (entry) => {
    const list = entry.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const isCustom = !list.includes(entry.category);
    setForm({
      type: entry.type,
      date: entry.date,
      amount: String(entry.amount),
      category: isCustom ? "Other" : entry.category,
      customCategory: isCustom ? entry.category : "",
      note: entry.note || "",
    });
    setEditingId(entry.id);
    setFormError("");
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    setFormError("");
  };

  const submitForm = () => {
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) {
      setFormError("Enter an amount greater than 0.");
      return;
    }
    if (!form.date) {
      setFormError("Pick a date.");
      return;
    }
    if (form.category === "Other" && !form.customCategory.trim()) {
      setFormError("Specify what \"Other\" means, or pick a listed category.");
      return;
    }
    const finalCategory = form.category === "Other" ? form.customCategory.trim() : form.category;
    const { customCategory, ...rest } = form;
    if (editingId) {
      persist(entries.map((en) => (en.id === editingId ? { ...en, ...rest, category: finalCategory, amount } : en)));
    } else {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      persist([...entries, { id, ...rest, category: finalCategory, amount }]);
    }
    setAnchor(parseISO(form.date));
    closeForm();
  };

  const deleteEntry = (id) => {
    persist(entries.filter((e) => e.id !== id));
    setConfirmDeleteId(null);
  };

  const categories = form.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div style={{ "--paper": "#F6F4EE", "--surface": "#FFFFFF", "--ink": "#26251F", "--muted": "#8B8779", "--line": "#E3DFD3", "--sage": "#4F7358", "--sage-bg": "#EAF1EA", "--clay": "#8B5A3C", "--clay-bg": "#F3E9E1", "--navy": "#33415C", "--navy-bg": "#E7EAF0", "--rust": "#A63D2F", background: "var(--paper)", color: "var(--ink)", fontFamily: "'Inter', sans-serif", padding: "24px 16px", borderRadius: 16, maxWidth: 720, width: "100%", boxSizing: "border-box", margin: "0 auto" }}>
      <style>{`
        * { box-sizing: border-box; }
        @import url('https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
        .ft-num { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
        .ft-serif { font-family: 'Source Serif 4', serif; }
        .ft-btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 8px; padding: 8px 14px; font-size: 13px; font-family: 'Inter', sans-serif; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background 0.15s, border-color 0.15s; white-space: nowrap; }
        .ft-btn:hover { background: var(--paper); border-color: var(--muted); }
        .ft-tab { border: none; background: transparent; color: var(--muted); font-size: 14px; font-family: 'Inter', sans-serif; padding: 8px 4px; cursor: pointer; border-bottom: 2px solid transparent; }
        .ft-tab.active { color: var(--ink); border-bottom-color: var(--navy); font-weight: 500; }
        .ft-input { width: 100%; border: 1px solid var(--line); border-radius: 8px; padding: 9px 10px; font-size: 16px; font-family: 'Inter', sans-serif; background: var(--surface); color: var(--ink); box-sizing: border-box; }
        .ft-input:focus { outline: none; border-color: var(--navy); }
        .ft-label { font-size: 12px; color: var(--muted); margin-bottom: 4px; display: block; }
        .ft-row:hover .ft-actions, .ft-row:active .ft-actions, .ft-row:focus-within .ft-actions { opacity: 1; }
        .ft-actions { opacity: 0; transition: opacity 0.15s; }
        .ft-icon-btn { border: none; background: transparent; color: var(--muted); cursor: pointer; padding: 8px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; min-width: 36px; min-height: 36px; }
        .ft-icon-btn:hover { background: var(--paper); color: var(--ink); }
        .ft-period-nav { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; }
        .ft-stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 10px; margin-bottom: 20px; }
        @media (max-width: 420px) {
          .ft-icon-btn { min-width: 40px; min-height: 40px; }
          .ft-actions { opacity: 1; }
        }
      `}</style>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 22 }}>
        <Wallet size={18} color="var(--navy)" />
        <span className="ft-serif" style={{ fontSize: 15, fontWeight: 600, letterSpacing: 0.2 }}>Ledger</span>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>personal finance</span>
      </div>

      <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: "20px 22px", marginBottom: 20 }}>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Current balance</div>
        <div className="ft-serif ft-num" style={{ fontSize: 34, fontWeight: 600, color: runningBalance < 0 ? "var(--rust)" : "var(--ink)" }}>
          {fmtINR(runningBalance)}
        </div>
        <div style={{ height: 2, marginTop: 12, borderRadius: 2, background: `linear-gradient(90deg, var(--sage) 0%, var(--sage) ${entries.length ? Math.min(100, (totalIn ? 50 : 0) + 50) : 0}%, var(--line) 0%)`, backgroundColor: "var(--line)" }} />
      </div>

      <div style={{ display: "flex", gap: 18, borderBottom: "1px solid var(--line)", marginBottom: 16 }}>
        {["daily", "weekly", "monthly"].map((v) => (
          <button key={v} className={`ft-tab ${view === v ? "active" : ""}`} onClick={() => setView(v)}>
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>

      <div className="ft-period-nav">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button className="ft-icon-btn" onClick={() => setAnchor(shiftAnchor(view, anchor, -1))} aria-label="Previous period">
            <ChevronLeft size={18} />
          </button>
          <span style={{ fontSize: 14, fontWeight: 500, textAlign: "center", padding: "0 2px" }}>{periodLabel(view, anchor)}</span>
          <button className="ft-icon-btn" onClick={() => setAnchor(shiftAnchor(view, anchor, 1))} aria-label="Next period">
            <ChevronRight size={18} />
          </button>
        </div>
        <button className="ft-btn" onClick={openAdd}>
          <Plus size={14} /> New entry
        </button>
      </div>

      <div className="ft-stats-grid">
        <div style={{ background: "var(--sage-bg)", borderRadius: 10, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: "var(--sage)", marginBottom: 4 }}>Money in</div>
          <div className="ft-num" style={{ fontSize: 17, fontWeight: 500, color: "var(--sage)" }}>{fmtINR(totalIn)}</div>
        </div>
        <div style={{ background: "var(--clay-bg)", borderRadius: 10, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: "var(--clay)", marginBottom: 4 }}>Money out</div>
          <div className="ft-num" style={{ fontSize: 17, fontWeight: 500, color: "var(--clay)" }}>{fmtINR(totalOut)}</div>
        </div>
        <div style={{ background: "var(--navy-bg)", borderRadius: 10, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, color: "var(--navy)", marginBottom: 4 }}>Net</div>
          <div className="ft-num" style={{ fontSize: 17, fontWeight: 500, color: net < 0 ? "var(--rust)" : "var(--navy)" }}>{fmtINR(net)}</div>
        </div>
      </div>

      {categoryTotals.length > 0 && (
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>Spending by category</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {categoryTotals.map(([cat, amt]) => (
              <div key={cat} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 12, width: 90, flexShrink: 0, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cat}</span>
                <div style={{ flex: 1, background: "var(--line)", borderRadius: 4, height: 8, overflow: "hidden" }}>
                  <div style={{ width: `${(amt / maxCategory) * 100}%`, background: "var(--clay)", height: "100%", borderRadius: 4 }} />
                </div>
                <span className="ft-num" style={{ fontSize: 12, width: 74, textAlign: "right", color: "var(--muted)" }}>{fmtINR(amt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showForm && (
        <div style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, padding: 16, marginBottom: 18 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {["expense", "income"].map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setForm((f) => ({ ...f, type: t, category: (t === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)[0] }))}
                className="ft-btn"
                style={{ background: form.type === t ? (t === "income" ? "var(--sage-bg)" : "var(--clay-bg)") : "var(--surface)", borderColor: form.type === t ? (t === "income" ? "var(--sage)" : "var(--clay)") : "var(--line)", color: form.type === t ? (t === "income" ? "var(--sage)" : "var(--clay)") : "var(--ink)" }}
              >
                {t === "income" ? "Income" : "Expense"}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <label className="ft-label">Date</label>
              <input className="ft-input" type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
            </div>
            <div>
              <label className="ft-label">Amount (\u20b9)</label>
              <input className="ft-input" type="number" min="0.01" step="0.01" placeholder="0.00" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && submitForm()} />
            </div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <label className="ft-label">Category</label>
            <select className="ft-input" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {form.category === "Other" && (
            <div style={{ marginBottom: 10 }}>
              <label className="ft-label">Specify category</label>
              <input
                className="ft-input"
                type="text"
                placeholder="e.g. Pet care"
                value={form.customCategory}
                onChange={(e) => setForm((f) => ({ ...f, customCategory: e.target.value }))}
                autoFocus
              />
            </div>
          )}
          <div style={{ marginBottom: 14 }}>
            <label className="ft-label">Note</label>
            <input className="ft-input" type="text" placeholder="Optional detail" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && submitForm()} />
          </div>
          {formError && (
            <div style={{ fontSize: 12, color: "var(--rust)", marginBottom: 10 }}>{formError}</div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="ft-btn" onClick={submitForm} style={{ background: "var(--navy)", color: "#fff", borderColor: "var(--navy)" }}>
              <Check size={14} /> {editingId ? "Save changes" : "Add entry"}
            </button>
            <button type="button" className="ft-btn" onClick={closeForm}>
              <X size={14} /> Cancel
            </button>
          </div>
        </div>
      )}

      <div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
          Entries {periodEntries.length ? `(${periodEntries.length})` : ""}
        </div>
        {!loaded ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "20px 0" }}>Loading\u2026</div>
        ) : periodEntries.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--muted)", padding: "20px 0", textAlign: "center", border: "1px dashed var(--line)", borderRadius: 10 }}>
            No entries for this period yet.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {periodEntries.map((entry) => (
              <div
                key={entry.id}
                className="ft-row"
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 4px", borderBottom: "1px solid var(--line)" }}
              >
                <div style={{ width: 62, flexShrink: 0, fontSize: 12, color: "var(--muted)" }}>{fmtDateShort(parseISO(entry.date))}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 20,
                        background: entry.type === "income" ? "var(--sage-bg)" : "var(--clay-bg)",
                        color: entry.type === "income" ? "var(--sage)" : "var(--clay)",
                        maxWidth: 120,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}
                    >
                      {entry.category}
                    </span>
                    {entry.note && <span style={{ color: "var(--muted)", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.note}</span>}
                  </div>
                </div>
                <div className="ft-num" style={{ fontSize: 13, fontWeight: 500, color: entry.type === "income" ? "var(--sage)" : "var(--clay)", flexShrink: 0 }}>
                  {entry.type === "income" ? "+" : "\u2212"} {fmtINR(entry.amount)}
                </div>
                {confirmDeleteId === entry.id ? (
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button className="ft-icon-btn" onClick={() => deleteEntry(entry.id)} style={{ color: "var(--rust)" }} aria-label="Confirm delete">
                      <Check size={15} />
                    </button>
                    <button className="ft-icon-btn" onClick={() => setConfirmDeleteId(null)} aria-label="Cancel delete">
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <div className="ft-actions" style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                    <button className="ft-icon-btn" onClick={() => openEdit(entry)} aria-label="Edit entry">
                      <Pencil size={14} />
                    </button>
                    <button className="ft-icon-btn" onClick={() => setConfirmDeleteId(entry.id)} aria-label="Delete entry">
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {saveError && (
        <div style={{ marginTop: 14, fontSize: 12, color: "var(--rust)" }}>
          Couldn't save changes. Your last edit may not persist \u2014 try again.
        </div>
      )}
    </div>
  );
}
