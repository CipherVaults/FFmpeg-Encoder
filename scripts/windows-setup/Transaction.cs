using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace EncoderSetup
{
    internal abstract class Registration
    {
        internal abstract void Pending();
        internal abstract void Register(Image image);
        internal abstract void RequireBuild(Image image);
        internal abstract string ShortcutPin(Image image);
        internal abstract string NewShortcutPin();
        internal abstract void InstallLink(Image old, Image next, string digest);
        internal abstract void DropLink(Image image, Image keep, string pin);
    }

    // No recursive copy/delete and no traversal of user data. The old and new
    // changed members trade places by non-replacing renames on one volume.
    // Keeping the executable out until the end is also the commit boundary.
    internal sealed class Transaction
    {
        private readonly string root, work;
        private readonly Image old, next;
        private readonly Registration state;
        private readonly string[] outgoing, incoming;
        private string oldLink, newLink, journalHash;
        internal Image Original { get { return old; } }

        internal Transaction(string root, Registration state, Image old, Image next)
        {
            this.root = root;
            work = root + ".update";
            this.state = state;
            this.old = old;
            this.next = next;
            outgoing = Delta(old, next);
            incoming = Delta(next, old);
        }

        private static string[] Delta(Image a, Image b)
        {
            return new[] { Image.App }.Concat(a.Files.Keys.Where(p => p != Image.App &&
                (!b.Files.ContainsKey(p) || a.Files[p] != b.Files[p]))).ToArray();
        }

        private string Live(string name) { return Path.Combine(root, name); }
        private string Saved(string name) { return Path.Combine(work, "before", name); }
        private string Staged(string name) { return Path.Combine(work, "after", name); }

        private static string Unique(string parent) { return parent + "." + Guid.NewGuid().ToString("N"); }

        // A retry can recover only its own transaction. The marker can select
        // an embedded pair, never a path, command, or replacement file hash.
        internal static Transaction Open(string root, Registration state, List<Image> catalog)
        {
            string work = root + ".update";
            string journal = Path.Combine(work, "transaction.txt");
            Filesystem.Parents(work);
            if (!Filesystem.Present(journal, false) || new FileInfo(journal).Length > 512) throw new Refused(25);
            string hash = Filesystem.Hash(journal, false);
            string[] fields = File.ReadAllLines(journal);
            if (fields.Length != 5 || fields[1] != catalog[0].Digest || fields[2] != catalog[0].Files[Image.Uninstall]
                || !Regex.IsMatch(fields[3], @"^(-|[a-f0-9]{64})$") || !Regex.IsMatch(fields[4], @"^[a-f0-9]{64}$"))
                throw new Refused(25);
            Image old = catalog.Skip(1).FirstOrDefault(image => image.Digest == fields[0]);
            if (old == null) throw new Refused(25);
            var tx = new Transaction(root, state, old, catalog[0]);
            tx.journalHash = hash;
            tx.oldLink = fields[3];
            tx.newLink = fields[4];
            tx.CheckWork();
            return tx;
        }

        private void CheckWork()
        {
            Filesystem.Parents(work);
            Filesystem.VerifyFile(Path.Combine(work, "transaction.txt"), journalHash);
            if (Directory.GetFileSystemEntries(work).Length != 3) throw new Refused(25);
            CheckContents(Path.Combine(work, "before"), outgoing, old);
            CheckContents(Path.Combine(work, "after"), incoming, next);
        }

        private static void CheckContents(string dir, string[] members, Image image)
        {
            Filesystem.RequireDirectory(dir);
            var folders = new Queue<string>();
            folders.Enqueue(dir);
            while (folders.Count > 0)
            {
                foreach (string path in Directory.EnumerateFileSystemEntries(folders.Dequeue()))
                {
                    string relative = path.Substring(dir.Length + 1);
                    if (members.Contains(relative)) Filesystem.VerifyFile(path, image.Files[relative]);
                    else if (members.Any(p => p.StartsWith(relative + "\\", StringComparison.Ordinal)))
                    {
                        Filesystem.RequireDirectory(path);
                        folders.Enqueue(path);
                    }
                    else throw new Refused(25);
                }
            }
        }

        private void Prepare(string source)
        {
            oldLink = state.ShortcutPin(old);
            newLink = state.NewShortcutPin();
            string temp = Unique(work);
            Directory.CreateDirectory(temp);
            try
            {
                Directory.CreateDirectory(Path.Combine(temp, "before"));
                foreach (string name in incoming)
                {
                    string path = Path.Combine(temp, "after", name);
                    Filesystem.MakeDirectory(Path.GetDirectoryName(path));
                    File.Copy(Path.Combine(source, name), path, false);
                    Filesystem.VerifyFile(path, next.Files[name]);
                }
                string marker = Path.Combine(temp, "transaction.txt");
                using (var stream = new FileStream(marker, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    var bytes = Encoding.ASCII.GetBytes(string.Join("\n", old.Digest, next.Digest,
                        next.Files[Image.Uninstall], oldLink, newLink));
                    stream.Write(bytes, 0, bytes.Length);
                    stream.Flush(true);
                }
                journalHash = Filesystem.Hash(marker, false);
                Directory.Move(temp, work);
            }
            catch
            {
                try { Cleanup(temp); } catch { /* Keep unknown or incomplete files. */ }
                throw;
            }
        }

        internal void Apply(string source)
        {
            Prepare(source);
            try
            {
                state.Pending();
                foreach (string name in outgoing) Filesystem.Move(Live(name), Saved(name), old.Files[name]);
                RemoveEmpty(root, old.Folders.Except(next.Folders));
                foreach (string name in incoming.Skip(1)) Filesystem.Move(Staged(name), Live(name), next.Files[name]);
                state.InstallLink(old, next, newLink);
                state.Register(next);
                Filesystem.Move(Staged(Image.App), Live(Image.App), next.Files[Image.App]);
            }
            catch
            {
                Recover();
                throw new Refused(27);
            }
            Complete();
        }

        internal void Recover()
        {
            bool committed;
            try
            {
                CheckWork();
                committed = !Filesystem.Present(Staged(Image.App), false) && Filesystem.Present(Saved(Image.App), false);
                if (!committed)
                {
                    // Never replace a file that arrived independently. Either
                    // side may be partly restored after a second interruption.
                    foreach (string name in incoming.Skip(1))
                        if (!Filesystem.Present(Staged(name), false))
                            Filesystem.Move(Live(name), Staged(name), next.Files[name]);
                    RemoveEmpty(root, next.Folders.Except(old.Folders));
                    foreach (string name in outgoing.Skip(1))
                        if (Filesystem.Present(Saved(name), false))
                            Filesystem.Move(Saved(name), Live(name), old.Files[name]);
                    state.Register(old);
                    if (Filesystem.Present(Saved(Image.App), false))
                        Filesystem.Move(Saved(Image.App), Live(Image.App), old.Files[Image.App]);
                    old.Verify(root, true, false);
                    state.DropLink(next, old, newLink);
                    Retire();
                }
            }
            catch { throw new Refused(25); }
            if (committed) Complete();
        }

        private void Complete()
        {
            try
            {
                state.RequireBuild(next);
                next.Verify(root, true, false);
                state.DropLink(old, next, oldLink);
                Retire();
            }
            catch { throw new Refused(28); }
        }

        private static void RemoveEmpty(string baseDir, IEnumerable<string> folders)
        {
            foreach (string name in folders.OrderByDescending(s => s.Length))
            {
                string dir = Path.Combine(baseDir, name);
                if (!Filesystem.Present(dir, true)) continue;
                Filesystem.Parents(dir);
                Directory.Delete(dir, false);
            }
        }

        private void Retire()
        {
            // A crash during cleanup must not be interpreted as a partially
            // restored application on the next run.
            string done = Unique(work);
            Directory.Move(work, done);
            Cleanup(done);
        }

        private void Cleanup(string done)
        {
            Filesystem.Parents(done);
            string before = Path.Combine(done, "before"), after = Path.Combine(done, "after");
            foreach (string name in outgoing) Filesystem.DeleteKnown(Path.Combine(before, name), old.Files[name]);
            foreach (string name in incoming) Filesystem.DeleteKnown(Path.Combine(after, name), next.Files[name]);
            RemoveEmpty(before, old.Folders);
            RemoveEmpty(after, next.Folders);
            RemoveEmpty(done, new[] { "before", "after" });
            if (journalHash != null) Filesystem.DeleteKnown(Path.Combine(done, "transaction.txt"), journalHash);
            Directory.Delete(done, false);
        }
    }
}
