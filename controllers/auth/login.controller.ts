import type { RequestHandler } from 'express';
import { z } from 'zod';
import { UserModel } from '../../models/UserModel.js';
import { PesertaModel } from '../../models/PesertaModel.js';
import { DEFAULT_ACCOUNT_PASSWORD } from '../../services/accountCredentials.js';
import { verifyPassword } from '../../services/password.js';

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});

function jakartaToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }

const login: RequestHandler = async (request, response, next) => {
  try {
    const input = loginSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({ code: 'INVALID_LOGIN_INPUT', message: 'Username/email dan password tidak valid' });
      return;
    }

    const user = input.data.identifier.includes('@')
      ? await UserModel.findByEmail(input.data.identifier)
      : await UserModel.findByUsername(input.data.identifier);
    const passwordMatches = user?.password_hash
      ? await verifyPassword(user.password_hash, input.data.password)
      : false;

    if (!user || user.status !== 'active' || (user.role !== 'peserta' && user.role !== 'staff_presensi') || !passwordMatches) {
      response.status(401).json({ code: 'INVALID_CREDENTIALS', message: 'Username/email atau password salah' });
      return;
    }

    const peserta = user.role === 'peserta' ? await PesertaModel.findByUserId(user.id) : null;
    if (user.role === 'peserta') {
      if (!peserta || peserta.selesai_prakerin < jakartaToday()) {
        response.status(403).json({ code: 'peserta_PERIOD_ENDED', message: 'Masa prakerin peserta telah selesai' });
        return;
      }
    }

    const displayName = peserta?.nama_lengkap || user.account_name || user.user_name;

    request.session.regenerate((error) => {
      if (error) { next(error); return; }
      request.session.userId = user.id;
      request.session.role = user.role;
      const passwordChanged = user.role === 'peserta'
        ? input.data.password !== DEFAULT_ACCOUNT_PASSWORD
        : true;
      response.json({
        user: {
          id: user.id,
          name: displayName,
          user_name: user.user_name,
          email: user.email,
          role: user.role,
          password_changed: passwordChanged,
        },
      });
    });
  } catch (error) { next(error); }
};

export const loginController: { login: RequestHandler } = { login };



