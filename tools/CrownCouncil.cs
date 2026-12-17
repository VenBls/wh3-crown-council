using System;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Text;
using System.Security.Cryptography;
using System.Reflection;
[assembly: AssemblyTitle("王冠议会")]
[assembly: AssemblyProduct("Crown Council")]
[assembly: AssemblyVersion("0.10.0.1")]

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
    static void Start(bool wait=true){
        var p = new ProcessStartInfo(node,"tools/service.mjs start");
        p.WorkingDirectory=root;
        p.UseShellExecute=false;
        p.CreateNoWindow=true;
        p.EnvironmentVariables["PORT"]="37831";
        foreach(var k in new[]{"COUNCIL_HOME","COUNCIL_FOLIOS","WH3_ROOT","WH3_SAVES","NODE_OPTIONS"}) p.EnvironmentVariables.Remove(k);
        if(!String.IsNullOrEmpty(game))p.EnvironmentVariables["WH3_ROOT"]=game;
        using(var server=Process.Start(p)){
            if(!wait)return;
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
    // One click, one short-lived pipe. Neither service nor filesystem sees
    // the draft. Never poll the clipboard, simulate keys or focus a window.
    static int Paste(){
        string path=Path.Combine(game,"crown_paste.tsv");
        var f=new FileInfo(path);
        if(!f.Exists||f.Length>150||(f.Attributes&FileAttributes.ReparsePoint)!=0||Math.Abs((DateTime.UtcNow-f.LastWriteTimeUtc).TotalSeconds)>5)return 3;
        var match=Regex.Match(File.ReadAllText(path),@"\ACCP1\t([0-9]{1,15}-[0-9]{1,12}-[0-9]{1,9})\t([a-f0-9]{24})\tEND\r?\n\z");
        if(!match.Success)return 3;
        string key=match.Groups[1].Value;
        var acl=new PipeSecurity();
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
        using(var pipe=new NamedPipeServerStream("CrownCouncil.Paste."+key+"."+match.Groups[2].Value,PipeDirection.Out,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,0,4096,acl)){
            var connect=pipe.BeginWaitForConnection(null,null);
            if(!connect.AsyncWaitHandle.WaitOne(5200))return 4;
            pipe.EndWaitForConnection(connect);
            if(!File.Exists(path) || File.ReadAllText(path)!=match.Value)return 3;
            string status="ok",text="";
            try{
                if(Clipboard.ContainsText(TextDataFormat.UnicodeText))text=Clipboard.GetText(TextDataFormat.UnicodeText);
                if(String.IsNullOrWhiteSpace(text)){status="empty";text="-";}
                else if(text.Length>2000||Encoding.UTF8.GetByteCount(text)>2000){status="long";text="-";}
                    else if(Regex.IsMatch(text.Trim(),@"(?i)(?:\bsk-[a-z0-9_\-]{8,}|\bbearer\s+\S{8,}|\b(?:github_pat_|gh[pousr]_|AIza)[a-z0-9_\-]{12,}|\A[a-z0-9_\-.+=]{44,}\z)")){status="sensitive";text="-";}
                    else text=Regex.Replace(text,@"[\x00-\x1f\x7f]+"," ").Replace('[','［').Replace(']','］');
            }catch{status="busy";text="-";}
            byte[] bytes=Encoding.UTF8.GetBytes("CCP1\t"+key+"\t"+status+"\t"+text+"\tEND\n");
            pipe.Write(bytes,0,bytes.Length);
            pipe.Flush();
        }
        return 0;
    }
    // The service supplies provider-specific entropy via private pipes.
    static int Vault(){
        byte[] data=null,result=null;
        try{
            using(var input=Console.OpenStandardInput())
            using(var output=Console.OpenStandardOutput()){
                byte[] packet=new byte[8192];
                int len=0,next;
                while(len<packet.Length&&(next=input.Read(packet,len,packet.Length-len))>0)len+=next;
                if(len<33 || len==packet.Length)return 3;
                var mode=packet[0];
                byte[] scope=new byte[32];
                Buffer.BlockCopy(packet,1,scope,0,scope.Length);
                if((mode!=1&&mode!=2)||len<=33)return 3;
                data=new byte[len-33];Buffer.BlockCopy(packet,33,data,0,data.Length);
                Array.Clear(packet,0,packet.Length);
                result=mode==2?ProtectedData.Unprotect(data,scope,DataProtectionScope.CurrentUser)
                              :ProtectedData.Protect(data,scope,DataProtectionScope.CurrentUser);
                output.Write(result,0,result.Length);output.Flush();
                return 0;
            }
        }catch{return 5;}
        finally{
            if(data!=null)Array.Clear(data,0,data.Length);
            if(result!=null)Array.Clear(result,0,result.Length);
        }
    }
    [STAThread]
    static int Main(string[] args){
        if(args.Length==1&&args[0]=="--vault")return Vault();
        bool paste=args.Length==1 && args[0]=="--paste";
        bool native=args.Length==1 && args[0]=="--native";
        bool terminal=args.Length==1 && args[0]=="--terminal";
        bool workshop=args.Length==2 && args[0]=="--workshop" && Regex.IsMatch(args[1],@"\A[0-9]{1,15}-[0-9]{1,12}-[1-9][0-9]{0,7}\z");
        if(!paste && !native && !terminal && !workshop && (args.Length>1 || args.Length==1&&args[0]!="--game")) return 2;
        try {
            bool own;
            using(var gate=new Mutex(true,@"Local\WarHammer3Mcp.CrownCouncil.Open",out own)){
                if(!own) return 0;
                Resolve(args.Length==1);
                if(paste)return Paste();
                if(terminal){
                    var f=new FileInfo(Path.Combine(game,"crown_terminal.tsv"));
                    if(!f.Exists||f.Length>180||(f.Attributes&FileAttributes.ReparsePoint)!=0||Math.Abs((DateTime.UtcNow-f.LastWriteTimeUtc).TotalSeconds)>30)return 3;
                    if(!Regex.IsMatch(File.ReadAllText(f.FullName),@"\ACCT1\t(frontend|campaign|battle)\t([0-9]{1,15}-[0-9]{1,12})\t[0-9]{1,10}\t[0-9]{1,15}\t\2-[1-9][0-9]{0,7}\t(chat|settings|openai|compatible)\t(-|[a-f0-9]{12})\tEND\r?\n\z"))return 3;
                    Start(false);
                    return 0;
                }
                if(native){
                    var f=new FileInfo(Path.Combine(game,"crown_chat.tsv"));
                    if(!f.Exists || f.Length>190 || (f.Attributes&FileAttributes.ReparsePoint)!=0 || Math.Abs((DateTime.UtcNow-f.LastWriteTimeUtc).TotalSeconds)>30) return 3;
                    if(!Regex.IsMatch(File.ReadAllText(f.FullName),@"\ACCN1\t(frontend|campaign|battle)\t[0-9]+-[0-9]+\t[0-9]+\t[0-9]+\t[0-9]+\thello\t(default|offline|codex)\t-\t(-|desk2|desk3)\tEND\r?\n\z"))return 3;
                    Start(false);
                    return 0;
                }
                string ticket=args.Length!=0?Ticket():null;
                if(args.Length!=0&&ticket==null || workshop&&ticket!=args[1]) return 3;
                Show(ticket);
            }
            return 0;
        } catch(Exception e){
            if(paste||native||terminal) return 1;
            MessageBox.Show(e.Message,"王冠议会",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            return 1;
        }
    }
}
