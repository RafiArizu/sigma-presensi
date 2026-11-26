import type { RequestHandler } from 'express';
import { UserModel } from '../../models/UserModel.js';
import { PesertaModel } from '../../models/PesertaModel.js';

type currentUser = {
  currentUser: RequestHandler;
};

function jakartaToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }

const currentUser: RequestHandler = async (request, response, next) => {
  try {
    if (!request.session.userId) {
      response.status(401).json({ code: 'UNAUTHENTICATED', message: 'Sesi tidak ditemukan' });
      return;
    }

    const user = await UserModel.findById(request.session.userId);
    const participant = user?.role === 'peserta' ? await PesertaModel.findByUserId(user.id) : null;
    if (!user || user.status !== 'active' || (user.role === 'peserta' && (!participant || participant.selesai_prakerin < jakartaToday()))) {
      request.session.destroy(() => undefined);
      response.status(401).json({ code: 'SESSION_INVALID', message: 'Sesi tidak valid' });
      return;
    }

    response.json({ user: { id: user.id, name: user.user_name, user_name: user.user_name, email: user.email, role: user.role } });
  } catch (error) {
    next(error);
  }
};

export const currentUserController: currentUser = { currentUser };


