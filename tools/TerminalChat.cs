using System;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using D=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Terminal {
    string listStamp="",chatStamp="",lastOrder="",lastPeople="";
    bool follow=true,sizing;
    readonly Dictionary<string,TextBox> streamBodies=new Dictionary<string,TextBox>();
    readonly List<D> streams=new List<D>();
    bool GroupRoom {get{return B(data,"group");}}
    bool Battle {get{return B(O(data,"scene"),"battle");}}
    bool Preview {get{return B(O(data,"scene"),"preview");}}
    bool All {get{return GroupRoom&&everyone.ContainsKey(thread)&&everyone[thread];}}
    string Mode {get{return Get(styles,thread,"smart");}}
    string PolicyName(string rule){return rule=="major"?"仅重大审批":rule=="auto"?"全自动":"逐项审批";}
    void Header(){
        var scene=O(data,"scene");
        bool ok=B(data,"online");
        T("Assembly").Text=S(data,"assembly");
        T("Provider").Text=S(data,"provider");
        bool fallback=S(data,"provider")=="离线简报"&&S(services,"current")!=""&&S(services,"current")!="offline";
        Btn("Switch").ToolTip=fallback?"默认服务尚未就绪，请检查登录或密钥。":"选择会谈服务";
        T("SideNote").Text=Preview?"主菜单  ·  独立会谈":(S(data,"race")+"  ·  "+S(scene,"heading"));
        T("Heading").Text=S(data,"heading");
        T("Sub").Text=S(data,"subtitle")+(GroupRoom&&!compact?"    ·    "+(All?"全员发言":"可 @ 指定成员"):"");
        T("Connection").Text=!ok?"等待游戏连接":compact?(Battle?"临阵":S(scene,"heading")):S(scene,"detail");
        T("Connection").MaxWidth=compact?95:260;T("Connection").TextTrimming=TextTrimming.CharacterEllipsis;
        T("Info").Text=ok?S(scene,"info"):"";
        N<System.Windows.Shapes.Ellipse>("Dot").Fill=C(ok?"#409778":"#D49758");
        V("Intel",Battle);V("Recall",Battle);V("Members",!compact||!Battle);
        V("AwaitReceipt",B(data,"waiting"));
        if(Battle)T("Threat").Text="可见敌军    "+S(scene,"enemy");
        V("Stage",GroupRoom&&S(data,"stage")=="休会");
        V("At",GroupRoom);V("All",GroupRoom);
        Btn("All").Background=C(All?"#D9EDE5":"#00000000");
        Btn("All").Content=All?"✓ 全员发言":"全员发言";
        Btn("Style").Content=(Mode=="order"?"明确下令":Mode=="discuss"?"仅讨论":"智能识别")+"  ▾";
        Btn("Policy").Content=Preview?"主菜单 · 仅会谈":(Battle?"战场 · ":"内政 · ")+PolicyName(S(rules,Battle?"field":"civil"));
        T("Prompt").Text=!ok?"等待游戏连接，可以继续写草稿":!B(data,"available")?"当前没有可用的会话":S(data,"stage")=="休会"?"请先复会":Mode=="discuss"?"只征求意见，不执行指令":Mode=="order"?"输入要交办的具体任务…":fallback?"当前使用离线简报。点头像下的「切换」配置在线服务。":Preview?"输入消息，聊聊开局思路…":"输入消息或直接下达指令…";
        int n=A(data,"orders").Count(x=>B(x,"pass"));V("Pending",n>0);T("PendingText").Text=n.ToString();
        Busy();
    }
    void Busy(){
        bool running=activity!="";
        V("Typing",running&&thread==activity&&streams.Count==0);
        var seconds=(int)Math.Max(0,(DateTime.Now-started).TotalSeconds);
        string label=GroupRoom?"正在听取意见":"正在回复";
        T("Typing").Text=label+"…"+(seconds>=3?"    "+seconds+" 秒":"");
        Btn("Send").Content=running?"停止回复":pending!=""?"发送中":"发  送";
        Btn("Send").IsEnabled=running||(pending==""&&B(data,"online")&&B(data,"available")&&S(data,"stage")!="休会");
        Btn("Send").ToolTip=running?"停止正在生成的回复。已发出的游戏指令不能撤回。":"Enter 发送";
        Btn("Send").Background=C(running?"#8A6242":"#116A60");
        if(activity!=""&&activity!=thread)T("EnterHint").Text="其他会话正在回复";
        else T("EnterHint").Text="Enter 发送  ·  Shift + Enter 换行";
    }
    void Render(D frame){
        string next=S(frame,"thread"),rev=S(frame,"epoch");
        bool reset=epoch!=rev,change=reset||next!=thread;
        if(reset){
            drafts.Clear();styles.Clear();everyone.Clear();lastSeen.Clear();offsets.Clear();
            activity="";pending="";pendingText="";StreamsClear();
            epoch=rev;
            if(!initial)Chat();
        }
        if(change){
            if(!reset){
                drafts[thread]=Input.Text;
                if(follow)offsets.Remove(thread);else offsets[thread]=History.VerticalOffset;
            }
            thread=next;Input.Text=Get(drafts,next);Input.CaretIndex=Input.Text.Length;
            loadingOlder=false;follow=!offsets.ContainsKey(thread);V("Bottom",!follow);
            chatStamp="";V("Notice",false);
        }
        data=frame;rules=O(frame,"rules");
        string job=S(data,"activity");
        if(job!=""&&job!=activity&&activity==""){started=DateTime.Now;activity=job;}
        var roster=A(data,"roster");
        foreach(var item in roster){
            string k=S(item,"code");
            if(k==thread||!lastSeen.ContainsKey(k))lastSeen[k]=S(item,"last");
        }
        var ms=A(data,"messages");
        if(thread==pending&&ms.Any()&&ms.LastOrDefault(m=>B(m,"self")) is D){
            var last=ms.Last(m=>B(m,"self"));
            if(S(last,"body")==pendingText&&activity!=""){pending="";pendingText="";}
        }
        Header();
        Contacts(false);
        string stamp=thread+"|"+String.Join(",",ms.Select(m=>S(m,"id")))+"|"+(B(data,"older")?"old":"");
        if(chatStamp!=stamp||loadingOlder){
            chatStamp=stamp;Transcript(ms,change);loadingOlder=false;
        }
        if(change)RenderStreams();
        if(page=="Orders"&&lastOrder!=serializer.Serialize(A(data,"orders")))Orders();
        if(page=="People"&&lastPeople!=serializer.Serialize(A(data,"members")))People();
        if(page=="Intel")UpdateIntel();
        initial=false;
    }
    void SelectThread(string code){
        if(code==thread){Chat();return;}
        Write(new{op="select",epoch=epoch,code=code});
        Chat();
    }
    void Contacts(bool force){
        string search=N<TextBox>("Search").Text.Trim();
        V("SearchHint",search=="");
        var list=A(data,"roster");
        string stamp=thread+"|"+search+"|"+serializer.Serialize(list);
        if(!force&&listStamp==stamp)return;
        listStamp=stamp;
        var pane=Stack("Contacts");
        double y=N<ScrollViewer>("ContactsScroll").VerticalOffset;
        pane.Children.Clear();
        bool shown=false;
        foreach(bool personal in new[]{false,true}){
            var matches=list.Where(m=>B(m,"person")==personal&&(search==""||(S(m,"name")+" "+S(m,"title")).IndexOf(search,StringComparison.OrdinalIgnoreCase)>=0)).ToArray();
            if(matches.Length==0)continue;
            shown=true;
            var heading=One((personal?"联系人":"群聊")+"   "+matches.Length,12,"#78908E");heading.Margin=new Thickness(11,12,4,7);pane.Children.Add(heading);
            foreach(D it in matches){
                string k=S(it,"code"),name=S(it,"name"),title=S(it,"title"),last=S(it,"last");
                bool selected=thread==k;
                var face=Avatar(S(it,"face"),name,41);face.Margin=new Thickness(0,1,10,0);
                var row=new DockPanel();
                Add(row,face,Dock.Left);
                var content=new StackPanel{VerticalAlignment=VerticalAlignment.Center};
                var top=new DockPanel();
                var at=One(Time(it),10,selected?"#5E8883":"#96A3A3");at.Margin=new Thickness(4,0,0,0);at.MaxWidth=54;
                Add(top,at,Dock.Right);
                top.Children.Add(One(name,14,selected?"#185D56":"#22373E",true));
                content.Children.Add(top);
                var bottom=new DockPanel{Margin=new Thickness(0,5,0,0)};
                if(!selected&&last!=""&&Get(lastSeen,k)!=last){
                    var dot=Box(null,"#C97447",4,0);dot.Width=dot.Height=8;dot.Margin=new Thickness(4,4,0,0);Add(bottom,dot,Dock.Right);
                }
                var hint=One(S(it,"preview"),12,selected?"#456E68":"#728486");
                bottom.Children.Add(hint);content.Children.Add(bottom);row.Children.Add(content);
                var b=ButtonOf(row,delegate{SelectThread(k);});
                b.Padding=new Thickness(10,11,10,11);b.Margin=new Thickness(0,1,0,1);b.HorizontalContentAlignment=HorizontalAlignment.Stretch;
                b.Background=C(selected?"#DDEDE8":"#00000000");b.ToolTip=name+" · "+title;
                pane.Children.Add(b);
            }
        }
        if(!shown){var empty=Text("没有匹配的联系人",13,"#738383");empty.Margin=new Thickness(14,20,6,0);pane.Children.Add(empty);}
        if(!force)N<ScrollViewer>("ContactsScroll").ScrollToVerticalOffset(y);
    }
    TextBox Body(string body,bool me){
        var box=new TextBox{Text=body,IsReadOnly=true,IsReadOnlyCaretVisible=false,IsUndoEnabled=false,IsTabStop=false,FontSize=15,
            TextWrapping=TextWrapping.Wrap,Background=Brushes.Transparent,BorderThickness=new Thickness(0),Padding=new Thickness(0),
            SelectionBrush=C(me?"#A6CDB6":"#68AD9C"),Foreground=C(me?"#FFFFFF":"#233639"),Cursor=Cursors.IBeam,
            HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled,VerticalScrollBarVisibility=ScrollBarVisibility.Disabled};
        TextBlock.SetLineHeight(box,24);
        Apply(box,"Edit");
        box.PreviewMouseWheel+=delegate(object sender,MouseWheelEventArgs e){
            History.ScrollToVerticalOffset(History.VerticalOffset-e.Delta*0.55);e.Handled=true;
        };
        return box;
    }
    TextBox Bubble(StackPanel parent,string face,string name,string time,string body,bool me,string title="",string contact=""){
        var row=new DockPanel{LastChildFill=true,Margin=new Thickness(0,3,0,17)};
        var avatar=Avatar(me?"self":face,me?"我":name,38);
        avatar.Margin=me?new Thickness(10,1,0,0):new Thickness(0,1,10,0);
        if(!me&&contact!=""){
            var person=A(data,"members").FirstOrDefault(x=>S(x,"code")==contact);
            Button link=null;
            link=ButtonOf(avatar,delegate{
                if(!GroupRoom){People();return;}
                var items=new Dictionary<string,Action>();
                if(person!=null)items["@ "+name]=delegate{Insert("@"+S(person,"tag")+" ");};
                items["发起私聊"]=delegate{SelectThread(contact);};
                Menu(link,items);
            });
            link.ToolTip=GroupRoom?"点名或私聊 · "+name:"查看人物卡";
            link.Margin=avatar.Margin;avatar.Margin=new Thickness(0);
            link.VerticalAlignment=VerticalAlignment.Top;link.Padding=new Thickness(0);
            Add(row,link,Dock.Left);
        }else Add(row,avatar,me?Dock.Right:Dock.Left);
        var column=new StackPanel{HorizontalAlignment=me?HorizontalAlignment.Right:HorizontalAlignment.Left,Margin=me?new Thickness(35,0,0,0):new Thickness(0,0,35,0)};
        var line=new StackPanel{Orientation=Orientation.Horizontal,HorizontalAlignment=column.HorizontalAlignment,Margin=new Thickness(1,0,1,6)};
        if(!me){
            var sender=One(name,13,"#244848",true);sender.MaxWidth=compact?145:208;line.Children.Add(sender);
            if(title!=""&&title!=name&&!compact){var role=One(title,11,"#698484");role.Margin=new Thickness(8,0,0,0);role.MaxWidth=150;line.Children.Add(role);}
        }
        var t=One(time,11,"#91A0A0");t.Margin=new Thickness(me?0:10,0,0,0);line.Children.Add(t);
        column.Children.Add(line);
        var text=Body(body,me);
        var bubble=Box(text,me?"#146D62":"#FFFFFF",11,0);bubble.Padding=new Thickness(13,9,13,10);
        bubble.CornerRadius=me?new CornerRadius(11,3,11,11):new CornerRadius(3,11,11,11);
        bubble.HorizontalAlignment=column.HorizontalAlignment;
        if(!me){bubble.BorderThickness=new Thickness(1);bubble.BorderBrush=C("#E0E8E5");}
        column.Children.Add(bubble);
        row.Children.Add(column);parent.Children.Add(row);
        return text;
    }
    void Intro(StackPanel lines){
        var box=new StackPanel{HorizontalAlignment=HorizontalAlignment.Center,Margin=new Thickness(18,36,18,26)};
        var art=new StackPanel{Orientation=Orientation.Horizontal,HorizontalAlignment=HorizontalAlignment.Center};
        foreach(var p in A(data,"members").Take(5)){
            var face=Avatar(S(p,"face"),S(p,"name"),44);face.Margin=new Thickness(4);art.Children.Add(face);
        }
        box.Children.Add(art);
        var title=Text(GroupRoom?Battle?"军议已就绪":"议席已就绪":S(data,"heading"),17,"#224A47",true);
        title.Margin=new Thickness(0,14,0,8);title.HorizontalAlignment=HorizontalAlignment.Center;box.Children.Add(title);
        string intro=!B(data,"available")?"请先启用本档议会或添加成员。":GroupRoom?
            "直接发言，或 @ 一位或多位成员。":S(A(data,"members").FirstOrDefault(),"job");
        if(intro=="")intro="你们的私聊仅在此会话中显示。";
        var tip=Text(intro,13,"#6B8180");tip.MaxWidth=340;tip.TextAlignment=TextAlignment.Center;tip.HorizontalAlignment=HorizontalAlignment.Center;
        box.Children.Add(tip);
        var suggestions=new WrapPanel{HorizontalAlignment=HorizontalAlignment.Center,Margin=new Thickness(0,18,0,0)};
        if(B(data,"available"))foreach(string q in Samples().Take(2)){
            var item=ButtonOf(q,delegate{Insert(q);});
            item.Background=C("#FFFFFF");item.BorderThickness=new Thickness(1);item.Margin=new Thickness(4);suggestions.Children.Add(item);
        }
        box.Children.Add(suggestions);lines.Children.Add(box);
    }
    void Receipt(StackPanel lines,D m){
        string kind=S(m,"event");
        if(kind=="automatic"||kind=="record"){
            var hint=Text((kind=="record"?S(m,"body"):"已按策略自动办理")+"   ·   "+Time(m),12,"#627E7B");
            hint.TextAlignment=TextAlignment.Center;hint.MaxWidth=compact?320:455;
            hint.ToolTip=S(m,"body");hint.HorizontalAlignment=HorizontalAlignment.Center;
            hint.Margin=new Thickness(0,0,0,12);lines.Children.Add(hint);
            return;
        }
        bool ok=kind=="confirmed";
        var row=new DockPanel();
        Add(row,One(Time(m),11,"#7B918C"),Dock.Right);
        row.Children.Add(One((ok?"✓  游戏已确认":"办理回执")+"    "+S(m,"name"),12,ok?"#176C59":"#596C70",true));
        var contents=new StackPanel();contents.Children.Add(row);
        var msg=Body(S(m,"body"),false);
        msg.Margin=new Thickness(0,5,0,0);msg.FontSize=13;msg.Foreground=C("#375754");contents.Children.Add(msg);
        var box=Box(contents,ok?"#E1EFE8":"#E7EDEC",9,13);
        double indent=compact?4:48;
        box.Margin=new Thickness(indent,0,indent,14);lines.Children.Add(box);
    }
    void Transcript(D[] ms,bool change){
        double oldHeight=History.ExtentHeight,oldOffset=History.VerticalOffset;
        bool prepend=loadingOlder;
        sizing=true;
        var lines=Stack("Lines");lines.Children.Clear();
        V("Earlier",B(data,"older"));
        if(ms.Length==0&&pending!=thread)Intro(lines);
        string turn=null;
        foreach(var m in ms){
            if(S(m,"turn")!=turn){
                turn=S(m,"turn");
                string caption=Preview?"主菜单会谈":Battle?"本场战斗":"第 "+turn+" 回合";
                var date=Text(caption,11,"#819394");
                date.HorizontalAlignment=HorizontalAlignment.Center;date.Margin=new Thickness(0,3,0,16);
                lines.Children.Add(date);
            }
            if(S(m,"event")!=""){Receipt(lines,m);continue;}
            var msg=Bubble(lines,S(m,"face"),S(m,"name"),Time(m),S(m,"body"),B(m,"self"),S(m,"title"),S(m,"contact"));
            msg.ToolTip=S(m,"source");
        }
        if(pending==thread&&pendingText!="")Bubble(lines,"self","我","发送中",pendingText,true);
        string code=thread;
        Later(delegate{
            if(code!=thread)return;
            if(prepend)History.ScrollToVerticalOffset(Math.Max(0,oldOffset+History.ExtentHeight-oldHeight));
            else if(change&&offsets.ContainsKey(code))History.ScrollToVerticalOffset(offsets[code]);
            else if(follow)History.ScrollToEnd();
            else History.ScrollToVerticalOffset(oldOffset);
            sizing=false;
        });
    }
    void ScrollEnd(){follow=true;History.ScrollToEnd();V("Bottom",false);}
    void Earlier(){
        D first=A(data,"messages").FirstOrDefault();
        if(!B(data,"older")||loadingOlder||first==null)return;
        loadingOlder=true;
        Write(new{op="older",epoch=epoch,code=thread,before=S(first,"id")});
    }
    void StreamsClear(){
        streams.Clear();streamBodies.Clear();Stack("Live").Children.Clear();
    }
    void ShowStream(D m){
        string role=S(m,"role");TextBox text;
        if(!streamBodies.TryGetValue(role,out text)){
            text=Bubble(Stack("Live"),S(m,"face"),S(m,"name"),"正在回复…","",false);
            streamBodies[role]=text;
        }
        text.AppendText(S(m,"text"));
    }
    void RenderStreams(){
        streamBodies.Clear();Stack("Live").Children.Clear();
        if(thread==activity)foreach(var m in streams)ShowStream(m);
    }
    void Stream(D m){
        if(S(m,"thread")!=activity)return;
        streams.Add(m);
        if(thread==activity){
            ShowStream(m);V("Typing",false);
            if(follow)Later(delegate{if(follow)History.ScrollToEnd();});
        }
    }
    void RestorePending(){
        string key=pending;
        drafts[key]=pendingText;
        if(key==thread&&Input.Text==""){Input.Text=pendingText;Input.CaretIndex=Input.Text.Length;}
        pending="";pendingText="";Busy();Transcript(A(data,"messages"),false);
    }
    void Send(){
        if(!Btn("Send").IsEnabled||pending!=""||activity!="")return;
        string msg=Input.Text.Trim();
        if(msg==""){Input.Focus();return;}
        if(System.Text.RegularExpressions.Regex.IsMatch(msg,@"(?i)(?:\bsk-[\w-]{8,}|\bbearer\s+\S{8,}|\b(?:github_pat_|gh[pousr]_|AIza)[\w-]{12,}|\b(?:api[_ -]?key|access[_ -]?token)\s*[:=]\s*\S{8,}|^[a-z0-9_.+=-]{44,}$)")){
            Input.Clear();Notify("疑似密钥，请点头像下的「切换」，在密码框中粘贴。",true);return;
        }
        pending=thread;pendingText=msg;
        bool all=All;string style=Mode;
        everyone[thread]=false;styles[thread]="smart";
        Input.Clear();drafts.Remove(thread);follow=true;Header();
        Notify("");Transcript(A(data,"messages"),false);
        Input.Focus();
        Write(new{op="say",epoch=epoch,code=thread,text=msg,all=all,style=style});
    }
    void Insert(string text){
        Input.Focus();int at=Input.SelectionStart;
        Input.SelectedText=text;Input.CaretIndex=at+text.Length;
        Input.SelectionLength=0;
    }
    string[] Samples(){
        if(Battle)return new[]{"汇报敌情","我军战损如何？","哪些部队正在接战？","收回全部指挥权"};
        if(Preview)return new[]{"开局该怎么规划？",GroupRoom?"各位请做个自我介绍":"请介绍一下你的职责","聊聊本族的兵种搭配","如何平衡军费和建设？"};
        return new[]{"汇报本回合局势","国库还能动用多少？","有哪些优先建设的城镇？","请推荐一名中古战锤史顾问","保留 3000 金币","结束本回合"};
    }
    void Mention(){
        var items=new Dictionary<string,Action>();
        foreach(var person in A(data,"members")){
            string tag=S(person,"tag");
            items[tag+"    "+S(person,"title")]=delegate{Insert("@"+tag+" ");};
        }
        items["@ 全员"]=delegate{Insert("@全员 ");};
        Menu(Btn("At"),items);
    }
    void More(){
        var items=new Dictionary<string,Action>();
        items[GroupRoom?"查看在席人物":"查看人物卡"]=People;
        if(GroupRoom)items[S(data,"stage")=="休会"?"恢复会议":"休会"]=Stage;
        items["发起群聊"]=Group;
        items["批件与执行回执"]=Orders;
        items["审批策略"]=Rules;
        items["切换会谈服务"]=ServiceMenu;
        Menu(Btn("More"),items);
    }
    void Stage(){
        Write(new{op="stage",epoch=epoch,code=thread,stage=S(data,"stage")=="休会"?"讨论":"休会"});
    }
    void BindChat(){
        N<TextBox>("Search").TextChanged+=delegate{Contacts(true);};
        Input.TextChanged+=delegate{V("Prompt",String.IsNullOrEmpty(Input.Text));};
        Input.PreviewKeyDown+=delegate(object sender,KeyEventArgs e){
            if(e.Key!=Key.Enter||Keyboard.Modifiers.HasFlag(ModifierKeys.Shift))return;
            e.Handled=true;
            if(activity!=""||pending!=""){Notify("上一条仍在回复，你可以继续编辑这条草稿。");return;}
            Send();
        };
        History.ScrollChanged+=delegate(object sender,ScrollChangedEventArgs e){
            if(e.OriginalSource!=History||sizing)return;
            if(e.VerticalChange!=0&&e.ExtentHeightChange==0)follow=History.ScrollableHeight-History.VerticalOffset<30;
            if(History.ScrollableHeight<=1)follow=true;
            V("Bottom",!follow&&History.ScrollableHeight>1);
            if(e.VerticalChange<0&&History.VerticalOffset<25)Earlier();
        };
        On("Stage",Stage);On("Earlier",Earlier);On("Bottom",ScrollEnd);On("More",More);
        On("Send",delegate{if(activity!="")Request("cancel");else Send();});
        On("At",Mention);
        On("All",delegate{everyone[thread]=!All;Header();Input.Focus();});
        On("Quick",delegate{
            var options=new Dictionary<string,Action>();
            if(Battle)options["从编制点兵…"]=Intel;
            foreach(string suggestion in Samples()){string q=suggestion;options[q]=delegate{Insert(q);};}
            Menu(Btn("Quick"),options);
        });
        On("Style",delegate{
            var options=new Dictionary<string,Action>();
            options["智能识别"]=delegate{styles[thread]="smart";Header();Input.Focus();};
            options["仅讨论，不下令"]=delegate{styles[thread]="discuss";Header();Input.Focus();};
            if(!Preview)options["明确下令"]=delegate{styles[thread]="order";Header();Input.Focus();};
            Menu(Btn("Style"),options);
        });
    }
}
