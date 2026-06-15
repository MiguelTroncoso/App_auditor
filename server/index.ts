import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import cookieParser from "cookie-parser";
import { parse as parseCsv } from "csv-parse/sync";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

type User = {
  id: number;
  email: string;
  name: string;
};

type AuthenticatedRequest = Request & {
  user: User;
};

type Direction = "sale" | "purchase";

type DocumentRow = {
  id: number;
  company_id: number;
  period: string;
  source: string;
  direction: Direction;
  document_type: string;
  folio: string | null;
  counterpart_rut: string | null;
  counterpart_name: string | null;
  issue_date: string | null;
  net_amount: number;
  exempt_amount: number;
  iva_amount: number;
  total_amount: number;
  recoverable_iva: number | null;
  status: string;
  raw_json: string | null;
  created_at: string;
  updated_at: string;
};

type PeriodDto = {
  id: number;
  companyId: number;
  period: string;
  dueDate: string;
  status: "open" | "review" | "closed";
  previousCredit: number;
  withholdings: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const dataDir = process.env.DATA_DIR || path.join(projectRoot, "data");
const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "app-auditor.sqlite");
const port = Number(process.env.PORT || 8787);
const isProduction = process.env.NODE_ENV === "production";
const sessionCookie = "app_auditor_session";
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024,
  },
});

fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

initializeDatabase();

const app = express();
app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, db: path.basename(dbPath) });
});

app.get("/api/auth/bootstrap", (_req, res) => {
  res.json({
    hasUsers: countUsers() > 0,
    registrationOpen: canRegister(),
  });
});

app.post("/api/auth/register", asyncHandler(async (req, res) => {
  if (!canRegister()) {
    return res.status(403).json({ error: "El registro esta cerrado para proteger esta instalacion." });
  }

  const body = z
    .object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      password: z.string().min(10).max(200),
    })
    .parse(req.body);

  const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(body.email);
  if (existing) {
    return res.status(409).json({ error: "Ese correo ya existe." });
  }

  const passwordHash = await bcrypt.hash(body.password, 12);
  const result = db
    .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
    .run(body.name, body.email.toLowerCase(), passwordHash);

  const user = { id: Number(result.lastInsertRowid), name: body.name, email: body.email.toLowerCase() };
  createSession(res, user.id);
  audit(user.id, null, null, "auth.register", "Usuario administrador creado");
  res.status(201).json({ user });
}));

app.post("/api/auth/login", asyncHandler(async (req, res) => {
  const body = z
    .object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    })
    .parse(req.body);

  const row = db
    .prepare("SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower(?)")
    .get(body.email) as (User & { password_hash: string }) | undefined;

  if (!row || !(await bcrypt.compare(body.password, row.password_hash))) {
    return res.status(401).json({ error: "Correo o contrasena incorrectos." });
  }

  createSession(res, row.id);
  audit(row.id, null, null, "auth.login", "Inicio de sesion");
  res.json({ user: { id: row.id, name: row.name, email: row.email } });
}));

app.post("/api/auth/logout", requireAuth, (req: Request, res: Response) => {
  const token = req.cookies?.[sessionCookie];
  if (token) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }
  res.clearCookie(sessionCookie);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  res.json({ user: authReq.user });
});

app.get("/api/companies", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const rows = db
    .prepare(
      `SELECT id, name, rut, regime, ppm_rate AS ppmRate, created_at AS createdAt, updated_at AS updatedAt
       FROM companies
       WHERE user_id = ?
       ORDER BY created_at ASC`,
    )
    .all(authReq.user.id);
  res.json({ companies: rows });
});

app.post("/api/companies", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const body = z
    .object({
      name: z.string().trim().min(2).max(180),
      rut: z.string().trim().min(7).max(20),
      regime: z.string().trim().min(2).max(120).default("Pro Pyme General"),
      ppmRate: z.coerce.number().min(0).max(10).default(1),
    })
    .parse(req.body);

  const result = db
    .prepare("INSERT INTO companies (user_id, name, rut, regime, ppm_rate) VALUES (?, ?, ?, ?, ?)")
    .run(authReq.user.id, body.name, body.rut, body.regime, body.ppmRate);

  const company = getCompanyOrThrow(authReq.user.id, Number(result.lastInsertRowid));
  audit(authReq.user.id, company.id, null, "company.create", `Empresa creada: ${company.name}`);
  res.status(201).json({ company });
});

app.patch("/api/companies/:companyId", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const companyId = Number(req.params.companyId);
  getCompanyOrThrow(authReq.user.id, companyId);

  const body = z
    .object({
      name: z.string().trim().min(2).max(180),
      rut: z.string().trim().min(7).max(20),
      regime: z.string().trim().min(2).max(120),
      ppmRate: z.coerce.number().min(0).max(10),
    })
    .parse(req.body);

  db.prepare(
    `UPDATE companies
     SET name = ?, rut = ?, regime = ?, ppm_rate = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(body.name, body.rut, body.regime, body.ppmRate, companyId);

  const company = getCompanyOrThrow(authReq.user.id, companyId);
  audit(authReq.user.id, companyId, null, "company.update", `Empresa actualizada: ${company.name}`);
  res.json({ company });
});

app.get("/api/periods", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const companyId = z.coerce.number().parse(req.query.companyId);
  getCompanyOrThrow(authReq.user.id, companyId);

  const rows = db
    .prepare(
      `SELECT id, period, due_date AS dueDate, status, previous_credit AS previousCredit,
              withholdings, notes, created_at AS createdAt, updated_at AS updatedAt
       FROM periods
       WHERE company_id = ?
       ORDER BY period DESC`,
    )
    .all(companyId);

  res.json({ periods: rows });
});

app.post("/api/periods", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const body = z
    .object({
      companyId: z.coerce.number(),
      period: periodSchema,
      previousCredit: z.coerce.number().int().default(0),
      withholdings: z.coerce.number().int().default(0),
      dueDate: z.string().trim().max(20).optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .parse(req.body);
  getCompanyOrThrow(authReq.user.id, body.companyId);

  const dueDate = body.dueDate || defaultDueDate(body.period);
  const periodId = ensurePeriod(body.companyId, body.period, dueDate);
  db.prepare(
    `UPDATE periods
     SET previous_credit = ?, withholdings = ?, due_date = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(body.previousCredit, body.withholdings, dueDate, body.notes || "", periodId);

  audit(authReq.user.id, body.companyId, body.period, "period.upsert", `Periodo configurado: ${body.period}`);
  res.status(201).json({ period: getPeriod(periodId) });
});

app.patch("/api/periods/:periodId", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const periodId = Number(req.params.periodId);
  const row = getOwnedPeriodOrThrow(authReq.user.id, periodId);
  const body = z
    .object({
      previousCredit: z.coerce.number().int(),
      withholdings: z.coerce.number().int(),
      dueDate: z.string().trim().max(20),
      status: z.enum(["open", "review", "closed"]),
      notes: z.string().trim().max(1000).optional(),
    })
    .parse(req.body);

  db.prepare(
    `UPDATE periods
     SET previous_credit = ?, withholdings = ?, due_date = ?, status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(body.previousCredit, body.withholdings, body.dueDate, body.status, body.notes || "", periodId);

  audit(authReq.user.id, row.company_id, row.period, "period.update", `Periodo actualizado: ${row.period}`);
  res.json({ period: getPeriod(periodId) });
});

app.get("/api/documents", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const companyId = z.coerce.number().parse(req.query.companyId);
  const period = periodSchema.parse(req.query.period);
  getCompanyOrThrow(authReq.user.id, companyId);

  ensurePeriod(companyId, period);
  const documents = db
    .prepare(
      `SELECT id, period, source, direction, document_type AS documentType, folio,
              counterpart_rut AS counterpartRut, counterpart_name AS counterpartName,
              issue_date AS issueDate, net_amount AS netAmount, exempt_amount AS exemptAmount,
              iva_amount AS ivaAmount, total_amount AS totalAmount, recoverable_iva AS recoverableIva,
              status, created_at AS createdAt, updated_at AS updatedAt
       FROM documents
       WHERE company_id = ? AND period = ?
       ORDER BY issue_date DESC, id DESC`,
    )
    .all(companyId, period);

  res.json({ documents });
});

app.post("/api/documents", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const body = documentInputSchema.parse(req.body);
  getCompanyOrThrow(authReq.user.id, body.companyId);
  ensurePeriod(body.companyId, body.period);

  const id = insertDocument({
    companyId: body.companyId,
    period: body.period,
    source: "manual",
    direction: body.direction,
    documentType: body.documentType,
    folio: body.folio || null,
    counterpartRut: body.counterpartRut || null,
    counterpartName: body.counterpartName || null,
    issueDate: body.issueDate || null,
    netAmount: body.netAmount,
    exemptAmount: body.exemptAmount,
    ivaAmount: body.ivaAmount,
    totalAmount: body.totalAmount,
    recoverableIva: body.direction === "purchase" ? body.recoverableIva : null,
    status: body.status,
    raw: body,
  });

  audit(authReq.user.id, body.companyId, body.period, "document.create", `Documento creado: ${body.documentType}`);
  res.status(201).json({ document: getDocument(id) });
});

app.patch("/api/documents/:documentId", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const documentId = Number(req.params.documentId);
  const document = getOwnedDocumentOrThrow(authReq.user.id, documentId);
  const body = z
    .object({
      recoverableIva: z.boolean().nullable(),
      status: z.enum(["Pendiente", "Conciliado", "Revisar", "Excluido"]),
    })
    .parse(req.body);

  db.prepare(
    `UPDATE documents
     SET recoverable_iva = ?, status = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(body.recoverableIva === null ? null : body.recoverableIva ? 1 : 0, body.status, documentId);

  audit(authReq.user.id, document.company_id, document.period, "document.update", `Documento actualizado: ${documentId}`);
  res.json({ document: getDocument(documentId) });
});

app.delete("/api/documents/:documentId", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const documentId = Number(req.params.documentId);
  const document = getOwnedDocumentOrThrow(authReq.user.id, documentId);

  db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
  audit(authReq.user.id, document.company_id, document.period, "document.delete", `Documento eliminado: ${documentId}`);
  res.json({ ok: true });
});

app.post("/api/imports/rcv", requireAuth, upload.single("file"), (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const body = z
    .object({
      companyId: z.coerce.number(),
      period: periodSchema,
      direction: z.enum(["sale", "purchase"]),
    })
    .parse(req.body);
  getCompanyOrThrow(authReq.user.id, body.companyId);
  ensurePeriod(body.companyId, body.period);

  if (!req.file) {
    return res.status(400).json({ error: "Sube un archivo CSV." });
  }

  const text = decodeCsv(req.file.buffer);
  const records = parseCsv(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    bom: true,
    trim: true,
  }) as Record<string, string>[];

  const importHash = sha256(req.file.buffer);
  const importResult = db
    .prepare(
      `INSERT INTO imports (company_id, period, direction, original_filename, file_hash, total_rows)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(body.companyId, body.period, body.direction, req.file.originalname, importHash, records.length);

  const importId = Number(importResult.lastInsertRowid);
  let imported = 0;
  let skipped = 0;

  const tx = db.transaction((rows: Record<string, string>[]) => {
    for (const row of rows) {
      const parsed = parseRcvRow(row, body.direction);
      if (!parsed) {
        skipped += 1;
        continue;
      }

      const id = insertDocument({
        companyId: body.companyId,
        period: body.period,
        source: "rcv_csv",
        direction: body.direction,
        documentType: parsed.documentType,
        folio: parsed.folio,
        counterpartRut: parsed.counterpartRut,
        counterpartName: parsed.counterpartName,
        issueDate: parsed.issueDate,
        netAmount: parsed.netAmount,
        exemptAmount: parsed.exemptAmount,
        ivaAmount: parsed.ivaAmount,
        totalAmount: parsed.totalAmount,
        recoverableIva: body.direction === "purchase" ? parsed.ivaAmount > 0 : null,
        status: "Pendiente",
        raw: row,
      });

      if (id === 0) {
        skipped += 1;
      } else {
        imported += 1;
      }
    }
  });
  tx(records);

  db.prepare("UPDATE imports SET imported_rows = ?, skipped_rows = ? WHERE id = ?").run(imported, skipped, importId);
  audit(
    authReq.user.id,
    body.companyId,
    body.period,
    "import.rcv",
    `Importacion RCV ${body.direction}: ${imported} filas, ${skipped} omitidas`,
    { file: req.file.originalname, fileHash: importHash },
  );

  res.status(201).json({ import: { id: importId, imported, skipped, totalRows: records.length } });
});

app.get("/api/dashboard", requireAuth, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const companyId = z.coerce.number().parse(req.query.companyId);
  const period = periodSchema.parse(req.query.period);
  const company = getCompanyOrThrow(authReq.user.id, companyId);
  const periodId = ensurePeriod(companyId, period);
  const periodRow = getPeriod(periodId);
  const documents = getDocuments(companyId, period);
  const summary = calculateSummary(documents, company.ppmRate, periodRow.previousCredit, periodRow.withholdings);
  const documentRows = buildDocumentRows(documents);
  const auditTrail = getAuditTrail(companyId, period);

  res.json({
    company,
    period: periodRow,
    summary,
    documentRows,
    monthlySteps: buildMonthlySteps(documents, summary),
    validationItems: buildValidationItems(documents),
    annualMilestones: buildAnnualMilestones(companyId, period),
    auditTrail,
    alerts: buildAlerts(documents, summary),
  });
});

const distDir = path.join(projectRoot, "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ error: "Datos invalidos.", details: error.flatten() });
  }

  if (error instanceof AppError) {
    return res.status(error.status).json({ error: error.message });
  }

  console.error(error);
  res.status(500).json({ error: "Error interno del servidor." });
});

app.listen(port, () => {
  console.log(`App Auditor API escuchando en http://127.0.0.1:${port}`);
});

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      rut TEXT NOT NULL,
      regime TEXT NOT NULL,
      ppm_rate REAL NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS periods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      previous_credit INTEGER NOT NULL DEFAULT 0,
      withholdings INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(company_id, period)
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      source TEXT NOT NULL,
      direction TEXT NOT NULL,
      document_type TEXT NOT NULL,
      folio TEXT,
      counterpart_rut TEXT,
      counterpart_name TEXT,
      issue_date TEXT,
      net_amount INTEGER NOT NULL DEFAULT 0,
      exempt_amount INTEGER NOT NULL DEFAULT 0,
      iva_amount INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL DEFAULT 0,
      recoverable_iva INTEGER,
      status TEXT NOT NULL DEFAULT 'Pendiente',
      document_hash TEXT NOT NULL,
      raw_json TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(company_id, document_hash)
    );

    CREATE TABLE IF NOT EXISTS imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      direction TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      total_rows INTEGER NOT NULL DEFAULT 0,
      imported_rows INTEGER NOT NULL DEFAULT 0,
      skipped_rows INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      period TEXT,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_documents_company_period ON documents(company_id, period);
    CREATE INDEX IF NOT EXISTS idx_audit_company_period ON audit_events(company_id, period);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[sessionCookie];
  if (!token) {
    return res.status(401).json({ error: "No autenticado." });
  }

  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT sessions.user_id AS userId, sessions.expires_at AS expiresAt, users.email, users.name
       FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`,
    )
    .get(tokenHash) as { userId: number; expiresAt: string; email: string; name: string } | undefined;

  if (!session || new Date(session.expiresAt).getTime() < Date.now()) {
    if (session) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    res.clearCookie(sessionCookie);
    return res.status(401).json({ error: "Sesion expirada." });
  }

  (req as AuthenticatedRequest).user = {
    id: session.userId,
    email: session.email,
    name: session.name,
  };
  next();
}

function createSession(res: Response, userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();

  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash, userId, expiresAt);
  res.cookie(sessionCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 14,
    path: "/",
  });
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function sha256(input: string | Buffer) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function countUsers() {
  return Number((db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count);
}

function canRegister() {
  return countUsers() === 0 || process.env.ALLOW_REGISTRATION === "true";
}

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Periodo debe tener formato YYYY-MM");

const documentInputSchema = z.object({
  companyId: z.coerce.number(),
  period: periodSchema,
  direction: z.enum(["sale", "purchase"]),
  documentType: z.string().trim().min(1).max(80),
  folio: z.string().trim().max(80).optional(),
  counterpartRut: z.string().trim().max(30).optional(),
  counterpartName: z.string().trim().max(180).optional(),
  issueDate: z.string().trim().max(20).optional(),
  netAmount: z.coerce.number().int().default(0),
  exemptAmount: z.coerce.number().int().default(0),
  ivaAmount: z.coerce.number().int().default(0),
  totalAmount: z.coerce.number().int().default(0),
  recoverableIva: z.boolean().nullable().default(true),
  status: z.enum(["Pendiente", "Conciliado", "Revisar", "Excluido"]).default("Pendiente"),
});

function getCompanyOrThrow(userId: number, companyId: number) {
  const company = db
    .prepare(
      `SELECT id, name, rut, regime, ppm_rate AS ppmRate, created_at AS createdAt, updated_at AS updatedAt
       FROM companies
       WHERE id = ? AND user_id = ?`,
    )
    .get(companyId, userId) as
    | { id: number; name: string; rut: string; regime: string; ppmRate: number; createdAt: string; updatedAt: string }
    | undefined;

  if (!company) throw new AppError(404, "Empresa no encontrada.");
  return company;
}

function getOwnedPeriodOrThrow(userId: number, periodId: number) {
  const row = db
    .prepare(
      `SELECT periods.*, companies.user_id
       FROM periods
       JOIN companies ON companies.id = periods.company_id
       WHERE periods.id = ? AND companies.user_id = ?`,
    )
    .get(periodId, userId) as ({ company_id: number; period: string } & Record<string, unknown>) | undefined;

  if (!row) throw new AppError(404, "Periodo no encontrado.");
  return row;
}

function getOwnedDocumentOrThrow(userId: number, documentId: number) {
  const row = db
    .prepare(
      `SELECT documents.*
       FROM documents
       JOIN companies ON companies.id = documents.company_id
       WHERE documents.id = ? AND companies.user_id = ?`,
    )
    .get(documentId, userId) as DocumentRow | undefined;

  if (!row) throw new AppError(404, "Documento no encontrado.");
  return row;
}

function getPeriod(periodId: number) {
  const period = db
    .prepare(
      `SELECT id, company_id AS companyId, period, due_date AS dueDate, status,
              previous_credit AS previousCredit, withholdings, notes,
              created_at AS createdAt, updated_at AS updatedAt
       FROM periods
       WHERE id = ?`,
    )
    .get(periodId) as PeriodDto | undefined;

  if (!period) throw new AppError(404, "Periodo no encontrado.");
  return period;
}

function ensurePeriod(companyId: number, period: string, dueDate = defaultDueDate(period)) {
  const existing = db.prepare("SELECT id FROM periods WHERE company_id = ? AND period = ?").get(companyId, period) as
    | { id: number }
    | undefined;
  if (existing) return existing.id;

  const result = db
    .prepare("INSERT INTO periods (company_id, period, due_date) VALUES (?, ?, ?)")
    .run(companyId, period, dueDate);
  return Number(result.lastInsertRowid);
}

function defaultDueDate(period: string) {
  const [year, month] = period.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 20));
  return date.toISOString().slice(0, 10);
}

function insertDocument(input: {
  companyId: number;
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
  recoverableIva: boolean | null;
  status: string;
  raw: unknown;
}) {
  const documentHash = sha256(
    JSON.stringify({
      companyId: input.companyId,
      period: input.period,
      direction: input.direction,
      documentType: input.documentType,
      folio: input.folio,
      counterpartRut: input.counterpartRut,
      issueDate: input.issueDate,
      totalAmount: input.totalAmount,
    }),
  );

  const result = db
    .prepare(
      `INSERT OR IGNORE INTO documents (
        company_id, period, source, direction, document_type, folio, counterpart_rut,
        counterpart_name, issue_date, net_amount, exempt_amount, iva_amount, total_amount,
        recoverable_iva, status, document_hash, raw_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.companyId,
      input.period,
      input.source,
      input.direction,
      input.documentType,
      input.folio,
      input.counterpartRut,
      input.counterpartName,
      input.issueDate,
      input.netAmount,
      input.exemptAmount,
      input.ivaAmount,
      input.totalAmount,
      input.recoverableIva === null ? null : input.recoverableIva ? 1 : 0,
      input.status,
      documentHash,
      JSON.stringify(input.raw),
    );

  return Number(result.lastInsertRowid || 0);
}

function getDocument(documentId: number) {
  return db
    .prepare(
      `SELECT id, period, source, direction, document_type AS documentType, folio,
              counterpart_rut AS counterpartRut, counterpart_name AS counterpartName,
              issue_date AS issueDate, net_amount AS netAmount, exempt_amount AS exemptAmount,
              iva_amount AS ivaAmount, total_amount AS totalAmount, recoverable_iva AS recoverableIva,
              status, created_at AS createdAt, updated_at AS updatedAt
       FROM documents
       WHERE id = ?`,
    )
    .get(documentId);
}

function getDocuments(companyId: number, period: string) {
  return db
    .prepare("SELECT * FROM documents WHERE company_id = ? AND period = ? ORDER BY issue_date DESC, id DESC")
    .all(companyId, period) as DocumentRow[];
}

function calculateSummary(documents: DocumentRow[], ppmRate: number, previousCredit: number, withholdings: number) {
  const sales = documents.filter((doc) => doc.direction === "sale");
  const purchases = documents.filter((doc) => doc.direction === "purchase");
  const taxableSales = sum(sales, "net_amount");
  const exemptSales = sum(sales, "exempt_amount");
  const debitVat = sum(sales, "iva_amount");
  const netPurchases = sum(purchases, "net_amount");
  const creditVat = purchases
    .filter((doc) => doc.recoverable_iva === 1 && doc.status !== "Excluido")
    .reduce((total, doc) => total + doc.iva_amount, 0);
  const nonRecoverable = purchases
    .filter((doc) => doc.recoverable_iva === 0 || doc.status === "Excluido")
    .reduce((total, doc) => total + doc.net_amount, 0);
  const ppm = Math.round((taxableSales * ppmRate) / 100);
  const balance = debitVat - creditVat - previousCredit + ppm + withholdings;

  return {
    taxableSales,
    exemptSales,
    netPurchases,
    nonRecoverable,
    debitVat,
    creditVat,
    previousCredit,
    ppm,
    ppmRate,
    withholdings,
    payable: Math.max(balance, 0),
    nextCredit: Math.max(balance * -1, 0),
    documentsCount: documents.length,
    salesCount: sales.length,
    purchasesCount: purchases.length,
  };
}

function buildDocumentRows(documents: DocumentRow[]) {
  const buckets = new Map<string, { kind: string; count: number; net: number; iva: number; status: string }>();

  for (const doc of documents) {
    const key = `${doc.direction}:${doc.document_type}:${doc.status}`;
    const kindPrefix = doc.direction === "sale" ? "Venta" : "Compra";
    const bucket = buckets.get(key) || {
      kind: `${kindPrefix} - ${doc.document_type}`,
      count: 0,
      net: 0,
      iva: 0,
      status: doc.status,
    };
    bucket.count += 1;
    bucket.net += doc.net_amount;
    bucket.iva += doc.iva_amount;
    buckets.set(key, bucket);
  }

  return Array.from(buckets.values()).sort((a, b) => a.kind.localeCompare(b.kind));
}

function buildMonthlySteps(documents: DocumentRow[], summary: ReturnType<typeof calculateSummary>) {
  const hasDocuments = documents.length > 0;
  const pending = documents.filter((doc) => doc.status === "Pendiente").length;
  const purchasesPending = documents.filter((doc) => doc.direction === "purchase" && doc.status === "Pendiente").length;

  return [
    {
      title: "Importar RCV",
      detail: hasDocuments ? `${documents.length} documentos cargados para el periodo.` : "Carga archivos CSV del RCV o documentos manuales.",
      owner: "Sistema",
      state: hasDocuments ? "done" : "active",
    },
    {
      title: "Conciliar documentos",
      detail: pending === 0 ? "No hay documentos pendientes." : `${pending} documentos requieren revision.`,
      owner: "Usuario",
      state: !hasDocuments ? "pending" : pending === 0 ? "done" : "active",
    },
    {
      title: "Validar credito fiscal",
      detail: purchasesPending === 0 ? "Compras clasificadas para credito fiscal." : `${purchasesPending} compras por clasificar.`,
      owner: "Usuario",
      state: !hasDocuments ? "pending" : purchasesPending === 0 ? "done" : "active",
    },
    {
      title: "Preparar F29",
      detail:
        summary.nextCredit > 0
          ? "El periodo genera remanente estimado."
          : `Pago estimado calculado con ${summary.documentsCount} documentos.`,
      owner: "Sistema",
      state: hasDocuments && pending === 0 ? "done" : "pending",
    },
    {
      title: "Revisar F50",
      detail: summary.withholdings > 0 ? "Hay retenciones informadas para revisar." : "Sin retenciones registradas en el periodo.",
      owner: "Sistema",
      state: summary.withholdings > 0 ? "active" : "pending",
    },
    {
      title: "Cerrar respaldo",
      detail: "Guardar acuses, comprobantes y decision final antes de declarar.",
      owner: "Usuario",
      state: hasDocuments && pending === 0 ? "active" : "pending",
    },
  ];
}

function buildValidationItems(documents: DocumentRow[]) {
  const hasSales = documents.some((doc) => doc.direction === "sale");
  const purchases = documents.filter((doc) => doc.direction === "purchase");
  const unclassifiedPurchases = purchases.filter((doc) => doc.status === "Pendiente").length;
  const reviewDocs = documents.filter((doc) => doc.status === "Revisar").length;

  return [
    {
      label: "Ventas afectas y exentas revisadas",
      description: hasSales ? "Existen ventas cargadas para el periodo." : "Aun no hay ventas cargadas.",
      checked: hasSales,
    },
    {
      label: "Compras con derecho a credito marcadas",
      description:
        unclassifiedPurchases === 0 ? "No hay compras pendientes de clasificacion." : `${unclassifiedPurchases} compras siguen pendientes.`,
      checked: purchases.length > 0 && unclassifiedPurchases === 0,
    },
    {
      label: "PPM y retenciones confirmadas",
      description: "La tasa de PPM y retenciones deben validarse contra tu regimen y registros.",
      checked: false,
    },
    {
      label: "Sin diferencias criticas con RCV",
      description: reviewDocs === 0 ? "Sin documentos marcados para revisar." : `${reviewDocs} documentos marcados para revisar.`,
      checked: reviewDocs === 0 && documents.length > 0,
    },
  ];
}

function buildAnnualMilestones(companyId: number, period: string) {
  const year = period.slice(0, 4);
  const periods = db
    .prepare("SELECT status FROM periods WHERE company_id = ? AND period LIKE ?")
    .all(companyId, `${year}-%`) as { status: string }[];
  const closed = periods.filter((row) => row.status === "closed").length;
  const withData = Number(
    (db
      .prepare("SELECT COUNT(DISTINCT period) AS count FROM documents WHERE company_id = ? AND period LIKE ?")
      .get(companyId, `${year}-%`) as { count: number }).count,
  );

  return [
    {
      name: "Cierre mensual completo",
      detail: "F29/F50 y respaldos cerrados para todos los meses del ano comercial.",
      progress: Math.round((closed / 12) * 100),
    },
    {
      name: "Meses con datos cargados",
      detail: "Periodos con ventas o compras disponibles para consolidar renta.",
      progress: Math.round((withData / 12) * 100),
    },
    {
      name: "Borrador F22",
      detail: "Consolidar base imponible, creditos, pagos provisionales y regimen.",
      progress: closed === 12 ? 65 : Math.min(40, Math.round((closed / 12) * 40)),
    },
    {
      name: "Carpeta tributaria",
      detail: "Guardar comprobantes, certificados, balances y acuses del SII.",
      progress: Math.min(80, Math.round((withData / 12) * 50)),
    },
  ];
}

function buildAlerts(documents: DocumentRow[], summary: ReturnType<typeof calculateSummary>) {
  const alerts = [];
  const pendingPurchases = documents.filter((doc) => doc.direction === "purchase" && doc.status === "Pendiente").length;
  const reviewDocs = documents.filter((doc) => doc.status === "Revisar").length;

  if (documents.length === 0) {
    alerts.push({ title: "Sin documentos cargados", detail: "Importa RCV o agrega documentos manuales para calcular." });
  }
  if (pendingPurchases > 0) {
    alerts.push({
      title: "Credito fiscal incompleto",
      detail: `${pendingPurchases} compras deben clasificarse antes de cerrar el borrador.`,
    });
  }
  if (summary.withholdings > 0) {
    alerts.push({
      title: "Posible F50",
      detail: "Hay retenciones informadas que requieren revision antes del vencimiento.",
    });
  }
  if (reviewDocs > 0) {
    alerts.push({
      title: "Documentos en revision",
      detail: `${reviewDocs} documentos estan marcados para revisar.`,
    });
  }

  return alerts;
}

function getAuditTrail(companyId: number, period: string) {
  const rows = db
    .prepare(
      `SELECT detail, created_at AS createdAt
       FROM audit_events
       WHERE company_id = ? AND (period = ? OR period IS NULL)
       ORDER BY id DESC
       LIMIT 8`,
    )
    .all(companyId, period) as { detail: string; createdAt: string }[];

  return rows.map((row) => `${row.detail} (${row.createdAt.slice(0, 16).replace("T", " ")})`);
}

function audit(userId: number | null, companyId: number | null, period: string | null, action: string, detail: string, metadata?: unknown) {
  db.prepare(
    `INSERT INTO audit_events (user_id, company_id, period, action, detail, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(userId, companyId, period, action, detail, metadata ? JSON.stringify(metadata) : null);
}

function parseRcvRow(row: Record<string, string>, direction: Direction) {
  const documentType = getField(row, ["Tipo Doc", "Tipo Docto", "Tipo Documento", "Tipo DTE", "Tipo"]) || "DTE";
  const folio = getField(row, ["Folio", "Nro Documento", "Numero Documento", "Numero", "Nro. Documento"]);
  const counterpartRut =
    getField(row, [
      direction === "purchase" ? "Rut Proveedor" : "Rut Cliente",
      "RUT Contraparte",
      "RUT Receptor",
      "RUT Emisor",
      "Rut",
    ]) || null;
  const counterpartName =
    getField(row, [
      direction === "purchase" ? "Razon Social Proveedor" : "Razon Social Cliente",
      "Razon Social",
      "Nombre",
      "Proveedor",
      "Cliente",
    ]) || null;
  const issueDate = normalizeDate(getField(row, ["Fecha Docto", "Fecha Documento", "Fecha Emision", "Fecha"]));
  const netAmount = parseMoney(getField(row, ["Monto Neto", "Neto", "Monto Neto Linea"]));
  const exemptAmount = parseMoney(getField(row, ["Monto Exento", "Monto Exento o No Gravado", "Exento"]));
  const ivaAmount = parseMoney(getField(row, ["Monto IVA Recuperable", "IVA Recuperable", "Monto IVA", "IVA"]));
  const totalAmount =
    parseMoney(getField(row, ["Monto Total", "Total", "Monto Total Documento"])) || netAmount + exemptAmount + ivaAmount;

  if (!folio && totalAmount === 0 && netAmount === 0 && ivaAmount === 0) {
    return null;
  }

  return {
    documentType,
    folio,
    counterpartRut,
    counterpartName,
    issueDate,
    netAmount,
    exemptAmount,
    ivaAmount,
    totalAmount,
  };
}

function getField(row: Record<string, string>, names: string[]) {
  const lookup = new Map<string, string>();
  for (const [key, value] of Object.entries(row)) {
    lookup.set(normalizeHeader(key), value);
  }

  for (const name of names) {
    const value = lookup.get(normalizeHeader(name));
    if (value !== undefined && String(value).trim() !== "") {
      return String(value).trim();
    }
  }

  return "";
}

function normalizeHeader(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseMoney(value: string | undefined) {
  if (!value) return 0;
  const clean = value
    .replace(/\$/g, "")
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(/,/g, ".")
    .replace(/[^\d.-]/g, "");
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function normalizeDate(value: string | undefined) {
  if (!value) return null;
  const trimmed = value.trim();
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, day, month, year] = dmy;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const ymd = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymd) {
    const [, year, month, day] = ymd;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return trimmed.slice(0, 20);
}

function decodeCsv(buffer: Buffer) {
  const utf8 = buffer.toString("utf8");
  if (utf8.includes("\uFFFD")) {
    return buffer.toString("latin1");
  }
  return utf8;
}

function sum(rows: DocumentRow[], key: "net_amount" | "exempt_amount" | "iva_amount" | "total_amount") {
  return rows.reduce((total, row) => total + row[key], 0);
}

function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
