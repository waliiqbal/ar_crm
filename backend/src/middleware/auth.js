import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ROLES } from '../config/constants.js';
import { User } from '../models/User.js';
import { forbidden, unauthorized } from '../utils/http.js';

export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/** Requires a valid "Authorization: Bearer <token>" header and loads req.user. */
export async function requireAuth(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  const user = await User.findById(payload.sub).select('+passwordChangedAt');
  if (!user || !user.isActive) throw unauthorized('This account is not active.');
  // A password change logs out every older session.
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw unauthorized('Your password was changed. Please log in again.');
  }
  req.user = user;
  next();
}

/** Allows only the given roles. */
export const allow =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };

/**
 * Until the emailed password is changed, only "me" and "change password" work.
 * Mounted after requireAuth on every protected router.
 */
export function blockUntilPasswordChanged(req, _res, next) {
  if (req.user?.mustChangePassword) throw forbidden('Please change your password first.');
  next();
}

/** Campuses this user may see. Super Admin: all (null). Everyone else: their own campus. */
export function campusScope(user) {
  if (user.role === ROLES.SUPER_ADMIN) return null;
  return user.campus ? [user.campus] : [];
}

/** Throws if the user may not touch data of this campus. */
export function assertCampus(user, campus) {
  const scope = campusScope(user);
  if (scope && !scope.includes(campus)) throw forbidden('This belongs to another campus.');
}
