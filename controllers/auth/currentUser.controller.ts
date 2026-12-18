import type { RequestHandler } from 'express';
import { UserModel } from '../../models/UserModel.js';
import { PesertaModel } from '../../models/PesertaModel.js';
import { DEFAULT_ACCOUNT_PASSWORD } from '../../services/accountCredentials.js';
import { verifyPassword } from '../../services/password.js';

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
    const peserta = user?.role === 'peserta' ? await PesertaModel.findByUserId(user.id) : null;
    if (!user || user.status !== 'active' || (user.role !== 'peserta' && user.role !== 'staff_presensi') || (user.role === 'peserta' && (!peserta || peserta.selesai_prakerin < jakartaToday()))) {
      request.session.destroy(() => undefined);
      response.status(401).json({ code: 'SESSION_INVALID', message: 'Sesi tidak valid' });
      return;
    }

    // reminder pop up ganti password
    const passwordChanged = user.role === 'peserta'
      ? (user.password_hash ? !(await verifyPassword(user.password_hash, DEFAULT_ACCOUNT_PASSWORD)) : false)
      : true;

    const displayName = peserta?.nama_lengkap || user.account_name || user.user_name;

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
  } catch (error) {
    next(error);
  }
};

export const currentUserController: currentUser = { currentUser };


