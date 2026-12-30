# Foundation 7.2 — תיקון PostgreSQL 42702

> **תיעוד היסטורי בלבד — אסור להריץ SQL ישן.** שינויי סכימת Supabase מתבצעים רק באמצעות migrations שנבדקו ואושרו תחת `supabase/migrations/`. אין להקים מסד חדש לפי מסמך זה.

השגיאה נבעה משמות לא חד־משמעיים בתוך פונקציית PostgreSQL:
id / status / receipt_number / issued_at הם גם שמות עמודות וגם שמות פלט של RETURNS TABLE.

התיקון:
- לכל קריאת עמודה נוסף alias מפורש.
- receipt_number_reservations נקראת r.
- receipt_sequences נקראת s.
- customers נקראת c.
- RETURN QUERY מחזיר משתנים מקומיים מפורשים.

תיקון זה הוא תיעוד היסטורי בלבד. קובץ ההנפקה הישן אורכב במסגרת #100 ואין להריץ אותו מחדש.
