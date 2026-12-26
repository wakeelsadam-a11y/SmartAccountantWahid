package com.wahid.smartaccountant;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;

import com.googlecode.tesseract.android.TessBaseAPI;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

final class LedgerOcr {

    private LedgerOcr() {}

    static String recognize(Context context, Uri imageUri) throws Exception {
        if (imageUri == null)
            throw new IllegalArgumentException("لم يتم اختيار صورة");

        File baseDir = new File(context.getFilesDir(), "tesseract");
        File tessdataDir = new File(baseDir, "tessdata");

        if (!tessdataDir.exists() && !tessdataDir.mkdirs())
            throw new Exception("تعذر إنشاء مجلد بيانات القراءة");

        copyAssetIfMissing(context, "tessdata/ara.traineddata",
                new File(tessdataDir, "ara.traineddata"));

        copyAssetIfMissing(context, "tessdata/eng.traineddata",
                new File(tessdataDir, "eng.traineddata"));

        Bitmap bitmap;

        try (InputStream input =
                     context.getContentResolver().openInputStream(imageUri)) {

            if (input == null)
                throw new Exception("تعذر فتح الصورة المختارة");

            bitmap = BitmapFactory.decodeStream(input);
        }

        if (bitmap == null)
            throw new Exception("الصورة غير مدعومة أو تالفة");

        TessBaseAPI tess = new TessBaseAPI();

        try {
            if (!tess.init(baseDir.getAbsolutePath(), "ara+eng"))
                throw new Exception("تعذر تشغيل قارئ العربية والإنجليزية");

            tess.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO);
            tess.setImage(bitmap);

            String text = tess.getUTF8Text();

            if (text == null || text.trim().isEmpty())
                throw new Exception("لم يتم العثور على نص واضح في الصورة");

            return text.trim();

        } finally {
            tess.recycle();
            bitmap.recycle();
        }
    }

    static String recognize(Context context, Bitmap bitmap) throws Exception {
        if (bitmap == null)
            throw new IllegalArgumentException("الصورة غير موجودة");

        File baseDir = new File(context.getFilesDir(), "tesseract");
        File tessdataDir = new File(baseDir, "tessdata");

        if (!tessdataDir.exists() && !tessdataDir.mkdirs())
            throw new Exception("تعذر إنشاء مجلد بيانات القراءة");

        copyAssetIfMissing(context, "tessdata/ara.traineddata",
                new File(tessdataDir, "ara.traineddata"));
        copyAssetIfMissing(context, "tessdata/eng.traineddata",
                new File(tessdataDir, "eng.traineddata"));

        TessBaseAPI tess = new TessBaseAPI();
        try {
            if (!tess.init(baseDir.getAbsolutePath(), "ara+eng"))
                throw new Exception("تعذر تشغيل قارئ العربية والإنجليزية");

            tess.setPageSegMode(TessBaseAPI.PageSegMode.PSM_AUTO);
            tess.setImage(bitmap);

            String text = tess.getUTF8Text();
            if (text == null || text.trim().isEmpty())
                throw new Exception("لم يتم العثور على نص واضح في الصورة");

            return text.trim();
        } finally {
            tess.recycle();
        }
    }

    private static void copyAssetIfMissing(
            Context context, String assetName, File destination)
            throws Exception {

        if (destination.exists() && destination.length() > 0)
            return;

        File parent = destination.getParentFile();

        if (parent != null && !parent.exists() && !parent.mkdirs())
            throw new Exception("تعذر تجهيز مجلد ملفات اللغة");

        try (InputStream in = context.getAssets().open(assetName);
             OutputStream out = new FileOutputStream(destination)) {

            byte[] buffer = new byte[8192];
            int count;

            while ((count = in.read(buffer)) != -1)
                out.write(buffer, 0, count);

            out.flush();
        }
    }
}
