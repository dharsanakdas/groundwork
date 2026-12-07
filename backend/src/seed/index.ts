/* eslint-disable no-console */
import bcrypt from 'bcryptjs';
import mongoose, { type Types } from 'mongoose';
import type { Actor, Role } from '../auth/roles';
import { connectDb } from '../config/db';
import '../app'; // registers every model
import { Approval } from '../modules/approvals/approval.model';
import { decide } from '../modules/approvals/decide';
import { Assignment } from '../modules/contractors/assignment.model';
import { Contractor } from '../modules/contractors/contractor.model';
import { markInvoicePaid, submitInvoice } from '../modules/contractors/invoice.service';
import { Expense } from '../modules/expenses/expense.model';
import { consumeRequest, createRequest } from '../modules/inventory/inventory.service';
import { Material } from '../modules/inventory/material.model';
import { MaterialRequest } from '../modules/inventory/material-request.model';
import { StockMovement } from '../modules/inventory/stock-movement.model';
import { Organization } from '../modules/organizations/organization.model';
import { Milestone } from '../modules/projects/milestone.model';
import { submitMilestone } from '../modules/projects/milestone.service';
import { Project } from '../modules/projects/project.model';
import { Task } from '../modules/tasks/task.model';
import { User } from '../modules/users/user.model';
import {
  CONTRACTOR_COMPANIES,
  DEMO_PASSWORD,
  EXPENSE_LINES,
  MATERIALS,
  MILESTONES,
  ORGS,
  PHASES,
  TASKS_BY_PHASE,
  rng,
} from './data';

const r = rng(2026);
const DAY = 24 * 60 * 60 * 1000;
const now = new Date();

const monthsFromNow = (m: number) => new Date(now.getFullYear(), now.getMonth() + m, Math.min(now.getDate(), 28));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

type UserRow = { _id: Types.ObjectId; name: string; email: string; role: string; contractorId?: Types.ObjectId | null };

function asActor(user: UserRow, orgId: string): Actor {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role as Role,
    orgId,
    contractorId: user.contractorId ? String(user.contractorId) : null,
  };
}

async function resetDatabase() {
  await mongoose.connection.dropDatabase();
  // build indexes up front; the unique ones matter for the idempotency checks
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

async function seedOrganization(orgIndex: number, passwordHash: string) {
  const spec = ORGS[orgIndex];
  const org = await Organization.create({ name: spec.name, slug: spec.slug, city: spec.city });
  const orgId = String(org._id);
  const domain = `${spec.slug}.example`;

  const createUser = (name: string, role: string, email: string, title: string, contractorId?: Types.ObjectId) =>
    User.create({ orgId, name, email, passwordHash, role, title, contractorId: contractorId ?? null });

  const admin = await createUser(spec.staff.admin, 'org_admin', `admin@${domain}`, 'Head of Operations');
  const pms = await Promise.all(
    spec.staff.pms.map((name, i) => createUser(name, 'project_manager', `pm${i + 1}@${domain}`, 'Project Manager')),
  );
  const engineers = await Promise.all(
    spec.staff.engineers.map((name, i) => createUser(name, 'site_engineer', `engineer${i + 1}@${domain}`, 'Site Engineer')),
  );

  // ---- contractors: 7 per org, the first 3 get a portal login
  const contractors = [];
  const contractorUsers: UserRow[] = [];
  for (const [i, [companyName, trade, contactName]] of CONTRACTOR_COMPANIES.slice(orgIndex * 7, orgIndex * 7 + 7).entries()) {
    const contractor = await Contractor.create({
      orgId,
      companyName,
      contactName,
      trade,
      email: `${slug(companyName)}@vendors.example`,
      phone: `+91 9${r.int(100_000_000, 999_999_999)}`,
      licenseNo: `LIC-${spec.slug.slice(0, 3).toUpperCase()}-${2400 + i}`,
      rating: Math.round((3.2 + r.next() * 1.8) * 10) / 10,
    });
    if (i < 3) {
      const user = await createUser(contactName, 'contractor', `contractor${i + 1}@${domain}`, companyName, contractor._id);
      contractor.userId = user._id;
      await contractor.save();
      contractorUsers.push(user);
    }
    contractors.push(contractor);
  }

  // ---- inventory: 18 materials per org with opening stock
  const materials = await Material.insertMany(
    MATERIALS.map(([sku, name, category, unit, unitCost, min, max, reorderLevel]) => ({
      orgId,
      sku,
      name,
      category,
      unit,
      unitCost,
      quantity: r.int(min, max),
      reserved: 0,
      reorderLevel,
    })),
  );
  await StockMovement.insertMany(
    materials.map((m) => ({
      orgId,
      materialId: m._id,
      type: 'receipt',
      quantity: m.quantity,
      quantityAfter: m.quantity,
      reservedAfter: 0,
      reason: 'Opening stock',
      actorId: admin._id,
    })),
  );

  // ---- projects, phases, tasks, milestones, assignments, expenses
  const projectContexts = [];
  for (const [pIndex, p] of spec.projects.entries()) {
    const pm = pms[pIndex % pms.length];
    const teamEngineers = [engineers[pIndex % 3], engineers[(pIndex + 1) % 3]];
    const start = monthsFromNow(p.months[0]);
    const end = monthsFromNow(p.months[1]);
    const span = end.getTime() - start.getTime();
    const elapsed = Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / span));
    const doneCount =
      p.status === 'completed' ? 12 : Math.max(0, Math.min(11, Math.round(elapsed * 12) + r.int(-1, 0)));

    const phases = PHASES.map((name, i) => {
      const doneInPhase = Math.max(0, Math.min(3, doneCount - i * 3));
      return {
        name,
        order: i,
        startDate: new Date(start.getTime() + (span * i) / 4),
        endDate: new Date(start.getTime() + (span * (i + 1)) / 4),
        status: doneInPhase === 3 ? 'completed' : doneInPhase > 0 || doneCount === i * 3 ? 'in_progress' : 'not_started',
      };
    });
    if (p.status === 'planning') phases.forEach((ph, i) => (ph.status = i === 0 ? 'in_progress' : 'not_started'));

    const project = await Project.create({
      orgId,
      code: `${spec.slug.slice(0, 2).toUpperCase()}-${101 + pIndex}`,
      name: p.name,
      description: `${p.name} at ${p.address}, ${p.city}. Managed by ${pm.name}.`,
      location: { address: p.address, city: p.city },
      budget: p.budget,
      startDate: start,
      expectedEndDate: end,
      status: p.status,
      managerId: pm._id,
      team: [pm._id, ...teamEngineers.map((e) => e._id)],
      phases,
    });

    // one contractor with a login plus one without, per project
    const loginContractor = contractors[pIndex % 3];
    const otherContractor = contractors[3 + (pIndex % 4)];
    const assignments = await Assignment.insertMany(
      [loginContractor, otherContractor].map((c, i) => ({
        orgId,
        projectId: project._id,
        contractorId: c._id,
        title: `${c.trade[0].toUpperCase()}${c.trade.slice(1)} works package ${i + 1}`,
        scope: `${c.trade} scope for ${p.name} as per tender drawings rev. C`,
        agreedCost: Math.round((p.budget * (0.04 + r.next() * 0.05)) / 1000) * 1000,
        startDate: start,
        endDate: end,
        progress: Math.round(elapsed * 80),
        progressUpdates: elapsed > 0.1 ? [{ percent: Math.round(elapsed * 80), note: 'Work progressing as per schedule' }] : [],
        status: p.status === 'completed' ? 'completed' : 'active',
      })),
    );

    // 12 phase tasks chained by dependencies, plus a recurring safety walk
    const flat = TASKS_BY_PHASE.flatMap((list, phaseIndex) => list.map(([title, priority], k) => ({ title, priority, phaseIndex, k })));
    const created: Types.ObjectId[] = [];
    for (const [idx, t] of flat.entries()) {
      const phase = project.phases[t.phaseIndex];
      const phaseSpan = phase.endDate!.getTime() - phase.startDate!.getTime();
      const status = idx < doneCount ? 'done' : idx === doneCount ? (r.next() < 0.5 ? 'in_progress' : 'review') : 'todo';
      const assignee = t.phaseIndex === 3 && idx % 2 === 0 ? contractorUsers[pIndex % 3] : teamEngineers[idx % 2];
      const task = await Task.create({
        orgId,
        projectId: project._id,
        phaseId: phase._id,
        title: t.title,
        description: `${t.title} for ${p.name}. Follow the method statement and log site photos.`,
        status,
        priority: t.priority,
        assigneeId: assignee._id,
        createdBy: pm._id,
        dueDate: new Date(phase.startDate!.getTime() + (phaseSpan * (t.k + 1)) / 3),
        dependsOn: idx === 0 ? [] : [created[idx - 1]],
        order: (idx + 1) * 1000,
        completedAt: status === 'done' ? new Date(phase.startDate!.getTime() + (phaseSpan * (t.k + 1)) / 3) : null,
        // historical tasks don't need a reminder fired on first boot
        reminderSentAt: status === 'done' ? now : null,
      });
      created.push(task._id);
    }
    await Task.create({
      orgId,
      projectId: project._id,
      title: 'Weekly safety walk-through',
      description: 'PPE check, scaffolding tags, housekeeping, first-aid kit.',
      priority: 'high',
      assigneeId: teamEngineers[0]._id,
      createdBy: pm._id,
      dueDate: new Date(now.getTime() + 3 * DAY),
      recurrence: 'weekly',
      order: 500,
    });

    // milestone per phase; older finished ones are already signed off,
    // the most recent finished one is left for the approval flow below
    const completedPhases = phases.filter((ph) => ph.status === 'completed').length;
    let toSubmit: Types.ObjectId | null = null;
    for (const [i, phase] of project.phases.entries()) {
      const finished = i < completedPhases;
      const awaitingSignOff = finished && i === completedPhases - 1 && p.status !== 'completed';
      const m = await Milestone.create({
        orgId,
        projectId: project._id,
        phaseId: phase._id,
        title: MILESTONES[i],
        dueDate: phase.endDate,
        status: finished && !awaitingSignOff ? 'approved' : 'open',
        completedAt: finished && !awaitingSignOff ? phase.endDate : undefined,
        lateNotifiedAt: now,
      });
      if (awaitingSignOff) toSubmit = m._id;
    }

    // manual spend spread over the last months to land near the target utilization
    const target = p.budget * p.spend;
    const lines = 10;
    const weights = Array.from({ length: lines }, () => 0.5 + r.next());
    const weightSum = weights.reduce((a, b) => a + b, 0);
    const spendFrom = Math.max(start.getTime(), now.getTime() - 180 * DAY);
    await Expense.insertMany(
      weights.map((w, i) => {
        const [category, description] = r.pick(EXPENSE_LINES);
        return {
          orgId,
          projectId: project._id,
          category,
          description,
          amount: Math.round((target * w) / weightSum / 100) * 100,
          incurredOn: new Date(spendFrom + ((now.getTime() - spendFrom) * (i + 0.5)) / lines),
          sourceType: 'manual',
          createdBy: pm._id,
        };
      }),
    );

    projectContexts.push({ project, pm, teamEngineers, assignments, loginContractor, toSubmit });
  }

  // ---- workflows through the real services, so approvals, holds and ledger stay consistent
  const scarce = materials.find((m) => m.sku === 'CEM-OPC53')!;
  // the scarce cement is kept untouched for the concurrent-request demo
  const requestable = materials.filter((m) => m.sku !== scarce.sku);
  let invoiceSeq = 1;

  for (const ctx of projectContexts) {
    if (ctx.project.status === 'completed') continue;
    const engineer = asActor(ctx.teamEngineers[0], orgId);

    for (let i = 0; i < 2; i++) {
      const material = await Material.findById(r.pick(requestable)._id).lean();
      if (!material) continue;
      const available = material.quantity - material.reserved;
      const quantity = Math.max(1, Math.round(available * (0.05 + r.next() * 0.1)));
      await createRequest(engineer, {
        projectId: String(ctx.project._id),
        materialId: String(material._id),
        quantity,
        neededBy: new Date(now.getTime() + r.int(3, 20) * DAY),
        note: i === 0 ? 'For next pour' : 'Running low on site',
      });
    }

    if (ctx.toSubmit) await submitMilestone(engineer, String(ctx.toSubmit), 'Checked against drawings');

    const contractorUser = contractorUsers[contractors.indexOf(ctx.loginContractor)];
    const assignment = ctx.assignments.find((a) => String(a.contractorId) === String(ctx.loginContractor._id));
    if (contractorUser && assignment) {
      for (let i = 0; i < 2; i++) {
        await submitInvoice(asActor(contractorUser, orgId), {
          assignmentId: String(assignment._id),
          number: `INV-${spec.slug.slice(0, 3).toUpperCase()}-${String(invoiceSeq++).padStart(4, '0')}`,
          amount: Math.round((assignment.agreedCost * (0.12 + r.next() * 0.12)) / 100) * 100,
          description: i === 0 ? 'Running account bill 1' : 'Running account bill 2',
        });
      }
    }
  }

  // ---- decisions: a mix of approved, rejected and still-pending items
  const adminActor = asActor(admin, orgId);
  const pending = await Approval.find({ orgId, status: 'pending' }).sort({ createdAt: 1 });
  for (const [i, approval] of pending.entries()) {
    const ctx = projectContexts.find((c) => String(c.project._id) === String(approval.projectId))!;
    const pmActor = asActor(ctx.pm, orgId);
    const pattern = i % 5;
    if (pattern === 0) continue; // leave for the demo

    if (pattern === 1) {
      await decide(pmActor, String(approval._id), 'reject', 'Quantity looks high for this stage, please revise');
      continue;
    }

    // approve through every stage (pattern 4 stops after the PM stage for multi-step chains)
    let current = await Approval.findById(approval._id).lean();
    while (current && current.status === 'pending') {
      const role = current.stages[current.currentStage].role;
      if (pattern === 4 && current.currentStage > 0) break;
      await decide(role === 'org_admin' ? adminActor : pmActor, String(current._id), 'approve', 'Looks good');
      current = await Approval.findById(approval._id).lean();
    }

    if (current?.status === 'approved' && current.type === 'material_request') {
      const req = await MaterialRequest.findById(current.resourceId).lean();
      if (req && req.quantity > 1) await consumeRequest(asActor(ctx.teamEngineers[0], orgId), String(req._id), Math.floor(req.quantity / 2));
    }
    if (current?.status === 'approved' && current.type === 'invoice' && i % 2 === 0) {
      await markInvoicePaid(adminActor, String(current.resourceId));
    }
  }

  return {
    name: spec.name,
    admin: admin.email,
    pms: pms.map((u) => u.email),
    engineers: engineers.map((u) => u.email),
    contractors: contractorUsers.map((u) => u.email),
  };
}

async function main() {
  await connectDb();
  console.log('[seed] resetting database');
  await resetDatabase();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  await User.create({
    orgId: null,
    name: 'Platform Admin',
    email: 'root@groundwork.example',
    passwordHash,
    role: 'super_admin',
    title: 'Platform Administrator',
  });

  const summary = [];
  for (let i = 0; i < ORGS.length; i++) {
    console.log(`[seed] ${ORGS[i].name}`);
    summary.push(await seedOrganization(i, passwordHash));
  }

  const counts = {
    organizations: await Organization.countDocuments(),
    users: await User.countDocuments(),
    projects: await Project.countDocuments(),
    tasks: await Task.countDocuments(),
    contractors: await Contractor.countDocuments(),
    materials: await Material.countDocuments(),
    approvals: await Approval.countDocuments(),
  };
  console.log('\n[seed] done', counts);
  console.log(`\nAll accounts use the password: ${DEMO_PASSWORD}`);
  console.log('  super admin   root@groundwork.example');
  for (const org of summary) {
    console.log(`\n  ${org.name}`);
    console.log(`    org admin   ${org.admin}`);
    console.log(`    managers    ${org.pms.join(', ')}`);
    console.log(`    engineers   ${org.engineers.join(', ')}`);
    console.log(`    contractors ${org.contractors.join(', ')}`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[seed] failed', err);
  await mongoose.disconnect();
  process.exit(1);
});
