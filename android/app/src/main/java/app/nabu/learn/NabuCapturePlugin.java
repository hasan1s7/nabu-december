package app.nabu.learn;

import android.content.Intent;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Arrays;

/** Explicit bounded native shares, retained in app-private no-backup storage.
 * No clipboard reads, URI loading, credentials, analytics or network I/O.
 * The platform's file protection is not a claim of separate payload encryption.
 */
@CapacitorPlugin(name = "NabuCapture")
public class NabuCapturePlugin extends Plugin {
    private final Object captureLock = new Object();
    private NabuCaptureInbox inbox;
    private String failure;

    @Override
    public void load() {
        final File path = new File(getContext().getNoBackupFilesDir(), "nabu-capture-v1.bin");
        final AtomicFile atomic = new AtomicFile(path);
        inbox = new NabuCaptureInbox(new NabuCaptureInbox.Storage() {
            public byte[] read() throws IOException {
                try(FileInputStream in=atomic.openRead();ByteArrayOutputStream out=new ByteArrayOutputStream()) {
                    byte[] buffer=new byte[4096];int count;
                    while((count=in.read(buffer))!=-1) {
                        if(out.size()+count>NabuCaptureInbox.MAX_BYTES)throw new IOException("capture-storage-limit");
                        out.write(buffer,0,count);
                    }
                    return out.toByteArray();
                } catch(FileNotFoundException missing) {
                    if(path.exists() || new File(path.getPath()+".bak").exists())throw missing;
                    return null;
                }
            }
            public void write(byte[] bytes) throws IOException {
                FileOutputStream out=null;
                try {
                    out=atomic.startWrite();out.write(bytes);out.getFD().sync();atomic.finishWrite(out);out=null;
                    if(!Arrays.equals(bytes,read()))throw new IOException("capture-write-unconfirmed");
                }
                catch(IOException failure) {if(out!=null)atomic.failWrite(out);throw failure;}
            }
            public void clear() throws IOException {
                atomic.delete();
                if(path.exists() || new File(path.getPath()+".bak").exists() || new File(path.getPath()+".new").exists())
                    throw new IOException("capture-clear-failed");
            }
        }, System::currentTimeMillis);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if(intent==null)return;
        String action=intent.getAction();
        boolean selection=Intent.ACTION_PROCESS_TEXT.equals(action);
        if(!selection && !Intent.ACTION_SEND.equals(action))return;
        synchronized(captureLock) {
            try {
                if(!"text/plain".equals(intent.getType()))throw new NabuCaptureInbox.CaptureException("unsupported");
                CharSequence input=intent.getCharSequenceExtra(selection?Intent.EXTRA_PROCESS_TEXT:Intent.EXTRA_TEXT);
                CharSequence subject=intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
                inbox.prepare(selection?"selection":"share",input==null?null:input.toString(),subject==null?"":subject.toString());
                failure=null;
            } catch(NabuCaptureInbox.CaptureException rejected) {failure=rejected.code;}
            catch(IOException unavailable) {failure="storage-unavailable";}
            catch(RuntimeException malformed) {failure="invalid";}
            finally {
                // The retained private slot owns the pending handoff. Do not
                // leave a second private copy in an Activity launch Intent.
                try {
                    intent.removeExtra(Intent.EXTRA_TEXT);intent.removeExtra(Intent.EXTRA_PROCESS_TEXT);
                    intent.removeExtra(Intent.EXTRA_SUBJECT);intent.removeExtra(Intent.EXTRA_HTML_TEXT);
                    intent.removeExtra(Intent.EXTRA_STREAM);intent.setClipData(null);
                } catch(RuntimeException ignored) { /* Never log source material. */ }
            }
        }
        notifyListeners("captureAvailable",new JSObject(),false);
    }

    @PluginMethod
    public void bindAccount(PluginCall call) {
        synchronized(captureLock) {
            try {inbox.bindAccount(call.getString("accountId"));call.resolve();}
            catch(Exception unavailable) {call.reject("The local capture handoff is unavailable. Nothing was imported.","NATIVE_CAPTURE_UNAVAILABLE");}
        }
    }
    @PluginMethod
    public void getPending(PluginCall call) {
        synchronized(captureLock) {
            JSObject result=new JSObject();
            try {
                NabuCaptureInbox.Capture capture=inbox.read();
                if(capture!=null) {
                    JSObject value=new JSObject();
                    value.put("id",capture.id);value.put("kind",capture.kind);value.put("text",capture.text);value.put("title",capture.title);
                    value.put("createdAt",capture.createdAt);value.put("expiresAt",capture.expiresAt);result.put("capture",value);
                    if(failure!=null)result.put("replacementRejected",true);
                } else if(failure!=null)result.put("error",failure);
                failure=null;call.resolve(result);
            } catch(Exception unavailable) {call.reject("The local capture handoff could not be read. Nothing was imported.","NATIVE_CAPTURE_UNAVAILABLE");}
        }
    }
    @PluginMethod
    public void clearPending(PluginCall call) {
        synchronized(captureLock) {
            try {inbox.clear(call.getString("id"));failure=null;call.resolve();}
            catch(Exception unavailable) {call.reject("The local capture handoff could not be cleared. Retry before changing accounts.","NATIVE_CAPTURE_UNAVAILABLE");}
        }
    }
    // Do not discard durable pending intake in handleOnDestroy: a recreated
    // process must bind the same account and acknowledge it explicitly.
}
