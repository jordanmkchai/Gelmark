using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Drawing;
using Gelmark;

class SaveTest {
    static void Main(){
        string dir=Path.GetFullPath(Path.Combine("build","check-"+Guid.NewGuid().ToString("N")));
        Directory.CreateDirectory(dir);
        var json=new JavaScriptSerializer {MaxJsonLength=24*1024*1024};
        var first=File.ReadAllBytes("build/0.jpg");
        var second=File.ReadAllBytes("build/1.jpg");
        var req=json.Deserialize<JpegRequest>(json.Serialize(new {name="test.jpg",index=0,count=2,data=Convert.ToBase64String(first)}));
        var path=Path.Combine(dir,JpegFile.SafeName(req.name));
        JpegFile.Save(path,req.data,false);
        JpegFile.Save(path,Convert.ToBase64String(second),true);
        if(!File.Exists(Path.Combine(dir,"test (2).jpg"))||Convert.ToBase64String(File.ReadAllBytes(path))!=req.data)throw new Exception("Duplicate handling");
        using(var image=Image.FromFile(path)){
            Console.WriteLine("Verified "+image.Width+" x "+image.Height+" at "+image.HorizontalResolution+" dpi");
            if(image.Width!=1920||image.Height!=1080||Math.Abs(image.HorizontalResolution-144)>0.1)throw new Exception("Wrong size");
        }
        JpegFile.Save(path,Convert.ToBase64String(second),false);
        if(Convert.ToBase64String(File.ReadAllBytes(path))!=Convert.ToBase64String(second))throw new Exception("Overwrite failed");
        Console.WriteLine("PASS: Windows file writer, request decoding, duplicate names and replacement");
        var xlsx=Path.Combine(dir,"annotations.xlsx");
        string book=Convert.ToBase64String(File.ReadAllBytes("build/annotations.xlsx"));
        JpegFile.SaveWorkbook(xlsx,book);
        if(Convert.ToBase64String(File.ReadAllBytes(xlsx))!=book)throw new Exception("Excel write failed");
        try{
            JpegFile.SaveWorkbook(path,book);
            throw new Exception("Invalid extension accepted");
        }catch(IOException){}
        Console.WriteLine("PASS: Windows Excel writer and extension check");
    }
}
