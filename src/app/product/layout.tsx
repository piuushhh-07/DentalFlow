import type { ReactNode } from "react";

import { LegalFooter } from "@/features/marketing/components/legal-footer";

export default function ProductLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <LegalFooter />
    </>
  );
}
