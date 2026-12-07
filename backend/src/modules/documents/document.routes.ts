import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { isManagerOf, requireProject, scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import type { Actor } from '../../auth/roles';
import { badRequest, forbidden, notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { emitToProject } from '../../realtime/emitter';
import { logActivity } from '../activity/activity.service';
import { Task } from '../tasks/task.model';
import { DOCUMENT_CATEGORIES, ProjectDocument } from './document.model';
import { removeQuietly, upload, uploadDir, verifySignature } from './upload';

const router = Router();

/** Contractors see what was shared with them plus anything they uploaded themselves. */
export const contractorVisibility = (actor: Actor) =>
  actor.role === 'contractor' ? { $or: [{ sharedWithContractors: true }, { uploadedBy: actor.id }] } : {};

const query = listQuery.extend({
  projectId: objectId.optional(),
  taskId: objectId.optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
});

router.get('/', allow('document:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = query.parse(req.query);
  const base: Record<string, unknown> = { ...contractorVisibility(actor) };
  if (q.category) base.category = q.category;
  if (q.taskId) base.taskId = q.taskId;
  const rx = searchRegex(q.q);
  if (rx) base.$and = [{ $or: [{ title: rx }, { originalName: rx }] }];
  const filter = await scopeToProjects(actor, base, q.projectId);

  res.json(
    await findPage(ProjectDocument, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['createdAt', 'title', 'size', 'category'], '-createdAt'),
      populate: [
        { path: 'uploadedBy', select: 'name role' },
        { path: 'projectId', select: 'name code' },
      ],
    }),
  );
});

const uploadBody = z.object({
  projectId: objectId,
  taskId: objectId.optional(),
  category: z.enum(DOCUMENT_CATEGORIES),
  title: z.string().trim().max(160).optional(),
  // multipart sends strings
  sharedWithContractors: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

router.post('/', allow('document:upload'), upload.single('file'), async (req, res) => {
  const actor = actorOf(req);
  const file = req.file;
  if (!file) throw badRequest('Attach a file');

  try {
    const body = uploadBody.parse(req.body);
    if (!(await verifySignature(file.path, file.originalname))) {
      throw badRequest("The file's contents don't match its type");
    }
    const project = await requireProject(actor, body.projectId);
    if (actor.role === 'contractor' && !['photo', 'invoice', 'report'].includes(body.category)) {
      throw forbidden('Contractors can upload photos, invoices and reports');
    }
    if (body.taskId && !(await Task.exists({ _id: body.taskId, projectId: project._id }))) {
      throw badRequest('Task not found on this project');
    }

    const doc = await ProjectDocument.create({
      orgId: actor.orgId,
      projectId: project._id,
      taskId: body.taskId ?? null,
      category: body.category,
      title: body.title || path.parse(file.originalname).name,
      originalName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      uploadedBy: actor.id,
      sharedWithContractors: actor.role === 'contractor' ? false : body.sharedWithContractors,
    });
    await doc.populate('uploadedBy', 'name role');

    emitToProject(project._id, 'document:created', doc.toObject());
    await logActivity(actor, {
      action: 'document.uploaded',
      resourceType: 'document',
      resourceId: doc._id,
      projectId: project._id,
      summary: `uploaded ${body.category} "${doc.title}"`,
    });
    res.status(201).json(doc.toObject());
  } catch (err) {
    await removeQuietly(file.path);
    throw err;
  }
});

async function findVisible(actor: Actor, id: string) {
  const doc = await ProjectDocument.findOne({ _id: id, orgId: actor.orgId, ...contractorVisibility(actor) });
  if (!doc) throw notFound('Document not found');
  await requireProject(actor, String(doc.projectId));
  return doc;
}

// Files are never served statically: every download goes through the same access checks.
router.get('/:id/download', allow('document:read'), async (req, res) => {
  const doc = await findVisible(actorOf(req), objectId.parse(req.params.id));
  const inline = req.query.inline === '1' && (doc.mimeType.startsWith('image/') || doc.mimeType === 'application/pdf');
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(doc.originalName)}"`,
  );
  res.sendFile(path.join(uploadDir, doc.storedName));
});

router.delete('/:id', allow('document:delete'), async (req, res) => {
  const actor = actorOf(req);
  const doc = await findVisible(actor, objectId.parse(req.params.id));
  const project = await requireProject(actor, String(doc.projectId));
  if (!isManagerOf(actor, project)) throw forbidden();
  await doc.deleteOne();
  await removeQuietly(path.join(uploadDir, doc.storedName));
  await logActivity(actor, {
    action: 'document.deleted',
    resourceType: 'document',
    resourceId: doc._id,
    projectId: doc.projectId,
    summary: `deleted "${doc.title}"`,
  });
  res.status(204).end();
});

export default router;
