import { useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowDownToLine,
  BadgeCheck,
  Banknote,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  PieChart,
  ReceiptText,
  ShieldCheck,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";

type ViewId = "dashboard" | "mensual" | "documentos" | "renta" | "integraciones";
type StepState = "done" | "active" | "pending" | "blocked";

type TaxStep = {
  title: string;
  detail: string;
  owner: string;
  state: StepState;
};

type ChecklistItem = {
  label: string;
  description: string;
  checked: boolean;
};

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

const period = {
  name: "Mayo 2026",
  dueDate: "20 Jun 2026",
  company: "Empresa Demo SpA",
  rut: "76.123.456-7",
  regime: "Pro Pyme General",
};

const taxSummary = {
  taxableSales: 16840000,
  exemptSales: 1210000,
  netPurchases: 8240000,
  nonRecoverable: 320000,
  debitVat: 3199600,
  creditVat: 1565600,
  previousCredit: 180000,
  ppm: 168400,
  withholdings: 85000,
  payable: 1707400,
};

const monthlySteps: TaxStep[] = [
  {
    title: "Importar RCV",
    detail: "Compras, ventas, notas de credito/debito y boletas desde archivos SII.",
    owner: "Sistema",
    state: "done",
  },
  {
    title: "Conciliar documentos",
    detail: "Cruzar DTE emitidos y recibidos contra totales del periodo.",
    owner: "Sistema",
    state: "active",
  },
  {
    title: "Validar credito fiscal",
    detail: "Marcar compras no recuperables, activo fijo y gastos rechazados.",
    owner: "Usuario",
    state: "pending",
  },
  {
    title: "Preparar F29",
    detail: "Generar borrador con IVA debito, IVA credito, PPM y remanentes.",
    owner: "Sistema",
    state: "pending",
  },
  {
    title: "Revisar F50",
    detail: "Detectar retenciones, impuesto adicional u otros pagos simultaneos.",
    owner: "Sistema",
    state: "pending",
  },
  {
    title: "Cerrar respaldo",
    detail: "Guardar calculos, documentos, comprobantes y bitacora de decision.",
    owner: "Sistema",
    state: "pending",
  },
];

const validationItems: ChecklistItem[] = [
  {
    label: "Ventas afectas y exentas revisadas",
    description: "Los totales coinciden con facturas, boletas y notas del periodo.",
    checked: true,
  },
  {
    label: "Compras con derecho a credito marcadas",
    description: "Se excluyeron compras personales, no recuperables o fuera de giro.",
    checked: false,
  },
  {
    label: "PPM y retenciones confirmadas",
    description: "La tasa de PPM y retenciones informadas se encuentran documentadas.",
    checked: false,
  },
  {
    label: "Sin diferencias criticas con RCV",
    description: "Las diferencias pendientes tienen responsable y evidencia adjunta.",
    checked: false,
  },
];

const documentRows = [
  { kind: "Factura venta", count: 42, net: 14200000, iva: 2698000, status: "Conciliado" },
  { kind: "Boletas venta", count: 318, net: 2640000, iva: 501600, status: "Conciliado" },
  { kind: "Notas credito", count: 3, net: -420000, iva: -79800, status: "Revisar" },
  { kind: "Compras giro", count: 57, net: 8240000, iva: 1565600, status: "Pendiente" },
  { kind: "Gasto no recuperable", count: 8, net: 320000, iva: 60800, status: "Excluido" },
];

const annualMilestones = [
  {
    name: "Cierre mensual completo",
    detail: "F29/F50 y respaldos cerrados para todos los meses del ano comercial.",
    progress: 42,
  },
  {
    name: "Declaraciones juradas",
    detail: "Detectar formularios segun sueldos, honorarios, retiros y operaciones.",
    progress: 18,
  },
  {
    name: "Borrador F22",
    detail: "Consolidar base imponible, creditos, pagos provisionales y regimen.",
    progress: 10,
  },
  {
    name: "Carpeta tributaria",
    detail: "Guardar comprobantes, certificados, balances y acuses del SII.",
    progress: 36,
  },
];

const auditTrail = [
  "RCV ventas importado para Mayo 2026",
  "3 notas de credito quedaron marcadas para revision",
  "Se detecto posible F50 por retenciones informadas",
  "Borrador F29 aun bloqueado por credito fiscal pendiente",
];

function App() {
  const [activeView, setActiveView] = useState<ViewId>("dashboard");
  const activeLabel = navItems.find((item) => item.id === activeView)?.label ?? "Tablero";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div>
            <strong>App Auditor</strong>
            <span>SII Chile</span>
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

        <div className="trust-box">
          <LockKeyhole size={18} aria-hidden="true" />
          <p>Credenciales SII y certificado digital deben guardarse cifrados en backend.</p>
        </div>
      </aside>

      <main className="content">
        <header className="topbar">
          <div>
            <span className="eyebrow">{activeLabel}</span>
            <h1>Asistente tributario para {period.company}</h1>
            <p className="company-meta">
              {period.rut} · {period.regime}
            </p>
          </div>
          <div className="period-pill">
            <CalendarClock size={18} aria-hidden="true" />
            <span>{period.name}</span>
            <strong>vence {period.dueDate}</strong>
          </div>
        </header>

        {activeView === "dashboard" && <Dashboard />}
        {activeView === "mensual" && <Monthly />}
        {activeView === "documentos" && <Documents />}
        {activeView === "renta" && <Annual />}
        {activeView === "integraciones" && <Integrations />}
      </main>
    </div>
  );
}

function Dashboard() {
  return (
    <section className="view-stack">
      <div className="summary-grid">
        <MetricCard label="IVA debito" value={pesos.format(taxSummary.debitVat)} tone="blue" icon={ArrowDownToLine} />
        <MetricCard label="IVA credito" value={pesos.format(taxSummary.creditVat)} tone="green" icon={BadgeCheck} />
        <MetricCard label="PPM estimado" value={pesos.format(taxSummary.ppm)} tone="amber" icon={Banknote} />
        <MetricCard label="Pago F29" value={pesos.format(taxSummary.payable)} tone="red" icon={FileText} />
      </div>

      <div className="work-grid">
        <section className="panel large-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Flujo mensual</span>
              <h2>Preparacion F29 paso a paso</h2>
            </div>
            <button className="icon-button" type="button" aria-label="Abrir detalle F29">
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
          <TaxTimeline steps={monthlySteps} />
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
            <AlertItem
              title="Credito fiscal incompleto"
              detail="Faltan 2 compras por clasificar antes de cerrar el borrador."
            />
            <AlertItem
              title="Posible F50"
              detail="Hay retenciones informadas que requieren revision antes del vencimiento."
            />
            <AlertItem title="Notas de credito" detail="3 documentos modifican ventas declarables del periodo." />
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
          <CalculationRows />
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
            {auditTrail.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}

function Monthly() {
  return (
    <section className="view-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Declaracion mensual</span>
            <h2>Borrador F29</h2>
          </div>
          <button className="primary-button" type="button">
            <FileSpreadsheet size={18} aria-hidden="true" />
            Exportar borrador
          </button>
        </div>

        <div className="form-layout">
          <div className="f29-preview">
            <div className="document-header">
              <span>Formulario 29</span>
              <strong>{period.name}</strong>
            </div>
            <CalculationRows />
          </div>
          <div className="checklist">
            {validationItems.map((item) => (
              <label className="check-item" key={item.label}>
                <input type="checkbox" defaultChecked={item.checked} />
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
            <span className="eyebrow">Decision asistida</span>
            <h2>Revision F50 y excepciones</h2>
          </div>
          <ClipboardCheck size={22} aria-hidden="true" />
        </div>
        <div className="decision-grid">
          <DecisionBlock
            title="F50"
            status="Requiere revision"
            detail="Activado por retenciones detectadas. El sistema no debe enviar ni confirmar pago sin aprobacion."
          />
          <DecisionBlock
            title="Sin movimiento"
            status="No aplica"
            detail="Existen ventas, compras y documentos emitidos durante el periodo."
          />
          <DecisionBlock
            title="Postergacion IVA"
            status="Disponible para evaluar"
            detail="Se debe confirmar elegibilidad de regimen, deuda vigente y condiciones del SII."
          />
        </div>
      </section>
    </section>
  );
}

function Documents() {
  return (
    <section className="view-stack">
      <section className="import-band">
        <div>
          <span className="eyebrow">Entrada de datos</span>
          <h2>Importar archivos del SII</h2>
          <p>
            El MVP permite partir con archivos descargados del Registro de Compras y Ventas. La conexion automatica
            requiere certificado digital, permisos y backend seguro.
          </p>
        </div>
        <button className="primary-button" type="button">
          <UploadCloud size={18} aria-hidden="true" />
          Cargar CSV/XML
        </button>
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
              {documentRows.map((row) => (
                <tr key={row.kind}>
                  <td>{row.kind}</td>
                  <td>{row.count}</td>
                  <td>{pesos.format(row.net)}</td>
                  <td>{pesos.format(row.iva)}</td>
                  <td>
                    <span className={`status-chip ${row.status.toLowerCase().replace(" ", "-")}`}>{row.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

function Annual() {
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
          {annualMilestones.map((item) => (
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
          <IntegrationCard
            title="GitHub"
            status="Conectado"
            detail="Repositorio remoto configurado para versionar la aplicacion."
          />
          <IntegrationCard
            title="SII archivos"
            status="MVP manual"
            detail="Importacion de CSV/XML descargados desde el portal SII."
          />
          <IntegrationCard
            title="SII certificado digital"
            status="Pendiente"
            detail="Requiere backend seguro, cifrado de secretos y autorizaciones tributarias."
          />
          <IntegrationCard
            title="Pagos y acuses"
            status="Pendiente"
            detail="Debe registrar comprobantes, no realizar pagos automaticos sin aprobacion."
          />
        </div>
      </section>

      <section className="technical-note">
        <ShieldCheck size={24} aria-hidden="true" />
        <div>
          <strong>Principio de seguridad</strong>
          <p>
            La app debe calcular, explicar y respaldar. Las declaraciones reales ante el SII tienen que pasar por
            confirmacion explicita del contribuyente, con bitacora completa y respaldo descargable.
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

function CalculationRows() {
  const rows = [
    ["Ventas afectas", pesos.format(taxSummary.taxableSales)],
    ["Ventas exentas", pesos.format(taxSummary.exemptSales)],
    ["IVA debito fiscal", pesos.format(taxSummary.debitVat)],
    ["Compras netas", pesos.format(taxSummary.netPurchases)],
    ["IVA credito fiscal", pesos.format(taxSummary.creditVat)],
    ["Remanente anterior", pesos.format(taxSummary.previousCredit)],
    ["PPM estimado", pesos.format(taxSummary.ppm)],
    ["Retenciones", pesos.format(taxSummary.withholdings)],
    ["Total a pagar F29", pesos.format(taxSummary.payable)],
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

export default App;
