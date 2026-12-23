# Подбор персонала

КТ-2 · Вариант 3

## Рабочие места

Рекрутер ведёт доску, назначает встречи и загружает PDF до 5 МБ. Интервьюер выставляет оценки. Руководитель принимает решение об оффере. Администратор просматривает журнал с поиском по сотруднику, действию и объекту. Расширения — Р6 (системная и ручная тема) и Р9 (аудит).

### Запуск из корня проекта в Bash

~~~sh
(umask 077; printf 'SECRET_KEY=%s\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 48)" "$(openssl rand -hex 32)" > .env)
docker compose up -d --build
docker compose logs web frontend
# После применения миграций
docker compose exec web python manage.py seed_demo
docker compose exec web python manage.py test --settings=config.settings.test
~~~

Файл .env создаётся один раз до инициализации базы. [Интерфейс](http://localhost:5174/) · [Django Admin](http://localhost:8100/admin/). Для локальных проверок нужны Node 24, Python 3.12, Ruff и pre-commit. Установка хуков после npm ci в frontend — команда pre-commit install в корне.

На локальном учебном стенде используются логины recruiter, interviewer, lead и admin с общим демонстрационным паролем `Demo-HR-2026`. Данные вымышлены. У admin есть доступ к аудиту без прав суперпользователя.

[Swagger](http://localhost:8100/api/docs/). Обновление контракта из корня проекта в Bash

~~~sh
docker compose exec -T web python manage.py spectacular --validate --fail-on-warn > schema.yml
cd frontend
npm ci
npm run api:types
npm run build
npm run lint
npm test
npx playwright install chromium
npm run e2e
~~~

## Роли и сценарии

1. Рекрутер открывает вакансию и определяет команду подбора.
2. Рекрутер регистрирует кандидата по адресу электронной почты.
3. Рекрутер прикрепляет к карточке резюме в PDF.
4. Рекрутер создаёт один отклик кандидата на каждую подходящую вакансию.
5. Рекрутер переводит отклик в скрининг на доске вакансии.
6. Рекрутер назначает интервью с проверкой занятости интервьюера.
7. Интервьюер просматривает только назначенных ему кандидатов.
8. Интервьюер выставляет оценку от 1 до 5 и записывает комментарий.
9. Руководитель изучает оценки по вакансиям своей команды.
10. Руководитель согласует оффер или фиксирует отказ.
11. Рекрутер фиксирует принятие предложения и просматривает журнал переходов.
12. Администратор управляет пользователями и группами через Django Admin.

## Состояния отклика

~~~mermaid
stateDiagram-v2
    [*] --> Новый
    Новый --> Скрининг
    Скрининг --> Интервью
    Интервью --> Оффер
    Оффер --> Принят
    Новый --> Отказ
    Скрининг --> Отказ
    Интервью --> Отказ
    Оффер --> Отказ
    Принят --> [*]
    Отказ --> [*]
~~~

## Связи данных

~~~mermaid
erDiagram
    User ||--o{ Vacancy : recruits
    User }o--o{ Vacancy : team
    Candidate ||--o{ Resume : uploads
    Vacancy ||--o{ Application : receives
    Candidate ||--o{ Application : submits
    Application ||--o{ Transition : records
    User ||--o{ Transition : performs
    Application ||--o{ Interview : schedules
    User ||--o{ Interview : conducts
    Interview ||--o| Assessment : result
~~~

## Контракт API

| Метод | Путь | Роль и действие |
|---|---|---|
| POST | /api/token/ | Вход по учётным данным |
| POST | /api/token/refresh/ | Обновление JWT |
| GET | /api/people/me/ | Профиль и группы сотрудника |
| GET, POST | /api/vacancies/ | Команда читает, рекрутер создаёт |
| GET | /api/vacancies/{id}/ | Карточка вакансии |
| GET, POST | /api/candidates/ | Список по правам, создание рекрутером |
| GET | /api/candidates/{id}/ | Карточка доступного кандидата |
| POST | /api/candidates/{id}/resumes/ | Рекрутер загружает PDF |
| GET | /api/resumes/{id}/ | Скачивание с проверкой доступа |
| GET, POST | /api/applications/ | Доска вакансии, создание рекрутером |
| GET | /api/applications/{id}/ | Отклик, история и allowed_transitions |
| POST | /api/applications/{id}/transition/ | Рекрутер или руководитель меняет этап |
| GET, POST | /api/interviews/ | Календарь по правам, назначение рекрутером |
| POST | /api/interviews/{id}/assessment/ | Назначенный интервьюер сохраняет оценку |
