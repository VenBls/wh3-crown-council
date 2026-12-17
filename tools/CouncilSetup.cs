using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Text;
using System.Windows.Forms;
using System.Reflection;
using System.Threading.Tasks;
[assembly: AssemblyTitle("王冠议会 · 管理本地模组")]
[assembly: AssemblyProduct("Crown Council")]
[assembly: AssemblyVersion("0.10.0.1")]

internal sealed class CouncilSetup:Form {
    readonly string root,node;
    readonly Color ink=Color.FromArgb(13,24,35),plate=Color.FromArgb(22,39,53),line=Color.FromArgb(59,79,91),
      paper=Color.FromArgb(230,234,233),faint=Color.FromArgb(159,179,188),gold=Color.FromArgb(229,191,126);
    readonly TextBox dir=new TextBox();
    readonly Label status=new Label(),feedback=new Label();
    readonly Button install=new Button(),remove=new Button(),browse=new Button(),open=new Button(),stop=new Button(),check=new Button(),link=new Button(),backup=new Button(),restore=new Button();
    bool busy;
    string state="",warning="";
    static string AppRoot(){
        var folder=AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        return File.Exists(Path.Combine(folder,"tools","deploy.ts"))?folder:Directory.GetParent(folder).FullName;
    }
    void TextAt(Label l,Control p,string text,int x,int y,int w,int h,float size,Color color,bool bold){
        l.Text=text;l.Location=new Point(x,y);l.Size=new Size(w,h);
        l.Font=new Font("Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Point);
        l.ForeColor=color;l.BackColor=Color.Transparent;l.TextAlign=ContentAlignment.MiddleLeft;l.UseMnemonic=false;
        p.Controls.Add(l);
    }
    void ButtonAt(Button b,Control p,string title,int x,int y,int w,int h,bool primary,EventHandler fn){
        b.SetBounds(x,y,w,h);b.Text=title;b.FlatStyle=FlatStyle.Flat;
        b.BackColor=primary?gold:plate;b.ForeColor=primary?ink:paper;
        b.FlatAppearance.BorderSize=1;b.FlatAppearance.BorderColor=primary?gold:line;
        b.FlatAppearance.MouseOverBackColor=primary?Color.FromArgb(251,213,145):Color.FromArgb(37,62,81);
        b.Cursor=Cursors.Hand;b.Font=new Font("Microsoft YaHei UI",10,primary?FontStyle.Bold:FontStyle.Regular);
        b.Click+=fn;p.Controls.Add(b);
    }
    CouncilSetup(){
        root=AppRoot();node=Path.Combine(root,"runtime","node.exe");
        if(!File.Exists(node))node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
        Text="王冠议会  ·  模组与伴侣";Font=new Font("Microsoft YaHei UI",10);
        ClientSize=new Size(698,590);FormBorderStyle=FormBorderStyle.FixedSingle;
        MaximizeBox=false;BackColor=ink;ForeColor=paper;StartPosition=FormStartPosition.CenterScreen;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var badge=new PictureBox(){Bounds=new Rectangle(29,26,82,82),SizeMode=PictureBoxSizeMode.Zoom};
        var file=Path.Combine(root,"artifacts","crown_council_v1.png");
        if(File.Exists(file))using(var bmp=new Bitmap(file))badge.Image=new Bitmap(bmp);
        Controls.Add(badge);
        TextAt(new Label(),this,"王冠议会",128,28,300,42,20,paper,true);
        TextAt(new Label(),this,"全面战争：战锤 III    /    单机模组与本机伴侣",131,70,370,30,10,faint,false);
        TextAt(new Label(),this,"BETA    0.9.7",546,34,125,25,9,gold,true);
        var card=new Panel(){Bounds=new Rectangle(30,129,638,178),BackColor=plate};
        Controls.Add(card);
        TextAt(new Label(),card,"游戏目录",18,11,220,28,10,paper,true);
        TextAt(status,card,"正在检查…",305,11,309,28,9,gold,false);
        status.TextAlign=ContentAlignment.MiddleRight;
        var inset=new Panel(){Bounds=new Rectangle(20,49,498,36),BackColor=ink};card.Controls.Add(inset);
        dir.SetBounds(9,7,480,22);dir.Font=new Font("Microsoft YaHei UI",10);dir.BorderStyle=BorderStyle.None;
        dir.AccessibleName="包含 Warhammer3.exe 的文件夹";dir.BackColor=ink;dir.ForeColor=paper;inset.Controls.Add(dir);
        dir.TextChanged+=delegate{SetStatus("目录已更改，请检查");state="";warning="";};
        ButtonAt(browse,card,"浏览…",528,49,90,36,false,delegate{Browse();});
        ButtonAt(install,card,"安装 / 更新",20,105,165,47,true,async delegate{await Apply("--install");});
        ButtonAt(check,card,"检查状态",197,105,117,47,false,async delegate{await Inspect(false);});
        ButtonAt(link,card,"工坊伴侣",326,105,137,47,false,async delegate{
            var tip="工坊版尚未公开。只有另外取得匹配的游戏包时才选择此项。\n\n将移除本工具登记的本地 Mod 和游戏内启动程序，保留网页、存档与议会记录。以后需先打开伴侣，再从模组管理器启动配套游戏包。\n\n确定切换为仅伴侣模式吗？";
            if(MessageBox.Show(this,tip,"切换为工坊伴侣",MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.OK)await Apply("--link");
        });
        ButtonAt(remove,card,"移除组件",475,105,143,47,false,async delegate{
            if(MessageBox.Show(this,"仅移除本工具登记的游戏侧组件。议会档案、个人配置、游戏存档及其他模组均保留。","移除游戏侧组件",MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.OK)await Apply("--remove");
        });
        TextAt(feedback,this,"",31,314,635,69,10,faint,false);
        TextAt(new Label(),this,"本机伴侣",31,397,180,31,11,paper,true);
        TextAt(new Label(),this,"进游戏点「政务终端」即可。网页供详细管理。",32,425,355,49,9,faint,false);
        ButtonAt(stop,this,"停止服务",390,409,114,46,false,async delegate{await CallService("stop");});
        ButtonAt(open,this,"打开网页  →",515,409,153,46,true,delegate{Launch();});
        Controls.Add(new Panel(){Bounds=new Rectangle(30,479,638,1),BackColor=line});
        TextAt(new Label(),this,"私人档案",31,494,180,31,11,paper,true);
        TextAt(new Label(),this,"含议会、人物与战报。游戏存档需另行保管。",32,522,355,44,9,faint,false);
        ButtonAt(backup,this,"备份档案",390,506,114,46,false,async delegate{await Transfer(false);});
        ButtonAt(restore,this,"检查 / 导入",515,506,153,46,false,async delegate{await Transfer(true);});
        AcceptButton=check;
        Shown+=async delegate{await Inspect(true);};
        FormClosing+=delegate(object sender,FormClosingEventArgs e){if(busy)e.Cancel=true;};
    }
    void SetStatus(string msg){status.Text=msg;}
    void Say(string msg,bool error){feedback.ForeColor=error?Color.FromArgb(243,158,130):faint;feedback.Text=msg;}
    void WaitUI(bool x){
        busy=x;UseWaitCursor=x;dir.ReadOnly=x;
        foreach(Button b in new[]{install,remove,browse,open,check,stop,link,backup,restore})b.Enabled=!x;
    }
    void Browse(){
        using(var b=new FolderBrowserDialog()){
            b.ShowNewFolderButton=false;b.Description="选择含 Warhammer3.exe 的游戏安装目录";
            if(Directory.Exists(dir.Text))b.SelectedPath=dir.Text;
            if(b.ShowDialog(this)==DialogResult.OK)dir.Text=b.SelectedPath;
        }
    }
    void Launch(){
        try{
            var app=Path.Combine(root,"artifacts","CrownCouncil.exe");
            Process.Start(new ProcessStartInfo(app){WorkingDirectory=root,UseShellExecute=false});
            Say("已请求在默认浏览器中打开议会。网页关闭后，可在这里停止服务。",false);
        }catch(Exception e){Say(e.Message,true);}
    }
    async Task Transfer(bool importing){
        string file,filter="王冠议会私人档案 (*.ccarchive)|*.ccarchive";
        if(importing){
            using(var pick=new OpenFileDialog(){Title="只选择自己在本机备份的档案",Filter=filter,RestoreDirectory=true,CheckFileExists=true}){
                if(pick.ShowDialog(this)!=DialogResult.OK)return;
                file=pick.FileName;
            }
        }else{
            using(var save=new SaveFileDialog(){Title="备份含私聊的议会档案，请保存在私人目录",Filter=filter,DefaultExt="ccarchive",RestoreDirectory=true,OverwritePrompt=false,FileName="王冠议会-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".ccarchive"}){
                if(save.ShowDialog(this)!=DialogResult.OK)return;
                file=save.FileName;
                if(File.Exists(file)){Say("同名文件已经存在，请换一个新文件名。",true);return;}
            }
        }
        WaitUI(true);
        try{
            Say("正在核对档案完整性…",false);
            if(!importing){Say(await Run("tools/archive.ts --backup",null,file),false);return;}
            var info=(await Run("tools/archive.ts --check",null,file)).Replace("\r","").Split('\n');
            if(info.Length!=3||!System.Text.RegularExpressions.Regex.IsMatch(info[0],"^[a-f0-9]{64}$"))throw new Exception("备份未通过校验。");
            if(info[1]!="empty"){
                Say("已校验。"+info[2]+"\n当前已有记录。请在新解压的伴侣首次打开议会前导入，原记录不变。",false);
                return;
            }
            var notice=info[2]+"\n\n将把议会记录和人物写入当前空白伴侣。请只导入自己保管的档案。未执行的旧指令会停用，游戏存档、模型配置和登录凭据不会导入。\n\n确定导入吗？";
            if(MessageBox.Show(this,notice,"导入私人档案",MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.OK){
                Say("已取消，未导入任何数据。",false);return;
            }
            Say(await Run("tools/archive.ts --restore "+info[0],null,file),false);
        }catch(Exception e){Say(e.Message,true);}finally{WaitUI(false);}
    }
    Task<string> Run(string command,string game,string archive=null){
        return Task.Run(delegate{
            if(!File.Exists(node)||!File.Exists(Path.Combine(root,"tools","deploy.ts")))throw new Exception("找不到伴侣组件，请完整解压后再运行。");
            var opt=new ProcessStartInfo(node,command){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,
              RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
            foreach(var k in new[]{"COUNCIL_HOME","COUNCIL_FOLIOS","WH3_ROOT","WH3_SAVES","NODE_OPTIONS","COUNCIL_ARCHIVE"})opt.EnvironmentVariables.Remove(k);
            opt.EnvironmentVariables["PORT"]="37831";
            if(!String.IsNullOrWhiteSpace(archive))opt.EnvironmentVariables["COUNCIL_ARCHIVE"]=archive;
            if(!String.IsNullOrWhiteSpace(game))opt.EnvironmentVariables["WH3_ROOT"]=game;
            using(var p=Process.Start(opt)){
                var stdout=p.StandardOutput.ReadToEndAsync();var stderr=p.StandardError.ReadToEndAsync();
                p.WaitForExit();Task.WaitAll(stdout,stderr);
                if(p.ExitCode!=0)throw new Exception(stderr.Result.Trim());
                return stdout.Result.Trim();
            }
        });
    }
    async Task ReadStatus(){
        var output=(await Run("tools/deploy.ts --inspect",dir.Text.Trim())).Replace("\r","").Split('\n');
        state=output[0];
        warning=output.Length>1?output[1]:"";
        string value=state=="enabled"?"本地模组已启用":state=="disabled"?"已安装 · 管理器已停用":state=="legacy"?"检测到旧版自动加载包":state=="missing"?"未安装本地模组":state=="companion"?"工坊模式 · 仅伴侣":state=="unknown"?"已安装 · 等待管理器确认":state=="invalid"?"未找到游戏目录":"同名文件需要检查";
        if(warning.Length>0&&(state=="enabled"||state=="companion"))value+=" · 请核对";
        SetStatus(value);
        dir.SelectionLength=0;
        dir.SelectionStart=0;
        ActiveControl=check;
    }
    void Advice(string result){
        if(!String.IsNullOrEmpty(warning)){
            Say(warning,state!="missing"&&state!="invalid");
            return;
        }
        var next=state=="enabled"?"已核对游戏包和伴侣。进游戏点「政务终端」，左上角「切换」可配置服务。\n需要停用时，在官方模组管理器取消勾选并重启游戏。":
                 state=="companion"?"先在这里点「打开网页」启动伴侣，再从管理器启动配套游戏包。\n工坊版尚未公开。如需恢复本地模组，请点「安装 / 更新」。":
                 "在官方模组管理器中勾选 Crown_council_v1.Pack 并启动游戏。\n请保留当前伴侣文件夹。";
        if(result.Length>0)next=result+"\n"+next.Split('\n')[0];
        Say(next,false);
    }
    async Task Inspect(bool locate){
        WaitUI(true);
        try{
            if(locate||String.IsNullOrWhiteSpace(dir.Text))dir.Text=await Run("tools/deploy.ts --path",null);
            await ReadStatus();
            Advice("");
        }catch(Exception e){SetStatus("未完成");Say(e.Message,true);}finally{WaitUI(false);}
    }
    async Task Apply(string action){
        WaitUI(true);
        try{
            string target=dir.Text.Trim();
            if(!Path.IsPathRooted(target)||!File.Exists(Path.Combine(target,"Warhammer3.exe")))throw new Exception("请先选择正确的游戏目录。");
            Say("正在核验文件和游戏状态…",false);
            var message=await Run("tools/deploy.ts "+action,target);
            await ReadStatus();
            if(action=="--remove")Say(message,false);
            else Advice(message.Contains("更新 0 项")?"已是当前版本，无需改动。":action=="--link"?"已切换为仅伴侣模式。":"已完成安装。更换版本后请重新启动伴侣。");
        }catch(Exception e){Say(e.Message,true);}finally{WaitUI(false);}
    }
    async Task CallService(string action){
        WaitUI(true);
        try{Say(await Run("tools/service.mjs "+action,null),false);}
        catch(Exception e){Say(e.Message,true);}finally{WaitUI(false);}
    }
    [STAThread] static void Main(){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new CouncilSetup());
    }
}
