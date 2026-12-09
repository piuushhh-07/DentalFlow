import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const viewport: Viewport = { themeColor: "#167d76" };

export const metadata: Metadata = {
  title: {
    default: "DentalFlow",
    template: "%s | DentalFlow",
  },
  description:
    "A calmer way for Indian dental clinics to manage treatment follow-ups and preventive recalls.",
  robots: { index: false, follow: false },
  applicationName: "DentalFlow",
  keywords: ["dental clinic", "patient follow-up", "clinic workspace"],
  appleWebApp: {
    capable: true,
    title: "DentalFlow",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/app-icons/dentalflow-180.png",
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
