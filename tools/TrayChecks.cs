using System;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Net.Http;
using System.Collections.Generic;

public partial class QuestTray {
 static void Require(bool ok,string test){if(!ok)throw new Exception(test);}
 public static void RunChecks(string root,int port,int rogue){
  SetProcessDpiAwarenessContext(new IntPtr(-4));
  string user=Path.GetDirectoryName(root),profile=Path.Combine(Application.StartupPath,"preference-test-"+Guid.NewGuid()+".json");
  Endpoint valid=DefaultEndpoint(profile,root,user);
  Require(valid.port==port&&valid.home==root,"auto discovery");
  Require(CheckEndpoint(valid).GetAwaiter().GetResult(),"signed index");
  var bogus=new Endpoint{home=root,port=rogue};
  Require(!CheckEndpoint(bogus).GetAwaiter().GetResult(),"fake listener accepted");
  Require(!LocalDir(@"\\example.invalid\share"),"remote share");
  Remember(profile,valid);
  Require(DefaultEndpoint(profile,null,user).port==port,"remember");
  Require(!File.ReadAllText(profile).Contains(ReadKey(root)),"key persisted");
  File.Delete(profile);
  Console.WriteLine("PASS port hint, signed capability, reject fake listener, preference without token");
  var old=new Snapshot{planKey="A",failed=1,failures=3,done=1,total=2,pendingIds=new[]{"P1","P2"}};
  var now=new Snapshot{planKey="A",failed=1,failures=4,successes=1,done=1,total=2,pendingIds=new[]{"P2","P3"}};
  Require(Diff(old,now)==13,"net zero issue count");
  old=now;
  now=new Snapshot{planKey="A",failed=1,failures=4,successes=1,total=2,done=1,pendingIds=new[]{"P2"}};
  Require(Diff(old,now)==0,"removing an approval is not a new request");
  old=now;
  now=new Snapshot{planKey="B",total=1,done=1,successes=1,failures=4};
  Require(Diff(old,now)==0,"replacement replayed history");
  var completed=new Snapshot{planKey="B",total=1,done=1,successes=6,failures=5,reviews=1,planCompletions=5};
  Require(Diff(now,completed)==15,"retry, workflow completion, review and failure");
  Require(Diff(completed,completed)==0,"duplicate delivery");
  using(var w=new QuestTray(null,3110,true)){
    Require(!CanReadLog(new Row{id="test",job="jobA",historical=true}),"stale history");
    Require(!CanReadLog(new Row{id="test"}),"unknown job");
    Require(CanReadLog(new Row{id="test",job="now"}),"known current job");
    // Use queue entry directly. No user setting changes, no balloons.
    w.QueueNotice(1,"complete");w.QueueNotice(1,"complete");w.QueueNotice(4,"failure");
    Require(w.alerts.Count==2&&w.notifyAt>DateTime.Now.AddSeconds(9),"merge");
    w.prefs.quiet=true;w.QueueNotice(2,"workflow");
    Require(w.alerts.Count==2,"quiet");
    w.prefs.quiet=false;w.prefs.alerts=0;w.QueueNotice(2,"workflow");
    Require(w.alerts.Count==2,"muted kind");
  }
  Console.WriteLine("PASS notification transitions, DND, event merging, replacement and rapid completion");
  using(var timer=new Timer{Interval=500}){
   timer.Tick+=(s,e)=>{
     Form f=Application.OpenForms.Cast<Form>().FirstOrDefault(x=>x.Text.Contains("连接本机服务"));
     if(f==null)return;
     timer.Stop();
     foreach(var box in f.Controls.OfType<TextBox>())box.Text=@"D:\Quest\Sandbox";
     using(var image=new Bitmap(f.Width,f.Height)){
       f.DrawToBitmap(image,new Rectangle(0,0,f.Width,f.Height));
       image.Save(Path.Combine(Application.StartupPath,"tray-connect.png"),System.Drawing.Imaging.ImageFormat.Png);
     }
     f.Controls.OfType<Button>().First(b=>b.Text=="体验演示").PerformClick();
   };
   timer.Start();
   var choice=Choose(new Endpoint{home=@"D:\Quest\Sandbox",port=3110},true);
   Require(choice!=null&&choice.home==null,"demo entry");
  }
  Console.WriteLine("PASS wizard and separate demo");
 }

}
public static class TrayChecks {
 [STAThread]public static int Main(string[] args){
  try{
   Application.EnableVisualStyles();
   QuestTray.RunChecks(args[0],int.Parse(args[1]),int.Parse(args[2]));
   return 0;
  }catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}
 }
}
