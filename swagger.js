const fs = require('fs');
const path = require('path');
const swaggerJsdoc = require('swagger-jsdoc');
const YAML = require('yaml');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'WatchList API — Трекер фильмов и сериалов',
      version: '1.0.0',
      description: 'REST API серверного приложения для учёта фильмов и сериалов, ведения личных списков просмотров, выставления оценок и отзывов (ЛР №3–4).'
    },
    servers: [
      {
        url: '/',
        description: 'Текущий сервер'
      }
    ],
    components: {
      securitySchemes: {
        UserIdHeader: {
          type: 'apiKey',
          in: 'header',
          name: 'X-User-Id',
          description: 'UUID авторизованной учётной записи'
        }
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', example: 'VALIDATION_ERROR' },
                message: { type: 'string', example: 'Некорректные входные данные' }
              }
            }
          }
        },
        Title: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', example: '22222222-2222-4222-8222-222222222201' },
            title: { type: 'string', example: 'Интерстеллар' },
            contentType: { type: 'string', enum: ['MOVIE', 'SERIES'], example: 'MOVIE' },
            genre: { type: 'string', example: 'Фантастика' },
            releaseYear: { type: 'integer', example: 2014 },
            description: { type: 'string', nullable: true, example: 'Научно-фантастический фильм о космосе.' }
          }
        },
        WatchlistEntry: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', example: '33333333-3333-4333-8333-333333333301' },
            accountId: { type: 'string', format: 'uuid', example: '11111111-1111-4111-8111-111111111101' },
            titleId: { type: 'string', format: 'uuid', example: '22222222-2222-4222-8222-222222222201' },
            status: { type: 'string', enum: ['PLANNED', 'WATCHING', 'WATCHED'], example: 'WATCHED' },
            rating: { type: 'integer', minimum: 1, maximum: 10, nullable: true, example: 9 },
            review: { type: 'string', nullable: true, example: 'Отличный фильм.' }
          }
        },
        AccountProfile: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', example: '11111111-1111-4111-8111-111111111101' },
            email: { type: 'string', format: 'email', example: 'user@example.com' },
            fullName: { type: 'string', example: 'Иванова Анна' },
            role: { type: 'string', enum: ['USER', 'OPERATOR', 'ADMIN'], example: 'USER' },
            emailConfirmed: { type: 'boolean', example: true },
            isBlocked: { type: 'boolean', example: false }
          }
        }
      }
    }
  },
  apis: [path.join(__dirname, 'server.js')]
};

const swaggerSpec = swaggerJsdoc(options);

// Автоматическая запись актуального openapi.yaml в корень проекта
function generateOpenApiYaml() {
  const yamlContent = YAML.stringify(swaggerSpec);
  fs.writeFileSync(path.join(__dirname, 'openapi.yaml'), yamlContent, 'utf8');
  console.log('[Swagger] Файл openapi.yaml успешно сгенерирован');
}

module.exports = { swaggerSpec, generateOpenApiYaml };
