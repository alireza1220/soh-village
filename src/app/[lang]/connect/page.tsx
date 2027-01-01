import { notFound } from "next/navigation";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";
import { pageMetadata, SITE_URL } from "@/lib/search-metadata";
import { CopyAddress } from "./copy-address";

const url = `${SITE_URL}/api/mcp`;
const title = { fa: "هوش مصنوعی و اتصال به هوش مصنوعی", en: "AI: connect your assistant to Soh" };
const intro = {
  fa: "از دستیار خود دربارهٔ واژه‌ها و جمله‌های سُهی، چهره‌ها، دیدنی‌ها، خبرها و نوشته‌های وبلاگ روستای سُه بپرسید.",
  en: "Ask about Sohi words and sentences, people and places in Soh, village news and blog posts.",
};

// Apps that can add the Soh address. Checked against each maker's own help pages on 1 January 2027.
const apps = [
  {
    name: "Grok",
    fa: ["در مرورگر به grok.com/connectors بروید.", "New Connector و سپس Custom را بزنید.", "نشانی بالا را وارد کنید. ورود یا رمز لازم نیست."],
    en: ["In your browser, open grok.com/connectors.", "Choose New Connector, then Custom.", "Paste the address above. No sign-in is needed."],
    help: "https://docs.grok.com/grok/connectors",
  },
  {
    name: "Le Chat (Mistral)",
    fa: ["صفحهٔ Connectors را باز کنید.", "+ Add Connector و سپس Custom MCP Connector را بزنید.", "در Connector name بنویسید Soh، نشانی بالا را در Server URL بگذارید و Connect را بزنید.", "به گفتهٔ شرکت سازنده، استفاده از این برنامه در ایران مجاز نیست."],
    en: ["Open the Connectors page.", "Choose + Add Connector, then Custom MCP Connector.", "Enter Soh as the Connector name, paste the address as the Server URL and select Connect.", "The maker's terms do not allow use from Iran."],
    help: "https://docs.mistral.ai/vibe/work/web/connectors/mcp-connectors",
  },
  {
    name: "Perplexity",
    fa: ["برای این کار اشتراک پولی (Pro یا بالاتر) لازم است.", "در نوار کناری Plugins، سپس Add custom، Add MCP connector و Remote را انتخاب کنید.", "نام Soh و نشانی بالا را وارد کنید، Authentication را روی None بگذارید، تأیید کنید و Add as plugin را بزنید.", "به گفتهٔ شرکت سازنده، استفاده از این برنامه در ایران مجاز نیست."],
    en: ["This needs a paid plan (Pro or higher).", "In the sidebar choose Plugins, then Add custom, Add MCP connector and Remote.", "Enter Soh and the address, set authentication to None, accept the notice and select Add as plugin.", "The maker's terms do not allow use from Iran."],
    help: "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors",
  },
  {
    name: "Gemini",
    fa: ["فعلاً فقط برای افراد ۱۸ سال به بالا در آمریکا، با حساب شخصی گوگل و به زبان انگلیسی.", "در gemini.google.com به Settings و سپس Connected Apps بروید.", "زیر Custom apps گزینهٔ Add a custom app را بزنید، نشانی بالا را وارد کنید و Next را بزنید.", "در گفت‌وگو با @ آن را انتخاب کنید."],
    en: ["For now only for people 18 or older in the US, with a personal Google account, in English.", "On gemini.google.com, open Settings, then Connected Apps.", "Under Custom apps choose Add a custom app, paste the address and select Next.", "In a chat, pick it with @."],
    help: "https://support.google.com/gemini/answer/17209137",
  },
] as const;

// Keeps English menu names (also "+ Add Connector") in their own left-to-right run inside Persian text.
function isolateLatin(text: string) {
  return text.split(/((?:\+ )?[A-Za-z](?:[A-Za-z0-9 ._/+-]*[A-Za-z0-9])?)/).map((part, i) =>
    i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : part);
}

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
            <h2>{fa ? "نشانی اتصال سایت" : "The site's connection address"}</h2>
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
            <h2>{fa ? "بدون اتصال هم می‌شود پرسید" : "You can also ask without connecting"}</h2>
            <p>{fa
              ? <>در <bdi dir="ltr">DeepSeek</bdi>، <bdi dir="ltr">Microsoft Copilot</bdi>، <bdi dir="ltr">Gemini</bdi> یا هر دستیار دیگر، جست‌وجوی وب را روشن کنید و بپرسید:</>
              : "In DeepSeek, Microsoft Copilot, Gemini or any other assistant, turn on web search and ask:"}</p>
            <blockquote>{fa
              ? <>«در سایت <bdi dir="ltr">soh-village.site</bdi> پیدا کن که به سُهی به آب چه می‌گویند.»</>
              : "“Search soh-village.site for the Sohi word for water.”"}</blockquote>
            <p className="ms-sub">{fa
              ? "دستیار ممکن است هنوز همهٔ صفحه‌ها را پیدا نکند. پاسخ را با پیوند سایت بررسی کنید."
              : "The assistant may not find every page yet. Check its answer against the site link."}</p>
          </section>
          <section>
            <h2>{fa ? "اتصال: برنامه‌تان را انتخاب کنید" : "Connect: choose your app"}</h2>
            <p>{fa
              ? <>این کار را فقط یک بار انجام می‌دهید. نام گزینه‌های برنامه‌ها انگلیسی است. <bdi dir="ltr">DeepSeek</bdi> و <bdi dir="ltr">Microsoft Copilot</bdi> فعلاً امکان اتصال ندارند.</>
              : "You only do this once. DeepSeek and Microsoft Copilot cannot connect yet."}</p>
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
                  {fa ? "شرکت سازنده این امکان را برای طرح‌های سازمانی (Business و Enterprise) اعلام کرده است؛ اگر گزینه را نمی‌بینید، طرح شما آن را ندارد." : "The maker lists this for Business and Enterprise plans. If you do not see the option, your plan does not have it."}
                </a></p>
              </div>
            </details>
            {apps.map(app => (
              <details key={app.name} className="ms-details">
                <summary><bdi dir="ltr">{app.name}</bdi></summary>
                <div className="ms-details__body">
                  {app[lang].map(step => <p key={step}>{fa ? isolateLatin(step) : step}</p>)}
                  <p className="ms-sub"><a className="link" href={app.help}>{fa ? "راهنمای رسمی" : "Official help"}</a></p>
                </div>
              </details>
            ))}
            <p className="eyebrow">{fa ? "برای برنامه‌نویسان" : "For developers"}</p>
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
