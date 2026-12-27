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
        string plan=Convert.ToBase64String(File.ReadAllBytes("build/download-A4-win.pdf"));
        string pdf=Path.Combine(dir,"plan.pdf");
        JpegFile.SavePdf(pdf,plan);
        try{
            JpegFile.SavePdf(path,plan);
            throw new Exception("Invalid PDF extension accepted");
        }catch(IOException){}
        try{
            JpegFile.SavePdf(pdf,book);
            throw new Exception("Invalid PDF content accepted");
        }catch(InvalidDataException){}
        if(Convert.ToBase64String(File.ReadAllBytes(pdf))!=plan)throw new Exception("PDF writer changed data");
        Console.WriteLine("PASS: Windows PDF writer, file extension and content checks");
        byte[] sample=File.ReadAllBytes("build/multiple.gelmark");
        string dest=Path.Combine(dir,"transfer.gelmark");
        File.WriteAllText(dest,"original");
        using(var partial=new ProjectFile(dest,sample.Length)){
            partial.Append(Convert.ToBase64String(sample,0,128));
            try{partial.Finish();throw new Exception("Accepted incomplete project");}
            catch(InvalidDataException){}
        }
        if(File.ReadAllText(dest)!="original")throw new Exception("Incomplete save changed destination");
        try{
            using(var wrong=new ProjectFile(path,sample.Length))throw new Exception("Allowed wrong extension");
        }catch(IOException){}
        using(var file=new ProjectFile(dest,sample.Length)){
            const int block=768*1024;
            for(int i=0;i<sample.Length;i+=block)
                file.Append(Convert.ToBase64String(sample,i,Math.Min(block,sample.Length-i)));
            file.Finish();
        }
        if(Convert.ToBase64String(File.ReadAllBytes(dest))!=Convert.ToBase64String(sample))
            throw new Exception("Damaged project write");
        Console.WriteLine("PASS: streamed Windows project writer, interrupted save protection, extension and content");
    }
}
