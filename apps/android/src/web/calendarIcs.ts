import type {CloudLessonItem} from "../data/supabase/LessonCloudRepository";

type Lesson=Pick<CloudLessonItem,"lessonId"|"participantId"|"studentName"|"title"|"startsAt"|"endsAt"|"kind"|"attendance">;
const encoder=new TextEncoder();
const utc=(time:number)=>new Date(time).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
const escapeText=(value:string)=>value.replaceAll("\\","\\\\").replace(/\r\n|\r|\n/g,"\\n").replaceAll(";","\\;").replaceAll(",","\\,");

// RFC 5545 folds content lines at 75 UTF-8 octets (not 75 JS characters).
export function foldCalendarLine(line:string):string{
 let out="",length=0;
 for(const char of line){const bytes=encoder.encode(char).length;if(length+bytes>75){out+="\r\n ";length=1}out+=char;length+=bytes}
 return out;
}

export function buildLessonCalendarIcs(businessId:string,lessons:ReadonlyArray<Lesson>,generatedAt:Date,includeNames=false){
 if(!/^[0-9a-f-]{36}$/i.test(businessId)||Number.isNaN(generatedAt.getTime()))throw new Error("CALENDAR_INVALID_INPUT");
 const stamp=utc(generatedAt.getTime());
 const seen=new Set<string>(),lines=["BEGIN:VCALENDAR","VERSION:2.0","CALSCALE:GREGORIAN","METHOD:PUBLISH","PRODID:-//MK Receipt Pro//Lesson Calendar//HE"];
 for(const row of lessons){
  if(!/^[0-9a-f-]{36}$/i.test(row.lessonId)||!/^[0-9a-f-]{36}$/i.test(row.participantId))continue;
  if(row.attendance==="cancelled"||row.attendance==="late_cancelled")continue;
  // Group lessons have one participant per student; publish a single calendar event.
  const key=row.kind==="group"?row.lessonId:`${row.lessonId}-${row.participantId}`;
  if(seen.has(key))continue;
  const start=Date.parse(row.startsAt),end=Date.parse(row.endsAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<generatedAt.getTime()||end<=start)continue;
  seen.add(key);
  const summary=includeNames?`${row.title} · ${row.kind==="group"?"קבוצה":row.studentName}`:(row.kind==="group"?"שיעור קבוצתי":"שיעור");
  lines.push("BEGIN:VEVENT",`UID:${businessId}-${key}@mk-receipt-pro.local`,`DTSTAMP:${stamp}`,`DTSTART:${utc(start)}`,`DTEND:${utc(end)}`,`SUMMARY:${escapeText(summary)}`,
   "BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:-PT1H","DESCRIPTION:תזכורת לשיעור","END:VALARM","END:VEVENT");
 }
 lines.push("END:VCALENDAR");
 return {content:lines.map(foldCalendarLine).join("\r\n")+"\r\n",count:seen.size};
}

export function downloadLessonCalendarIcs(businessId:string,lessons:ReadonlyArray<Lesson>,includeNames=false){
 const now=new Date(),result=buildLessonCalendarIcs(businessId,lessons,now,includeNames);
 if(!result.count)throw new Error("CALENDAR_EMPTY");
 const url=URL.createObjectURL(new Blob([result.content],{type:"text/calendar;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download=`MK-Receipt-Pro-Lessons-${now.toISOString().slice(0,10)}.ics`;
 try{document.body.appendChild(link);link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000)}
 return result.count;
}
