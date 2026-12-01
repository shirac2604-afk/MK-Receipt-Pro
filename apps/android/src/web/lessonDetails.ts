import type {CloudLessonItem} from "../data/supabase/LessonCloudRepository";

export const attendanceOptions:ReadonlyArray<{value:CloudLessonItem["attendance"];label:string}>=[
 {value:"scheduled",label:"מתוכנן"},
 {value:"attended",label:"נכח/ה"},
 {value:"absent",label:"לא נכח/ה"},
 {value:"cancelled",label:"בוטל"},
 {value:"late_cancelled",label:"בוטל מאוחר"}
];

export function assertWebAttendance(value:string):asserts value is CloudLessonItem["attendance"]{
 if(!attendanceOptions.some(option=>option.value===value))throw new Error("INVALID_ATTENDANCE");
}

export function normalizeLessonDetails(summary:string,homework:string){
 if(summary.length>2000||homework.length>2000)throw new Error("LESSON_NOTES_TOO_LONG");
 return {summary:summary.trim(),homework:homework.trim()};
}
