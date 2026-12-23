import React,{useState} from "react";
import {Alert,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from "react-native";
import {useAuth} from "../context/AuthContext";
import {theme} from "../theme/theme";
import {MAX_PASSWORD_LENGTH,MIN_NEW_PASSWORD_LENGTH,passwordErrorMessage,validateNewPassword,type NewPasswordValidationError} from "../auth/passwordPolicy";
import {AuthService} from "../auth/AuthService";

const recoveryErrorMessages:Record<string,string>={
 AUTH_RECOVERY_REQUEST_COOLDOWN:"כדי להגן על החשבון, יש להמתין דקה לפני בקשה נוספת.",
 AUTH_RECOVERY_REQUEST_LIMIT:"בוצעו יותר מדי בקשות לשחזור. יש לנסות שוב מאוחר יותר.",
 AUTH_RECOVERY_REQUEST_FAILED:"לא ניתן להתחיל כרגע את תהליך השחזור. יש לנסות שוב מאוחר יותר.",
 AUTH_RECOVERY_INVALID_CODE:"הקוד לא תקין או שפג תוקפו. בקשי קוד חדש ונסי שוב.",
 AUTH_RECOVERY_INVALID_LINK:"קישור השחזור אינו תקף או שפג תוקפו. יש לבקש קישור חדש.",
 AUTH_RECOVERY_SESSION_INVALID:"קישור השחזור אינו תקף או שפג תוקפו. יש לבקש קישור חדש.",
 AUTH_RECOVERY_PASSWORD_UPDATE_FAILED:"לא ניתן לעדכן את הסיסמה. יש לבקש קישור חדש ולנסות שוב.",
 AUTH_RECOVERY_SIGNOUT_FAILED:"הסיסמה עודכנה, אך ניתוק ההתחברויות לא הושלם. יש לבקש קישור חדש ולנסות שוב."
};

export default function AuthScreen(){
 const {signIn,signUp,recoveryActive,beginPasswordRecoveryWithCode,completePasswordRecovery,clearPasswordRecovery}=useAuth();
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [busy,setBusy]=useState(false);
 const [recoveryOpen,setRecoveryOpen]=useState(false);
 const [recoveryBusy,setRecoveryBusy]=useState(false);
 const [recoverySent,setRecoverySent]=useState(false);
 const [recoveryCode,setRecoveryCode]=useState("");
 const [recoveryPassword,setRecoveryPassword]=useState("");
 const [recoveryPasswordConfirmation,setRecoveryPasswordConfirmation]=useState("");
 const [acceptedLegal,setAcceptedLegal]=useState(false);

 async function run(mode:"signin"|"signup"){
  if(!email.trim()||!password){Alert.alert("חסרים פרטים","יש להזין אימייל וסיסמה.");return;}
  if(mode==="signup"){
    if(!acceptedLegal){Alert.alert("נדרש אישור","כדי ליצור חשבון יש לאשר את תנאי השימוש ואת מדיניות הפרטיות.");return;}
    const passwordError=validateNewPassword(email,password);
    if(passwordError){Alert.alert("הסיסמה אינה מתאימה",passwordErrorMessage(passwordError));return;}
  }
  if(busy)return;
  setBusy(true);
  try{if(mode==="signin")await signIn(email,password);else await signUp(email,password)}
  catch(e){
    const errorCode=e instanceof Error?e.message:"";
    const isPasswordError=errorCode.startsWith("AUTH_PASSWORD_");
    const message=isPasswordError?passwordErrorMessage(errorCode as NewPasswordValidationError):(errorCode||"שגיאה לא ידועה");
    Alert.alert("התחברות נכשלה",message);
  }finally{setBusy(false)}
 }

 async function requestRecovery(){
  if(!email.trim()){Alert.alert("חסר אימייל","יש להזין את כתובת האימייל של החשבון.");return;}
  setRecoveryBusy(true);
  try{
    await AuthService.requestPasswordRecovery(email);
    setRecoverySent(true);
    Alert.alert("בדקי את תיבת הדואר","אם קיימת כתובת חשבון תואמת, נשלח אליה קישור מאובטח לשינוי הסיסמה.");
  }catch(e){
    const code=e instanceof Error?e.message:"";
    Alert.alert("שחזור סיסמה",recoveryErrorMessages[code]||recoveryErrorMessages.AUTH_RECOVERY_REQUEST_FAILED);
  }finally{setRecoveryBusy(false)}
 }

 async function completeRecovery(){
  if(!recoveryPassword||!recoveryPasswordConfirmation){Alert.alert("חסרים פרטים","יש למלא את שתי הסיסמאות.");return;}
  if(recoveryPassword!==recoveryPasswordConfirmation){Alert.alert("אימות סיסמה","הסיסמאות אינן תואמות.");return;}
  setRecoveryBusy(true);
  try{await completePasswordRecovery(recoveryPassword);setRecoveryPassword("");setRecoveryPasswordConfirmation("");Alert.alert("הסיסמה עודכנה","הסיסמה עודכנה וכל ההתחברויות נותקו. אפשר להתחבר מחדש.");}
  catch(e){const code=e instanceof Error?e.message:"";const isPolicyError=code.startsWith("AUTH_PASSWORD_");Alert.alert("שחזור סיסמה",isPolicyError?passwordErrorMessage(code as NewPasswordValidationError):recoveryErrorMessages[code]||recoveryErrorMessages.AUTH_RECOVERY_PASSWORD_UPDATE_FAILED);}
  finally{setRecoveryBusy(false)}
 }

 async function verifyRecoveryCode(){
  if(!/^[0-9]{6,8}$/.test(recoveryCode.trim())){
   Alert.alert("קוד שחזור",recoveryErrorMessages.AUTH_RECOVERY_INVALID_CODE);return;
  }
  setRecoveryBusy(true);
  try{await beginPasswordRecoveryWithCode(email,recoveryCode);setRecoveryCode("");}
  catch(e){const code=e instanceof Error?e.message:"";Alert.alert("קוד שחזור",recoveryErrorMessages[code]||recoveryErrorMessages.AUTH_RECOVERY_INVALID_CODE);}
  finally{setRecoveryBusy(false);}
 }

 if(recoveryActive)return <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
  <View style={s.brandMark}><Text style={s.brandMarkText}>⌁</Text></View>
  <Text style={s.logo}>מפתחות להצלחה</Text>
  <Text style={s.title}>בחירת סיסמה חדשה</Text>
  <View style={s.recoveryPanel}>
   <Text style={s.recoveryTitle}>בקשת השחזור אומתה</Text>
   <Text style={s.passwordHint}>בחרי סיסמה חדשה לאחר אימות הקישור או הקוד.</Text>
   <TextInput style={s.input} value={recoveryPassword} onChangeText={setRecoveryPassword} secureTextEntry autoComplete="new-password" maxLength={MAX_PASSWORD_LENGTH} placeholder="סיסמה חדשה"/>
   <TextInput style={s.input} value={recoveryPasswordConfirmation} onChangeText={setRecoveryPasswordConfirmation} secureTextEntry autoComplete="new-password" maxLength={MAX_PASSWORD_LENGTH} placeholder="אימות הסיסמה"/>
   <Pressable style={s.primary} disabled={recoveryBusy} onPress={()=>void completeRecovery()}><Text style={s.primaryText}>{recoveryBusy?"מעדכן…":"עדכון סיסמה"}</Text></Pressable>
   <Pressable style={s.secondary} disabled={recoveryBusy} onPress={()=>void clearPasswordRecovery()}><Text style={s.secondaryText}>ביטול</Text></Pressable>
  </View>
 </ScrollView>;

 return <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
  <View style={s.brandMark}><Text style={s.brandMarkText}>⌁</Text></View>
  <Text style={s.logo}>מפתחות להצלחה</Text>
  <Text style={s.version}>ניהול פשוט ומאובטח לעסק שלך</Text>
  <Text style={s.title}>כניסה לעסק</Text>

  <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="אימייל"/>
  <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="סיסמה"/>
  <Text style={s.passwordHint}>ליצירת חשבון חדש: לפחות {MIN_NEW_PASSWORD_LENGTH} תווים, ללא שם האימייל, ונבדקת מול מאגר סיסמאות דלופות.</Text>
  <Pressable style={s.primary} disabled={busy} onPress={()=>void run("signin")}><Text style={s.primaryText}>{busy?"מתחבר…":"כניסה"}</Text></Pressable>
  <Pressable style={s.legalConsent} disabled={busy} onPress={()=>setAcceptedLegal(value=>!value)} accessibilityRole="checkbox" accessibilityState={{checked:acceptedLegal}}>
   <View style={[s.legalBox,acceptedLegal&&s.legalBoxActive]}>{acceptedLegal?<Text style={s.legalCheck}>✓</Text>:null}</View>
   <Text style={s.legalText}>קראתי ואני מאשר/ת את תנאי השימוש ואת מדיניות הפרטיות.</Text>
  </Pressable>
  <Pressable style={s.secondary} disabled={busy} onPress={()=>void run("signup")}><Text style={s.secondaryText}>יצירת חשבון</Text></Pressable>
  <Pressable style={s.recoveryToggle} disabled={busy||recoveryBusy} onPress={()=>{setRecoveryOpen(v=>!v);setRecoverySent(false);setRecoveryCode("")}}><Text style={s.secondaryText}>שכחתי סיסמה</Text></Pressable>
  {recoveryOpen?<View style={s.recoveryPanel}>
    <Text style={s.recoveryTitle}>שחזור סיסמה באמצעות קישור מאובטח</Text>
    <Text style={s.passwordHint}>{recoverySent?"נשלח קישור מאובטח לתיבת הדואר. פתחי אותו באפליקציה כדי לקבוע סיסמה חדשה.":"הזיני את כתובת האימייל של החשבון ושלחי בקשת שחזור. אם קיימת כתובת תואמת, יישלח אליה קישור מאובטח."}</Text>
    <Pressable style={s.secondaryButton} disabled={recoveryBusy} onPress={()=>void requestRecovery()}><Text style={s.secondaryText}>{recoveryBusy?"שולח קישור…":recoverySent?"שלחי קישור חדש":"שליחת קישור לשחזור"}</Text></Pressable>
    {recoverySent?<View>
      <Text style={s.recoveryHint}>אם המייל מכיל קוד חד־פעמי, אפשר להקליד אותו כאן במקום לפתוח את הקישור.</Text>
      <TextInput style={s.input} value={recoveryCode} onChangeText={setRecoveryCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} placeholder="קוד חד־פעמי" textAlign="right"/>
      <Pressable style={s.secondaryButton} disabled={recoveryBusy} onPress={()=>void verifyRecoveryCode()}><Text style={s.secondaryText}>אימות קוד</Text></Pressable>
    </View>:null}
  </View>:null}
 </ScrollView>;
}

const s=StyleSheet.create({
 wrap:{flexGrow:1,justifyContent:"center",padding:24,backgroundColor:theme.navy,direction:"rtl"},
 brandMark:{width:76,height:76,borderRadius:28,backgroundColor:theme.primarySoft,alignSelf:"center",alignItems:"center",justifyContent:"center",marginBottom:12},brandMarkText:{fontSize:46,color:theme.primary,fontWeight:"900"},
 logo:{fontSize:26,fontWeight:"900",color:"#FFFFFF",textAlign:"center",marginBottom:4},
 version:{fontSize:13,color:"#C6DCF7",textAlign:"center",marginBottom:26},
 title:{fontSize:28,fontWeight:"900",color:theme.text,textAlign:"center",marginBottom:18,backgroundColor:theme.background,marginHorizontal:-24,paddingTop:30},
 input:{backgroundColor:"#fff",borderWidth:1,borderColor:theme.border,borderRadius:16,padding:15,marginBottom:12,textAlign:"right"},
 passwordHint:{fontSize:12,color:theme.muted,textAlign:"right",marginTop:-4,marginBottom:12},
 primary:{backgroundColor:theme.accent,borderRadius:16,padding:16,alignItems:"center",marginTop:6},
 primaryText:{color:theme.navy,fontWeight:"900"},
 secondary:{padding:15,alignItems:"center"},
 secondaryText:{color:theme.primary,fontWeight:"700"},
 legalConsent:{flexDirection:"row-reverse",alignItems:"flex-start",gap:9,backgroundColor:"#fff",padding:12,borderRadius:13,marginTop:12},
 legalBox:{width:21,height:21,borderWidth:1,borderColor:theme.border,borderRadius:6,alignItems:"center",justifyContent:"center",marginTop:1},
 legalBoxActive:{backgroundColor:theme.primary,borderColor:theme.primary},
 legalCheck:{color:"#fff",fontWeight:"900",fontSize:14},
 legalText:{flex:1,color:theme.text,textAlign:"right",fontSize:12,lineHeight:18},
 recoveryToggle:{padding:11,alignItems:"center"},
 recoveryPanel:{backgroundColor:"#fff",borderWidth:1,borderColor:theme.border,borderRadius:18,padding:16,marginTop:4,gap:10},
 recoveryTitle:{fontSize:15,fontWeight:"800",color:theme.text,textAlign:"right"},
 recoveryHint:{fontSize:12,color:theme.muted,textAlign:"right",lineHeight:18},
 secondaryButton:{padding:12,borderRadius:12,alignItems:"center",backgroundColor:theme.primarySoft}
});
