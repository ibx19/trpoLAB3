const http = require('http');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

rl.question('Введите строку для проверки на палиндром: ', (userInput) => {
  const payload = JSON.stringify({ text: userInput });

  const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/v1/palindrome',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload)
    }
  };

  const req = http.request(options, (res) => {
    let responseData = '';

    res.on('data', (chunk) => {
      responseData += chunk;
    });

    res.on('end', () => {
      try {
        const parsed = JSON.parse(responseData);
        if (res.statusCode === 200 && parsed.data) {
          console.log(`Ответ сервера: ${parsed.data.message}`);
        } else if (parsed.error) {
          console.log(`Ошибка (${res.statusCode} ${parsed.error.code}): ${parsed.error.message}`);
        } else {
          console.log('Неожиданный ответ сервера:', responseData);
        }
      } catch (e) {
        console.log('Ошибка разбора ответа сервера:', responseData);
      }
      rl.close();
    });
  });

  req.on('error', (err) => {
    console.error('Не удалось подключиться к серверу:', err.message);
    rl.close();
  });

  req.write(payload);
  req.end();
});
