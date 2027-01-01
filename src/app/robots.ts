import type { MetadataRoute } from "next";
import { locales } from "@/lib/i18n";
import { SITE_URL } from "@/lib/search-metadata";

export default function robots(): MetadataRoute.Robots {
  const privatePages = ["admin", "login", "reset-password", "profile", "manage", "my", "my-property"];
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...locales.flatMap(lang => privatePages.map(page => `/${lang}/${page}`))],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
