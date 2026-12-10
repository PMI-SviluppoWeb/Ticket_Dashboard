import type { Metadata } from "next";

// Il link di tracciamento contiene il token: non deve finire nei referrer ne'
// essere indicizzato dai motori di ricerca.
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function TracciaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
