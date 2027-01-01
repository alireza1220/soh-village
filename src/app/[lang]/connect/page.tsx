import { notFound } from "next/navigation";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";
import { pageMetadata, SITE_URL } from "@/lib/search-metadata";
import { CopyAddress } from "./copy-address";

const url = `${SITE_URL}/api/mcp`;
const title = { fa: "اتصال دستیار هوش مصنوعی", en: "Connect your AI" };
const intro = {
  fa: "از دستیار خود دربارهٔ واژه‌ها و جمله‌های سُهی، چهره‌ها، دیدنی‌ها، خبرها و نوشته‌های وبلاگ روستای سُه بپرسید.",
  en: "Ask about Sohi words and sentences, people and places in Soh, village news and blog posts.",
};

export function generateStaticParams() {
  return locales.map(lang => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/connect">) {
  const { lang } = await params;
  return hasLocale(lang) ? pageMetadata(lang, "/connect", title[lang], intro[lang]) : {};
}

export default async function Connect({ params }: PageProps<"/[lang]/connect">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article className="ms-page">
      <MsBanner lang={lang} file="soh-panorama.jpg" title={title[lang]} intro={intro[lang]} />
      <div className="wrap ms-body">
        <div className="ms-two">
          <section>
            <h2>{fa ? <>نشانی سرور <bdi dir="ltr">MCP</bdi></> : "MCP server address"}</h2>
            <div className="notice ms-channel">
              <code dir="ltr" className="select-all wrap-anywhere text-[13px] sm:text-base">{url}</code>
              <CopyAddress lang={lang} url={url} />
            </div>
            <p>{fa
              ? "دستیار فقط مطالب عمومی را می‌خواند. حساب کاربری سایت یا کلید دسترسی لازم نیست. اطلاعات خصوصی را در پرسش خود ننویسید."
              : "Your assistant can only read public content. No Soh account or token is needed. Keep private details out of your question."}</p>
            <p className="eyebrow">{fa ? "یک پرسش برای شروع" : "Try asking"}</p>
            <blockquote>{fa
              ? "«در گویش سُهی به آب چه می‌گویند؟ آیا این واژه تأیید شده؟ پیوند صفحه‌اش را هم بده.»"
              : "“How do you say ‘water’ in Sohi? Is the entry confirmed? Show me the dictionary link.”"}</blockquote>
          </section>
          <section>
            <h2>{fa ? "برنامه‌تان را انتخاب کنید" : "Choose your app"}</h2>
            <details className="ms-details">
              <summary><bdi dir="ltr">Claude</bdi></summary>
              <div className="ms-details__body">
                <p>{fa
                  ? <>در <a className="link" dir="ltr" href="https://claude.ai/customize/connectors">Connectors</a> گزینهٔ <bdi dir="ltr">+ Add → Add custom connector</bdi> را انتخاب کنید. نشانی را وارد کنید و <bdi dir="ltr">Continue</bdi> را بزنید.</>
                  : <>Open <a className="link" href="https://claude.ai/customize/connectors">Connectors</a> and choose + Add → Add custom connector. Paste the address and select Continue.</>}</p>
                <p>{fa
                  ? <>نام را بررسی کنید، <bdi dir="ltr">No sign-in</bdi> را انتخاب کنید و <bdi dir="ltr">Add</bdi> را بزنید. در گفت‌وگو از <bdi dir="ltr">+ → Connectors</bdi> آن را فعال کنید.</>
                  : "Check the name, choose No sign-in and select Add. Enable it in a chat under + → Connectors."}</p>
                <p className="ms-sub"><a className="link" href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">{fa ? "محدودیت طرح‌ها" : "Plan limits"}</a>
                  {fa ? " — طرح رایگان یک اتصال سفارشی دارد. در حساب‌های سازمانی، ابتدا مالک یا فرد مجاز باید آن را اضافه کند." : " — Free allows one custom connector. On Team or Enterprise, an owner or authorized user must add it first."}</p>
              </div>
            </details>
            <details className="ms-details">
              <summary><span><bdi dir="ltr">ChatGPT</bdi> {fa ? "نسخهٔ وب" : "on the web"}</span></summary>
              <div className="ms-details__body">
                <p>{fa
                  ? <>در <a className="link" dir="ltr" href="https://chatgpt.com/plugins">Plugins</a> از منوی + گزینهٔ <bdi dir="ltr">Add custom MCP server</bdi> را انتخاب کنید. نام <bdi dir="ltr">Soh</bdi> و نشانی را وارد کنید و <bdi dir="ltr">No authentication</bdi> را انتخاب کنید.</>
                  : <>In <a className="link" href="https://chatgpt.com/plugins">Plugins</a>, choose + → Add custom MCP server. Enter the name Soh and the address. Choose No authentication.</>}</p>
                <p>{fa
                  ? <>هشدار را بخوانید. اگر موافقید، تأیید کنید و <bdi dir="ltr">Create as a plugin</bdi> را بزنید. ابزارها را بررسی و افزونه را نصب کنید. اگر دو گزینهٔ <bdi dir="ltr">Chat</bdi> و <bdi dir="ltr">Work</bdi> دارید، <bdi dir="ltr">Work</bdi> را بزنید. در گفت‌وگوی تازه با <bdi dir="ltr">@</bdi> افزونه را انتخاب کنید.</>
                  : "Read the warning. If you agree, acknowledge it and select Create as a plugin. Review the tools and install the plugin. If you see Chat and Work, choose Work. In a new chat, select the plugin with @."}</p>
                <p className="ms-sub"><a className="link" href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">
                  {fa ? "دسترسی به طرح اشتراک و مجوزهای فضای کاری شما بستگی دارد." : "Availability depends on your plan and workspace permissions."}
                </a></p>
              </div>
            </details>
            {[
              { app: "Claude Code", add: "claude mcp add --scope user --transport http soh", check: "claude mcp list" },
              { app: "Codex CLI", add: "codex mcp add soh --url", check: "codex mcp list" },
            ].map(({ app, add, check }) => (
              <details key={app} className="ms-details">
                <summary><bdi dir="ltr">{app}</bdi></summary>
                <div className="ms-details__body">
                  <p>{fa ? "این دستور را در ترمینال اجرا کنید." : "Run this command in a terminal."}</p>
                  <code dir="ltr" className="notice select-all wrap-anywhere">{add} {url}</code>
                  <p>{fa ? "برای بررسی اتصال این دستور را اجرا کنید." : "Check the server list."}</p>
                  <code dir="ltr" className="select-all">{check}</code>
                </div>
              </details>
            ))}
          </section>
        </div>
      </div>
    </article>
  );
}
