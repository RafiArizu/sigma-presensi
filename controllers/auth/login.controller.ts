import type { RequestHandler } from 'express';
import { z } from 'zod';
import { logActivity } from '../../adapters/activityLogger.js';
import { UserModel } from '../../models/UserModel.js';
import { PesertaModel } from '../../models/PesertaModel.js';
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from '../../services/accountCredentials.js';
import { verifyPasswordConstantTime } from '../../services/password.js';

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});

const login: RequestHandler = async (request, response, next) => {
  try {
    const input = loginSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({ code: 'INVALID_LOGIN_INPUT', message: 'Username/email dan password tidak valid' });
      return;
    }

    const isEmailIdentifier = input.data.identifier.includes('@');
    const user = isEmailIdentifier
      ? await UserModel.findByEmail(input.data.identifier)
      : await UserModel.findByUsername(input.data.identifier);
    const passwordMatches = await verifyPasswordConstantTime(user?.password_hash, input.data.password);

    if (!user || user.status !== 'active' || (user.role !== 'peserta' && user.role !== 'staff_presensi') || !passwordMatches) {
      logActivity({
        actorUserId: user && /^\d+$/.test(user.id) ? Number(user.id) : null,
        authorityScope: 'auth',
        action: 'auth_login_failed',
        entityType: 'user',
        entityId: user ? user.id : null,
        safeChanges: {
          identifierType: isEmailIdentifier ? 'email' : 'username',
          reason: !user ? 'user_not_found' : !passwordMatches ? 'invalid_password' : 'account_ineligible',
        },
      });
      response.status(401).json({ code: 'INVALID_CREDENTIALS', message: 'Username/email atau password salah' });
      return;
    }

    const peserta = user.role === 'peserta' ? await PesertaModel.findByUserId(user.id) : null;
    if (user.role === 'peserta') {
      if (!peserta || peserta.selesai_prakerin < jakartaToday()) {
        logActivity({
          actorUserId: /^\d+$/.test(user.id) ? Number(user.id) : null,
          authorityScope: 'auth',
          action: 'auth_login_failed',
          entityType: 'user',
          entityId: user.id,
          safeChanges: {
            identifierType: isEmailIdentifier ? 'email' : 'username',
            reason: 'placement_period_ended',
          },
        });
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
      logActivity({
        actorUserId: /^\d+$/.test(user.id) ? Number(user.id) : null,
        authorityScope: 'auth',
        action: 'auth_login_succeeded',
        entityType: 'user',
        entityId: user.id,
        safeChanges: {
          role: user.role,
          identifierType: isEmailIdentifier ? 'email' : 'username',
        },
      });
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



