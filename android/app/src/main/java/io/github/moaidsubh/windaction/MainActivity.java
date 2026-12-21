package io.github.moaidsubh.windaction;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Wind_Action_Steel_Build_I for Android: the web app at APP_URL in a full-screen WebView.
 * The app itself (and every update) comes from the web address, so the APK rarely needs a new version.
 * Added for the phone: location for "My location", picking a screenshot, saving export files to Downloads,
 * and opening outside links (e-mail, Google, key pages) in the phone's own apps.
 */
public class MainActivity extends Activity {
    static final String APP_URL = "https://moaidsubh.github.io/wind-pressure-craft/";
    static final String APP_HOST = "moaidsubh.github.io";
    static final String APP_PATH = "/wind-pressure-craft";
    private static final int REQ_FILE = 1, REQ_LOCATION = 2, REQ_TREE = 3;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // Keep the app's own text sizes: the phone's large-font setting would otherwise blow up every label.
        s.setTextZoom(100);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);

        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                boolean ours = "https".equals(u.getScheme()) && APP_HOST.equals(u.getHost())
                        && u.getPath() != null && u.getPath().startsWith(APP_PATH);
                if (ours) return false;
                openOutside(u);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (hasLocation()) { cb.invoke(origin, true, false); return; }
                geoOrigin = origin; geoCallback = cb;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(p.createIntent(), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        if (state != null) web.restoreState(state);
        else web.loadUrl(APP_URL);
    }

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void openOutside(Uri u) {
        try {
            Intent i = "mailto".equals(u.getScheme()) ? new Intent(Intent.ACTION_SENDTO, u) : new Intent(Intent.ACTION_VIEW, u);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app on this phone can open this link.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_LOCATION && geoCallback != null) {
            geoCallback.invoke(geoOrigin, hasLocation(), false);
            geoCallback = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == REQ_TREE) {
            String uri = null;
            if (result == RESULT_OK && data != null && data.getData() != null) {
                Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    uri = tree.toString();
                } catch (Exception e) { uri = null; }
            }
            String arg = uri == null ? "null" : "'" + uri.replace("\\", "\\\\").replace("'", "\\'") + "'";
            web.evaluateJavascript("window.WTProject && WTProject._androidFolder(" + arg + ")", null);
            return;
        }
        if (code == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
            return;
        }
        super.onActivityResult(code, result, data);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    /** Called from the page (export.js) to save STAAD / Robot text files into Downloads. */
    class Bridge {
        @JavascriptInterface
        public void saveText(String name, String text) {
            String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
            try {
                byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new Exception("no Downloads folder");
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) { os.write(bytes); }
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    try (FileOutputStream os = new FileOutputStream(new File(dir, safe))) { os.write(bytes); }
                }
                toast("Saved to Downloads: " + safe);
            } catch (Exception e) {
                toast("The file could not be saved. Use Show and Copy instead.");
            }
        }

        /** Project folder: the user picks a folder once; the app keeps the right to write there. */
        @JavascriptInterface
        public void pickFolder() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try { startActivityForResult(i, REQ_TREE); }
                catch (ActivityNotFoundException e) { web.evaluateJavascript("window.WTProject && WTProject._androidFolder(null)", null); }
            });
        }

        /** Write (or overwrite) a text file with this name in the chosen folder. Returns true when saved. */
        @JavascriptInterface
        public boolean writeInFolder(String treeUri, String name, String text) {
            try {
                Uri tree = Uri.parse(treeUri);
                String treeId = DocumentsContract.getTreeDocumentId(tree);
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, treeId);
                Uri target = null;
                try (Cursor c = getContentResolver().query(children, new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                    while (c != null && c.moveToNext()) {
                        if (name.equals(c.getString(1))) { target = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)); break; }
                    }
                }
                if (target == null) {
                    Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, treeId);
                    target = DocumentsContract.createDocument(getContentResolver(), parent, name.endsWith(".json") ? "application/json" : "application/octet-stream", name);
                }
                if (target == null) return false;
                try (OutputStream os = getContentResolver().openOutputStream(target, "wt")) { os.write(text.getBytes(StandardCharsets.UTF_8)); }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Names of the files in the chosen folder, as a JSON list. */
        @JavascriptInterface
        public String listFolder(String treeUri) {
            org.json.JSONArray a = new org.json.JSONArray();
            try {
                Uri tree = Uri.parse(treeUri);
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                try (Cursor c = getContentResolver().query(children, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                    while (c != null && c.moveToNext()) a.put(c.getString(0));
                }
            } catch (Exception e) { /* empty list */ }
            return a.toString();
        }

        /** Read a text file with this name from the chosen folder; null if it is not there. */
        @JavascriptInterface
        public String readInFolder(String treeUri, String name) {
            try {
                Uri tree = Uri.parse(treeUri);
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                Uri target = null;
                try (Cursor c = getContentResolver().query(children, new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                    while (c != null && c.moveToNext()) if (name.equals(c.getString(1))) { target = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)); break; }
                }
                if (target == null) return null;
                try (java.io.InputStream in = getContentResolver().openInputStream(target)) {
                    java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                    return new String(b.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (Exception e) { return null; }
        }

        /** Is the app still allowed to write in this folder? */
        @JavascriptInterface
        public boolean canWrite(String treeUri) {
            for (android.content.UriPermission p : getContentResolver().getPersistedUriPermissions())
                if (p.getUri().toString().equals(treeUri) && p.isWritePermission()) return true;
            return false;
        }

        /** A readable folder name for the screen. */
        @JavascriptInterface
        public String folderName(String treeUri) {
            try { String id = DocumentsContract.getTreeDocumentId(Uri.parse(treeUri)); return id.contains(":") ? id.substring(id.indexOf(':') + 1) : id; }
            catch (Exception e) { return "chosen folder"; }
        }

        private void toast(final String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
        }
    }
}
