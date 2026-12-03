import { describe, expect, it } from 'vitest';
import { adminInstitutPendidikanController } from '../controllers/admin/StaffInstitutPendidikan.controller.js';
import { normalizeInstitutionName } from '../models/InstitutPendidikanModel.js';
import { healthRouter } from '../routes/health.routes.js';

function createMockResponse() {
  return {
    statusCode: 200,
    payload: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.payload = data;
      return this;
    },
    send() {
      return this;
    },
  };
}

describe('Super Admin institut pendidikan routes & controller validation', () => {
  it('registers /admin/institutions CRUD, restore, and permanent delete endpoints on healthRouter', () => {
    const layers = (healthRouter as unknown as {
      stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }>;
    }).stack;

    const paths = layers
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route!.path,
        methods: Object.keys(layer.route!.methods),
      }));

    expect(paths).toContainEqual({ path: '/admin/institutions', methods: ['get'] });
    expect(paths).toContainEqual({ path: '/admin/institutions/:id', methods: ['get'] });
    expect(paths).toContainEqual({ path: '/admin/institutions', methods: ['post'] });
    expect(paths).toContainEqual({ path: '/admin/institutions/:id', methods: ['put'] });
    expect(paths).toContainEqual({ path: '/admin/institutions/:id/restore', methods: ['post'] });
    expect(paths).toContainEqual({ path: '/admin/institutions/:id/permanent', methods: ['delete'] });
    expect(paths).toContainEqual({ path: '/admin/institutions/:id', methods: ['delete'] });
  });

  it('normalizes whitespace and NFKC characters in institution names', () => {
    expect(normalizeInstitutionName('  SMK   Negeri  1   Karawang  ')).toBe('SMK Negeri 1 Karawang');
  });

  it('rejects invalid institution payload and invalid IDs including restore & permanent delete', async () => {
    const createRes = createMockResponse();
    await adminInstitutPendidikanController.create(
      { session: { userId: '1' }, body: { name: 'A', type: 'Universitas', status: 'Aktif' } } as never,
      createRes as never,
      (() => undefined) as never,
    );
    expect(createRes.statusCode).toBe(400);
    expect((createRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_INPUT');

    const updateRes = createMockResponse();
    await adminInstitutPendidikanController.update(
      { session: { userId: '1' }, params: { id: 'abc' }, body: { name: 'SMK Test', type: 'Sekolah', status: 'Aktif' } } as never,
      updateRes as never,
      (() => undefined) as never,
    );
    expect(updateRes.statusCode).toBe(400);
    expect((updateRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');

    const deleteRes = createMockResponse();
    await adminInstitutPendidikanController.remove(
      { session: { userId: '1' }, params: { id: 'invalid' } } as never,
      deleteRes as never,
      (() => undefined) as never,
    );
    expect(deleteRes.statusCode).toBe(400);
    expect((deleteRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');

    const restoreRes = createMockResponse();
    await adminInstitutPendidikanController.restore(
      { session: { userId: '1' }, params: { id: 'invalid' } } as never,
      restoreRes as never,
      (() => undefined) as never,
    );
    expect(restoreRes.statusCode).toBe(400);
    expect((restoreRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');

    const permDeleteRes = createMockResponse();
    await adminInstitutPendidikanController.permanentRemove(
      { session: { userId: '1' }, params: { id: 'invalid' } } as never,
      permDeleteRes as never,
      (() => undefined) as never,
    );
    expect(permDeleteRes.statusCode).toBe(400);
    expect((permDeleteRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');

    const detailRes = createMockResponse();
    await adminInstitutPendidikanController.detail(
      { session: { userId: '1' }, params: { id: 'invalid' } } as never,
      detailRes as never,
      (() => undefined) as never,
    );
    expect(detailRes.statusCode).toBe(400);
    expect((detailRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');
  });
});
