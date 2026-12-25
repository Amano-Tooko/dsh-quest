using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

public partial class QuestTray
{
    public class Identity { public string service, version, instance, proof; public int protocol; }
    static string Mac(string token, params string[] fields)
    {
        using (var h = new HMACSHA256(Encoding.UTF8.GetBytes(token)))
            return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(string.Join("|", fields)))).Replace("-", "").ToLowerInvariant();
    }
    static string ReadKey(string dir)
    {
        var f = new FileInfo(Path.Combine(dir, ".token"));
        if (!f.Exists || f.Length > 512 || f.Length < 20) throw new InvalidDataException();
        var key = File.ReadAllText(f.FullName).Trim();
        if (key.Length < 20) throw new InvalidDataException();
        return key;
    }
    static async Task<Identity> Verify(HttpClient http, string uri, string token)
    {
        string challenge = Guid.NewGuid().ToString("N");
        using (var req = new HttpRequestMessage(HttpMethod.Get, uri + "/api/tray/identity"))
        using (var ct = new CancellationTokenSource(2400))
        {
            req.Headers.Add("x-quest-challenge", challenge);
            using (var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct.Token))
            {
                res.EnsureSuccessStatusCode();
                if (!res.Content.Headers.ContentLength.HasValue || res.Content.Headers.ContentLength > 2048) throw new InvalidDataException();
                var stream = await res.Content.ReadAsStreamAsync();
                byte[] buf = new byte[(int)res.Content.Headers.ContentLength.Value];
                int pos = 0;
                while (pos < buf.Length)
                {
                    int n = await stream.ReadAsync(buf, pos, buf.Length - pos, ct.Token);
                    if (n <= 0) throw new InvalidDataException();
                    pos += n;
                }
                var id = new JavaScriptSerializer().Deserialize<Identity>(Encoding.UTF8.GetString(buf));
                Version parsed;
                if (id == null || id.protocol != 1 || id.service != "dsh-quest" || String.IsNullOrEmpty(id.instance) ||
                   String.IsNullOrEmpty(id.version) || !Version.TryParse(id.version.Split('-')[0], out parsed) || parsed < new Version(0, 12, 2) ||
                   id.proof != Mac(token, "quest.tray.identity.v1", challenge, new Uri(uri).Port.ToString(), id.version, id.instance))
                    throw new InvalidDataException();
                return id;
            }
        }
    }
    static async Task SignFor(HttpClient http, HttpRequestMessage req, string endpoint, string dir)
    {
        string key = ReadKey(dir);
        Identity id = await Verify(http, endpoint, key);
        var at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString();
        string nonce = Guid.NewGuid().ToString("N");
        var digest = Mac(key, req.Method == HttpMethod.Post ? "quest.tray.support.v1" : "quest.tray.get.v1", id.instance, req.RequestUri.Port.ToString(), at, nonce, req.RequestUri.PathAndQuery);
        req.Headers.Add("x-quest-tray", at + "." + nonce + "." + digest);
    }
    Task Sign(HttpRequestMessage req) { return SignFor(client, req, origin, home); }
    static int Diff(Snapshot before, Snapshot after)
    {
        int bits = 0;
        if (after.successes > before.successes) bits |= 1;
        if (after.done == after.total && after.total > 0 && after.planCompletions > 0 &&
           (after.planKey != before.planKey || before.done < before.total || after.planCompletions > before.planCompletions)) bits |= 2;
        if (after.failures > before.failures) bits |= 4;
        if (after.reviews > before.reviews || after.pendingIds.Except(before.pendingIds).Any() ||
           after.manual + after.approvals > before.manual + before.approvals) bits |= 8;
        return bits;
    }
    void Changes(Snapshot before, Snapshot after)
    {
        int bits = Diff(before, after);
        if ((bits & 1) != 0) Notice(1, "任务完成");
        if ((bits & 2) != 0) Notice(2, "计划完成");
        if ((bits & 4) != 0) Notice(4, "新增异常");
        if ((bits & 8) != 0) Notice(8, "等待确认");
    }
}
