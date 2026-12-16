-- Скрипт 1: Создание базы данных, схемы и таблиц для системы «Трекер фильмов и сериалов» (WatchList)
-- СУБД: Microsoft SQL Server

IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = N'WatchListDB')
BEGIN
    CREATE DATABASE WatchListDB;
END
GO

USE WatchListDB;
GO

-- Создание пользовательской схемы приложения
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'watchlist')
BEGIN
    EXEC('CREATE SCHEMA watchlist');
END
GO

-- Удаление таблиц при повторном запуске (в обратном порядке зависимостей)
IF OBJECT_ID(N'watchlist.watchlist_entries', N'U') IS NOT NULL DROP TABLE watchlist.watchlist_entries;
IF OBJECT_ID(N'watchlist.titles', N'U') IS NOT NULL DROP TABLE watchlist.titles;
IF OBJECT_ID(N'watchlist.accounts', N'U') IS NOT NULL DROP TABLE watchlist.accounts;
GO

-- 1. Таблица учётных записей (accounts)
CREATE TABLE watchlist.accounts (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    email NVARCHAR(320) NOT NULL UNIQUE,
    password_hash NVARCHAR(255) NOT NULL,
    full_name NVARCHAR(200) NOT NULL,
    role NVARCHAR(16) NOT NULL CHECK (role IN ('USER', 'OPERATOR', 'ADMIN')),
    email_confirmed BIT NOT NULL DEFAULT 0,
    is_logged_in BIT NOT NULL DEFAULT 0,
    is_blocked BIT NOT NULL DEFAULT 0,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 2. Таблица каталога фильмов и сериалов (titles)
CREATE TABLE watchlist.titles (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    title NVARCHAR(250) NOT NULL,
    content_type NVARCHAR(10) NOT NULL CHECK (content_type IN ('MOVIE', 'SERIES')),
    genre NVARCHAR(100) NOT NULL,
    release_year SMALLINT NOT NULL CHECK (release_year >= 1888 AND release_year <= 2100),
    description NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 3. Таблица записей списка просмотров пользователя (watchlist_entries)
CREATE TABLE watchlist.watchlist_entries (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    account_id UNIQUEIDENTIFIER NOT NULL,
    title_id UNIQUEIDENTIFIER NOT NULL,
    status NVARCHAR(20) NOT NULL CHECK (status IN ('PLANNED', 'WATCHING', 'WATCHED')),
    rating SMALLINT NULL CHECK (rating IS NULL OR (rating >= 1 AND rating <= 10)),
    review NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_watchlist_account FOREIGN KEY (account_id)
        REFERENCES watchlist.accounts(id) ON DELETE CASCADE,
    CONSTRAINT FK_watchlist_title FOREIGN KEY (title_id)
        REFERENCES watchlist.titles(id) ON DELETE CASCADE,
    CONSTRAINT UQ_watchlist_account_title UNIQUE (account_id, title_id)
);
GO
