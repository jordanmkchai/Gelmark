// Copyright (c) 2026 Jordan Chai
using System;
using System.IO;
using System.Text;

namespace Gelmark {
    // Keep the destination intact until every expected byte has arrived.
    internal sealed class ProjectFile : IDisposable {
        readonly string destination, temporary;
        readonly long length;
        FileStream stream;
        public ProjectFile(string path,long size){
            if(!String.Equals(Path.GetExtension(path),".gelmark",StringComparison.OrdinalIgnoreCase))
                throw new IOException("Choose a filename ending in .gelmark.");
            if(size<=48 || size>1073741824)throw new InvalidDataException("Invalid project size.");
            destination=path;
            length=size;
            temporary=Path.Combine(Path.GetDirectoryName(path),Guid.NewGuid().ToString("N")+".tmp");
            stream=new FileStream(temporary,FileMode.CreateNew,FileAccess.Write,FileShare.None);
        }
        public void Append(string data){
            if(data.Length>1048576)throw new InvalidDataException("Unexpected project block size.");
            byte[] bytes=Convert.FromBase64String(data);
            if(bytes.Length==0 || stream.Position+bytes.Length>length)
                throw new InvalidDataException("Invalid project block.");
            if(stream.Position==0 && (bytes.Length<48 || Encoding.ASCII.GetString(bytes,0,8)!="GELMARK\n"))
                throw new InvalidDataException("Invalid project header.");
            stream.Write(bytes,0,bytes.Length);
        }
        public void Finish(){
            if(stream.Length!=length)throw new InvalidDataException("Incomplete project.");
            stream.Flush(true);
            stream.Dispose();
            if(File.Exists(destination))File.Replace(temporary,destination,null);
            else File.Move(temporary,destination);
        }
        public void Dispose(){
            stream.Dispose();
            if(File.Exists(temporary))File.Delete(temporary);
        }
    }
}
