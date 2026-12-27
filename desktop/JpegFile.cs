using System;
using System.IO;
using System.Drawing;
using System.Drawing.Imaging;

namespace Gelmark {
    internal sealed class JpegRequest {
        public string name {get;set;}
        public string data {get;set;}
        public int index {get;set;}
        public int count {get;set;}
    }
    internal static class JpegFile {
        internal static string SafeName(string name) {
            if(String.IsNullOrWhiteSpace(name) || name.IndexOfAny(Path.GetInvalidFileNameChars())>=0 ||
               !name.EndsWith(".jpg",StringComparison.OrdinalIgnoreCase))
                return "Gelmark.jpg";
            return name;
        }

        internal static void Save(string destination,string encoded,bool batch) {
            if(!String.Equals(Path.GetExtension(destination),".jpg",StringComparison.OrdinalIgnoreCase))
                throw new IOException("Choose a filename ending in .jpg.");
            byte[] bytes=Convert.FromBase64String(encoded);
            using(var stream=new MemoryStream(bytes))
            using(var image=Image.FromStream(stream,false,true)){
                if(image.RawFormat.Guid!=ImageFormat.Jpeg.Guid||image.Width!=1920||image.Height!=1080)
                    throw new InvalidDataException("Invalid JPG size or format.");
            }
            Write(destination,bytes,batch);
        }
        internal static void SaveWorkbook(string destination,string encoded) {
            if(!String.Equals(Path.GetExtension(destination),".xlsx",StringComparison.OrdinalIgnoreCase))
                throw new IOException("Choose a filename ending in .xlsx.");
            byte[] bytes=Convert.FromBase64String(encoded);
            if(bytes.Length<22||bytes[0]!=80||bytes[1]!=75||bytes[2]!=3||bytes[3]!=4)
                throw new InvalidDataException("Invalid workbook.");
            Write(destination,bytes,false);
        }
        internal static void SavePdf(string destination,string encoded) {
            if(!String.Equals(Path.GetExtension(destination),".pdf",StringComparison.OrdinalIgnoreCase))
                throw new IOException("Choose a filename ending in .pdf.");
            byte[] bytes=Convert.FromBase64String(encoded);
            if(bytes.Length<16||System.Text.Encoding.ASCII.GetString(bytes,0,5)!="%PDF-"||
                !System.Text.Encoding.ASCII.GetString(bytes,bytes.Length-16,16).TrimEnd().EndsWith("%%EOF",StringComparison.Ordinal))
                throw new InvalidDataException("Invalid or incomplete PDF.");
            Write(destination,bytes,false);
        }
        static void Write(string destination,byte[] bytes,bool batch){
            string folder=Path.GetDirectoryName(destination);
            string temp=Path.Combine(folder,Guid.NewGuid().ToString("N")+".tmp");
            try {
                using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))
                    file.Write(bytes,0,bytes.Length);
                if(batch){
                    string stem=Path.GetFileNameWithoutExtension(destination);
                    for(int i=2;File.Exists(destination)||Directory.Exists(destination);i++)
                        destination=Path.Combine(folder,stem+" ("+i+").jpg");
                } else if(File.Exists(destination)){
                    File.Replace(temp,destination,null);
                    return;
                }
                File.Move(temp,destination);
            } finally {
                if(File.Exists(temp))File.Delete(temp);
            }
        }
    }
}
