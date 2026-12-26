package com.mydtf.ai;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * debieb AI : application autonome du gérant. Elle affiche la page /ai du site dans sa propre fenêtre (sans Chrome),
 * ouvre elle-même le micro et parle avec la page par un pont réservé à notre adresse. Une publication du site suffit pour tout mettre à jour.
 */
public class MainActivity extends Activity {
    static final String HOST = "admin.debiebgraphicpro.com", SITE = "https://" + HOST, HOME = SITE + "/ai";
    static final int NIGHT = 0xFF010503, ASK_WEB_MIC = 1, ASK_SPEECH = 2, PICK_FILE = 3;
    static final List<String> OUTSIDE = Arrays.asList("https", "http", "tel", "mailto", "sms", "smsto", "whatsapp", "geo");

    private FrameLayout root;
    private WebView web, printer, popup;
    private View splash, offline;
    private boolean failed;
    private PermissionRequest webMic;
    private ValueCallback<Uri[]> picker;
    private JavaScriptReplyProxy page;
    private SpeechRecognizer ear;
    private String earId, earLang;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT);
        setContentView(root);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightStatusBars(false);
        // Barres du système, encoche et clavier : la page garde toujours toute la place restante.
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, all) -> {
            Insets i = all.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        openPage();
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash);
        logo.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        logo.setBackgroundColor(NIGHT);
        splash = logo;
        root.addView(splash, full());
    }

    private static FrameLayout.LayoutParams full() { return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT); }

    // ---------- La page ----------
    private void openPage() {
        web = new WebView(this);
        web.setBackgroundColor(NIGHT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setTextZoom(Math.min(115, s.getTextZoom()));
        s.setUserAgentString(s.getUserAgentString() + " debiebAI/" + version());
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        // Un fichier signé s'enregistre par le navigateur ou le gestionnaire de fichiers du téléphone.
        web.setDownloadListener((url, agent, disposition, type, size) -> outside(Uri.parse(url)));
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
            WebViewCompat.addWebMessageListener(web, "debiebApp", Collections.singleton(SITE), (view, message, origin, mainFrame, reply) -> {
                if (!mainFrame || message.getData() == null) return;
                page = reply;
                try { command(new JSONObject(message.getData())); } catch (JSONException ignored) { /* message inconnu */ }
            });
        root.addView(web, 0, full());
        web.requestFocus();
        load();
    }

    /** Seul endroit qui efface l'état « hors ligne » : Android annonce le début de sa page d'erreur après l'erreur elle-même. */
    private void load() { failed = false; web.loadUrl(HOME); }

    private String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { return "0"; }
    }

    private static boolean ours(Uri u) { return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPort() == -1; }

    /** WhatsApp, appel, fichier, autre site : ouvert par l'application du téléphone, jamais dans la nôtre. */
    private void outside(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(java.util.Locale.ROOT);
        if (!OUTSIDE.contains(scheme)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException | SecurityException e) { Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show(); }
    }

    private class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame() || ours(r.getUrl())) return false;
            outside(r.getUrl());
            return true;
        }
        @Override public void onPageCommitVisible(WebView v, String url) {
            // Certaines pannes n'appellent pas onReceivedError (réponse vide du cache du site) : la page d'erreur d'Android se reconnaît à son adresse.
            v.evaluateJavascript("location.protocol", p -> {
                if (v != web) return;
                if (p != null && p.contains("chrome-error")) noNetwork();
                else if (!failed) { hide(splash); hide(offline); }
            });
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) noNetwork(); }
        @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) { h.cancel(); if (e.getUrl() != null && e.getUrl().startsWith(HOME)) noNetwork(); }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Mémoire du téléphone reprise par le système : on rouvre la page au lieu de fermer l'application.
            root.removeView(v); v.destroy();
            if (v == web) { page = null; openPage(); }
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean sound = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
            if (!sound || !ours(r.getOrigin())) { r.deny(); return; }
            if (micAllowed()) { r.grant(r.getResources()); return; }
            webMic = r;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, ASK_WEB_MIC);
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (webMic == r) webMic = null; }
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picker != null) picker.onReceiveValue(null);
            picker = done;
            try {
                Intent i = p.createIntent();
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(i, PICK_FILE);
                return true;
            } catch (ActivityNotFoundException e) { picker = null; return false; }
        }
        /** Lien « nouvelle fenêtre » : une page cachée reçoit l'adresse, puis le téléphone l'ouvre. */
        @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message result) {
            if (popup != null) popup.destroy();
            popup = new WebView(MainActivity.this);
            popup.setWebViewClient(new WebViewClient() {
                private boolean sent;
                private boolean send(WebView w, Uri u) { if (sent || "about".equals(u.getScheme())) return false; sent = true; w.stopLoading(); outside(u); return true; }
                @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return send(w, r.getUrl()) || sent; }
                @Override public void onPageStarted(WebView w, String url, Bitmap icon) { send(w, Uri.parse(url)); }
            });
            ((WebView.WebViewTransport) result.obj).setWebView(popup);
            result.sendToTarget();
            return true;
        }
    }

    private static void hide(View v) { if (v != null) v.setVisibility(View.GONE); }

    private void noNetwork() {
        failed = true;
        hide(splash);
        if (offline == null) {
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setBackgroundColor(NIGHT);
            box.setClickable(true);
            int pad = dp(28);
            box.setPadding(pad, pad, pad, pad);
            TextView title = new TextView(this);
            title.setText(R.string.offline);
            title.setTextColor(Color.WHITE);
            title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            title.setGravity(Gravity.CENTER);
            Button again = new Button(this);
            again.setText(R.string.again);
            again.setTextColor(0xFF02140A);
            again.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
            again.setAllCaps(false);
            again.setBackgroundResource(R.drawable.pill);
            again.setOnClickListener(v -> load());
            LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(dp(220), dp(54));
            at.topMargin = dp(24);
            box.addView(title);
            box.addView(again, at);
            offline = box;
            root.addView(offline, full());
        }
        offline.setVisibility(View.VISIBLE);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    // ---------- Le pont avec la page ----------
    private void command(JSONObject m) {
        switch (m.optString("cmd")) {
            case "listen": stopEar(); earId = m.optString("id"); earLang = m.optString("lang", "ar-DZ"); hear(); break;
            case "stop": if (ear != null) ear.stopListening(); break;
            case "cancel": stopEar(); break;
            case "settings": startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))); break;
            case "copy": ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("debieb AI", m.optString("text"))); break;
            case "print": print(m.optString("html")); break;
            default:
        }
    }

    private void tell(String id, String type, String key, Object value) {
        if (page == null) return;
        try { page.postMessage(new JSONObject().put("id", id).put("t", type).put(key, value).toString()); } catch (JSONException | IllegalStateException ignored) { /* page fermée */ }
    }

    // ---------- La voix : reconnaissance du téléphone, utilisée tant que notre service n'est pas activé ----------
    private boolean micAllowed() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    private void stopEar() { if (ear != null) { ear.cancel(); ear.destroy(); ear = null; } }

    private void hear() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { tell(earId, "end", "code", "no-service"); return; }
        if (!micAllowed()) { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, ASK_SPEECH); return; }
        final String id = earId;
        ear = SpeechRecognizer.createSpeechRecognizer(this);
        ear.setRecognitionListener(new RecognitionListener() {
            private String best(Bundle b) { ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0); }
            private void end(String key, String value) { if (id.equals(earId)) { stopEar(); tell(id, "end", key, value); } }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { tell(id, "heard", "v", 1); }
            @Override public void onRmsChanged(float db) { tell(id, "level", "v", Math.max(0, Math.min(1, (db + 2) / 12))); }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int type, Bundle b) { }
            @Override public void onPartialResults(Bundle b) { String t = best(b); if (!t.isEmpty()) tell(id, "text", "text", t); }
            @Override public void onResults(Bundle b) { end("text", best(b)); }
            @Override public void onError(int e) { end("code", reason(e)); }
        });
        ear.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, earLang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName()));
    }

    private static String reason(int e) {
        switch (e) {
            case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: case 11: return "network";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "google-mic"; // notre application a le droit : c'est le service vocal qui ne l'a pas
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "no-speech";
            case SpeechRecognizer.ERROR_NO_MATCH: return "empty";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "busy";
            case 12: case 13: return "language-not-supported";
            default: return "phone-" + e;
        }
    }

    // ---------- Impression ----------
    private void print(String html) {
        if (html.isEmpty()) return;
        if (printer != null) printer.destroy();
        printer = new WebView(this);
        printer.setWebViewClient(new WebViewClient() {
            private boolean sent;
            @Override public void onPageFinished(WebView v, String url) {
                if (sent) return;
                sent = true;
                ((PrintManager) getSystemService(PRINT_SERVICE)).print("debieb Graphic", v.createPrintDocumentAdapter("debieb Graphic"), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            }
        });
        printer.loadDataWithBaseURL(SITE + "/", html, "text/html", "UTF-8", null);
    }

    // ---------- Téléphone ----------
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        boolean yes = micAllowed();
        if (code == ASK_WEB_MIC && webMic != null) { if (yes) webMic.grant(webMic.getResources()); else webMic.deny(); webMic = null; }
        if (code == ASK_SPEECH && earId != null) { if (yes) hear(); else tell(earId, "end", "code", "not-allowed"); }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK_FILE || picker == null) return;
        Uri[] files = null;
        ClipData many = data == null ? null : data.getClipData();
        if (result == RESULT_OK && many != null && many.getItemCount() > 0) {
            files = new Uri[many.getItemCount()];
            for (int k = 0; k < files.length; k++) files[k] = many.getItemAt(k).getUri();
        } else if (result == RESULT_OK && data != null && data.getData() != null) files = new Uri[]{data.getData()};
        picker.onReceiveValue(files);
        picker = null;
    }

    @Override public void onBackPressed() { if (web != null && web.canGoBack() && !failed) web.goBack(); else moveTaskToBack(true); }
    @Override protected void onPause() { super.onPause(); if (ear != null) { String id = earId; stopEar(); tell(id, "end", "code", "empty"); } }
    @Override protected void onResume() { super.onResume(); if (failed && web != null) load(); }
    @Override protected void onDestroy() {
        stopEar();
        for (WebView w : new WebView[]{web, printer, popup}) if (w != null) w.destroy();
        web = null;
        super.onDestroy();
    }
}
