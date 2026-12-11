# Aqua Spa

لوحة إدارة عربية لحجوزات السبا. تتضمن تقويمًا يوميًا للأخصائيين، إضافة المواعيد وتعديلها وإلغاءها، وقائمة الحجوزات وإدارة الخدمات وجداول الفريق.

## التشغيل المحلي

```sh
npm ci
npm run dev
```

افتح http://localhost:3000. في التطوير المحلي، يعمل المشروع افتراضيًا ببيانات تجريبية في ذاكرة الخادم وتُعاد تهيئتها عند إعادة تشغيله.

## ربط Firebase

1. أنشئ قاعدة Cloud Firestore، وأضف تطبيق ويب، وفعّل تسجيل الدخول بالبريد وكلمة المرور في Firebase Authentication.
2. انسخ `.env.example` إلى `.env.local` وأكمل القيم من المشروع نفسه. استخدم Application Default Credentials على الخادم. عند التشغيل المحلي، يمكن ضبط `GOOGLE_APPLICATION_CREDENTIALS` على مسار ملف حساب الخدمة خارج مجلد المشروع.
3. أنشئ حسابات الموظفين في Firebase Authentication ثم عيّن الدور لكل حساب. صلاحية `manager` تشمل إعدادات الخدمات والأخصائيين، وصلاحية `reception` تشمل الحجوزات.
4. في مشروع Firebase المخصص لـ Aqua Spa، طبّق قواعد `firestore.rules`. القواعد تمنع الوصول المباشر من تطبيقات العميل. القراءة والكتابة تتم من واجهة Next.js بعد التحقق من هوية الموظف ودوره.

```sh
node --env-file=.env.local scripts/set-role.mjs admin@example.com manager
node --env-file=.env.local scripts/set-role.mjs reception@example.com reception
firebase deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
```

سجّل الدخول بعد تعيين الدور. ابدأ بإضافة خدمة، ثم اربطها بأخصائي من صفحة الأخصائيين، وبعدها أضف المواعيد.

يسجّل الخادم حجوزات كل يوم في مستند بتوقيت الرياض. معاملات Firestore تمنع تداخل حجوزات الأخصائي وتحسب وقت التجهيز ضمن الفترة المحجوزة. يدعم الإصدار مواعيد ضمن يوم واحد وأوقات دوام أسبوعية. الوضع الافتراضي عند تشغيل نسخة الإنتاج هو Firebase.

## النشر على DigitalOcean App Platform

1. من **Settings → Environment Variables** أضف متغيرات `NEXT_PUBLIC_FIREBASE_*` الموجودة في `.env.example` باستخدام قيم إعداد تطبيق الويب في Firebase. اختر **Build and Run Time** لضمان توفرها عند تنفيذ `next build`.
2. أضف `FIREBASE_PROJECT_ID` في نطاق **Run Time**. إذا لم تتوفر Application Default Credentials على الخادم، أضف `FIREBASE_SERVICE_ACCOUNT_JSON` في نطاق **Run Time** مع تفعيل **Encrypt**، وضع فيه محتوى ملف JSON لحساب الخدمة. احتفظ بملف الحساب خارج Git.
3. أعد بناء التطبيق ونشره بعد حفظ المتغيرات.
# Aqua-spa
