# Cocogramm 💗

Розовый мессенджер с подарками, как в Telegram. Настоящие люди, тёплые чаты, монеты и 12 подарков. Сервер работает в облаке: установите приложение или откройте сайт, зарегистрируйтесь по почте и общайтесь с любого устройства. Есть аудио- и видеозвонки, а также push-уведомления на Android, iPhone и компьютер.

- **Сайт:** `https://cocogramm-pink-2026.onrender.com/`
- **Лендинг:** `https://cocogramm-pink-2026.onrender.com/site/`
- **Здоровье сервера:** `https://cocogramm-pink-2026.onrender.com/api/health`

> Имя `cocogramm-pink-2026` предварительное. Если Render выдал другой адрес, выполните `node tools/set-server.js https://новый-адрес` и пересоберите приложения. Адрес также продублирован в `ios-native/main.m` — скрипт обновит его сам.

## Как устроено

| Часть | Где работает |
| --- | --- |
| Сервер Node.js + WebSocket | Render, бесплатный web service |
| База и файлы | Neon Postgres: состояние в JSONB, вложения в bytea |
| Письма с кодами | Brevo HTTP API, 300 писем в день бесплатно |
| Сайт, PWA, лендинг | Отдаёт тот же Node.js-сервер из папки `web` |
| Windows / Android / iPhone | Клиенты подключаются к облачному адресу |

Регистрация занимает полминуты: имя, ник, почта, пароль. На почту приходит код — как в Telegram, только письмом. При входе с нового устройства сервер снова просит код. Текущая сессия при этом не прерывается.

## Звонки и уведомления

- **Звонки.** В личном чате нажмите телефон или камеру. Сигналинг идёт через WebSocket, медиа — напрямую по WebRTC (STUN Google + публичный TURN Open Relay). Нужны разрешения на микрофон и камеру, оба собеседника должны быть онлайн.
- **Push на Android.** APK открывает облачный сайт через Chrome (TWA), поэтому уведомления приходят даже когда приложение закрыто. Разрешение запрашивается в настройках Cocogramm.
- **Push на iPhone.** Нужна установленная PWA на iOS 16.4+: Safari → «Поделиться» → «На экран Домой» → включить уведомления в настройках. Неподписанная IPA не может получать APNs-push без платного Apple Developer, но звонки и чаты в ней работают.
- **Push на ПК.** В Windows-клиенте работают нативные уведомления Electron и бейдж непрочитанных; в браузере — Web Push через service worker.
- **Ключи VAPID** генерируются сервером при первом запуске и хранятся в базе (`db.vapid`), поэтому подписки не ломаются после перезапуска Render.

## Что нужно создать

1. **GitHub** — репозиторий с кодом (можно приватный).
2. **Render** — аккаунт https://render.com, вход через GitHub.
3. **Neon** — аккаунт https://neon.tech, бесплатный проект Postgres (0,5 ГБ).
4. **Brevo** — аккаунт https://brevo.com, подтверждённый отправитель и API-ключ.

Все четыре бесплатны. Платная карта не нужна.

## Деплой за 15 минут

### 1. Neon

1. Создайте проект в https://console.neon.tech.
2. Откройте **Connect** и скопируйте строку подключения вида
   `postgresql://user:password@ep-...neon.tech/neondb?sslmode=require`.
3. Сохраните её — это `DATABASE_URL`.

Таблицы создадутся сами при первом запуске сервера.

### 2. Brevo

1. Зарегистрируйтесь в https://brevo.com.
2. **Senders, Domains & IPs → Senders** → добавьте адрес, с которого будут уходить письма. Подтвердите его по ссылке из письма.
3. **Transactional → SMTP & API → API Keys** → создайте ключ.
4. Сохраните ключ (`BREVO_API_KEY`) и адрес отправителя (`MAIL_FROM`).

Без подтверждённого отправителя Brevo не отправит письмо. В бесплатном тарифе 300 писем в день — для небольшого круга общения хватает.

### 3. GitHub

```powershell
cd E:\dev\cocogramm
git init
git add .
git commit -m "Cocogramm cloud"
git branch -M main
git remote add origin https://github.com/ВАШ_ЛОГИН/cocogramm.git
git push -u origin main
```

В репозиторий не попадут `node_modules`, `dist`, `data`, `.env` и большой EXE. APK, IPA и части EXE лежат в `downloads` и уедут вместе с кодом.

### 4. Render

1. https://dashboard.render.com → **New → Blueprint**.
2. Подключите GitHub и выберите репозиторий `cocogramm`.
3. Render прочитает `render.yaml` и предложит сервис `cocogramm-pink-2026` на бесплатном плане.
4. Заполните секреты:
   - `DATABASE_URL` — строка из Neon;
   - `BREVO_API_KEY` — ключ Brevo;
   - `MAIL_FROM` — подтверждённый адрес отправителя.
5. Нажмите **Apply**. Первый деплой занимает 2–4 минуты.

После деплоя откройте:

```
https://ИМЯ-СЕРВИСА.onrender.com/api/health
```

Должно быть:

```json
{ "ok": true, "name": "Cocogramm", "storage": "postgres", "email": true }
```

Если `storage: "json"` — не задан `DATABASE_URL`. Если `email: false` — не заданы `BREVO_API_KEY` или `MAIL_FROM`.

Проверка проекта:

```powershell
node tools/check-deploy.js https://ИМЯ-СЕРВИСА.onrender.com
```

### Деплой вручную

Если Render не подхватывает пуш сам, откройте **Actions → Deploy Cocogramm to Render → Run workflow**. Workflow вызывает Render API и запускает сборку. Для него в GitHub Secrets должен лежать `RENDER_API_KEY` (Render Dashboard → Account Settings → API Keys).

### 5. Адрес в приложениях

Откройте `web/js/config.js` или выполните:

```powershell
node tools/set-server.js https://ИМЯ-СЕРВИСА.onrender.com
```

Скрипт обновит `web/js/config.js` и константу `CocogrammServerURL` в `ios-native/main.m`. Затем пересоберите APK, IPA и Windows-клиент. Веб-версия и PWA всегда используют адрес, с которого открыты, — их пересобирать не нужно.

## Перенос старых данных

Старый EXE хранит данные в `%APPDATA%\Cocogramm\data`. Там же лежат `db.json` и папка `media`.

1. Закройте старый Cocogramm, чтобы файлы не менялись во время переноса.
2. Выполните:

```powershell
cd E:\dev\cocogramm
$env:DATABASE_URL="postgresql://..."
node tools/migrate-to-postgres.js --from "$env:APPDATA\Cocogramm\data"
```

Скрипт перенесёт аккаунты, переписку, подарки, сессии и файлы. Если в облаке уже есть аккаунты, он откажется перезаписывать без `--force`.

Старые аккаунты без почты входят по паролю и получают предложение добавить почту. После подтверждения почты новый вход с другого устройства будет с кодом.

## Скачивание приложений

| Платформа | Файл | Как установить |
| --- | --- | --- |
| Windows | `downloads/Cocogramm.exe` | Portable. Файл больше 100 МБ, поэтому в репозитории лежит разрезанным на части — сервер склеивает его при скачивании. |
| Android | `downloads/Cocogramm.apk` | TWA: открывает облачный сайт через Chrome. Разрешить установку из неизвестных источников. |
| iPhone | `downloads/Cocogramm-unsigned.ipa` | Подписать своим Apple ID через Sideloadly или AltStore. Для push лучше установить PWA на iOS 16.4+. |
| Веб / PWA | `https://.../` | Открыть в браузере, на iPhone — «На экран Домой». |

### Windows EXE и лимит GitHub

GitHub не принимает файлы больше 100 МБ. Готовый EXE (~106 МБ) автоматически режется скриптом `tools/split-exe.js` на части по 45 МБ. Они лежат в `downloads` и уезжают в репозиторий. Сервер отдаёт по адресу `/downloads/Cocogramm.exe` обычный файл: читает `Cocogramm.exe.json`, проверяет размеры и склеивает части на лету.

```powershell
npm.cmd run build:win   # собрать EXE
npm.cmd run split:exe   # разрезать для GitHub
```

Ссылка для пользователей не меняется: `https://ИМЯ-СЕРВИСА.onrender.com/downloads/Cocogramm.exe`.

Если EXE стал меньше 100 МБ, можно просто положить его в `downloads/Cocogramm.exe` и не резать.

### iPhone IPA

Готовый файл: [downloads/Cocogramm-unsigned.ipa](downloads/Cocogramm-unsigned.ipa) или прямая ссылка с сервера:

```
https://cocogramm-pink-2026.onrender.com/downloads/Cocogramm-unsigned.ipa
```

Это настоящий iOS-бандл `Payload/Cocogramm.app` с arm64-бинарём, иконкой, разрешениями камеры и микрофона. iOS не устанавливает неподписанные IPA простым нажатием — Apple требует подпись. Бесплатный путь:

1. Установите на компьютер iTunes (или «Apple Devices») и [Sideloadly](https://sideloadly.io/).
2. Подключите iPhone кабелем и нажмите «Доверять этому компьютеру».
3. Перетащите IPA в Sideloadly, введите свой Apple ID и нажмите Start.
4. На iPhone: Настройки → Основные → VPN и управление устройством → доверьте профилю разработчика.
5. iOS 16+: Настройки → Конфиденциальность и безопасность → Режим разработчика → включите и перезагрузите телефон.

Бесплатный Apple ID подписывает приложение на 7 дней, дальше подпись продлевают Sideloadly или AltStore. Фоновый push в такой IPA технически невозможен: для APNs нужен платный Apple Developer ($99/год). Чаты, подарки, аудио- и видеозвонки в IPA работают.

Если нужна сборка из исходников — три способа:

1. **На Windows — без Mac и Xcode.** Нужны LLVM (`clang` + `ld64.lld`) и iOS SDK в `build-tools/sdks/iPhoneOS16.5.sdk`. Запустите:

   ```powershell
   node tools/build-ipa-windows.js
   ```

   Скрипт компилирует `ios-native/main.m`, собирает `Payload/Cocogramm.app`, упаковывает IPA в `ios-native/build/` и сразу копирует его в `downloads/Cocogramm-unsigned.ipa`. Если SDK лежит в другом месте, задайте `IOS_SDK=<путь к .sdk>`.

2. **На macOS с Xcode Command Line Tools:**

   ```bash
   cd ios-native
   bash build.sh
   ```

   Готовый файл: `ios-native/build/Cocogramm-unsigned.ipa`. Скопируйте его в `downloads/Cocogramm-unsigned.ipa`.

3. **GitHub Actions** — workflow `.github/workflows/build-ios-native.yml` собирает IPA на macOS-раннере и складывает в артефакты. Это самый простой путь, если не хочется ставить LLVM, но macOS-раннеры иногда долго стоят в очереди.

Ещё есть **Capacitor-проект** (`ios/`) — полноценная сборка через Xcode. Workflow `.github/workflows/build-ios.yml` собирает IPA на macOS-раннере GitHub и складывает в артефакты.

Во всех случаях IPA не подписан. Установка — через Sideloadly или AltStore.

## Локальная разработка

```powershell
cd E:\dev\cocogramm
npm.cmd install
npm.cmd start
```

Откройте http://localhost:8787. Без `DATABASE_URL` данные лежат в `data/db.json`, без Brevo код печатается в консоль и показывается в интерфейсе как тестовый.

```powershell
npm.cmd run test:server      # 27 e2e-проверок сервера
node test/call-e2e.js        # 9 проверок сигналинга звонков
node test/call-browser-e2e.js # звонки в двух окнах Chrome (видео и аудио)
npm.cmd run check:deploy      # проверка файлов и настроек
npm.cmd run build:apk         # Android APK
npm.cmd run build:ipa         # iPhone IPA (Windows, нужны LLVM и iOS SDK)
npm.cmd run build:win         # Windows EXE (Electron)
npm.cmd run build:all         # APK + EXE + копии в downloads
```

Требования для APK: Node.js, JDK 21, Android SDK Platform 37 и Build-Tools 37.

Для подписи APK нужны `android/cocogramm.keystore` и `android/keystore.properties`. Они не попадают в репозиторий — храните их в надёжном месте: без ключа нельзя выпускать обновления приложения.

## Экономика и подарки

- Стартовый баланс: **2000 монет**.
- Ежедневный бонус: **+250 монет** раз в 24 часа.
- Промокоды (один раз на аккаунт):
  - `COCO2026` — 5000 монет
  - `PINKLOVE` — 2500 монет
  - `ROSELOVE` — 1000 монет
- 12 подарков: от «Розы» за 100 до «Ракеты» за 7000.
- Подарки отправляются только в личных чатах. В группах — обычные сообщения.
- Получатель может обменять подарок обратно в монеты: возвращается **70%** цены.

## Возможности

- Личные чаты и группы, ответы, реакции, редактирование и удаление.
- Фото и файлы до 25 МБ.
- Прочтения, «печатает…», онлайн-статусы, поиск людей.
- Профиль с аватаром и био, тёмная и светлая розовая тема, звуки.
- Регистрация и вход с подтверждением почты.
- PWA: установка на телефон и рабочий стол, офлайн-оболочка.
- Лендинг с загрузками: `/site/`.

## Ограничения

- Бесплатный Render засыпает после ~15 минут без запросов. Первый вход может занять до минуты — это нормально.
- Neon бесплатно даёт 0,5 ГБ. Вложения хранятся в базе, поэтому тяжёлые файлы быстро расходуют место.
- Brevo бесплатно отправляет 300 писем в день.
- IPA не подписан: без Sideloadly/AltStore установить его на iPhone нельзя. PWA ставится без подписи.
- Нет ботов, звонков и видеосвязи — только реальные люди и переписка.

---

Сделано с любовью и розовыми лепестками. Cocogramm · 2026
