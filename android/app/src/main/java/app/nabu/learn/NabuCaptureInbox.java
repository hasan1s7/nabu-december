package app.nabu.learn;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.UUID;

/** Account-bound native intake state. No Android/network/credential dependency.
 * The platform adapter must provide atomic app-private storage excluded from
 * backup. A successful receipt means bytes were persisted before acknowledgement.
 */
public final class NabuCaptureInbox {
    public static final int MAX_TEXT = 20_000;
    public static final int MAX_BYTES = 128_000;
    public static final long CAPTURE_TTL_MS = 600_000L;
    public static final long BINDING_TTL_MS = 3_600_000L;
    private static final int FORMAT = 0x4e434931; // NCI1

    public interface Storage {
        byte[] read() throws IOException;
        void write(byte[] bytes) throws IOException;
        void clear() throws IOException;
    }
    public interface Clock { long now(); }
    public static final class CaptureException extends Exception {
        public final String code;
        CaptureException(String code) { super(code); this.code = code; }
    }
    public static final class Capture {
        public final String id, kind, text, title;
        public final long createdAt, expiresAt;
        private final String ownerKey;
        Capture(String id, String kind, String text, String title, long createdAt, long expiresAt, String ownerKey) {
            this.id=id; this.kind=kind; this.text=text; this.title=title;
            this.createdAt=createdAt; this.expiresAt=expiresAt; this.ownerKey=ownerKey;
        }
    }
    private static final class State {
        String accountHash, bindingKey;
        long bindingExpires;
        Capture pending;
    }
    private final Storage storage;
    private final Clock clock;

    public NabuCaptureInbox(Storage storage, Clock clock) {
        this.storage=storage; this.clock=clock;
    }

    public static boolean validText(String text, int max, boolean allowEmpty) {
        if(text==null || text.length()>max || (!allowEmpty && text.trim().isEmpty())) return false;
        for(int i=0;i<text.length();i++) {
            char c=text.charAt(i);
            if((c<32 && c!='\t' && c!='\n' && c!='\r') || c==127) return false;
            if(Character.isHighSurrogate(c)) {
                if(++i>=text.length() || !Character.isLowSurrogate(text.charAt(i))) return false;
            } else if(Character.isLowSurrogate(c)) return false;
        }
        return true;
    }
    private static String accountHash(String account) {
        try {
            byte[] digest=MessageDigest.getInstance("SHA-256").digest(("nabu-capture-account-v1:"+account).getBytes(StandardCharsets.UTF_8));
            StringBuilder value=new StringBuilder();
            for(byte b:digest)value.append(String.format("%02x",b & 255));
            return value.toString();
        } catch(NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }
    private static boolean uuid(String value) {
        try { return UUID.fromString(value).toString().equalsIgnoreCase(value); }
        catch(RuntimeException invalid) { return false; }
    }
    private State load() throws IOException, CaptureException {
        byte[] bytes=storage.read();
        State state=new State();
        if(bytes==null)return state;
        if(bytes.length>MAX_BYTES)throw new CaptureException("invalid-storage");
        try(DataInputStream in=new DataInputStream(new ByteArrayInputStream(bytes))) {
            if(in.readInt()!=FORMAT)throw new CaptureException("invalid-storage");
            if(in.readBoolean()) {
                state.accountHash=in.readUTF();state.bindingKey=in.readUTF();state.bindingExpires=in.readLong();
                if(!state.accountHash.matches("[0-9a-f]{64}") || !uuid(state.bindingKey) || state.bindingExpires<0)
                    throw new CaptureException("invalid-storage");
            }
            if(in.readBoolean()) {
                Capture c=new Capture(in.readUTF(),in.readUTF(),in.readUTF(),in.readUTF(),in.readLong(),in.readLong(),in.readUTF());
                if(!uuid(c.id) || !(c.kind.equals("share")||c.kind.equals("selection")) ||
                   !validText(c.text,MAX_TEXT,false) || !validText(c.title,100,true) ||
                   c.createdAt<0 || c.expiresAt<c.createdAt || c.expiresAt-c.createdAt!=CAPTURE_TTL_MS ||
                   state.bindingKey==null || !state.bindingKey.equals(c.ownerKey))throw new CaptureException("invalid-storage");
                state.pending=c;
            }
            if(in.read()!=-1)throw new CaptureException("invalid-storage");
        } catch(IOException malformed) { throw new CaptureException("invalid-storage"); }
        return state;
    }
    private void persist(State state) throws IOException {
        if(state.accountHash==null && state.pending==null) { storage.clear(); return; }
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(bytes)) {
            out.writeInt(FORMAT);out.writeBoolean(state.accountHash!=null);
            if(state.accountHash!=null){out.writeUTF(state.accountHash);out.writeUTF(state.bindingKey);out.writeLong(state.bindingExpires);}
            out.writeBoolean(state.pending!=null);
            if(state.pending!=null) {
                Capture c=state.pending;
                out.writeUTF(c.id);out.writeUTF(c.kind);out.writeUTF(c.text);out.writeUTF(c.title);
                out.writeLong(c.createdAt);out.writeLong(c.expiresAt);out.writeUTF(c.ownerKey);
            }
        }
        if(bytes.size()>MAX_BYTES)throw new IOException("capture-storage-limit");
        storage.write(bytes.toByteArray());
    }
    private boolean expire(State state) {
        long now=clock.now();
        if(state.accountHash!=null && state.bindingExpires<=now) {
            state.accountHash=null;state.bindingKey=null;state.bindingExpires=0;state.pending=null;return true;
        }
        if(state.pending!=null && (state.pending.expiresAt<=now || state.pending.createdAt>now+30_000L)) {
            state.pending=null;return true;
        }
        return false;
    }

    /** Only the containing app calls this after observing its current session.
     * Logout clears binding as well as pending data. A different account never
     * adopts an older share. Same-account refresh preserves unacknowledged work.
     */
    public synchronized void bindAccount(String accountId) throws IOException, CaptureException {
        if(accountId==null) { storage.clear(); return; }
        if(!validText(accountId,256,false))throw new CaptureException("invalid-account");
        State state=load();expire(state);
        String hash=accountHash(accountId);
        if(!hash.equals(state.accountHash)) {
            state.pending=null;state.accountHash=hash;state.bindingKey=UUID.randomUUID().toString();
        }
        state.bindingExpires=Math.addExact(clock.now(),BINDING_TTL_MS);
        persist(state);
    }
    public synchronized Capture prepare(String kind,String text,String title) throws IOException, CaptureException {
        if(!"share".equals(kind) && !"selection".equals(kind))throw new CaptureException("unsupported");
        if(text!=null && text.length()>MAX_TEXT)throw new CaptureException("too-long");
        if(!validText(text,MAX_TEXT,false))throw new CaptureException("invalid");
        if(!validText(title,100,true))title="";
        State state=load();boolean expired=expire(state);
        if(state.accountHash==null) { if(expired)persist(state);throw new CaptureException("sign-in-required"); }
        long now=clock.now();
        Capture capture=new Capture(UUID.randomUUID().toString(),kind,text,title,now,Math.addExact(now,CAPTURE_TTL_MS),state.bindingKey);
        state.pending=capture;persist(state);return capture;
    }
    public synchronized Capture read() throws IOException, CaptureException {
        State state=load();if(expire(state))persist(state);return state.pending;
    }
    public synchronized void clear(String id) throws IOException, CaptureException {
        if(id==null) {storage.clear();return;}
        if(!uuid(id))throw new CaptureException("invalid-id");
        State state=load();boolean changed=expire(state);
        if(state.pending!=null && state.pending.id.equalsIgnoreCase(id)){state.pending=null;changed=true;}
        if(changed)persist(state);
    }
}
