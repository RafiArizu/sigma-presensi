import type { RequestHandler } from 'express';
import { logActivity } from '../../adapters/activityLogger.js';
import { sessionConfig } from '../../config/session.js';

type LogoutController = { logout: RequestHandler };

const logout: RequestHandler = (request, response, next) => {
  const actorUserId = request.session.userId && /^\d+$/.test(request.session.userId)
    ? Number(request.session.userId)
    : null;
  const actorRole = request.session.role ?? null;

  request.session.destroy((error) => {
    if (error) { next(error); return; }

    logActivity({
      actorUserId,
      authorityScope: 'auth',
      action: 'auth_logout',
      entityType: 'user',
      entityId: actorUserId !== null ? String(actorUserId) : null,
      safeChanges: actorRole ? { role: actorRole } : null,
    });

    response.clearCookie(sessionConfig.cookieName, {
      path: '/',
      httpOnly: true,
      secure: sessionConfig.secure,
      sameSite: sessionConfig.sameSite,
    });

    response.status(204).send();
  });
};

export const logoutController: LogoutController = { logout };
