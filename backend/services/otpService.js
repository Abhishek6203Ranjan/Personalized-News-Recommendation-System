const nodemailer = require("nodemailer");

let cachedTransporter = null;
let transporterMode = null;

async function getTransporter() {
  if (cachedTransporter) {
    return { transporter: cachedTransporter, mode: transporterMode };
  }

  const smtpUser = (process.env.SMTP_USER || "").trim();
  const smtpPass = (process.env.SMTP_PASS || "").replace(/\s+/g, "").trim();
  const smtpHost = (process.env.SMTP_HOST || "").trim();
  const smtpService = (process.env.SMTP_SERVICE || "gmail").trim().toLowerCase();
  const smtpPort = Number(process.env.SMTP_PORT || 587);

  if (smtpUser && smtpPass) {
    const config = smtpHost
      ? {
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
          family: 4,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 10000,
        }
      : smtpService === "gmail"
      ? {
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          auth: { user: smtpUser, pass: smtpPass },
          family: 4,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 10000,
        }
      : {
          service: smtpService,
          auth: { user: smtpUser, pass: smtpPass },
          family: 4,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 10000,
        };

    cachedTransporter = nodemailer.createTransport(config);
    transporterMode = "smtp";
    return { transporter: cachedTransporter, mode: transporterMode };
  }

  // Fallback to Ethereal test inbox when real SMTP credentials are not configured
  try {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      family: 4,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    transporterMode = "ethereal";
    return { transporter: cachedTransporter, mode: transporterMode };
  } catch (err) {
    console.warn("Ethereal test account unavailable, falling back to console OTP:", err.message);
    return { transporter: null, mode: "console" };
  }
}

function escapeHtml(text = "") {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendOtpEmail({ to, name, otp }) {
  const { transporter, mode } = await getTransporter();
  const safeHtmlName = escapeHtml(name || "User");

  const subject = "Newsly - Password Reset OTP";
  const text = [
    `Hi ${name || "User"},`,
    "",
    `Your One-Time Password (OTP) to reset your Newsly password is: ${otp}`,
    "",
    "This OTP is valid for 10 minutes. Do not share it with anyone.",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #eee; border-radius: 8px;">
      <h2 style="color: #e63946; margin-top: 0;">Newsly Password Reset</h2>
      <p>Hi ${safeHtmlName},</p>
      <p>Use the following OTP to verify your identity and reset your password:</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; background: #f8f9fa; padding: 14px; border-radius: 6px; margin: 18px 0; color: #222;">
        ${otp}
      </div>
      <p style="color: #666; font-size: 13px;">This OTP expires in 10 minutes. Never share this code with anyone.</p>
      <p style="color: #999; font-size: 12px;">If you did not request this, please ignore this email.</p>
    </div>
  `;

  if (!transporter) {
    console.log(`[OTP EMAIL - CONSOLE FALLBACK] To: ${to} | OTP: ${otp}`);
    return { mode: "console" };
  }

  try {
    const fromAddress = (process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@newsly.local").trim();
    const info = await transporter.sendMail({
      from: `"Newsly Security" <${fromAddress}>`,
      to,
      subject,
      text,
      html,
    });

    if (mode === "ethereal") {
      const previewUrl = nodemailer.getTestMessageUrl(info);
      console.log(`[OTP EMAIL - ETHEREAL TEST] To: ${to} | OTP: ${otp}`);
      if (previewUrl) {
        console.log(`[OTP EMAIL PREVIEW URL] ${previewUrl}`);
      }
      return { mode: "ethereal", previewUrl };
    }

    console.log(`[OTP EMAIL - SENT VIA SMTP] To: ${to} | MessageId: ${info.messageId}`);
    return { mode: "smtp" };
  } catch (err) {
    console.error("Failed to send OTP email via SMTP:", err.message);
    // Reset cached transporter in case credentials changed or Ethereal expired
    cachedTransporter = null;
    transporterMode = null;
    throw new Error("Unable to send OTP email. Please check email server configuration.");
  }
}

async function sendOtpSms({ phone, name, otp }) {
  const fast2smsKey = (process.env.FAST2SMS_API_KEY || "").trim();
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || "").trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || "").trim();
  const twilioFrom = (process.env.TWILIO_PHONE_NUMBER || "").trim();

  if (fast2smsKey) {
    const route = (process.env.FAST2SMS_ROUTE || "otp").trim().toLowerCase();
    const payload =
      route === "q"
        ? {
            route: "q",
            message: `Hi ${name || "User"}, your Newsly password reset OTP is ${otp}. Valid for 10 minutes.`,
            language: "english",
            numbers: phone,
          }
        : {
            route: "otp",
            variables_values: String(otp),
            numbers: phone,
          };

    const response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: {
        authorization: fast2smsKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.return === false) {
      console.error("Fast2SMS error:", data);
      throw new Error(data.message || "Unable to send OTP SMS via Fast2SMS");
    }

    console.log(`[OTP SMS - SENT VIA FAST2SMS] To: ${phone}`);
    return { mode: "sms", provider: "fast2sms" };
  }

  if (twilioSid && twilioToken && twilioFrom) {
    const countryCode = (process.env.SMS_COUNTRY_CODE || "+91").trim();
    const toNumber = phone.startsWith("+") ? phone : `${countryCode}${phone}`;
    const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");

    const body = new URLSearchParams({
      To: toNumber,
      From: twilioFrom,
      Body: `Your Newsly password reset OTP is ${otp}. Valid for 10 minutes. Do not share this code.`,
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(10000),
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Twilio SMS error:", data);
      throw new Error(data.message || "Unable to send OTP SMS via Twilio");
    }

    console.log(`[OTP SMS - SENT VIA TWILIO] To: ${toNumber} | SID: ${data.sid}`);
    return { mode: "sms", provider: "twilio" };
  }

  console.log(`[OTP SMS - DEMO CONSOLE] To: ${phone} (${name || "User"}) | OTP: ${otp}`);
  return { mode: "console" };
}

module.exports = {
  sendOtpEmail,
  sendOtpSms,
};
