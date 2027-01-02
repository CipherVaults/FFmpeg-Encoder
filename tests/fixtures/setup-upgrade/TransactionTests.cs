// Build this test with the production transaction code. It uses only a private
// temp directory and an in-memory registration. No installed app is opened.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace EncoderSetup
{
    internal sealed class Guest : Registration
    {
        internal Image Installed;
        internal Action BeforeRegister, OnPending, AtCommit;
        internal bool LinkInstalled;

        internal Guest(Image old) { Installed = old; }
        internal override void Pending() { if (OnPending != null) OnPending(); }
        internal override void Register(Image image)
        {
            if (BeforeRegister != null) BeforeRegister();
            Installed = image;
        }
        internal override void RequireBuild(Image image)
        {
            if (Installed != image) throw new Exception("registry differs");
            if (AtCommit != null) AtCommit();
        }
        internal override string ShortcutPin(Image image) { return new string('b', 64); }
        internal override string NewShortcutPin() { return new string('d', 64); }
        internal override void InstallLink(Image old, Image next, string digest) { LinkInstalled = true; }
        internal override void DropLink(Image image, Image keep, string pin)
        {
            if (pin == NewShortcutPin()) LinkInstalled = false;
        }
    }

    internal static class Tests
    {
        private static void Assert(bool condition) { if (!condition) throw new Exception("unexpected update result"); }

        private static void Expect(int code, Action action)
        {
            try { action(); }
            catch (Refused result) { if (result.Code == code) return; throw; }
            throw new Exception("missing refusal");
        }

        private static void Create(string at, Image version)
        {
            foreach (var item in version.Files)
            {
                string path = Path.Combine(at, item.Key);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                File.WriteAllText(path, item.Key == "keep" ? "shared" : version.Version);
            }
            version.Verify(at, false, false);
        }

        private static void Scenario(string name)
        {
            var catalog = Image.ReadCatalog();
            var next = catalog[0];
            var old = catalog[1];
            string root = Path.GetFullPath(name);
            string source = root + ".source", pending = root + ".update";
            Create(root, old);
            Create(source, next);
            var keeper = Path.Combine(root, "data", "state.txt");
            Directory.CreateDirectory(Path.GetDirectoryName(keeper));
            File.WriteAllText(keeper, "user settings");
            var state = new Guest(old);
            var operation = new Transaction(root, state, old, next);
            Action execute = () => operation.Apply(source);
            var shared = Path.Combine(root, "keep");
            var unchanged = File.GetLastWriteTimeUtc(shared);
            bool restored = name != "normal" && name != "commitInterrupted";

            if (name == "normal") execute();
            if (name == "beforeMove")
            {
                state.OnPending = () => { throw new IOException(); };
                Expect(27, execute);
            }
            if (name == "lateFailure")
            {
                state.BeforeRegister = () => { state.BeforeRegister = null; throw new IOException(); };
                Expect(27, execute);
            }
            if (name == "interrupted" || name == "tampered")
            {
                // Simulate a stopped process: registration could not be
                // restored. A fresh transaction must use its own pinned files.
                state.BeforeRegister = () => { throw new IOException(); };
                Expect(25, execute);
                state.BeforeRegister = null;
                string marker = Path.Combine(pending, "transaction.txt");
                string original = File.ReadAllText(marker);
                File.WriteAllText(marker, "unrelated content");
                Expect(25, () => Transaction.Open(root, state, catalog));
                File.WriteAllText(marker, original);
                string saved = Path.Combine(pending, "before", Image.App);
                if (name == "tampered")
                {
                    File.WriteAllText(saved, "changed");
                    Expect(22, () => Transaction.Open(root, state, catalog));
                    Assert(File.ReadAllText(saved) == "changed");
                    File.WriteAllText(saved, old.Version);
                }
                Transaction.Open(root, state, catalog).Recover();
            }
            if (name == "commitInterrupted")
            {
                state.AtCommit = () => { throw new IOException(); };
                Expect(28, execute);
                state.AtCommit = null;
                Transaction.Open(root, state, catalog).Recover();
            }
            if (name == "borrowed")
            {
                string target = Path.Combine(root, Image.App);
                using (File.Open(target, FileMode.Open, FileAccess.Read, FileShare.None))
                    Expect(21, () => old.Verify(root, true, true));
            }
            if (name == "changed")
            {
                string foreign = Path.Combine(root, "foreign.txt");
                File.WriteAllText(foreign, "mine");
                Expect(22, () => old.Verify(root, true, true));
                Assert(File.ReadAllText(foreign) == "mine");
                File.Delete(foreign);
            }
            Assert(File.ReadAllText(keeper) == "user settings");
            Assert(File.GetLastWriteTimeUtc(shared) == unchanged);
            Assert(!Directory.Exists(pending) && Directory.GetDirectories(Environment.CurrentDirectory, name + ".update.*").Length == 0);
            Assert(state.LinkInstalled != restored);
            Assert(state.Installed == (restored ? old : next));
            state.Installed.Verify(root, true, true);
            File.AppendAllText("result.txt", name + "\n");
        }

        public static int Main()
        {
            try
            {
                foreach (string name in new[] { "normal", "beforeMove", "lateFailure", "interrupted", "tampered",
                    "commitInterrupted", "borrowed", "changed" }) Scenario(name);
                return 0;
            }
            catch (Exception error) { File.WriteAllText("failure.txt", error.ToString()); return 1; }
        }
    }
}
