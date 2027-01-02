using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using Microsoft.Win32;

namespace EncoderSetup
{
    // No command from the registry is ever run. Only the fixed per-user
    // registration and the product's target-checked Start links participate.
    internal sealed class WindowsState : Registration, IDisposable
    {
        private const string KeyName = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\FFmpegEncoder070RegularCandidate";
        private readonly RegistryKey key;
        private readonly string root;
        private readonly string programs;
        private readonly string linkSource;
        private string Exe { get { return Path.Combine(root, Image.App); } }

        internal WindowsState(string root, string files, bool writable)
        {
            this.root = root;
            programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            linkSource = Path.Combine(files, "Current.lnk");
            Filesystem.Parents(programs);
            key = Registry.CurrentUser.OpenSubKey(KeyName, writable);
            if (key == null) throw new Refused(20);
        }

        public void Dispose() { key.Close(); }

        private string Read(string name)
        {
            return key.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
        }

        internal string Payload { get { return Read("PayloadSha256"); } }
        internal bool Installed { get { return Read("InstallState") == "installed"; } }

        internal void RequireOrigin()
        {
            if (!string.Equals(Read("InstallLocation"), root, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(Read("UninstallString"), "\"" + Path.Combine(root, Image.Uninstall) + "\"",
                    StringComparison.OrdinalIgnoreCase) || key.SubKeyCount != 0) throw new Refused(20);
        }

        internal override void RequireBuild(Image release)
        {
            RequireOrigin();
            if (!Installed || Payload != release.Digest || Read("DisplayVersion") != release.Version ||
                Read("DisplayName") != release.Product || Read("DisplayIcon") != (release.Icon ? Exe + ",0" : null))
                throw new Refused(20);
        }

        internal void RequireRecovery(Image old, Image next)
        {
            // Registration writes may have stopped between individual values.
            // A newer or unrelated install must never be rolled back by this kit.
            string version = Read("DisplayVersion"), product = Read("DisplayName");
            if ((!Installed && Read("InstallState") != "updating") ||
                (Payload != old.Digest && Payload != next.Digest) ||
                (version != old.Version && version != next.Version) ||
                (product != old.Product && product != next.Product)) throw new Refused(25);
        }

        internal override void Pending()
        {
            key.SetValue("InstallState", "updating");
            key.Flush();
        }

        internal override void Register(Image release)
        {
            RequireOrigin();
            key.SetValue("DisplayName", release.Product);
            key.SetValue("DisplayVersion", release.Version);
            key.SetValue("PayloadSha256", release.Digest);
            if (release.Icon) key.SetValue("DisplayIcon", Exe + ",0");
            else key.DeleteValue("DisplayIcon", false);
            key.SetValue("InstallState", "installed");
            key.Flush();
            RequireBuild(release);
        }

        [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellLinkW
        {
            void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int length, IntPtr info, uint flags);
            void GetIDList(out IntPtr list);
            void SetIDList(IntPtr list);
            void GetDescription(IntPtr value, int length);
            void SetDescription(IntPtr value);
            void GetWorkingDirectory(IntPtr value, int length);
            void SetWorkingDirectory(IntPtr value);
            void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder value, int length);
        }

        private string Link(Image release) { return Path.Combine(programs, release.Product + ".lnk"); }

        private string OwnedLink(string path)
        {
            string digest = Filesystem.Hash(path, false);
            object shellLink = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
            try
            {
                ((IPersistFile)shellLink).Load(path, 0);
                var target = new StringBuilder(32768);
                var args = new StringBuilder(32768);
                ((IShellLinkW)shellLink).GetPath(target, target.Capacity, IntPtr.Zero, 4); // SLGP_RAWPATH
                ((IShellLinkW)shellLink).GetArguments(args, args.Capacity);
                if (!string.Equals(target.ToString(), Exe, StringComparison.OrdinalIgnoreCase) || args.Length != 0)
                    throw new Refused(23);
                return digest;
            }
            catch (COMException) { throw new Refused(23); }
            finally { Marshal.FinalReleaseComObject(shellLink); }
        }

        internal void CheckLinks(Image old, Image next)
        {
            if (Filesystem.Present(Link(old), false)) OwnedLink(Link(old));
            if (old.Product != next.Product && Filesystem.Present(Link(next), false)) throw new Refused(23);
        }

        internal override string ShortcutPin(Image image)
        {
            return Filesystem.Present(Link(image), false) ? OwnedLink(Link(image)) : "-";
        }

        internal override string NewShortcutPin() { return OwnedLink(linkSource); }

        internal override void InstallLink(Image old, Image next, string digest)
        {
            if (old.Product == next.Product && Filesystem.Present(Link(old), false)) { OwnedLink(Link(old)); return; }
            if (digest != OwnedLink(linkSource)) throw new Refused(23);
            File.Copy(linkSource, Link(next), false);
            if (OwnedLink(Link(next)) != digest) throw new Refused(23);
        }

        internal override void DropLink(Image release, Image keep, string pin)
        {
            string file = Link(release);
            if (keep.Product == release.Product || !Filesystem.Present(file, false)) return;
            if (pin == "-") return;
            if (OwnedLink(file) != pin) throw new Refused(23);
            Filesystem.DeleteKnown(file, pin);
        }
    }
}
