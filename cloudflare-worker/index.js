export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
      });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    const url = new URL(request.url);

    if (request.method === "GET") {
      return json({ success: true, status: "online", service: "Smart Accountant AI" });
    }

    if (url.pathname !== "/analyze" || request.method !== "POST") {
      return json({ success: false, error: "المسار أو طريقة الطلب غير صحيحة" }, 404);
    }

    try {
      if (!env.GEMINI_API_KEY) {
        return json({ success: false, error: "مفتاح Gemini غير مضبوط في Cloudflare" }, 500);
      }

      const body = await request.json();
      const imageBase64 = body.imageBase64;
      const mimeType = body.mimeType || "image/jpeg";
      const defaultDate = body.defaultDate || new Date().toISOString().slice(0, 10);

      if (!imageBase64 || !/^image\/(jpeg|png|webp|heic|heif)$/.test(mimeType)) {
        return json({ success: false, error: "الصورة مفقودة أو نوعها غير مدعوم" }, 400);
      }

      if (imageBase64.length > 12_000_000) {
        return json({ success: false, error: "حجم الصورة كبير جداً. قلل حجمها ثم أعد المحاولة." }, 413);
      }

      const prompt = `
حلل صورة دفتر حسابات تجاري مكتوب بالعربية.
استخرج كل عملية مالية واضحة فقط.
حدد من محتوى الدفتر:
- التاريخ، وإن لم يظهر استخدم ${defaultDate}
- الوصف أو البيان
- النوع: income للوارد أو expense للخرج
- العملة: YER أو SAR أو USD
- المبلغ كرقم
لا تخمن العملة أو المبلغ. إذا لم تكن العملة أو العملية واضحة، ضع needsReview=true.
أعد JSON فقط بهذا الشكل:
{"transactions":[{"date":"YYYY-MM-DD","description":"البيان","type":"income","currency":"YER","amount":100,"confidence":0.9,"needsReview":false}],"notes":[]}
`;

      const apiUrl =
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent";

      const geminiResponse = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: imageBase64 } }
            ]
          }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        })
      });

      const raw = await geminiResponse.text();

      if (!geminiResponse.ok) {
        console.error("Gemini API error:", geminiResponse.status, raw.slice(0, 1500));
        return json({
          success: false,
          error: "Gemini API رفض الطلب",
          details: raw.slice(0, 1200),
          status: geminiResponse.status
        }, 502);
      }

      let result;
      try {
        result = JSON.parse(raw);
      } catch {
        return json({ success: false, error: "رد Gemini ليس JSON صالحاً" }, 502);
      }

      const text = result.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "").join("");

      if (!text) {
        return json({ success: false, error: "Gemini لم يُرجع نتيجة تحليل", details: result.promptFeedback || null }, 502);
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        return json({ success: false, error: "تعذر قراءة نتيجة التحليل بصيغة JSON", details: text.slice(0, 1000) }, 502);
      }

      if (!Array.isArray(parsed.transactions)) {
        return json({ success: false, error: "نتيجة Gemini لا تحتوي على قائمة العمليات" }, 502);
      }

      return json({
        success: true,
        data: {
          transactions: parsed.transactions,
          notes: Array.isArray(parsed.notes) ? parsed.notes : []
        }
      });

    } catch (error) {
      console.error("Worker error:", error.stack || error);
      return json({
        success: false,
        error: "حدث خطأ داخل خدمة التحليل",
        details: String(error.message || error)
      }, 500);
    }
  }
};
