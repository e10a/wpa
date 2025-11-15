/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";

const LS_KEY = "wpa-tenant-hub-store";
// ---------- Constants ----------
const UNITS = ["100A", "100B", "100C", "100D", "100E"];
const STATUSES = ["Open", "In Progress", "Waiting on Parts", "Completed", "Canceled"];
const PRIORITIES = ["Low", "Normal", "High", "Urgent"];
const CATEGORIES = [
  "Water Leak",
  "Plumbing",
  "Electrical",
  "HVAC",
  "Janitorial / Supplies",
  "Security / Access",
  "General Maintenance",
];

// ---------- Helpers ----------
function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

function digitsOnly(s = "") {
  return (s.match(/\d+/g) || []).join("");
}

function isValidUSPhone(s = "") {
  return digitsOnly(s).length === 10;
}

function formatUSPhone(s = "") {
  const d = digitsOnly(s).slice(0, 10);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`;
}

function telHref(s = "") {
  const d = digitsOnly(s);
  return d ? `tel:+1${d}` : "#";
}

// ---------- Local storage ----------

function loadStore() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : { tickets: [] };
  } catch {
    return { tickets: [] };
  }
}

function saveStore(store: any) {
  localStorage.setItem(LS_KEY, JSON.stringify(store));
}

export default function App() {
  const [store, setStore] = useState(loadStore());
  const [role, setRole] = useState<"Tenant" | "Admin">("Admin");
  const [tenantUnit, setTenantUnit] = useState<string>(UNITS[0]);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    unit: "All",
    status: "All",
    category: "All",
    priority: "All",
    q: "",
  });
  const [sortBy, setSortBy] = useState("createdAt_desc");

  useEffect(() => {
    saveStore(store);
  }, [store]);

  const tickets = useMemo(() => store.tickets || [], [store.tickets]);

  // ---------- Filtering & sorting ----------
  const visibleTickets = useMemo(() => {
    let t = [...tickets];

    if (role === "Tenant") {
      t = t.filter((x) => x.unit === tenantUnit);
    }

    if (filters.unit !== "All") t = t.filter((x) => x.unit === filters.unit);
    if (filters.status !== "All") t = t.filter((x) => x.status === filters.status);
    if (filters.category !== "All") t = t.filter((x) => x.category === filters.category);
    if (filters.priority !== "All") t = t.filter((x) => x.priority === filters.priority);

    const q = filters.q.trim().toLowerCase();
    if (q) {
      t = t.filter((x) =>
        [
          x.title,
          x.description,
          x.locationDetail,
          x.submitterName,
          x.submitterPhone,
          x.contractor?.name,
          x.contractor?.phone,
          x.contractor?.email,
        ]
          .filter(Boolean)
          .some((v: any) => String(v).toLowerCase().includes(q))
      );
    }

    const [field, dir] = sortBy.split("_");
    t.sort((a: any, b: any) => {
      let va: any = a[field];
      let vb: any = b[field];
      if (["createdAt", "updatedAt", "completedAt"].includes(field)) {
        va = va ? +new Date(va) : 0;
        vb = vb ? +new Date(vb) : 0;
      }
      if (va < vb) return dir === "asc" ? -1 : 1;
      if (va > vb) return dir === "asc" ? 1 : -1;
      return 0;
    });

    return t;
  }, [tickets, role, tenantUnit, filters, sortBy]);

  // ---------- CRUD helpers ----------
  function addTicket(partial: any) {
    const now = new Date().toISOString();
    const t = {
      id: uid("t"),
      title: partial.title,
      description: partial.description,
      unit: partial.unit,
      category: partial.category,
      priority: partial.priority,
      status: "Open",
      createdAt: now,
      updatedAt: now,
      completedAt: null as string | null,
      contractor: { name: "", phone: "", email: "" },
      costs: [] as any[],
      photos: partial.photos || [],
      submitterName: partial.submitterName,
      submitterPhone: formatUSPhone(partial.submitterPhone),
      locationDetail: partial.locationDetail,
      messages: [
        {
          id: uid("m"),
          author: role === "Admin" ? "Admin" : tenantUnit,
          authorRole: role,
          text: "Ticket created",
          at: now,
        },
      ],
    };
    setStore((s: any) => ({ ...s, tickets: [t, ...s.tickets] }));
    setActiveTicketId(t.id);
  }

  function updateTicket(id: string, patch: any) {
    setStore((s: any) => ({
      ...s,
      tickets: s.tickets.map((x: any) =>
        x.id === id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x
      ),
    }));
  }

  function addMessage(ticketId: string, text: string) {
    if (!text.trim()) return;
    const msg = {
      id: uid("m"),
      author: role === "Admin" ? "Admin" : tenantUnit,
      authorRole: role,
      text,
      at: new Date().toISOString(),
    };
    setStore((s: any) => ({
      ...s,
      tickets: s.tickets.map((x: any) =>
        x.id === ticketId
          ? { ...x, messages: [...x.messages, msg], updatedAt: msg.at }
          : x
      ),
    }));
  }

  function addCost(ticketId: string, cost: any) {
    setStore((s: any) => ({
      ...s,
      tickets: s.tickets.map((x: any) =>
        x.id === ticketId
          ? { ...x, costs: [...x.costs, { ...cost, id: uid("c") }] }
          : x
      ),
    }));
  }

  function removeCost(ticketId: string, costId: string) {
    setStore((s: any) => ({
      ...s,
      tickets: s.tickets.map((x: any) =>
        x.id === ticketId
          ? { ...x, costs: x.costs.filter((c: any) => c.id !== costId) }
          : x
      ),
    }));
  }

  function attachPhotos(ticketId: string, newPhotos: string[]) {
    setStore((s: any) => ({
      ...s,
      tickets: s.tickets.map((x: any) =>
        x.id === ticketId ? { ...x, photos: [...x.photos, ...newPhotos] } : x
      ),
    }));
  }

  const active = visibleTickets.find((t: any) => t.id === activeTicketId) || null;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="sticky top-0 z-20 bg-white/80 backdrop-blur border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xl font-bold flex items-center gap-2">
              <svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true">
                <rect width="100" height="100" fill="#ffffff" />
                <g fill="#2EBACB">
                  <path d="M10 70 L30 70 L20 45 Z" />
                  <path d="M38 45 L62 45 L50 70 Z" />
                  <path d="M70 70 L90 70 L80 45 Z" />
                </g>
              </svg>
              WPA Tenant Hub
            </span>
            <span className="text-sm text-gray-500">(Units 100A–100E)</span>
          </div>
          <div className="flex items-center gap-2">
            <RoleSwitcher
              role={role}
              setRole={setRole}
              tenantUnit={tenantUnit}
              setTenantUnit={setTenantUnit}
            />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 grid md:grid-cols-3 gap-6">
        <section className="md:col-span-1">
          <TicketForm role={role} tenantUnit={tenantUnit} onCreate={addTicket} />
          <FiltersPanel filters={filters} setFilters={setFilters} />
        </section>
        <section className="md:col-span-2">
          <ListHeader sortBy={sortBy} setSortBy={setSortBy} count={visibleTickets.length} />
          <TicketList tickets={visibleTickets} onOpen={setActiveTicketId} />
        </section>
      </main>

      <TicketDrawer
        key={active?.id}
        ticket={active}
        onClose={() => setActiveTicketId(null)}
        onUpdate={updateTicket}
        onAddMsg={addMessage}
        onAddCost={addCost}
        onRemoveCost={removeCost}
        onAttachPhotos={attachPhotos}
        isAdmin={role === "Admin"}
        tenantUnit={tenantUnit}
      />
    </div>
  );
}

// ---------- Components ----------

function RoleSwitcher(props: {
  role: "Tenant" | "Admin";
  setRole: (r: "Tenant" | "Admin") => void;
  tenantUnit: string;
  setTenantUnit: (u: string) => void;
}) {
  const { role, setRole, tenantUnit, setTenantUnit } = props;
  return (
    <div className="flex items-center gap-2">
      <div className="flex rounded-2xl border overflow-hidden text-sm">
        <button
          className={`px-4 py-2 ${
            role === "Admin" ? "bg-teal-600 text-white" : "bg-white"
          }`}
          onClick={() => setRole("Admin")}
        >
          Admin
        </button>
        <button
          className={`px-4 py-2 ${
            role === "Tenant" ? "bg-teal-600 text-white" : "bg-white"
          }`}
          onClick={() => setRole("Tenant")}
        >
          Tenant
        </button>
      </div>
      {role === "Tenant" && (
        <select
          title="xxx"
          className="px-3 py-2 border rounded-xl"
          value={tenantUnit}
          onChange={(e) => setTenantUnit(e.target.value)}
        >
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function TicketForm(props: {
  role: "Tenant" | "Admin";
  tenantUnit: string;
  onCreate: (data: any) => void;
}) {
  const { tenantUnit, onCreate } = props;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [unit, setUnit] = useState<string>(tenantUnit);
  const [category, setCategory] = useState<string>("General Maintenance");
  const [priority, setPriority] = useState<string>("Normal");
  const [photoFiles, setPhotoFiles] = useState<FileList | null>(null);
  const [submitterName, setSubmitterName] = useState("");
  const [submitterPhone, setSubmitterPhone] = useState("");
  const [locationDetail, setLocationDetail] = useState("");

  async function filesToBase64(files: FileList | null): Promise<string[]> {
    const arr = Array.from(files || []);
    return await Promise.all(
      arr.map(
        (f) =>
          new Promise<string>((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result));
            r.onerror = () => rej(r.error);
            r.readAsDataURL(f);
          })
      )
    );
  }

  function handlePhoneChange(v: string) {
    const digits = digitsOnly(v);
    setSubmitterPhone(formatUSPhone(digits));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidUSPhone(submitterPhone)) {
      alert("Please enter a valid 10-digit phone number.");
      return;
    }
    const photos = await filesToBase64(photoFiles);
    onCreate({
      title,
      description,
      unit,
      category,
      priority,
      photos,
      submitterName,
      submitterPhone,
      locationDetail,
    });
    setTitle("");
    setDescription("");
    setCategory("General Maintenance");
    setPriority("Normal");
    setPhotoFiles(null);
    setSubmitterName("");
    setSubmitterPhone("");
    setLocationDetail("");
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border p-4">
      <h2 className="text-lg font-semibold mb-3">Create a Ticket</h2>
      <form className="space-y-3" onSubmit={handleSubmit}>
        <div>
          <label id="xxx" className="block text-sm">Name of Person Submitting</label>
          <input
            title="xxx"
            className="w-full border rounded-xl px-3 py-3"
            value={submitterName}
            onChange={(e) => setSubmitterName(e.target.value)}
            required
          />
        </div>
        <div>
          <label id="xxx" className="block text-sm">Phone Number</label>
          <input
            title="xxx"
            type="tel"
            inputMode="tel"
            placeholder="(555) 555-1234"
            className="w-full border rounded-xl px-3 py-3"
            value={submitterPhone}
            onChange={(e) => handlePhoneChange(e.target.value)}
            onBlur={(e) => setSubmitterPhone(formatUSPhone(e.target.value))}
            required
          />
        </div>
        <div>
          <label id="xxx" className="block text-sm">Title</label>
          <input
            title="xxx"
            className="w-full border rounded-xl px-3 py-3"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>
        <div>
          <label id="xxx" className="block text-sm">Description</label>
          <textarea
            title="xxx"
            className="w-full border rounded-xl px-3 py-3"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>
        <div>
          <label id="xxx" className="block text-sm">Location of Issue within Unit</label>
          <input
            title="xxx"
            className="w-full border rounded-xl px-3 py-3"
            value={locationDetail}
            onChange={(e) => setLocationDetail(e.target.value)}
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label id="xxx" className="block text-sm">Unit</label>
            <select
              title="xxx"
              className="w-full border rounded-xl px-3 py-3"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label id="xxx" className="block text-sm">Category</label>
            <select
              title="xxx"
              className="w-full border rounded-xl px-3 py-3"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label id="xxx" className="block text-sm">Priority</label>
            <select
              title="xxx"
              className="w-full border rounded-xl px-3 py-3"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label id="xxx" className="block text-sm">Photos</label>
            <input
              title="xxx"
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => setPhotoFiles(e.target.files)}
            />
          </div>
        </div>
        <button
          className="w-full bg-teal-600 text-white rounded-xl py-3 hover:bg-teal-700"
          type="submit"
        >
          Submit Ticket
        </button>
      </form>
    </div>
  );
}

function FiltersPanel(props: {
  filters: {
    unit: string;
    status: string;
    category: string;
    priority: string;
    q: string;
  };
  setFilters: (f: any) => void;
}) {
  const { filters, setFilters } = props;
  return (
    <div className="bg-white rounded-2xl shadow-sm border p-4 mt-6">
      <h3 className="font-semibold mb-3">Filters</h3>
      <div className="grid grid-cols-2 gap-2">
        <select
          title="xxx"
          className="border rounded-xl px-3 py-2"
          value={filters.unit}
          onChange={(e) => setFilters({ ...filters, unit: e.target.value })}
        >
          {["All", ...UNITS].map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <select
          title="xxx"
          className="border rounded-xl px-3 py-2"
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
        >
          {["All", ...STATUSES].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          title="xxx"
          className="border rounded-xl px-3 py-2"
          value={filters.category}
          onChange={(e) => setFilters({ ...filters, category: e.target.value })}
        >
          {["All", ...CATEGORIES].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          title="xxx"
          className="border rounded-xl px-3 py-2"
          value={filters.priority}
          onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
        >
          {["All", ...PRIORITIES].map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <input
        title="xxx"
        className="w-full mt-3 border rounded-xl px-3 py-2"
        placeholder="Search (title, description, submitter, contractor...)"
        value={filters.q}
        onChange={(e) => setFilters({ ...filters, q: e.target.value })}
      />
    </div>
  );
}

function ListHeader(props: {
  sortBy: string;
  setSortBy: (s: string) => void;
  count: number;
}) {
  const { sortBy, setSortBy, count } = props;
  return (
    <div className="bg-white rounded-2xl shadow-sm border p-4 flex items-center justify-between">
      <div>
        <h2 className="text-lg font-semibold">Work Orders</h2>
        <p className="text-sm text-gray-500">{count} tickets</p>
      </div>
      <div className="flex items-center gap-2">
        <select
          title="xxx"
          className="border rounded-xl px-3 py-2"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="createdAt_desc">Newest</option>
          <option value="createdAt_asc">Oldest</option>
          <option value="updatedAt_desc">Recently Updated</option>
          <option value="updatedAt_asc">Least Recently Updated</option>
          <option value="priority_desc">Priority ↓</option>
          <option value="priority_asc">Priority ↑</option>
        </select>
      </div>
    </div>
  );
}

function TicketList(props: { tickets: any[]; onOpen: (id: string) => void }) {
  const { tickets, onOpen } = props;
  if (!tickets.length) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border p-8 text-center text-gray-500">
        No tickets match your filters.
      </div>
    );
  }
  return (
    <div className="mt-4 grid gap-3">
      {tickets.map((t) => (
        <div
          key={t.id}
          onClick={() => onOpen(t.id)}
          className="text-left bg-white rounded-2xl border hover:shadow-sm transition p-4"
        >
          <div className="flex items-center justify-between">
            <div className="font-semibold">{t.title}</div>
            <span className={`text-xs px-2 py-1 rounded-full border ${badgeColor(t.status)}`}>
              {t.status}
            </span>
          </div>
          <div className="mt-1 text-sm text-gray-600">
            {t.unit} • {t.category} • Priority: {t.priority}
          </div>
          <div className="mt-1 text-xs text-gray-500">
            Opened {new Date(t.createdAt).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-gray-600">
            Submitted by: {t.submitterName} •{" "}
            {t.submitterPhone ? (
              <a
                className="underline"
                href={telHref(t.submitterPhone)}
                onClick={(e) => e.stopPropagation()}
              >
                {t.submitterPhone}
              </a>
            ) : (
              "—"
            )}
          </div>
          <div className="mt-1 text-xs text-gray-600">
            Location: {t.locationDetail}
          </div>
        </div>
      ))}
    </div>
  );
}

function badgeColor(status: string) {
  switch (status) {
    case "Open":
      return "bg-yellow-50 border-yellow-300 text-yellow-800";
    case "In Progress":
      return "bg-blue-50 border-blue-300 text-blue-800";
    case "Waiting on Parts":
      return "bg-purple-50 border-purple-300 text-purple-800";
    case "Completed":
      return "bg-emerald-50 border-emerald-300 text-emerald-800";
    case "Canceled":
      return "bg-gray-100 border-gray-300 text-gray-700";
    default:
      return "bg-gray-100 border-gray-300 text-gray-700";
  }
}

function TicketDrawer(props: {
  ticket: any | null;
  onClose: () => void;
  onUpdate: (id: string, patch: any) => void;
  onAddMsg: (id: string, text: string) => void;
  onAddCost: (id: string, cost: any) => void;
  onRemoveCost: (id: string, costId: string) => void;
  onAttachPhotos: (id: string, photos: string[]) => void;
  isAdmin: boolean;
  tenantUnit: string;
}) {
  const {
    ticket,
    onClose,
    onUpdate,
    onAddMsg,
    onAddCost,
    onRemoveCost,
    onAttachPhotos,
  } = props;

  const [msg, setMsg] = useState("");
  const [contractor, setContractor] = useState(
    ticket?.contractor || { name: "", phone: "", email: "" }
  );
  const [cost, setCost] = useState({ type: "Labor", amount: "", note: "" });
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!ticket) return null;

  // Use ticket data directly instead of maintaining separate state
  const status = ticket.status;

  const total = ticket.costs.reduce(
    (sum: number, c: any) => sum + (Number(c.amount) || 0),
    0
  );

  function handleContractorSave() {
    onUpdate(ticket.id, { contractor });
  }

  function handleStatusChange(newStatus: string) {
    const patch: any = { status: newStatus };
    if (newStatus === "Completed" && !ticket.completedAt) {
      patch.completedAt = new Date().toISOString();
    }
    if (newStatus !== "Completed") {
      patch.completedAt = null;
    }
    onUpdate(ticket.id, patch);
  }

  async function handleAttach(files: FileList | null) {
    const arr = Array.from(files || []);
    const base64s = await Promise.all(
      arr.map(
        (f) =>
          new Promise<string>((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result));
            r.onerror = () => rej(r.error);
            r.readAsDataURL(f);
          })
      )
    );
    onAttachPhotos(ticket.id, base64s);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="absolute right-0 top-0 h-full w-full md:w-[560px] bg-white shadow-xl overflow-y-auto">
        <div className="p-4 border-b flex items-center justify-between">
          <div>
            <div className="text-xs text-gray-500">Ticket #{ticket.id.slice(-6)}</div>
            <h3 className="text-lg font-semibold">{ticket.title}</h3>
            <div className="text-sm text-gray-600">
              {ticket.unit} • {ticket.category} • Priority {ticket.priority}
            </div>
          </div>
          <button onClick={onClose} className="px-3 py-1.5 rounded-xl border">
            Close
          </button>
        </div>

        <div className="p-4 space-y-6">
          {/* Status & Dates */}
          <div className="bg-gray-50 border rounded-2xl p-3">
            <div className="flex items-center gap-2">
              <span
                className={`text-xs px-2 py-1 rounded-full border ${badgeColor(
                  ticket.status
                )}`}
              >
                {ticket.status}
              </span>
              <select
                title="xxx"
                className="ml-auto border rounded-xl px-2 py-1 text-sm"
                value={status}
                onChange={(e) => {
                  handleStatusChange(e.target.value);
                }}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-2 text-xs text-gray-600">
              Opened {new Date(ticket.createdAt).toLocaleString()} • Updated{" "}
              {new Date(ticket.updatedAt).toLocaleString()}
            </div>
            {ticket.completedAt && (
              <div className="text-xs text-emerald-700">
                Completed {new Date(ticket.completedAt).toLocaleString()}
              </div>
            )}
          </div>

          {/* Submitter & Location */}
          <div className="bg-white border rounded-2xl p-3">
            <h4 className="font-semibold mb-2">Submitter & Location</h4>
            <div className="grid md:grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-gray-500">Submitted by: </span>
                {ticket.submitterName}
              </div>
              <div>
                <span className="text-gray-500">Phone: </span>
                {ticket.submitterPhone ? (
                  <a className="underline" href={telHref(ticket.submitterPhone)}>
                    {ticket.submitterPhone}
                  </a>
                ) : (
                  "—"
                )}
              </div>
              <div className="md:col-span-2">
                <span className="text-gray-500">Issue location: </span>
                {ticket.locationDetail}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <h4 className="font-semibold mb-1">Description</h4>
            <p className="text-sm text-gray-800 whitespace-pre-wrap">
              {ticket.description}
            </p>
          </div>

          {/* Photos */}
          <div>
            <div className="flex items-center justify-between">
              <h4 className="font-semibold">Photos ({ticket.photos.length})</h4>
              <label id="xxx" className="text-sm px-3 py-1.5 border rounded-xl cursor-pointer">
                <input
                  title="xxx"
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleAttach(e.target.files)}
                />
                Add Photos
              </label>
            </div>
            {!!ticket.photos.length && (
              <div className="mt-2 grid grid-cols-3 gap-2">
                {ticket.photos.map((src: string, i: number) => (
                  <img
                    key={i}
                    src={src}
                    alt={`photo-${i}`}
                    className="w-full h-24 object-cover rounded-lg border"
                  />
                ))}
              </div>
            )}
          </div>

          {/* Messages */}
          <div>
            <h4 className="font-semibold mb-1">Messages</h4>
            <div className="bg-gray-50 border rounded-2xl p-3 max-h-64 overflow-y-auto">
              {ticket.messages.map((m: any) => (
                <div key={m.id} className="mb-2">
                  <div className="text-xs text-gray-500">
                    {new Date(m.at).toLocaleString()} —{" "}
                    <span className="font-medium">{m.author}</span> ({m.authorRole})
                  </div>
                  <div className="text-sm">{m.text}</div>
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-2">
              <input
                title="xxx"
                className="flex-1 border rounded-xl px-3 py-2"
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                placeholder="Write a message..."
              />
              <button
                className="px-3 py-2 rounded-xl bg-teal-600 text-white"
                onClick={() => {
                  if (msg.trim()) onAddMsg(ticket.id, msg);
                  setMsg("");
                }}
              >
                Send
              </button>
            </div>
          </div>

          {/* Contractor */}
          <div>
            <h4 className="font-semibold mb-1">Contractor</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                title="xxx"
                className="border rounded-xl px-3 py-2"
                placeholder="Name"
                value={contractor.name}
                onChange={(e) =>
                  setContractor({ ...contractor, name: e.target.value })
                }
              />
              <input
                title="xxx"
                className="border rounded-xl px-3 py-2"
                placeholder="Phone"
                value={contractor.phone}
                onChange={(e) =>
                  setContractor({ ...contractor, phone: e.target.value })
                }
              />
              <input
                title="xxx"
                className="border rounded-xl px-3 py-2"
                placeholder="Email"
                value={contractor.email}
                onChange={(e) =>
                  setContractor({ ...contractor, email: e.target.value })
                }
              />
            </div>
            <button
              className="mt-2 px-3 py-1.5 rounded-xl border"
              onClick={handleContractorSave}
            >
              Save Contractor
            </button>
          </div>

          {/* Costs */}
          <CostsPanel
            ticket={ticket}
            total={total}
            onAddCost={onAddCost}
            onRemoveCost={onRemoveCost}
            cost={cost}
            setCost={setCost}
          />
        </div>
      </div>
    </div>
  );
}

function CostsPanel(props: {
  ticket: any;
  total: number;
  onAddCost: (id: string, cost: any) => void;
  onRemoveCost: (id: string, costId: string) => void;
  cost: { type: string; amount: string; note: string };
  setCost: (c: { type: string; amount: string; note: string }) => void;
}) {
  const { ticket, total, onAddCost, onRemoveCost, cost, setCost } = props;
  return (
    <div>
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">Costs (Total: ${total.toFixed(2)})</h4>
        <div className="text-sm text-gray-600">Log labor, materials, supplies</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <select
          title="xxx"
          className="border rounded-xl px-2 py-2"
          value={cost.type}
          onChange={(e) => setCost({ ...cost, type: e.target.value })}
        >
          <option>Labor</option>
          <option>Materials</option>
          <option>Supplies</option>
          <option>Other</option>
        </select>
        <input
          title="xxx"
          className="border rounded-xl px-3 py-2 w-32"
          placeholder="$ Amount"
          value={cost.amount}
          onChange={(e) => setCost({ ...cost, amount: e.target.value })}
        />
        <input
          title="xxx"
          className="border rounded-xl px-3 py-2 flex-1"
          placeholder="Note (e.g., faucet + P-trap)"
          value={cost.note}
          onChange={(e) => setCost({ ...cost, note: e.target.value })}
        />
        <button
          className="px-3 py-2 rounded-xl border"
          onClick={() => {
            const amt = Number(cost.amount);
            if (!amt) return;
            onAddCost(ticket.id, {
              type: cost.type,
              amount: amt,
              note: cost.note,
            });
            setCost({ type: "Labor", amount: "", note: "" });
          }}
        >
          Add
        </button>
      </div>
      <div className="mt-2 grid gap-2">
        {ticket.costs.map((c: any) => (
          <div
            key={c.id}
            className="flex items-center justify-between border rounded-xl px-3 py-2 bg-white"
          >
            <div className="text-sm">
              {c.type}: ${Number(c.amount).toFixed(2)} —{" "}
              <span className="text-gray-600">{c.note}</span>
            </div>
            <button
              className="text-sm text-red-600"
              onClick={() => onRemoveCost(ticket.id, c.id)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
