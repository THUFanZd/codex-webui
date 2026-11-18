using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;

internal static class DesktopLauncher {
    [STAThread]
    private static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "../.."));
        string identity;
        using (SHA256 hash = SHA256.Create()) {
            identity = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(root.ToLowerInvariant()))).Replace("-", "").Substring(0, 20);
        }
        bool created;
        using (EventWaitHandle activation = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\CodexWebUI-Open-" + identity))
        using (Mutex mutex = new Mutex(true, "Local\\CodexWebUI-" + identity, out created)) {
            if (!created) { activation.Set(); return; }
            try {
                using (LauncherForm form = new LauncherForm(root, activation, args.Contains("--no-browser"))) {
                    Application.Run(form);
                }
            } catch (Exception error) {
                MessageBox.Show(error.Message, "Codex Web UI", MessageBoxButtons.OK, MessageBoxIcon.Error);
            } finally { mutex.ReleaseMutex(); }
        }
    }
}

internal sealed class LauncherForm : Form {
    private readonly string root;
    private readonly bool noBrowser;
    private readonly EventWaitHandle activation;
    private readonly Label status;
    private readonly LinkLabel address;
    private readonly Button open;
    private readonly System.Windows.Forms.Timer timer;
    private readonly StreamWriter log;
    private readonly string logPath;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private Process server;
    private OwnedJob job;
    private Task<string> output;
    private Task<string> errors;
    private string url;
    private string failure;

    internal LauncherForm(string root, EventWaitHandle activation, bool noBrowser) {
        this.root = root;
        this.activation = activation;
        this.noBrowser = noBrowser;
        string runtime = Path.Combine(root, ".tmp", "desktop");
        Directory.CreateDirectory(runtime);
        logPath = Path.Combine(runtime, "launcher-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Process.GetCurrentProcess().Id + ".log");
        log = new StreamWriter(logPath, true, new UTF8Encoding(false));
        log.AutoFlush = true;
        Text = "Codex Web UI";
        ClientSize = new Size(480, 232);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Microsoft YaHei UI", 10);
        Icon = SystemIcons.Application;

        Label heading = new Label { Text = "Codex Web UI", Font = new Font(Font.FontFamily, 16, FontStyle.Bold) };
        heading.SetBounds(22, 18, 430, 35);
        status = new Label { Text = "正在启动…" };
        status.SetBounds(24, 63, 430, 43);
        address = new LinkLabel { Text = "服务准备好后会自动打开网页" };
        address.SetBounds(24, 109, 430, 25);
        address.LinkClicked += delegate { OpenInterface(); };
        Label hint = new Label { Text = "关闭此窗口会停止本次服务及其正在执行的任务。", ForeColor = Color.DimGray };
        hint.SetBounds(24, 140, 440, 24);
        open = new Button { Text = "打开界面", Enabled = false };
        open.SetBounds(24, 179, 120, 33);
        open.Click += delegate {
            if (url != null) OpenInterface();
            else BeginServer();
        };
        Button logs = new Button { Text = "查看日志" };
        logs.SetBounds(154, 179, 110, 33);
        logs.Click += delegate { Process.Start("notepad.exe", "\"" + logPath + "\""); };
        Button close = new Button { Text = "停止并关闭" };
        close.SetBounds(324, 179, 130, 33);
        close.Click += delegate { Close(); };
        Controls.AddRange(new Control[] { heading, status, address, hint, open, logs, close });
        timer = new System.Windows.Forms.Timer { Interval = 200 };
        timer.Tick += delegate {
            try {
                if (activation.WaitOne(0)) {
                    WindowState = FormWindowState.Normal;
                    Show();
                    Activate();
                }
                ReadOutput();
            } catch (Exception error) { ShowFailure(error.Message); StopServer(); }
        };
        Shown += delegate { timer.Start(); BeginServer(); };
        FormClosing += delegate { timer.Stop(); StopServer(); };
    }

    private void BeginServer() {
        StopServer();
        failure = null;
        open.Enabled = false;
        status.Text = "正在启动…";
        address.Text = "服务准备好后会自动打开网页";
        try {
            string node = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator)
                .Where(directory => !String.IsNullOrWhiteSpace(directory))
                .Select(directory => Path.Combine(directory.Trim('"'), "node.exe")).FirstOrDefault(File.Exists);
            if (node == null) throw new InvalidOperationException("请先安装 Node.js，再启动此快捷方式。");
            job = new OwnedJob();
            server = new Process();
            server.StartInfo = new ProcessStartInfo {
                FileName = node,
                Arguments = "\"" + Path.Combine(root, "scripts", "windows", "desktop-server.cjs") + "\"",
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            server.Start();
            // The child cannot initialize Next or spawn descendants before this handshake.
            job.Assign(server.Handle);
            output = server.StandardOutput.ReadLineAsync();
            errors = server.StandardError.ReadLineAsync();
            server.StandardInput.WriteLine("start");
        } catch (Exception error) { ShowFailure(error.Message); StopServer(); }
    }

    private void ReadOutput() {
        if (server == null) return;
        for (int count = 0; count < 100 && output != null && output.IsCompleted; count++) {
            string line = output.GetAwaiter().GetResult();
            output = null;
            if (line == null) break;
            log.WriteLine(line);
            if (line.StartsWith("CODEX_WEBUI ", StringComparison.Ordinal)) {
                Dictionary<string, object> message = json.Deserialize<Dictionary<string, object>>(line.Substring(12));
                switch ((string)message["type"]) {
                    case "phase": status.Text = (string)message["message"]; break;
                    case "error": ShowFailure((string)message["message"]); break;
                    case "ready":
                        Uri local = new Uri((string)message["url"]);
                        if (local.Scheme != "http" || local.Host != "127.0.0.1" || local.Port <= 0 || Convert.ToInt32(message["pid"]) != server.Id)
                            throw new InvalidOperationException("启动器收到无效的本地服务地址。");
                        url = local.AbsoluteUri.TrimEnd('/');
                        address.Text = url;
                        status.Text = "已启动，可以使用折叠、树状问答和桌宠。";
                        open.Text = "打开界面";
                        open.Enabled = true;
                        if (!noBrowser) OpenInterface();
                        break;
                }
            }
            output = server.StandardOutput.ReadLineAsync();
        }
        for (int count = 0; count < 100 && errors != null && errors.IsCompleted; count++) {
            string line = errors.GetAwaiter().GetResult();
            errors = null;
            if (line == null) break;
            log.WriteLine(line);
            errors = server.StandardError.ReadLineAsync();
        }
        if (server.HasExited) {
            if (failure == null) ShowFailure("服务已结束（退出码 " + server.ExitCode + "），可查看日志后重试。");
            StopServer();
        }
    }

    private void ShowFailure(string message) {
        failure = message;
        status.Text = message;
        log.WriteLine(message);
        open.Text = "重试启动";
        open.Enabled = true;
    }

    private void OpenInterface() {
        if (url == null) return;
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { status.Text = "服务已启动，请把下方地址复制到浏览器。"; }
    }

    private void StopServer() {
        url = null;
        if (server != null) {
            try {
                if (!server.HasExited) {
                    server.StandardInput.WriteLine("stop");
                    server.WaitForExit(1500);
                }
            } catch (InvalidOperationException) { }
            catch (IOException) { }
        }
        if (job != null) { job.Dispose(); job = null; }
        if (server != null) { server.Dispose(); server = null; }
        output = null;
        errors = null;
    }

    protected override void Dispose(bool disposing) {
        if (disposing) {
            StopServer();
            timer.Dispose();
            log.Dispose();
        }
        base.Dispose(disposing);
    }
}

internal sealed class OwnedJob : SafeHandleZeroOrMinusOneIsInvalid {
    [StructLayout(LayoutKind.Sequential)]
    private struct Limits {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr Minimum, Maximum;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Counters { public ulong A, B, C, D, E, F; }
    [StructLayout(LayoutKind.Sequential)]
    private struct Extended {
        public Limits Basic;
        public Counters IO;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int type, ref Extended info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);

    internal OwnedJob() : base(true) {
        SetHandle(CreateJobObject(IntPtr.Zero, null));
        if (IsInvalid) throw new Win32Exception();
        Extended info = new Extended();
        info.Basic.Flags = 0x2000;
        if (!SetInformationJobObject(handle, 9, ref info, (uint)Marshal.SizeOf(info))) {
            int error = Marshal.GetLastWin32Error();
            Dispose();
            throw new Win32Exception(error);
        }
    }
    internal void Assign(IntPtr process) {
        if (!AssignProcessToJobObject(handle, process)) throw new Win32Exception();
    }
    protected override bool ReleaseHandle() { return CloseHandle(handle); }
}
