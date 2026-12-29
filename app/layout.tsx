import type { Metadata } from "next";
import type { ReactNode } from "react";
import Providers from "./providers";
import "./globals.css";
export const metadata: Metadata = {
  title: "LendLoop | Borrow nearby",
  description: "Borrow what you need. Lend what you don’t.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
        process.env.NEXT_PUBLIC_CONVEX_URL ? (
          <Providers>{children}</Providers>
        ) : (
          <main className="shell">
            <h1>LendLoop</h1>
            <p>
              Set your Clerk and Convex environment variables to start the app.
              See README.md.
            </p>
          </main>
        )}
      </body>
    </html>
  );
}
