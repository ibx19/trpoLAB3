const http = require('http');

const PORT = 3000;
const MAX_TEXT_LENGTH = 5000;
const MAX_BODY_BYTES = 64 * 1024; // 64 КиБ

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, code, message) {
  sendJson(res, statusCode, {
    error: { code, message }
  });
}

function checkPalindrome(rawText) {
  const cleaned = rawText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');

  if (cleaned.length === 0) {
    return {
      ok: false,
      error: 'После удаления пробелов и знаков препинания строка пуста.'
    };
  }

  const chars = Array.from(cleaned);
  const reversed = [...chars].reverse().join('');
  const isPalindrome = cleaned === reversed;

  return {
    ok: true,
    isPalindrome,
    message: isPalindrome ? 'является палиндромом' : 'не является палиндромом'
  };
}

const server = http.createServer((req, res) => {
  if (req.url !== '/api/v1/palindrome') {
    return sendError(res, 404, 'NOT_FOUND', 'Маршрут не найден.');
  }

  if (req.method !== 'POST') {
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Разрешён только метод POST.');
  }

  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return sendError(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Ожидается заголовок Content-Type: application/json.');
  }

  let body = '';
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_BODY_BYTES) {
      aborted = true;
      sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Размер тела запроса превышает 64 КиБ.');
      req.destroy();
      return;
    }
    body += chunk.toString('utf8');
  });

  req.on('end', () => {
    if (aborted) return;

    if (!body.trim()) {
      return sendError(res, 400, 'INVALID_JSON', 'Пустое тело запроса.');
    }

    let data;
    try {
      data = JSON.parse(body);
    } catch (e) {
      return sendError(res, 400, 'INVALID_JSON', 'Некорректный формат JSON.');
    }

    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return sendError(res, 400, 'INVALID_INPUT', 'Ожидается объект JSON.');
    }

    if (typeof data.text !== 'string') {
      return sendError(res, 400, 'INVALID_INPUT', 'Поле text обязательно и должно быть строкой.');
    }

    if (data.text.length > MAX_TEXT_LENGTH) {
      return sendError(res, 400, 'INVALID_INPUT', `Длина строки не должна превышать ${MAX_TEXT_LENGTH} символов.`);
    }

    const result = checkPalindrome(data.text);
    if (!result.ok) {
      return sendError(res, 400, 'INVALID_INPUT', result.error);
    }

    console.log(`Входная строка: "${data.text}" -> ${result.message}`);

    return sendJson(res, 200, {
      data: {
        isPalindrome: result.isPalindrome,
        message: result.message
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});
