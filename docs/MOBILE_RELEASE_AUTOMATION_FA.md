# راهنمای کاملاً خودکار و ساده (۱۰۰٪ با مرورگر گوشی، بدون نیاز به Termux یا کامپیوتر)

این راهنما مخصوص کاربرانی است که فقط یک **گوشی اندرویدی** دارند و نمی‌خواهند با Termux یا تایپ دستی کلیدهای پیچیده درگیر شوند.

---

## روش پیشنهادی: راه‌اندازی یک‌باره با یک کلیک در مرورگر گوشی (Zero-Termux)

### مرحله ۱ — ساخت یک توکن موقت (فقط یک‌بار)
1. در GitHub از منوی پروفایل بروید به:
   **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. **Repository access** را روی **Only select repositories** بگذارید و فقط همین مخزن (`AIinall`) را انتخاب کنید.
3. در **Repository permissions** این گزینه‌ها را روی **Read and write** بگذارید:
   - **Secrets**
   - **Variables**
   - *(اختیاری)* **Actions** (فقط اگر می‌خواهید بلافاصله بیلد APK/AAB امضاشده خودکار شروع شود)
4. توکن تولیدشده را کپی کنید.

### مرحله ۲ — ثبت توکن موقت در مخزن
1. وارد مخزن `AIinall` در GitHub شوید.
2. بروید به: **Settings → Secrets and variables → Actions → New repository secret**
3. نام را دقیقاً بنویسید: `BOOTSTRAP_ADMIN_TOKEN`
4. مقدار توکن را بچسبانید و **Add secret** را بزنید.

### مرحله ۳ — اجرای خودکار ساخت Keystore و تمام کلیدهای امن داخلی
1. در مخزن بروید به تب **Actions**.
2. گزینه **AIinALL One-Tap Secrets & Signing Setup (Zero-Termux)** را بزنید.
3. دکمه **Run workflow** را بزنید.
   - این Workflow روی سرورهای GitHub بدون نیاز به گوشی شما:
     - یک کلید امضای واقعی **RSA 4096-bit PKCS12** می‌سازد و هر ۵ کلید امضا (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_EXPECTED_CERT_SHA256`) را مستقیم در GitHub Secrets رمزنگاری و ذخیره می‌کند (کلید قبلی هرگز بدون تایید بازنویسی نمی‌شود).
     - کلیدهای امن داخلی برنامه (`SESSION_SECRET`, `POSTGRES_PASSWORD`, `OPENROUTER_BYOK_ENCRYPTION_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `ZARINPAL_WEBHOOK_SECRET`) را با `openssl rand` تولید و ذخیره می‌کند.
     - متغیرهای عمومی (`VITE_APP_NAME`, `VITE_DEFAULT_LOCALE`, `CORS_ALLOWED_ORIGINS`, `ZARINPAL_SANDBOX` و در صورت وارد کردن `VITE_API_BASE_URL`) را تنظیم می‌کند.
     - فایل موقت Keystore را بلافاصله با `shred` پاک می‌کند و گزارش امن وضعیت را نمایش می‌دهد.

### مرحله ۴ — حذف توکن موقت (بسیار مهم برای امنیت)
بلافاصله بعد از سبز شدن Workflow، `BOOTSTRAP_ADMIN_TOKEN` را از:
- **Settings → Secrets and variables → Actions**
- **Personal access tokens**
حذف کنید.

---

## ساخت خودکار APK و AAB امضاشده (همیشه و با یک کلیک)

بعد از انجام یک‌باره مراحل بالا:
- هر بار تغییری روی شاخه `main` ارسال شود، **APK و AAB امضاشده** به‌صورت خودکار ساخته و امضایشان (v2/v3 + `jarsigner` + `SHA-256`) تایید می‌شود.
- همچنین می‌توانید دستی بروید به **Actions → AIinALL Android Build & Release → Run workflow**:
  - `auto`: اگر کلیدهای امضا تنظیم باشند، **APK + AAB امضاشده** می‌سازد؛ در غیر این صورت **Debug APK قابل نصب** می‌سازد.
  - `release-signed`: فقط وقتی اجرا می‌شود که هر ۴ کلید امضا کامل باشند.
  - `create_github_release`: در صورت فعال کردن، فایل‌های APK و AAB امضاشده را در صفحه **Releases** مخزن هم قرار می‌دهد تا از گوشی خیلی راحت دانلود شوند.

---

## تنها کلیدهایی که متعلق به حساب‌های شخصی شما هستند (اختیاری)
کلیدهای سرویس‌های بیرونی متعلق به حساب شخصی شما هستند و **هیچ‌گاه نباید جعل یا داخل کد نوشته شوند**. فقط برای سرویس‌هایی که می‌خواهید روشن کنید، در **Settings → Secrets and variables → Actions** ثبتشان کنید:
- `GEMINI_API_KEY`
- `OPENROUTER_API_KEY`
- `NABEGHE_API_KEY`
- `IRANIAN_MEDIA_API_KEY`
- `TELEGRAM_BOT_TOKEN`
- `ZARINPAL_MERCHANT_ID`
- `DATABASE_URL`

برای دیدن وضعیت ثبت‌شدن نام همه کلیدها (بدون افشای مقدار): **Actions → AIinALL Secrets & Env Audit (Zero-Termux) → Run workflow**.

---

## روش جایگزین (در صورت دسترسی به Codespaces یا Termux)
```bash
gh auth login --web --scopes "repo,workflow" && bash scripts/android-release-setup.sh
```
برای ورود مخفی کلیدهای API بیرونی:
```bash
bash scripts/android-release-setup.sh --interactive-keys
```
برای به‌روزرسانی فقط کلیدهای داخلی بدون دست زدن به Keystore:
```bash
bash scripts/android-release-setup.sh --auto-secrets-only
```

---

## نکات مهم امنیتی
- هیچ کلید واقعی یا فایل Keystore داخل Git، لاگ‌ها یا Artifacts آپلود نمی‌شود.
- چون GitHub Secrets قابل دانلود مجدد نیستند، هنگام انتشار نهایی در **Google Play** حتماً گزینه **Play App Signing** را فعال کنید تا در آینده امکان بازیابی کلید آپلود وجود داشته باشد.
- اگر از Codespaces یا سیستم شخصی استفاده کردید، از پوشه `~/.aiinall-signing` یک پشتیبان آفلاین امن نگه دارید.
