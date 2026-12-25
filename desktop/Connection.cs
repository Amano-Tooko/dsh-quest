using System;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public partial class QuestTray
{
    sealed class Endpoint
    {
        public string home { get; set; }
        public int port { get; set; }
        public string Uri { get { return "http://127.0.0.1:" + port; } }
    }
    static string Profile { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "QuestTray", "connection.json"); } }
    static bool LocalDir(string value)
    {
        if (String.IsNullOrWhiteSpace(value) || value.Length < 3 || !Char.IsLetter(value[0]) || value[1] != ':' || (value[2] != '\\' && value[2] != '/')) return false;
        try { return new DriveInfo(value.Substring(0, 1)).DriveType == DriveType.Fixed; } catch { return false; }
    }
    static int PortOf(string folder)
    {
        if (!LocalDir(folder)) return 3110;
        foreach (var name in new[] { ".tray-port", "quest-config.json" })
        {
            try
            {
                var file = new FileInfo(Path.Combine(folder, name));
                if (!file.Exists || file.Length > 1048576) continue;
                var obj = new JavaScriptSerializer().Deserialize<Endpoint>(File.ReadAllText(file.FullName));
                if (obj.port > 0 && obj.port <= 65535) return obj.port;
            }
            catch { }
        }
        return 3110;
    }
    static Endpoint DefaultEndpoint(string profile, string env, string user)
    {
        try
        {
            var e = new JavaScriptSerializer().Deserialize<Endpoint>(File.ReadAllText(profile));
            if (LocalDir(e.home) && e.port > 0 && e.port <= 65535)
            {
                if (File.Exists(Path.Combine(e.home, ".tray-port"))) e.port = PortOf(e.home);
                return e;
            }
        }
        catch { }
        var root = LocalDir(env) ? env : Path.Combine(user, ".dsh", "quests");
        return new Endpoint { home = root, port = PortOf(root) };
    }
    static void Remember(string file, Endpoint ep)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        File.WriteAllText(file, new JavaScriptSerializer().Serialize(new { home = ep.home, port = ep.port }));
    }
    static async Task<bool> CheckEndpoint(Endpoint ep)
    {
        if (!LocalDir(ep.home) || ep.port <= 0 || ep.port > 65535) return false;
        try
        {
            using (var http = new HttpClient(new HttpClientHandler { UseCookies = false, UseProxy = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(4) })
            using (var req = new HttpRequestMessage(HttpMethod.Get, ep.Uri + "/api/workbench/index"))
            {
                await SignFor(http, req, ep.Uri, ep.home).ConfigureAwait(false);
                using (var res = await http.SendAsync(req).ConfigureAwait(false))
                {
                    if (!res.IsSuccessStatusCode) return false;
                    string raw = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
                    var d = new JavaScriptSerializer().Deserialize<IndexData>(raw);
                    return d != null && d.workspaces != null;
                }
            }
        }
        catch { return false; }
    }
    static Endpoint Choose(Endpoint ep, bool missing)
    {
        using (var f = new Form
        {
            Text = "Quest · 连接本机服务",
            ClientSize = new Size(486, 316),
            BackColor = Color.White,
            ForeColor = Color.FromArgb(19, 41, 71),
            FormBorderStyle = FormBorderStyle.FixedDialog,
            StartPosition = FormStartPosition.CenterScreen,
            MinimizeBox = false,
            MaximizeBox = false,
            AutoScaleMode = AutoScaleMode.None,
            Font = new Font("Microsoft YaHei UI", 9)
        })
        {
            var heading = new Label { Text = "连接 Quest 工作台", Location = new Point(23, 17), Size = new Size(430, 34), Font = new Font("Microsoft YaHei UI", 14, FontStyle.Bold) };
            var note = new Label { Text = "选择本机 Quest 数据目录，无需手动输入令牌。", Location = new Point(25, 55), Size = new Size(444, 25) };
            var dir = new TextBox { Text = ep.home, Location = new Point(26, 88), Width = 344 };
            var browse = new Button { Text = "浏览…", Location = new Point(380, 86), Size = new Size(79, 29) };
            var hint = new Label { Text = "本机端口", Location = new Point(26, 134), Size = new Size(80, 24) };
            var port = new NumericUpDown { Minimum = 1, Maximum = 65535, Value = ep.port, Location = new Point(111, 131), Width = 94 };
            var remember = new CheckBox { Text = "记住此连接", Checked = true, Location = new Point(235, 130), Size = new Size(212, 25) };
            var info = new Label { Text = missing ? "未发现兼容的服务。请检查目录、端口和服务版本。" : "仅连接经验证的 127.0.0.1 本机服务。", ForeColor = Color.FromArgb(83, 105, 127), Location = new Point(26, 177), Size = new Size(430, 63) };
            var demoBtn = new Button { Text = "体验演示", Location = new Point(24, 250), Size = new Size(104, 38) };
            var connect = new Button { Text = "验证并连接", BackColor = Color.FromArgb(0, 114, 105), ForeColor = Color.White, FlatStyle = FlatStyle.Flat, Location = new Point(311, 250), Size = new Size(147, 38) };
            f.Controls.AddRange(new Control[] { heading, note, dir, browse, hint, port, remember, info, demoBtn, connect });
            using (var g = f.CreateGraphics())
            {
                float dpi = g.DpiX / 96f;
                int width = (int)Math.Round(486 * dpi), height = (int)Math.Round(316 * dpi);
                f.ClientSize = new Size(width, height);
                foreach (Control control in f.Controls)
                {
                    Rectangle r = control.Bounds;
                    control.SetBounds((int)(r.X * dpi), (int)(r.Y * dpi), (int)(r.Width * dpi), (int)(r.Height * dpi));
                }
            }
            f.AcceptButton = connect;
            Endpoint result = null;
            f.Shown += (s, e) => { connect.Focus(); };
            demoBtn.Click += (s, e) => { result = new Endpoint { port = 3110 }; f.Close(); };
            browse.Click += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog { ShowNewFolderButton = false, Description = "选择 Quest 数据目录" })
                {
                    if (dlg.ShowDialog(f) == DialogResult.OK) { dir.Text = dlg.SelectedPath; port.Value = PortOf(dir.Text); }
                }
            };
            connect.Click += async (s, e) =>
            {
                var choice = new Endpoint { home = dir.Text.Trim().Trim('"'), port = (int)port.Value };
                connect.Enabled = dir.Enabled = browse.Enabled = port.Enabled = demoBtn.Enabled = false;
                info.Text = "正在核对本机身份与工作台接口…";
                var ok = await CheckEndpoint(choice);
                if (f.IsDisposed || !f.Visible) return;
                connect.Enabled = dir.Enabled = browse.Enabled = port.Enabled = demoBtn.Enabled = true;
                if (!ok) { info.Text = "连接未通过。请确认目录、端口及服务版本，旧版需升级到支持托盘验证的版本。"; return; }
                try
                {
                    if (remember.Checked) Remember(Profile, choice);
                    else if (File.Exists(Profile)) File.Delete(Profile);
                }
                catch { info.Text = "无法更新连接偏好，请检查当前用户目录权限。"; return; }
                result = choice; f.Close();
            };
            f.ShowDialog(); return result;
        }
    }
    void SelectService()
    {
        var ep = Choose(demo ? DefaultEndpoint(Profile, Environment.GetEnvironmentVariable("QUEST_HOME"), Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)) : new Endpoint { home = home, port = new Uri(origin).Port }, false);
        if (ep == null) return;
        // Restart only the local tray UI. No service commands and no credential on the command line.
        restartArgs = ep.home == null ? "--demo" : "--home \"" + ep.home.TrimEnd('\\', '/') + "\" --port " + ep.port + " --show";
        Application.Exit();
    }
    static string restartArgs;
}
