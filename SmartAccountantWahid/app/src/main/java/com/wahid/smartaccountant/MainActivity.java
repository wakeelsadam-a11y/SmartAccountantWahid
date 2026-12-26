package com.wahid.smartaccountant;

import android.annotation.SuppressLint;
import android.app.Activity;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONObject;
import android.graphics.BitmapFactory;
import android.graphics.Bitmap;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import android.content.ContentValues;
import android.provider.MediaStore;

public class MainActivity extends AppCompatActivity {
    private static final int FILE_CHOOSER_REQUEST = 4101;
    private static final int SPEECH_REQUEST = 4102;
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private final ExecutorService ocrExecutor = Executors.newSingleThreadExecutor();

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        webView = findViewById(R.id.webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setDatabaseEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);

        webView.addJavascriptInterface(new NativeBridge(), "Android");
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this, "لا يوجد تطبيق لفتح الرابط", Toast.LENGTH_SHORT).show(); }
                    return true;
                }
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                Log.e("WEBVIEW_JS", message.message() + " | Line: " + message.lineNumber());
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String type = "*/*";
                String[] accepted = params.getAcceptTypes();
                if (accepted != null) {
                    for (String item : accepted) {
                        if (item != null && item.startsWith("image/")) { type = "image/*"; break; }
                    }
                }
                intent.setType(type);
                try { startActivityForResult(Intent.createChooser(intent, "اختر ملفاً أو صورة"), FILE_CHOOSER_REQUEST); }
                catch (ActivityNotFoundException e) { fileCallback = null; callback.onReceiveValue(null); return false; }
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                request.setMimeType(mimeType);
                request.addRequestHeader("User-Agent", userAgent);
                request.setTitle("تنزيل ملف المحاسب الذكي");
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "SmartAccountant_Export");
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
                Toast.makeText(this, "بدأ تنزيل الملف", Toast.LENGTH_SHORT).show();
            } catch (Exception e) { Toast.makeText(this, "تعذر تنزيل الملف", Toast.LENGTH_LONG).show(); }
        });

        webView.loadUrl("file:///android_asset/index.html");
    }

    private class NativeBridge {
        @JavascriptInterface
        public void recognizeLedgerImage(String base64, String callbackName) {
            ocrExecutor.execute(() -> {
                String result;
                try {
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap == null) throw new Exception("تعذر قراءة ملف الصورة");

                    try {
                        result = new JSONObject()
                                .put("success", true)
                                .put("text", LedgerOcr.recognize(MainActivity.this, bitmap))
                                .toString();
                    } finally {
                        bitmap.recycle();
                    }
                } catch (Exception e) {
                    try {
                        result = new JSONObject()
                                .put("success", false)
                                .put("error", e.getMessage() == null ? "فشل قراءة الصورة" : e.getMessage())
                                .toString();
                    } catch (Exception ignored) {
                        result = "{\\"success\\":false,\\"error\\":\\"فشل قراءة الصورة\\"}";
                    }
                }

                final String response = result;
                runOnUiThread(() -> webView.evaluateJavascript(
                        callbackName + "(" + JSONObject.quote(response) + ")", null));
            });
        }

        @JavascriptInterface public void startVoiceInput() {
            runOnUiThread(() -> {
                Intent intent = new Intent("android.speech.action.RECOGNIZE_SPEECH");
                intent.putExtra("android.speech.extra.LANGUAGE_MODEL", "free_form");
                intent.putExtra("android.speech.extra.LANGUAGE", "ar-YE");
                intent.putExtra("android.speech.extra.PROMPT", "تحدث بوصف العملية");
                try { startActivityForResult(intent, SPEECH_REQUEST); }
                catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this, "خدمة التعرف على الصوت غير متوفرة على الجهاز", Toast.LENGTH_LONG).show(); }
            });
        }

        @JavascriptInterface public void saveFile(String base64, String mimeType, String fileName) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new Exception("تعذر إنشاء الملف");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) { out.write(data); }
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    try (FileOutputStream out = new FileOutputStream(new File(dir, fileName))) { out.write(data); }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "تم حفظ الملف في مجلد التنزيلات", Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                Log.e("NATIVE_FILE", "Save failed", e);
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "تعذر حفظ الملف: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }

        @JavascriptInterface public void printPage() {
            runOnUiThread(() -> {
                try {
                    PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                    manager.print("تقرير المحاسب الذكي", webView.createPrintDocumentAdapter("تقرير المحاسب الذكي"), new PrintAttributes.Builder().build());
                } catch (Exception e) { Toast.makeText(MainActivity.this, "تعذرت الطباعة", Toast.LENGTH_SHORT).show(); }
            });
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (fileCallback != null) {
                Uri[] result = resultCode == Activity.RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null;
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
        } else if (requestCode == SPEECH_REQUEST && resultCode == RESULT_OK && data != null) {
            java.util.ArrayList<String> matches = data.getStringArrayListExtra("android.speech.extra.RESULTS");
            if (matches != null && !matches.isEmpty()) {
                String spoken = matches.get(0).replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
                webView.evaluateJavascript("document.getElementById('txDesc').value='" + spoken + "';", null);
            }
        }
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
