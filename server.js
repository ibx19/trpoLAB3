const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const swaggerUi = require('swagger-ui-express');
const { initDb, db } = require('./db');
const {
  UUID_REGEX,
  rateLimitMiddleware,
  attachUserMiddleware,
  requireAuth,
  requireGuest,
  requireRole
} = require('./middlewares');
const { swaggerSpec, generateOpenApiYaml } = require('./swagger');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '64kb' }));
app.use(rateLimitMiddleware);
app.use(attachUserMiddleware);

// Главная страница перенаправляет на Swagger UI для удобства проверки
app.get('/', (req, res) => {
  res.redirect('/api-docs');
});

// Выдача сгенерированного openapi.yaml и веб-интерфейса Swagger UI
app.get('/openapi.yaml', (req, res) => {
  res.sendFile(__dirname + '/openapi.yaml');
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Вспомогательные проверки
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function isValidPassword(pwd) {
  return typeof pwd === 'string' && pwd.length >= 8 && pwd.length <= 128 && /[A-Za-zА-Яа-я]/.test(pwd) && /\d/.test(pwd);
}
function formatPublicAccount(acc) {
  return {
    id: acc.id,
    email: acc.email,
    fullName: acc.full_name,
    role: acc.role,
    emailConfirmed: acc.email_confirmed,
    isBlocked: acc.is_blocked
  };
}

// =========================================================================
// ЛАБОРАТОРНАЯ РАБОТА № 3 (Вариант 28): Проверка строки на палиндром
// =========================================================================

/**
 * @openapi
 * /api/v1/palindrome:
 *   post:
 *     summary: Проверка строки на палиндром (ЛР №3, вариант 28)
 *     tags: [Lab3]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [text]
 *             properties:
 *               text:
 *                 type: string
 *                 example: А роза упала на лапу Азора
 *     responses:
 *       200:
 *         description: Результат проверки палиндрома
 *       400:
 *         description: Некорректные входные данные
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
app.post('/api/v1/palindrome', (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== 'string') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле text обязательно и должно быть строкой.' } });
  }
  if (text.length > 5000) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Длина строки не должна превышать 5000 символов.' } });
  }
  const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (cleaned.length === 0) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'После удаления пробелов и знаков препинания строка пуста.' } });
  }
  const chars = Array.from(cleaned);
  const isPalindrome = cleaned === [...chars].reverse().join('');
  const message = isPalindrome ? 'является палиндромом' : 'не является палиндромом';
  return res.status(200).json({ data: { isPalindrome, message } });
});

// =========================================================================
// 1. АВТОРИЗАЦИЯ И УЧЁТНЫЕ ЗАПИСИ (6 эндпоинтов)
// =========================================================================

/**
 * @openapi
 * /api/v1/auth/register:
 *   post:
 *     summary: Регистрация нового пользователя (роль USER)
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, fullName]
 *             properties:
 *               email:
 *                 type: string
 *                 example: new.user@example.com
 *               password:
 *                 type: string
 *                 example: Pass12345!
 *               fullName:
 *                 type: string
 *                 example: Козлов Дмитрий
 *     responses:
 *       201:
 *         description: Учётная запись создана, требуется подтверждение email
 *       400:
 *         description: Ошибка валидации данных
 *       403:
 *         description: Пользователь уже авторизован
 *       409:
 *         description: Email уже занят
 */
app.post('/api/v1/auth/register', requireGuest, async (req, res, next) => {
  try {
    const { email, password, fullName } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim()) || email.length > 320) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат email.' } });
    }
    if (!isValidPassword(password)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Пароль должен содержать от 8 до 128 символов, минимум одну букву и одну цифру.' } });
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 1 || fullName.trim().length > 200) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'ФИО должно содержать от 1 до 200 символов.' } });
    }

    const existing = await db.findAccountByEmail(email);
    if (existing) {
      return res.status(409).json({ error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Такой email уже зарегистрирован.' } });
    }

    const id = uuidv4();
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await db.createAccount({
      id,
      email,
      passwordHash,
      fullName: fullName.trim(),
      role: 'USER',
      emailConfirmed: false
    });

    return res.status(201).json({
      data: {
        accountId: created.id,
        email: created.email
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/auth/confirm-email:
 *   post:
 *     summary: Подтверждение email по адресу почты
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 example: new.user@example.com
 *     responses:
 *       200:
 *         description: Email успешно подтверждён
 *       400:
 *         description: Ошибка валидации
 *       403:
 *         description: Пользователь уже авторизован
 *       404:
 *         description: Учётная запись не найдена
 *       409:
 *         description: Email уже подтверждён ранее
 */
app.post('/api/v1/auth/confirm-email', requireGuest, async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат email.' } });
    }

    const account = await db.findAccountByEmail(email);
    if (!account) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Учётная запись с таким email не найдена.' } });
    }
    if (account.email_confirmed) {
      return res.status(409).json({ error: { code: 'EMAIL_ALREADY_CONFIRMED', message: 'Email уже был подтверждён ранее.' } });
    }

    await db.updateAccount(account.id, { email_confirmed: true });
    return res.status(200).json({ data: { emailConfirmed: true } });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/auth/login:
 *   post:
 *     summary: Авторизация по email и паролю
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 example: admin@example.com
 *               password:
 *                 type: string
 *                 example: Pass12345!
 *     responses:
 *       200:
 *         description: Успешный вход в систему (возвращает id для заголовка X-User-Id)
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Неверный email или пароль
 *       403:
 *         description: Email не подтверждён, аккаунт заблокирован или вход уже выполнен
 */
app.post('/api/v1/auth/login', requireGuest, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Необходимо указать email и пароль.' } });
    }

    const account = await db.findAccountByEmail(email);
    if (!account) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверная пара email и пароль.' } });
    }

    const passwordMatch = await bcrypt.compare(password, account.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверная пара email и пароль.' } });
    }

    if (!account.email_confirmed) {
      return res.status(403).json({ error: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email ещё не подтверждён.' } });
    }
    if (account.is_blocked) {
      return res.status(403).json({ error: { code: 'ACCOUNT_BLOCKED', message: 'Учётная запись заблокирована.' } });
    }

    const updated = await db.updateAccount(account.id, { is_logged_in: true });
    return res.status(200).json({
      data: {
        id: updated.id,
        email: updated.email,
        fullName: updated.full_name,
        role: updated.role
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/auth/password-reset:
 *   post:
 *     summary: Сброс пароля по email
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, newPassword]
 *             properties:
 *               email:
 *                 type: string
 *                 example: user@example.com
 *               newPassword:
 *                 type: string
 *                 example: NewPass12345!
 *     responses:
 *       200:
 *         description: Пароль успешно изменён
 *       400:
 *         description: Ошибка валидации нового пароля
 *       403:
 *         description: Email не подтверждён или пользователь авторизован
 *       404:
 *         description: Учётная запись не найдена
 */
app.post('/api/v1/auth/password-reset', requireGuest, async (req, res, next) => {
  try {
    const { email, newPassword } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат email.' } });
    }
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Новый пароль не соответствует требованиям безопасности.' } });
    }

    const account = await db.findAccountByEmail(email);
    if (!account) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Учётная запись не найдена.' } });
    }
    if (!account.email_confirmed) {
      return res.status(403).json({ error: { code: 'EMAIL_NOT_CONFIRMED', message: 'Нельзя сменить пароль для неподтверждённого email.' } });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await db.updateAccount(account.id, { password_hash: passwordHash, is_logged_in: false });
    return res.status(200).json({ data: { passwordChanged: true } });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/auth/logout:
 *   post:
 *     summary: Выход из учётной записи
 *     tags: [Auth]
 *     security:
 *       - UserIdHeader: []
 *     responses:
 *       200:
 *         description: Сессия завершена
 *       401:
 *         description: Не авторизован
 */
app.post('/api/v1/auth/logout', requireAuth, async (req, res, next) => {
  try {
    await db.updateAccount(req.currentUser.id, { is_logged_in: false });
    return res.status(200).json({ data: { loggedOut: true } });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/account:
 *   get:
 *     summary: Получение данных текущей учётной записи
 *     tags: [Auth]
 *     security:
 *       - UserIdHeader: []
 *     responses:
 *       200:
 *         description: Данные профиля
 *       401:
 *         description: Не авторизован
 */
app.get('/api/v1/account', requireAuth, (req, res) => {
  return res.status(200).json({
    data: {
      id: req.currentUser.id,
      email: req.currentUser.email,
      fullName: req.currentUser.full_name,
      role: req.currentUser.role
    }
  });
});

// =========================================================================
// 2. КАТАЛОГ ПРОИЗВЕДЕНИЙ (5 эндпоинтов)
// =========================================================================

/**
 * @openapi
 * /api/v1/titles:
 *   get:
 *     summary: Получение каталога фильмов и сериалов
 *     tags: [Titles]
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Поиск по названию
 *       - in: query
 *         name: genre
 *         schema:
 *           type: string
 *         description: Фильтрация по жанру
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [MOVIE, SERIES]
 *         description: Тип произведения
 *     responses:
 *       200:
 *         description: Список произведений
 *       400:
 *         description: Некорректный параметр фильтрации
 */
app.get('/api/v1/titles', async (req, res, next) => {
  try {
    const { search, genre, type } = req.query;
    if (type && !['MOVIE', 'SERIES'].includes(String(type).toUpperCase())) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Параметр type должен быть MOVIE или SERIES.' } });
    }
    const items = await db.listTitles({ search, genre, type });
    return res.status(200).json({ data: items });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/titles/{id}:
 *   get:
 *     summary: Получение карточки произведения по ID
 *     tags: [Titles]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Карточка произведения
 *       400:
 *         description: Некорректный UUID
 *       404:
 *         description: Произведение не найдено
 */
app.get('/api/v1/titles/:id', async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID произведения.' } });
    }
    const item = await db.findTitleById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Произведение не найдено.' } });
    }
    return res.status(200).json({ data: item });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/titles:
 *   post:
 *     summary: Добавление фильма или сериала в каталог (только ADMIN)
 *     tags: [Titles]
 *     security:
 *       - UserIdHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, contentType, genre, releaseYear]
 *             properties:
 *               title:
 *                 type: string
 *                 example: Дюна
 *               contentType:
 *                 type: string
 *                 enum: [MOVIE, SERIES]
 *                 example: MOVIE
 *               genre:
 *                 type: string
 *                 example: Фантастика
 *               releaseYear:
 *                 type: integer
 *                 example: 2021
 *               description:
 *                 type: string
 *                 example: Экранизация романа Фрэнка Герберта.
 *     responses:
 *       201:
 *         description: Произведение добавлено
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён (требуется роль ADMIN)
 */
app.post('/api/v1/titles', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { title, contentType, genre, releaseYear, description } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || title.length > 250) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле title обязательно (1–250 символов).' } });
    }
    if (!['MOVIE', 'SERIES'].includes(contentType)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле contentType должно быть MOVIE или SERIES.' } });
    }
    if (typeof genre !== 'string' || !genre.trim() || genre.length > 100) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле genre обязательно (1–100 символов).' } });
    }
    if (!Number.isInteger(releaseYear) || releaseYear < 1888 || releaseYear > 2100) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный год выпуска (releaseYear).' } });
    }

    const created = await db.createTitle({
      id: uuidv4(),
      title: title.trim(),
      contentType,
      genre: genre.trim(),
      releaseYear,
      description: typeof description === 'string' ? description.trim() : null
    });
    return res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/titles/{id}:
 *   patch:
 *     summary: Редактирование произведения в каталоге (только ADMIN)
 *     tags: [Titles]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *               contentType:
 *                 type: string
 *                 enum: [MOVIE, SERIES]
 *               genre:
 *                 type: string
 *               releaseYear:
 *                 type: integer
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Произведение обновлено
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       404:
 *         description: Не найдено
 */
app.patch('/api/v1/titles/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID.' } });
    }
    const existing = await db.findTitleById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Произведение не найдено.' } });
    }

    const { title, contentType, genre, releaseYear, description } = req.body || {};
    const fields = {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.length > 250) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректное название (title).' } });
      }
      fields.title = title.trim();
    }
    if (contentType !== undefined) {
      if (!['MOVIE', 'SERIES'].includes(contentType)) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный тип (contentType).' } });
      }
      fields.contentType = contentType;
    }
    if (genre !== undefined) {
      if (typeof genre !== 'string' || !genre.trim() || genre.length > 100) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный жанр (genre).' } });
      }
      fields.genre = genre.trim();
    }
    if (releaseYear !== undefined) {
      if (!Number.isInteger(releaseYear) || releaseYear < 1888 || releaseYear > 2100) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный год выпуска.' } });
      }
      fields.releaseYear = releaseYear;
    }
    if (description !== undefined) {
      fields.description = description === null ? null : String(description);
    }

    const updated = await db.updateTitle(req.params.id, fields);
    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/titles/{id}:
 *   delete:
 *     summary: Удаление произведения из каталога (только ADMIN)
 *     tags: [Titles]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Произведение удалено
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       404:
 *         description: Не найдено
 */
app.delete('/api/v1/titles/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID.' } });
    }
    const deleted = await db.deleteTitle(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Произведение не найдено.' } });
    }
    return res.status(200).json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 3. ЛИЧНЫЙ СПИСОК ПРОСМОТРОВ ПОЛЬЗОВАТЕЛЯ (4 эндпоинта)
// =========================================================================

/**
 * @openapi
 * /api/v1/watchlist:
 *   get:
 *     summary: Получение личного списка просмотров (только USER)
 *     tags: [Watchlist]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PLANNED, WATCHING, WATCHED]
 *     responses:
 *       200:
 *         description: Массив записей личного списка
 *       400:
 *         description: Некорректный статус
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 */
app.get('/api/v1/watchlist', requireRole('USER'), async (req, res, next) => {
  try {
    const { status } = req.query;
    if (status && !['PLANNED', 'WATCHING', 'WATCHED'].includes(String(status).toUpperCase())) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Статус должен быть PLANNED, WATCHING или WATCHED.' } });
    }
    const entries = await db.listWatchlist(req.currentUser.id, status);
    return res.status(200).json({ data: entries });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/watchlist:
 *   post:
 *     summary: Добавление произведения в личный список (только USER)
 *     tags: [Watchlist]
 *     security:
 *       - UserIdHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [titleId, status]
 *             properties:
 *               titleId:
 *                 type: string
 *                 format: uuid
 *                 example: 22222222-2222-4222-8222-222222222201
 *               status:
 *                 type: string
 *                 enum: [PLANNED, WATCHING, WATCHED]
 *                 example: WATCHED
 *               rating:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 10
 *                 example: 9
 *               review:
 *                 type: string
 *                 example: Отличный фильм.
 *     responses:
 *       201:
 *         description: Запись создана
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       404:
 *         description: Произведение не найдено
 *       409:
 *         description: Произведение уже есть в личном списке
 */
app.post('/api/v1/watchlist', requireRole('USER'), async (req, res, next) => {
  try {
    const { titleId, status, rating, review } = req.body || {};
    if (typeof titleId !== 'string' || !UUID_REGEX.test(titleId)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный идентификатор произведения (titleId).' } });
    }
    if (!['PLANNED', 'WATCHING', 'WATCHED'].includes(status)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле status должно быть PLANNED, WATCHING или WATCHED.' } });
    }
    if (rating !== undefined && rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 10)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Оценка (rating) должна быть целым числом от 1 до 10.' } });
    }

    const title = await db.findTitleById(titleId);
    if (!title) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Указанное произведение не найдено в каталоге.' } });
    }

    const duplicate = await db.findWatchlistByAccountAndTitle(req.currentUser.id, titleId);
    if (duplicate) {
      return res.status(409).json({ error: { code: 'ALREADY_IN_WATCHLIST', message: 'Произведение уже добавлено в ваш список.' } });
    }

    const created = await db.createWatchlistEntry({
      id: uuidv4(),
      accountId: req.currentUser.id,
      titleId,
      status,
      rating: rating !== undefined ? rating : null,
      review: typeof review === 'string' ? review.trim() : null
    });
    return res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/watchlist/{id}:
 *   patch:
 *     summary: Изменение статуса, оценки или отзыва в своей записи списка
 *     tags: [Watchlist]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PLANNED, WATCHING, WATCHED]
 *               rating:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 10
 *                 nullable: true
 *               review:
 *                 type: string
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Запись обновлена
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Запись принадлежит другому пользователю
 *       404:
 *         description: Запись не найдена
 */
app.patch('/api/v1/watchlist/:id', requireRole('USER'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID записи.' } });
    }
    const entry = await db.findWatchlistById(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Запись списка не найдена.' } });
    }
    if (entry.accountId !== req.currentUser.id) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Нельзя изменять чужую запись списка.' } });
    }

    const { status, rating, review } = req.body || {};
    const fields = {};
    if (status !== undefined) {
      if (!['PLANNED', 'WATCHING', 'WATCHED'].includes(status)) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректное значение status.' } });
      }
      fields.status = status;
    }
    if (rating !== undefined) {
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 10)) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Оценка должна быть от 1 до 10.' } });
      }
      fields.rating = rating;
    }
    if (review !== undefined) {
      fields.review = review === null ? null : String(review);
    }

    const updated = await db.updateWatchlistEntry(req.params.id, fields);
    return res.status(200).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/watchlist/{id}:
 *   delete:
 *     summary: Удаление записи из личного списка
 *     tags: [Watchlist]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Запись удалена
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Запись принадлежит другому пользователю
 *       404:
 *         description: Запись не найдена
 */
app.delete('/api/v1/watchlist/:id', requireRole('USER'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID записи.' } });
    }
    const entry = await db.findWatchlistById(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Запись списка не найдена.' } });
    }
    if (entry.accountId !== req.currentUser.id) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Нельзя удалить чужую запись списка.' } });
    }

    await db.deleteWatchlistEntry(req.params.id);
    return res.status(200).json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// =========================================================================
// 4. ОПЕРАТОР И АДМИНИСТРАТОР (5 эндпоинтов)
// =========================================================================

/**
 * @openapi
 * /api/v1/operator/accounts:
 *   get:
 *     summary: Список учётных записей пользователей (OPERATOR, ADMIN)
 *     tags: [Operator]
 *     security:
 *       - UserIdHeader: []
 *     responses:
 *       200:
 *         description: Массив профилей пользователей
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 */
app.get('/api/v1/operator/accounts', requireRole('OPERATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const users = await db.listAccountsByRole('USER');
    return res.status(200).json({ data: users.map(formatPublicAccount) });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/operator/accounts/{id}:
 *   patch:
 *     summary: Редактирование ФИО или блокировка пользователя (OPERATOR, ADMIN)
 *     tags: [Operator]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fullName:
 *                 type: string
 *               isBlocked:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Профиль пользователя обновлён
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       404:
 *         description: Пользователь не найден
 */
app.patch('/api/v1/operator/accounts/:id', requireRole('OPERATOR', 'ADMIN'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID.' } });
    }
    const target = await db.findAccountById(req.params.id);
    if (!target || target.role !== 'USER') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Учётная запись пользователя не найдена.' } });
    }

    const { fullName, isBlocked } = req.body || {};
    const fields = {};
    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 200) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректное значение fullName.' } });
      }
      fields.full_name = fullName.trim();
    }
    if (isBlocked !== undefined) {
      if (typeof isBlocked !== 'boolean') {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле isBlocked должно быть логическим (boolean).' } });
      }
      fields.is_blocked = isBlocked;
      if (isBlocked) fields.is_logged_in = false;
    }

    const updated = await db.updateAccount(req.params.id, fields);
    return res.status(200).json({ data: formatPublicAccount(updated) });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/admin/operators:
 *   get:
 *     summary: Список учётных записей операторов (только ADMIN)
 *     tags: [Admin]
 *     security:
 *       - UserIdHeader: []
 *     responses:
 *       200:
 *         description: Массив операторов
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 */
app.get('/api/v1/admin/operators', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const operators = await db.listAccountsByRole('OPERATOR');
    return res.status(200).json({ data: operators.map(formatPublicAccount) });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/admin/operators:
 *   post:
 *     summary: Создание новой учётной записи оператора (только ADMIN)
 *     tags: [Admin]
 *     security:
 *       - UserIdHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password, fullName]
 *             properties:
 *               email:
 *                 type: string
 *                 example: operator2@example.com
 *               password:
 *                 type: string
 *                 example: Pass12345!
 *               fullName:
 *                 type: string
 *                 example: Сидоров Пётр
 *     responses:
 *       201:
 *         description: Оператор создан
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       409:
 *         description: Email уже занят
 */
app.post('/api/v1/admin/operators', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { email, password, fullName } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim()) || email.length > 320) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат email.' } });
    }
    if (!isValidPassword(password)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный пароль.' } });
    }
    if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 200) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректное ФИО.' } });
    }

    const existing = await db.findAccountByEmail(email);
    if (existing) {
      return res.status(409).json({ error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Такой email уже используется.' } });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await db.createAccount({
      id: uuidv4(),
      email,
      passwordHash,
      fullName: fullName.trim(),
      role: 'OPERATOR',
      emailConfirmed: true
    });
    return res.status(201).json({ data: formatPublicAccount(created) });
  } catch (err) {
    next(err);
  }
});

/**
 * @openapi
 * /api/v1/admin/operators/{id}:
 *   patch:
 *     summary: Редактирование данных или блокировка оператора (только ADMIN)
 *     tags: [Admin]
 *     security:
 *       - UserIdHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fullName:
 *                 type: string
 *               isBlocked:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Профиль оператора обновлён
 *       400:
 *         description: Ошибка валидации
 *       401:
 *         description: Не авторизован
 *       403:
 *         description: Доступ запрещён
 *       404:
 *         description: Оператор не найден
 */
app.patch('/api/v1/admin/operators/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    if (!UUID_REGEX.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат UUID.' } });
    }
    const target = await db.findAccountById(req.params.id);
    if (!target || target.role !== 'OPERATOR') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Учётная запись оператора не найдена.' } });
    }

    const { fullName, isBlocked } = req.body || {};
    const fields = {};
    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 200) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректное ФИО.' } });
      }
      fields.full_name = fullName.trim();
    }
    if (isBlocked !== undefined) {
      if (typeof isBlocked !== 'boolean') {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле isBlocked должно быть логическим (boolean).' } });
      }
      fields.is_blocked = isBlocked;
      if (isBlocked) fields.is_logged_in = false;
    }

    const updated = await db.updateAccount(req.params.id, fields);
    return res.status(200).json({ data: formatPublicAccount(updated) });
  } catch (err) {
    next(err);
  }
});

// Обработка неизвестных маршрутов и глобальных ошибок
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Маршрут не найден.' } });
});

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Некорректный формат JSON.' } });
  }
  console.error('[Server Error]', err);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера.' } });
});

// Запуск сервера и генерация openapi.yaml
generateOpenApiYaml();
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Сервер WatchList запущен на http://localhost:${PORT}`);
    console.log(`Swagger UI доступен по адресу: http://localhost:${PORT}/api-docs`);
  });
});
