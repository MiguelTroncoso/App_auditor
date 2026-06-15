import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowDownToLine,
  BadgeCheck,
  Banknote,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  PieChart,
  Plus,
  ReceiptText,
  ShieldCheck,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";

type ViewId = "dashboard" | "mensual" | "documentos" | "renta" | "integraciones";
type Direction = "sale" | "purchase";

type User = {
  id: number;
  name: string;
  email: string;
};

type Bootstrap = {
  hasUsers: boolean;
  registrationOpen: boolean;
};

type Company = {
  id: number;
  name: string;
  rut: string;
  regime: string;
  ppmRate: number;
};

type Period = {
  id: number;
  period: string;
  dueDate: string;
  status: "open" | "review" | "closed";
  previousCredit: number;
  withholdings: number;
  notes: string;
};

type Summary = {
  taxableSales: number;
  exemptSales: number;
  netPurchases: number;
  nonRecoverable: number;
  debitVat: number;
  creditVat: number;
  previousCredit: number;
  ppm: number;
  ppmRate: number;
  withholdings: number;
  payable: number;
  nextCredit: number;
  documentsCount: number;
  salesCount: number;
  purchasesCount: number;
};

type TaxStep = {
  title: string;
  detail: string;
  owner: string;
  state: "done" | "active" | "pending" | "blocked";
};

type ChecklistItem = {
  label: string;
  description: string;
  checked: boolean;
};

type DashboardData = {
  company: Company;
  period: Period;
  summary: Summary;
  documentRows: Array<{ kind: string; count: number; net: number; iva: number; status: string }>;
  monthlySteps: TaxStep[];
  validationItems: ChecklistItem[];
  annualMilestones: Array<{ name: string; detail: string; progress: number }>;
  auditTrail: string[];
  alerts: Array<{ title: string; detail: string }>;
};

type DocumentRecord = {
  id: number;
  period: string;
  source: string;
  direction: Direction;
  documentType: string;
  folio: string | null;
  counterpartRut: string | null;
  counterpartName: string | null;
  issueDate: string | null;
  netAmount: number;
  exemptAmount: number;
  ivaAmount: number;
  totalAmount: number;
  recoverableIva: number | null;
  status: "Pendiente" | "Conciliado" | "Revisar" | "Excluido";
};

type ApiError = Error & { details?: unknown };

const pesos = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});

const navItems: Array<{ id: ViewId; label: string; icon: LucideIcon }> = [
  { id: "dashboard", label: "Tablero", icon: LayoutDashboard },
  { id: "mensual", label: "F29 mensual", icon: FileCheck2 },
  { id: "documentos", label: "Documentos", icon: ReceiptText },
  { id: "renta", label: "Renta anual", icon: Landmark },
  { id: "integraciones", label: "Integraciones", icon: GitBranch },
];

const emptySummary: Summary = {
  taxableSales: 0,
  exemptSales: 0,
  netPurchases: 0,
  nonRecoverable: 0,
  debitVat: 0,
  creditVat: 0,
  previousCredit: 0,
  ppm: 0,
  ppmRate: 0,
  withholdings: 0,
  payable: 0,
  nextCredit: 0,
  documentsCount: 0,
  salesCount: 0,
  purchasesCount: 0,
};

function App() {
  const [bootstrapping, setBootstrapping] = useState(true);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [period, setPeriod] = useState(defaultPeriod());
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [activeView, setActiveView] = useState<ViewId>("dashboard");
  const [loadingData, setLoadingData] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedCompany = useMemo(
    () => companies.find((company) => company.id === companyId) ?? null,
    [companies, companyId],
  );
  const activeLabel = navItems.find((item) => item.id === activeView)?.label ?? "Tablero";

  useEffect(() => {
    let active = true;

    async function start() {
      try {
        const me = await api<{ user: User }>("/api/auth/me");
        if (!active) return;
        setUser(me.user);
      } catch {
        const boot = await api<Bootstrap>("/api/auth/bootstrap");
        if (!active) return;
        setBootstrap(boot);
      } finally {
        if (active) setBootstrapping(false);
      }
    }

    start();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    loadCompanies();
  }, [user]);

  useEffect(() => {
    if (!companyId) return;
    loadWorkspace(companyId, period);
  }, [companyId, period]);

  async function loadCompanies() {
    try {
      const data = await api<{ companies: Company[] }>("/api/companies");
      setCompanies(data.companies);
      setCompanyId((current) => current ?? data.companies[0]?.id ?? null);
    } catch (err) {
      showError(err);
    }
  }

  async function loadWorkspace(nextCompanyId = companyId, nextPeriod = period) {
    if (!nextCompanyId) return;
    setLoadingData(true);
    try {
      const query = `companyId=${nextCompanyId}&period=${nextPeriod}`;
      const [dash, docs] = await Promise.all([
        api<DashboardData>(`/api/dashboard?${query}`),
        api<{ documents: DocumentRecord[] }>(`/api/documents?${query}`),
      ]);
      setDashboard(dash);
      setDocuments(docs.documents);
      setError(null);
    } catch (err) {
      showError(err);
    } finally {
      setLoadingData(false);
    }
  }

  function showError(err: unknown) {
    const next = err instanceof Error ? err.message : "Ocurrio un error.";
    setError(next);
  }

  function showMessage(next: string) {
    setMessage(next);
    setTimeout(() => setMessage(null), 4200);
  }

  async function handleLogout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setCompanies([]);
    setCompanyId(null);
    setDashboard(null);
    setDocuments([]);
    setBootstrap(await api<Bootstrap>("/api/auth/bootstrap"));
  }

  if (bootstrapping) {
    return <LoadingScreen />;
  }

  if (!user) {
    return (
      <AuthView
        bootstrap={bootstrap}
        onAuth={(nextUser) => {
          setUser(nextUser);
          setBootstrap(null);
        }}
      />
    );
  }

  if (companies.length === 0) {
    return (
      <CompanySetup
        user={user}
        onLogout={handleLogout}
        onCreated={async (company) => {
          setCompanies([company]);
          setCompanyId(company.id);
          showMessage("Empresa creada. Ya puedes cargar tus documentos.");
        }}
      />
    );
  }

  const summary = dashboard?.summary ?? emptySummary;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div>
            <strong>App Auditor</strong>
            <span>{user.name}</span>
          </div>
        </div>

        <nav aria-label="Principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;

            return (
              <button
                key={item.id}
                className={`nav-button ${isActive ? "is-active" : ""}`}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-controls">
          <label>
            <span>Empresa</span>
            <select value={companyId ?? ""} onChange={(event) => setCompanyId(Number(event.target.value))}>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Periodo</span>
            <input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
          </label>
        </div>

        <div className="trust-box">
          <LockKeyhole size={18} aria-hidden="true" />
          <p>Datos tributarios guardados en backend. No guardes clave SII en el navegador.</p>
        </div>

        <button className="nav-button logout-button" type="button" onClick={handleLogout}>
          <LogOut size={18} aria-hidden="true" />
          <span>Cerrar sesion</span>
        </button>
      </aside>

      <main className="content">
        <header className="topbar">
          <div>
            <span className="eyebrow">{activeLabel}</span>
            <h1>{selectedCompany ? selectedCompany.name : "Asistente tributario"}</h1>
            <p className="company-meta">
              {selectedCompany?.rut} - {selectedCompany?.regime} - PPM {selectedCompany?.ppmRate}%
            </p>
          </div>
          <div className="period-pill">
            <CalendarClock size={18} aria-hidden="true" />
            <span>{formatPeriod(period)}</span>
            <strong>vence {dashboard?.period.dueDate ?? "--"}</strong>
          </div>
        </header>

        <StatusBar loading={loadingData} message={message} error={error} />

        {activeView === "dashboard" && <Dashboard data={dashboard} summary={summary} />}
        {activeView === "mensual" && (
          <Monthly
            companyId={companyId}
            period={period}
            data={dashboard}
            summary={summary}
            onSaved={() => loadWorkspace()}
            onMessage={showMessage}
            onError={showError}
          />
        )}
        {activeView === "documentos" && (
          <Documents
            companyId={companyId}
            period={period}
            documents={documents}
            rows={dashboard?.documentRows ?? []}
            onChanged={() => loadWorkspace()}
            onMessage={showMessage}
            onError={showError}
          />
        )}
        {activeView === "renta" && <Annual data={dashboard} />}
        {activeView === "integraciones" && <Integrations />}
      </main>
    </div>
  );
}

function AuthView({ bootstrap, onAuth }: { bootstrap: Bootstrap | null; onAuth: (user: User) => void }) {
  const initialMode = bootstrap?.hasUsers ? "login" : "register";
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const payload = isRegister ? { name, email, password } : { email, password };
      const data = await api<{ user: User }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onAuth(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesion.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <div className="brand-mark">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div>
            <strong>App Auditor</strong>
            <span>SII Chile</span>
          </div>
        </div>
        <div>
          <span className="eyebrow">{isRegister ? "Primera configuracion" : "Acceso seguro"}</span>
          <h1>{isRegister ? "Crea el administrador" : "Ingresa a tu panel"}</h1>
          <p>
            Tus datos tributarios se manejan desde el backend. La clave SII y certificado digital se agregan solo cuando
            exista cifrado y flujo de autorizacion completo.
          </p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          {isRegister && (
            <label>
              <span>Nombre</span>
              <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} />
            </label>
          )}
          <label>
            <span>Correo</span>
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
          </label>
          <label>
            <span>Contrasena</span>
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              required
              minLength={isRegister ? 10 : 1}
            />
          </label>
          {error && <div className="status-message error">{error}</div>}
          <button className="primary-button" type="submit" disabled={submitting}>
            <ShieldCheck size={18} aria-hidden="true" />
            {submitting ? "Procesando..." : isRegister ? "Crear cuenta" : "Entrar"}
          </button>
        </form>

        {bootstrap?.hasUsers && bootstrap.registrationOpen && (
          <button className="link-button" type="button" onClick={() => setMode(isRegister ? "login" : "register")}>
            {isRegister ? "Ya tengo cuenta" : "Crear otro usuario"}
          </button>
        )}
      </section>
    </main>
  );
}

function CompanySetup({
  user,
  onLogout,
  onCreated,
}: {
  user: User;
  onLogout: () => void;
  onCreated: (company: Company) => void;
}) {
  const [name, setName] = useState("");
  const [rut, setRut] = useState("");
  const [regime, setRegime] = useState("Pro Pyme General");
  const [ppmRate, setPpmRate] = useState("1");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    try {
      const data = await api<{ company: Company }>("/api/companies", {
        method: "POST",
        body: JSON.stringify({ name, rut, regime, ppmRate: Number(ppmRate) }),
      });
      onCreated(data.company);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la empresa.");
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel wide">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Hola {user.name}</span>
            <h1>Configura tu empresa</h1>
          </div>
          <button className="icon-button" type="button" aria-label="Cerrar sesion" onClick={onLogout}>
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
        <form className="form-grid" onSubmit={handleSubmit}>
          <label>
            <span>Razon social</span>
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>
            <span>RUT</span>
            <input value={rut} onChange={(event) => setRut(event.target.value)} placeholder="76.123.456-7" required />
          </label>
          <label>
            <span>Regimen tributario</span>
            <input value={regime} onChange={(event) => setRegime(event.target.value)} required />
          </label>
          <label>
            <span>Tasa PPM (%)</span>
            <input
              value={ppmRate}
              onChange={(event) => setPpmRate(event.target.value)}
              type="number"
              min="0"
              max="10"
              step="0.01"
              required
            />
          </label>
          {error && <div className="status-message error span-2">{error}</div>}
          <button className="primary-button span-2" type="submit">
            <Plus size={18} aria-hidden="true" />
            Crear empresa
          </button>
        </form>
      </section>
    </main>
  );
}

function Dashboard({ data, summary }: { data: DashboardData | null; summary: Summary }) {
  return (
    <section className="view-stack">
      <div className="summary-grid">
        <MetricCard label="IVA debito" value={pesos.format(summary.debitVat)} tone="blue" icon={ArrowDownToLine} />
        <MetricCard label="IVA credito" value={pesos.format(summary.creditVat)} tone="green" icon={BadgeCheck} />
        <MetricCard label="PPM estimado" value={pesos.format(summary.ppm)} tone="amber" icon={Banknote} />
        <MetricCard
          label={summary.nextCredit > 0 ? "Remanente" : "Pago F29"}
          value={pesos.format(summary.nextCredit > 0 ? summary.nextCredit : summary.payable)}
          tone={summary.nextCredit > 0 ? "green" : "red"}
          icon={FileText}
        />
      </div>

      <div className="work-grid">
        <section className="panel large-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Flujo mensual</span>
              <h2>Preparacion F29 paso a paso</h2>
            </div>
            <ClipboardCheck size={22} aria-hidden="true" />
          </div>
          <TaxTimeline steps={data?.monthlySteps ?? []} />
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Riesgo</span>
              <h2>Alertas del periodo</h2>
            </div>
            <AlertTriangle size={22} className="warning-icon" aria-hidden="true" />
          </div>
          <div className="alert-list">
            {(data?.alerts.length ? data.alerts : [{ title: "Sin alertas", detail: "No hay alertas con los datos actuales." }]).map(
              (alert) => (
                <AlertItem key={alert.title} title={alert.title} detail={alert.detail} />
              ),
            )}
          </div>
        </section>
      </div>

      <div className="work-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Calculo</span>
              <h2>Resumen tributario</h2>
            </div>
            <PieChart size={22} aria-hidden="true" />
          </div>
          <CalculationRows summary={summary} />
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Bitacora</span>
              <h2>Trazabilidad</h2>
            </div>
            <Archive size={22} aria-hidden="true" />
          </div>
          <ul className="audit-list">
            {(data?.auditTrail.length ? data.auditTrail : ["Sin eventos aun."]).map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}

function Monthly({
  companyId,
  period,
  data,
  summary,
  onSaved,
  onMessage,
  onError,
}: {
  companyId: number | null;
  period: string;
  data: DashboardData | null;
  summary: Summary;
  onSaved: () => void;
  onMessage: (message: string) => void;
  onError: (error: unknown) => void;
}) {
  const currentPeriod = data?.period;
  const [previousCredit, setPreviousCredit] = useState("0");
  const [withholdings, setWithholdings] = useState("0");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<Period["status"]>("open");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!currentPeriod) return;
    setPreviousCredit(String(currentPeriod.previousCredit));
    setWithholdings(String(currentPeriod.withholdings));
    setDueDate(currentPeriod.dueDate);
    setStatus(currentPeriod.status);
    setNotes(currentPeriod.notes ?? "");
  }, [currentPeriod]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    try {
      const payload = {
        companyId,
        period,
        previousCredit: Number(previousCredit),
        withholdings: Number(withholdings),
        dueDate,
        status,
        notes,
      };

      if (currentPeriod?.id) {
        await api(`/api/periods/${currentPeriod.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await api("/api/periods", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      onMessage("Periodo guardado.");
      onSaved();
    } catch (err) {
      onError(err);
    }
  }

  function exportDraft() {
    const payload = {
      generatedAt: new Date().toISOString(),
      period,
      summary,
      validationItems: data?.validationItems ?? [],
      note: "Borrador interno. Validar contra instrucciones vigentes del SII antes de declarar.",
    };
    downloadJson(`borrador-f29-${period}.json`, payload);
  }

  return (
    <section className="view-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Declaracion mensual</span>
            <h2>Borrador F29</h2>
          </div>
          <button className="primary-button" type="button" onClick={exportDraft}>
            <FileSpreadsheet size={18} aria-hidden="true" />
            Exportar borrador
          </button>
        </div>

        <div className="form-layout">
          <div className="f29-preview">
            <div className="document-header">
              <span>Formulario 29</span>
              <strong>{formatPeriod(period)}</strong>
            </div>
            <CalculationRows summary={summary} />
          </div>
          <div className="checklist">
            {(data?.validationItems ?? []).map((item) => (
              <label className="check-item" key={item.label}>
                <input type="checkbox" checked={item.checked} readOnly />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Ajustes del periodo</span>
            <h2>Remanentes, retenciones y cierre</h2>
          </div>
          <ClipboardCheck size={22} aria-hidden="true" />
        </div>
        <form className="form-grid" onSubmit={handleSave}>
          <label>
            <span>Remanente anterior</span>
            <input value={previousCredit} onChange={(event) => setPreviousCredit(event.target.value)} type="number" />
          </label>
          <label>
            <span>Retenciones / F50 a revisar</span>
            <input value={withholdings} onChange={(event) => setWithholdings(event.target.value)} type="number" />
          </label>
          <label>
            <span>Vencimiento estimado</span>
            <input value={dueDate} onChange={(event) => setDueDate(event.target.value)} type="date" />
          </label>
          <label>
            <span>Estado</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as Period["status"])}>
              <option value="open">Abierto</option>
              <option value="review">En revision</option>
              <option value="closed">Cerrado</option>
            </select>
          </label>
          <label className="span-2">
            <span>Notas de respaldo</span>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </label>
          <button className="primary-button span-2" type="submit">
            <CheckCircle2 size={18} aria-hidden="true" />
            Guardar periodo
          </button>
        </form>
      </section>
    </section>
  );
}

function Documents({
  companyId,
  period,
  documents,
  rows,
  onChanged,
  onMessage,
  onError,
}: {
  companyId: number | null;
  period: string;
  documents: DocumentRecord[];
  rows: DashboardData["documentRows"];
  onChanged: () => void;
  onMessage: (message: string) => void;
  onError: (error: unknown) => void;
}) {
  const [direction, setDirection] = useState<Direction>("purchase");
  const [file, setFile] = useState<File | null>(null);
  const [manual, setManual] = useState({
    direction: "sale" as Direction,
    documentType: "Factura",
    folio: "",
    counterpartRut: "",
    counterpartName: "",
    issueDate: "",
    netAmount: "",
    exemptAmount: "0",
    ivaAmount: "",
    totalAmount: "",
  });

  async function handleImport(event: FormEvent) {
    event.preventDefault();
    if (!companyId || !file) return;

    try {
      const formData = new FormData();
      formData.append("companyId", String(companyId));
      formData.append("period", period);
      formData.append("direction", direction);
      formData.append("file", file);
      const result = await api<{ import: { imported: number; skipped: number } }>("/api/imports/rcv", {
        method: "POST",
        body: formData,
      });
      setFile(null);
      onMessage(`Importacion lista: ${result.import.imported} filas cargadas, ${result.import.skipped} omitidas.`);
      onChanged();
    } catch (err) {
      onError(err);
    }
  }

  async function handleManual(event: FormEvent) {
    event.preventDefault();
    if (!companyId) return;

    try {
      await api("/api/documents", {
        method: "POST",
        body: JSON.stringify({
          companyId,
          period,
          direction: manual.direction,
          documentType: manual.documentType,
          folio: manual.folio,
          counterpartRut: manual.counterpartRut,
          counterpartName: manual.counterpartName,
          issueDate: manual.issueDate,
          netAmount: Number(manual.netAmount || 0),
          exemptAmount: Number(manual.exemptAmount || 0),
          ivaAmount: Number(manual.ivaAmount || 0),
          totalAmount: Number(manual.totalAmount || 0),
          recoverableIva: manual.direction === "purchase",
          status: "Pendiente",
        }),
      });
      setManual({ ...manual, folio: "", counterpartRut: "", counterpartName: "", netAmount: "", ivaAmount: "", totalAmount: "" });
      onMessage("Documento agregado.");
      onChanged();
    } catch (err) {
      onError(err);
    }
  }

  async function updateDocument(
    document: DocumentRecord,
    status: DocumentRecord["status"],
    recoverableIva: boolean | number | null = document.recoverableIva,
  ) {
    try {
      await api(`/api/documents/${document.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          recoverableIva: recoverableIva === null ? null : Boolean(recoverableIva),
        }),
      });
      onChanged();
    } catch (err) {
      onError(err);
    }
  }

  async function deleteDocument(document: DocumentRecord) {
    try {
      await api(`/api/documents/${document.id}`, { method: "DELETE" });
      onMessage("Documento eliminado.");
      onChanged();
    } catch (err) {
      onError(err);
    }
  }

  return (
    <section className="view-stack">
      <section className="import-band">
        <div>
          <span className="eyebrow">Entrada de datos</span>
          <h2>Importar archivos CSV del SII</h2>
          <p>
            Descarga tus registros desde el portal SII y cargalos aqui. La app lee columnas comunes del RCV y evita
            duplicados por hash del documento.
          </p>
        </div>
        <form className="inline-form" onSubmit={handleImport}>
          <select value={direction} onChange={(event) => setDirection(event.target.value as Direction)}>
            <option value="purchase">Compras</option>
            <option value="sale">Ventas</option>
          </select>
          <input type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button className="primary-button" type="submit" disabled={!file}>
            <UploadCloud size={18} aria-hidden="true" />
            Cargar
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Ingreso manual</span>
            <h2>Agregar documento</h2>
          </div>
          <Plus size={22} aria-hidden="true" />
        </div>
        <form className="form-grid compact" onSubmit={handleManual}>
          <label>
            <span>Tipo</span>
            <select
              value={manual.direction}
              onChange={(event) => setManual({ ...manual, direction: event.target.value as Direction })}
            >
              <option value="sale">Venta</option>
              <option value="purchase">Compra</option>
            </select>
          </label>
          <label>
            <span>Documento</span>
            <input
              value={manual.documentType}
              onChange={(event) => setManual({ ...manual, documentType: event.target.value })}
              required
            />
          </label>
          <label>
            <span>Folio</span>
            <input value={manual.folio} onChange={(event) => setManual({ ...manual, folio: event.target.value })} />
          </label>
          <label>
            <span>Fecha</span>
            <input
              value={manual.issueDate}
              onChange={(event) => setManual({ ...manual, issueDate: event.target.value })}
              type="date"
            />
          </label>
          <label>
            <span>RUT contraparte</span>
            <input
              value={manual.counterpartRut}
              onChange={(event) => setManual({ ...manual, counterpartRut: event.target.value })}
            />
          </label>
          <label>
            <span>Nombre contraparte</span>
            <input
              value={manual.counterpartName}
              onChange={(event) => setManual({ ...manual, counterpartName: event.target.value })}
            />
          </label>
          <label>
            <span>Neto</span>
            <input
              value={manual.netAmount}
              onChange={(event) => setManual({ ...manual, netAmount: event.target.value })}
              type="number"
            />
          </label>
          <label>
            <span>Exento</span>
            <input
              value={manual.exemptAmount}
              onChange={(event) => setManual({ ...manual, exemptAmount: event.target.value })}
              type="number"
            />
          </label>
          <label>
            <span>IVA</span>
            <input
              value={manual.ivaAmount}
              onChange={(event) => setManual({ ...manual, ivaAmount: event.target.value })}
              type="number"
            />
          </label>
          <label>
            <span>Total</span>
            <input
              value={manual.totalAmount}
              onChange={(event) => setManual({ ...manual, totalAmount: event.target.value })}
              type="number"
            />
          </label>
          <button className="primary-button span-2" type="submit">
            <Plus size={18} aria-hidden="true" />
            Agregar documento
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Conciliacion</span>
            <h2>Documentos del periodo</h2>
          </div>
          <BarChart3 size={22} aria-hidden="true" />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Neto</th>
                <th>IVA</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5}>Sin documentos cargados.</td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.kind}-${row.status}`}>
                    <td>{row.kind}</td>
                    <td>{row.count}</td>
                    <td>{pesos.format(row.net)}</td>
                    <td>{pesos.format(row.iva)}</td>
                    <td>
                      <span className={`status-chip ${slug(row.status)}`}>{row.status}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Detalle</span>
            <h2>Clasificar documentos</h2>
          </div>
          <ReceiptText size={22} aria-hidden="true" />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Folio</th>
                <th>Contraparte</th>
                <th>Total</th>
                <th>Credito</th>
                <th>Estado</th>
                <th>Accion</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={8}>Aun no hay documentos.</td>
                </tr>
              ) : (
                documents.map((document) => (
                  <tr key={document.id}>
                    <td>{document.issueDate ?? "--"}</td>
                    <td>{document.direction === "sale" ? "Venta" : "Compra"} - {document.documentType}</td>
                    <td>{document.folio ?? "--"}</td>
                    <td>{document.counterpartName || document.counterpartRut || "--"}</td>
                    <td>{pesos.format(document.totalAmount)}</td>
                    <td>
                      {document.direction === "purchase" ? (
                        <select
                          value={String(Boolean(document.recoverableIva))}
                          onChange={(event) => updateDocument(document, document.status, event.target.value === "true")}
                        >
                          <option value="true">Recuperable</option>
                          <option value="false">No recuperable</option>
                        </select>
                      ) : (
                        "--"
                      )}
                    </td>
                    <td>
                      <select
                        value={document.status}
                        onChange={(event) => updateDocument(document, event.target.value as DocumentRecord["status"])}
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="Conciliado">Conciliado</option>
                        <option value="Revisar">Revisar</option>
                        <option value="Excluido">Excluido</option>
                      </select>
                    </td>
                    <td>
                      <button className="link-button danger" type="button" onClick={() => deleteDocument(document)}>
                        Eliminar
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

function Annual({ data }: { data: DashboardData | null }) {
  return (
    <section className="view-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Operacion Renta</span>
            <h2>Preparacion F22 anual</h2>
          </div>
          <Landmark size={22} aria-hidden="true" />
        </div>
        <div className="milestone-grid">
          {(data?.annualMilestones ?? []).map((item) => (
            <div className="milestone" key={item.name}>
              <div className="milestone-copy">
                <strong>{item.name}</strong>
                <span>{item.detail}</span>
              </div>
              <div className="progress-track" aria-label={`${item.progress}% completado`}>
                <span style={{ width: `${item.progress}%` }} />
              </div>
              <small>{item.progress}% listo</small>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Control anual</span>
            <h2>Obligaciones a detectar</h2>
          </div>
          <FileText size={22} aria-hidden="true" />
        </div>
        <div className="obligation-list">
          <DecisionBlock
            title="Formulario 22"
            status="Base anual"
            detail="Consolidar renta liquida, creditos, PPM, retiros, dividendos y regimen tributario."
          />
          <DecisionBlock
            title="Declaraciones juradas"
            status="Segun operaciones"
            detail="El sistema debe proponerlas segun remuneraciones, honorarios, socios, arriendos e inversiones."
          />
          <DecisionBlock
            title="Respaldos"
            status="Obligatorio"
            detail="Mantener balance, libros, certificados, comprobantes de pago y acuses descargados."
          />
        </div>
      </section>
    </section>
  );
}

function Integrations() {
  return (
    <section className="view-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Conexion</span>
            <h2>Estado de integraciones</h2>
          </div>
          <GitBranch size={22} aria-hidden="true" />
        </div>
        <div className="integration-grid">
          <IntegrationCard title="GitHub" status="Conectado" detail="Repositorio remoto configurado." />
          <IntegrationCard title="Base de datos" status="Activo" detail="SQLite local en backend Node." />
          <IntegrationCard title="SII archivos" status="CSV manual" detail="Carga manual de compras y ventas descargadas." />
          <IntegrationCard
            title="SII certificado digital"
            status="Pendiente"
            detail="Siguiente etapa: cifrado de secretos y autorizacion explicita."
          />
        </div>
      </section>

      <section className="technical-note">
        <ShieldCheck size={24} aria-hidden="true" />
        <div>
          <strong>Principio de seguridad</strong>
          <p>
            La app calcula, explica y respalda. La declaracion real ante el SII debe pasar por confirmacion explicita
            del contribuyente y validacion de reglas vigentes.
          </p>
        </div>
      </section>
    </section>
  );
}

function MetricCard({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  tone: "blue" | "green" | "amber" | "red";
  icon: LucideIcon;
}) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <Icon size={24} aria-hidden="true" />
    </article>
  );
}

function TaxTimeline({ steps }: { steps: TaxStep[] }) {
  if (steps.length === 0) {
    return <p className="empty-note">Crea o carga datos para iniciar el flujo mensual.</p>;
  }

  return (
    <ol className="timeline">
      {steps.map((step) => (
        <li className={`timeline-item state-${step.state}`} key={step.title}>
          <span className="timeline-dot">
            {step.state === "done" ? <CheckCircle2 size={16} aria-hidden="true" /> : step.owner.slice(0, 1)}
          </span>
          <div>
            <div className="timeline-title">
              <strong>{step.title}</strong>
              <small>{step.owner}</small>
            </div>
            <p>{step.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function AlertItem({ title, detail }: { title: string; detail: string }) {
  return (
    <article className="alert-item">
      <AlertTriangle size={18} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
    </article>
  );
}

function CalculationRows({ summary }: { summary: Summary }) {
  const rows = [
    ["Ventas afectas", pesos.format(summary.taxableSales)],
    ["Ventas exentas", pesos.format(summary.exemptSales)],
    ["IVA debito fiscal", pesos.format(summary.debitVat)],
    ["Compras netas", pesos.format(summary.netPurchases)],
    ["IVA credito fiscal", pesos.format(summary.creditVat)],
    ["Remanente anterior", pesos.format(summary.previousCredit)],
    ["PPM estimado", pesos.format(summary.ppm)],
    ["Retenciones", pesos.format(summary.withholdings)],
    [summary.nextCredit > 0 ? "Remanente estimado" : "Total a pagar F29", pesos.format(summary.nextCredit || summary.payable)],
  ];

  return (
    <div className="calc-list">
      {rows.map(([label, value], index) => (
        <div className={index === rows.length - 1 ? "calc-row total" : "calc-row"} key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function DecisionBlock({ title, status, detail }: { title: string; status: string; detail: string }) {
  return (
    <article className="decision-block">
      <div>
        <strong>{title}</strong>
        <span>{status}</span>
      </div>
      <p>{detail}</p>
    </article>
  );
}

function IntegrationCard({ title, status, detail }: { title: string; status: string; detail: string }) {
  return (
    <article className="integration-card">
      <div>
        <strong>{title}</strong>
        <span>{status}</span>
      </div>
      <p>{detail}</p>
    </article>
  );
}

function LoadingScreen() {
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <div className="brand-mark">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div>
            <strong>App Auditor</strong>
            <span>Cargando</span>
          </div>
        </div>
      </section>
    </main>
  );
}

function StatusBar({ loading, message, error }: { loading: boolean; message: string | null; error: string | null }) {
  if (!loading && !message && !error) return null;

  return (
    <div className={`status-message ${error ? "error" : ""}`}>
      {loading ? "Actualizando datos..." : error || message}
    </div>
  );
}

async function api<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers ?? {}),
    },
  });

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json") ? await response.json() : null;

  if (!response.ok) {
    const error = new Error(payload?.error ?? "Error de comunicacion.") as ApiError;
    error.details = payload?.details;
    throw error;
  }

  return payload as T;
}

function defaultPeriod() {
  const date = new Date();
  date.setMonth(date.getMonth() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatPeriod(period: string) {
  const [year, month] = period.split("-");
  return `${month}/${year}`;
}

function slug(value: string) {
  return value.toLowerCase().replace(/\s+/g, "-");
}

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default App;
