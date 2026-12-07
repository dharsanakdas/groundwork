# Groundwork

A multi-tenant platform for construction companies to run their sites: projects split into phases and milestones, a Kanban board per site, contractors and their invoices, a central materials yard, approval chains, budgets, documents, and live updates between everyone working on the same project.

Built with Express + TypeScript, MongoDB (Mongoose), Socket.IO, and React + TypeScript (Vite). All data is fake.

**Bonus items included:** Gantt timeline, recurring tasks, configurable approval workflows, field-aware conflict resolution, and CI (GitHub Actions).

---

## Run it

You need Docker Desktop (or Docker Engine + Compose v2).

```bash
git clone https://github.com/dharsanakdas/groundwork.git && cd groundwork
cp .env.example .env                      # works as is locally; set your own JWT_SECRET anywhere else
docker compose up -d --build              # mongo (replica set), api :4000, web :5173
docker compose exec api npm run seed      # wipes the database and loads demo data
```

Open http://localhost:5173 and use one of the accounts below (the login page also has one-click buttons for them).

### Test logins

Every account uses the password **`Demo@1234`**.

| Role | Email | What to look at |
| --- | --- | --- |
| Super Admin | `root@groundwork.example` | Organizations page, switch into any org from the top bar |
| Org Admin | `admin@northbeam.example` | Everything in Northbeam Builders, second-stage invoice approvals, approval rules |
| Project Manager | `pm1@northbeam.example` | Projects they manage, approvals waiting on them |
| Site Engineer | `engineer1@northbeam.example` | Board, material requests, milestone submission |
| Site Engineer 2 | `engineer3@northbeam.example` | A second engineer on a different project, for the concurrent stock request |
| Contractor | `contractor1@northbeam.example` | "My work": own assignments, tasks, invoices only |

The other two organizations follow the same pattern: `admin@kestrel.example`, `pm2@redfern.example`, `engineer3@kestrel.example`, `contractor2@redfern.example` and so on (`pm1-2`, `engineer1-3`, `contractor1-3`).

Seeded volume: 3 organizations, 28 users, 10 projects, 130 tasks, 21 contractors, 54 materials, 43 approval requests (pending, approved, rejected and paid), plus expenses, stock movements and activity history.

### Run the tests

```bash
docker compose exec api npm test
```

Or on the host with Node 20+: `cd backend && npm install && npm test`. The tests start their own in-memory MongoDB replica set (first run downloads a mongod binary, ~100 MB), so they don't need the compose stack.

| File | Covers |
| --- | --- |
| `permissions.test.ts` | each role against routes it may and may not call, contractor field limits, super admin org selection |
| `isolation.test.ts` | org A can't read, write, approve or even detect org B's data; project-level isolation inside an org |
| `task-dependencies.test.ts` | blocked completion, cycles, cross-project links, reopening a prerequisite, recurring tasks |
| `concurrent-updates.test.ts` | two saves on the same task version, stale versions, comments don't conflict |
| `inventory.test.ts` | **two engineers requesting the same scarce stock at once**, a 14-request burst, idempotent retries, write-offs vs reservations, release on reject, issue limits |
| `approvals.test.ts` | stage order, wrong role / wrong project / self-review, simultaneous approvals, rejection comments, over-invoicing, configurable thresholds |

### See the over-allocation scenario live

With the stack running and freshly seeded:

```bash
docker compose exec api npm run race-demo
```

It signs in as two site engineers on different projects and fires both requests for 60% of the remaining "OPC Cement 53 Grade" in the same instant. One gets `201`, the other `409 Not enough ... available`, and the final numbers show `reserved <= on hand`. Each run keeps its reservation, so re-seed before running it again.

---

## Architecture

```
 React (Vite)                      Express API                                 MongoDB (replica set)
 ───────────────                   ─────────────────────────────────           ─────────────────────
 pages / features ── REST /api ──▶ authenticate ─▶ allow(permission) ─▶ route ─▶ service ─▶ models
 react-query cache                     │  (role check)        │                  │
       ▲                               │                      │   row-level checks: projectFilter(),
       │                               ▼                      │   requireProject(), contractor scoping
 socket.io-client ◀── events ─── Socket.IO server ◀── emitter (after commit)
   rooms: user:<id>, org:<id>:staff, project:<id>
```

```
backend/src
  auth/            roles + permission matrix, JWT, middleware, project access rules
  common/          errors, validation, pagination/sorting helpers
  modules/<feature>/
                   *.model.ts   schema + indexes
                   *.service.ts business rules (transactions live here)
                   *.routes.ts  HTTP layer: validate, check permission, call service
  realtime/        socket server (auth handshake, rooms, presence) and an emitter services call
  jobs/            deadline reminders
  seed/            demo data, created through the real services
frontend/src
  api/ auth/ realtime/ components/   shared plumbing and UI pieces
  features/<feature>/                api.ts + one component per file
```

### How the requirements map to code

**Multi-tenancy.** Every document carries `orgId`. A user's org comes from the database on each request, not from the token, and every query starts from it. Super admins have no org; they pick one with an `X-Org-Id` header (the org switcher in the UI). Cross-tenant ids return 404 instead of 403 so they can't be probed. Inside an org, `auth/access.ts` decides which projects a user sees: admins see all, PMs and engineers see projects they're on, contractors see projects where their company has a work assignment.

**Permissions** are enforced twice on the server: a role-level matrix (`auth/roles.ts`) at the route, and row-level rules in services (a PM can only approve for their own projects, a contractor can only move their own tasks and only change `status`). The frontend hides what you can't do, but nothing depends on that.

**Inventory and over-allocation.** Stock is held the moment a request is made, with one conditional update:

```js
Material.findOneAndUpdate(
  { _id, orgId, $expr: { $gte: [{ $subtract: ['$quantity', '$reserved'] }, qty] } },
  { $inc: { reserved: qty } },
)
```

MongoDB checks and increments atomically on the document, so two simultaneous requests for the last 60 bags can't both match. The request, the hold, the ledger line and the approval record are written in one transaction. Rejecting or cancelling releases the hold; issuing to site decrements both `quantity` and `reserved` and books the cost as a project expense. Write-offs can't go below what's reserved, which also makes negative stock impossible. A `clientRequestId` (one UUID per form) plus a partial unique index makes double-clicks and retries idempotent.

**Approvals.** One generic `Approval` record per request with ordered stages. Each organization configures its chains (Admin → Approval rules); a stage can apply only above an amount, e.g. material requests need the org admin above ₹1,00,000. The decision is a compare-and-set on `(status, currentStage)` inside a transaction together with its side effect (mark the invoice approved and record the expense, release stock, close the milestone), so a stage can't be decided twice and a failed side effect rolls the decision back. Rules: the acting role must match the current stage (even super admin can't skip), nobody reviews their own request or signs two stages of the same one, rejections need a comment. Every action is kept in `history` with actor, role, comment and time.

**Tasks and dependencies.** A task can't move to Done while any prerequisite isn't done, can't depend on itself, on another project's task, or form a cycle (checked by walking the project's dependency graph). A finished prerequisite can't be reopened while finished tasks depend on it. Recurring tasks create their next occurrence when completed.

**Real-time and conflicts.**
- Socket rooms per user, per project and for org staff. Joining a project room goes through the same `requireProject` check as the REST API.
- Board moves are optimistic: the card moves immediately and rolls back if the server refuses.
- Every task has a `version`. Saves send the version they were based on; a stale save gets `409` with the current task. The board then checks whether the other person touched the fields being changed: if not (they edited priority while you dragged), it replays your change on their version; if they did, theirs wins and you're told what happened. The task drawer offers "keep mine" or "load theirs".
- Incoming socket events are merged by version, so duplicates and out-of-order events are harmless.
- Short disconnects use Socket.IO's connection state recovery (missed events are replayed). Longer ones fall back to invalidating every cached query on reconnect, and the UI shows a reconnecting banner. Rooms are re-joined on reconnect.
- Presence: avatars of whoever else is looking at the same project.
- Comments are stored separately from tasks so a comment never conflicts with an edit.

**Search, filters, pagination.** All list endpoints share the helpers in `common/list-query.ts`: page/limit, a whitelisted sort (with `_id` as tie-breaker so pages are stable), filters, and `q`. Filters and sort live in the URL on the frontend, so filtered views can be shared. Indexes are compound and start with `orgId` (e.g. tasks `{orgId, projectId, status, order}` for the board, `{orgId, assigneeId, status}` for "my tasks", materials `{orgId, sku}` unique).

**Documents.** Uploads are checked three ways: extension whitelist, declared MIME type, and the file's first bytes (a renamed `.exe` won't start with `%PDF`). Files get random names on disk and are never served statically; downloads go through an authenticated route that applies project access, and contractors only see documents shared with them or uploaded by them.

**Notifications and audit trail.** Notifications are stored per user and pushed over the socket (assignments, comments, approvals needed/decided, invoice paid, deadlines, delayed milestones). A background job sends one reminder per task due within 24 hours. Important actions write an `Activity` entry with actor, role, action, resource and timestamp; the project Activity tab streams them live.

**Budget.** Actual spend is the sum of expenses: manual entries (labour, equipment, permits), material issued to site, and approved contractor invoices. The budget view also shows *committed* money (pending invoices + held stock) so a project heading over budget is flagged before it gets there. Over-budget projects are highlighted on the dashboard, project list and budget page.

---

## Decisions

**Chose**

- **Reserve stock when it's requested, not when it's approved.** The engineer who can't get the stock finds out immediately instead of after approval. Cost: pending requests tie up stock until approved, rejected or cancelled.
- **One atomic conditional update as the guard, a transaction around it.** `quantity - reserved >= qty` checked and incremented in a single write is what prevents over-allocation; the transaction keeps the request, ledger and approval consistent with it (hence MongoDB as a replica set).
- **Version numbers instead of locks for task edits.** Locks go stale on flaky site connections. Different-field edits merge automatically; only real collisions ask the user.
- **One approval engine for all three request types.** Same stages, history and UI; each type only adds its side effects.
- **User re-read from the database on every request.** The token holds only the user id, so deactivation and role changes apply immediately.
- **404 for other tenants' ids**, so ids can't be probed.
- **Seeder runs through the real services**, so demo data follows the same rules as the app.

**Skipped, and why**

- **Offline sync:** dropped connections are handled (optimistic UI, recovery, refetch), but writes made while fully offline aren't queued.
- **Redis:** unnecessary for one API instance. Next step for scaling out: the Socket.IO Redis adapter and cached dashboard aggregations.
- **Custom roles:** the five required roles are fixed; approval chains are configurable instead.
- **Full-text search:** case-insensitive regex after the `orgId` index narrows the scan. Fine per tenant at this size; Atlas Search at scale.
- **Cloud file storage, email/SMS, refresh tokens:** files sit on a Docker volume, notifications are in-app only, tokens last 12 hours. Each is a contained swap later.

---

## API overview

All routes are under `/api` and need `Authorization: Bearer <token>` except login. Lists accept `page`, `limit`, `q`, `sort` (e.g. `-createdAt`) plus the filters shown.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `GET /auth/me` |
| Organizations | `GET/POST /organizations` (super admin), `GET /organizations/current`, `PUT /organizations/current/approval-rules` |
| Users | `GET /users?role&active`, `POST /users`, `PATCH /users/:id` |
| Dashboard | `GET /dashboard?projectId`, `GET /dashboard/budget/:projectId` |
| Projects | `GET /projects?status&managerId`, `POST /projects`, `GET/PATCH /projects/:id`, `POST/PATCH /projects/:id/phases[/:phaseId]`, `GET/POST /projects/:id/milestones` |
| Milestones | `PATCH /milestones/:id`, `POST /milestones/:id/submit` |
| Tasks | `GET /tasks?projectId&status&priority&assigneeId&mine&overdue`, `GET /tasks/board/:projectId`, `POST /tasks`, `GET/PATCH/DELETE /tasks/:id`, `GET/POST /tasks/:id/comments` |
| Contractors | `GET /contractors?trade&status`, `POST /contractors`, `GET /contractors/me`, `GET/PATCH /contractors/:id` |
| Assignments | `GET /assignments?projectId&contractorId&status`, `POST /assignments`, `PATCH /assignments/:id`, `POST /assignments/:id/progress` |
| Invoices | `GET /invoices?status&projectId&contractorId`, `POST /invoices`, `POST /invoices/:id/pay` |
| Inventory | `GET /materials?category&lowStock`, `POST /materials`, `PATCH /materials/:id`, `POST /materials/:id/adjust`, `GET /materials/:id/movements` |
| Material requests | `GET /material-requests?status&projectId&materialId&mine`, `POST /material-requests`, `POST /material-requests/:id/cancel`, `POST /material-requests/:id/consume` |
| Approvals | `GET /approvals?status&type&projectId&actionable`, `GET /approvals/:id`, `POST /approvals/:id/approve`, `POST /approvals/:id/reject` |
| Expenses | `GET /expenses?projectId&category&from&to`, `POST /expenses` |
| Documents | `GET /documents?projectId&taskId&category`, `POST /documents` (multipart), `GET /documents/:id/download`, `DELETE /documents/:id` |
| Notifications | `GET /notifications?unread&before`, `POST /notifications/:id/read`, `POST /notifications/read-all` |
| Activity | `GET /activity?projectId&resourceType&actorId` |

Socket events (server → client): `task:created|updated|deleted`, `comment:created`, `activity:new`, `presence`, `notification:new`, `approval:updated`, `inventory:updated`, `material-request:updated`, `milestone:updated`, `assignment:updated`, `document:created`. Client → server: `project:join`, `project:leave`.

## Running without Docker

Needs Node 20+ and MongoDB running as a replica set (transactions need it). In two terminals, from the repo root:

```bash
cd backend && cp .env.example .env && npm install && npm run seed && npm run dev
```
```bash
cd frontend && npm install && npm run dev
```
