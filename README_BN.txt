UMFT REMOTE DEVICE IMAGE CATALOG — আলাদা Cloudflare Worker প্যাকেজ

গুরুত্বপূর্ণ:
- এটি Android app ZIP নয়; এটি শুধু আলাদা Cloudflare Worker source package.
- পুরোনো multiflash Worker বা Android GitHub repository পরিবর্তন/overwrite করবেন না.
- Worker name: umft-device-image-catalog
- D1 binding: DB
- এই প্যাকেজে আপনার দেওয়া D1 ID এবং database name (শেষে ছোট হাতের l-সহ) বসানো হয়েছে.

আপনার ZIP-only GitHub upload পদ্ধতির জন্য:
1) GitHub-এ নতুন, আলাদা repository তৈরি করুন, যেমন UMFT-Remote-Device-Image-Catalog.
2) এই ZIP ফাইলটিকে repository root-এ একটি ফাইল হিসেবে upload করুন; ZIP extract করার দরকার নেই.
3) Cloudflare Dashboard > Workers & Pages > Create application থেকে নতুন Worker/Workers Builds তৈরি করে এই নতুন repository যুক্ত করুন.
4) Cloudflare Worker-এর নাম অবশ্যই wrangler.toml-এর নামের সঙ্গে হুবহু মিলিয়ে দিন: umft-device-image-catalog
5) Settings > Build > Build Configuration-এ:
   Root directory: /
   Build command:
   unzip -o UMFT-Remote-Device-Image-Catalog-Worker.zip -d worker-package
   Deploy command:
   npx wrangler@4.169.1 deploy --config worker-package/wrangler.toml
   (ZIP ফাইলের নাম বদলালে Build command-এও সেই নাম বসাতে হবে.)
6) Build/Deploy সফল হলে Worker URL হবে Cloudflare-এ দেখানো workers.dev URL.

D1 schema:
- Cloudflare Dashboard > Storage & databases > D1 SQL Database > umft-device-image-catalogl > Console/SQL Console খুলুন.
- এই ZIP-এর worker-package/schema.sql ফাইলের SQL সেখানে একবার execute করুন.

Runtime secrets (Worker deploy হওয়ার পর):
- CATALOG_SIGNING_PRIVATE_KEY_PKCS8_B64
- ADMIN_TOKEN
এগুলো Worker Settings > Variables and Secrets-এ Secret হিসেবে যোগ করবেন.
- Private signing key, Admin Token, Cloudflare account token কখনো GitHub-এ বা এই ZIP-এ রাখবেন না; কাউকে পাঠাবেন না.
- Public key Android app configuration-এ ব্যবহার হবে; private key নয়.

Health check:
https://YOUR-WORKER.workers.dev/health
Expected JSON: {"ok":true,"service":"UMFT Remote Device Image Catalog","version":"1"}

সীমাবদ্ধতা ও সতর্কতা:
- এই প্যাকেজ তৈরি ও ফাইল/কনফিগারেশন পরীক্ষা করা হয়েছে; আপনার Cloudflare account-এ deploy করা হয়নি.
- D1 database name-এ শেষে ছোট হাতের 'l' আছে বলে আপনার দেওয়া নাম হুবহু রাখা হয়েছে. Dashboard-এ নাম ভিন্ন হলে deploy-এর আগে wrangler.toml-এর database_name সংশোধন করতে হবে.
- schema.sql execute এবং runtime secrets configure না করা পর্যন্ত catalog endpoint সম্পূর্ণ কাজ করবে না.
- পুরোনো multiflash Worker-এ এই প্যাকেজ deploy করবেন না; আলাদা Worker ব্যবহার করুন.
