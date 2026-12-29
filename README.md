<!--
  IDEORA — Project README
  GitHub renders this file with Markdown, supported HTML, and Mermaid diagrams.
  JavaScript and custom CSS are intentionally not used because GitHub sanitizes them.
-->

<div align="center">

# ✦ IDEORA

### A collaborative workspace for ideas, reviews, and project execution.

**Turn ideas into structured work — with role-aware collaboration, secure access, and clear project workflows.**

<p>
  <a href="https://github.com/Muhammad-Abdullah123/IDEORA-PROJECT-">
    <img src="https://img.shields.io/badge/Repository-IDEORA-6D5DFB?style=for-the-badge&logo=github&logoColor=white" alt="IDEORA repository" />
  </a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express-4-111111?style=for-the-badge&logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
</p>

<p>
  <a href="#-overview">Overview</a> ·
  <a href="#-capabilities">Capabilities</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-getting-started">Get started</a> ·
  <a href="#-security">Security</a>
</p>

</div>

---

## ✨ Overview

IDEORA is a role-based collaboration platform designed to organize the journey from an initial idea to a reviewed, planned, and trackable project. It brings members, reviewers, project leads, and administrators into one structured workspace.

The application combines a React and TypeScript frontend with an Express API, shared validation contracts, and server-side security services.

> **Product principle:** the right people should see the right information and have the right permissions at every stage of a project.

## 🎯 Capabilities

| Workspace area | What it supports |
|---|---|
| **Role-based workspaces** | Dedicated experiences for Admin, Member, Reviewer, and Project Lead roles. |
| **Identity & access** | Registration, sign-in, email verification, password reset, session handling, and role-aware authorization. |
| **Account governance** | Invitations, account approval workflows, and administrative role management. |
| **Idea collaboration** | Idea submission, comments, voting, review, and evaluation workflows. |
| **Project execution** | Project management, tasks, milestones, and progress-oriented collaboration. |
| **Notifications & accountability** | In-app notifications, audit logs, and security event records. |
| **File handling** | Upload validation, size limits, quarantine-aware storage, and malware scanning hooks. |
| **Additional protection** | TOTP-based MFA support, recovery codes, rate limiting, and security headers. |

<details>
<summary><strong>Explore the four main roles</strong></summary>

| Role | Primary responsibility |
|---|---|
| **Admin** | Manage platform access, account approvals, invitations, role assignments, and governance workflows. |
| **Member** | Participate in the workspace, submit ideas, collaborate, and follow project activity. |
| **Reviewer** | Review and evaluate ideas or submissions using the platform's review workflows. |
| **Project Lead** | Coordinate approved project work, tasks, milestones, and team progress. |

Permissions are enforced by backend authorization logic; hiding a frontend control alone is not an access-control boundary.

</details>

## 🧭 How IDEORA is structured

The following is a high-level view of the application's main boundaries and role-aware workflow.

```mermaid
flowchart TB
    U[Users] --> UI[React + TypeScript UI]
    UI --> API[Express API]
    API --> AUTH[Authentication & Session Layer]
    API --> RBAC[Role-Based Access Control]
    API --> VAL[Shared Zod Validation]
    AUTH --> DATA[(Application Data)]
    RBAC --> DATA
    VAL --> DATA

    subgraph Roles
      A[Admin]
      M[Member]
      R[Reviewer]
      P[Project Lead]
    end

    U --> Roles
    API --> WF[Ideas · Reviews · Projects]
    WF --> DATA
    API --> SEC[Security & Audit Services]
    SEC --> DATA
```

### Typical collaboration lifecycle

```mermaid
flowchart LR
    I[Idea submitted] --> C[Collaboration]
    C --> R[Review & evaluation]
    R --> D{Decision}
    D -->|Approved| P[Project planning]
    D -->|Needs changes| C
    P --> T[Tasks & milestones]
    T --> N[Progress & notifications]
```

## 🧰 Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Styling & interaction | Tailwind CSS 4, Framer Motion, Lucide React |
| Data visualization | Recharts |
| Backend | Node.js, Express 4 |
| Validation | Zod |
| Security | Helmet, secure token/password utilities, cookie-based sessions, RBAC |
| Email | Nodemailer (SMTP configuration) |
| AI integration | Google GenAI SDK |
| Upload handling | Multer with server-side scanning hooks |

Optional infrastructure integrations are configured through environment variables. Configure and verify each service before relying on it in a deployed environment.

## 🚀 Getting started

### Prerequisites

- Node.js (use a current LTS release compatible with the dependencies)
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/Muhammad-Abdullah123/IDEORA-PROJECT-.git
cd IDEORA-PROJECT-
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create your local environment file from the example:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Open `.env` and add the values required by the features you intend to use. Never commit real credentials.

### 4. Start the development server

```bash
npm run dev
```

Open the local URL printed in your terminal (the default port is **3000**).

### 5. Build for production

```bash
npm run build
NODE_ENV=production npm start
```

For Windows PowerShell, set the production environment for the current session before running `npm start`:

```powershell
$env:NODE_ENV = "production"
npm start
```

## ⚙️ Environment configuration

The repository includes a `.env.example` file. The main variables are:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Google Gemini API access for AI-powered features. |
| `APP_URL` | Public application URL used when generating application links. |
| `FIELD_ENCRYPTION_KEY` | Stable secret used for server-side field encryption. |
| `SESSION_SIGNING_SECRET` | Stable secret used to sign security tokens. |
| `ADMIN_PROVISIONING_TOKEN` | Secret for protected administrative provisioning. |
| `ALLOWED_ORIGINS` | Optional comma-separated CORS origin allowlist. |
| `MONGODB_URI` | Optional MongoDB connection setting, if enabled in the deployment. |
| `REDIS_URL` | Optional Redis connection setting, if enabled in the deployment. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Outbound email configuration. |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Optional ClamAV scanning service configuration. |

<details>
<summary><strong>Production secret requirements</strong></summary>

- Set `NODE_ENV=production`.
- Provide stable, independently generated values for `FIELD_ENCRYPTION_KEY` and `SESSION_SIGNING_SECRET` (at least 32 characters, as enforced by the current startup security check).
- Store secrets in your hosting provider's secret manager or environment configuration — never in source control.
- Back up application data before deploying changes to encryption, storage, or authentication.
- Do not casually rotate encryption or signing keys: plan a migration and recovery strategy first.

Generate a cryptographically random value locally with Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Run the command separately for each secret. Do not reuse the same value for both variables.

</details>

## 🛡️ Security

Security is treated as a backend responsibility, not just a frontend feature.

- **Authentication:** server-managed sessions and password verification.
- **Authorization:** role and permission checks at protected API boundaries.
- **Validation:** shared Zod schemas for request data.
- **Abuse resistance:** rate-limiting controls for sensitive flows.
- **Session protection:** secure cookie settings and signed short-lived download tokens.
- **MFA:** TOTP support and recovery-code workflows.
- **File safety:** upload limits, quarantine-aware handling, and scanning integration hooks.
- **Operational visibility:** audit logs and security event records.
- **Production configuration:** startup checks for stable encryption and signing secrets.

> Security integrations must be configured and tested in the target environment. A scanning hook without a configured antivirus engine is not equivalent to a full antivirus guarantee.

## 🧪 Quality checks

Run the checks available in the project:

```bash
npm test
npm run typecheck
npm run build
```

The current test command runs the server security core test suite. Add tests alongside new features, especially for authorization boundaries, validation failures, account recovery, and file access.

## 🗂️ Project structure

A simplified view of the codebase:

```text
IDEORA-PROJECT-/
├── src/                  # React application and shared frontend modules
│   └── shared/            # Shared types and validation contracts
├── server/                # Express services and backend modules
│   ├── db/                # Data store and persistence layer
│   ├── security/          # Authentication, RBAC, crypto, MFA, rate limits
│   └── services/          # Email and realtime services
├── server.ts              # Application bootstrap
├── package.json           # Scripts and dependencies
├── vite.config.ts         # Vite configuration
└── .env.example           # Environment variable template
```

## 🤝 Contributing

Contributions and thoughtful feedback are welcome.

1. Fork the repository.
2. Create a focused branch: `git checkout -b feature/your-change`.
3. Keep changes small and document important behavior.
4. Run `npm test`, `npm run typecheck`, and `npm run build`.
5. Open a pull request with a clear summary, screenshots for UI changes, and test results.

For security-sensitive changes, explain the threat being addressed and include regression coverage.

## 🧭 Project principles

- Clear separation between interface, API, validation, and security layers.
- Least-privilege access for every role.
- Predictable workflows with traceable decisions.
- Responsive, accessible, and maintainable user experiences.
- Honest operational status: configured services should be distinguishable from optional or preview-only integrations.

## 📄 License

No license information is specified in this repository README. Add a license file and update this section if the project owners choose to publish one.

---

<div align="center">

**IDEORA** · Ideas into action, together.

<sub>Built with React, TypeScript, and Express.</sub>

<br />

<a href="https://github.com/Muhammad-Abdullah123/IDEORA-PROJECT-">View repository</a>

</div>
