package app.nabu.learn;
import java.io.*;
import java.nio.file.*;
import java.util.*;

/** Tests the production inbox state machine on a JVM, not the Android adapter. */
public final class NabuCaptureInboxTest {
    static final long START=1_800_000_000_000L;
    static final String[][] SAMPLES={{"en","word"},{"ar","كَلِمَة"},{"zh-CN","詞語 / 词语"},{"fr","cafe\u0301"},{"ru","слово"},{"es","palabra"},{"de","Wort"},{"it","parola"},{"ja","言葉"},{"ko","단어"},{"pt","palavra"},{"tr","I ı İ i sözcük"}};
    static final class Clock implements NabuCaptureInbox.Clock { long time=START; public long now(){return time;} }
    static final class Memory implements NabuCaptureInbox.Storage {
        byte[] bytes;boolean failWrite=false,failClear=false;
        public byte[] read(){return bytes==null?null:bytes.clone();}
        public void write(byte[] value) throws IOException {if(failWrite){failWrite=false;throw new IOException("interrupted fixture write");}bytes=value.clone();}
        public void clear() throws IOException {if(failClear){failClear=false;throw new IOException("unavailable fixture storage");}bytes=null;}
    }
    static final class Disk implements NabuCaptureInbox.Storage {
        final Path path;Disk(Path path){this.path=path;}
        public byte[] read() throws IOException {return Files.exists(path)?Files.readAllBytes(path):null;}
        public void write(byte[] bytes) throws IOException {
            Path next=path.resolveSibling(path.getFileName()+".next");
            try(FileOutputStream out=new FileOutputStream(next.toFile())){out.write(bytes);out.getFD().sync();}
            Files.move(next,path,StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
        }
        public void clear() throws IOException {Files.deleteIfExists(path);}
    }
    interface Action{void run()throws Exception;}
    static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    static void rejected(Action action,String code)throws Exception{
        try{action.run();throw new AssertionError("accepted "+code);}
        catch(NabuCaptureInbox.CaptureException expected){check(expected.code.equals(code),"wrong rejection "+expected.code);}
    }
    static void ioFailure(Action action)throws Exception{
        try{action.run();throw new AssertionError("write falsely acknowledged");}catch(IOException expected){}
    }
    static void test(String name,Action action)throws Exception{action.run();System.out.println("PASS "+name);}
    static void suite()throws Exception{
        test("exact-text-all-registry-languages",()->{
            for(String[] sample:SAMPLES){Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");
                String text="\ufeff"+sample[1]+" first\r\n"+sample[1]+" 🚆 \u200f";
                NabuCaptureInbox.Capture captured=inbox.prepare("selection",text,"title");
                NabuCaptureInbox next=new NabuCaptureInbox(store,clock);next.bindAccount("account-a");
                check(next.read().text.equals(text),sample[0]+" original changed");check(next.read().id.equals(captured.id),sample[0]+" identity changed");
                check(!new String(store.bytes,java.nio.charset.StandardCharsets.ISO_8859_1).contains("account-a"),"raw account id persisted");
            }
        });
        test("different-account-and-logout-cannot-adopt-pending-share",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");inbox.prepare("share","private A","");
            NabuCaptureInbox recreated=new NabuCaptureInbox(store,clock);recreated.bindAccount("account-b");check(recreated.read()==null,"A exposed to B");
            recreated.prepare("share","private B","");recreated.bindAccount(null);check(store.bytes==null,"logout left a readable inbox");
            recreated.bindAccount("account-a");check(recreated.read()==null,"logout resurrected earlier source");
        });
        test("unbound-and-expired-account-require-new-deliberate-share",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);
            rejected(()->inbox.prepare("share","unbound private", ""),"sign-in-required");check(store.bytes==null,"stored unbound share");
            inbox.bindAccount("account-a");clock.time+=NabuCaptureInbox.BINDING_TTL_MS;
            rejected(()->inbox.prepare("share","expired binding", ""),"sign-in-required");check(store.bytes==null,"expired binding retained");
        });
        test("invalid-replacement-preserves-the-last-usable-capture",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");NabuCaptureInbox.Capture prior=inbox.prepare("share","original\r\nexact","");byte[] before=store.bytes.clone();
            rejected(()->inbox.prepare("selection","x".repeat(20_001),""),"too-long");
            for(String value:Arrays.asList("a\0b","\ud800","\udc00","  "))rejected(()->inbox.prepare("share",value,""),"invalid");
            rejected(()->inbox.prepare("clipboard","not allowed",""),"unsupported");
            check(Arrays.equals(before,store.bytes),"failed replacement mutated persistent bytes");check(inbox.read().id.equals(prior.id),"original lost");
        });
        test("interrupted-save-and-failed-clear-do-not-claim-success",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");NabuCaptureInbox.Capture prior=inbox.prepare("share","original","");byte[] before=store.bytes.clone();
            store.failWrite=true;ioFailure(()->inbox.prepare("share","newer not committed",""));check(Arrays.equals(before,store.bytes),"previous bytes lost");
            check(new NabuCaptureInbox(store,clock).read().id.equals(prior.id),"restart did not recover previous usable capture");
            store.failClear=true;ioFailure(()->inbox.clear(null));check(Arrays.equals(before,store.bytes),"failed clear mutated original");
            inbox.clear(null);check(new NabuCaptureInbox(store,clock).read()==null,"successful clear did not persist");
        });
        test("exact-id-acknowledgement-cannot-delete-a-newer-share",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");String old=inbox.prepare("share","old","").id;
            NabuCaptureInbox.Capture next=inbox.prepare("selection","newer","");inbox.clear(old);check(inbox.read().id.equals(next.id),"late acknowledgement deleted newer share");
            inbox.clear(next.id);check(inbox.read()==null,"acknowledged capture remains");
        });
        test("capture-expiry-and-clock-rollback-fail-closed",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");inbox.prepare("share","expires","");
            clock.time+=NabuCaptureInbox.CAPTURE_TTL_MS;check(inbox.read()==null,"expired text exposed");
            inbox.prepare("share","clock-sensitive","");clock.time-=30_001;check(inbox.read()==null,"future-dated text exposed");
        });
        test("corrupt-or-over-limit-storage-is-not-silently-replaced",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);store.bytes=new byte[]{1,2,3};byte[] original=store.bytes.clone();
            rejected(()->inbox.bindAccount("account-a"),"invalid-storage");check(Arrays.equals(original,store.bytes),"corrupt evidence overwritten");
            store.bytes=new byte[NabuCaptureInbox.MAX_BYTES+1];rejected(()->inbox.read(),"invalid-storage");
            inbox.bindAccount(null);check(store.bytes==null,"explicit recovery clear did not remove unusable state");
        });
        test("maximum-unicode-payload-remains-bounded-and-lossless",()->{
            Memory store=new Memory();Clock clock=new Clock();NabuCaptureInbox inbox=new NabuCaptureInbox(store,clock);inbox.bindAccount("account-a");String text="🚆".repeat(10_000);
            inbox.prepare("selection",text,"x".repeat(101));check(inbox.read().text.equals(text),"maximum text changed");check(inbox.read().title.isEmpty(),"invalid title was not ignored");check(store.bytes.length<=NabuCaptureInbox.MAX_BYTES,"oversized state");
        });
    }
    public static void main(String[] args)throws Exception{
        if(args.length==0){suite();return;}
        if(args[0].equals("languages")){System.out.println(String.join(",",Arrays.stream(SAMPLES).map(x->x[0]).toArray(String[]::new)));return;}
        Path path=Paths.get(args[1]);NabuCaptureInbox inbox=new NabuCaptureInbox(new Disk(path),()->START);
        if(args[0].equals("prepare-process")){inbox.bindAccount("account-a");NabuCaptureInbox.Capture c=inbox.prepare("selection","كَلِمة\r\ncafe\u0301 🚆", "shared source");System.out.println(c.id);return;}
        if(args[0].equals("recover-process")){inbox.bindAccount("account-a");NabuCaptureInbox.Capture c=inbox.read();check(c!=null && c.id.equals(args[2]),"process restart lost original id");check(c.text.equals("كَلِمة\r\ncafe\u0301 🚆"),"process restart changed source");inbox.clear(c.id);check(inbox.read()==null,"acknowledgement not durable");System.out.println("PASS independent-jvm-restart-and-acknowledgement");return;}
        throw new AssertionError("unknown test mode");
    }
}
