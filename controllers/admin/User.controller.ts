import type { RequestHandler } from 'express';
import { z } from 'zod';
import { UserModel, type UserRole, type UserStatus } from '../../models/UserModel.js';
import { DEFAULT_ACCOUNT_PASSWORD } from '../../services/accountCredentials.js';
import { hashPassword, verifyPassword } from '../../services/password.js';

const roleSchema = z.enum(['peserta', 'staff_presensi']);
const statusSchema = z.enum(['active', 'inactive']);
const userFields = {
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  phone: z.string().trim().max(32).optional().or(z.literal('')),
  role: roleSchema,
  status: statusSchema,
};
const createSchema = z.object(userFields);
const updateSchema = z.object({
  ...userFields,
  userName: z.string().trim().min(3).max(150).optional(),
  password: z.string().min(8).max(128).optional().or(z.literal('')),
});
const idSchema = z.string().regex(/^\d+$/, 'ID user tidak valid');

function publicUser(
  user: { id: string; user_name: string; account_name?: string; email: string | null; phone?: string | null; role: UserRole; status: UserStatus; deleted_at?: string | null },
  passwordChanged?: boolean,
) {
  return {
    id: user.id,
    name: user.user_name,
    user_name: user.user_name,
    accountName: user.account_name ?? user.user_name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    status: user.status,
    deletedAt: user.deleted_at ?? null,
    ...(passwordChanged !== undefined ? { passwordChanged } : {}),
  };
}

function isDuplicateError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}

function isUsernameDuplicateError(error: unknown): boolean {
  return isDuplicateError(error) && typeof error === 'object' && error !== null && 'constraint' in error && (error as { constraint?: string }).constraint === 'uq_users_user_name_lower';
}

function isForeignKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23503';
}

const list: RequestHandler = async (_request, response, next) => {
  try {
    const users = await UserModel.findAllIncludingDeleted();
    response.json({ users: users.map((user) => publicUser(user)) });
  } catch (error) { next(error); }
};

const detail: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_USER_ID', message: 'ID user tidak valid' }); return; }
    const user = await UserModel.findByIdIncludingDeleted(id.data);
    if (!user || user.role === 'super_admin' || Boolean(user.deleted_at)) { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    const passwordChanged = user.password_hash ? !(await verifyPassword(user.password_hash, DEFAULT_ACCOUNT_PASSWORD)) : false;
    response.json({ user: publicUser(user, passwordChanged) });
  } catch (error) { next(error); }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const input = createSchema.safeParse(request.body);
    if (!input.success) { response.status(400).json({ code: 'INVALID_USER_INPUT', message: 'Data user tidak valid', details: input.error.flatten().fieldErrors }); return; }
    const user = await UserModel.create({
      accountName: input.data.name,
      email: input.data.email === '' ? null : input.data.email ?? null,
      phone: input.data.phone ? input.data.phone : null,
      role: input.data.role,
      status: input.data.status,
    });
    response.status(201).json({ user: publicUser(user, false) });
  } catch (error) {
    if (isDuplicateError(error)) { response.status(409).json({ code: 'USER_EMAIL_EXISTS', message: 'Email user sudah digunakan' }); return; }
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    const input = updateSchema.safeParse(request.body);
    if (!id.success) { response.status(400).json({ code: 'INVALID_USER_ID', message: 'ID user tidak valid' }); return; }
    if (!input.success) { response.status(400).json({ code: 'INVALID_USER_INPUT', message: 'Data user tidak valid', details: input.error.flatten().fieldErrors }); return; }
    const existing = await UserModel.findById(id.data);
    if (!existing || existing.role === 'super_admin') { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    const user = await UserModel.update(id.data, {
      userName: input.data.userName ?? input.data.name,
      accountName: input.data.name,
      email: input.data.email === '' ? null : input.data.email ?? null,
      phone: input.data.phone ? input.data.phone : null,
      role: input.data.role,
      status: input.data.status,
      passwordHash: input.data.password ? await hashPassword(input.data.password) : undefined,
      actorUserId: request.session.userId,
    });
    if (!user) { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    response.json({ user: publicUser(user) });
  } catch (error) {
    if (isUsernameDuplicateError(error)) { response.status(409).json({ code: 'USER_USERNAME_EXISTS', message: 'Username sudah digunakan' }); return; }
    if (isDuplicateError(error)) { response.status(409).json({ code: 'USER_EMAIL_EXISTS', message: 'Email user sudah digunakan' }); return; }
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_USER_ID', message: 'ID user tidak valid' }); return; }
    if (request.session.userId === id.data) { response.status(400).json({ code: 'SELF_DELETE_FORBIDDEN', message: 'Akun yang sedang digunakan tidak dapat dihapus' }); return; }
    const existing = await UserModel.findById(id.data);
    if (!existing || existing.role === 'super_admin') { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    const deleted = await UserModel.delete(id.data);
    if (!deleted) { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    response.status(204).send();
  } catch (error) { next(error); }
};

const restore: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_USER_ID', message: 'ID user tidak valid' }); return; }
    const existing = await UserModel.findByIdIncludingDeleted(id.data);
    if (!existing || existing.role === 'super_admin') { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    if (!existing.deleted_at) { response.status(400).json({ code: 'USER_NOT_DELETED', message: 'Akun tidak dalam status terhapus' }); return; }
    const restored = await UserModel.restore(id.data);
    if (!restored) { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    response.json({ user: publicUser(restored) });
  } catch (error) { next(error); }
};

const permanentRemove: RequestHandler = async (request, response, next) => {
  try {
    const id = idSchema.safeParse(request.params.id);
    if (!id.success) { response.status(400).json({ code: 'INVALID_USER_ID', message: 'ID user tidak valid' }); return; }
    if (request.session.userId === id.data) { response.status(400).json({ code: 'SELF_DELETE_FORBIDDEN', message: 'Akun yang sedang digunakan tidak dapat dihapus' }); return; }
    const existing = await UserModel.findByIdIncludingDeleted(id.data);
    if (!existing || existing.role === 'super_admin') { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    const deleted = await UserModel.permanentDelete(id.data);
    if (!deleted) { response.status(404).json({ code: 'USER_NOT_FOUND', message: 'User tidak ditemukan' }); return; }
    response.status(204).send();
  } catch (error) {
    if (isForeignKeyError(error)) {
      response.status(409).json({ code: 'USER_HAS_RELATIONS', message: 'Akun memiliki riwayat data presensi atau data terkait sehingga tidak dapat dihapus permanen' });
      return;
    }
    next(error);
  }
};

export const userController = { list, detail, create, update, remove, restore, permanentRemove };










