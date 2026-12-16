const { db } = require('./db');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 1. Middleware ручного ограничения частоты запросов (429 TOO MANY REQUESTS)
const rateBuckets = new Map();
const RATE_WINDOW_MS = 60 * 1000; // 1 минута
const RATE_MAX_REQUESTS = 60;     // максимум 60 запросов в минуту с одного IP

function rateLimitMiddleware(req, res, next) {
  // Документацию Swagger не ограничиваем
  if (req.path.startsWith('/api-docs') || req.path === '/openapi.yaml') {
    return next();
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let bucket = rateBuckets.get(clientIp);

  if (!bucket || now - bucket.windowStart > RATE_WINDOW_MS) {
    bucket = { count: 1, windowStart: now };
    rateBuckets.set(clientIp, bucket);
    return next();
  }

  bucket.count += 1;
  if (bucket.count > RATE_MAX_REQUESTS) {
    return res.status(429).json({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Превышено допустимое число запросов (максимум 60 запросов в минуту). Повторите позже.'
      }
    });
  }

  return next();
}

// Загрузка текущей учётной записи из заголовка X-User-Id (если передан)
async function attachUserMiddleware(req, res, next) {
  const userId = req.headers['x-user-id'];
  req.currentUser = null;

  if (!userId) {
    return next();
  }

  if (typeof userId !== 'string' || !UUID_REGEX.test(userId.trim())) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Некорректный формат заголовка X-User-Id.'
      }
    });
  }

  try {
    const account = await db.findAccountById(userId.trim());
    if (account && account.is_logged_in) {
      req.currentUser = account;
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

// Проверка, что пользователь авторизован (401 UNAUTHORIZED)
function requireAuth(req, res, next) {
  if (!req.currentUser) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Требуется авторизация (передайте активный X-User-Id).'
      }
    });
  }
  return next();
}

// Запрет для уже авторизованных пользователей (403 ALREADY_AUTHENTICATED)
function requireGuest(req, res, next) {
  if (req.currentUser) {
    return res.status(403).json({
      error: {
        code: 'ALREADY_AUTHENTICATED',
        message: 'Операция доступна только неавторизованному пользователю (гостю).'
      }
    });
  }
  return next();
}

// 2. Middleware проверки прав доступа и блокировки (403 FORBIDDEN / ACCOUNT_BLOCKED)
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.currentUser) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Требуется авторизация.'
        }
      });
    }

    if (req.currentUser.is_blocked) {
      return res.status(403).json({
        error: {
          code: 'ACCOUNT_BLOCKED',
          message: 'Учётная запись заблокирована.'
        }
      });
    }

    if (!allowedRoles.includes(req.currentUser.role)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Недостаточно прав для выполнения операции. Требуемая роль: ${allowedRoles.join(' или ')}.`
        }
      });
    }

    return next();
  };
}

module.exports = {
  UUID_REGEX,
  rateLimitMiddleware,
  attachUserMiddleware,
  requireAuth,
  requireGuest,
  requireRole
};
