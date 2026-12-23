import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GNS3 Ticket Desk",
  description: "Generate, review, and archive GNS3 troubleshooting tickets.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
