using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using D=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Terminal {
    StackPanel Page {get{return Stack("Page");}}
    PasswordBox password;
    string[] modes={"auto","major","manual"};
    string[] providers={"codex","openai","compatible","offline"};
    string NameOf(string k){
        return k=="openai"?"OpenAI API":k=="compatible"?"兼容 API":k=="codex"?"Codex":"离线简报";
    }
    void Nav(string name){
        foreach(string k in new[]{"Chats","Orders","People","Settings","Rules"}){
            Btn(k).Foreground=C(k==name?"#F7E6BB":"#BED0D1");
            Btn(k).Background=C(k==name?"#314D54":"#00000000");
        }
    }
    void ClearPage(){
        if(password!=null){password.Clear();password=null;}
        Page.Children.Clear();V("PageNotice",false);
    }
    void OpenPage(string name,string title){
        ClearPage();V("Layer",true);page=name;Nav(name);
        T("PageTitle").Text=title;N<ScrollViewer>("PageScroll").ScrollToTop();
    }
    void Chat(){
        page="";Nav("Chats");ClearPage();V("Layer",false);
        if(window.IsActive)Input.Focus();
    }
    void Space(UIElement ui,double top=0,double bottom=0){
        var block=ui as FrameworkElement;
        if(block!=null)block.Margin=new Thickness(0,top,0,bottom);
    }
    StackPanel Panel(string title="",string description=""){
        var pane=new StackPanel();
        var box=Box(pane);box.BorderBrush=C("#DFE7E4");box.BorderThickness=new Thickness(1);Space(box,0,13);Page.Children.Add(box);
        if(title!=""){
            var heading=Text(title,15,"#213E40",true);Space(heading,0,description!=""?5:11);pane.Children.Add(heading);
        }
        if(description!=""){
            var help=Text(description,12,"#748685");Space(help,0,11);pane.Children.Add(help);
        }
        return pane;
    }
    void Caption(Panel pane,string title){
        var label=Text(title,13,"#435C5D",true);Space(label,6,6);pane.Children.Add(label);
    }
    TextBox Edit(Panel pane,string text,int maxLength){
        var input=new TextBox{Text=text,MaxLength=maxLength,Height=37,FontSize=14};
        Apply(input,"Edit");Space(input,0,8);pane.Children.Add(input);
        return input;
    }
    void Selectable(Panel p,string text,int size=14,string color="#3A5150"){
        if(text=="")return;
        var box=new TextBox{Text=text,IsReadOnly=true,IsTabStop=false,IsUndoEnabled=false,TextWrapping=TextWrapping.Wrap,Foreground=C(color),FontSize=size,
                    Background=Brushes.Transparent,BorderThickness=new Thickness(0),Padding=new Thickness(0),SelectionBrush=C("#79B6AB")};
        TextBlock.SetLineHeight(box,23);Apply(box,"Edit");Space(box,2,4);
        box.PreviewMouseWheel+=delegate(object sender,MouseWheelEventArgs e){
            var v=N<ScrollViewer>("PageScroll");v.ScrollToVerticalOffset(v.VerticalOffset-e.Delta*0.55);e.Handled=true;
        };
        p.Children.Add(box);
    }
    Action<string> Options(Panel parent,string[] keys,string selected,Func<string,string> label,Action<string> update){
        var row=new WrapPanel();var buttons=new Dictionary<string,Button>();
        Action<string> redraw=delegate(string key){
            foreach(var pair in buttons){
                bool enabled=pair.Key==key;
                pair.Value.Background=C(enabled?"#DCEFE8":"#F1F4F4");
                pair.Value.Foreground=C(enabled?"#0E6457":"#516666");
                pair.Value.BorderBrush=C(enabled?"#86BAAB":"#E6EDEB");
                pair.Value.FontWeight=enabled?FontWeights.SemiBold:FontWeights.Normal;
            }
        };
        foreach(string code in keys){
            string item=code;
            var b=ButtonOf(label(item),delegate{redraw(item);update(item);});
            b.Margin=new Thickness(0,0,7,6);b.Padding=new Thickness(14,8,14,8);b.BorderThickness=new Thickness(1);
            buttons[code]=b;row.Children.Add(b);
        }
        redraw(selected);
        parent.Children.Add(row);
        return redraw;
    }
    void RightAction(Panel pane,string label,Action action){
        var b=ButtonOf(label,action,"Action");b.HorizontalAlignment=HorizontalAlignment.Right;Space(b,10,0);
        pane.Children.Add(b);
    }
    void ServiceMenu(){
        var items=new Dictionary<string,Action>();
        foreach(string key in providers){
            string k=key;
            items[(S(services,"current")==k?"✓  ":"     ")+NameOf(k)]=delegate{Service(k);};
        }
        Menu(compact?Btn("More"):Btn("Switch"),items);
    }
    Action<string> Effort(Panel parent,string which,string current,bool personal,Action<string> changed){
        var choices=new[]{"auto","low","medium","high","xhigh","max","ultra"}.Take(which=="codex"?7:which=="openai"?6:5).ToArray();
        var labels=new[]{personal?"继承全局":"跟随模型","低","中","高","极高","最大","超高"};
        return Options(parent,choices,current,k=>labels[Array.IndexOf(choices,k)],changed);
    }
    // The password never traverses the game mailbox, a URL or a command line.
    string Seal(string revision,string key,string address){
        byte[] secret=Encoding.UTF8.GetBytes(password.Password.Trim());
        try{
            using(var hash=SHA256.Create()){
                var nonce=hash.ComputeHash(Encoding.UTF8.GetBytes(String.Join("\0",new[]{"CrownCouncil/terminal/v1",revision,key,address})));
                return Convert.ToBase64String(ProtectedData.Protect(secret,nonce,DataProtectionScope.CurrentUser));
            }
        }finally{Array.Clear(secret,0,secret.Length);}
    }
    void Service(string which){
        if(!providers.Contains(which))which="offline";
        route=which;
        OpenPage("Settings","会谈服务");
        var current=S(services,"current");
        var baseline=S(services,"revision");
        var cfg=O(services,which);
        bool api=which=="openai"||which=="compatible",official=which=="openai",offline=which=="offline";
        string status=S(cfg,"key");
        var top=new StackPanel();Page.Children.Add(top);
        Options(top,providers,which,NameOf,delegate(string k){if(k!=which)Service(k);});
        var now=Text("当前默认    "+NameOf(current)+"     ·     对新消息生效，保留人物单独设置",12,"#67807E");
        Space(now,4,15);top.Children.Add(now);
        string intro=offline?"使用本地规则提供收支、军情简报和支持的指令。":which=="codex"?
            (B(cfg,"ready")?"已识别本机的 Codex 登录。模型留空时跟随本机默认设置。":"未检测到 Codex 登录。登录前仅可使用离线简报。"):
            official?"使用 OpenAI 官方 Responses API。":"使用兼容 Chat Completions 的服务。请填写基础地址。";
        var p=Panel(NameOf(which),intro);
        TextBox url=null,id=null;
        string effort=S(cfg,"effort");
        if(effort=="")effort="auto";
        if(api){
            Caption(p,"服务地址");
            url=Edit(p,S(cfg,"base"),280);
            if(official){url.IsReadOnly=true;url.Background=C("#F1F4F3");url.ToolTip="官方地址固定，其他服务请选择兼容 API。";}
            else{
                var example=Text("例如 https://api.example.com/v1  或  http://127.0.0.1:1234/v1",12,"#748987");Space(example,0,5);p.Children.Add(example);
            }
        }
        if(!offline){
            Caption(p,"模型 ID");id=Edit(p,S(cfg,"id"),which=="compatible"?120:90);
            Caption(p,"推理强度");
            Effort(p,which,effort,false,k=>effort=k);
        }
        CheckBox anonymous=null;
        if(api){
            var bar=new DockPanel{Margin=new Thickness(0,10,0,5)};
            string caption=status=="saved"?"已加密保存 · 留空沿用":status=="memory"?"仅内存可用":status=="locked"?"原密钥不可用":"尚未填写";
            if(status!="none"){
                var clear=ButtonOf("清除密钥",delegate{
                    Write(new{op="save",epoch=epoch,form=new{provider=which,revision=baseline,policy="forget"}});
                });
                clear.Padding=new Thickness(7,3,7,3);clear.Foreground=C("#97543B");clear.FontSize=12;
                Add(bar,clear,Dock.Right);
            }
            bar.Children.Add(Text("API 密钥     "+caption,13,"#3C5F58",true));p.Children.Add(bar);
            password=new PasswordBox{Height=38,PasswordChar='●',MaxLength=1200,ToolTip="输入或使用 Ctrl + V 粘贴密钥"};
            Apply(password,"Input");p.Children.Add(password);
            if(!official){
                anonymous=new CheckBox{Content="此服务无需密钥",FontSize=13,IsChecked=status=="none",Foreground=C("#526967")};
                Space(anonymous,8,1);p.Children.Add(anonymous);
                password.PasswordChanged+=delegate{if(password!=null&&password.SecurePassword.Length>0)anonymous.IsChecked=false;};
                anonymous.Checked+=delegate{if(password!=null)password.Clear();};
            }
            var privacy=Text("密钥仅保存在本机，用当前 Windows 用户加密。",12,"#728584");Space(privacy,8,2);p.Children.Add(privacy);
        }
        RightAction(p,"保存并使用",delegate{
            var form=new D{{"provider",which},{"revision",baseline},{"id",id==null?"":id.Text.Trim()},{"base",url==null?"":url.Text.Trim()},{"effort",effort},{"policy","keep"}};
            if(api){
                if(password.SecurePassword.Length>0){
                    try{form["sealed"]=Seal(baseline,which,(string)form["base"]);form["policy"]="new";}
                    catch(Exception){Notify("本机加密失败，未提交设置。",true);return;}
                }else if(anonymous!=null&&anonymous.IsChecked==true)form["policy"]="none";
                if(String.IsNullOrWhiteSpace(id.Text)||String.IsNullOrWhiteSpace(url.Text)){Notify("请填写服务地址和模型 ID。",true);return;}
            }
            Notify("正在保存…");Write(new{op="save",epoch=epoch,form=form});
        });
    }
    void Rules(){
        OpenPage("Rules","审批与授权");
        string civil=S(rules,"civil"),field=S(rules,"field");
        var p=Panel("内政与战略","重大事项包含任免、过回合、开战及大额支出等。");
        Options(p,modes,civil,PolicyName,k=>civil=k);
        p=Panel("临阵指挥","持续委任、主动接敌和大规模调动属于重大事项。");
        Options(p,modes,field,PolicyName,k=>field=k);
        p=Panel("游戏视角");
        var camera=new CheckBox{Content="允许指令切换游戏面板或选中目标",IsChecked=B(rules,"panels"),Foreground=C("#324E51")};p.Children.Add(camera);
        var detail=Text("关闭时，涉及镜头或原生面板的操作会留在批件中。",12,"#6D8281");Space(detail,9,1);p.Children.Add(detail);
        RightAction(p,"保存策略",delegate{Write(new{op="rules",epoch=epoch,rules=new{civil=civil,field=field,panels=camera.IsChecked==true}});});
    }
    void Group(){
        OpenPage("Group","发起群聊");
        var p=Panel("群名称");var title=Edit(p,Battle?"临阵分队":"专题会议",40);
        var list=Panel("选择成员","勾选参加本次会谈的成员。可以在群里 @ 指定发言人。");
        var selected=new Dictionary<string,CheckBox>();
        foreach(var item in A(data,"roster").Where(x=>B(x,"person"))){
            string code=S(item,"code");
            var box=new CheckBox{VerticalContentAlignment=VerticalAlignment.Center,FontSize=14,IsChecked=thread==code,Margin=new Thickness(0,4,0,4)};
            var row=new StackPanel{Orientation=Orientation.Horizontal};
            var face=Avatar(S(item,"face"),S(item,"name"),32);face.Margin=new Thickness(9,0,10,0);row.Children.Add(face);
            row.Children.Add(One(S(item,"name")+"  ·  "+S(item,"title"),14));box.Content=row;
            selected[code]=box;list.Children.Add(box);
        }
        RightAction(list,"创建群聊",delegate{
            var members=selected.Where(k=>k.Value.IsChecked==true).Select(k=>k.Key).ToArray();
            if(members.Length==0||members.Length>40||title.Text.Trim()==""){Notify("请填写群名并选取 1 至 40 位成员。",true);return;}
            Write(new{op="group",epoch=epoch,title=title.Text.Trim(),members=members});Chat();
        });
    }
    void PersonProfile(string code,string name){
        string which=S(services,"current"),revision=S(services,"revision");
        if(S(data,"provider")=="离线简报"){
            var offline=Panel("对话设置","当前使用离线简报。连接在线服务后，可为此人单独设置模型和推理强度。");
            RightAction(offline,"选择服务",ServiceMenu);
            return;
        }
        var p=Panel("对话设置  ·  "+S(data,"provider"),"仅对私聊和单人发言生效。多人合议使用全局设置。"+(Preview?"本次设置仅供主菜单预览。":""));
        var profile=O(data,"profile");
        string model=S(O(services,which),"id"),effort=S(profile,"effort");
        if(effort=="")effort="auto";
        Caption(p,"模型 ID  ·  留空继承 "+(model==""?"服务默认":model));
        var id=Edit(p,S(profile,"model"),which=="compatible"?120:90);
        Caption(p,"推理强度");
        var redraw=Effort(p,which,effort,true,k=>effort=k);
        var bar=new WrapPanel{HorizontalAlignment=HorizontalAlignment.Right,Margin=new Thickness(0,10,0,0)};
        bar.Children.Add(ButtonOf("恢复继承",delegate{id.Clear();effort="auto";redraw(effort);}));
        bar.Children.Add(ButtonOf("保存此人设置",delegate{
            Write(new{op="profile",epoch=epoch,code=code,id=id.Text.Trim(),effort=effort,revision=revision});
        },"Action"));
        p.Children.Add(bar);
    }
    void People(){
        OpenPage("People",GroupRoom?"在席成员":"人物卡");
        var members=A(data,"members");
        lastPeople=serializer.Serialize(members);
        foreach(D person in members){
            var p=Panel();
            string code=S(person,"code"),name=S(person,"name");
            var row=new DockPanel();
            var face=Avatar(S(person,"face"),name,58);face.Margin=new Thickness(0,0,14,0);Add(row,face,Dock.Left);
            var dm=ButtonOf(GroupRoom?"私聊":"返回私聊",delegate{SelectThread(code);},"Chip");
            dm.VerticalAlignment=VerticalAlignment.Center;Add(row,dm,Dock.Right);
            var header=new StackPanel{VerticalAlignment=VerticalAlignment.Center};
            header.Children.Add(Text(name,16,"#203F43",true));
            var role=Text(S(person,"title"),13,"#5A7777");Space(role,5,0);header.Children.Add(role);
            row.Children.Add(header);p.Children.Add(row);
            var job=Text(S(person,"job"),14,"#3D5655");Space(job,13,4);p.Children.Add(job);
            if(GroupRoom){
                var tag=ButtonOf("@ 点名",delegate{Chat();Insert("@"+S(person,"tag")+" ");},"Chip");
                tag.HorizontalAlignment=HorizontalAlignment.Left;Space(tag,8,0);p.Children.Add(tag);
            }else{
                if(S(person,"bio")!=""){Caption(p,"经历");Selectable(p,S(person,"bio"));}
                if(S(person,"voice")!=""){Caption(p,"说话习惯");Selectable(p,S(person,"voice"));}
                if(!Preview){
                    var buttons=new WrapPanel{Margin=new Thickness(0,12,0,0)};
                    if(B(person,"gallery"))buttons.Children.Add(ButtonOf("更换肖像",delegate{Write(new{op="portrait",epoch=epoch,code=code,next=true});}));
                    buttons.Children.Add(ButtonOf("生成肖像",delegate{
                        Notify("正在请求绘制肖像…");Write(new{op="portrait",epoch=epoch,code=code,next=false});
                    },"Chip"));
                    p.Children.Add(buttons);
                    p.Children.Add(Text("使用既有绘图服务，可能消耗图像额度。",12,"#738784"));
                }
                PersonProfile(code,name);
            }
        }
        if(members.Length==0)Panel("暂无可用人物");
    }
    void Orders(){
        OpenPage("Orders","批件与执行回执");
        var orders=A(data,"orders");lastOrder=serializer.Serialize(orders);
        if(orders.Length==0){
            Panel("暂无批件",Preview?"进入单人战役或遭遇战后，这里会显示任务与回执。":"本回合的待批事项和游戏回执会出现在这里。");return;
        }
        foreach(D item in orders){
            string key=S(item,"key");
            bool pendingOrder=B(item,"pass");
            var p=Panel(S(item,"title"));
            Selectable(p,S(item,"detail"));
            if(pendingOrder){
                var bar=new StackPanel{Orientation=Orientation.Horizontal,HorizontalAlignment=HorizontalAlignment.Right,Margin=new Thickness(0,10,0,0)};
                bar.Children.Add(ButtonOf("驳回",delegate{Write(new{op="decide",epoch=epoch,key=key,pass=false});}));
                bar.Children.Add(ButtonOf("批准执行",delegate{Write(new{op="decide",epoch=epoch,key=key,pass=true});},"Action"));p.Children.Add(bar);
            }else{
                var receipt=Text(S(item,"receipt"),13,S(item,"state")=="failed"?"#955132":"#257469");
                Space(receipt,7,0);p.Children.Add(receipt);
            }
        }
    }
    void Intel(){
        OpenPage("Intel","战场态势与点兵");
        aim="";
        UpdateIntel();
    }
    string aim="";
    void DraftOrder(string text){
        aim="";
        Chat();
        if(Input.Text.Length>0&&Input.SelectionLength==0&&Input.CaretIndex>0&&!Char.IsWhiteSpace(Input.Text[Input.CaretIndex-1]))text=" "+text;
        Insert(text);
    }
    void Troops(Panel p,D[] rows,bool own,bool conflict){
        foreach(var unit in rows){
            string name=S(unit,"name"),subject=S(unit,"subject"),men=S(unit,"men");
            var bar=new DockPanel{Margin=new Thickness(0,5,0,5)};
            var divider=Box(bar,"#FFFFFF",0,0);
            divider.BorderBrush=C("#E6EFEC");divider.BorderThickness=new Thickness(0,1,0,0);
            p.Children.Add(divider);
            var actions=unit["actions"] as System.Collections.IList;
            bool ready=own&&conflict&&actions!=null&&actions.Count>0;
            Button button=null;
            button=ButtonOf(ready?"拟令  ▾":own?"点名":aim==""?"提及":"选为目标",delegate{
                if(!ready){
                    DraftOrder(!own&&aim!=""?"让"+aim+"攻击"+subject:own?"让"+subject:name);
                    return;
                }
                var options=new Dictionary<string,Action>();
                foreach(string order in actions){
                    string key=order;
                    options[key]=delegate{DraftOrder("让"+subject+key);};
                }
                if(A(O(data,"scene"),"enemyRows").Any(u=>S(u,"subject")!=""))options["指定攻击目标…"]=delegate{
                    aim=subject;Page.Children.Clear();UpdateIntel();N<ScrollViewer>("PageScroll").ScrollToTop();
                };
                options["只插入兵种"]=delegate{DraftOrder("让"+subject);};
                Menu(button,options);
            },ready||!own&&aim!=""?"Chip":"Basic");
            button.FontSize=12;button.Padding=new Thickness(10,6,10,6);button.VerticalAlignment=VerticalAlignment.Center;
            button.IsEnabled=subject!="";button.ToolTip="只写入当前会话草稿，发送后才会处理。";
            Add(bar,button,Dock.Right);
            var amount=One("× "+S(unit,"stacks"),14,own?"#247364":"#985B45",true);
            amount.Width=45;Add(bar,amount,Dock.Right);
            var col=new StackPanel{Margin=new Thickness(1,3,7,3)};
            var title=One(name,14,"#2C4E50",true);title.ToolTip=name;col.Children.Add(title);
            var state=One((men!=""?men+" 人    ":"")+S(unit,"status"),12,"#728684");
            state.Margin=new Thickness(0,3,0,0);state.ToolTip=state.Text;col.Children.Add(state);bar.Children.Add(col);
        }
    }
    void UpdateIntel(){
        if(!Battle){Chat();return;}
        var scene=O(data,"scene");
        if(S(Page.Tag as D,"report")==S(scene,"report")&&Page.Children.Count>0&&serializer.Serialize(Page.Tag)==serializer.Serialize(scene))return;
        var scroll=N<ScrollViewer>("PageScroll");double y=scroll.VerticalOffset;
        Page.Children.Clear();Page.Tag=scene;
        bool conflict=S(scene,"phase")=="conflict";
        var mine=A(scene,"friendlyRows");var seen=A(scene,"enemyRows");
        if(aim!=""&&!mine.Any(u=>S(u,"subject")==aim))aim="";
        if(aim==""){
            var p=Panel("我方编制",S(scene,"report")+"    ·    "+(conflict?"点兵拟令，发送后执行":"交战后可下令"));
            Troops(p,mine,true,conflict);
        }
        var opponent=Panel(aim==""?"可见敌军":"为「"+aim+"」指定攻击目标",seen.Length==0?"当前视野内未确认敌军":aim==""?"按当前视野汇总":"同名多队将选最近一队，发送前可修改。");
        if(aim!="")opponent.Children.Add(ButtonOf("取消选目标",Intel));
        Troops(opponent,seen,false,conflict);
        if(aim==""){
            var command=Panel("指挥权",S(scene,"info"));Selectable(command,S(scene,"plan"));
            RightAction(command,"收回指挥",delegate{Request("recall");});
        }
        scroll.ScrollToVerticalOffset(y);
    }
}
