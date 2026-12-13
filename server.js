const http = require('http');

const PORT = 3000;
const MAX_LENGTH = 1000;

function checkPalindrome(rawText) {
  const cleaned = rawText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');

  if (cleaned.length === 0) {
    return {
      ok: false,
      error: 'Строка не содержит букв или цифр для проверки'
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
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'POST' && req.url === '/api/palindrome') {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 10000) {
        req.destroy();
      }
    });

    req.on('end', () => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Некорректный формат JSON' }));
        return;
      }

      if (!data || typeof data.text !== 'string') {
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Поле "text" обязательно и должно быть строкой' }));
        return;
      }

      if (data.text.length > MAX_LENGTH) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: `Максимальная длина строки — ${MAX_LENGTH} символов` }));
        return;
      }

      const result = checkPalindrome(data.text);
      if (!result.ok) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: result.error }));
        return;
      }

      console.log(`Получена строка: "${data.text}" -> Результат: ${result.message}`);

      res.writeHead(200);
      res.end(JSON.stringify({
        text: data.text,
        isPalindrome: result.isPalindrome,
        result: result.message
      }));
    });
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Маршрут не найден' }));
});

server.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});
