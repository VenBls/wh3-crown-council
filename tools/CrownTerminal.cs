using System;
using System.IO;
using System.Threading;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Markup;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Web.Script.Serialization;
using D=System.Collections.Generic.Dictionary<string,object>;
using Brush=System.Windows.Media.SolidColorBrush;

[assembly:System.Reflection.AssemblyTitle("王冠议会 · 政务终端")]
[assembly:System.Reflection.AssemblyVersion("0.10.0.1")]

internal sealed partial class Terminal {
    Window window;
    readonly JavaScriptSerializer serializer=new JavaScriptSerializer{MaxJsonLength=16777216};
    readonly Dictionary<string,BitmapImage> faces=new Dictionary<string,BitmapImage>();
    readonly Dictionary<string,List<WeakReference>> waiting=new Dictionary<string,List<WeakReference>>();
    readonly Dictionary<string,Brush> colors=new Dictionary<string,Brush>();
    readonly Dictionary<string,string> drafts=new Dictionary<string,string>();
    readonly Dictionary<string,string> styles=new Dictionary<string,string>();
    readonly Dictionary<string,bool> everyone=new Dictionary<string,bool>();
    readonly Dictionary<string,string> lastSeen=new Dictionary<string,string>();
    readonly Dictionary<string,double> offsets=new Dictionary<string,double>();
    readonly DispatcherTimer hideNotice=new DispatcherTimer{Interval=TimeSpan.FromSeconds(7)};
    readonly DispatcherTimer heartbeat=new DispatcherTimer{Interval=TimeSpan.FromSeconds(1)};
    D data=new D(),services=new D(),rules=new D();
    string thread="",epoch="",page="",activity="",route="",pending="",pendingText="";
    bool compact,loadingOlder,initial=true,closing;
    Rect normal;
    DateTime started;
    StreamWriter output;
    string S(D m,string k){object v;return m!=null&&m.TryGetValue(k,out v)&&v!=null?v.ToString():"";}
    bool B(D m,string k){object v;return m!=null&&m.TryGetValue(k,out v)&&v is bool&&(bool)v;}
    D O(D m,string k){object v;return m!=null&&m.TryGetValue(k,out v)&&v is D?(D)v:new D();}
    D[] A(D m,string k){object v;return m!=null&&m.TryGetValue(k,out v)&&v is System.Collections.IList?((System.Collections.IList)v).OfType<D>().ToArray():new D[0];}
    string Get(Dictionary<string,string> d,string k,string def=""){string v;return d.TryGetValue(k,out v)?v:def;}
    string Time(D m){
        long ms;
        if(!long.TryParse(S(m,"at"),out ms)||ms<0||ms>253402300799999L)return "";
        var t=new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddMilliseconds(ms).ToLocalTime();
        return t.ToString(t.Date==DateTime.Today?"HH:mm":"MM/dd HH:mm");
    }
    T N<T>(string name) where T:FrameworkElement {return (T)window.FindName(name);}
    TextBlock T(string id){return N<TextBlock>(id);}
    Button Btn(string id){return N<Button>(id);}
    StackPanel Stack(string id){return N<StackPanel>(id);}
    TextBox Input {get{return N<TextBox>("Draft");}}
    ScrollViewer History {get{return N<ScrollViewer>("History");}}
    void V(string id,bool visible){N<FrameworkElement>(id).Visibility=visible?Visibility.Visible:Visibility.Collapsed;}
    void On(string name,Action handler){Btn(name).Click+=delegate{handler();};}
    void Later(Action f){window.Dispatcher.BeginInvoke(DispatcherPriority.Loaded,f);}
    void Apply(FrameworkElement elt,string style){elt.Style=(Style)window.FindResource(style);}
    Brush C(string hex){
        Brush color;
        if(!colors.TryGetValue(hex,out color)){
            color=new Brush((Color)ColorConverter.ConvertFromString(hex));color.Freeze();colors[hex]=color;
        }
        return color;
    }
    TextBlock Text(string text,int size=14,string color="#263E44",bool bold=false){
        return new TextBlock{Text=text,FontSize=size,Foreground=C(color),TextWrapping=TextWrapping.Wrap,
            FontWeight=bold?FontWeights.SemiBold:FontWeights.Normal,VerticalAlignment=VerticalAlignment.Center};
    }
    TextBlock One(string label,int size=13,string color="#314849",bool bold=false){
        var t=Text(label,size,color,bold);t.TextWrapping=TextWrapping.NoWrap;t.TextTrimming=TextTrimming.CharacterEllipsis;return t;
    }
    Button ButtonOf(object label,Action on,string style="Basic"){
        var b=new Button{Content=label};Apply(b,style);b.Click+=delegate{on();};return b;
    }
    Border Box(UIElement content,string background="#FFFFFF",int radius=10,int padding=16){
        return new Border{Child=content,Background=C(background),CornerRadius=new CornerRadius(radius),Padding=new Thickness(padding)};
    }
    void Add(DockPanel panel,UIElement ui,Dock dock){DockPanel.SetDock(ui,dock);panel.Children.Add(ui);}
    void Menu(Button anchor,Dictionary<string,Action> items){
        var menu=new ContextMenu{PlacementTarget=anchor,Placement=System.Windows.Controls.Primitives.PlacementMode.Bottom,
            FontFamily=window.FontFamily,FontSize=14,Foreground=C("#244145"),Padding=new Thickness(3),Background=Brushes.White};
        foreach(var kv in items){
            var handler=kv.Value;var item=new MenuItem{Header=kv.Key,Padding=new Thickness(13,7,19,7)};
            item.Click+=delegate{handler();};menu.Items.Add(item);
        }
        // Keep commands near the right edge inside the terminal, including
        // the compact on-top view over a battle.
        menu.Measure(new Size(double.PositiveInfinity,double.PositiveInfinity));
        double x=anchor.TranslatePoint(new Point(0,0),window).X;
        if(x+menu.DesiredSize.Width>window.ActualWidth-12)
            menu.HorizontalOffset=Math.Min(0,anchor.ActualWidth-menu.DesiredSize.Width);
        menu.IsOpen=true;
    }
    void Portrait(Border holder,BitmapImage bmp){
        holder.Child=null;holder.Background=new ImageBrush(bmp){Stretch=Stretch.UniformToFill};
    }
    Border Avatar(string id,string name,int size){
        bool group=id=="group",self=id=="self";
        string mark=group?"\uE716":self?"我":String.IsNullOrEmpty(name)?"议":System.Globalization.StringInfo.GetNextTextElement(name);
        var label=Text(mark,Math.Max(13,size/2),group?"#EDDDAD":"#FAFAF7",true);
        if(group)label.FontFamily=new FontFamily("Segoe MDL2 Assets");
        label.HorizontalAlignment=HorizontalAlignment.Center;
        var b=Box(label,group?"#24434C":self?"#186A60":"#657D7A",size>=48?12:9,0);
        b.Width=b.Height=size;b.VerticalAlignment=VerticalAlignment.Top;b.ToolTip=name;
        if(!group&&!self&&id.Length!=0){
            BitmapImage bmp;
            if(faces.TryGetValue(id,out bmp))Portrait(b,bmp);
            else{
                List<WeakReference> list;
                if(!waiting.TryGetValue(id,out list))waiting[id]=list=new List<WeakReference>();
                if(list.Count>120)list.RemoveAll(x=>!x.IsAlive);
                list.Add(new WeakReference(b));
            }
        }
        return b;
    }
    void Face(D q){
        string key=S(q,"key");
        try{
            var bmp=new BitmapImage();
            using(var ms=new MemoryStream(Convert.FromBase64String(S(q,"bytes")))){
                bmp.BeginInit();bmp.StreamSource=ms;bmp.CacheOption=BitmapCacheOption.OnLoad;bmp.EndInit();bmp.Freeze();
            }
            faces[key]=bmp;
            List<WeakReference> list;
            if(waiting.TryGetValue(key,out list))foreach(var w in list){var b=w.Target as Border;if(b!=null)Portrait(b,bmp);}
            waiting.Remove(key);
        }catch{/* Portraits are optional. */}
    }
    void Write(object message){
        if(closing)return;
        try{output.WriteLine(serializer.Serialize(message));}
        catch(IOException){Shutdown();}
    }
    void Request(string op){Write(new{op=op,epoch=epoch});}
    void Notify(string msg,bool error=false){
        hideNotice.Stop();
        if(page==""){
            T("NoticeText").Text=msg;
            T("NoticeText").Foreground=C(error?"#8A482B":"#255F55");
            N<Border>("Notice").Background=C(error?"#FAEBDD":"#E0EEE9");V("Notice",msg.Length>0);
            if(msg.Length>0)hideNotice.Start();
        }else{
            T("Feedback").Text=msg;T("Feedback").Foreground=C(error?"#8A482B":"#255F55");
            N<Border>("PageNotice").Background=C(error?"#FAEBDD":"#E0EEE9");V("PageNotice",msg.Length>0);
        }
    }
    void OnFrame(D frame){
        switch(S(frame,"type")){
            case "face":Face(frame);break;
            case "services":
                services=O(frame,"data");rules=O(frame,"rules");
                if(page=="Settings"&&S(frame,"message")!="")Service(route);
                if(page=="Rules"&&S(frame,"message")!="")Rules();
                if(S(frame,"message")!="")Notify(S(frame,"message"));
                break;
            case "state":Render(frame);break;
            case "show":
                string source=S(frame,"page");
                if(source=="chat")Chat();
                else Service(source=="settings"?S(services,"current"):source);
                if(!window.IsVisible)window.Show();
                if(window.WindowState==WindowState.Minimized)window.WindowState=WindowState.Normal;
                // Explicit game click only. A reply or a telemetry change must
                // never restore this window or steal the player's keyboard.
                if(!window.Activate()){
                    window.Topmost=true;window.Activate();window.Topmost=compact;
                }
                Later(delegate{
                    if(page=="")Input.Focus();
                    Request("shown");
                });
                break;
            case "start":
                started=DateTime.Now;activity=S(frame,"thread");
                StreamsClear();Busy();break;
            case "delta":Stream(frame);break;
            case "end":
                activity="";pending="";pendingText="";StreamsClear();Busy();break;
            case "notice":if(S(frame,"thread")==thread||page=="Orders")Notify(S(frame,"text"));break;
            case "error":
                if(B(frame,"rejected")&&S(frame,"op")=="say"&&pending!="")RestorePending();
                Notify(S(frame,"text"),true);break;
        }
    }
    void Shutdown(){if(closing)return;closing=true;window.Dispatcher.InvokeShutdown();}
    void ReadPipe(){
        var parse=new JavaScriptSerializer{MaxJsonLength=16777216};
        try{
            using(var input=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false),false)){
                string line;
                while((line=input.ReadLine())!=null){
                    var m=parse.Deserialize<D>(line);
                    window.Dispatcher.BeginInvoke(new Action(delegate{
                        try{OnFrame(m);}catch(Exception){Notify("无法显示最新内容，请重新打开终端。",true);}
                    }));
                }
            }
        }catch{/* companion has stopped */}
        if(!closing)window.Dispatcher.BeginInvoke(new Action(Shutdown));
    }
    void Collapse(bool value){
        if(compact==value)return;
        var layout=(Grid)((Border)window.Content).Child;
        if(window.WindowState!=WindowState.Normal)window.WindowState=WindowState.Normal;
        compact=value;
        V("Rail",!value);V("Side",!value);V("Maxi",!value);
        layout.ColumnDefinitions[0].Width=new GridLength(value?0:78);
        layout.ColumnDefinitions[1].Width=new GridLength(value?0:254);
        var area=SystemParameters.WorkArea;
        window.Topmost=compact;
        Btn("Compact").Content=value?"展开":"随行小窗";
        if(value){
            normal=new Rect(window.Left,window.Top,window.Width,window.Height);
            window.MinWidth=420;window.MinHeight=490;
            window.Width=472;window.Height=Math.Min(area.Height-32,642);
            window.Left=area.Right-window.Width-18;window.Top=area.Top+Math.Max(0,(area.Height-window.Height)/2);
        }else{
            window.MinWidth=864;window.MinHeight=606;
            window.Width=normal.Width;window.Height=normal.Height;window.Left=normal.Left;window.Top=normal.Top;
        }
        V("EnterHint",!compact&&window.ActualWidth>930);
        V("Info",!compact);
        Header();
    }
    void Minimize(){if(page=="Settings")Chat();window.WindowState=WindowState.Minimized;}
    void Maximize(){window.WindowState=window.WindowState==WindowState.Maximized?WindowState.Normal:WindowState.Maximized;}
    void Init(){
        using(var stream=typeof(Terminal).Assembly.GetManifestResourceStream("Terminal.xaml"))window=(Window)XamlReader.Load(stream);
        var area=SystemParameters.WorkArea;
        window.Width=Math.Min(window.Width,area.Width-32);window.Height=Math.Min(window.Height,area.Height-30);
        window.Closed+=delegate{Shutdown();};
        window.StateChanged+=delegate{
            Btn("Maxi").Content=window.WindowState==WindowState.Maximized?"\uE923":"\uE922";
            ((Border)window.Content).Margin=window.WindowState==WindowState.Maximized?new Thickness(7):new Thickness(0);
        };
        window.PreviewKeyDown+=delegate(object sender,KeyEventArgs e){
            if(e.Key==Key.Escape){
                if(page!="")Chat();else Minimize();
                e.Handled=true;
            }
            if(e.Key==Key.F&&Keyboard.Modifiers==ModifierKeys.Control){
                if(compact)Collapse(false);
                N<TextBox>("Search").Focus();N<TextBox>("Search").SelectAll();e.Handled=true;
            }
        };
        window.SizeChanged+=delegate{V("EnterHint",!compact&&window.ActualWidth>930);V("Info",!compact&&window.ActualWidth>1000);};
        hideNotice.Tick+=delegate{V("Notice",false);hideNotice.Stop();};
        heartbeat.Tick+=delegate{if(activity!="")Busy();};heartbeat.Start();
        On("Exit",window.Close);On("Mini",Minimize);On("Game",Minimize);On("Maxi",Maximize);
        On("Compact",delegate{Collapse(!compact);});On("Dismiss",delegate{Notify("");});
        On("Switch",ServiceMenu);On("Settings",delegate{Service(S(services,"current"));});
        On("Back",Chat);On("BackText",Chat);On("Chats",Chat);
        On("People",People);On("Orders",Orders);On("Rules",Rules);On("Policy",Rules);On("Members",People);
        On("IntelMore",Intel);On("Add",Group);
        On("Recall",delegate{Request("recall");});
        BindChat();
    }
    int Run(){
        output=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true};
        Init();
        var reader=new Thread(ReadPipe){IsBackground=true,Name="政务终端消息"};reader.Start();
        Dispatcher.Run();
        return 0;
    }
    [STAThread]
    public static int Main(string[] args){
        if(args.Length!=1||args[0]!="--pipe")return 2;
        try{return new Terminal().Run();}
        catch(Exception ex){
            // No user text, pipe contents, paths or credentials in diagnostics.
            Console.Error.WriteLine("Terminal startup: "+ex.GetType().Name);
            var x=ex as XamlParseException;
            if(x!=null)Console.Error.WriteLine("Layout line "+x.LineNumber+" / "+x.LinePosition);
            return 1;
        }
    }
}
