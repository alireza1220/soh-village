import { notFound } from "next/navigation";

// Any other address under /fa or /en shows the site's own not-found page (../not-found.tsx), not the bare default.
export default function Missing() {
  notFound();
}
