# MK Receipt Pro Android — Foundation 4

> **תיעוד היסטורי בלבד — אסור להריץ SQL ישן.** שינויי סכימת Supabase מתבצעים רק באמצעות migrations שנבדקו ואושרו תחת `supabase/migrations/`. אין להקים מסד חדש לפי מסמך זה.

בשלב זה נוספה תשתית ענן חיה עבור Supabase.

## מה נוסף
- Supabase Auth עם Session מתמשך
- מסך כניסה ויצירת חשבון
- business_members לשיוך משתמש לעסק
- Row Level Security לכל טבלאות העסק
- הרשאות Select Insert Update לפי business_id
- אין Delete Policy לקבלות
- RPC מאובטח לרישום מכשיר Android
- RPC מאובטח להקצאת מספר קבלה
- Repository אמיתי ללקוחות והוצאות
- Device ID נפרד לכל התקנת Android

## הגדרה היסטורית (הוצאה משימוש)
קובצי ה-bootstrap ההיסטוריים אורכבו במסגרת #100. אין להפעילם ואין ליצור סכימה או שיוך משתמשים לפי הוראות שלב זה. יש להשתמש בסביבת Staging קיימת ומאומתת.

## בטיחות
אין Service Role Key באפליקציה.
האפליקציה משתמשת רק ב Publishable Key וב JWT של המשתמש.
RLS היא שכבת ההרשאה המחייבת של הנתונים.
