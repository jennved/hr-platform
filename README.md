# Подбор персонала

КТ-2 · Вариант 3

[**Открыть демо HR-платформы и протестировать**](https://jennved.github.io/hr-platform/?v=dashboard3) · [Скачать демо для браузера](https://raw.githubusercontent.com/jennved/hr-platform/main/docs/hr-demo.zip)

**Это только демо.** Все данные вымышлены. Для проверки выберите роль, наведите указатель на день в календаре или нажмите на дату. Синим отмечены интервью, оранжевым — личные задачи. Кнопка «＋ Задача» добавляет задачу на выбранный день.

Календарь учитывает доступ сотрудника к собеседованиям. У администратора доступны личные задачи и аудит. Можно сменить роль и перемещать отклики между этапами. Изменения остаются в текущей вкладке. Для проверки авторизации и загрузки PDF нужен локальный запуск.

![Обзор рекрутера](docs/dashboard.png)

После входа открывается «Обзор». Карточки ведут в рабочие разделы, а столбцы графика откликов открывают нужный этап на доске. В блоке «Ближайшие события» можно выбрать встречу или задачу, чтобы перейти к её дате. Личные задачи хранятся в текущей вкладке.

![Доска откликов](docs/board.png)

В меню доступны разделы по должности. Кнопка «Просмотреть резюме» открывает профиль кандидата. В полной версии доступны просмотр и скачивание загруженных PDF, в демо показаны вымышленные резюме.

Для просмотра без сети распакуйте ZIP и откройте `hr-demo.html` в браузере.

[**Скачать текущий проект в ZIP**](https://github.com/jennved/hr-platform/archive/refs/heads/main.zip) · [Открыть схему API](https://raw.githubusercontent.com/jennved/hr-platform/main/schema.yml) · [Все версии](https://github.com/jennved/hr-platform/releases)

В ZIP находятся исходный код и инструкция запуска. Для запуска нужны Docker Compose v2, Bash и OpenSSL.

## Рабочие места

В полной версии Django проверяет логин и пароль. После входа приложение запрашивает профиль сотрудника и открывает соответствующий раздел. Сервер проверяет права при каждом запросе.

| Должность | Учебный логин | Рабочее место |
|---|---|---|
| Рекрутер | `recruiter` | Доска, вакансии, кандидаты, интервью и загрузка PDF до 5 МБ |
| Руководитель | `lead` | Отклики по вакансиям команды и решение об оффере |
| Интервьюер | `interviewer` | Назначенные встречи, комментарии и оценки |
| Администратор | `admin` | Журнал с поиском по сотруднику, действию и объекту |

В демо кнопка «Сменить роль» сохраняет изменения в текущей вкладке. «Сбросить демо» восстанавливает начальные данные.

 Расширения — Р6 (системная и ручная тема) и Р9 (аудит).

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

1. Рекрутер открывает вакансию и предоставляет доступ группе руководителей автоматически.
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
12. Администратор ищет действия сотрудников по объекту и имени в журнале React.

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
| GET | /api/people/ и /api/people/{id}/ | Список и карточка интервьюера |
| GET | /api/audit/ и /api/audit/{id}/ | Журнал администратора |
| GET | /api/interviews/{id}/ | Назначенная встреча |
| GET | /healthz/ | Состояние БД и версия |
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

## Учебный стенд HTTPS

Из корня клона в Bash с Docker Compose v2 и OpenSSL. Для локального запуска используется самоподписанный сертификат. Закрытый ключ и файл окружения остаются на машине. При первом запуске один раз создаются параметры стенда.

~~~sh
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout certs/localhost.key -out certs/localhost.crt
(umask 077; printf 'SECRET_KEY=%s\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 48)" "$(openssl rand -hex 32)" > .env.prod)
~~~

Версия стенда соответствует файлу VERSION выбранного тега.

~~~sh
stand() { APP_VERSION=$(cat VERSION) docker compose -p hr-prod --env-file .env.prod -f docker-compose.prod.yml "$@"; }
stand build web nginx
stand up -d
stand exec web python manage.py seed_demo --allow-demo
curl --cacert certs/localhost.crt https://localhost:8443/healthz/
(cd frontend && E2E_URL=https://localhost:8443 npm run e2e)
~~~

[Вход](https://localhost:8443/login). Маршруты /recruiter, /interviewer, /lead и /admin открываются через React. Закрытые PDF выдаются только через авторизованный API. Каталог media не публикуется напрямую. Для разработки и стенда используются разные тома PostgreSQL. Команда seed_demo предназначена только для изолированных учебных данных.

### Проверки и возврат версии

~~~sh
docker compose exec web python manage.py check
docker compose exec web python manage.py makemigrations --check
docker compose exec web sh -c 'python -m pip install coverage && coverage run --source=hiring,config --omit="*/migrations/*,*/test*.py" manage.py test --settings=config.settings.test && coverage report --fail-under=80'
~~~

У v0.2.1, v1.0.0 и v1.0.2 одинаковые миграции. После сборки образов обеих версий в одном клоне переключение сохраняет тома базы и резюме. Функция stand объявлена выше.

~~~sh
git switch --detach v0.2.1
stand build web nginx
stand up -d --wait
curl --cacert certs/localhost.crt https://localhost:8443/healthz/
git switch --detach v1.0.2
stand up -d --wait
curl --cacert certs/localhost.crt https://localhost:8443/healthz/
~~~
