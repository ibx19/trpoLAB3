-- Скрипт 2: Заполнение таблиц начальными данными (WatchListDB)
-- Пароль для всех тестовых учётных записей: Pass12345!

USE WatchListDB;
GO

DELETE FROM watchlist.watchlist_entries;
DELETE FROM watchlist.titles;
DELETE FROM watchlist.accounts;
GO

-- Учётные записи (USER, OPERATOR, ADMIN)
INSERT INTO watchlist.accounts (id, email, password_hash, full_name, role, email_confirmed, is_logged_in, is_blocked)
VALUES
    ('11111111-1111-4111-8111-111111111101', N'user@example.com',     N'$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', N'Иванова Анна',    N'USER',     1, 0, 0),
    ('11111111-1111-4111-8111-111111111102', N'operator@example.com', N'$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', N'Петрова Мария',   N'OPERATOR', 1, 0, 0),
    ('11111111-1111-4111-8111-111111111103', N'admin@example.com',    N'$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', N'Смирнов Алексей', N'ADMIN',    1, 0, 0);
GO

-- Каталог произведений (фильмы и сериалы)
INSERT INTO watchlist.titles (id, title, content_type, genre, release_year, description)
VALUES
    ('22222222-2222-4222-8222-222222222201', N'Интерстеллар',         N'MOVIE',  N'Фантастика', 2014, N'Научно-фантастический фильм о космической экспедиции сквозь червоточину.'),
    ('22222222-2222-4222-8222-222222222202', N'Очень странные дела',  N'SERIES', N'Фантастика', 2016, N'Мистический сериал о событиях в небольшом городке Хоукинс в 1980-х годах.'),
    ('22222222-2222-4222-8222-222222222203', N'Начало',               N'MOVIE',  N'Триллер',    2010, N'Фантастический триллер о проникновении в сны для кражи и внедрения идей.');
GO

-- Записи личного списка пользователя Ивановой Анны
INSERT INTO watchlist.watchlist_entries (id, account_id, title_id, status, rating, review)
VALUES
    ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201', N'WATCHED',  9,    N'Отличный фильм с сильной музыкой и сюжетом.'),
    ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222202', N'WATCHING', NULL, NULL),
    ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', N'PLANNED',  NULL, NULL);
GO
