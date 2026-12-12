import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StrideLog — Personal Exercise Archive",
  description: "Private personal running and multi-sport training log.",
  icons: {
    icon: "/stridelog-logo.png",
    apple: "/stridelog-logo.png",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
