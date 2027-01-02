using System;
using System.IO;
using System.Linq;

namespace EncoderSetup
{
    internal static class Upgrade
    {
        [STAThread]
        private static int Main(string[] args)
        {
            if (!Environment.Is64BitProcess || args.Length != 1 || (args[0] != "check" && args[0] != "apply")) return 26;
            try { return Run(args[0] == "apply"); }
            catch (Refused stop) { return stop.Code; }
            catch (UnauthorizedAccessException) { return 24; }
            catch (Exception) { return 26; }
        }

        private static int Run(bool apply)
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrEmpty(local) || !Path.IsPathRooted(local)) throw new Refused(24);
            string root = Path.Combine(local, "Programs", "FFmpeg Encoder 0.7 Candidate");
            string files = AppDomain.CurrentDomain.BaseDirectory;
            string stage = Path.Combine(files, "image");
            var catalog = Image.ReadCatalog();
            Image next = catalog[0];
            Filesystem.Parents(root);
            Filesystem.Parents(stage);
            // This copy is produced by Setup itself, before both invocations.
            next.Files[Image.Uninstall] = Filesystem.Hash(Path.Combine(stage, Image.Uninstall), false);
            using (var state = new WindowsState(root, files, apply))
            {
                state.RequireOrigin();
                if (Filesystem.Present(root + ".update", true))
                {
                    var interrupted = Transaction.Open(root, state, catalog);
                    state.RequireRecovery(interrupted.Original, next);
                    if (!apply) return 12;
                    interrupted.Recover();
                }
                Image old = catalog.FirstOrDefault(image => image.Digest == state.Payload);
                if (old == null) throw new Refused(20);
                state.RequireBuild(old);
                if (old == next)
                {
                    // The first Beta 3 package installed exactly the same app
                    // with its original uninstaller. A repeat is read-only.
                    const string originalBeta3 = "bdbb4525d094990322f272ab3b444198222f6b67fc2c50bf0070ed835ffad84b";
                    if (next.Version == "0.7.0-beta.3" && Filesystem.Hash(Path.Combine(root, Image.Uninstall), false) == originalBeta3)
                        next.Files[Image.Uninstall] = originalBeta3;
                    next.Verify(root, true, false);
                    return 11;
                }
                if (apply) next.Verify(stage, false, false);
                state.CheckLinks(old, next);
                old.Verify(root, true, true);
                if (!apply) return 10;
                new Transaction(root, state, old, next).Apply(stage);
                return 0;
            }
        }
    }
}
