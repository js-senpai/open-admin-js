import {describe,it,expect} from "vitest";
import {mkdtemp,rm,symlink,writeFile,link,truncate,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {LocalStorage} from "./index";
describe("private local storage",()=>{
 it("roundtrips and rejects traversal and symlinks",async()=>{
  const root=await mkdtemp(join(tmpdir(),"oajs-storage-"));
  try {
    const storage=new LocalStorage(root);
    const file=await storage.put(Buffer.from("hello"),{filename:"hello.txt",mimeType:"text/plain",path:"",size:0});
    expect(file.path).toMatch(/^uploads\/[a-f0-9]{48}$/);
    expect((await storage.read(file.path)).toString()).toBe("hello");
    await expect(storage.read("../secret")).rejects.toThrow();
    await expect(storage.read(file.path + "\n")).rejects.toThrow("Invalid storage key");
    await writeFile(join(root,"secret"),"secret");
    const key="a".repeat(48);
    await symlink(join(root,"secret"),join(root,key));
    await expect(storage.read("uploads/"+key)).rejects.toThrow();
    await storage.delete(file.path);
    await expect(storage.read(file.path)).rejects.toThrow();
  }finally{await rm(root,{recursive:true,force:true});}
 });
 it("rejects hard-linked, oversized and directory objects", async () => {
  const root = await mkdtemp(join(tmpdir(), "oajs-storage-"));
  try {
    const storage = new LocalStorage(root);
    const hard = "b".repeat(48), large = "c".repeat(48), directory = "d".repeat(48);
    await writeFile(join(root, "original"), "private");
    await link(join(root, "original"), join(root, hard));
    await expect(storage.read("uploads/" + hard)).rejects.toThrow();
    await writeFile(join(root, large), "");
    await truncate(join(root, large), 10 * 1024 * 1024 + 1);
    await expect(storage.read("uploads/" + large)).rejects.toThrow();
    await mkdir(join(root, directory));
    await expect(storage.read("uploads/" + directory)).rejects.toThrow();
    await storage.delete("uploads/" + hard);
    await expect(storage.delete("uploads/" + hard)).resolves.toBeUndefined();
  } finally { await rm(root, { recursive: true, force: true }); }
 });
});