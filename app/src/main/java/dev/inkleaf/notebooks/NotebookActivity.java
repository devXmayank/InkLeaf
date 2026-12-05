package dev.inkleaf.notebooks;

import android.Manifest;
import android.media.MediaRecorder;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;

public final class NotebookActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    private static final int PICK = 10, SAVE = 11, MIC = 12;
    private WebView view;
    private ValueCallback<Uri[]> chooser;
    private PermissionRequest microphone;
    private MediaRecorder nativeMic;
    private File clipFile;
    private boolean pendingNativeMic;
    private void micEvent(String event){
        view.evaluateJavascript("window.dispatchEvent(new CustomEvent('nativeMic',{detail:'"+event+"'}))",null);
    }
    private void beginClip(){
        if(isFinishing() || nativeMic!=null){micEvent("failed");return;}
        try {
            clipFile=File.createTempFile("ink-mic-", ".m4a",getCacheDir());
            nativeMic=new MediaRecorder();
            nativeMic.setAudioSource(MediaRecorder.AudioSource.MIC);
            nativeMic.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            nativeMic.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            nativeMic.setAudioEncodingBitRate(64000);
            nativeMic.setMaxFileSize(24000000);
            nativeMic.setOnInfoListener((r,what,extra)->{if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED)micEvent("limit");});
            nativeMic.setOnErrorListener((r,w,e)->{stopClip(false);micEvent("failed");});
            nativeMic.setOutputFile(clipFile.getAbsolutePath());
            nativeMic.prepare();nativeMic.start();micEvent("started");
        }catch(Exception ex){stopClip(false);micEvent("failed");}
    }
    private synchronized void stopClip(boolean keep){
        if(nativeMic!=null){try{nativeMic.stop();}catch(RuntimeException ex){keep=false;}finally{nativeMic.release();nativeMic=null;}}
        if(!keep&&clipFile!=null){clipFile.delete();clipFile=null;}
    }
    @Override protected void onDestroy(){stopClip(false);super.onDestroy();}
    private final Exports exports = new Exports();

    private void hideStatusBar() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.statusBars());
            }
        } else {
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility()
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideStatusBar();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        view.setBackgroundColor(Color.rgb(16, 21, 29));
        setContentView(view);
        hideStatusBar();
        view.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        // WebView's file input reads only URIs returned by the system picker.
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(false);
        WebView.setWebContentsDebuggingEnabled(false);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getAuthority()) && "GET".equals(r.getMethod())) {
                    String path = u.getPath();
                    if (path != null && path.matches("/[a-zA-Z0-9_./-]+") && !path.contains("..")) {
                        try {
                            InputStream input = getAssets().open("web" + path);
                            return new WebResourceResponse(mime(path), null, input);
                        } catch (IOException missing) { /* Use the same empty response for missing assets. */ }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", Collections.emptyMap(),
                        new ByteArrayInputStream(new byte[0]));
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                // Editable backups have a custom extension and can have a generic MIME type.
                String accept = android.text.TextUtils.join(",", params.getAcceptTypes());
                intent.setType(accept.equals("application/pdf") ? "application/pdf" : accept.startsWith("image/") ? "image/*" : "*/*");
                try { startActivityForResult(intent, PICK); }
                catch (RuntimeException unavailable) { chooser.onReceiveValue(null); chooser=null; message("File picker unavailable."); }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (!("https://" + HOST).equals(request.getOrigin().toString().replaceAll("/$",""))
                        || !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                        || microphone != null) { request.deny(); return; }
                microphone = request;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) finishMic(true);
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (r == microphone) microphone=null; }
        });
        view.setDownloadListener((url,agent,disposition,type,length)->message("Use the notebook export menu."));
        view.addJavascriptInterface(exports, "NativeFiles");
        view.loadUrl(START);
    }

    private static String mime(String path) {
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "text/javascript";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }
    private void message(String text) { runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show()); }
    private void finishMic(boolean allowed) {
        PermissionRequest r = microphone; microphone=null;
        if (r!=null) { if (allowed) r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else r.deny(); }
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==13 && pendingNativeMic){
            pendingNativeMic=false;
            if(results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)beginClip();else micEvent("denied");
        }
        if (code==MIC) finishMic(results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED);
    }
    @Override public void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK && data!=null ? data.getData() : null;
        if(uri!=null && !"content".equals(uri.getScheme())) uri=null;
        if(code==PICK && chooser!=null) { chooser.onReceiveValue(uri==null?null:new Uri[]{uri}); chooser=null; }
        if(code==SAVE) exports.copyTo(uri);
    }

    public final class Exports {
        @JavascriptInterface public void startClip(){
            runOnUiThread(()->{if(!START.equals(view.getUrl())||pendingNativeMic)return;
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)beginClip();
                else{pendingNativeMic=true;requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},13);}
            });
        }
        @JavascriptInterface public long finishClip(){stopClip(true);return clipFile==null?0:clipFile.length();}
        @JavascriptInterface public String clipChunk(int offset){
            if(clipFile==null||offset<0||offset>=clipFile.length())return "";
            try(RandomAccessFile file=new RandomAccessFile(clipFile,"r")){
                file.seek(offset);int length=(int)Math.min(98304,file.length()-offset);byte[] bytes=new byte[length];
                file.readFully(bytes);return Base64.encodeToString(bytes,Base64.NO_WRAP);
            }catch(IOException error){return "";}
        }
        @JavascriptInterface public void discardClip(){stopClip(false);}
        private String token,name,type;
        private File temp;
        private FileOutputStream output;
        @JavascriptInterface public synchronized String begin(String filename,String proposedType) {
            if(token!=null || filename==null || filename.length()>256)return "";
            if(filename.endsWith(".inkleaf"))type="application/octet-stream";
            else if(filename.endsWith(".png"))type="image/png"; else return "";
            try {
                temp=File.createTempFile("ink-export-",".tmp",getCacheDir());
                output=new FileOutputStream(temp);
                name=filename.replaceAll("[\\p{Cntrl}/\\\\]","_");
                token=UUID.randomUUID().toString(); return token;
            } catch(IOException error) { clear(); return ""; }
        }
        @JavascriptInterface public synchronized boolean append(String key,String chunk) {
            if(!Objects.equals(token,key)||output==null||chunk==null||chunk.length()>131072)return false;
            try { output.write(Base64.decode(chunk,Base64.NO_WRAP)); return true; }
            catch(IOException | IllegalArgumentException error) { clear(); return false; }
        }
        @JavascriptInterface public synchronized void finish(String key) {
            if(!Objects.equals(token,key)||output==null)return;
            try { output.close();output=null; } catch(IOException error){clear();message("Could not prepare export.");return;}
            Intent create=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type).putExtra(Intent.EXTRA_TITLE,name);
            runOnUiThread(()->{try{startActivityForResult(create,SAVE);}
                catch(RuntimeException unavailable){synchronized(this){clear();}message("Save picker unavailable.");}});
        }
        @JavascriptInterface public synchronized void cancel(String key){if(Objects.equals(token,key)&&output!=null)clear();}
        @JavascriptInterface public void printBook(String title){
            runOnUiThread(()->{
                if(!START.equals(view.getUrl()))return;
                PrintManager manager=(PrintManager)getSystemService(PRINT_SERVICE);
                try {manager.print(title,view.createPrintDocumentAdapter(title),null);}
                catch(RuntimeException failure){message("Android printing unavailable.");}
            });
        }
        private synchronized void copyTo(Uri uri) {
            if(temp==null)return;
            if(uri==null){clear();return;}
            final File source=temp;
            new Thread(()->{
                try(InputStream in=new FileInputStream(source);OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    if(out==null)throw new IOException();
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1)out.write(buf,0,n);
                    out.flush();
                }catch(IOException | RuntimeException error){message("Export failed. Retry from the notebook.");return;}
                finally{synchronized(this){clear();}}
                message("File saved.");
            },"inkleaf-export").start();
        }
        private void clear(){
            if(output!=null)try{output.close();}catch(IOException ignored){}
            if(temp!=null)temp.delete();
            output=null;temp=null;token=null;
        }
    }
    @Override public void onBackPressed() {
        view.evaluateJavascript("(function(){const d=document.querySelector('dialog[open]');if(d){d.close();return true;}if(!document.getElementById('editor').hidden){document.getElementById('back').click();return true;}return false;})()",value->{if("false".equals(value))super.onBackPressed();});
    }
}
