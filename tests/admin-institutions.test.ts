import { describe, expect, it } from 'vitest';
import { staffInstitutPendidikanController } from '../controllers/staff/StaffInstitutPendidikan.controller.js';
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

describe('Staff institut pendidikan routes, controller validation, and removed admin routes', () => {
  it('removes all /admin/* and /super-admin/* routes while preserving /staff/institutions CRUD endpoints', () => {
    const layers = (healthRouter as unknown as {
      stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }>;
    }).stack;

    const paths = layers
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route!.path,
        methods: Object.keys(layer.route!.methods),
      }));

    expect(paths.some((entry) => entry.path.startsWith('/admin/') || entry.path.startsWith('/super-admin/'))).toBe(false);
    expect(paths).toContainEqual({ path: '/staff/institutions', methods: ['get'] });
    expect(paths).toContainEqual({ path: '/staff/institutions', methods: ['post'] });
    expect(paths).toContainEqual({ path: '/staff/institutions/:id', methods: ['put'] });
    expect(paths).toContainEqual({ path: '/staff/institutions/:id', methods: ['delete'] });
  });

  it('normalizes whitespace and NFKC characters in institution names', () => {
    expect(normalizeInstitutionName('  SMK   Negeri  1   Karawang  ')).toBe('SMK Negeri 1 Karawang');
  });

  it('rejects invalid staff institution payload and invalid IDs', async () => {
    const createRes = createMockResponse();
    await staffInstitutPendidikanController.create(
      { session: { userId: '1' }, body: { name: 'A', type: 'Universitas', status: 'Aktif' } } as never,
      createRes as never,
      (() => undefined) as never,
    );
    expect(createRes.statusCode).toBe(400);
    expect((createRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_INPUT');

    const updateRes = createMockResponse();
    await staffInstitutPendidikanController.update(
      { session: { userId: '1' }, params: { id: 'abc' }, body: { name: 'SMK Test', type: 'Sekolah', status: 'Aktif' } } as never,
      updateRes as never,
      (() => undefined) as never,
    );
    expect(updateRes.statusCode).toBe(400);
    expect((updateRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');

    const deleteRes = createMockResponse();
    await staffInstitutPendidikanController.remove(
      { session: { userId: '1' }, params: { id: 'invalid' } } as never,
      deleteRes as never,
      (() => undefined) as never,
    );
    expect(deleteRes.statusCode).toBe(400);
    expect((deleteRes.payload as { code: string }).code).toBe('INVALID_INSTITUTION_ID');
  });
});
