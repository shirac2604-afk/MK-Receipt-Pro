import fs from "node:fs";
const read=path=>fs.readFileSync(path,"utf8");
const dashboard=read("src/screens/DashboardScreen.tsx");
const students=read("src/screens/StudentCloudScreen.tsx");
const checks=[
 [!dashboard.includes('go("תלמידים",{section:"schedule"})')&&!dashboard.includes('go("תלמידים",{section:"payments"})'),"hidden lesson and payment shortcuts are absent from the dashboard"],
 [students.includes('section==="schedule"?<CloudSchedulePanel')&&students.includes('section==="payments"?<CloudSchedulePanel'),"existing lesson and payment data screens remain intact"],
 [!students.includes('>יומן</Text>')&&!students.includes('>גבייה</Text>')&&students.includes('else if(requested==="schedule"||requested==="payments")setSection("students")'),"hidden tabs and old deep links resolve to the students view"],
 [dashboard.includes('navigation.navigate("דוחות")')&&dashboard.includes('ניהול תלמידים'),"student work and reports remain accessible from home"],
 [students.includes('useRoute')&&students.includes('route.params?.section'),"student center accepts focused student and group sections"]
];
let failed=false;for(const [ok,label]of checks){console.log(`${ok?"PASS":"FAIL"} ${label}`);if(!ok)failed=true;}if(failed)process.exit(1);
