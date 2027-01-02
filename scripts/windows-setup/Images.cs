using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Win32.SafeHandles;

namespace EncoderSetup
{
    internal sealed class Refused : Exception
    {
        internal readonly int Code;
        internal Refused(int code) { Code = code; }
    }

    // File names come only from build-validated resources, never the registry,
    // work directory or a list supplied on the command line.
    internal sealed class Image
    {
        internal const string App = "FFmpeg Encoder.exe";
        internal const string Uninstall = "Uninstall.exe";
        internal readonly string Version, Product, Digest;
        internal readonly bool Icon;
        internal readonly Dictionary<string, string> Files = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly HashSet<string> Folders = new HashSet<string>(StringComparer.Ordinal);

        internal Image(TextReader source)
        {
            var header = source.ReadLine().Split('\t');
            Version = header[0];
            Product = header[1];
            Digest = header[2];
            Icon = header[4] == "1";
            int count = int.Parse(header[5], CultureInfo.InvariantCulture);
            for (int i = 0; i < count; i++)
            {
                var row = source.ReadLine().Split('\t');
                string name = row[0].Replace('/', '\\');
                Files.Add(name, row[2]);
                for (string dir = Path.GetDirectoryName(name); !string.IsNullOrEmpty(dir); dir = Path.GetDirectoryName(dir))
                    Folders.Add(dir);
            }
            Files.Add(Uninstall, header[3]);
        }

        internal static List<Image> ReadCatalog()
        {
            var list = new List<Image>();
            using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("releases")))
                while (!reader.EndOfStream) list.Add(new Image(reader));
            return list;
        }

        internal void Verify(string root, bool installed, bool checkBusy)
        {
            int count = 0;
            Inspect(root, "", installed, checkBusy, ref count);
            if (count != Files.Count) throw new Refused(22);
        }

        private void Inspect(string root, string dir, bool installed, bool checkBusy, ref int count)
        {
            string parent = Path.Combine(root, dir);
            Filesystem.RequireDirectory(parent);
            foreach (string entry in Directory.EnumerateFileSystemEntries(parent))
            {
                string name = Path.Combine(dir, Path.GetFileName(entry));
                if (installed && name == "data")
                {
                    Filesystem.RequireDirectory(entry);
                    continue; // The entire profile stays in place, including cached inspections.
                }
                if (Folders.Contains(name)) Inspect(root, name, false, checkBusy, ref count);
                else
                {
                    string hash;
                    if (!Files.TryGetValue(name, out hash)) throw new Refused(22);
                    Filesystem.VerifyFile(entry, hash, checkBusy);
                    count++;
                }
            }
        }
    }

    internal static class Filesystem
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct FileInfo
        {
            public uint Attributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
            public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInfo info);

        // Check every existing component before using the path. Do not treat
        // access denied as absence or walk a redirected profile/shortcut.
        internal static bool Present(string path, bool directory)
        {
            FileAttributes flags;
            try { flags = File.GetAttributes(path); }
            catch (FileNotFoundException) { return false; }
            catch (DirectoryNotFoundException) { return false; }
            if ((flags & FileAttributes.ReparsePoint) != 0 || ((flags & FileAttributes.Directory) != 0) != directory)
                throw new Refused(24);
            return true;
        }

        internal static void RequireDirectory(string path)
        {
            if (!Present(path, true)) throw new Refused(24);
        }

        internal static void Parents(string path)
        {
            var dir = new DirectoryInfo(path);
            if (dir.Parent != null) Parents(dir.Parent.FullName);
            RequireDirectory(dir.FullName);
        }

        internal static void MakeDirectory(string path)
        {
            var parent = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(parent)) MakeDirectory(parent);
            if (Present(path, true)) return;
            Directory.CreateDirectory(path);
            RequireDirectory(path);
        }

        internal static string Hash(string path, bool checkBusy)
        {
            if (!Present(path, false)) throw new Refused(22);
            try
            {
                // Request exclusive access before any changes. This catches a
                // running executable even if it has no visible window.
                using (var file = new FileStream(path, FileMode.Open, checkBusy ? FileAccess.ReadWrite : FileAccess.Read,
                    checkBusy ? FileShare.None : FileShare.Read, 131072, FileOptions.SequentialScan))
                {
                    FileInfo info;
                    if (!GetFileInformationByHandle(file.SafeFileHandle, out info) || info.Links != 1 ||
                        (info.Attributes & (uint)FileAttributes.ReparsePoint) != 0) throw new Refused(24);
                    using (var sha = SHA256.Create())
                        return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
                }
            }
            catch (IOException) { if (checkBusy) throw new Refused(21); throw; }
            catch (UnauthorizedAccessException) { if (checkBusy) throw new Refused(21); throw; }
        }

        internal static void VerifyFile(string path, string expected, bool checkBusy = false)
        {
            if (Hash(path, checkBusy) != expected) throw new Refused(22);
        }

        internal static void Move(string from, string to, string expected)
        {
            Parents(Path.GetDirectoryName(from));
            MakeDirectory(Path.GetDirectoryName(to));
            Parents(Path.GetDirectoryName(to));
            VerifyFile(from, expected);
            File.Move(from, to); // same volume and no replacement
        }

        internal static void DeleteKnown(string path, string hash)
        {
            if (!Present(path, false)) return;
            Parents(Path.GetDirectoryName(path));
            VerifyFile(path, hash);
            File.Delete(path);
        }
    }
}
