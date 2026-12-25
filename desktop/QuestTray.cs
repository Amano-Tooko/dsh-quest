using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Quest Tray")]
[assembly: System.Reflection.AssemblyProduct("Quest Tray")]
[assembly: System.Reflection.AssemblyVersion("0.13.1.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.13.1.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.13.1-rc.1")]

public class Space { public string wsKey, title, workspace; public override string ToString() { return title ?? workspace ?? wsKey; } }
public class IndexData { public Space[] workspaces; public string active; }
public class Row { public string id, title, status, agent, started, reason, detail, receipt, verdict, job; public bool historical; }
public class Snapshot
{
    public int active, verify, failed, completed, manual, total, done, approvals;
    public string version, planKey; public long successes, failures, reviews, planCompletions; public string[] pendingIds = { };
    public Row[] running = { }, issues = { }, recent = { };
    public string[][] output = { };
}
public class Resource { public double? cpu, gpu, used, total; public Part[] tasks; }
public class Part { public double? mem; }
public class Log { public string log; }
public class Prefs
{
    public string theme = "跟随系统", ws = "";
    public bool pinned = false, quiet = false;
    public int alerts = 31, hot = 0;
}
public partial class QuestTray : Form
{
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point p, uint flag);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
    readonly NotifyIcon tray = new NotifyIcon();
    protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ClassStyle |= 0x20000; return cp; } }
    readonly Timer fade = new Timer { Interval = 16 };
    readonly Timer tick = new Timer { Interval = 1000 };
    readonly HttpClient client = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(26) };
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly string home, origin, file;
    readonly bool demo, bench;
    Prefs prefs = new Prefs();
    Snapshot state;
    Space[] spaces = { };
    string status = "连接中", resource = "资源未连接", log = "", badge = "";
    bool online, menu, loading, fetchResource;
    int generation, hover = -1, reg = 0;
    Point anchor;
    DateTime hideAt, refreshAt, resourceAt, indexAt, notifyAt;
    Row selected;
    float scale = 1;
    readonly List<Rectangle> boxes = new List<Rectangle>();
    readonly List<Action> actions = new List<Action>();
    readonly Dictionary<string, Icon> icons = new Dictionary<string, Icon>();
    readonly Dictionary<string, Font> fonts = new Dictionary<string, Font>();
    readonly HashSet<string> alerts = new HashSet<string>();
    const string runKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static readonly string[] keys = { "空闲", "运行", "确认", "失败", "离线" };
    static readonly string[] colors = { "#15bca9", "#12d7b5", "#ffb340", "#ff5369", "#949eae" };
    static Color C(string s) { return ColorTranslator.FromHtml(s); }
    static Bitmap Mark(int k)
    {
        Bitmap b = new Bitmap(64, 64);
        using (var g = Graphics.FromImage(b))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var brush = new SolidBrush(C("#102747"))) g.FillEllipse(brush, 1, 1, 62, 62);
            using (var p = new Pen(C(k == 4 ? "#97a5b5" : "#41e3cc"), 6))
            {
                p.StartCap = p.EndCap = LineCap.Round;
                g.DrawArc(p, 12, 11, 36, 37, 70, 295); g.DrawLines(p, new Point[] { new Point(24, 30), new Point(30, 36), new Point(48, 17) });
            }
            if (k > 0) { g.FillEllipse(Brushes.White, 36, 36, 28, 28); using (var br = new SolidBrush(C(colors[k]))) g.FillEllipse(br, 39, 39, 22, 22); }
        }
        return b;
    }
    static Icon Make(int k)
    {
        using (var b = Mark(k)) { var h = b.GetHicon(); try { return (Icon)Icon.FromHandle(h).Clone(); } finally { DestroyIcon(h); } }
    }
    T Read<T>(string fileName) where T : class, new() { try { return json.Deserialize<T>(File.ReadAllText(fileName)) ?? new T(); } catch { return new T(); } }
    void Save() { if (bench || Environment.GetCommandLineArgs().Contains("--tour")) return; try { Directory.CreateDirectory(Path.GetDirectoryName(file)); File.WriteAllText(file, json.Serialize(prefs)); } catch { status = "偏好保存失败"; } }
    QuestTray(string folder, int port, bool testing)
    {
        home = folder; demo = home == null; bench = testing;
        origin = "http://127.0.0.1:" + port;
        file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "QuestTray", demo ? "demo.json" : "panel-" + port + ".json");
        if (!bench && !Environment.GetCommandLineArgs().Contains("--tour")) prefs = Read<Prefs>(file);
        Text = "Quest · 快捷工作台"; ShowInTaskbar = false; TopMost = true; FormBorderStyle = FormBorderStyle.None;
        AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual; DoubleBuffered = true; KeyPreview = true;
        int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4);
        foreach (var k in keys) icons[k] = Make(Array.IndexOf(keys, k));
        tray.Icon = icons[keys[0]]; tray.Text = "Quest"; tray.Visible = true;
        tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Right) MenuAt(Cursor.Position, true); else if (e.Button == MouseButtons.Left && (DateTime.Now - hideAt).TotalMilliseconds > 300) Toggle(); };
        Deactivate += (s, e) => { if (!prefs.pinned && !menu && Visible) { hideAt = DateTime.Now; Fold(); } };
        KeyDown += (s, e) => { if (e.KeyCode == Keys.Escape) Fold(); };
        if (!bench && prefs.hot != 0 && !Bind(prefs.hot)) { prefs.hot = 0; tray.ShowBalloonTip(3500, "Quest", "快捷键已被占用，请重新设置", ToolTipIcon.Warning); }
        tick.Tick += (s, e) =>
        {
            if (Visible) { if (state != null && state.active > 0 && selected == null) Invalidate(); Resources(); }
            if (!demo && DateTime.Now >= refreshAt) Poll();
            if (alerts.Count > 0 && DateTime.Now >= notifyAt) { if (!prefs.quiet) tray.ShowBalloonTip(4000, "Quest · " + SpaceName(), string.Join(" · ", alerts), ToolTipIcon.Info); alerts.Clear(); }
        };
        fade.Tick += (s, e) => { Opacity = Math.Min(1.0, Opacity + 0.025); if (Opacity >= 0.999) fade.Stop(); };
        FormClosing += (s, e) => { if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Fold(); } };
        tick.Start();
        if (demo) { spaces = new[] { new Space { wsKey = "sandbox", title = "工程仿真实验室" }, new Space { wsKey = "sample", title = "示例工作区" } }; Demo(); }
        else Poll();
    }
    string SpaceName() { var w = spaces.FirstOrDefault(x => x.wsKey == prefs.ws); return w == null ? "选择工作区" : w.ToString(); }
    void Demo()
    {
        if (!spaces.Any(x => x.wsKey == prefs.ws)) prefs.ws = "sandbox";
        var a = new Row { id = "mesh", title = "孔边网格局部加密", agent = "Codex", started = DateTime.UtcNow.AddMinutes(-4).ToString("o"), status = "running", detail = "已生成 48 段网格 · 正在检查单元质量" };
        var b = new Row { id = "solve", title = "悬臂梁 · 静力求解", agent = "CalculiX", started = DateTime.UtcNow.AddSeconds(-72).ToString("o"), status = "running", detail = "求解器已启动 · 等待结果文件" };
        var c = new Row { id = "report", title = "网格收敛性对照", agent = "审核", reason = "待派发", detail = "需要手动确认" };
        var d = new Row { id = "check", title = "材料参数与单位检查", reason = "已完成", verdict = "ok" };
        var f = new Row { id = "receipt", title = "边界条件复核", reason = "回执已送达", receipt = "delivered" };
        state = prefs.ws == "sample" ? new Snapshot { failed = 1, issues = new[] { new Row { id = "fail", title = "缺少结果文件", reason = "失败" } } } : new Snapshot { active = 2, completed = 12, manual = 1, total = 15, done = 12, running = new[] { a, b }, issues = new[] { c }, recent = new[] { d, f } };
        resource = "CPU  18%     GPU  42%     Python  824 MB"; online = true; status = "演示数据"; UpdateIcon();
    }
    string Query() { return "?ws=" + Uri.EscapeDataString(prefs.ws); }
    async Task<T> Get<T>(string route)
    {
        using (var req = new HttpRequestMessage(HttpMethod.Get, origin + route))
        {
            await Sign(req);
            using (var r = await client.SendAsync(req)) { r.EnsureSuccessStatusCode(); return json.Deserialize<T>(await r.Content.ReadAsStringAsync()); }
        }
    }
    async void Poll()
    {
        if (loading || demo || IsDisposed) return;
        loading = true; int g = generation;
        try
        {
            if (DateTime.Now >= indexAt || spaces.Length == 0)
            {
                var list = await Get<IndexData>("/api/workbench/index");
                if (g != generation) return;
                spaces = list.workspaces; indexAt = DateTime.Now.AddMinutes(1);
                if (!spaces.Any(w => w.wsKey == prefs.ws))
                {
                    prefs.ws = spaces.Any(w => w.wsKey == list.active) ? list.active : spaces.Length == 0 ? "" : spaces[0].wsKey; state = null; selected = null;
                }
            }
            if (spaces.Length == 0) { online = true; status = "暂无工作区"; refreshAt = DateTime.Now.AddSeconds(10); return; }
            string url = "/api/workbench" + Query() + "&tray=1" + (Visible ? "&preview=1" : "");
            if (state != null) url += "&since=" + Uri.EscapeDataString(state.version) + (Visible ? "" : "&wait=1");
            var data = await Get<Snapshot>(url);
            if (g != generation) return;
            if (data.version == null) throw new InvalidDataException();
            if (state != null && online)
            {
                Changes(state, data);
            }
            state = data; online = true; status = "已连接"; refreshAt = DateTime.Now.AddSeconds(Visible ? 3 : 1);
        }
        catch { if (g == generation) { if (online) Notice(16, "服务连接中断"); online = false; status = "离线 / 请检查服务"; refreshAt = DateTime.Now.AddSeconds(10); } }
        finally { if (g == generation) { loading = false; UpdateIcon(); } }
    }
    void Notice(int bit, string msg) { if (!bench) QueueNotice(bit, msg); }
    void QueueNotice(int bit, string msg) { if (prefs.quiet || (prefs.alerts & bit) == 0) return; if (alerts.Count == 0) notifyAt = DateTime.Now.AddSeconds(12); alerts.Add(msg); }
    async void Resources()
    {
        if (demo || fetchResource || DateTime.Now < resourceAt || !online || !Visible || spaces.Length == 0) return;
        int g = generation; fetchResource = true;
        try
        {
            var r = await Get<Resource>("/api/workbench/resource" + Query());
            if (g != generation) return;
            resource = r.tasks == null ? "未接入资源监控" : r.tasks.Length == 0 ? "工作区进程未确认" : String.Format("CPU  {0}     GPU  {1}     Python  {2}", r.cpu.HasValue ? r.cpu + "%" : "—", r.gpu.HasValue ? r.gpu + "%" : "—", r.tasks.All(x => x.mem.HasValue) ? Math.Round(r.tasks.Sum(x => x.mem.Value)) + " MB" : "—");
        }
        catch { if (g == generation) resource = "资源暂不可用"; }
        finally { if (g == generation) { fetchResource = false; resourceAt = DateTime.Now.AddSeconds(30); if (Visible) Invalidate(); } }
    }
    void UpdateIcon()
    {
        if (IsDisposed) return;
        var s = state ?? new Snapshot();
        int k = !online ? 4 : s.failed > 0 ? 3 : s.approvals + s.manual + s.verify > 0 ? 2 : s.active > 0 ? 1 : 0;
        if (badge != keys[k]) { badge = keys[k]; tray.Icon = icons[badge]; }
        var t = "Quest" + (demo ? " 演示" : "") + " · " + (online ? String.Format("运行 {0} · 待确认 {1} · 异常 {2}", s.active, s.manual + s.approvals + s.verify, s.failed) : status);
        tray.Text = t.Substring(0, Math.Min(t.Length, 63));
        if (Visible) { Place(); Invalidate(); }
    }

    void Switch(string ws)
    {
        generation++; client.CancelPendingRequests(); loading = fetchResource = false; alerts.Clear();
        prefs.ws = ws; state = null; selected = null; resource = "资源未连接"; resourceAt = DateTime.MinValue; Save();
        if (demo) Demo(); else { online = false; status = "连接中"; Poll(); }
        Place(); Invalidate();
    }
    bool Bind(int key)
    {
        if (reg != 0) UnregisterHotKey(Handle, reg);
        reg = 0; if (key == 0) return true;
        uint mods = (uint)(((key & (int)Keys.Control) != 0 ? 2 : 0) | ((key & (int)Keys.Alt) != 0 ? 1 : 0) | ((key & (int)Keys.Shift) != 0 ? 4 : 0));
        if (mods == 0 || !RegisterHotKey(Handle, 1, mods | 0x4000, (uint)(key & 65535))) return false;
        reg = 1; return true;
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x312) { Toggle(); return; }
        base.WndProc(ref m);
        if (m.Msg == 0x2e0 && Visible) BeginInvoke(new Action(Place));
    }
    void Hotkey()
    {
        menu = true;
        using (var f = new Form { Text = "Quest · 快捷键", StartPosition = FormStartPosition.CenterScreen, TopMost = true, ClientSize = new Size(350, 85), FormBorderStyle = FormBorderStyle.FixedToolWindow, KeyPreview = true })
        {
            var label = new Label { Text = "按下带 Ctrl、Alt 或 Shift 的组合键\n退格键清除，Esc 取消", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter }; f.Controls.Add(label);
            f.KeyDown += (s, e) =>
            {
                if (e.KeyCode == Keys.Escape) { f.Close(); return; }
                if (e.KeyCode == Keys.ControlKey || e.KeyCode == Keys.ShiftKey || e.KeyCode == Keys.Menu) return;
                int k = e.KeyCode == Keys.Back ? 0 : (int)e.KeyData;
                if (!Bind(k)) { Bind(prefs.hot); label.Text = "不可用，请尝试其他组合键"; return; }
                prefs.hot = k; Save(); f.Close();
            }; f.ShowDialog();
        }
        menu = false;
    }
    void OpenWeb()
    {
        if (demo)
        {
            var fileName = Path.Combine(Application.StartupPath, @"workbench\index.html");
            if (!File.Exists(fileName)) fileName = Path.GetFullPath(Path.Combine(Application.StartupPath, @"..\workbench\index.html"));
            if (File.Exists(fileName)) Process.Start(fileName);
            else MessageBox.Show("缺少 workbench 目录。请完整解压便携包。");
            return;
        }
        if (!online) { MessageBox.Show("请先验证并连接本机 Quest 服务。"); return; }
        OpenVerifiedWeb();
    }
    async void OpenVerifiedWeb()
    {
        if (await CheckEndpoint(new Endpoint { home = home, port = new Uri(origin).Port }))
        {
            if (!IsDisposed) Process.Start(origin + "/workbench/" + Query());
        }
        else if (!IsDisposed) { online = false; status = "验证未通过"; UpdateIcon(); }
    }
    public class SupportInfo {
        public string version, stable, prompt;
        public int rating;
        public int? stars;
        public bool failed;
    }
    async Task<SupportInfo> SupportCall(string action)
    {
        string url = origin + "/api/support?op=" + action + (action=="open" ? "&ws="+Uri.EscapeDataString(prefs.ws) : "");
        using (var req = new HttpRequestMessage(HttpMethod.Post, url)) {
            await Sign(req);
            using (var r = await client.SendAsync(req)) {
                r.EnsureSuccessStatusCode();
                return json.Deserialize<SupportInfo>(await r.Content.ReadAsStringAsync());
            }
        }
    }
    Form supportPanel;
    void ShowSupport()
    {
        if (supportPanel!=null) { supportPanel.Activate(); return; }
        const string repo = "https://github.com/Amano-Tooko/dsh-quest";
        bool night = prefs.theme=="深色" || (prefs.theme=="跟随系统" && Convert.ToInt32(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1))==0);
        var surface=C(night?"#162335":"#ffffff");
        var tint=C(night?"#203249":"#eef4f8");
        var ink=C(night?"#ebf3fd":"#142841");
        var key=C(night?"#52debf":"#007865");
        var f=supportPanel=new Form {Text="Quest · 反馈与支持",BackColor=surface,ForeColor=ink,Font=new Font("Microsoft YaHei UI",10),
            StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false,
            AutoScaleMode=AutoScaleMode.None,ClientSize=new Size(406,382),TopMost=true,KeyPreview=true,AutoScroll=true};
        f.FormClosed+=(s,e)=>supportPanel=null;
        f.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape)f.Close();};
        Func<string,int,int,int,Button> button=(text,x,y,width)=>{
            var b=new Button {Text=text,FlatStyle=FlatStyle.Flat,BackColor=tint,ForeColor=ink,Bounds=new Rectangle(x,y,width,37),Cursor=Cursors.Hand};
            b.FlatAppearance.BorderSize=0;f.Controls.Add(b);return b;
        };
        Func<string,int,int,Label> label=(text,y,width)=>{
            var l=new Label {Text=text,Bounds=new Rectangle(20,y,width,41),ForeColor=ink};f.Controls.Add(l);return l;
        };
        Action<string> browse=url=>{try{Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}catch{MessageBox.Show("无法打开浏览器");}};
        string version=Application.ProductVersion, kind="";
        var heading=label("反馈与支持",17,230);heading.Font=new Font(f.Font.FontFamily,14,FontStyle.Bold);
        var ver=label("Quest Tray "+version,54,248);
        var check=button("检查更新",266,24,120);
        check.Click+=async(s,e)=>{try{var v=await SupportCall("update");ver.Text=v.failed||v.stable==null?"检查失败":"稳定版 "+v.stable;}catch{ver.Text="暂时无法检查更新";}};
        label("使用体验如何？",92,360);
        var hint=label("评分仅保存在本机，与 GitHub Star 无关。",169,370);
        hint.Font=new Font(f.Font.FontFamily,9);
        var stars=new Button[5];int rating=0;bool changed=false;
        Action paint=()=>{for(int i=0;i<5;i++)stars[i].Text=i<rating?"★":"☆";};
        for(int i=0;i<5;i++){
            int n=i+1;var b=stars[i]=button("☆",20+i*49,122,44);b.ForeColor=key;b.Font=new Font("Segoe UI Symbol",16);
            b.Click+=async(s,e)=>{rating=n;changed=true;paint();try{await SupportCall("rate"+n);hint.Text="已保存在本机 · 未发送到 GitHub";}catch{hint.Text="本次评分未保存，请检查本机连接";}};
        }
        var bug=button("反馈问题",20,202,177);var feature=button("功能建议",209,202,177);
        button("社区讨论   ↗",20,248,177).Click+=(s,e)=>browse(repo+"/discussions");
        button("使用文档   ↗",209,248,177).Click+=(s,e)=>browse(repo+"/blob/main/docs/GUIDE.md");
        var star=button("☆    GitHub Star",20,302,366);star.ForeColor=Color.White;star.BackColor=C("#087968");
        star.Click+=(s,e)=>browse(repo);
        var msg=label("由你在 GitHub 确认点星或提交。",350,366);
        msg.Font=new Font(f.Font.FontFamily,9);
        var later=button("稍后再说",20,400,177);var never=button("不再提醒",209,400,177);
        later.Visible=never.Visible=false;
        float scale=f.DeviceDpi/96f;
        Action<int> resize=h=>f.ClientSize=new Size((int)(406*scale),Math.Min((int)(h*scale),Screen.FromControl(f).WorkingArea.Height-60));
        foreach(var b in new[]{later,never}) b.Click+=async(s,e)=>{
            try{await SupportCall(b==later?"later":"never");msg.Text="已保存提醒偏好";later.Visible=never.Visible=false;resize(382);}
            catch{msg.Text="保存失败，请重试";}
        };
        Action<bool> edit=isBug=>{
            kind=isBug?"bug_report.md":"feature_request.md";
            using(var d=new Form{Text="反馈预览 · 请删除私人信息",StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(386,318),Font=f.Font,BackColor=surface,ForeColor=ink,AutoScaleMode=AutoScaleMode.None}){
                var body=new TextBox{Multiline=true,AcceptsReturn=true,ScrollBars=ScrollBars.Vertical,MaxLength=1200,Bounds=new Rectangle(14,14,358,236),BackColor=tint,ForeColor=ink,
                  Text=(isBug?"## What happened\r\n\r\n## What did you expect\r\n\r\n## How to reproduce":"## What's the problem\r\n\r\n## What would you like\r\n\r\n## Alternatives considered")+"\r\n\r\nQuest "+version+" · Windows Tray"};
                var add=new Button{Text="附加评分",Enabled=rating>0,Bounds=new Rectangle(14,264,112,36),FlatStyle=FlatStyle.Flat};
                add.Click+=(s,e)=>body.AppendText("\r\n"+rating+"/5");
                var go=new Button{Text="前往 GitHub 确认 ↗",Bounds=new Rectangle(154,264,218,36),FlatStyle=FlatStyle.Flat};
                go.Click+=(s,e)=>browse(repo+"/issues/new?template="+kind+"&body="+Uri.EscapeDataString(body.Text));
                d.Controls.AddRange(new Control[]{body,add,go});d.Scale(new SizeF(scale,scale));d.ShowDialog(f);
            }
        };
        bug.Click+=(s,e)=>edit(true);feature.Click+=(s,e)=>edit(false);
        f.Shown+=async(s,e)=>{
            try{
                var info=await SupportCall("open");if(f.IsDisposed)return;
                version=info.version;ver.Text="Quest "+version;
                if(!changed){rating=info.rating;paint();}
                if(info.stars.HasValue)star.Text="☆    GitHub Star    ·    "+info.stars;
                if(info.prompt!=null){msg.Text=info.prompt;resize(456);later.Visible=never.Visible=true;}
                var result=await SupportCall("stars");
                if(!f.IsDisposed&&result.stars.HasValue)star.Text="☆    GitHub Star    ·    "+result.stars;
            }catch{if(!f.IsDisposed)hint.Text="本机连接不可用，仍可编辑反馈。";}
        };
        f.Scale(new SizeF(scale,scale));resize(382);f.Show();
    }
    void MenuAt(Point pt, bool full)
    {
        var m = new ContextMenuStrip { ShowImageMargin = false, ShowCheckMargin = true };
        menu = true;
        if (full)
        {
            m.Items.Add("Quest   ·   " + status, null, (s, e) => { indexAt = DateTime.MinValue; if (!demo) Poll(); });
            m.Items.Add("打开完整工作台", null, (s, e) => OpenWeb());
            if (!demo) m.Items.Add("反馈与支持…", null, (s,e) => ShowSupport());
            m.Items.Add("连接其他服务…", null, (s, e) => SelectService());
            m.Items.Add(new ToolStripSeparator());
            var config = new ToolStripMenuItem("设置"); m.Items.Add(config);
            foreach (string name in new[] { "跟随系统", "浅色", "深色" })
            {
                string t = name;
                config.DropDownItems.Add(new ToolStripMenuItem(t, null, (s, e) => { prefs.theme = t; Save(); Invalidate(); }) { Checked = t == prefs.theme });
            }
            config.DropDownItems.Add("全局快捷键 · " + (prefs.hot == 0 ? "未设置" : new KeysConverter().ConvertToString((Keys)prefs.hot)), null, (s, e) => Hotkey());
            config.DropDownItems.Add(new ToolStripMenuItem("免打扰", null, (s, e) => { prefs.quiet = !prefs.quiet; alerts.Clear(); Save(); }) { Checked = prefs.quiet });
            var ns = new ToolStripMenuItem("合并通知 · 12 秒"); config.DropDownItems.Add(ns);
            int i = 0;
            foreach (string name in new[] { "任务完成", "工作流完成", "新增异常", "需要确认", "服务中断" })
            {
                int bit = 1 << i++;
                ns.DropDownItems.Add(new ToolStripMenuItem(name, null, (s, e) => { prefs.alerts ^= bit; alerts.Clear(); Save(); }) { Checked = (prefs.alerts & bit) != 0 });
            }
            string cmd = "\"" + Application.ExecutablePath + "\"" + (demo ? " --demo" : " --home \"" + home + "\" --port " + new Uri(origin).Port);
            config.DropDownItems.Add(new ToolStripMenuItem("登录时启动", null, (s, e) =>
            {
                try
                {
                    using (var k = Registry.CurrentUser.CreateSubKey(runKey))
                    {
                        if ((string)k.GetValue("QuestTray") == cmd) k.DeleteValue("QuestTray");
                        else k.SetValue("QuestTray", cmd);
                    }
                }
                catch { MessageBox.Show("无法更新登录启动项"); }
            })
            { Checked = (string)Registry.GetValue(@"HKEY_CURRENT_USER\" + runKey, "QuestTray", "") == cmd });
            m.Items.Add("退出托盘", null, (s, e) => Application.Exit());
        }
        else
        {
            foreach (Space w in spaces) { var item = w; m.Items.Add(new ToolStripMenuItem(w.ToString().Replace("&", "&&"), null, (s, e) => Switch(item.wsKey)) { Checked = w.wsKey == prefs.ws }); }
            if (!demo) m.Items.Add("重新获取工作区", null, (s, e) => { indexAt = DateTime.MinValue; Switch(prefs.ws); });
        }
        m.Closed += (s, e) => { if (IsHandleCreated && !IsDisposed) BeginInvoke(new Action(() => { menu = false; m.Dispose(); if (Visible) Activate(); })); };
        m.Show(pt);
    }
    int HeightFor()
    {
        if (selected != null) return 508;
        if (state == null || !online) return 315;
        return 327 + Math.Max(1, Math.Min(3, state.running.Length)) * 62 +
         Math.Max(1, Math.Min(2, state.issues.Length + (state.approvals > 0 ? 1 : 0))) * 34 + Math.Max(1, Math.Min(2, state.recent.Length)) * 34;
    }
    void Place()
    {
        var screen = Screen.FromPoint(anchor); var w = screen.WorkingArea; var b = screen.Bounds;
        uint dx, dy; if (GetDpiForMonitor(MonitorFromPoint(anchor, 2), 0, out dx, out dy) != 0) dx = 96;
        scale = Math.Min(dx / 96f, Math.Min((w.Height - 22f) / HeightFor(), (w.Width - 22f) / 424));
        int width = (int)Math.Round(424 * scale), height = (int)Math.Round(HeightFor() * scale), margin = (int)(10 * scale);
        int x = anchor.X - width / 2, y = anchor.Y - height - margin;
        if (w.Left > b.Left) { x = w.Left + margin; y = anchor.Y - height / 2; }
        else if (w.Right < b.Right) { x = w.Right - width - margin; y = anchor.Y - height / 2; }
        else if (w.Top > b.Top) y = w.Top + margin;
        else if (w.Bottom < b.Bottom) y = w.Bottom - height - margin;
        else if (y < w.Top) y = anchor.Y + margin;
        Bounds = new Rectangle(Math.Max(w.Left + margin, Math.Min(w.Right - width - margin, x)), Math.Max(w.Top + margin, Math.Min(w.Bottom - height - margin, y)), width, height);
    }
    void Fold() { fade.Stop(); Hide(); selected = null; hover = -1; }
    void Toggle()
    {
        if (Visible) { Fold(); return; }
        anchor = Cursor.Position; Place();
        if (SystemInformation.IsMenuAnimationEnabled) { Opacity = 0.92; fade.Start(); }
        Show(); if (!bench) { Activate(); SetForegroundWindow(Handle); }
        Invalidate(); Update();
        if (!demo && !bench)
        {
            if (loading) { generation++; client.CancelPendingRequests(); loading = fetchResource = false; }
            Poll(); Resources();
        }
    }
    static bool CanReadLog(Row n) { return !n.historical && !String.IsNullOrEmpty(n.job) && !String.IsNullOrEmpty(n.id); }
    async void Detail(Row n)
    {
        selected = n; log = demo ? "[模拟输出]\n" + (n.detail ?? n.reason) : "正在读取最近日志…";
        Place(); Invalidate(); if (demo) return;
        if (!CanReadLog(n))
        {
            log = String.IsNullOrEmpty(n.job) ? "历史记录未提供可核实的执行批次，日志不可用。" : "历史批次 " + n.job + "\n不读取当前任务日志。";
            Invalidate(); return;
        }
        try
        {
            var l = await Get<Log>("/api/log" + Query() + "&ui=1&tail=2048&jobId=" + Uri.EscapeDataString(n.job) + "&node=" + Uri.EscapeDataString(n.id));
            if (selected == n) log = String.IsNullOrEmpty(l.log) ? "暂无输出" : l.log.TrimEnd();
        }
        catch { if (selected == n) log = "暂时无法读取日志"; }
        Invalidate();
    }
    int Hit(Point pt) { return boxes.FindIndex(r => r.Contains((int)(pt.X / scale), (int)(pt.Y / scale))); }
    protected override void OnMouseMove(MouseEventArgs e) { int i = Hit(e.Location); if (i != hover) { hover = i; Cursor = i < 0 ? Cursors.Default : Cursors.Hand; Invalidate(); } }
    protected override void OnMouseLeave(EventArgs e) { hover = -1; Invalidate(); }
    protected override void OnMouseClick(MouseEventArgs e) { int i = Hit(e.Location); if (i >= 0 && e.Button == MouseButtons.Left) actions[i](); }
    Color fg, muted, bg, card, accent, line, warn, bad;
    Graphics canvas;
    bool dark;
    void Box(int x, int y, int w, int h, int r, Color color)
    {
        using (var b = new SolidBrush(color)) using (var p = new GraphicsPath())
        {
            if (r == 0) { canvas.FillRectangle(b, x, y, w, h); return; }
            int d = 2 * r;
            p.AddArc(x, y, d, d, 180, 90); p.AddArc(x + w - d, y, d, d, 270, 90); p.AddArc(x + w - d, y + h - d, d, d, 0, 90); p.AddArc(x, y + h - d, d, d, 90, 90); p.CloseFigure(); canvas.FillPath(b, p);
        }
    }
    void TextAt(string s, int x, int y, int w, int size, Color color, bool strong = false, bool right = false, bool sym = false)
    {
        var key = size + "-" + strong + "-" + sym;
        if (!fonts.ContainsKey(key)) fonts[key] = new Font(sym ? "Segoe Fluent Icons" : "Microsoft YaHei UI", size, strong ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
        using (var b = new SolidBrush(color)) using (var f = new StringFormat { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap, Alignment = right ? StringAlignment.Far : StringAlignment.Near, LineAlignment = StringAlignment.Center })
            canvas.DrawString((s ?? "").Replace("\r", " ").Replace("\n", " "), fonts[key], b, new RectangleF(x, y, w, Math.Max(22, size + 9)), f);
    }
    void Hitbox(int x, int y, int w, int h, Action a)
    {
        if (hover == boxes.Count) Box(x, y, w, h, 7, Color.FromArgb(25, accent));
        boxes.Add(new Rectangle(x, y, w, h)); actions.Add(a);
    }
    void Section(string name, int y, string count) { TextAt(name, 19, y, 200, 13, fg, true); TextAt(count, 220, y, 184, 11, muted, false, true); }
    void Small(Row n, int y, bool issue)
    {
        var co = issue ? (n.reason == "待派发" ? warn : bad) : accent;
        Hitbox(14, y, 396, 33, () => Detail(n));
        Box(22, y + 13, 7, 7, 3, co); TextAt(n.title, 38, y + 5, 248, 13, fg); TextAt(n.reason, 286, y + 5, 117, 12, co, false, true);
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        canvas = e.Graphics; canvas.ScaleTransform(scale, scale); canvas.SmoothingMode = SmoothingMode.AntiAlias;
        canvas.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
        dark = prefs.theme == "深色" || (prefs.theme == "跟随系统" && Convert.ToInt32(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1)) == 0);
        bg = C(dark ? "#101b2a" : "#f4f7fa"); card = C(dark ? "#1a2a3e" : "#ffffff"); fg = C(dark ? "#edf5ff" : "#132947"); muted = C(dark ? "#a1b3ca" : "#566d87"); line = C(dark ? "#2b3d54" : "#e1eaf0");
        accent = C(dark ? "#49dcc4" : "#007c70"); warn = C(dark ? "#ffc277" : "#ab5d06"); bad = C(dark ? "#ff8193" : "#bd2949");
        canvas.Clear(bg); boxes.Clear(); actions.Clear();
        using (var b = Mark(0)) canvas.DrawImage(b, 17, 15, 32, 32);
        TextAt("Quest", 54, 14, 81, 19, fg, true); TextAt(status, 133, 18, 149, 12, online ? accent : muted);
        Hitbox(338, 12, 32, 32, () => { prefs.pinned = !prefs.pinned; Save(); Invalidate(); });
        TextAt(prefs.pinned ? "\ue840" : "\ue718", 345, 16, 24, 16, prefs.pinned ? accent : muted, false, false, true);
        Hitbox(376, 12, 32, 32, () => MenuAt(Cursor.Position, true)); TextAt("\ue713", 383, 16, 24, 17, muted, false, false, true);
        Hitbox(16, 49, 390, 28, () => MenuAt(Cursor.Position, false));
        TextAt("\ue8b7", 20, 51, 24, 14, muted, false, false, true); TextAt(SpaceName(), 43, 51, 326, 13, fg, true); TextAt("\ue70d", 382, 51, 20, 12, muted, false, false, true);
        int h = HeightFor(); Box(17, h - 57, 390, 1, 0, line);
        TextAt(online ? resource : "暂无资源快照", 17, h - 40, 261, 11, muted);
        Box(284, h - 46, 123, 34, 9, accent); Hitbox(284, h - 46, 123, 34, OpenWeb);
        TextAt("完整工作台  ↗", 302, h - 41, 103, 13, dark ? bg : Color.White, true);
        if (selected != null)
        {
            Hitbox(16, 83, 100, 28, () => { selected = null; Place(); Invalidate(); }); TextAt("‹  返回", 19, 86, 87, 13, accent, true);
            TextAt(selected.title, 17, 120, 390, 17, fg, true);
            TextAt((selected.agent ?? "Quest") + "   ·   " + (selected.reason ?? selected.status) + "   ·   " + (selected.verdict ?? "暂无判定"), 17, 151, 390, 12, muted);
            Section("最近日志", 186, "最多 2 KiB");
            Box(16, 215, 392, 218, 12, card);
            var rows = log.Replace("\r", "").Split('\n').Reverse().Take(9).Reverse();
            int py = 224; foreach (var l in rows) { TextAt(l, 26, py, 369, 12, fg); py += 22; }
            return;
        }
        if (!online || state == null)
        {
            TextAt(status, 22, 120, 375, 18, fg, true); TextAt("请确认本地 Quest 服务、端口与工作区。", 22, 157, 375, 13, muted);
            Hitbox(16, 195, 100, 33, () => { indexAt = DateTime.MinValue; Switch(prefs.ws); }); TextAt("重新连接", 24, 200, 102, 14, accent, true);
            Hitbox(144, 195, 140, 33, SelectService); TextAt("连接设置", 148, 200, 132, 14, accent, true); return;
        }
        Box(16, 84, 392, 76, 13, card);
        int j = 0; foreach (int value in new[] { state.active, state.verify, state.completed, state.failed })
        {
            int x = 31 + j * 98;
            if (j > 0) Box(x - 16, 101, 1, 41, 0, line);
            TextAt(value.ToString(), x, 92, 80, value > 99999 ? 16 : 21, new[] { accent, warn, fg, state.failed > 0 ? bad : fg }[j], true);
            TextAt(new[] { "运行中", "待验收", "已完成", "异常" }[j], x, 126, 82, 12, muted); j++;
        }
        Section("当前任务", 174, state.total > 0 ? "计划完成  " + state.done + " / " + state.total : "独立任务");
        int y = 201;
        if (state.running.Length == 0) { TextAt("目前没有运行中的任务", 21, y + 17, 370, 13, muted); y += 62; }
        foreach (var n in state.running.Take(3))
        {
            Box(16, y, 392, 56, 10, card); Hitbox(16, y, 392, 56, () => Detail(n)); Box(27, y + 14, 8, 8, 4, accent);
            TextAt(n.title, 41, y + 6, 245, 13, fg, true);
            DateTime start; string elapsed = "运行中";
            if (DateTime.TryParse(n.started, out start)) { var span = DateTime.Now - start.ToLocalTime(); if (span.TotalSeconds >= 0) elapsed = (int)span.TotalHours + span.ToString(@"\:mm\:ss"); }
            TextAt(elapsed, 299, y + 6, 96, 12, accent, true, true);
            var o = state.output.FirstOrDefault(v => v.Length >= 2 && v[0] == n.id);
            TextAt((n.agent ?? "Quest") + "   ·   " + (o != null ? o[1] : n.detail ?? "等待输出"), 41, y + 28, 348, 12, muted); y += 62;
        }
        Section("待处理", y + 4, (state.approvals + state.manual + state.failed) + " 项"); y += 29;
        int left = 2;
        if (state.approvals > 0) { Hitbox(14, y, 396, 34, OpenWeb); TextAt("需要人工审批  ·  " + state.approvals, 20, y + 4, 355, 13, warn); left--; y += 34; }
        if (state.issues.Length == 0 && left == 2) { TextAt("暂无待处理事项", 20, y + 4, 350, 13, muted); y += 34; }
        foreach (var n in state.issues.Take(left)) { Small(n, y, true); y += 34; }
        Section("最近动态", y + 5, "任务与回执"); y += 30;
        if (state.recent.Length == 0) TextAt("暂无近期动态", 20, y + 5, 352, 13, muted);
        foreach (var n in state.recent.Take(2)) { Small(n, y, false); y += 34; }
    }

    protected override bool ShowWithoutActivation { get { return bench; } }
    async void Tour()
    {
        string dir = Environment.GetEnvironmentVariable("QUEST_TOUR_FRAMES") == "1" ? Directory.CreateDirectory(Path.Combine(Application.StartupPath, "frames-" + Guid.NewGuid())).FullName : null;
        int frame = 0;
        var camera = new Timer { Interval = 100 };
        if (!String.IsNullOrEmpty(dir) && Directory.Exists(dir))
        {
            camera.Tick += (s, e) =>
            {
                using (var b = new Bitmap(Width, (int)Math.Ceiling(553 * scale)))
                {
                    using (var g = Graphics.FromImage(b)) g.Clear(C("#213349"));
                    if (Visible) DrawToBitmap(b, ClientRectangle);
                    using (var stream = new FileStream(Path.Combine(dir, (frame++).ToString("D4") + ".png"), FileMode.CreateNew)) b.Save(stream, System.Drawing.Imaging.ImageFormat.Png);
                }
            };
            camera.Start();
        }
        prefs.theme = "浅色"; prefs.pinned = false; prefs.ws = "sandbox"; Demo(); Toggle();
        await Task.Delay(1800); if (IsDisposed) return;
        OnMouseClick(new MouseEventArgs(MouseButtons.Left, 1, (int)(95 * scale), (int)(219 * scale), 0)); await Task.Delay(1700); if (IsDisposed) return;
        OnKeyDown(new KeyEventArgs(Keys.Escape)); await Task.Delay(650); if (IsDisposed) return;
        prefs.theme = "深色"; Toggle(); await Task.Delay(1600); if (IsDisposed) return;
        Switch("sample"); await Task.Delay(1800); if (IsDisposed) return;
        Switch("sandbox"); prefs.pinned = true; Invalidate();
        await Task.Delay(1250); camera.Stop(); camera.Dispose();
        if (frame > 0) { File.WriteAllText(Path.Combine(Application.StartupPath, "frames.txt"), Path.GetFileName(dir)); Application.Exit(); }
    }
    void Shot(string name)
    {
        using (var b = new Bitmap(Width, Height)) { DrawToBitmap(b, ClientRectangle); b.Save(Path.Combine(Application.StartupPath, name + ".png"), System.Drawing.Imaging.ImageFormat.Png); }
    }
    async void Test()
    {
        string f = Path.Combine(Application.StartupPath, demo ? "tray-demo.txt" : "tray-10k.txt");
        try
        {
            var watch = Stopwatch.StartNew();
            while (state == null && watch.ElapsedMilliseconds < 15000) await Task.Delay(30);
            if (!online || state == null) throw new Exception("No snapshot " + status);
            var result = new List<string>(); var p = Process.GetCurrentProcess();
            Action<string> mem = name => { p.Refresh(); result.Add(name + " working MiB " + (p.WorkingSet64 / 1048576.0).ToString("0.00") + " private MiB " + (p.PrivateMemorySize64 / 1048576.0).ToString("0.00") + " handles " + p.HandleCount); };
            result.Add("process age to snapshot ms " + (DateTime.Now - p.StartTime).TotalMilliseconds); result.Add("snapshot ms since test start " + watch.ElapsedMilliseconds + " completed " + state.completed);
            mem("idle"); prefs.theme = "浅色"; watch.Restart(); Toggle(); watch.Stop(); result.Add("first show ms " + watch.Elapsed.TotalMilliseconds); result.Add("process age first show ms " + (DateTime.Now - p.StartTime).TotalMilliseconds);
            if (demo)
            {
                Shot("tray-light");
                OnMouseClick(new MouseEventArgs(MouseButtons.Left, 1, (int)(95 * scale), (int)(219 * scale), 0));
                if (selected == null) throw new Exception("click failed"); Shot("tray-detail");
                OnKeyDown(new KeyEventArgs(Keys.Escape)); if (Visible) throw new Exception("Escape failed");
                prefs.theme = "深色"; Toggle(); Shot("tray-dark");
                OnMouseClick(new MouseEventArgs(MouseButtons.Left, 1, (int)(349 * scale), (int)(28 * scale), 0)); if (!prefs.pinned) throw new Exception("pin failed");
                Shot("tray-pinned"); Switch("sample"); Shot("tray-workspace"); Switch("sandbox");
                using (var b = new Bitmap(500, 100)) using (var g = Graphics.FromImage(b)) using (var ft = new Font("Microsoft YaHei UI", 10))
                {
                    g.Clear(C("#102039"));
                    for (int i = 0; i < 5; i++) { tray.Icon = icons[keys[i]]; g.DrawIcon(tray.Icon, new Rectangle(i * 100 + 30, 12, 40, 40)); g.DrawString(keys[i], ft, Brushes.White, i * 100 + 32, 62); }
                    b.Save(Path.Combine(Application.StartupPath, "tray-icons.png"), System.Drawing.Imaging.ImageFormat.Png);
                }
            }
            Fold(); mem("before 100");
            var samples = new List<double>();
            for (int i = 0; i < 100; i++) { watch.Restart(); Toggle(); watch.Stop(); samples.Add(watch.Elapsed.TotalMilliseconds); Fold(); await Task.Delay(12); }
            samples.Sort(); result.Add("100 show ms median " + samples[49] + " p95 " + samples[94] + " max " + samples[99]); mem("after 100");
            watch.Restart(); var cpu = p.TotalProcessorTime;
            for (int i = 1; i <= 6; i++) { await Task.Delay(10000); mem("hidden " + (10 * i) + "s"); File.WriteAllLines(f, result); }
            result.Add("hidden CPU % one core " + ((p.TotalProcessorTime - cpu).TotalMilliseconds * 100 / watch.Elapsed.TotalMilliseconds).ToString("0.000"));
            result.Add("PASS"); File.WriteAllLines(f, result);
        }
        catch (Exception e) { File.WriteAllText(f, "ERROR " + e.Message + " " + e.StackTrace); }
        Application.Exit();
    }
    protected override void Dispose(bool disposing)
    {
        if (disposing) { if (reg != 0) UnregisterHotKey(Handle, reg); tick.Dispose(); fade.Dispose(); tray.Visible = false; tray.Dispose(); client.Dispose(); foreach (var i in icons.Values) i.Dispose(); foreach (var f in fonts.Values) f.Dispose(); }
        base.Dispose(disposing);
    }
    [STAThread]
    static void Main(string[] args)
    {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        if (args.Contains("--tour") || args.Contains("--bench"))
            Application.ThreadException += (s, e) => { File.WriteAllText(Path.Combine(Application.StartupPath, "tray-error.txt"), e.Exception.ToString()); Application.Exit(); };
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        int i = Array.IndexOf(args, "--home"), j = Array.IndexOf(args, "--port");
        int port = 3110; bool test = args.Contains("--bench");
        if (i == args.Length - 1 && i >= 0 || j >= 0 && (j + 1 >= args.Length || !int.TryParse(args[j + 1], out port) || port <= 0 || port > 65535)) return;
        bool show = args.Contains("--show");
        string folder = null;
        if (i >= 0)
        {
            if (!LocalDir(args[i + 1])) return;
            folder = Path.GetFullPath(args[i + 1]);
            if (j < 0) port = PortOf(folder);
        }
        else if (!test && !args.Contains("--tour") && !args.Contains("--demo"))
        {
            var ep = DefaultEndpoint(Profile, Environment.GetEnvironmentVariable("QUEST_HOME"), Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
            if (args.Contains("--connect") || !Task.Run(() => CheckEndpoint(ep)).GetAwaiter().GetResult())
            {
                ep = Choose(ep, !args.Contains("--connect"));
                if (ep == null) return;
                show = true;
            }
            port = ep.port; folder = ep.home;
        }
        bool owner;
        using (var mutex = new System.Threading.Mutex(true, @"Local\QuestPanel" + (test ? "Test" : "") + (folder == null ? "Demo" : port.ToString()), out owner))
        {
            if (!owner) return;
            using (var win = new QuestTray(folder, port, test))
            {
#if SOAK
    win.BeginInvoke(new Action(win.Soak));
#else
                if (test) win.BeginInvoke(new Action(win.Test));
                else if (folder == null && args.Contains("--tour")) win.BeginInvoke(new Action(win.Tour));
                else if (show || folder == null) win.BeginInvoke(new Action(win.Toggle));
#endif
                Application.Run();
            }
        }
        if (restartArgs != null) Process.Start(Application.ExecutablePath, restartArgs);
    }
}
