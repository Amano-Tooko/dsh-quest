using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
public partial class QuestTray{
 [DllImport("user32.dll")] static extern uint GetGuiResources(IntPtr h,uint flag);
 async void Soak(){
  var path=Path.Combine(Application.StartupPath,"soak.csv");
  File.WriteAllText(path,"seconds,opens,switches,workspace,online,completed,changes,working,private,managed,handles,gdi,user,cpuMs\n");
  int opens=0,switches=0,changes=0;
  string prev="";
  var proc=Process.GetCurrentProcess();
  var clock=Stopwatch.StartNew();
  Action sample=()=>{
   proc.Refresh();
   File.AppendAllText(path,String.Join(",",new object[]{(int)clock.Elapsed.TotalSeconds,opens,switches,prefs.ws,online,state==null?-1:state.completed,changes,proc.WorkingSet64,proc.PrivateMemorySize64,GC.GetTotalMemory(false),proc.HandleCount,GetGuiResources(proc.Handle,0),GetGuiResources(proc.Handle,1),(long)proc.TotalProcessorTime.TotalMilliseconds})+"\n");
  };
  try{
   while(state==null&&clock.Elapsed.TotalSeconds<15)await Task.Delay(100);
   if(state==null)throw new Exception("no verified service");
   sample();
   int next=0,report=0;
   while(clock.Elapsed.TotalSeconds<1830){
    double now=clock.Elapsed.TotalSeconds;
    if(now>=next && opens<1000){
     if(opens>0){Switch(prefs.ws=="bench"?"other":"bench");switches++;}
     for(int i=0;i<20;i++){Toggle();await Task.Delay(42);Fold();opens++;await Task.Delay(23);}
     next+=30;
    }
    if(state!=null&&prev!=state.version){prev=state.version;changes++;}
    if(now>=report){sample();report+=5;}
    await Task.Delay(300);
   }
   sample();
  }catch(Exception ex){File.WriteAllText(Path.Combine(Application.StartupPath,"soak-error.txt"),ex.Message);}
  Application.Exit();
 }
}
