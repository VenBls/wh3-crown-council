using System;
using System.IO;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Text;
using System.Security.Cryptography;
using System.Reflection;
[assembly: AssemblyTitle("王冠议会")]
[assembly: AssemblyProduct("Crown Council")]
[assembly: AssemblyVersion("0.9.7.1")]

// Local GUI entry point. Operates only on the installed council, without
// registering a URL scheme, Windows service, startup task or global hotkey.
internal static class CrownCouncil {
    static string root, game, node;
    static string HashFile(string file){
        using(var stream=File.OpenRead(file))using(var h=SHA256.Create())return Convert.ToBase64String(h.ComputeHash(stream));
    }
    static void Resolve(bool fromGame){
        var exe=Application.ExecutablePath;
        var baseDir=Directory.GetParent(Path.GetDirectoryName(exe)).FullName;
        root=baseDir;
        if(fromGame){
            string locator=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CrownCouncil","companion.txt");
            if(!File.Exists(locator)||new FileInfo(locator).Length>4096)throw new Exception("请先用王冠议会安装器定位本机伴侣。");
            var location=File.ReadAllLines(locator,Encoding.UTF8);
            if(location.Length!=2||!String.Equals(location[0],baseDir,StringComparison.OrdinalIgnoreCase)||!Regex.IsMatch(location[1],@"^[a-zA-Z]:\\"))
               throw new Exception("游戏位置发生变化，请重新安装王冠议会。");
            root=Path.GetFullPath(location[1]);
            game=baseDir;
            if(!File.Exists(Path.Combine(game,"Warhammer3.exe"))||!File.Exists(Path.Combine(root,"artifacts","CrownCouncil.exe"))||
                HashFile(exe)!=HashFile(Path.Combine(root,"artifacts","CrownCouncil.exe")))
               throw new Exception("本机伴侣已移动或更新。请关闭游戏并重新运行安装器。");
        }else{
            var configured=Path.Combine(root,".local","game-dir.txt");
            if(File.Exists(configured))game=File.ReadAllText(configured).Trim();
        }
        node=Path.Combine(root,"runtime","node.exe");
        if(!File.Exists(node))node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
        if(!File.Exists(node)||!File.Exists(Path.Combine(root,"tools","service.mjs"))||!File.Exists(Path.Combine(root,"dist","index.html")))
            throw new Exception("缺少本机伴侣组件。请完整解压安装包。");
    }
    const string host = "http://127.0.0.1:37831/";
    static string Ticket(){
        string file=Path.Combine(game,"crown_open.tsv");
        var info=new FileInfo(file);
        if(!info.Exists || info.Length>190 || (info.Attributes&FileAttributes.ReparsePoint)!=0 || Math.Abs((DateTime.UtcNow-info.LastWriteTimeUtc).TotalSeconds)>35) return null;
        var m=Regex.Match(File.ReadAllText(file),@"\ACCE1\t(?:frontend|campaign|battle)\t([0-9]{1,15}-[0-9]{1,12})\t[0-9]{1,10}\t[0-9]{1,15}\t(\1-[1-9][0-9]{0,7})\tEND\r?\n\z");
        return m.Success?m.Groups[2].Value:null;
    }
    static void Start(){
        var p = new ProcessStartInfo(node,"tools/service.mjs start");
        p.WorkingDirectory=root;
        p.UseShellExecute=false;
        p.CreateNoWindow=true;
        p.EnvironmentVariables["PORT"]="37831";
        foreach(var k in new[]{"COUNCIL_HOME","COUNCIL_FOLIOS","WH3_ROOT","WH3_SAVES","NODE_OPTIONS"}) p.EnvironmentVariables.Remove(k);
        if(!String.IsNullOrEmpty(game))p.EnvironmentVariables["WH3_ROOT"]=game;
        using(var server=Process.Start(p)){
            if(!server.WaitForExit(21000)||server.ExitCode!=0)
                throw new Exception("无法启动本机议会。请检查端口 37831 和 .local\\council\\service.log。");
        }
    }
    static void Show(string ticket){
        Start();
        if(ticket!=null && Ticket()!=ticket) throw new Exception("已经切换了游戏场景，请再次点击议会。");
        var page=new ProcessStartInfo(host+(ticket==null?"":"#game="+ticket));
        page.UseShellExecute=true;
        Process.Start(page);
    }
    [STAThread]
    static int Main(string[] args){
        bool workshop=args.Length==2 && args[0]=="--workshop" && Regex.IsMatch(args[1],@"\A[0-9]{1,15}-[0-9]{1,12}-[1-9][0-9]{0,7}\z");
        if(!workshop && (args.Length>1 || args.Length==1&&args[0]!="--game")) return 2;
        try {
            bool own;
            using(var gate=new Mutex(true,@"Local\WarHammer3Mcp.CrownCouncil.Open",out own)){
                if(!own) return 0;
                Resolve(args.Length==1);
                string ticket=args.Length!=0?Ticket():null;
                if(args.Length!=0&&ticket==null || workshop&&ticket!=args[1]) return 3;
                Show(ticket);
            }
            return 0;
        } catch(Exception e){
            MessageBox.Show(e.Message,"王冠议会",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            return 1;
        }
    }
}
