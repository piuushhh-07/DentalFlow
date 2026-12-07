import { subscriptionPaymentRecord } from "./subscription-payment-record";

type Payment = Parameters<typeof subscriptionPaymentRecord>[0];

function pdfString(value: string): string {
  if (!/^[ -~]*$/.test(value)) throw new Error("Unsupported PDF text.");
  return "(" + value.replace(/[\\()]/g, "\\$&") + ")";
}

export function subscriptionPaymentPdf(payment: Payment) {
  // Reuse the same successful-payment eligibility rules as the text record.
  subscriptionPaymentRecord(payment);
  if (payment.providerPaymentId.length > 64) {
    throw new Error("Invalid payment reference.");
  }
  const lines: string[] = [];
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    bold = false,
  ) {
    const font = bold ? "F2" : "F1";
    lines.push(
      `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm ${pdfString(value)} Tj ET`,
    );
  }

  lines.push("0.05 0.27 0.29 rg 0 660 595 182 re f");
  lines.push("1 1 1 rg");
  text("DentalFlow", 48, 784, 24, true);
  text("SUBSCRIPTION PAYMENT RECORD", 48, 735, 16, true);
  text("Recorded successful payment", 48, 707, 12);
  lines.push("0.09 0.15 0.23 rg");
  text("Amount recorded", 48, 612, 12);
  text("INR " + (payment.amountMinor / 100).toFixed(2), 48, 577, 26, true);
  lines.push("0.84 0.88 0.91 RG 48 550 m 547 550 l S");
  text("Payment reference", 48, 520, 12, true);
  text(payment.providerPaymentId, 48, 496, 11);
  text("Payment date (UTC)", 48, 454, 12, true);
  text(payment.paidAt!.toISOString(), 48, 430, 12);
  text("Recorded status", 48, 388, 12, true);
  text("Succeeded", 48, 364, 12);
  lines.push("0.95 0.96 0.97 rg 40 196 515 105 re f");
  lines.push("0.09 0.15 0.23 rg");
  text("Not a tax invoice or proof of tax credit.", 48, 275, 12, true);
  text("This record reflects stored payment, not a live refund", 48, 249, 11);
  text("or tax statement.", 48, 231, 11);
  text("DentalFlow | Subscription billing", 48, 64, 10);

  // Fixed ASCII-only PDF 1.4 with built-in Helvetica fonts. No external
  // resources, scripts, user-controlled PDF operators or font downloads.
  const stream = lines.join("\n") + "\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(output.length);
    output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const startXref = output.length;
  output += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    output += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;
  return new TextEncoder().encode(output);
}
