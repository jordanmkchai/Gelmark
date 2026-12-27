// Copyright (c) 2026 Jordan Chai
using System;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.IO;
using System.Windows.Forms;
using System.Security.Cryptography;

[assembly: AssemblyTitle("Gelmark")]
[assembly: AssemblyCompany("Jordan Chai")]
[assembly: AssemblyCopyright("Copyright (c) 2026 Jordan Chai")]
[assembly: AssemblyProduct("Gelmark")]
[assembly: AssemblyDescription("Offline gel annotation and JPG export")]
[assembly: AssemblyVersion("2.1.0.0")]
[assembly: AssemblyFileVersion("2.1.0.0")]

namespace Gelmark {
    internal static class Launcher {
        internal static readonly string Data = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Gelmark","Desktop");
        internal static Stream Open(string name) {
            var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
            if (stream==null) throw new InvalidDataException("Missing application resource " + name);
            return stream;
        }

        // Store only Microsoft's native loader in the user cache. Load the
        // managed WebView2 components from the executable itself.
        static byte[] Bytes(string name) {
            using(var source=Open(name))
            using(var destination=new MemoryStream()){
                source.CopyTo(destination);
                return destination.ToArray();
            }
        }

        static string RuntimeDirectory() {
            const string name="WebView2Loader.dll";
            var loader=Bytes(name);
            using(var sha=SHA256.Create()) {
                string hash=BitConverter.ToString(sha.ComputeHash(loader));
                string dir=Path.Combine(Data,"sdk-"+hash.Substring(0,23));
                Directory.CreateDirectory(dir);
                string file=Path.Combine(dir,name);
                if(!File.Exists(file)) {
                    var temp=Path.Combine(dir,Path.GetRandomFileName());
                    try {
                        using(var target=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))
                            target.Write(loader,0,loader.Length);
                        try { File.Move(temp,file); }
                        catch(IOException) { if(!File.Exists(file)) throw; }
                    } finally { if(File.Exists(temp)) File.Delete(temp); }
                }
                using(var cached=File.OpenRead(file)){
                    if(BitConverter.ToString(sha.ComputeHash(cached))!=hash)
                        throw new InvalidDataException("The WebView2 component in the Gelmark cache is damaged.");
                }
                return dir;
            }
        }
        internal static void Report(Exception error) {
            string message=error.GetBaseException().Message;
            try {
                Directory.CreateDirectory(Data);
                File.AppendAllText(Path.Combine(Data,"errors.log"), DateTime.Now.ToString("s")+"  "+error+"\r\n");
            } catch {}
            MessageBox.Show(message,"Gelmark",MessageBoxButtons.OK,MessageBoxIcon.Warning);
        }
        [STAThread]
        static void Main() {
            try {
                AppDomain.CurrentDomain.AssemblyResolve += (sender,args)=>{
                    string key=new AssemblyName(args.Name).Name;
                    switch (key) {
                        case "Microsoft.Web.WebView2.Core":
                        case "Microsoft.Web.WebView2.WinForms":
                            return Assembly.Load(Bytes(key+".dll"));
                        default: return null;
                    }
                };
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += (s,e)=>Report(e.Exception);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Launch(RuntimeDirectory());
            } catch(Exception ex) { Report(ex); }
        }
        [MethodImpl(MethodImplOptions.NoInlining)]
        static void Launch(string folder) {
            Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(folder);
            using(var window=new Editor()) Application.Run(window);
        }
    }
}
