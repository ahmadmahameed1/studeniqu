<div dir="rtl">

# STUDENIQU

אפליקציה לתמיכה בסטודנטים בניהול מטלות אקדמיות ותכנון למידה: ניהול משימות ומועדי הגשה, ותוכנית למידה יומית או שבועית שהמערכת מציעה והסטודנט מאשר.

**צוות הפרויקט:** אחמד מחאמיד | אדיאן נוגידאת | גיזאל גודי

**סטטוס:** פרויקט אקדמי. קיימת גרסה עובדת ראשונה של שתי יכולות הליבה, עם הרשמה והתחברות ושמירת הנתונים במסד נתונים.

## צפייה באפליקציה

**אונליין:** https://frontend-production-b9a64cb2.up.railway.app (Railway, הענף `main`). הכתובת הקודמת, https://ahmadmahameed1.github.io/studeniqu/, ממשיכה לעבוד.

נרשמים עם אימייל וסיסמה (או מתחברים), ואז לוחצים "טעינת נתוני דוגמה", "הצע תוכנית" ו"אישור ושמירה", כדי לראות את התוכנית ואת הגרפים. הנתונים נשמרים בחשבון, ורואים אותם בכל מחשב או טלפון אחרי התחברות.

## הרצה במחשב

הקוד מחולק לשתי תיקיות: `frontend/` (האתר) ו-`backend/` (ה-API). פקודות ההרצה נמצאות בהמשך, תחת "עבודה במחשב". ההתחברות עובדת רק מכתובת `http://localhost:8765`, ולא מפתיחת `index.html` כקובץ.

### פריסה לענן (Railway) ומסד נתונים (Neon)

בפרויקט `studeniqu` ב-Railway יש שתי סביבות, ובכל אחת שני services. לכל סביבה ענף git משלה וענף מסד נתונים נפרד ב-Neon (פרויקט "students q"), כך שניסויים ב-`dev` לא נוגעים בנתונים של פרודקשן:

| סביבה | ענף git | ענף Neon | frontend | backend |
|---|---|---|---|---|
| `production` | `main` | `production` | https://frontend-production-b9a64cb2.up.railway.app | https://backend-production-5dd934a6.up.railway.app |
| `dev` | `dev` | `dev` | https://frontend-dev-27575af1.up.railway.app | https://backend-dev-4dda6e27.up.railway.app |

דחיפה לענף פורסת אוטומטית את הסביבה שלו.

- **frontend** ([frontend/](frontend/)): האתר הסטטי ושרת Node קטן שמגיש אותו.
- **backend** ([backend/](backend/)): ה-API (Hono). הוא בודק את אסימון ההתחברות בכל בקשה, וכל משתמש קורא ושומר רק את הנתונים שלו.
- **מסד נתונים:** Lakebase Postgres ב-Neon. הטבלאות ב-[backend/db/schema.sql](backend/db/schema.sql): `tasks`, `student_settings` ו-`notes`.
- **הזדהות:** Neon Auth (אימייל וסיסמה). הדפדפן מקבל אסימון (JWT) קצר-מועד.
- **עדכונים בזמן אמת (Neon Realtime, בטא):** ה-backend "חותם" שאילתה חיה של הפתקים ([backend/src/notes-live.ts](backend/src/notes-live.ts)), והדפדפן נרשם אליה.
- **אחסון קבצים (Object Storage):** דלי פרטי בשם `documents`, למסמכים שסטודנטים ייבאו בעתיד. האפליקציה עוד לא משתמשת בו.

משתני הסביבה ב-Railway:

| service | משתנים |
|---|---|
| `backend` | `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_REALTIME_SECRET`, `ALLOWED_ORIGINS`, `PORT` |
| `frontend` | `AUTH_URL`, `API_URL`, `REALTIME_URL`, `PORT` (כתובות ציבוריות, לא סודות) |

עבודה במחשב (צריך Node.js 22.18 ומעלה ו-Neon CLI, ולהתחבר עם `neon login`):

```
cd backend
npm install
neon link --project-id shiny-dew-66514721   # פעם אחת
neon checkout dev                           # עובדים מול ענף dev; כותב backend/.env.local
npm run db:migrate                          # יוצר את הטבלאות בענף הנוכחי (בטוח להריץ שוב)
npm run dev                                 # ה-backend ב-http://localhost:8787

cd ../frontend
npm run dev                                 # ה-frontend ב-http://localhost:8765
```

כדי שה-frontend המקומי ידבר עם ה-backend המקומי, יוצרים `frontend/.env.local` עם `AUTH_URL`, `API_URL=http://localhost:8787` ו-`REALTIME_URL` של ענף `dev`. בלי הקובץ הזה הוא פונה לפרודקשן. ה-backend צריך גישה החוצה בפורט 5432.

שינוי במבנה הטבלאות מריצים קודם בענף `dev` של Neon, ולפני המיזוג ל-`main` גם בענף `production`.

אסור להעלות ל-git קובצי `.env` או כל מפתח אחר: הרפו ציבורי.

## תהליך עבודה בענפים

`feature/*` ← Pull Request ל-`dev` ← Pull Request מ-`dev` ל-`main`. הענף `main` הוא הגרסה היציבה: הוא נפרס לסביבת `production` ב-Railway, וגם מוצג ב-GitHub Pages. הענף `dev` נפרס לסביבת `dev`.

הבדיקות: פותחים את `frontend/tests/tests.html`. אם הדפדפן חוסם קבצים מקומיים, מריצים שרת סטטי מתיקיית הפרויקט ופותחים את הכתובת שלו.

## מה עובד בגרסה הזו

- **משימות ומועדי הגשה:** הוספה, עריכה ומחיקה; קורס, מועד ומשך משוער; סטטוס (לביצוע / בתהליך / הושלם); תתי-משימות; סימון משימות באיחור; ספירה לאחור עד מועד ההגשה ("היום", "מחר", "בעוד 3 ימים", "באיחור של 2 ימים").
- **תכנון למידה:** הצעת תוכנית יומית או שבועית לפי המועדים והזמינות; התראה על עומס והצעות לפתרון; שינוי ההצעה דרך צ׳אט (למשל "בלי יום שישי"); שמירה רק אחרי אישור; הצעה לתכנון מחדש כשמקטע שתוכנן עבר והמשימה לא הושלמה.
- **זמינות:** שעות פנויות לכל יום בשבוע.
- **סיכום:** משימות להיום, משימות באיחור, שעות בתוכנית המאושרת.
- **חשבון:** הרשמה, התחברות ויציאה (אימייל וסיסמה). הנתונים נשמרים במסד הנתונים מיד אחרי כל שינוי, ומוצג מצב השמירה. בהתחברות הראשונה, אם נשארו בדפדפן נתונים מגרסה קודמת, האפליקציה מציעה להעביר אותם לחשבון.
- **נתונים:** טעינת נתוני דוגמה בלחיצה, ייצוא כל הנתונים לקובץ JSON וייבוא שלהם בחזרה.
- **פתקים חיים (Realtime, ניסיוני):** פתקים קצרים שמתעדכנים בזמן אמת בכל המכשירים והלשוניות שבהם המשתמש מחובר, בלי רענון.
- **גרפים (ניסיוני):** שעות מתוכננות לפי יום מול שעות פנויות, משימות לפי סטטוס, ושעות שנותרו לפי קורס. אפשר להסתיר את הגרפים או להציג אותם כטבלה.

**חשוב:** סוכן התכנון בגרסה הזו הוא אלגוריתם מקומי ולא מודל AI. פרטים ב-[docs/PLAN.md](docs/PLAN.md).

## מבנה הפרויקט

| נתיב | תוכן |
|---|---|
| `frontend/index.html`, `frontend/css/` | ממשק המשתמש (עברית, RTL) |
| `frontend/js/` | קוד האפליקציה: תכנון (`planner.js`), צ׳אט (`chat.js`), נתונים (`data.js`), גרפים (`charts.js`), התחברות ו-API (`cloud.js`), תצוגה (`app.js`) |
| `frontend/js/config.js` | כתובות ציבוריות של פרודקשן. ב-Railway השרת מחליף אותן לפי הסביבה |
| `frontend/js/vendor/` | ספריות Neon Auth ו-Realtime לדפדפן (`npm run build:auth`, `npm run build:realtime`) |
| `frontend/server.mjs` | השרת שמגיש את האתר |
| `frontend/data/` | נתוני דוגמה, מבנה הנתונים והסבר ([frontend/data/README.md](frontend/data/README.md)) |
| `frontend/tests/` | בדיקות שרצות בדפדפן |
| `backend/src/` | ה-API: `server.ts` (הפעלה), `app.ts` (הנתיבים), `notes-live.ts` (שאילתה חיה) |
| `backend/db/` | מבנה מסד הנתונים וסקריפט שיוצר את הטבלאות |
| `backend/neon.ts` | הגדרת השירותים ב-Neon: הזדהות, אחסון קבצים ו-Realtime |
| `backend/scripts/realtime-proof.ts` | בדיקה מקצה לקצה של Realtime (`npm run realtime:proof`) |
| `index.html` | הפניה מ-GitHub Pages אל `frontend/` |
| `docs/SPEC.md` | מסמך האפיון (1 בנובמבר 2026) |
| `docs/PLAN.md` | תוכנית המימוש |

## מדד הצלחה

לפחות 40% חיסכון בזמן תכנון הלמידה לעומת תכנון ידני (יעד עתידי, לא תוצאה מדודה).

</div>
