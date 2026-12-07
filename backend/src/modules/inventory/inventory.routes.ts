import { Router } from 'express';
import { z } from 'zod';
import { scopeToProjects } from '../../auth/access';
import { actorOf, allow } from '../../auth/middleware';
import { notFound } from '../../common/http-error';
import { objectId } from '../../common/ids';
import { findPage, listQuery, searchRegex, sortSpec } from '../../common/list-query';
import { validate } from '../../common/validate';
import { logActivity } from '../activity/activity.service';
import { cancelRequest, consumeRequest, createRequest, adjustStock } from './inventory.service';
import { MATERIAL_CATEGORIES, Material, withAvailable } from './material.model';
import { MaterialRequest, REQUEST_STATUSES } from './material-request.model';
import { StockMovement } from './stock-movement.model';

export const materialRoutes = Router();
export const requestRoutes = Router();

// ---------------------------------------------------------------- materials

const materialQuery = listQuery.extend({
  category: z.enum(MATERIAL_CATEGORIES).optional(),
  lowStock: z.enum(['true', 'false']).optional(),
});

materialRoutes.get('/', allow('material:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = materialQuery.parse(req.query);
  const filter: Record<string, unknown> = { orgId: actor.orgId };
  if (q.category) filter.category = q.category;
  if (q.lowStock === 'true') {
    filter.$expr = { $lte: [{ $subtract: ['$quantity', '$reserved'] }, '$reorderLevel'] };
  }
  const rx = searchRegex(q.q);
  if (rx) filter.$or = [{ name: rx }, { sku: rx }];

  const page = await findPage(Material, filter, {
    page: q.page,
    limit: q.limit,
    sort: sortSpec(q.sort, ['name', 'sku', 'quantity', 'reserved', 'unitCost', 'updatedAt'], 'name'),
  });
  res.json({ ...page, data: page.data.map(withAvailable) });
});

const materialBody = z.object({
  sku: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  category: z.enum(MATERIAL_CATEGORIES),
  unit: z.string().trim().min(1).max(20),
  unitCost: z.coerce.number().min(0),
  quantity: z.coerce.number().int().min(0).default(0),
  reorderLevel: z.coerce.number().int().min(0).default(0),
});

materialRoutes.post('/', allow('material:manage'), validate(materialBody), async (req, res) => {
  const actor = actorOf(req);
  const body = req.body as z.infer<typeof materialBody>;
  const material = await Material.create({ ...body, orgId: actor.orgId, reserved: 0 });
  if (body.quantity > 0) {
    await StockMovement.create({
      orgId: actor.orgId,
      materialId: material._id,
      type: 'receipt',
      quantity: body.quantity,
      quantityAfter: body.quantity,
      reservedAfter: 0,
      reason: 'Opening stock',
      actorId: actor.id,
    });
  }
  await logActivity(actor, {
    action: 'material.created',
    resourceType: 'material',
    resourceId: material._id,
    summary: `added ${material.name} to inventory`,
  });
  res.status(201).json(withAvailable(material.toObject()));
});

// quantity and reserved are deliberately not editable here: they only change through
// adjustments and requests, so every unit is accounted for in the ledger.
const materialPatch = materialBody.pick({ name: true, category: true, unit: true, unitCost: true, reorderLevel: true }).partial();

materialRoutes.patch('/:id', allow('material:manage'), validate(materialPatch), async (req, res) => {
  const actor = actorOf(req);
  const material = await Material.findOneAndUpdate(
    { _id: objectId.parse(req.params.id), orgId: actor.orgId },
    { $set: req.body },
    { new: true, runValidators: true },
  ).lean();
  if (!material) throw notFound('Material not found');
  res.json(withAvailable(material));
});

const adjustBody = z.object({
  delta: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Change must not be zero'),
  reason: z.string().trim().min(3, 'Give a short reason').max(200),
});

materialRoutes.post('/:id/adjust', allow('material:manage'), validate(adjustBody), async (req, res) => {
  const { delta, reason } = req.body as z.infer<typeof adjustBody>;
  res.json(await adjustStock(actorOf(req), objectId.parse(req.params.id), delta, reason));
});

materialRoutes.get('/:id/movements', allow('material:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = listQuery.parse(req.query);
  const materialId = objectId.parse(req.params.id);
  if (!(await Material.exists({ _id: materialId, orgId: actor.orgId }))) throw notFound('Material not found');
  res.json(
    await findPage(
      StockMovement,
      { orgId: actor.orgId, materialId },
      {
        page: q.page,
        limit: q.limit,
        sort: { createdAt: -1, _id: -1 },
        populate: [
          { path: 'actorId', select: 'name' },
          { path: 'projectId', select: 'name code' },
        ],
      },
    ),
  );
});

// ---------------------------------------------------------------- requests

const requestQuery = listQuery.extend({
  status: z.enum(REQUEST_STATUSES).optional(),
  projectId: objectId.optional(),
  materialId: objectId.optional(),
  mine: z.enum(['true', 'false']).optional(),
});

requestRoutes.get('/', allow('material:read'), async (req, res) => {
  const actor = actorOf(req);
  const q = requestQuery.parse(req.query);
  const base: Record<string, unknown> = {};
  if (q.status) base.status = q.status;
  if (q.materialId) base.materialId = q.materialId;
  if (q.mine === 'true') base.requestedBy = actor.id;
  const filter = await scopeToProjects(actor, base, q.projectId);

  res.json(
    await findPage(MaterialRequest, filter, {
      page: q.page,
      limit: q.limit,
      sort: sortSpec(q.sort, ['createdAt', 'quantity', 'neededBy', 'status'], '-createdAt'),
      populate: [
        { path: 'materialId', select: 'name unit sku' },
        { path: 'projectId', select: 'name code' },
        { path: 'requestedBy', select: 'name' },
      ],
    }),
  );
});

const requestBody = z.object({
  projectId: objectId,
  materialId: objectId,
  quantity: z.coerce.number().int().positive(),
  neededBy: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
  clientRequestId: z.string().uuid().optional(),
});

requestRoutes.post('/', allow('material:request'), validate(requestBody), async (req, res) => {
  const { request, duplicate } = await createRequest(actorOf(req), req.body as z.infer<typeof requestBody>);
  res.status(duplicate ? 200 : 201).json(request);
});

requestRoutes.post('/:id/cancel', allow('material:request'), async (req, res) => {
  res.json(await cancelRequest(actorOf(req), objectId.parse(req.params.id)));
});

const consumeBody = z.object({ quantity: z.coerce.number().int().positive() });

requestRoutes.post('/:id/consume', allow('material:consume'), validate(consumeBody), async (req, res) => {
  res.json(await consumeRequest(actorOf(req), objectId.parse(req.params.id), req.body.quantity));
});
