# راهنمای ساده و بدون دردسر راه‌اندازی امن کلیدها و ساخت APK / AAB (مخصوص گوشی قدیمی)

این راهنما طوری طراحی شده که حتی با یک **گوشی اندرویدی قدیمی** و بدون نیاز به تایپ دستی کلیدهای طولانی، کلیدهای امنیتی و فایل‌های **APK و AAB امضاشده** را خودکار بسازید.

---

## روش اول: فقط با مرورگر گوشی (بدون Termux و بدون نصب هیچ ابزاری)

### الف) دیدن وضعیت کلیدها و متغیرها (فقط نام‌ها، بدون نمایش مقدار)
1. در GitHub وارد تب **Actions** شوید.
2. گزینه **AIinALL Secrets & Env Audit (Zero-Termux)** را بزنید.
3. دکمه **Run workflow** را بزنید تا جدول کامل فارسی/انگلیسی کلیدهای ثبت‌شده و باقی‌مانده نمایش داده شود.

### ب) ساخت خودکار APK (و در صورت تنظیم بودن ۴ کلید امضا، APK + AAB امضاشده)
1. در تب **Actions**، گزینه **AIinALL Android Build & Release** را بزنید.
2. دکمه **Run workflow** را بزنید و حالت `build_mode` را روی **`auto`** بگذارید:
   - اگر ۴ کلید امضا قبلاً ثبت شده باشند: **APK و AAB امضاشده و تاییدشده (v2/v3 + SHA-256)** خودکار ساخته می‌شوند.
   - اگر هنوز ثبت نشده باشند: **Debug APK قابل نصب** بدون خطا ساخته و آماده دانلود می‌شود.

---

## روش دوم: تولید خودکار تمام کلیدهای امن داخلی + کلید امضای انتشار (یک‌بار برای همیشه)

اگر گوشی قدیمی شما در Termux کند است، از **GitHub Codespaces** داخل مرورگر استفاده کنید (تمام پردازش روی سرور گیت‌هاب انجام می‌شود). در Termux یا Codespaces فقط همین یک دستور را اجرا کنید:

```bash
gh auth login --web --scopes "repo,workflow" && bash scripts/android-release-setup.sh
```

این اسکریپت بدون هیچ نمایش مقدار یا ذخیره ناامن، به صورت خودکار:
- اگر کلید امضای اندروید قبلاً وجود نداشته باشد، یک Keystore دائمی **RSA 4096-bit PKCS12** می‌سازد و ۵ سکرت امضا (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_EXPECTED_CERT_SHA256`) را مستقیماً در GitHub Secrets ثبت می‌کند.
- کلیدهای امن داخلی برنامه (`SESSION_SECRET`, `POSTGRES_PASSWORD`, `OPENROUTER_BYOK_ENCRYPTION_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `ZARINPAL_WEBHOOK_SECRET`) را با `openssl rand` تولید و ثبت می‌کند (هیچ کلید قبلی بازنویسی نمی‌شود).

### اگر می‌خواهید کلیدهای API سرویس‌های بیرونی را هم بدون دیده شدن روی صفحه ثبت کنید
کلیدهای سرویس‌های بیرونی (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `NABEGHE_API_KEY`, `IRANIAN_MEDIA_API_KEY`, `TELEGRAM_BOT_TOKEN`, `ZARINPAL_MERCHANT_ID`, `DATABASE_URL`) متعلق به حساب شخصی شما هستند و **هیچ‌گاه نباید جعل شوند**. برای ورود امن و مخفی آن‌ها:

```bash
bash scripts/android-release-setup.sh --interactive-keys
```

برای به‌روزرسانی فقط کلیدهای داخلی بدون دست زدن به Keystore:

```bash
bash scripts/android-release-setup.sh --auto-secrets-only
```

---

## نکات مهم امنیتی
- از پوشه `~/.aiinall-signing` یک **پشتیبان آفلاین امن** نگه دارید (اگر از Codespaces استفاده می‌کنید، قبل از حذف آن دانلودش کنید).
- فایل‌های Keystore و کلیدهای خصوصی هرگز داخل Git ذخیره نمی‌شوند و در CI پس از امضا با `shred` پاک می‌شوند.
- انتشار نهایی در **Google Play** یا **مایکت** عمداً دستی باقی مانده تا قبل از انتشار عمومی توسط خودتان بررسی شود.
