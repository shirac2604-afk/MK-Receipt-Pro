# Foundation 6 — אסמכתאות להוצאות

> **תיעוד היסטורי בלבד — אסור להריץ SQL ישן.** שינויי סכימת Supabase מתבצעים רק באמצעות migrations שנבדקו ואושרו תחת `supabase/migrations/`. אין להקים מסד חדש לפי מסמך זה.

נוסף:
- צילום אסמכתא מהמצלמה
- בחירת תמונה מהגלריה
- העלאה ל Supabase Storage פרטי
- נתיב לפי business_id / expense_id
- קישור האסמכתא להוצאה
- פתיחת אסמכתא באמצעות Signed URL זמני
- RLS על storage.objects לפי business_id

## בדיקת תשתית קיימת בלבד
יש לוודא ב-Staging שה-bucket `expense-attachments` פרטי ומוגן ב-RLS. אין להריץ את קובץ ה-SQL ההיסטורי, שאורכב במסגרת #100.
