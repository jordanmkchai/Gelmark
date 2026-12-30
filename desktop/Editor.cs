// Copyright (c) 2026 Jordan Chai
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Gelmark {
    internal sealed class Editor:Form {
        const string Origin="https://gelmark.invalid/";
        const string Page=Origin+"index.html";
        const string AuthorUrl="https://jordanchaibuilds.com/";
        readonly WebView2 view=new WebView2();
        readonly Dictionary<string,string> selected=new Dictionary<string,string>();
        readonly JavaScriptSerializer json=new JavaScriptSerializer { MaxJsonLength=24*1024*1024 };
        string batchFolder;
        int nextImage;
        bool dirty, saving, picking, savingDraft;

        internal Editor() {
            Text="Gelmark";
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition=FormStartPosition.CenterScreen;
            ClientSize=new Size(1250,800);
            MinimumSize=new Size(740,550);
            WindowState=FormWindowState.Maximized;
            view.Dock=DockStyle.Fill;
            view.DefaultBackgroundColor=Color.FromArgb(245,246,250);
            Controls.Add(view);
            Shown+=Initialize;
        }

        async void Initialize(object sender,EventArgs args) {
            try {
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Launcher.Data,"Profile"));
                if(IsDisposed)return;
                await view.EnsureCoreWebView2Async(env);
                if(IsDisposed)return;
                var web=view.CoreWebView2;
                var settings=web.Settings;
                settings.IsStatusBarEnabled=false;
                settings.AreHostObjectsAllowed=false;
                settings.AreDefaultContextMenusEnabled=false;
                settings.AreBrowserAcceleratorKeysEnabled=false;
                settings.AreDevToolsEnabled=false;
                settings.IsPasswordAutosaveEnabled=false;
                settings.IsGeneralAutofillEnabled=false;
                web.NavigationStarting+=(s,e)=>{ if(e.Uri!=Page)e.Cancel=true; };
                web.NewWindowRequested+=(s,e)=>{
                    e.Handled=true;
                    // Keep all external pages outside the editor and its file bridge.
                    if(!e.IsUserInitiated || web.Source!=Page || e.Uri!=AuthorUrl)return;
                    try {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(AuthorUrl){UseShellExecute=true});
                    } catch(System.ComponentModel.Win32Exception) {
                        MessageBox.Show(this,"Open "+AuthorUrl+" in your browser.","Gelmark");
                    }
                };
                web.PermissionRequested+=(s,e)=>{
                    e.State=CoreWebView2PermissionState.Deny;
                    e.SavesInProfile=false;
                };
                web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                web.WebResourceRequested+=(s,e)=>{
                    string uri=e.Request.Uri;
                    if(!uri.StartsWith("http",StringComparison.OrdinalIgnoreCase))return;
                    try {
                        string path;
                        if(uri==Page) {
                            e.Response=env.CreateWebResourceResponse(Launcher.Open("app.html"),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                        } else if(selected.TryGetValue(uri,out path)) {
                            selected.Remove(uri);
                            var input=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete,65536,FileOptions.SequentialScan);
                            if(input.Length>128L*1024*1024) {
                                input.Dispose();
                                e.Response=env.CreateWebResourceResponse(Stream.Null,413,"Too large","");
                            } else {
                                e.Response=env.CreateWebResourceResponse(input,200,"OK","Content-Type: application/octet-stream\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                            }
                        } else e.Response=env.CreateWebResourceResponse(Stream.Null,403,"Forbidden","");
                    } catch(Exception) {
                        e.Response=env.CreateWebResourceResponse(Stream.Null,400,"Image unavailable","");
                    }
                };
                web.WebMessageReceived+=(s,e)=>{
                    if(e.Source!=Page)return;
                    string action=e.TryGetWebMessageAsString();
                    if(action.StartsWith("project:",StringComparison.Ordinal)){
                        if(action.StartsWith("project:start:",StringComparison.Ordinal)){
                            if(saving||picking){Send(new {type="project",problem="Finish the open dialog first."});return;}
                            saving=true;
                            BeginInvoke(new Action(()=>ProjectAction(action)));
                        }else if(project!=null)ProjectAction(action);
                        return;
                    }
                    bool pdf=action.StartsWith("pdf:",StringComparison.Ordinal);
                    if(pdf||action.StartsWith("xlsx:",StringComparison.Ordinal)){
                        if(picking||saving){Send(new {type=pdf?"pdf":"excel",saved=false,problem="Finish the open dialog first."});return;}
                        saving=true;
                        BeginInvoke(new Action(()=>SaveDocument(action,pdf)));
                        return;
                    }
                    if(!saving&&!picking&&action.StartsWith("jpg:",StringComparison.Ordinal)){
                        saving=true;
                        BeginInvoke(new Action(()=>SaveImage(action.Substring(4))));
                    }
                    if(action=="open"&&!picking&&!saving){
                        picking=true;
                        // Leave the WebView event before calling a modal Windows dialog.
                        BeginInvoke(new Action(OpenImages));
                    }
                    if(action=="dirty")dirty=true;
                    if(action=="clean")dirty=false;
                    if(action=="savingDraft")savingDraft=true;
                    if(action=="draftFinished")savingDraft=false;
                };
                web.DownloadStarting+=(s,e)=>e.Cancel=true;
                web.ProcessFailed+=(s,e)=>{
                    var kind=e.ProcessFailedKind;
                    if(project!=null && kind==CoreWebView2ProcessFailedKind.RenderProcessExited)ProjectAction("project:abort");
                    if(kind==CoreWebView2ProcessFailedKind.RenderProcessExited ||
                        kind==CoreWebView2ProcessFailedKind.BrowserProcessExited)
                        BeginInvoke(new Action(()=>Launcher.Report(new Exception("The Windows image view stopped. Please reopen Gelmark. "+kind))));
                };
                web.Navigate(Page);
            } catch(WebView2RuntimeNotFoundException) {
                Launcher.Report(new Exception("Gelmark needs the Microsoft Edge WebView2 Runtime installed on this computer."));
                Close();
            } catch(Exception ex) { Launcher.Report(ex); Close(); }
        }

        void Send(object payload) {
            if(!IsDisposed && view.CoreWebView2!=null)
                view.CoreWebView2.PostWebMessageAsJson(json.Serialize(payload));
        }
        void OpenImages(){
            var files=new List<object>();
            string problem=null;
            try {
                using(var picker=new OpenFileDialog()){
                    picker.Title="Open gel images";
                    picker.Multiselect=true;
                    picker.RestoreDirectory=true;
                    picker.CheckFileExists=true;
                    picker.Filter="Gel images|*.png;*.jpg;*.jpeg;*.tif;*.tiff;*.bmp;*.webp|All files|*.*";
                    if(picker.ShowDialog(this)==DialogResult.OK){
                        selected.Clear();
                        foreach(var path in picker.FileNames){
                            string key=Origin+"picked/"+Guid.NewGuid().ToString("N");
                            selected.Add(key,path);
                            files.Add(new {name=Path.GetFileName(path),url=key});
                        }
                    }
                }
            } catch(Exception ex) {problem=ex.Message;}
            finally {picking=false;}
            Send(new {type="images", files, problem});
        }

        ProjectFile project;
        void ProjectAction(string action){
            string problem=null, status="cancelled";
            try{
                if(action.StartsWith("project:start:",StringComparison.Ordinal)){
                    string[] parts=action.Substring(14).Split(new char[]{':'},2);
                    long length=Int64.Parse(parts[0],System.Globalization.CultureInfo.InvariantCulture);
                    string name=parts.Length==2 ? parts[1] : "Gelmark.gelmark";
                    if(name.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || name.Length>100 ||
                       !name.EndsWith(".gelmark",StringComparison.OrdinalIgnoreCase))
                        name="Gelmark.gelmark";
                    using(var picker=new SaveFileDialog()){
                        picker.Title="Save Gelmark project";
                        picker.Filter="Gelmark project (*.gelmark)|*.gelmark";
                        picker.DefaultExt="gelmark";
                        picker.FileName=name;
                        picker.RestoreDirectory=true;
                        picker.OverwritePrompt=true;
                        if(picker.ShowDialog(this)==DialogResult.OK){
                            project=new ProjectFile(picker.FileName,length);
                            status="ready";
                        }
                    }
                }else if(action.StartsWith("project:data:",StringComparison.Ordinal)){
                    project.Append(action.Substring(13));
                    status="ready";
                }else if(action=="project:finish"){
                    project.Finish();
                    status="saved";
                }
            }catch(Exception ex){problem=ex.Message;}
            finally{
                if(status!="ready"){
                    saving=false;
                    if(project!=null){
                        try{project.Dispose();}catch(IOException){}
                        project=null;
                    }
                }
                if(action!="project:abort")Send(new {type="project",status,problem});
            }
        }
        void SaveDocument(string action,bool pdf){
            bool saved=false;
            string problem=null;
            try{
                string code=null;
                if(pdf){
                    if(action.Length<14||action[12]!=':')throw new InvalidDataException("Missing plan code.");
                    code=action.Substring(4,8);
                    if(!System.Text.RegularExpressions.Regex.IsMatch(code,"^[A-F0-9]{8}$"))
                        throw new InvalidDataException("Invalid plan code.");
                }
                using(var picker=new SaveFileDialog()){
                    picker.Title=pdf?"Save bench plan PDF":"Save annotations";
                    picker.Filter=pdf?"PDF document (*.pdf)|*.pdf":"Excel workbook (*.xlsx)|*.xlsx";
                    picker.DefaultExt=pdf?"pdf":"xlsx";
                    picker.FileName=pdf?"Gelmark - "+code+".pdf":"Gelmark annotations.xlsx";
                    picker.RestoreDirectory=true;
                    picker.OverwritePrompt=true;
                    if(picker.ShowDialog(this)!=DialogResult.OK)return;
                    if(pdf)JpegFile.SavePdf(picker.FileName,action.Substring(13));
                    else JpegFile.SaveWorkbook(picker.FileName,action.Substring(5));
                    saved=true;
                }
            }catch(Exception ex){problem=ex.Message;}
            finally{
                saving=false;
                Send(new {type=pdf?"pdf":"excel",saved,problem});
            }
        }
        void SaveImage(string message){
            bool saved=false;
            string problem=null;
            try {
                var request=json.Deserialize<JpegRequest>(message);
                string name=JpegFile.SafeName(request.name);
                string dest;
                if(request.index==0){batchFolder=null;nextImage=0;}
                if(request.index!=nextImage||request.index>=request.count)
                    throw new IOException("Please restart the export.");
                if(request.count==1){
                    using(var picker=new SaveFileDialog()){
                        picker.Title="Save annotated JPG";
                        picker.Filter="JPEG image (*.jpg)|*.jpg";
                        picker.DefaultExt="jpg";
                        picker.FileName=name;
                        picker.RestoreDirectory=true;
                        picker.OverwritePrompt=true;
                        if(picker.ShowDialog(this)!=DialogResult.OK)return;
                        dest=picker.FileName;
                    }
                }else{
                    if(request.index==0){
                        using(var picker=new FolderBrowserDialog()){
                            picker.Description="Choose a folder for "+request.count+" annotated JPGs";
                            if(picker.ShowDialog(this)!=DialogResult.OK)return;
                            batchFolder=picker.SelectedPath;
                        }
                    }
                    if(batchFolder==null)throw new IOException("Choose an export folder again.");
                    dest=Path.Combine(batchFolder,name);
                }
                JpegFile.Save(dest,request.data,request.count>1);
                saved=true;
                if(++nextImage==request.count)batchFolder=null;
            }catch(Exception ex){problem=ex.Message;}
            finally {
                if(!saved)batchFolder=null;
                saving=false;
                Send(new {type="save",saved,problem});
            }
        }
        protected override void OnFormClosing(FormClosingEventArgs e){
            if(e.CloseReason==CloseReason.UserClosing){
                if(saving||savingDraft){
                    MessageBox.Show(this,"Wait for saving to finish.","Gelmark");
                    e.Cancel=true;
                }else if(dirty){
                    e.Cancel=MessageBox.Show(this,"Close without saving your project changes?","Gelmark",
                        MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes;
                }
            }
            base.OnFormClosing(e);
        }

    }
}
